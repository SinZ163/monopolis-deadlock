// Fast tests of the shared rules in src/common/common.ts (resolveLanding, getDebt, allowedActions), no game.
// common.ts is a global script, so it is type-stripped and run in a fresh VM context.
//   node tests/unit.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { stripTypeScriptTypes } from "node:module";
import { ROOT } from "./lib/modlock.mjs";
import { mismatches } from "../modlock/tests/scenarios.ts";

const source = fs.readFileSync(path.join(ROOT, "src/common/common.ts"), "utf8");
const context = vm.createContext({ console });
vm.runInContext(stripTypeScriptTypes(source, { mode: "transform" }), context, { filename: "common.ts" });
const { TilesObj, resolveLanding, getDebt, allowedActions, isTradeParticipant, tradeGroupLocked, keepFeeShortfall } = context.MonopolisCommon;

// --- fixtures -------------------------------------------------------------------------------------
const players = (over = {}) => [0, 1, 2, 3].map((pID) => ({
    pID, money: 1500, location: 0, jailed: 0, jailCards: [], alive: true, heroId: 0, ...(over[pID] ?? {}),
}));
const ownership = (owned = {}) => {
    const out = {};
    for (const tile of Object.values(TilesObj)) {
        if (tile.type === "property" || tile.type === "railroad" || tile.type === "utility") out[tile.id] = { owner: -1, houseCount: 0 };
    }
    for (const [id, v] of Object.entries(owned)) out[id] = typeof v === "number" ? { owner: v, houseCount: 0 } : v;
    return out;
};
const landed = (property, modifiers, rolls = []) => ({ type: "landed", pID: 0, rolls, property, ...(modifiers ? { modifiers } : {}) });
const teleport = (category) => ({ teleport: { category, deck: "chance", card: { type: "teleport_category", dest: category, text: "x" } } });
const card = (c) => ({ type: "card_result", pID: 0, rolls: [], deck: "communitychest", card: c });
const jailed = (modifiers) => ({ type: "jailed", pID: 0, rolls: [], indicators: {}, ...(modifiers ? { modifiers } : {}) });

/** One case: compute `what` for a turn, expect a subset match. */
const cases = [
    // resolveLanding
    { name: "landing unowned -> buy", turn: landed("teal1"), landing: { kind: "buy" } },
    { name: "landing own -> free", turn: landed("teal1"), own: { teal1: 0 }, landing: { kind: "free", why: "own" } },
    { name: "landing mortgaged -> free", turn: landed("teal1"), own: { teal1: { owner: 1, houseCount: -1 } }, landing: { kind: "free", why: "mortgaged" } },
    { name: "landing owner out -> free", turn: landed("teal1"), own: { teal1: 1 }, players: { 1: { alive: false } }, landing: { kind: "free", why: "owner_out" } },
    { name: "landing rent", turn: landed("teal1"), own: { teal1: 1 }, landing: { kind: "rent", creditor: 1, amount: 6, aux: false } },
    { name: "railroad 2 owned rent", turn: landed("railroad1"), own: { railroad1: 1, railroad2: 1 }, landing: { kind: "rent", amount: 50 } },
    { name: "railroad card doubles rent", turn: landed("railroad1", teleport("railroad")), own: { railroad1: 1 }, landing: { kind: "rent", amount: 50 } },
    { name: "utility card before roll -> roll", turn: landed("utility1", teleport("utility")), own: { utility1: 1 }, landing: { kind: "roll" }, debt: null, caps: { roll: true, pay: false, endTurn: false } },
    { name: "utility card after roll -> 10x aux", turn: landed("utility1", { ...teleport("utility"), auxRoll: { dice1: 3, dice2: 4 } }), own: { utility1: 1 },
      landing: { kind: "rent", creditor: 1, amount: 70, aux: true }, debt: { amount: 70, creditor: 1, reason: "auxroll" } },
    { name: "tax -> rent to bank", turn: landed("tax1"), landing: { kind: "rent", creditor: -1, amount: 200 }, debt: { amount: 200, creditor: -1, reason: "tax" } },
    { name: "tax debug override", turn: landed("tax1", { debugBankDebt: { amount: 350 } }), debt: { amount: 350, reason: "tax" } },
    // getDebt / allowedActions
    { name: "rent affordable caps", turn: landed("teal1"), own: { teal1: 1 }, caps: { pay: true, bankrupt: false, trade: false, endTurn: false } },
    { name: "rent unaffordable caps", turn: landed("teal1"), own: { teal1: 1 }, players: { 0: { money: 5 } }, caps: { pay: false, bankrupt: true, trade: true, renovateSell: true } },
    { name: "free landing mid-debt: end turn only", turn: landed("teal1"), own: { teal1: 0 }, debt: null, caps: { endTurn: true, trade: false, renovateSell: false } },
    { name: "unowned: buy only", turn: landed("teal1"), caps: { buy: true, endTurn: false, pay: false } },
    { name: "fee card", turn: card({ type: "money_lose", value: 50, text: "x" }), debt: { amount: 50, creditor: -1, reason: "card_fee" }, caps: { pay: true, acknowledge: false } },
    { name: "fee card unaffordable", turn: card({ type: "money_lose", value: 50, text: "x" }), players: { 0: { money: 10 } }, caps: { pay: false, bankrupt: true } },
    { name: "pay-others card counts alive", turn: card({ type: "money_lose_others", value: 50, text: "x" }), players: { 3: { alive: false } }, debt: { amount: 100 } },
    { name: "plain card: acknowledge", turn: card({ type: "money_gain", value: 50, text: "x" }), debt: null, caps: { acknowledge: true, pay: false } },
    { name: "jail early pay is optional", turn: jailed(), debt: null, caps: { pay: true, roll: true, bankrupt: false } },
    { name: "jail early pay unaffordable: no bankruptcy", turn: jailed(), players: { 0: { money: 10 } }, debt: null, caps: { pay: false, bankrupt: false, roll: true } },
    { name: "jail preRolled forced fine", turn: jailed({ preRolled: true }), debt: { amount: 50, creditor: -1, reason: "jail_fine" }, caps: { pay: true, roll: false } },
    { name: "jail preRolled unaffordable", turn: jailed({ preRolled: true }), players: { 0: { money: 10 } }, caps: { pay: false, bankrupt: true, trade: true } },
    { name: "jail card usable", turn: jailed(), players: { 0: { jailCards: ["chance"] } }, caps: { useJailCard: true } },
    { name: "endturn caps", turn: { type: "endturn", pID: 0, rolls: [] }, caps: { endTurn: true, trade: true, renovateBuy: true, roll: false } },
    { name: "start caps", turn: { type: "start", pID: 0, rolls: [] }, caps: { roll: true, endTurn: false, trade: false } },
    { name: "moving: nothing", turn: { type: "moving", pID: 0, rolls: [], destination: 5 }, debt: null,
      caps: { pay: false, acknowledge: false, buy: false, trade: false, bankrupt: false, endTurn: false, roll: false } },
    { name: "trade modal: all caps off", turn: landed("teal1"), own: { teal1: 1 }, ui: { type: "trade" }, caps: { pay: false, trade: false, bankrupt: false } },
    { name: "bankrupt confirm modal: all caps off", turn: landed("teal1"), own: { teal1: 1 }, players: { 0: { money: 1 } }, ui: { type: "bankrupt_confirm" }, caps: { bankrupt: false } },
    { name: "mortgage decision interest", turn: { type: "endturn", pID: 0, rolls: [] }, own: { brown1: { owner: 0, houseCount: -1 } },
      task: { id: 1, type: "mortgage_decision", actor: 0, property: "brown1", source: "trade" }, debt: { amount: 3, creditor: -1, reason: "mortgage_interest" }, caps: { pay: false, endTurn: false } },
    { name: "pay_debt task", turn: { type: "endturn", pID: 0, rolls: [] }, task: { id: 1, type: "pay_debt", actor: 0, amount: 10, creditor: 2, reason: "birthday" },
      debt: { amount: 10, creditor: 2, reason: "birthday" }, caps: { pay: true, endTurn: false } },
];

const prop = (property, from, to) => ({ type: "property", property, from, to });
const souls = (money, from, to) => ({ type: "money", money, from, to });
/** keepFeeShortfall: 10% of mortgage value, summed per receiver, against post-trade cash. */
const keepCases = [
    { name: "keep fee affordable at exact cash", offers: [prop("brown1", 1, 0)], cash: { 0: 3 }, mortgaged: ["brown1"], short: [] },
    { name: "keep fee unaffordable", offers: [prop("brown1", 1, 0)], cash: { 0: 2 }, mortgaged: ["brown1"], short: [{ pID: 0, postTradeCash: 2, keepFees: 3 }] },
    { name: "incoming cash makes the keep fee affordable", offers: [prop("brown1", 1, 0), souls(1, 1, 0)], cash: { 0: 2, 1: 1500 }, mortgaged: ["brown1"], short: [] },
    { name: "incoming cash still one soul short", offers: [prop("brown1", 1, 0), souls(1, 2, 0)], cash: { 0: 1 }, mortgaged: ["brown1"], short: [{ pID: 0, postTradeCash: 2, keepFees: 3 }] },
    { name: "multiple mortgaged properties sum their fees", offers: [prop("brown1", 1, 0), prop("brown2", 1, 0)], cash: { 0: 5 }, mortgaged: ["brown1", "brown2"], short: [{ pID: 0, postTradeCash: 5, keepFees: 6 }] },
    { name: "summed keep fees affordable", offers: [prop("brown1", 1, 0), prop("brown2", 1, 0)], cash: { 0: 6 }, mortgaged: ["brown1", "brown2"], short: [] },
    { name: "unmortgaged title has no keep fee", offers: [prop("brown1", 1, 0), prop("teal2", 1, 0)], cash: { 0: 3 }, mortgaged: ["brown1"], short: [] },
    { name: "same title is not charged twice", offers: [prop("brown1", 1, 0), prop("brown1", 1, 0)], cash: { 0: 3 }, mortgaged: ["brown1"], short: [] },
    { name: "souls paid out can make the keep fee unaffordable", offers: [prop("brown1", 1, 0), souls(2, 0, 1)], cash: { 0: 4 }, mortgaged: ["brown1"], short: [{ pID: 0, postTradeCash: 2, keepFees: 3 }] },
    { name: "another receiver's shortfall is reported", offers: [prop("brown1", 1, 2)], cash: { 0: 1500, 2: 0 }, mortgaged: ["brown1"], short: [{ pID: 2, postTradeCash: 0, keepFees: 3 }] },
    // Player 3 can pay brown2's fee of 3. Players 0 and 2 cannot, and both are listed.
    { name: "every short receiver is reported", offers: [prop("brown1", 1, 0), prop("brown2", 1, 3), prop("teal2", 1, 2)], cash: { 0: 1, 3: 100, 2: 0 }, mortgaged: ["brown1", "brown2", "teal2"],
      short: [{ pID: 0, postTradeCash: 1, keepFees: 3 }, { pID: 2, postTradeCash: 0, keepFees: 5 }] },
    // blue1 mortgage is 175; 10% is 17.5, rounded to 18. Same Math.round as MortgageChoice.
    { name: "keep fee rounds half up", offers: [prop("blue1", 1, 0)], cash: { 0: 17 }, mortgaged: ["blue1"], short: [{ pID: 0, postTradeCash: 17, keepFees: 18 }] },
    { name: "rounded keep fee is affordable", offers: [prop("blue1", 1, 0)], cash: { 0: 18 }, mortgaged: ["blue1"], short: [] },
];

let failed = 0;
let total = cases.length;
for (const c of cases) {
    const ps = players(c.players);
    const own = ownership(c.own);
    const problems = [];
    try {
        if ("landing" in c) problems.push(...mismatches(c.landing, resolveLanding(c.turn, ps, own), "landing"));
        if ("debt" in c) problems.push(...mismatches(c.debt, getDebt(c.turn, ps, own, c.task) ?? null, "debt"));
        if ("caps" in c) {
            const caps = allowedActions({ turn: c.turn, ui: c.ui ?? { type: "n/a" }, player: ps[0], players: ps, ownership: own, task: c.task });
            problems.push(...mismatches(c.caps, caps, "caps"));
        }
    } catch (e) {
        problems.push(`threw ${e.message}`);
    }
    if (problems.length) { failed++; console.log(`FAIL ${c.name}: ${problems.join("; ")}`); }
    else console.log(`PASS ${c.name}`);
}
function check(name, ok, detail) {
    total++;
    if (ok) console.log(`PASS ${name}`);
    else { failed++; console.log(`FAIL ${name}: ${detail}`); }
}
const participants = [1, 2];
check(
    "initiator is not a trade participant",
    !isTradeParticipant(participants, 0) && isTradeParticipant(participants, 1) && isTradeParticipant(participants, 2) && !isTradeParticipant([], 0),
    `participant list ${participants.join(",")}`,
);
const developed = ownership({
    orange1: { owner: 1, houseCount: 1 },
    orange2: { owner: 1, houseCount: 0 },
    orange3: { owner: 1, houseCount: 0 },
    brown1: { owner: 1, houseCount: 2 },
});
const of = (id) => developed[id];
check(
    "one building locks every title in the colour group",
    tradeGroupLocked(TilesObj.orange1, 1, of) && tradeGroupLocked(TilesObj.orange2, 1, of) && tradeGroupLocked(TilesObj.orange3, 1, of),
    "orange sister stayed unlocked",
);
check(
    "a house outside a monopoly does not lock",
    !tradeGroupLocked(TilesObj.brown1, 1, of) && !tradeGroupLocked(TilesObj.brown2, 1, of) && !tradeGroupLocked(TilesObj.orange1, 0, of),
    "brown or another player was locked",
);
for (const c of keepCases) {
    total++;
    const problems = [];
    try {
        const actual = keepFeeShortfall(c.offers, (id) => c.cash[id] ?? 0, (property) => c.mortgaged.includes(property));
        problems.push(...mismatches(c.short, actual, "short"));
    } catch (e) {
        problems.push(`threw ${e.message}`);
    }
    if (problems.length) { failed++; console.log(`FAIL ${c.name}: ${problems.join("; ")}`); }
    else console.log(`PASS ${c.name}`);
}
console.log(`unit: ${total - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
