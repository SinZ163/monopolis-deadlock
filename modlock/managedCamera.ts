import { Buttons, entityCamera, freeCursor, ground, holdModifierState, type EntityCamera, type Player, type Vector } from "modlock";
import { GetBoardTileLocation, type GameMode } from "./GameMode";
import {
    boardFrame, boardTravel, CAMERA_FOV, CUT_FADE_HOLD, CUT_FADE_IN, CUT_FADE_OUT, distance,
    FAR_TURN_DISTANCE, flatten, flatLength, FOLLOW_TAU, followPose, goLiftPose, GO_LIFT_SECONDS,
    jailPose, landingPose, LANDING_TAU, parkingPose, PARKING_SHOT_SECONDS, poseMoved,
    resolveTravel, ROAM_SEND_INTERVAL, smoothPose, sub, TRAVEL_MIN_MOVE, TRAVEL_MIN_SPEED, TURN_TAU,
    type BoardFrame, type CameraPose, type Vec3,
} from "./managedCameraPose";

interface Rig {
    player: Player;
    camera?: EntityCamera;
    /** Spectators with no living hero fly a locked free camera instead. */
    roam: boolean;
    lastSent?: CameraPose;
    dimmed: boolean;
}

type Shot = "follow" | "landing" | "jail" | "go" | "parking" | "menu";

/** Hero actions that would fight the board camera: shooting, moving skills, and abilities. */
const MATCH_BLOCKED_BUTTONS = Buttons.attack | Buttons.altFire | Buttons.melee | Buttons.parry
    | Buttons.jump | Buttons.crouch | Buttons.dash | Buttons.reload
    | Buttons.ability1 | Buttons.ability2 | Buttons.ability3 | Buttons.ultimate
    | Buttons.item1 | Buttons.item2 | Buttons.item3 | Buttons.item4;

function lockHero(player: Player) {
    player.blockInput(MATCH_BLOCKED_BUTTONS);
}

function unlockHero(player: Player) {
    player.blockInput(0n);
}

/**
 * Combat locks that stay on for the whole match. DISARMED is avoided: it still
 * lets the client click, which plays the empty-gun sound. SILENCED is avoided:
 * Deadlock draws it as a purple screen vignette. SILENCED_HIDDEN keeps the lock
 * without that overlay.
 */
const HELD_STATES = [
    "MODIFIER_STATE_SHOOTING_DISABLED",
    "MODIFIER_STATE_MELEE_DISABLED",
    "MODIFIER_STATE_SILENCED_HIDDEN",
    "MODIFIER_STATE_IN_ABILITY_DISABLE_ZOOM",
    "MODIFIER_STATE_ITEMS_DISABLED",
    "MODIFIER_STATE_DUCKING_DISABLED",
    "MODIFIER_STATE_RELOAD_DISABLED",
    "MODIFIER_STATE_MANUAL_RELOAD_DISABLED",
    "MODIFIER_STATE_JUMP_DISABLED",
    "MODIFIER_STATE_AIR_JUMPS_DISABLED",
    "MODIFIER_STATE_DASH_DISABLED",
] as const;

/** Stand-still locks. The board puppet needs these off while it walks the hero. */
const STANDING_STATES = [
    "MODIFIER_STATE_IMMOBILIZED",
    "MODIFIER_STATE_MOVEMENT_INPUT_DISABLED",
] as const;

function setHeldStates(entity: number, active: boolean, immobilized: boolean) {
    for (const state of HELD_STATES) holdModifierState(entity, state, active);
    for (const state of STANDING_STATES) holdModifierState(entity, state, active && immobilized);
}

function seatHero(player: Player) {
    const pawn = player.pawn();
    if (!pawn || pawn.hero === 0) return;
    const floor = ground(pawn.position, { above: 128, below: 512 });
    if (floor && pawn.position.z - floor.z > 6) {
        player.teleport({ x: pawn.position.x, y: pawn.position.y, z: floor.z }, pawn.eyeAngles, { x: 0, y: 0, z: 0 });
    }
}

/**
 * Keep the hero from shooting, crouching, jumping or reloading and, unless the
 * board is walking them, immobilized. Freeze is not used: it holds the hero in
 * the air.
 */
function holdHero(player: Player, game: GameMode) {
    lockHero(player);
    const pawn = player.pawn();
    if (!pawn || pawn.hero === 0) return;
    const puppet = game.activePuppet;
    const moving = !!puppet && puppet.player.slot === player.slot && puppet.state === "playing";
    setHeldStates(pawn.entity, true, !moving);
    if (!moving) seatHero(player);
}

function releaseHero(player: Player) {
    player.freeze(false);
    unlockHero(player);
    const pawn = player.pawn();
    if (pawn && pawn.hero !== 0) setHeldStates(pawn.entity, false, false);
}

/**
 * Same combat and stand-still locks as the match camera, with the hero always
 * held in place. The lobby has no puppet walk, so movement stays blocked.
 */
export function holdLobbyHero(player: Player) {
    lockHero(player);
    const pawn = player.pawn();
    if (!pawn || pawn.hero === 0) return;
    setHeldStates(pawn.entity, true, true);
    seatHero(player);
}

/**
 * In-match cameras: one shared pose, copied onto each viewer's own
 * point_camera every frame. Opening an entity camera blends for about six
 * seconds, so shot changes keep that camera open and either ease or snap
 * `move()`. A far turn change covers the snap with a short black fade.
 */
class ManagedCameras {
    private readonly rigs = new Map<number, Rig>();
    private board: BoardFrame | undefined;
    private pose: CameraPose | undefined;
    private outward: Vec3 = { x: 0, y: -1, z: 0 };
    private travel: Vec3 | undefined;
    private lastFollow: Vec3 | undefined;
    private followPID = -1;
    private turning = false;
    private lastTick = 0;
    private lastSend = -1;
    private matchId = -1;
    private shot: Shot = "follow";
    private goPassSeq = 0;
    private parkingSeq = 0;
    private goLiftUntil = 0;
    private parkingUntil = 0;
    private cutUntil = 0;
    private cutSnapAt = 0;
    private pendingCut: CameraPose | undefined;
    private heldMenuPose: CameraPose | undefined;

    /** Drop every managed camera. Call when no live match is being watched. */
    releaseAll() {
        for (const rig of this.rigs.values()) this.close(rig);
        this.rigs.clear();
        this.pose = undefined;
        this.travel = undefined;
        this.lastFollow = undefined;
        this.followPID = -1;
        this.turning = false;
        this.matchId = -1;
        this.lastSend = -1;
        this.shot = "follow";
        this.goLiftUntil = 0;
        this.parkingUntil = 0;
        this.cutUntil = 0;
        this.pendingCut = undefined;
        this.heldMenuPose = undefined;
    }

    release(player: Player) {
        const rig = this.rigs.get(player.slot);
        if (!rig) return;
        this.close(rig);
        this.rigs.delete(player.slot);
    }

    /**
     * Keep `viewers` on the managed camera for `game`, following the current
     * turn player. Safe to call every frame.
     */
    tick(game: GameMode, viewers: readonly Player[], now: number) {
        if (game.status !== "live") {
            this.releaseAll();
            return;
        }
        if (this.matchId !== game.matchId) {
            this.releaseAll();
            this.matchId = game.matchId;
            this.board = undefined;
            this.goPassSeq = 0;
            this.parkingSeq = 0;
        }
        const board = this.frame();
        const follow = this.followTarget(game);
        if (!board || !follow) return;
        const cue = game.CameraCue();

        const dt = this.lastTick > 0 ? Math.min(Math.max(now - this.lastTick, 0), 0.25) : 0;
        this.lastTick = now;

        if (cue.goPassSeq !== this.goPassSeq) {
            this.goPassSeq = cue.goPassSeq;
            if (this.goPassSeq > 0) this.goLiftUntil = now + GO_LIFT_SECONDS;
        }
        if (cue.freeParkingCollectSeq !== this.parkingSeq) {
            this.parkingSeq = cue.freeParkingCollectSeq;
            if (this.parkingSeq > 0) this.parkingUntil = now + PARKING_SHOT_SECONDS;
        }

        const turnChanged = this.followPID !== -1 && this.followPID !== follow.pID;
        if (turnChanged) {
            this.travel = boardTravel(board, follow.position);
            this.lastFollow = undefined;
            this.lastSend = -1;
        }
        const motion = this.followMotion(follow);
        this.travel = resolveTravel(board, follow.position, this.travel, motion);
        if (!this.lastFollow || (motion && flatLength(motion) >= TRAVEL_MIN_MOVE) || (follow.velocity && flatLength(follow.velocity) >= TRAVEL_MIN_SPEED)) {
            this.lastFollow = follow.position;
        }

        const shot = this.chooseShot(cue, now);
        const desired = this.desiredPose(board, follow.position, shot);
        this.outward = desired.outward;
        this.travel = desired.travel;
        this.followPID = follow.pID;

        if (shot === "menu") {
            if (!this.heldMenuPose) this.heldMenuPose = this.pose ?? desired.pose;
            this.pose = this.heldMenuPose;
            this.shot = "menu";
            this.turning = false;
        } else {
            this.heldMenuPose = undefined;
            if (turnChanged && this.pose && distance(this.pose.position, desired.pose.position) >= FAR_TURN_DISTANCE) {
                this.beginCut(desired.pose, viewers, now);
            } else if (turnChanged) {
                this.turning = true;
            }
            if (this.pendingCut && now >= this.cutSnapAt) {
                this.pose = this.pendingCut;
                this.pendingCut = undefined;
                this.turning = false;
            }
            const tau = this.shotTau(shot);
            if (!this.pose) this.pose = desired.pose;
            else if (!this.pendingCut && dt > 0) this.pose = smoothPose(this.pose, desired.pose, dt, tau);
            if (this.turning && this.pose && !poseMoved(this.pose, desired.pose)) this.turning = false;
            this.shot = shot;
        }

        const wanted = new Set(viewers.map(player => player.slot));
        for (const [slot, rig] of this.rigs) {
            if (!wanted.has(slot)) {
                this.close(rig);
                this.rigs.delete(slot);
            }
        }
        for (const player of viewers) this.ensure(player);
        for (const player of viewers) holdHero(player, game);
        this.syncDim(shot === "menu");
        if (now >= this.cutUntil) this.clearCutFade();
        if (!this.pose) return;
        for (const rig of this.rigs.values()) this.push(rig, this.pose, now);
    }

    private chooseShot(cue: ReturnType<GameMode["CameraCue"]>, now: number): Shot {
        if (cue.menu) return "menu";
        if (cue.turnType === "jailed" || cue.jailed > 0) return "jail";
        if (now < this.parkingUntil) return "parking";
        if (now < this.goLiftUntil) return "go";
        if (cue.turnType === "landed" || cue.turnType === "card_prompt" || cue.turnType === "card_result" || cue.turnType === "endturn") {
            return "landing";
        }
        return "follow";
    }

    private desiredPose(board: BoardFrame, target: Vec3, shot: Shot) {
        if (shot === "jail") return jailPose(board, board.tiles[10] ?? target, this.outward);
        if (shot === "parking") return parkingPose(board, board.tiles[20] ?? target, this.outward, this.travel);
        if (shot === "go") return goLiftPose(board, target, this.outward, this.travel);
        if (shot === "landing") return landingPose(board, target, this.outward, this.travel);
        return followPose(board, target, this.outward, this.travel);
    }

    private shotTau(shot: Shot): number {
        if (this.turning) return TURN_TAU;
        if (shot === "landing" || shot === "parking" || shot === "jail") return LANDING_TAU;
        return FOLLOW_TAU;
    }

    /**
     * Reopening the entity camera blends for ~6s, so a cut keeps the camera
     * open, fades to black, then snaps `move()` to the new pose.
     */
    private beginCut(pose: CameraPose, viewers: readonly Player[], now: number) {
        this.pendingCut = pose;
        this.cutSnapAt = now + CUT_FADE_IN;
        this.cutUntil = now + CUT_FADE_IN + CUT_FADE_HOLD + CUT_FADE_OUT;
        this.turning = false;
        for (const player of viewers) {
            player.screenEffect("black", { fadeIn: CUT_FADE_IN, hold: CUT_FADE_HOLD, fadeOut: CUT_FADE_OUT });
        }
    }

    private clearCutFade() {
        if (this.cutUntil <= 0) return;
        this.cutUntil = 0;
        for (const rig of this.rigs.values()) rig.player.clearScreenEffect("black");
    }

    private syncDim(dim: boolean) {
        for (const rig of this.rigs.values()) {
            if (dim && !rig.dimmed) {
                rig.player.screenEffect("darkness", { fadeIn: 0.25, hold: 600, fadeOut: 0.3 });
                rig.dimmed = true;
            } else if (!dim) {
                // Clear even when the dimmed flag was lost across a reload, so a
                // leftover darkness hold cannot sit on the view for ten minutes.
                rig.player.clearScreenEffect("darkness");
                rig.dimmed = false;
            }
        }
    }

    private frame(): BoardFrame | undefined {
        if (this.board) return this.board;
        try {
            const tiles = Array.from({ length: 40 }, (_, i) => GetBoardTileLocation(i));
            return this.board = boardFrame(tiles);
        } catch {
            return undefined;
        }
    }

    private followTarget(game: GameMode): { pID: number; position: Vector; velocity?: Vector } | undefined {
        try {
            const current = game.GetCurrentPlayerState();
            if (!current) return undefined;
            // An eliminated turn player is parked on the stand; stay on their last tile until the turn moves on.
            if (current.alive === false) {
                const tile = current.location >= 0 ? current.location : 10;
                return { pID: current.pID, position: GetBoardTileLocation(tile) };
            }
            if (current.jailed > 0 || current.turnState.type === "jailed") {
                const pawn = current.connection.player.pawn();
                if (pawn && pawn.hero !== 0 && pawn.health > 0) {
                    return { pID: current.pID, position: pawn.position, velocity: pawn.velocity };
                }
                return { pID: current.pID, position: GetBoardTileLocation(10) };
            }
            const pawn = current.connection.player.pawn();
            if (pawn && pawn.hero !== 0 && pawn.health > 0) {
                return { pID: current.pID, position: pawn.position, velocity: pawn.velocity };
            }
            const tile = current.location >= 0 ? current.location : 0;
            return { pID: current.pID, position: GetBoardTileLocation(tile) };
        } catch {
            return undefined;
        }
    }

    /** Live velocity when the hero is walking; otherwise the step since the last follow sample. */
    private followMotion(follow: { position: Vector; velocity?: Vector }): Vec3 | undefined {
        if (follow.velocity && flatLength(follow.velocity) >= TRAVEL_MIN_SPEED) return flatten(follow.velocity);
        if (!this.lastFollow) return undefined;
        const delta = flatten(sub(follow.position, this.lastFollow));
        return flatLength(delta) >= TRAVEL_MIN_MOVE ? delta : undefined;
    }

    private ensure(player: Player) {
        const existing = this.rigs.get(player.slot);
        if (existing) {
            existing.player = player;
            const pawn = player.pawn();
            const living = !!pawn && pawn.hero !== 0 && pawn.health > 0;
            if (existing.camera && living) return;
            if (existing.roam && !living) return;
            this.close(existing);
            this.rigs.delete(player.slot);
        }
        const pose = this.pose;
        if (!pose) return;
        player.unwatch();
        const pawn = player.pawn();
        if (pawn && pawn.hero !== 0 && pawn.health > 0) {
            const camera = entityCamera(player, {
                position: pose.position,
                facing: pose.facing,
                fov: CAMERA_FOV,
                instant: true,
                keepControls: false,
            });
            if (camera) {
                this.rigs.set(player.slot, { player, camera, roam: false, lastSent: pose, dimmed: false });
                player.clearScreenEffect("darkness");
                player.clearScreenEffect("black");
                player.clearScreenEffect("matchIntro");
                freeCursor(player, true);
                return;
            }
        }
        // No living hero (spectator / still picking): lock a free camera on the same pose.
        player.freeCamera(pose.position, pose.facing);
        this.rigs.set(player.slot, { player, roam: true, lastSent: pose, dimmed: false });
        player.clearScreenEffect("darkness");
        player.clearScreenEffect("black");
        player.clearScreenEffect("matchIntro");
        freeCursor(player, true);
    }

    private push(rig: Rig, pose: CameraPose, now: number) {
        if (rig.lastSent && !poseMoved(rig.lastSent, pose)) return;
        if (rig.camera) {
            if (!rig.camera.move(pose.position, pose.facing)) {
                rig.camera = undefined;
                this.ensure(rig.player);
                return;
            }
        } else if (rig.roam) {
            if (rig.lastSent && this.lastSend >= 0 && now - this.lastSend < ROAM_SEND_INTERVAL) return;
            rig.player.freeCamera(pose.position, pose.facing);
            this.lastSend = now;
        }
        rig.lastSent = pose;
    }

    private close(rig: Rig) {
        rig.player.clearScreenEffect("darkness");
        rig.player.clearScreenEffect("black");
        rig.player.clearScreenEffect("matchIntro");
        if (rig.camera) rig.camera.stop();
        else rig.player.unwatch();
        releaseHero(rig.player);
        rig.camera = undefined;
        rig.roam = false;
        rig.dimmed = false;
    }
}

export const managedCameras = new ManagedCameras();
