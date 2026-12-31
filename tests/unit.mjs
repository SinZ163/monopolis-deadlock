// Fast tests of the shared rules in src/common/common.ts (resolveLanding, getDebt, allowedActions,
// moneyAfterOffers, trade value, tradeDebtBreakdown), no game.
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
const { TilesObj, resolveLanding, getDebt, allowedActions, isTradeParticipant, tradeGroupLocked, moneyAfterOffers, titleTradeValue, tradeOfferValue, tradePlayerValue, tradeTotalValue, tradeDebtBreakdown, tradeKeepFeeWarning, nextFreeParkingPot, takeFreeParkingPot, buildingSupplyAction, matchTimerSeconds, exclusiveMatchTimers, playerNetWorth, compareTimedStanding, formatMatchClock } = context.MonopolisCommon;
const { HOUSE_RULES, houseRuleById, houseRulesIn, matchingHousePreset } = context.MonopolisHouseRules;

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
    { name: "pay-others card counts alive", turn: card({ type: "money_lose_others", value: 50, text: "x" }), players: { 3: { alive: false } }, debt: { amount: 100, creditor: -1, reason: "chairman" } },
    { name: "chairman unaffordable", turn: card({ type: "money_lose_others", value: 50, text: "x" }), players: { 0: { money: 10 } }, debt: { amount: 150, reason: "chairman" }, caps: { pay: false, bankrupt: true, trade: true } },
    { name: "plain card: acknowledge", turn: card({ type: "money_gain", value: 50, text: "x" }), debt: null, caps: { acknowledge: true, pay: false } },
    { name: "jail early pay is optional", turn: jailed(), debt: null, caps: { pay: true, roll: true, bankrupt: false } },
    { name: "jail early pay unaffordable: no bankruptcy", turn: jailed(), players: { 0: { money: 10 } }, debt: null, caps: { pay: false, bankrupt: false, roll: true } },
    { name: "jail preRolled forced fine", turn: jailed({ preRolled: true }), debt: { amount: 50, creditor: -1, reason: "jail_fine" }, caps: { pay: true, roll: false } },
    { name: "jail preRolled unaffordable", turn: jailed({ preRolled: true }), players: { 0: { money: 10 } }, caps: { pay: false, bankrupt: true, trade: true } },
    { name: "jail card usable", turn: jailed(), players: { 0: { jailCards: ["chance"] } }, caps: { useJailCard: true } },
    { name: "endturn caps", turn: { type: "endturn", pID: 0, rolls: [] }, caps: { endTurn: true, trade: true, renovateBuy: true, placePending: false, roll: false } },
    { name: "endturn with a held house can place it", turn: { type: "endturn", pID: 0, rolls: [] }, players: { 0: { pendingBuildings: { houses: 1, hotels: 0 } } }, caps: { renovateBuy: true, placePending: true } },
    { name: "debt with a held house can place it", turn: landed("teal1"), own: { teal1: 1 }, players: { 0: { money: 1, pendingBuildings: { houses: 1, hotels: 0 } } }, caps: { renovateBuy: false, renovateSell: true, placePending: true, bankrupt: true } },
    { name: "debt without a held building cannot place", turn: landed("teal1"), own: { teal1: 1 }, players: { 0: { money: 1 } }, caps: { renovateBuy: false, placePending: false, renovateSell: true } },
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
let pot = 0;
pot = nextFreeParkingPot(pot, "tax", 200, false);
check("free parking off ignores a tax", pot === 0, `pot ${pot}`);
pot = nextFreeParkingPot(0, "tax", 200, true);
pot = nextFreeParkingPot(pot, "card_fee", 50, true);
pot = nextFreeParkingPot(pot, "repairs", 100, true);
pot = nextFreeParkingPot(pot, "jail_fine", 50, true);
check("free parking banks tax, card fees, repairs, and the jail fine", pot === 400, `pot ${pot}`);
pot = nextFreeParkingPot(pot, "mortgage_fee", 3, true);
pot = nextFreeParkingPot(pot, "tax", 0, true);
check("free parking skips mortgage fees and empty payments", pot === 400, `pot ${pot}`);
const parked = takeFreeParkingPot(pot, false);
check("free parking off does not pay the pot out", parked.payout === 0 && parked.pot === 400, JSON.stringify(parked));
const paid = takeFreeParkingPot(pot, true);
check("free parking pays the whole pot and resets it", paid.payout === 400 && paid.pot === 0, JSON.stringify(paid));
const empty = takeFreeParkingPot(0, true);
check("an empty free parking pot pays nothing", empty.payout === 0 && empty.pot === 0, JSON.stringify(empty));
const noneHeld = { houses: 0, hotels: 0 };
check(
    "last house is auctioned",
    buildingSupplyAction("house", { houses: 1, hotels: 12 }, noneHeld) === "auction",
    buildingSupplyAction("house", { houses: 1, hotels: 12 }, noneHeld),
);
check(
    "no houses is a shortage",
    buildingSupplyAction("house", { houses: 0, hotels: 12 }, noneHeld) === "shortage",
    buildingSupplyAction("house", { houses: 0, hotels: 12 }, noneHeld),
);
check(
    "two houses is a normal buy",
    buildingSupplyAction("house", { houses: 2, hotels: 12 }, noneHeld) === "buy",
    buildingSupplyAction("house", { houses: 2, hotels: 12 }, noneHeld),
);
check(
    "a held house is placed before the bank's last house",
    buildingSupplyAction("house", { houses: 1, hotels: 1 }, { houses: 1, hotels: 0 }) === "place",
    buildingSupplyAction("house", { houses: 1, hotels: 1 }, { houses: 1, hotels: 0 }),
);
check(
    "last hotel is separate from the last house",
    buildingSupplyAction("hotel", { houses: 1, hotels: 1 }, noneHeld) === "auction",
    buildingSupplyAction("hotel", { houses: 1, hotels: 1 }, noneHeld),
);
check(
    "a held hotel places even when the bank is out",
    buildingSupplyAction("hotel", { houses: 0, hotels: 0 }, { houses: 0, hotels: 1 }) === "place",
    buildingSupplyAction("hotel", { houses: 0, hotels: 0 }, { houses: 0, hotels: 1 }),
);
check(
    "a held house does not satisfy a hotel purchase",
    buildingSupplyAction("hotel", { houses: 5, hotels: 3 }, { houses: 2, hotels: 0 }) === "buy",
    buildingSupplyAction("hotel", { houses: 5, hotels: 3 }, { houses: 2, hotels: 0 }),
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

// Priced like a three-way deal: mortgaged Short Line (100), Oriental (100), Reading (200),
// souls 300 + 150 + 100, and a jail card (50). Total 1000, each offer once.
const priced = [
    { type: "property", from: 1, to: 0, property: "railroad4" },
    { type: "property", from: 0, to: 1, property: "teal1" },
    { type: "property", from: 0, to: 2, property: "railroad1" },
    moneyLine(2, 0, 300),
    moneyLine(0, 1, 150),
    moneyLine(1, 2, 100),
    { type: "jailcard", from: 2, to: 1, deck: "chance" },
];
const mortgagedTitle = (property) => property === "railroad4";
const sideOf = (pID) => tradePlayerValue(pID, priced, mortgagedTitle);
let valueFailed = 0;
let valueTotal = 0;
function checkValue(name, ok, detail) {
    valueTotal++;
    if (ok) console.log(`PASS ${name}`);
    else { valueFailed++; console.log(`FAIL ${name}: ${detail}`); }
}
checkValue(
    "mortgaged title counts at half the purchase price",
    titleTradeValue("railroad4", true) === 100 && titleTradeValue("railroad4", false) === 200 && titleTradeValue("brown1", true) === 30,
    `railroad4 ${titleTradeValue("railroad4", true)}/${titleTradeValue("railroad4", false)} brown1 ${titleTradeValue("brown1", true)}`,
);
checkValue(
    "a jail card counts as 50 and souls count in full",
    tradeOfferValue(priced[6], mortgagedTitle) === 50 && tradeOfferValue(priced[3], mortgagedTitle) === 300,
    `jail ${tradeOfferValue(priced[6], mortgagedTitle)} souls ${tradeOfferValue(priced[3], mortgagedTitle)}`,
);
const pricedTotal = tradeTotalValue(priced, mortgagedTitle);
const sinz = sideOf(0);
const ivy = sideOf(1);
const warden = sideOf(2);
checkValue("trade value counts each offer once", pricedTotal === 1000, `got ${pricedTotal}`);
checkValue(
    "gives across players equal the trade value",
    sinz.gives + ivy.gives + warden.gives === pricedTotal,
    `${sinz.gives}+${ivy.gives}+${warden.gives}`,
);
checkValue("first player gives 450 gets 400 net -50", sinz.gives === 450 && sinz.gets === 400 && sinz.net === -50, JSON.stringify(sinz));
checkValue("second player gives 200 gets 300 net +100", ivy.gives === 200 && ivy.gets === 300 && ivy.net === 100, JSON.stringify(ivy));
checkValue("third player gives 350 gets 300 net -50", warden.gives === 350 && warden.gets === 300 && warden.net === -50, JSON.stringify(warden));
checkValue(
    "balance after follows souls, not the priced net",
    moneyAfterOffers(0, 1240, priced) === 1390 && sinz.net === -50
        && moneyAfterOffers(1, 980, priced) === 1030 && ivy.net === 100
        && moneyAfterOffers(2, 1615, priced) === 1415 && warden.net === -50,
    `souls ${moneyAfterOffers(0, 1240, priced)}/${moneyAfterOffers(1, 980, priced)}/${moneyAfterOffers(2, 1615, priced)}`,
);
checkValue(
    "an unmortgaged copy of the same title is the full price",
    tradeOfferValue({ type: "property", from: 1, to: 0, property: "railroad4" }, () => false) === 200,
    `got ${tradeOfferValue({ type: "property", from: 1, to: 0, property: "railroad4" }, () => false)}`,
);
console.log(`trade-value: ${valueTotal - valueFailed} passed, ${valueFailed} failed`);

const seat = (pID, money, name) => ({ pID, money, name });
const mortgagedTo = (property, from, to) => ({ type: "property", from, to, property });
const keepPlayers = [seat(0, 1500, "Mirage"), seat(1, 1500, "Holliday"), seat(2, 1500, "Grey Talon")];
const brokeOnMortgages = [
    moneyLine(2, 1, 1500),
    mortgagedTo("railroad1", 1, 2),
    mortgagedTo("utility1", 0, 2),
];
const keepOn = () => true;
let keepFailed = 0;
let keepTotal = 0;
function checkKeep(name, ok, detail) {
    keepTotal++;
    if (ok) console.log(`PASS ${name}`);
    else { keepFailed++; console.log(`FAIL ${name}: ${detail}`); }
}
const noDebtBlock = tradeDebtBreakdown({
    debtor: seat(2, 1500, "Grey Talon"),
    debt: undefined,
    offers: brokeOnMortgages,
    isMortgaged: keepOn,
});
checkKeep("a keep-fee shortfall is not a debt block", noDebtBlock === undefined, JSON.stringify(noDebtBlock));
const short = tradeKeepFeeWarning({ players: keepPlayers, offers: brokeOnMortgages, isMortgaged: keepOn });
checkKeep(
    "giving away every soul warns for both keep fees",
    short?.warning === "Warning: Grey Talon would have 0 after this trade, but the keep fee is 18."
        && JSON.stringify(short?.charges) === JSON.stringify([
            { amount: 10, label: "Reading Railroad mortgage" },
            { amount: 8, label: "Electric Company mortgage" },
        ]),
    JSON.stringify(short),
);
checkKeep(
    "exact keep fee is enough",
    tradeKeepFeeWarning({ players: [seat(0, 3, "Ada")], offers: [mortgagedTo("brown1", 1, 0)], isMortgaged: keepOn }) === undefined,
    "warned on an exact cover",
);
checkKeep(
    "an unmortgaged title has no keep fee",
    tradeKeepFeeWarning({ players: [seat(0, 0, "Ada")], offers: [mortgagedTo("brown1", 1, 0)], isMortgaged: () => false }) === undefined,
    "warned on an unmortgaged title",
);
const twoShort = tradeKeepFeeWarning({
    players: [seat(2, 0, "Bea"), seat(0, 1, "Ada"), seat(3, 100, "Cal")],
    offers: [mortgagedTo("brown1", 1, 0), mortgagedTo("teal2", 1, 2), mortgagedTo("brown2", 1, 3)],
    isMortgaged: keepOn,
});
checkKeep(
    "only the players who cannot cover are warned, in seat order",
    twoShort?.warning === "Warning: Ada would have 1 after this trade, but the keep fee is 3. Bea would have 0 after this trade, but the keep fee is 5."
        && twoShort?.charges?.[0]?.label === "Ada: Mediterranean Avenue mortgage"
        && twoShort?.charges?.[1]?.label === "Bea: Vermont Avenue mortgage",
    JSON.stringify(twoShort),
);
checkKeep(
    "a debtor already listed in the debt breakdown is not warned twice",
    tradeKeepFeeWarning({ players: keepPlayers, offers: brokeOnMortgages, isMortgaged: keepOn, except: 2 }) === undefined,
    "except did not skip them",
);
console.log(`trade-keep-fee: ${keepTotal - keepFailed} passed, ${keepFailed} failed`);

let houseFailed = 0;
let houseTotal = 0;
function checkHouse(name, ok, detail) {
    houseTotal++;
    if (ok) console.log(`PASS ${name}`);
    else { houseFailed++; console.log(`FAIL ${name}: ${detail}`); }
}
checkHouse("implemented rules are in the catalog", ["tradeMustCoverDebt", "freeParking", "shortTimer", "suddenDeath"].every(id => houseRuleById(id)?.implemented === true), "missing live rule");
checkHouse("short timer describes a match time limit", /match/i.test(houseRuleById("shortTimer")?.blurb ?? "") && houseRuleById("shortTimer")?.value === "20 min" && (houseRuleById("shortTimer")?.blurb ?? "").indexOf("short turn timer") === -1, JSON.stringify(houseRuleById("shortTimer")));
checkHouse("sudden death is a 45 min match clock", houseRuleById("suddenDeath")?.value === "45 min" && houseRuleById("suddenDeath")?.implemented === true, JSON.stringify(houseRuleById("suddenDeath")));
checkHouse("speed is the 20-minute timer", matchingHousePreset(["shortTimer"]) === "speed", matchingHousePreset(["shortTimer"]));
checkHouse(
    "free parking catalog starts at $0",
    houseRuleById("freeParking")?.value !== "Seed $500"
        && !(houseRuleById("freeParking")?.stats ?? []).some(stat => stat.label === "Seed" || stat.value === "$500")
        && (houseRuleById("freeParking")?.stats ?? []).some(stat => stat.label === "Starts at" && stat.value === "$0"),
    JSON.stringify(houseRuleById("freeParking")),
);
checkHouse("catalog has 31 rules", HOUSE_RULES.length === 31, String(HOUSE_RULES.length));
checkHouse("classic is the empty rule set", matchingHousePreset([]) === "classic", matchingHousePreset([]));
checkHouse("placeholders are not implemented", HOUSE_RULES.filter(r => r.implemented !== true).length > 0 && HOUSE_RULES.filter(r => r.blurb.indexOf("Placeholder") === 0).every(r => r.implemented !== true), "placeholder copy");
checkHouse("each category has four tiers", ["economy", "specials", "board"].every(cat => [1, 2, 3, 4].every(tier => houseRulesIn(cat, tier).length > 0)), "empty tier");
checkHouse("strict is trade must cover debt", matchingHousePreset(["tradeMustCoverDebt"]) === "strict", matchingHousePreset(["tradeMustCoverDebt"]));
checkHouse(
    "auction only stays an unimplemented placeholder",
    houseRuleById("auctionEverything")?.name === "Auction Only"
        && houseRuleById("auctionEverything")?.implemented !== true
        && (houseRuleById("auctionEverything")?.blurb ?? "").indexOf("Placeholder") === 0
        && (houseRuleById("auctionEverything")?.blurb ?? "").toLowerCase().includes("auction")
        && (houseRuleById("auctionEverything")?.blurb ?? "").toLowerCase().includes("no direct buying"),
    JSON.stringify(houseRuleById("auctionEverything")),
);
checkHouse(
    "no rent in jail blurb names jailed owners",
    houseRuleById("noRentInJail")?.implemented !== true
        && (houseRuleById("noRentInJail")?.blurb ?? "").indexOf("Placeholder") === 0
        && (houseRuleById("noRentInJail")?.blurb ?? "").toLowerCase().includes("jailed owners")
        && (houseRuleById("noRentInJail")?.blurb ?? "").toLowerCase().includes("collect rent"),
    JSON.stringify(houseRuleById("noRentInJail")),
);
console.log(`house-rules: ${houseTotal - houseFailed} passed, ${houseFailed} failed`);

let timerFailed = 0;
let timerTotal = 0;
function checkTimer(name, ok, detail) {
    timerTotal++;
    if (ok) console.log(`PASS ${name}`);
    else { timerFailed++; console.log(`FAIL ${name}: ${detail}`); }
}
checkTimer("short timer is 20 minutes", matchTimerSeconds(true, false) === 1200, String(matchTimerSeconds(true, false)));
checkTimer("sudden death is 45 minutes", matchTimerSeconds(false, true) === 2700, String(matchTimerSeconds(false, true)));
checkTimer("both clocks keep the short timer", matchTimerSeconds(true, true) === 1200 && exclusiveMatchTimers(true, true).suddenDeath === false, JSON.stringify(exclusiveMatchTimers(true, true)));
checkTimer("clock text rounds up without locale APIs", formatMatchClock(65.1) === "1:06" && formatMatchClock(0) === "0:00" && formatMatchClock(60) === "1:00", `${formatMatchClock(65.1)} ${formatMatchClock(0)} ${formatMatchClock(60)}`);
const worthOwn = ownership({
    brown1: { owner: 0, houseCount: 0 },
    brown2: { owner: 0, houseCount: -1 },
    teal1: { owner: 0, houseCount: 2 },
    railroad1: { owner: 1, houseCount: 0 },
});
const worthPlayer = { pID: 0, money: 400, pendingPaid: { houses: [80], hotels: [120] } };
// 400 cash + 60 brown1 + 30 mortgaged brown2 + 100 teal1 + 2*50 houses + 80 + 120 pending
checkTimer("net worth counts cash, titles, buildings, and pending auction prices", playerNetWorth(worthPlayer, worthOwn) === 400 + 60 + 30 + 100 + 100 + 80 + 120, String(playerNetWorth(worthPlayer, worthOwn)));
checkTimer("hotel counts as five houses", playerNetWorth({ pID: 0, money: 0 }, ownership({ brown1: { owner: 0, houseCount: 5 } })) === 60 + 5 * 50, String(playerNetWorth({ pID: 0, money: 0 }, ownership({ brown1: { owner: 0, houseCount: 5 } }))));
checkTimer(
    "timed ranking prefers living, then net worth, then cash, then seat",
    compareTimedStanding({ alive: true, netWorth: 10, money: 1, pID: 2 }, { alive: false, netWorth: 99, money: 99, pID: 0 }) < 0
        && compareTimedStanding({ alive: true, netWorth: 20, money: 1, pID: 1 }, { alive: true, netWorth: 10, money: 9, pID: 0 }) < 0
        && compareTimedStanding({ alive: true, netWorth: 10, money: 8, pID: 1 }, { alive: true, netWorth: 10, money: 5, pID: 0 }) < 0
        && compareTimedStanding({ alive: true, netWorth: 10, money: 5, pID: 0 }, { alive: true, netWorth: 10, money: 5, pID: 1 }) < 0,
    "tie-break order",
);
const lockedCaps = allowedActions({
    turn: { type: "endturn", pID: 0, rolls: [] },
    ui: { type: "n/a" },
    player: players()[0],
    players: players(),
    ownership: ownership(),
    tradesLocked: true,
});
checkTimer("cutoff locks trades on an end turn", lockedCaps.trade === false && lockedCaps.endTurn === true, JSON.stringify(lockedCaps));
console.log(`match-timers: ${timerTotal - timerFailed} passed, ${timerFailed} failed`);
process.exit(failed || debtFailed || valueFailed || keepFailed || houseFailed || timerFailed ? 1 : 0);
