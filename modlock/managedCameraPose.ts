/**
 * Pose math for the in-match managed camera. Pure numbers, no modlock imports,
 * so the unit runner can load this file without a game.
 *
 * The camera sits outside the board on a fixed angle for the current side,
 * looking at the followed hero so they stay centred. Near corners it eases
 * toward the next side and pulls up so both edges stay in view.
 */

export interface Vec3 {
    x: number;
    y: number;
    z: number;
}

export interface ViewAngles {
    pitch: number;
    yaw: number;
    roll: number;
}

export interface CameraPose {
    position: Vec3;
    facing: ViewAngles;
}

export interface BoardFrame {
    centre: Vec3;
    tiles: readonly Vec3[];
}

/** How far past the followed hero the camera sits, away from the board centre. */
export const CAMERA_OUTSET = 520;
/** How far behind the hero the camera sits, opposite the direction of travel. */
export const CAMERA_BACKSET = 220;
/** Camera height above the followed hero's feet. */
export const CAMERA_HEIGHT = 240;
/** Look a little above the hero's feet so the body stays in frame. */
export const HERO_LOOK_HEIGHT = 72;
/** Distance to a corner tile where the camera starts easing onto the next side. */
export const CORNER_RANGE = 340;
/** Extra height near a corner so both adjacent sides stay in view. */
export const CORNER_LIFT = 150;
/** Extra pull-back near a corner. */
export const CORNER_PULL = 170;
/** Closer landing shot, still looking at the hero. */
export const LANDING_OUTSET = 300;
export const LANDING_BACKSET = 90;
export const LANDING_HEIGHT = 150;
/** Jail decision shot, framed on the jail tile. */
export const JAIL_OUTSET = 460;
export const JAIL_HEIGHT = 300;
/** Extra height and pull-back for the brief GO pass lift. */
export const GO_LIFT = 170;
export const GO_PULL = 90;
/** Free Parking jackpot close look. */
export const PARKING_OUTSET = 320;
export const PARKING_HEIGHT = 170;
/** Horizontal movement, in units, needed to refresh the stored travel direction. */
export const TRAVEL_MIN_MOVE = 4;
/** Pawn speed, in units per second, treated as actual travel rather than idle jitter. */
export const TRAVEL_MIN_SPEED = 20;
/** Horizontal field of view, degrees. */
export const CAMERA_FOV = 72;
/** Follow smoothing time constant, seconds. */
export const FOLLOW_TAU = 0.28;
/** Turn-change smoothing time constant, seconds. */
export const TURN_TAU = 0.55;
/** Landing push-in smoothing time constant, seconds. */
export const LANDING_TAU = 0.42;
/** Heroes farther apart than this on a turn change get a fade cut instead of a pan. */
export const FAR_TURN_DISTANCE = 820;
export const GO_LIFT_SECONDS = 1.15;
export const PARKING_SHOT_SECONDS = 1.8;
export const CUT_FADE_IN = 0.12;
export const CUT_FADE_HOLD = 0.08;
export const CUT_FADE_OUT = 0.2;
/** Skip a send when the camera has barely moved. Keep this tiny so follow motion still updates every frame. */
export const SEND_POSITION_EPSILON = 0.05;
export const SEND_ANGLE_EPSILON = 0.02;
/** Heroless spectators use freeCamera, which teleports; reseat them less often than the entity camera. */
export const ROAM_SEND_INTERVAL = 1 / 20;

export function add(a: Vec3, b: Vec3): Vec3 {
    return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub(a: Vec3, b: Vec3): Vec3 {
    return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(a: Vec3, s: number): Vec3 {
    return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function lerp(a: Vec3, b: Vec3, t: number): Vec3 {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

export function length(a: Vec3): number {
    return Math.hypot(a.x, a.y, a.z);
}

export function flatLength(a: Vec3): number {
    return Math.hypot(a.x, a.y);
}

export function distance(a: Vec3, b: Vec3): number {
    return length(sub(a, b));
}

export function normalize(a: Vec3): Vec3 {
    const len = length(a);
    return len > 1e-6 ? scale(a, 1 / len) : { x: 1, y: 0, z: 0 };
}

export function flatten(a: Vec3): Vec3 {
    return { x: a.x, y: a.y, z: 0 };
}

export function mean(points: readonly Vec3[]): Vec3 {
    if (points.length === 0) return { x: 0, y: 0, z: 0 };
    const sum = points.reduce((acc, p) => add(acc, p), { x: 0, y: 0, z: 0 });
    return scale(sum, 1 / points.length);
}

export function boardFrame(tiles: readonly Vec3[]): BoardFrame {
    return { centre: mean(tiles), tiles };
}

/** Source pitch is positive looking down. */
export function aimAt(from: Vec3, to: Vec3): ViewAngles {
    const delta = sub(to, from);
    const horiz = Math.hypot(delta.x, delta.y);
    return {
        pitch: Math.atan2(-delta.z, Math.max(horiz, 1e-6)) * (180 / Math.PI),
        yaw: Math.atan2(delta.y, delta.x) * (180 / Math.PI),
        roll: 0,
    };
}

export function wrapAngle(degrees: number): number {
    let wrapped = degrees;
    while (wrapped > 180) wrapped -= 360;
    while (wrapped < -180) wrapped += 360;
    return wrapped;
}

export function unwrapToward(from: number, to: number): number {
    return from + wrapAngle(to - from);
}

export function angleDelta(a: number, b: number): number {
    return Math.abs(wrapAngle(a - b));
}

export function outwardFrom(centre: Vec3, target: Vec3, fallback: Vec3 = { x: 0, y: -1, z: 0 }): Vec3 {
    const away = flatten(sub(target, centre));
    return flatLength(away) > 8 ? normalize(away) : normalize(flatten(fallback));
}

/** Board-path direction at `target`: from the nearest tile toward the next tile. */
export function boardTravel(board: BoardFrame, target: Vec3): Vec3 {
    if (board.tiles.length < 2) return { x: 1, y: 0, z: 0 };
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < board.tiles.length; i++) {
        const dist = flatLength(sub(target, board.tiles[i]));
        if (dist < bestDist) {
            bestDist = dist;
            best = i;
        }
    }
    const next = board.tiles[(best + 1) % board.tiles.length];
    const dir = flatten(sub(next, board.tiles[best]));
    return flatLength(dir) > 1e-3 ? normalize(dir) : { x: 1, y: 0, z: 0 };
}

/**
 * Prefer live motion when the hero is moving; otherwise keep the last travel
 * direction so an idle camera stays skewed ahead rather than snapping to centre.
 */
export function resolveTravel(board: BoardFrame, target: Vec3, previous: Vec3 | undefined, motion?: Vec3): Vec3 {
    if (motion && flatLength(motion) >= TRAVEL_MIN_MOVE) return normalize(flatten(motion));
    if (previous && flatLength(previous) > 1e-3) return normalize(flatten(previous));
    return boardTravel(board, target);
}

export function nearestTileIndex(board: BoardFrame, target: Vec3): number {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < board.tiles.length; i++) {
        const dist = flatLength(sub(target, board.tiles[i]));
        if (dist < bestDist) {
            bestDist = dist;
            best = i;
        }
    }
    return best;
}

export function boardSide(tileIndex: number): number {
    return Math.floor(((tileIndex % 40) + 40) % 40 / 10);
}

function sideTravel(board: BoardFrame, side: number): Vec3 {
    const start = board.tiles[side * 10];
    const end = board.tiles[(side * 10 + 9) % board.tiles.length];
    const dir = flatten(sub(end, start));
    return flatLength(dir) > 1e-3 ? normalize(dir) : { x: 1, y: 0, z: 0 };
}

function sideOutward(board: BoardFrame, side: number, fallback: Vec3): Vec3 {
    const tiles = board.tiles.slice(side * 10, side * 10 + 10);
    return outwardFrom(board.centre, mean(tiles.length ? tiles : board.tiles), fallback);
}

function cornerWeight(board: BoardFrame, target: Vec3): number {
    let nearest = Infinity;
    for (const corner of [0, 10, 20, 30]) {
        nearest = Math.min(nearest, flatLength(sub(target, board.tiles[corner] ?? target)));
    }
    if (nearest >= CORNER_RANGE) return 0;
    const t = 1 - nearest / CORNER_RANGE;
    return t * t * (3 - 2 * t);
}

function blendDir(a: Vec3, b: Vec3, t: number): Vec3 {
    return normalize(lerp(a, b, t));
}

/**
 * Fixed side axes, eased toward the next side as the hero nears a corner.
 * Reverse travel flips the backset so a card that sends the hero backward
 * still sits the camera behind them.
 */
export function sideAxes(board: BoardFrame, target: Vec3, travel?: Vec3, fallbackOutward?: Vec3): { outward: Vec3; travel: Vec3; corner: number } {
    const tile = nearestTileIndex(board, target);
    const side = boardSide(tile);
    const fallback = fallbackOutward ?? { x: 0, y: -1, z: 0 };
    let outward = sideOutward(board, side, fallback);
    let heading = sideTravel(board, side);
    if (travel && flatLength(travel) > 1e-3 && (heading.x * travel.x + heading.y * travel.y) < 0) {
        heading = scale(heading, -1);
    }
    const nextCorner = (side + 1) % 4 * 10;
    const distNext = flatLength(sub(target, board.tiles[nextCorner] ?? target));
    if (distNext < CORNER_RANGE) {
        const t = 1 - distNext / CORNER_RANGE;
        const eased = t * t * (3 - 2 * t);
        const next = (side + 1) % 4;
        outward = blendDir(outward, sideOutward(board, next, fallback), eased);
        let nextHeading = sideTravel(board, next);
        if ((nextHeading.x * heading.x + nextHeading.y * heading.y) < 0) nextHeading = scale(nextHeading, -1);
        heading = blendDir(heading, nextHeading, eased);
    }
    return { outward, travel: heading, corner: cornerWeight(board, target) };
}

function framedPose(target: Vec3, outward: Vec3, heading: Vec3, outset: number, backset: number, height: number): CameraPose {
    const position = add(target, add(add(scale(outward, outset), scale(heading, -backset)), { x: 0, y: 0, z: height }));
    const heroLook = add(target, { x: 0, y: 0, z: HERO_LOOK_HEIGHT });
    return { position, facing: aimAt(position, heroLook) };
}

/**
 * Camera pose that follows `target` from outside the board on the current
 * side's fixed angle, sitting behind them along travel and looking at the hero.
 * Near a corner the angle eases toward the next side and the camera lifts.
 */
export function followPose(board: BoardFrame, target: Vec3, outward?: Vec3, travel?: Vec3): { pose: CameraPose; outward: Vec3; travel: Vec3 } {
    const axes = sideAxes(board, target, travel, outward);
    const outset = CAMERA_OUTSET + axes.corner * CORNER_PULL;
    const height = CAMERA_HEIGHT + axes.corner * CORNER_LIFT;
    const backset = CAMERA_BACKSET * (1 - axes.corner * 0.55);
    return { pose: framedPose(target, axes.outward, axes.travel, outset, backset, height), outward: axes.outward, travel: axes.travel };
}

/** Closer, lower shot of the landed tile and hero. */
export function landingPose(board: BoardFrame, target: Vec3, outward?: Vec3, travel?: Vec3): { pose: CameraPose; outward: Vec3; travel: Vec3 } {
    const axes = sideAxes(board, target, travel, outward);
    return { pose: framedPose(target, axes.outward, axes.travel, LANDING_OUTSET, LANDING_BACKSET, LANDING_HEIGHT), outward: axes.outward, travel: axes.travel };
}

/** Fixed jail shot while a jailed player decides. */
export function jailPose(board: BoardFrame, jail: Vec3, outward?: Vec3): { pose: CameraPose; outward: Vec3; travel: Vec3 } {
    const axes = sideAxes(board, jail, undefined, outward);
    return { pose: framedPose(jail, axes.outward, axes.travel, JAIL_OUTSET, CAMERA_BACKSET * 0.4, JAIL_HEIGHT), outward: axes.outward, travel: axes.travel };
}

/** Brief lift over the follow shot when the hero passes GO. */
export function goLiftPose(board: BoardFrame, target: Vec3, outward?: Vec3, travel?: Vec3): { pose: CameraPose; outward: Vec3; travel: Vec3 } {
    const follow = followPose(board, target, outward, travel);
    const lifted = framedPose(target, follow.outward, follow.travel, CAMERA_OUTSET + GO_PULL, CAMERA_BACKSET * 0.5, CAMERA_HEIGHT + GO_LIFT);
    return { pose: lifted, outward: follow.outward, travel: follow.travel };
}

/** Closer look at Free Parking while the jackpot is collected. */
export function parkingPose(board: BoardFrame, parking: Vec3, outward?: Vec3, travel?: Vec3): { pose: CameraPose; outward: Vec3; travel: Vec3 } {
    const axes = sideAxes(board, parking, travel, outward);
    return { pose: framedPose(parking, axes.outward, axes.travel, PARKING_OUTSET, LANDING_BACKSET, PARKING_HEIGHT), outward: axes.outward, travel: axes.travel };
}

export function smoothPose(current: CameraPose, desired: CameraPose, dt: number, tau: number): CameraPose {
    const alpha = tau <= 0 ? 1 : 1 - Math.exp(-Math.max(dt, 0) / tau);
    const yaw = unwrapToward(current.facing.yaw, desired.facing.yaw);
    return {
        position: lerp(current.position, desired.position, alpha),
        facing: {
            pitch: current.facing.pitch + (desired.facing.pitch - current.facing.pitch) * alpha,
            yaw: current.facing.yaw + (yaw - current.facing.yaw) * alpha,
            roll: 0,
        },
    };
}

export function poseMoved(prev: CameraPose, next: CameraPose): boolean {
    return distance(prev.position, next.position) >= SEND_POSITION_EPSILON
        || angleDelta(prev.facing.yaw, next.facing.yaw) >= SEND_ANGLE_EPSILON
        || Math.abs(prev.facing.pitch - next.facing.pitch) >= SEND_ANGLE_EPSILON;
}

/** True when `camera` is farther from the board centre than `target`, ignoring height. */
export function isOutsideBoard(board: BoardFrame, camera: Vec3, target: Vec3): boolean {
    return flatLength(sub(camera, board.centre)) > flatLength(sub(target, board.centre)) + 40;
}

/** True when the camera's look direction points toward the board centre. */
export function looksInward(board: BoardFrame, pose: CameraPose): boolean {
    const yaw = pose.facing.yaw * (Math.PI / 180);
    const pitch = pose.facing.pitch * (Math.PI / 180);
    const forward = {
        x: Math.cos(pitch) * Math.cos(yaw),
        y: Math.cos(pitch) * Math.sin(yaw),
        z: -Math.sin(pitch),
    };
    const toCentre = normalize(sub(board.centre, pose.position));
    return forward.x * toCentre.x + forward.y * toCentre.y + forward.z * toCentre.z > 0.35;
}
