// Fast tests of the shared rules in src/common/common.ts (resolveLanding, getDebt, allowedActions,
// moneyAfterOffers, tradeDebtBreakdown), no game.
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
const { TilesObj, resolveLanding, getDebt, allowedActions, isTradeParticipant, tradeGroupLocked, moneyAfterOffers, tradeDebtBreakdown } = context.MonopolisCommon;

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
console.log(`unit: ${total - failed} passed, ${failed} failed`);

const debtor = (money, name = "Ada") => ({ pID: 0, money, name });
const moneyLine = (from, to, money) => ({ type: "money", from, to, money });
const propertyLine = { type: "property", from: 1, to: 0, property: "teal1" };
const debtCases = [
    { name: "in-debt trade that covers",
      opts: { debtor: debtor(1), debt: { amount: 6 }, offers: [moneyLine(1, 0, 10)] }, want: undefined },
    { name: "in-debt trade left short",
      opts: { debtor: debtor(1), debt: { amount: 6 }, offers: [moneyLine(1, 0, 4)] },
      want: "Not enough souls: Ada would have 5 after this trade, but owes 6." },
    { name: "exact cover is enough",
      opts: { debtor: debtor(1), debt: { amount: 6 }, offers: [moneyLine(1, 0, 5)] }, want: undefined },
    { name: "no debt: trade is unaffected",
      opts: { debtor: debtor(1500), debt: undefined, offers: [moneyLine(0, 1, 1500)] }, want: undefined },
    { name: "can already pay: not in debt",
      opts: { debtor: debtor(100), debt: { amount: 6 }, offers: [moneyLine(0, 1, 100)] }, want: undefined },
    { name: "property line does not cover a cash debt",
      opts: { debtor: debtor(1), debt: { amount: 6 }, offers: [propertyLine] },
      want: "Not enough souls: Ada would have 1 after this trade, but owes 6." },
    // brown1's keep fee is 3. Cash after the trade is 1 + 6 = 7; owed is the 6 debt plus that fee.
    { name: "mortgage keep fee is added to the debt",
      opts: { debtor: debtor(1), debt: { amount: 6, reason: "payrent" }, offers: [moneyLine(1, 0, 6), { type: "property", from: 1, to: 0, property: "brown1" }],
        isMortgaged: (property) => property === "brown1" },
      want: "Not enough souls: Ada would have 7 after this trade, but owes 9.",
      warning: "Warning: Ada would have 7 after this trade, but owes 9.",
      charges: [{ amount: 6, label: "Rent" }, { amount: 3, label: "Mediterranean Avenue mortgage" }] },
    { name: "cash that covers the debt and the keep fee",
      opts: { debtor: debtor(1), debt: { amount: 6 }, offers: [moneyLine(1, 0, 8), { type: "property", from: 1, to: 0, property: "brown1" }],
        isMortgaged: (property) => property === "brown1" }, want: undefined },
    { name: "an unmortgaged title adds no keep fee",
      opts: { debtor: debtor(1), debt: { amount: 6 }, offers: [moneyLine(1, 0, 5), { type: "property", from: 1, to: 0, property: "brown1" }],
        isMortgaged: () => false }, want: undefined },
    { name: "rent plus a railroad mortgage is 18",
      opts: { debtor: debtor(0), debt: { amount: 8, reason: "payrent" },
        offers: [{ type: "property", from: 1, to: 0, property: "railroad1" }],
        isMortgaged: (property) => property === "railroad1" },
      want: "Not enough souls: Ada would have 0 after this trade, but owes 18.",
      charges: [{ amount: 8, label: "Rent" }, { amount: 10, label: "Reading Railroad mortgage" }] },
    { name: "someone else's keep fee is not the debtor's",
      opts: { debtor: debtor(1), debt: { amount: 6 }, offers: [moneyLine(1, 0, 5), { type: "property", from: 1, to: 2, property: "brown1" }],
        isMortgaged: () => true }, want: undefined },
    { name: "unnamed debtor",
      opts: { debtor: { pID: 0, money: 1 }, debt: { amount: 6 }, offers: [] },
      want: "Not enough souls: Someone would have 1 after this trade, but owes 6." },
];
let debtFailed = 0;
const net = moneyAfterOffers(0, 10, [moneyLine(0, 1, 4), moneyLine(2, 0, 7), propertyLine]);
if (net !== 13) { debtFailed++; console.log(`FAIL money lines net to 13: got ${net}`); }
else console.log("PASS money lines net to 13");
for (const c of debtCases) {
    let detail;
    try { detail = tradeDebtBreakdown(c.opts); }
    catch (e) { debtFailed++; console.log(`FAIL ${c.name}: threw ${e.message}`); continue; }
    const problems = [];
    const got = detail?.message;
    if (got !== c.want) problems.push(`expected ${JSON.stringify(c.want)}, got ${JSON.stringify(got)}`);
    if (c.charges && JSON.stringify(detail?.charges ?? null) !== JSON.stringify(c.charges)) {
        problems.push(`charges expected ${JSON.stringify(c.charges)}, got ${JSON.stringify(detail?.charges ?? null)}`);
    }
    if (c.warning && detail?.warning !== c.warning) problems.push(`warning expected ${JSON.stringify(c.warning)}, got ${JSON.stringify(detail?.warning)}`);
    if (problems.length) { debtFailed++; console.log(`FAIL ${c.name}: ${problems.join("; ")}`); }
    else console.log(`PASS ${c.name}`);
}
const debtTotal = debtCases.length + 1;
console.log(`trade-debt: ${debtTotal - debtFailed} passed, ${debtFailed} failed`);
process.exit(failed || debtFailed ? 1 : 0);
