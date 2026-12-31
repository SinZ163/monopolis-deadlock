// Feature/test flags, set from the args passed to onStart:
//   modlock dev --watch modlock -- test
//   modlock dev --watch modlock -- auction bots=2 no-randomOwnership
// Each arg is `name`, `name=value`, `no-name`, a preset name, or `no-preset` (turns off the
// flags that preset sets itself; presets it includes are left alone). Everything defaults to
// off, so a published session (no args) runs with none of this.
// This is a leaf module: it must not import game code (keeps main.ts <-> GameMode.ts acyclic).
// To add a flag, add one line to SPEC (and to a preset if wanted), then read it with flag("name").

type BoolSpec = { readonly kind: "bool"; readonly default: boolean; readonly help: string };
type IntSpec = { readonly kind: "int"; readonly default: number; readonly help: string };

const SPEC = {
    tools:              { kind: "bool", default: false, help: "Any player can act for whoever's turn/bid/trade it is" },
    randomOwnership:    { kind: "bool", default: false, help: "Dev/test: randomise property ownership at StartGame" },
    startAuction:       { kind: "bool", default: false, help: "Dev/test: skip the first roll and auction a random unowned property" },
    tradeAutoConfirm:   { kind: "bool", default: false, help: "A trade 'confirm' accepts for every participant" },
    tradeMustCoverDebt: { kind: "bool", default: false, help: "Dev/test: a trade must leave an in-debt player able to pay what they owe" },
    freeParking:        { kind: "bool", default: false, help: "Dev/test: Free Parking starts empty, and taxes, jail fines, repairs, and bank card fees gather there" },
    shortTimer:         { kind: "bool", default: false, help: "Dev/test: 20-minute match clock" },
    suddenDeath:        { kind: "bool", default: false, help: "Dev/test: 45-minute match clock" },
    bots:               { kind: "int",  default: 0,     help: "Bots to spawn when the world loads" },
    readyCountdown:     { kind: "int",  default: 5,     help: "Seconds after everyone in the lobby is ready before the match starts (0 = at once)" },
    autoStart:          { kind: "bool", default: false, help: "Whether to auto start the game on load" },
    autoGameEnd:        { kind: "bool", default: false, help: "Whether to auto end the game after it starts to force the winner screen"},
    heroNotRequired:    { kind: "bool", default: false, help: "Whether to skip the hero checks for a session (Useful for sandbox)"},
    runProbe:           { kind: "bool", default: false, help: "Run the probe scenarios (modlock/tests) once the match is live, then quit"},
} as const satisfies Record<string, BoolSpec | IntSpec>;

// A preset expands to more args. `test` matches `modlock dev --watch modlock -- test`.
const PRESETS: Record<string, readonly string[]> = {
    test:    ["tools", "randomOwnership", "tradeAutoConfirm", "bots=5"],
    auction: ["test", "startAuction"],
    // `modlock dev --sandbox modlock -- probe` (tests/probe.mjs): the logic probe in the sandbox.
    probe:   ["tools", "tradeAutoConfirm", "bots=3", "heroNotRequired", "autoStart", "runProbe", "readyCountdown=0"],
};

export type FlagName = keyof typeof SPEC;
type FlagValue<K extends FlagName> = (typeof SPEC)[K]["kind"] extends "int" ? number : boolean;
type FlagValues = { -readonly [K in FlagName]: FlagValue<K> };

export interface SetFlagOptions {
    /** Flags this caller may not turn off (set back to their default). Attempts are skipped with a note. */
    readonly protect?: readonly FlagName[];
}
export interface SetFlagResult {
    /** Set when the arg couldn't be understood; nothing after the error was applied. */
    readonly error?: string;
    /** Things that were skipped on purpose, such as a protected flag. */
    readonly notes: readonly string[];
}

/**
 * Options for /flag and its saved overrides. Nothing is protected: tools can be switched off for a while
 * (/flag no-tools), and /flag keeps working because it only needs tools to have been on at some point
 * (toolsEverEnabled). A session launched without tools can never turn it on this way.
 */
export const FROM_COMMAND: SetFlagOptions = { protect: [] };

const NAMES = Object.keys(SPEC) as FlagName[];
const byLower: Record<string, FlagName> = {};
for (const n of NAMES) byLower[n.toLowerCase()] = n;

function defaults(): FlagValues {
    const out = {} as Record<FlagName, number | boolean>;
    for (const n of NAMES) out[n] = SPEC[n].default;
    return out as FlagValues;
}

let values = defaults();
let started = false;
/** Latches once tools has been on (from the launch args or /flag); gates /flag so it survives tools being turned off. */
let toolsEnabledOnce = false;

export function toolsEverEnabled(): boolean {
    return toolsEnabledOnce;
}

/** Current value of a flag. Read it at call time, not in a module-level const (that runs before onStart). */
export function flag<K extends FlagName>(name: K): FlagValue<K> {
    if (!started) console.log(`flags: "${name}" read before onStart, using the default`);
    return values[name];
}

/** True when `name` is a flag in this build. In-flight house rules stay placeholders until their flag lands. */
export function flagExists(name: string): name is FlagName {
    return Object.prototype.hasOwnProperty.call(SPEC, name);
}

/** Bool/int value of a flag by string name, or undefined when this build has no such flag. */
export function flagValue(name: string): boolean | number | undefined {
    if (!flagExists(name)) return undefined;
    return flag(name);
}

function splitArg(arg: string): { key: string; raw: string | undefined } {
    const eq = arg.indexOf("=");
    return {
        key: (eq === -1 ? arg : arg.slice(0, eq)).trim(),
        raw: eq === -1 ? undefined : arg.slice(eq + 1).trim(),
    };
}

/** true / false for an on/off value (no value means on), undefined when it isn't one. */
function parseBool(raw: string | undefined): boolean | undefined {
    if (raw === undefined || raw === "1" || raw === "true" || raw === "on") return true;
    if (raw === "0" || raw === "false" || raw === "off") return false;
    return undefined;
}

function assign(name: FlagName, value: number | boolean, protect: readonly FlagName[], notes: string[]): void {
    const v = values as Record<FlagName, number | boolean>;
    if (protect.indexOf(name) !== -1 && value === SPEC[name].default && v[name] !== value) {
        notes.push(`${name} can't be turned off from /flag; relaunch without it after --`);
        return;
    }
    v[name] = value;
    if (name === "tools" && value === true) toolsEnabledOnce = true;
}

function apply(arg: string, protect: readonly FlagName[], notes: string[], depth: number): string | undefined {
    let { key, raw } = splitArg(arg);
    if (raw === undefined && key.toLowerCase().startsWith("no-")) {
        key = key.slice(3);
        raw = "false";
    }

    const preset = PRESETS[key.toLowerCase()];
    if (preset) {
        const on = parseBool(raw);
        if (on === undefined) return `preset "${key}" wants true/false, got "${raw}"`;
        if (on) {
            if (depth > 4) return `preset loop at "${key}"`;
            for (const a of preset) {
                const err = apply(a, protect, notes, depth + 1);
                if (err) return err;
            }
        } else {
            // Turn off only the flags this preset sets itself; presets it includes stay as they are.
            for (const a of preset) {
                const inner = splitArg(a).key.toLowerCase();
                if (PRESETS[inner]) continue;
                const name = byLower[inner];
                if (!name) return `preset "${key}" names unknown flag "${inner}"`;
                assign(name, SPEC[name].default, protect, notes);
            }
        }
        return undefined;
    }

    const name = byLower[key.toLowerCase()];
    if (!name) return `unknown flag "${key}" (flags: ${NAMES.join(", ")}; presets: ${Object.keys(PRESETS).join(", ")})`;
    if (SPEC[name].kind === "bool") {
        const on = parseBool(raw);
        if (on === undefined) return `"${name}" wants true/false, got "${raw}"`;
        assign(name, on, protect, notes);
    } else {
        const n = Number(raw);
        // `no-bots` / `bots=false` reset an int flag to its default.
        if (raw === "false" || raw === "off") assign(name, SPEC[name].default, protect, notes);
        else if (raw === undefined || raw === "" || !Number.isInteger(n)) return `"${name}" wants a whole number, got "${raw}"`;
        else assign(name, n, protect, notes);
    }
    return undefined;
}

/** Applies one `name`, `name=value`, `no-name`, preset or `no-preset`. */
export function setFlag(arg: string, options: SetFlagOptions = {}): SetFlagResult {
    const notes: string[] = [];
    const error = apply(arg, options.protect ?? [], notes, 0);
    return { error, notes };
}

/** Resets to defaults, then applies each command-line arg in order (nothing protected). Call from onStart. */
export function applyArgs(args: readonly string[]): void {
    values = defaults();
    toolsEnabledOnce = false;
    for (const a of args) {
        const { error, notes } = setFlag(a);
        if (error) console.log(`flags: ${error}`);
        for (const note of notes) console.log(`flags: ${note}`);
    }
    started = true;
    console.log(`flags: ${describeFlags()}`);
}

/** The flags that differ from their defaults, e.g. "tools=true bots=5". */
export function describeFlags(): string {
    return NAMES.filter(n => values[n] !== SPEC[n].default)
        .map(n => `${n}=${values[n]}`)
        .join(" ") || "(all defaults)";
}