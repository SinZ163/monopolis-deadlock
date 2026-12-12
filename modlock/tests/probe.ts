/**
 * Monopolis probe: the modlock probe pattern (docs: guides/testing, "In the game"). Started with the
 * `probe` preset (`modlock dev --sandbox ... -- probe`), it waits for the match to go live, then runs
 * every scenario in scenarios.ts against the live GameMode, frame by frame, through the same console
 * lines a player or the HUD runner sends. It logs one `PROBE PASS|FAIL <name>` line per scenario and
 * ends with ProbeRun's `Monopolis probe PASS|FAIL` verdict. tests/probe.mjs runs it and reads the log.
 */
import { ProbeRun, type Player } from "modlock";
import { FreshMatchRun } from "./freshMatch";
import { gameCommands, type GameMode } from "../GameMode";
import { buildSnapshot, runDebugCommand } from "../debug";
import { FROM_COMMAND, setFlag } from "../flags";
import { mismatches, RESET, scenarios, type Scenario, type Step } from "./scenarios";

const TIMEOUT = 900; // seconds for the whole run

interface Cursor {
    scenario: number;
    step: number;
    /** When the current check step started waiting (game seconds). */
    since?: number;
    failures: string[];
    passed: number;
    /** Set while a fresh match is being started before the current scenario. */
    fresh?: FreshMatchRun;
    /** Scenario index whose fresh match has been started/finished. */
    freshFor?: number;
}

/** Send one console line as `player`, the way main.ts routes it. */
function dispatch(game: GameMode, player: Player, line: string): void {
    const space = line.indexOf(" ");
    const name = space === -1 ? line : line.slice(0, space);
    const args = space === -1 ? "" : line.slice(space + 1);
    if (name === "flag") {
        // The same /flag the console has (main.ts), without the chat notes.
        const { error } = setFlag(args, FROM_COMMAND);
        if (error) throw new Error(error);
        return;
    }
    if (name === "monopolis_debug") {
        runDebugCommand(game.CreateDebugHost(), player, args);
        return;
    }
    const handler = gameCommands[name];
    if (!handler) throw new Error(`probe: unknown command ${name}`);
    handler(game, player, args);
}

function stepsOf(scenario: Scenario): Step[] {
    return scenario.noReset ? [...scenario.steps] : [...RESET, ...scenario.steps];
}


export class MonopolisProbe {
    private readonly run = new ProbeRun("Monopolis", TIMEOUT);
    private readonly cursor: Cursor = { scenario: 0, step: 0, failures: [], passed: 0 };
    private readonly only: string | undefined;
    private lastLiveMatchId = -1;

    constructor(only?: string) {
        this.only = only;
    }

    tick(game: GameMode | undefined, now: number): void {
        if (game && game.status === "live") this.lastLiveMatchId = game.matchId;
        const label = scenarios[this.cursor.scenario]?.name ?? "verdict";
        this.run.tick(now, label, () => this.advance(game, now));
    }

    /** Runs steps until one has to wait for a later frame. True / failure string ends the probe. */
    private advance(game: GameMode | undefined, now: number): boolean | string {
        const cur = scenarios[this.cursor.scenario];
        if (cur && cur.freshMatch && !this.cursor.fresh && this.cursor.freshFor !== this.cursor.scenario && this.cursor.step === 0 && !(this.only && !cur.name.includes(this.only))) {
            for (const f of cur.flags ?? []) {
                const { error } = setFlag(f, FROM_COMMAND);
                if (error) console.log(`PROBE flag ${f}: ${error}`);
            }
            this.cursor.fresh = new FreshMatchRun(now, this.lastLiveMatchId);
        }
        if (this.cursor.fresh) {
            const done = this.freshDone(now);
            if (done !== true) return done;
        }
        if (!game || game.status !== "live") return false;
        const player = game.roster[0]?.connection.player;
        if (!player) return "no seated player to act as";
        const c = this.cursor;
        for (;;) {
            const scenario = scenarios[c.scenario];
            if (!scenario) {
                console.log(`PROBE SUMMARY ${c.passed} passed, ${c.failures.length} failed`);
                return c.failures.length === 0 ? true : `failed: ${c.failures.join(", ")}`;
            }
            if (this.only && !scenario.name.includes(this.only)) {
                c.scenario += 1;
                continue;
            }
            if (scenario.freshMatch && c.freshFor !== c.scenario) return false; // start of advance runs the fresh match
            const steps = stepsOf(scenario);
            const step = steps[c.step];
            if (step === undefined) {
                console.log(`PROBE PASS ${scenario.name}`);
                c.passed += 1;
                this.next();
                if (scenarios[c.scenario]?.freshMatch) return false;
                continue;
            }
            if (typeof step === "string") {
                try {
                    dispatch(game, player, step);
                } catch (e) {
                    this.fail(scenario, `"${step}" threw ${String(e)}`);
                    continue;
                }
                c.step += 1;
                continue;
            }
            if (!step.expect) {
                // HUD-only check: only the HUD runner has something to look at.
                c.step += 1;
                continue;
            }
            c.since ??= now;
            const diff = mismatches(step.expect, buildSnapshot(game.CreateDebugHost()));
            if (diff.length === 0) {
                c.since = undefined;
                c.step += 1;
                continue;
            }
            if (now - c.since > (step.within ?? 3)) {
                this.fail(scenario, `step ${c.step - RESET.length + 1}: ${diff.join("; ")}`);
                continue;
            }
            return false;
        }
    }

    /** Drive the shared fresh-match sequence; logs PROBE FRESH / PROBE FAIL. True when the new match is live. */
    private freshDone(now: number): boolean | string {
        const c = this.cursor;
        const scenario = scenarios[c.scenario];
        const result = c.fresh!.tick(now);
        if (result === "waiting") return false;
        const from = c.fresh!.from;
        c.fresh = undefined;
        c.freshFor = c.scenario;
        if (result === "clean") {
            console.log(`PROBE FRESH ${scenario?.name}: after match ${from}, new match live and clean`);
            return true;
        }
        console.log(`PROBE FAIL ${scenario?.name}: ${result}`);
        c.failures.push(scenario?.name ?? "fresh");
        this.next();
        return false;
    }
    private fail(scenario: Scenario, reason: string): void {
        console.log(`PROBE FAIL ${scenario.name}: ${reason}`);
        this.cursor.failures.push(scenario.name);
        this.next();
    }

    private next(): void {
        // Back to the probe preset's baseline: undo the scenario's flags, and tools in case it failed with tools off.
        for (const f of scenarios[this.cursor.scenario]?.flags ?? []) setFlag("no-" + f.split("=")[0], FROM_COMMAND);
        setFlag("tools", FROM_COMMAND);
        this.cursor.scenario += 1;
        this.cursor.step = 0;
        this.cursor.since = undefined;
    }
}
