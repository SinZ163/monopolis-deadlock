/**
 * Fresh match for tests: end the live match for real (forfeit down to one player, so it goes through
 * onPostgame), send everyone still on the podium back to the lobby, ready the humans, and let the ready
 * countdown start a new GameMode. Then check the new match is clean. Used by the in-mod probe
 * (probe.ts, scenarios with `freshMatch: true`) and by the UI runner (tests/ui.mjs) through the
 * `monopolis_test_freshmatch` console command, which works with no live match.
 */
import { session } from "../session";
import { buildSnapshot, runDebugCommand } from "../debug";
import type { GameMode } from "../GameMode";

export const FRESH_TIMEOUT = 60; // seconds

export class FreshMatchRun {
    private phase: "end" | "lobby" | "live" = "end";
    private readonly since: number;
    private readonly oldMatchId: number;

    constructor(now: number, lastLiveMatchId: number) {
        this.since = now;
        this.oldMatchId = lastLiveMatchId;
    }

    /** Call once per frame. "waiting", "clean", or a failure reason. */
    tick(now: number): "waiting" | "clean" | string {
        if (now - this.since > FRESH_TIMEOUT) return `fresh match timed out in "${this.phase}"`;
        const live = session.live;
        if (this.phase === "end") {
            if (live && live.status === "live") {
                endLiveMatch(live);
                return "waiting";
            }
            this.phase = "lobby";
        }
        if (this.phase === "lobby") {
            for (const rec of session.lobbyPlayers()) {
                if (session.phaseOf(rec) === "postgame") session.leavePostgame(rec.connection.player);
            }
            for (const rec of session.lobbyPlayers()) {
                if (!rec.bot && session.phaseOf(rec) === "pregame" && !rec.ready) session.setReady(rec.connection.player, true);
            }
            this.phase = "live";
            return "waiting";
        }
        if (!live || live.status !== "live" || live.matchId === this.oldMatchId) return "waiting";
        const problems = cleanProblems(live);
        return problems.length ? `fresh match ${live.matchId} not clean: ${problems.join("; ")}` : "clean";
    }

    get from(): number {
        return this.oldMatchId;
    }
}

/** Forfeit every alive player but one, after clearing the board so no bankruptcy queues title auctions. */
function endLiveMatch(game: GameMode): void {
    const host = game.CreateDebugHost();
    const alive = Object.values(host.playerState.GetAllValues()).filter(ps => ps.alive);
    if (alive.length <= 1) return;
    const actor = game.roster[0]?.connection.player;
    if (!actor) return;
    runDebugCommand(host, actor, `reset ${alive[0].pID}`);
    for (const ps of alive.slice(1)) runDebugCommand(host, actor, `forfeit ${ps.pID}`);
}

export function cleanProblems(game: GameMode): string[] {
    const snap = buildSnapshot(game.CreateDebugHost());
    const problems: string[] = [];
    for (const [id, alive] of Object.entries(snap.alive)) if (!alive) problems.push(`player ${id} not alive`);
    for (const [id, money] of Object.entries(snap.money)) if (money !== 1500) problems.push(`player ${id} money ${money}`);
    for (const [tile, owner] of Object.entries(snap.owner)) if (owner !== -1) problems.push(`${tile} owned by ${owner}`);
    if (snap.trade) problems.push("a trade is open");
    if (snap.ui !== "n/a") problems.push(`ui ${snap.ui}`);
    return problems;
}