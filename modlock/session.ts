import {
    type Angles, type Connection, entityCamera, type EntityCamera, findEntities, freeCursor, ground, hideHud, type HudPart, onPlayerAway, onPlayerJoin, onPlayerLeave,
    heroes, onPlayerReturn, onSpawn, type Player, players, preferredHero, readField, type Vector, vector,
} from "modlock";
import { flag, flagExists, flagValue } from "./flags";
import { GameMode, GetBoardTileLocation, type MatchResult } from "./GameMode";
import { holdLobbyHero, managedCameras } from "./managedCamera";
import { applyHousePreset, currentHousePreset, houseRuleStates, resetHouseRules, setHouseRule, snapshotLobbyHouseRules, statesFromSnapshot } from "./houseRules";

/** Everyone in pregame ready -> start after this many seconds; the readyCountdown flag (default 5, 0 = at once). */
/** Fewest seats (humans + bots) a match needs; /start with the tools flag ignores it. */
export const MIN_PLAYERS = 2;
/** Team number of the spectators (0 is unassigned, 2 and 3 are the playing teams). */
const SPECTATOR_TEAM = 1;
/** Stand: distance out from the green/blue side of the board, slot spacing, slot count. */
const STAND = { offset: 400, spacing: 75, slots: 12 };
/** A hero is left alone this long after it spawns (or the mod reloads): mid-spawn the game owns the camera. */
export const SPAWN_SETTLE_SECONDS = 0.50;
export const BOARD_CAMERA = { position: { x: 325, y: -875, z: 500 } as Vector, facing: { pitch: 45, yaw: 90, roll: 0 } as Angles };
export const HIDDEN_HUD: readonly HudPart[] = ["abilities", "ammo", "levelUp", "minimap", "ownHealth", "souls", "topBar", "stats", "status", "inventory", "crosshair", "brokerCountdown"];

export interface SessionPlayer {
    key: string;
    connection: Connection;
    bot: boolean;
    away: boolean;
    ready: boolean;
    standSlot: number;
    /** Live match (ingame/spectating), finished one (postgame), or null (pregame). */
    game: GameMode | null;
    /** Hero still to be parked on the stand. */
    parkPending: boolean;
    /** HUD and free camera still to be set up. */
    setupPending: boolean;
    /** Respawned after setup (bankruptcy): held by spawned(), settled by tryPark. */
    revived: boolean;
    /** Last real hero id. A corpse can report hero 0, and Respawn cannot revive hero 0. */
    heroId: number;
}

export function playerKey(connection: Connection): string {
    return connection.bot ? `bot:${connection.player.slot}:${connection.generation}` : connection.steamId.toString();
}

const mean = (points: readonly Vector[]) =>
    vector.scale(points.reduce((acc, p) => vector.add(acc, p), { x: 0, y: 0, z: 0 }), 1 / points.length);

export class Session {
    readonly players = new Map<string, SessionPlayer>();
    readonly games = new Set<GameMode>();
    live: GameMode | undefined;
    private lastResult: MatchResult | undefined;
    private nextMatchId = 1;
    private stand: { position: Vector; facing: Angles }[] | undefined;
    private countdownEndsAt: number | undefined;
    private now = 0;
    private lastSweep = -1;
    /** Latest hero spawn per player slot (at undefined = adopted on reload, settles from the next frame). */
    private spawns = new Map<number, { entity?: number; at?: number }>();
    /** Stand slots handed to bots by botSpawn, by player slot, until they join. */
    private reserved = new Map<number, number>();
    /** Team of each human's player controller by Steam ID, read once per frame. */
    private controllerTeams: { at: number; teams: Map<bigint, number> } | undefined;
    /** Last spectating state logged per player key, so only changes are logged. */
    private loggedSpectating = new Map<string, boolean>();
    /** Spectators whose stock HUD is already hidden. They have no hero, so trySetup never reaches them. */
    private spectatorHudHidden = new Set<string>();
    /** Locked lobby cameras. freeCamera puts the player in roaming observe, which keeps the mouse off the cursor. */
    private lobbyCameras = new Map<number, EntityCamera>();
    private rosterCache: { at: number; list: SessionViewPlayer[] } | undefined;

    get(player: Player): SessionPlayer | undefined {
        return [...this.players.values()].find(rec => rec.connection.player.slot === player.slot);
    }

    phaseOf(rec: SessionPlayer): SessionPhase {
        const status = rec.game?.status;
        if (status === "postgame") return "postgame";
        if (status !== "live") return "pregame";
        if (!rec.game!.HasPlayer(rec.connection.player)) return "spectating";
        // Eliminated (bankrupt or forfeited) humans stay on the roster, but should
        // see the spectator HUD rather than keep a seated action bar.
        if (rec.game!.IsAlive(rec.key) === false) return "spectating";
        return "ingame";
    }

    /** Picked a hero: a placeholder pawn (hero 0) and no pawn at all (a spectator) both mean not yet. */
    hasHero(rec: SessionPlayer): boolean {
        return flag("heroNotRequired") || (rec.connection.player.pawn()?.hero ?? 0) !== 0;
    }

    /**
     * Joined the spectator team on purpose (the Choose Hero screen's Spectate button, or Player.spectate):
     * their controller's team is the spectator team. A pawn can't tell this apart from a player still
     * choosing a hero, because both have none. Bots never spectate, and an unreadable controller counts
     * as not spectating, so such a player is simply still picking.
     */
    isSpectating(rec: SessionPlayer): boolean {
        if (rec.bot) return false;
        if (this.controllerTeams?.at !== this.now) {
            const teams = new Map<bigint, number>();
            for (const controller of findEntities("citadel_player_controller")) {
                const steamId = readField(controller, "CCitadelPlayerController", "m_steamID", "uint64");
                const team = readField(controller, "CBaseEntity", "m_iTeamNum", "uint8");
                if (typeof steamId === "bigint" && typeof team === "number") teams.set(steamId, team);
            }
            this.controllerTeams = { at: this.now, teams };
        }
        return this.controllerTeams.teams.get(rec.connection.steamId) === SPECTATOR_TEAM;
    }

    /** The live match this player has a seat in, for game commands. */
    matchOf(player: Player): GameMode | undefined {
        const rec = this.get(player);
        if (rec && this.phaseOf(rec) === "ingame") return rec.game!;
    }

    /** The match whose tables this player's HUD shows (live or finished). */
    viewedGame(player: Player): GameMode | undefined {
        const game = this.get(player)?.game;
        return game && game.status !== "disposed" ? game : undefined;
    }

    install() {
        onPlayerJoin(({ connection }) => this.join(connection));
        onPlayerReturn(({ connection }) => this.join(connection));
        onPlayerLeave(({ connection }) => this.leave(connection));
        onPlayerAway(({ connection }) => { const rec = this.players.get(playerKey(connection)); if (rec) rec.away = true; });
        onSpawn((player, pawn) => {
            this.spawns.set(player.slot, { entity: pawn.entity, at: this.now });
            const rec = this.get(player);
            if (!rec || !this.needsStand(rec)) return;
            rec.parkPending = true;
            // A revive (bankruptcy) holds still until parked; a first spawn is left alone.
            if (!rec.setupPending) { rec.revived = true; player.freeze(true); }
        });
    }

    async setHero(player: Player) {
        const hero = await preferredHero(player);
        // Re-check after the wait: they may have left, gone away, or pressed Spectate (no pawn either) meanwhile.
        const rec = this.get(player);
        if (hero === undefined || !rec || rec.away || this.isSpectating(rec)) return;
        const pawn = player.pawn();
        // A hero 0 pawn is the placeholder a seated player holds. Hyperline seats before the client
        // connects, so the picker never opens and this is the only place the hideout hero can land.
        if (pawn !== undefined && pawn.hero !== 0) return;
        player.selectHero(hero, 2);
    }

    join(connection: Connection) {
        if (!connection.bot) {
            this.setHero(connection.player);
        }
        const key = playerKey(connection);
        let rec = this.players.get(key);
        if (rec) {
            rec.connection = connection;
            rec.away = false;
        } else {
            const slot = connection.player.slot;
            rec = {
                key, connection, bot: connection.bot, away: false, ready: false, standSlot: this.reserved.get(slot) ?? this.freeStandSlot(),
                game: connection.bot ? null : this.live ?? this.newestFinished() ?? null,
                parkPending: true, setupPending: true, revived: false, heroId: 0,
            };
            this.reserved.delete(slot);
            this.players.set(key, rec);
        }
        rec.setupPending = true;
        if (this.needsStand(rec)) rec.parkPending = true;
    }

    leave(connection: Connection) {
        const key = playerKey(connection);
        const game = this.players.get(key)?.game;
        if (!this.players.delete(key)) return;
        this.spawns.delete(connection.player.slot);
        managedCameras.release(connection.player);
        this.closeLobbyCamera(connection.player);
        this.spectatorHudHidden.delete(key); // modlock gives the HUD back on leave
        if (game?.status === "live" && game.RosterEntryFor(key)) game.ForfeitPlayer(key);
        this.collect();
    }

    /** Players already in the game when the mod (re)starts; no onSpawn is coming for their heroes. */
    adoptExisting() {
        for (const connection of players()) {
            if (!connection.ready) continue;
            this.join(connection);
            this.spawns.set(connection.player.slot, { entity: connection.player.pawn()?.entity });
        }
    }

    /** Not seated in the live match, or out of it: the hero belongs on the stand. */
    private needsStand(rec: SessionPlayer) {
        return this.phaseOf(rec) !== "ingame" || rec.game?.IsAlive(rec.key) === false;
    }

    /** Alive, reported by onSpawn (a human's client crashes if its hero moves while connecting), and settled. */
    private heroSettled(rec: SessionPlayer): boolean {
        const pawn = rec.connection.player.pawn();
        if (!pawn || pawn.hero === 0 || pawn.health <= 0) return false;
        const spawn = this.spawns.get(rec.connection.player.slot);
        if (!rec.bot && pawn.entity !== spawn?.entity) return false;
        return spawn?.at === undefined || this.now - spawn.at >= SPAWN_SETTLE_SECONDS;
    }

    /** Hide the stock HUD and put the player on the lobby or match camera; unwatch first drops any camera left behind. */
    private trySetup(rec: SessionPlayer) {
        if (!rec.setupPending || rec.away || !this.heroSettled(rec)) return;
        const player = rec.connection.player;
        hideHud(player, HIDDEN_HUD);
        this.recentre(rec);
        if (!rec.bot) {
            freeCursor(player, true);
            if (!this.wantsManagedCamera(rec)) holdLobbyHero(player);
        }
        rec.setupPending = false;
        if (!rec.bot) console.log(`session: setup ${rec.connection.name}`);
        this.tryPark(rec); // a bot's park waits for this, so its turn sticks
    }

    /** True while this human is watching a live match and should use the managed follow camera. */
    private wantsManagedCamera(rec: SessionPlayer): boolean {
        return !rec.bot && !rec.away && rec.game?.status === "live";
    }

    private recentre(rec: SessionPlayer) {
        const player = rec.connection.player;
        managedCameras.release(player);
        this.closeLobbyCamera(player);
        player.unwatch();
        // The match camera is applied in syncMatchCameras once the follow pose is known.
        if (this.wantsManagedCamera(rec)) return;
        this.openLobbyCamera(rec);
    }

    /** Drop the stored lobby camera without closing a match camera that replaced it. */
    private forgetLobbyCamera(player: Player) {
        this.lobbyCameras.delete(player.slot);
    }

    private closeLobbyCamera(player: Player) {
        const camera = this.lobbyCameras.get(player.slot);
        if (!camera) return;
        camera.stop();
        this.lobbyCameras.delete(player.slot);
    }

    /**
     * Hold the lobby overview on a living hero with an entity camera, so the
     * mouse can stay free for READY and house rules. freeCamera is roaming
     * observe: it flies with the mouse and never shows that cursor. Bots and
     * heroless spectators still take the free camera.
     */
    private openLobbyCamera(rec: SessionPlayer) {
        const player = rec.connection.player;
        const pawn = player.pawn();
        if (!rec.bot && pawn && pawn.hero !== 0 && pawn.health > 0) {
            const camera = entityCamera(player, {
                position: BOARD_CAMERA.position,
                facing: BOARD_CAMERA.facing,
                instant: true,
                keepControls: false,
            });
            if (camera) {
                this.lobbyCameras.set(player.slot, camera);
                holdLobbyHero(player);
                freeCursor(player, true);
                return;
            }
        }
        player.freeCamera(BOARD_CAMERA.position, BOARD_CAMERA.facing);
        if (!rec.bot) {
            holdLobbyHero(player);
            freeCursor(player, true);
        }
    }

    /** Humans watching the live match share one follow camera; everyone else keeps the lobby camera. */
    private syncMatchCameras(now: number) {
        const live = this.live;
        if (!live || live.status !== "live") {
            managedCameras.releaseAll();
            return;
        }
        const viewers: Player[] = [];
        for (const rec of this.players.values()) {
            if (!this.wantsManagedCamera(rec)) continue;
            // Heroes wait until setup has hidden the HUD; heroless spectators never reach trySetup.
            if (rec.setupPending && this.hasHero(rec)) continue;
            // The match camera's unwatch closes the lobby camera; drop the handle
            // so a later stop cannot unwatch the follow camera.
            this.forgetLobbyCamera(rec.connection.player);
            viewers.push(rec.connection.player);
        }
        managedCameras.tick(live, viewers, now);
    }

    /** The stand: STAND.offset out from tiles 31-39, facing the board. Undefined until the board exists. */
    private standSlots() {
        if (this.stand) return this.stand;
        try {
            const all = Array.from({ length: 40 }, (_, i) => GetBoardTileLocation(i));
            const side = all.slice(31, 40);
            const along = vector.normalize(vector.sub(side[side.length - 1], side[0]));
            let out = vector.normalize({ x: -along.y, y: along.x, z: 0 });
            if (vector.dot(out, vector.sub(mean(side), mean(all))) < 0) out = vector.scale(out, -1);
            const origin = vector.add(mean(side), vector.scale(out, STAND.offset));
            return this.stand = Array.from({ length: STAND.slots }, (_, k) => {
                const position = vector.add(origin, vector.scale(along, (k - (STAND.slots - 1) / 2) * STAND.spacing));
                return { position, facing: { pitch: 0, yaw: vector.yawToward(position, vector.sub(position, out)), roll: 0 } };
            });
        } catch {
            return undefined; // board tiles not spawned yet
        }
    }

    private freeStandSlot(): number {
        const used = new Set([...this.players.values()].map(rec => rec.standSlot).concat([...this.reserved.values()]));
        let slot = 0;
        while (used.has(slot)) slot++;
        return slot;
    }

    /** Where to add a new bot: the next free stand slot. Pass the added bot to reserveStand. */
    botSpawn(): { standSlot: number; position: Vector } | undefined {
        const slots = this.standSlots();
        if (!slots) return undefined;
        const standSlot = this.freeStandSlot();
        return { standSlot, position: slots[standSlot % slots.length].position };
    }

    reserveStand = (player: Player, standSlot: number) => this.reserved.set(player.slot, standSlot);

    private park(rec: SessionPlayer) { rec.parkPending = true; this.tryPark(rec, true); }

    private tryPark(rec: SessionPlayer, revive = false) {
        const player = rec.connection.player;
        const pawn = player.pawn();
        const slots = this.standSlots();
        if (!rec.parkPending || !pawn || !slots) return;
        if (pawn.hero !== 0) rec.heroId = pawn.hero;
        // A dead hero can report hero 0, and Respawn cannot revive hero 0. SelectHero gives the last hero back.
        if (pawn.hero === 0 || pawn.health <= 0) {
            if (revive) {
                const hero = rec.heroId || heroes[0]?.id;
                if (pawn.hero === 0 && hero) player.selectHero(hero, 2);
                else if (pawn.health <= 0) player.respawn();
            }
            return;
        }
        // Bots park after their free camera: before it their brain turns the hero straight back.
        if (!this.heroSettled(rec) || (rec.bot && rec.setupPending)) return;
        const slot = slots[rec.standSlot % slots.length];
        // Bots take the plain teleport, which turns them; humans the zero-velocity one, which leaves their camera alone.
        if (rec.bot) player.teleport(slot.position, slot.facing);
        else player.teleport(slot.position, slot.facing, { x: 0, y: 0, z: 0 });
        if (rec.revived) {
            // A revive under the free camera never finishes spawning (no walking, no gravity);
            // freeze/unfreeze restores walking, after releasing spawned()'s hold.
            player.freeze(true);
            player.freeze(false);
            rec.revived = false;
        }
        player.heal(1_000_000);
        rec.parkPending = false;
    }

    setReady(player: Player, ready: boolean) {
        const rec = this.get(player);
        if (!rec || this.phaseOf(rec) !== "pregame") return;
        if (ready && (this.isSpectating(rec) || !this.hasHero(rec))) return; // spectators don't ready; no readying up before a hero is picked
        rec.ready = ready;
        if (!ready) this.countdownEndsAt = undefined;
    }

    /** Probe: the session players, for driving the lobby (leave postgame, ready up) between matches. */
    lobbyPlayers(): readonly SessionPlayer[] {
        return [...this.players.values()];
    }
    private pregame = () => [...this.players.values()].filter(rec => this.phaseOf(rec) === "pregame");

    /** Starts a match with everyone present in pregame; force (/start, autoStart) skips the human check. Returns why not. */
    startMatch(force: boolean): string | undefined {
        if (this.live) return "a match is already running";
        const pregame = this.pregame();
        // Spectators are never seated; the "away humans watch" line below makes them watchers.
        const seated = pregame.filter(rec => !rec.away && !this.isSpectating(rec)).sort((a, b) => a.connection.player.slot - b.connection.player.slot);
        if (!force && !seated.some(rec => !rec.bot)) return "nobody is in the lobby";
        if (seated.length < MIN_PLAYERS && !(force && flag("tools"))) return `need ${MIN_PLAYERS} players, have ${seated.length}`;
        for (const rec of seated) {
            const pawn = rec.connection.player.pawn();
            // A corpse can be teleported onto the board but cannot walk, so the next match waits until the hero is alive.
            if (!pawn || pawn.health <= 0 || pawn.hero === 0) return "a seated hero is not ready";
        }
        this.countdownEndsAt = undefined;
        const game = new GameMode(this.nextMatchId++, seated.map(rec => ({ key: rec.key, connection: rec.connection })), {
            onPostgame: (finished, result) => this.postgame(finished, result),
            onEliminated: (_game, entry) => { 
                const rec = this.players.get(entry.key);
                if (rec) this.park(rec); 
            },
        }, snapshotLobbyHouseRules());
        this.games.add(game);
        this.live = game;
        for (const rec of seated) {
            if (rec.revived) rec.connection.player.freeze(false); // still held by onSpawn
            Object.assign(rec, { ready: false, game, revived: false, parkPending: false }); // the match puppets the hero now
            // Bots still take the free camera so park/brain setup stays the same; humans switch after StartGame.
            if (!rec.setupPending && rec.bot) this.recentre(rec);
        }
        for (const rec of pregame) if (!rec.game && !rec.bot) rec.game = game; // away humans watch
        game.StartGame();
        this.syncMatchCameras(this.now);
        return undefined;
    }

    private postgame(game: GameMode, result: MatchResult) {
        if (this.live === game) this.live = undefined;
        this.lastResult = result;
        for (const rec of this.players.values()) {
            if (rec.game !== game) continue;
            if (rec.bot) rec.game = null; // bots skip the podium
            this.park(rec);
            if (!rec.bot && !rec.setupPending) this.recentre(rec);
        }
        this.collect();
    }

    /** "Back to lobby" for this player only. */
    leavePostgame(player: Player) {
        const rec = this.get(player);
        if (!rec || this.phaseOf(rec) !== "postgame") return;
        rec.game = this.live ?? null;
        rec.ready = false;
        if (!rec.setupPending) this.recentre(rec);
        this.collect();
    }

    /** Disposes finished matches nobody is on, and a live match with no humans left seated. */
    private collect() {
        for (const game of [...this.games]) {
            const attached = [...this.players.values()].filter(rec => rec.game === game);
            const keep = game.status === "live"
                ? attached.some(rec => !rec.bot && game.RosterEntryFor(rec.key))
                : attached.length > 0;
            if (keep) continue;
            if (game.status === "live") {
                console.log(`match ${game.matchId}: no humans left, ending it`);
                for (const rec of attached) { rec.game = null; this.park(rec); this.recentre(rec); }
            }
            game.Dispose();
            this.games.delete(game);
            if (this.live === game) this.live = undefined;
        }
    }

    private newestFinished = () => [...this.games].filter(g => g.status === "postgame").sort((a, b) => b.matchId - a.matchId)[0];

    frame(timeSeconds: number) {
        this.now = timeSeconds;
        for (const spawn of this.spawns.values()) spawn.at ??= timeSeconds; // adopted on reload: settle from now
        const sweep = timeSeconds - this.lastSweep >= 0.25; // revive dead heroes at most every 0.25s
        if (sweep) this.lastSweep = timeSeconds;
        for (const rec of this.players.values()) {
            // A hero picked before onSpawn could report it (selectHero right at join, or after unspectate)
            // has no matching spawn record; adopt it so heroSettled can pass once the settle time is up.
            if (!rec.bot) {
                const pawn = rec.connection.player.pawn();
                const spawn = this.spawns.get(rec.connection.player.slot);
                if (pawn && pawn.hero !== 0 && pawn.health > 0 && spawn?.entity !== pawn.entity) {
                    this.spawns.set(rec.connection.player.slot, { entity: pawn.entity, at: timeSeconds });
                }
            }
            const livePawn = rec.connection.player.pawn();
            if (livePawn && livePawn.hero !== 0) rec.heroId = livePawn.hero;
            this.tryPark(rec, sweep);
            this.trySetup(rec);
            this.syncSpectatorHud(rec);
            // A hero swap or spectate drops the hero: they are picking again (or spectating), so no longer ready.
            if (rec.ready && (!this.hasHero(rec) || this.isSpectating(rec))) rec.ready = false;
            if (!rec.bot && this.phaseOf(rec) === "pregame") this.logSpectating(rec);
        }
        this.syncMatchCameras(timeSeconds);
        this.holdLobbyHeroes();
        this.tickReady();
    }

    /** Reapply the match camera's input locks for anyone still on the lobby overview. */
    private holdLobbyHeroes() {
        for (const rec of this.players.values()) {
            if (rec.bot || rec.away || rec.setupPending) continue;
            if (this.wantsManagedCamera(rec)) continue;
            if (this.isSpectating(rec) || !this.hasHero(rec)) continue;
            holdLobbyHero(rec.connection.player);
        }
    }

    /**
     * A spectator has no hero, so trySetup never hides their stock HUD (top bar, souls and so on). Hide it
     * while they spectate; if they leave before a hero was ever set up, give the HUD back.
     */
    private syncSpectatorHud(rec: SessionPlayer) {
        if (rec.bot || rec.away) return;
        const hidden = this.spectatorHudHidden.has(rec.key);
        if (this.isSpectating(rec)) {
            if (!hidden && hideHud(rec.connection.player, HIDDEN_HUD)) this.spectatorHudHidden.add(rec.key);
        } else if (hidden) {
            this.spectatorHudHidden.delete(rec.key);
            if (rec.setupPending) hideHud(rec.connection.player, []);
        }
    }

    /** Logs a human joining or leaving the spectator team, with the controller team as evidence. */
    private logSpectating(rec: SessionPlayer) {
        const spectating = this.isSpectating(rec);
        if ((this.loggedSpectating.get(rec.key) ?? false) === spectating) return;
        this.loggedSpectating.set(rec.key, spectating);
        console.log(`lobby: ${rec.connection.name} ${spectating ? "is now spectating" : "left the spectators"}`);
    }

    private tickReady() {
        // Spectators are neither players nor ready-up blockers: the countdown only looks at the others.
        const present = this.pregame().filter(rec => !rec.away && !this.isSpectating(rec));
        const humans = present.filter(rec => !rec.bot);
        const countdown = flag("readyCountdown");
        if (this.live || present.length < MIN_PLAYERS
            || humans.length === 0 || !humans.every(rec => rec.ready)) {
            this.countdownEndsAt = undefined;
        } else if (countdown <= 0) {
            // 0: start as soon as everyone present is ready.
            const why = this.startMatch(false);
            if (why) console.log("ready start refused:", why);
        } else if (this.countdownEndsAt === undefined) {
            this.countdownEndsAt = this.now + countdown;
        } else if (this.now >= this.countdownEndsAt) {
            const why = this.startMatch(false);
            if (why) console.log("ready start refused:", why);
        }
    }

    /** First present human by slot. Away humans yield to the next present one; bots never host. */
    hostKey(): string {
        const humans = [...this.players.values()]
            .filter(rec => !rec.bot)
            .sort((a, b) => a.connection.player.slot - b.connection.player.slot);
        return (humans.find(rec => !rec.away) ?? humans[0])?.key ?? "";
    }

    isHost(player: Player): boolean {
        const rec = this.get(player);
        return !!rec && rec.key === this.hostKey();
    }

    /** Host-only, pregame-only. Returns why not, or undefined on success. */
    setLobbyHouseRule(player: Player, id: string, on: boolean): string | undefined {
        const why = this.houseRuleGate(player);
        if (why) return why;
        return setHouseRule(id, on);
    }

    applyLobbyHousePreset(player: Player, name: string): string | undefined {
        const why = this.houseRuleGate(player);
        if (why) return why;
        return applyHousePreset(name);
    }

    resetLobbyHouseRules(player: Player): string | undefined {
        const why = this.houseRuleGate(player);
        if (why) return why;
        return resetHouseRules();
    }

    spectate(player: Player): void {
        const rec = this.get(player);
        if (!rec || rec.bot || this.phaseOf(rec) !== "pregame") return;
        this.closeLobbyCamera(player);
        player.spectate();
        rec.ready = false;
        this.countdownEndsAt = undefined;
        this.controllerTeams = undefined;
        this.spawns.delete(player.slot);
    }

    /** Seat a lobby spectator again. A hero selection is what leaves the spectator team. */
    async unspectate(player: Player): Promise<void> {
        const rec = this.get(player);
        if (!rec || rec.bot || this.phaseOf(rec) !== "pregame" || !this.isSpectating(rec)) return;
        const hero = rec.heroId || await preferredHero(player) || heroes[0]?.id;
        const again = this.get(player);
        if (!hero || !again || this.phaseOf(again) !== "pregame" || !this.isSpectating(again)) return;
        player.selectHero(hero, 2);
        again.ready = false;
        again.setupPending = true;
        again.parkPending = true;
        this.controllerTeams = undefined;
        this.spawns.delete(player.slot);
    }

    /** Match rules are frozen; a dev flag can still turn the same behaviour on for testing. */
    private ruleOn(player: Player, id: string): boolean {
        const game = this.viewedGame(player);
        if (game) return game.ruleOn(id);
        return houseRuleStates()[id]?.on === true;
    }

    private viewedHouseRules(player: Player): Record<string, HouseRuleState> {
        const game = this.viewedGame(player);
        if (!game) return houseRuleStates();
        const frozen = statesFromSnapshot(game.houseRules);
        for (const id of Object.keys(frozen)) {
            if (flagExists(id) && flagValue(id) === true) frozen[id] = { live: frozen[id].live, on: true };
        }
        return frozen;
    }

    private houseRuleGate(player: Player): string | undefined {
        const rec = this.get(player);
        if (!rec) return "not in the lobby";
        if (this.phaseOf(rec) !== "pregame") return "house rules can only change in the lobby";
        if (!this.isHost(player)) return "only the host can change house rules";
        return undefined;
    }

    viewFor(player: Player): SessionView | undefined {
        const rec = this.get(player);
        if (!rec) return undefined;
        const roster = this.roster();
        const last = this.lastResult;
        const hostKey = this.hostKey();
        return {
            you: { key: rec.key, phase: this.phaseOf(rec), ready: rec.ready, hasHero: this.hasHero(rec), spectating: this.isSpectating(rec), matchId: rec.game?.matchId ?? -1 },
            tools: flag("tools"),
            tradeMustCoverDebt: this.ruleOn(player, "tradeMustCoverDebt"),
            liveMatchId: this.live?.matchId ?? -1,
            countdown: this.countdownEndsAt === undefined ? -1 : Math.max(0, Math.ceil(this.countdownEndsAt - this.now)),
            players: roster,
            postgameCount: roster.filter(p => p.phase === "postgame" && !p.bot).length,
            lastResult: last && {
                matchId: last.matchId,
                winnerName: last.placements.find(p => p.key === last.winnerKey)?.name ?? "",
                winnerHero: last.winnerHero ?? "",
            },
            hostKey,
            youAreHost: rec.key === hostKey,
            houseRules: this.viewedHouseRules(player),
            housePreset: currentHousePreset(),
        };
    }

    /** The player list every view shares, built once per frame. */
    private roster(): SessionViewPlayer[] {
        if (this.rosterCache?.at === this.now) return this.rosterCache.list;
        const list = [...this.players.values()]
            .sort((a, b) => a.connection.player.slot - b.connection.player.slot)
            .map(rec => ({
                key: rec.key, name: rec.connection.name, steamId: rec.bot ? "0" : rec.key, bot: rec.bot, away: rec.away,
                ready: rec.ready, spectating: this.isSpectating(rec), phase: this.phaseOf(rec), heroId: rec.connection.player.pawn()?.hero ?? 0,
                matchId: rec.game?.matchId ?? -1,
            }));
        this.rosterCache = { at: this.now, list };
        return list;
    }
}

export const session = new Session();
