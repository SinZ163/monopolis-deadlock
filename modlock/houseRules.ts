import "../src/common/common";

const { HOUSE_RULES, HOUSE_RULE_PRESETS, houseRuleById, matchingHousePreset } = MonopolisHouseRules;

/** Lobby choices. Copied onto a GameMode at start and then left unchanged. */
const lobbyOn: Record<string, boolean> = {};
/** Last preset the host applied, so Classic and Speed can share an empty rule set. */
let appliedPreset = "classic";

export function houseRuleIsLive(rule: HouseRuleDef): boolean {
    return rule.implemented === true;
}

export function houseRuleIsOn(rule: HouseRuleDef): boolean {
    return houseRuleIsLive(rule) && lobbyOn[rule.id] === true;
}

export function houseRuleStates(): Record<string, HouseRuleState> {
    const out: Record<string, HouseRuleState> = {};
    for (const rule of HOUSE_RULES) {
        const live = houseRuleIsLive(rule);
        out[rule.id] = { live, on: live && houseRuleIsOn(rule) };
    }
    return out;
}

export function currentHousePreset(): string {
    const onIds = HOUSE_RULES.filter(houseRuleIsOn).map(rule => rule.id);
    const preset = HOUSE_RULE_PRESETS[appliedPreset];
    if (preset && preset.slice().sort().join(",") === onIds.slice().sort().join(",")) return appliedPreset;
    return matchingHousePreset(onIds);
}

/** Frozen snapshot of implemented lobby rules, for a new GameMode. */
export function snapshotLobbyHouseRules(): Record<string, boolean> {
    const out: Record<string, boolean> = {};
    for (const rule of HOUSE_RULES) {
        if (houseRuleIsLive(rule)) out[rule.id] = houseRuleIsOn(rule);
    }
    // Deterministic fallback if both clocks somehow arrived enabled.
    if (out.shortTimer && out.suddenDeath) out.suddenDeath = false;
    return out;
}

export function statesFromSnapshot(snapshot: Readonly<Record<string, boolean>>): Record<string, HouseRuleState> {
    const out: Record<string, HouseRuleState> = {};
    for (const rule of HOUSE_RULES) {
        const live = houseRuleIsLive(rule);
        out[rule.id] = { live, on: live && snapshot[rule.id] === true };
    }
    return out;
}

/** Host-only lobby toggle. Placeholders and unknown ids are refused. Does not touch flags. */
export function setHouseRule(id: string, on: boolean): string | undefined {
    const rule = houseRuleById(id);
    if (!rule) return `unknown house rule "${id}"`;
    if (!houseRuleIsLive(rule)) return `${rule.name} is not in this build`;
    lobbyOn[rule.id] = on;
    // Short Timer and Sudden Death are two lengths of the same match clock.
    if (on && id === "shortTimer") lobbyOn.suddenDeath = false;
    if (on && id === "suddenDeath") lobbyOn.shortTimer = false;
    appliedPreset = "custom";
    return undefined;
}

export function resetHouseRules(): string | undefined {
    for (const rule of HOUSE_RULES) {
        if (houseRuleIsLive(rule)) lobbyOn[rule.id] = false;
    }
    appliedPreset = "classic";
    return undefined;
}

export function applyHousePreset(name: string): string | undefined {
    const preset = HOUSE_RULE_PRESETS[name];
    if (!preset) return `unknown preset "${name}"`;
    resetHouseRules();
    for (const id of preset) {
        const error = setHouseRule(id, true);
        if (error) return error;
    }
    appliedPreset = name;
    return undefined;
}
