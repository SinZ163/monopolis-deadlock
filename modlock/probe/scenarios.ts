/**
 * Test scenarios shared by the in-mod probe (probe.ts, `npm run test:probe`) and the HUD runner
 * (tests/ui.mjs, `npm run test:ui`). Pure data plus one matcher, no imports, so Node can load it
 * straight from TypeScript.
 *
 * Every scenario starts from `monopolis_debug reset` (all titles to the bank, everyone on GO with
 * 1500, player 0's turn). Player 0 is the sandbox's stand-in player; 1-3 are bots.
 *
 * A step is either a console line (no leading slash), sent as player 0, or a check:
 *   expect  a partial DebugSnapshot (see debug.ts buildSnapshot) that must match within `within`
 *           seconds (default 3). Objects match by subset, everything else by equality.
 *   ui      checked by the HUD runner only, after `expect` matched: root classes that must / must not
 *           be on the HUD root, the exact set of visible action buttons, and which are disabled.
 */

export interface UiExpect {
    /** Classes that must be on the HUD root (turnType, landing_*, Can*, ShowPay, UI*, Task_*). */
    classes?: string[];
    /** Classes that must not be on the HUD root. */
    notClasses?: string[];
    /** The exact set of visible action buttons (see BUTTONS). */
    buttons?: string[];
    /** Visible buttons that must be disabled; every other visible button must be enabled. */
    disabled?: string[];
}

export interface CheckStep {
    expect: Record<string, unknown>;
    /** Seconds the expectation may take to come true. */
    within?: number;
    ui?: UiExpect;
}

export type Step = string | CheckStep;

export interface Scenario {
    name: string;
    steps: Step[];
}

/** Action buttons the HUD runner tracks for `ui.buttons`. */
export const BUTTONS = [
    "RollDiceButton", "BuyPropertyButton", "AuctionButton", "PayRentButton", "UseJailCardButton",
    "EndturnButton", "StartTradeButton", "BankruptButton", "CancelBankruptButton", "CardPromptButton",
    "AuxRollDiceButton", "CardResultButton", "MortgageKeepButton", "MortgageUnmortgageButton",
];

/** Lines every scenario starts with. */
export const RESET: Step[] = [
    "monopolis_debug reset 0",
    { expect: { turn: "start", pID: 0, task: null, ui: "n/a", money: { 0: 1500 } }, within: 10 },
];

const WALK = 20; // seconds a hero walk may take in the sandbox

export const scenarios: Scenario[] = [
    {
        name: "start-roll-only",
        steps: [
            { expect: { turn: "start", debt: null, caps: { roll: true, endTurn: false, trade: false } },
              ui: { classes: ["start", "CanRoll"], buttons: ["RollDiceButton"] } },
        ],
    },
    {
        name: "buy-unowned",
        steps: [
            "monopolis_debug owe 0 1 50 teal1",
            "monopolis_debug own -1 teal1",
            { expect: { turn: "landed", landing: { kind: "buy" }, debt: null, caps: { buy: true, pay: false, endTurn: false } },
              ui: { classes: ["landed", "landing_buy", "CanBuy"], notClasses: ["ShowPay"], buttons: ["BuyPropertyButton", "AuctionButton"] } },
            "monopolis_requestpurchase",
            { expect: { turn: "endturn", owner: { teal1: 0 }, money: { 0: 1400 } },
              ui: { classes: ["endturn", "CanEndTurn"], buttons: ["EndturnButton", "StartTradeButton"] } },
        ],
    },
    {
        name: "auction-unowned",
        steps: [
            "monopolis_debug owe 0 1 50 teal1",
            "monopolis_debug own -1 teal1",
            { expect: { landing: { kind: "buy" } } },
            "monopolis_requestauction",
            { expect: { task: "auction", owner: { teal1: -1 }, caps: { buy: false, pay: false } },
              ui: { classes: ["Task_auction", "HasTask"], notClasses: ["CanBuy"], buttons: [] } },
        ],
    },
    {
        name: "rent-live-owner-change",
        steps: [
            "monopolis_debug owe 0 1 50 teal1",
            { expect: { turn: "landed", landing: { kind: "rent", creditor: 1, amount: 6 }, debt: { amount: 6, creditor: 1, reason: "payrent" }, caps: { pay: true, bankrupt: false } },
              ui: { classes: ["landed", "landing_rent", "ShowPay", "CanPay"], buttons: ["PayRentButton"] } },
            "monopolis_debug own 2 teal1",
            { expect: { debt: { amount: 6, creditor: 2, reason: "payrent" }, caps: { pay: true } },
              ui: { classes: ["landing_rent", "ShowPay"], buttons: ["PayRentButton"] } },
            "monopolis_requestpayrent",
            { expect: { turn: "endturn", money: { 0: 1494, 1: 1500, 2: 1506 } } },
        ],
    },
    {
        name: "rent-unaffordable",
        steps: [
            "monopolis_debug owe 0 1 50 teal1",
            "monopolis_debug money 0 5",
            { expect: { debt: { amount: 6, creditor: 1 }, caps: { pay: false, trade: true, bankrupt: true, renovateSell: true } },
              ui: { classes: ["ShowPay", "CanTrade", "CanBankrupt"], notClasses: ["CanPay"], buttons: ["PayRentButton", "StartTradeButton", "BankruptButton"], disabled: ["PayRentButton"] } },
        ],
    },
    {
        name: "own-and-mortgaged-tile-free",
        steps: [
            "monopolis_debug owe 0 1 50 teal1",
            "monopolis_debug own 0 teal1",
            { expect: { turn: "landed", landing: { kind: "free", why: "own" }, debt: null, caps: { endTurn: true, pay: false, trade: false } },
              ui: { classes: ["landing_free", "CanEndTurn"], notClasses: ["ShowPay"], buttons: ["EndturnButton"] } },
            "monopolis_debug own 1 teal1 mortgaged",
            { expect: { landing: { kind: "free", why: "mortgaged" }, debt: null, caps: { endTurn: true } },
              ui: { classes: ["landing_free"], buttons: ["EndturnButton"] } },
            "monopolis_debug own 1 teal1",
            { expect: { landing: { kind: "rent", creditor: 1 }, caps: { endTurn: false, pay: true } },
              ui: { buttons: ["PayRentButton"] } },
        ],
    },
    {
        name: "railroad-card-double-rent-and-reack-ignored",
        steps: [
            "monopolis_debug own 1 railroad1",
            "monopolis_debug draw chance card_adv_railroad",
            { expect: { turn: "card_result", debt: null, caps: { acknowledge: true } },
              ui: { classes: ["card_result"], buttons: ["CardResultButton"] } },
            "monopolis_acknowledgecard",
            { expect: { turn: "moving", modifiers: { teleport: { category: "railroad" } }, caps: { acknowledge: false } } },
            // Re-acknowledging mid-walk must not start a second move or pay anything.
            "monopolis_acknowledgecard",
            { expect: { turn: "moving", money: { 0: 1500 } },
              ui: { classes: ["moving"], buttons: [] } },
            { expect: { turn: "landed", landing: { kind: "rent", creditor: 1, amount: 50 }, location: { 0: 5 }, money: { 0: 1500 } }, within: WALK,
              ui: { classes: ["landing_rent", "ShowPay"], buttons: ["PayRentButton"] } },
            "monopolis_requestpayrent",
            { expect: { turn: "endturn", money: { 0: 1450, 1: 1550 } } },
        ],
    },
    {
        name: "utility-card-roll-then-10x",
        steps: [
            "monopolis_debug own 1 utility1",
            "monopolis_debug draw chance card_adv_utility",
            { expect: { turn: "card_result", caps: { acknowledge: true } } },
            "monopolis_acknowledgecard",
            { expect: { turn: "landed", landing: { kind: "roll" }, location: { 0: 12 }, debt: null, caps: { roll: true, pay: false, endTurn: false } }, within: WALK,
              ui: { classes: ["landing_roll", "CanRoll"], buttons: ["AuxRollDiceButton"] } },
            "monopolis_debug money 0 5",
            "monopolis_requestdiceroll 3 4",
            { expect: { landing: { kind: "rent", creditor: 1, amount: 70, aux: true }, debt: { amount: 70, creditor: 1, reason: "auxroll" }, caps: { pay: false, trade: true, bankrupt: true, roll: false } },
              ui: { classes: ["landing_aux", "CanBankrupt"], notClasses: ["ShowPay"], buttons: ["StartTradeButton", "BankruptButton", "CardResultButton"], disabled: ["CardResultButton"] } },
            "monopolis_debug money 0 1500",
            { expect: { caps: { pay: true, bankrupt: false } },
              ui: { classes: ["landing_aux", "CanPay"], buttons: ["CardResultButton"] } },
            "monopolis_acknowledgecard",
            { expect: { turn: "endturn", money: { 0: 1430, 1: 1570 } } },
        ],
    },
    {
        name: "tax-pay-and-unaffordable",
        steps: [
            "monopolis_requestdiceroll 1 3",
            { expect: { turn: "landed", location: { 0: 4 }, landing: { kind: "rent", creditor: -1, amount: 200 }, debt: { amount: 200, creditor: -1, reason: "tax" }, caps: { pay: true } }, within: WALK,
              ui: { classes: ["landing_rent", "ShowPay", "CanPay"], buttons: ["PayRentButton"] } },
            "monopolis_debug money 0 100",
            { expect: { caps: { pay: false, bankrupt: true, trade: true } },
              ui: { buttons: ["PayRentButton", "StartTradeButton", "BankruptButton"], disabled: ["PayRentButton"] } },
            "monopolis_debug money 0 1500",
            "monopolis_requestpayrent",
            { expect: { turn: "endturn", money: { 0: 1300 } } },
        ],
    },
    {
        name: "debug-owe-bank",
        steps: [
            "monopolis_debug owe 0 bank 350",
            { expect: { turn: "landed", landing: { kind: "rent", creditor: -1, amount: 350 }, debt: { amount: 350, creditor: -1, reason: "tax" }, modifiers: { debugBankDebt: { amount: 350 } }, caps: { pay: true } },
              ui: { classes: ["ShowPay"], buttons: ["PayRentButton"] } },
            "monopolis_requestpayrent",
            { expect: { turn: "endturn", money: { 0: 1150 } } },
        ],
    },
    {
        name: "fee-card",
        steps: [
            "monopolis_debug draw communitychest COMMUNITYCHEST_Doctor",
            { expect: { turn: "card_result", debt: { amount: 50, creditor: -1, reason: "card_fee" }, caps: { pay: true, acknowledge: false } },
              ui: { classes: ["card_result", "CanPay"], buttons: ["CardResultButton"] } },
            "monopolis_debug money 0 10",
            { expect: { caps: { pay: false, bankrupt: true, trade: true } },
              ui: { buttons: ["StartTradeButton", "BankruptButton", "CardResultButton"], disabled: ["CardResultButton"] } },
            "monopolis_acknowledgecard",
            { expect: { turn: "card_result", money: { 0: 10 } } },
            "monopolis_debug money 0 1500",
            "monopolis_acknowledgecard",
            { expect: { turn: "endturn", money: { 0: 1450 } } },
        ],
    },
    {
        name: "jail-early-pay-optional",
        steps: [
            "monopolis_debug jail 0",
            { expect: { turn: "jailed", modifiers: {}, debt: null, caps: { pay: true, roll: true, bankrupt: false } },
              ui: { classes: ["jailed", "ShowPay", "CanPay", "CanRoll"], buttons: ["PayRentButton", "RollDiceButton"] } },
            "monopolis_debug money 0 10",
            { expect: { debt: null, caps: { pay: false, bankrupt: false, trade: false, roll: true } },
              ui: { notClasses: ["CanBankrupt"], buttons: ["PayRentButton", "RollDiceButton"], disabled: ["PayRentButton"] } },
        ],
    },
    {
        name: "jail-prerolled-forced-fine",
        steps: [
            "monopolis_debug jail 0 1",
            { expect: { turn: "jailed", jailed: { 0: 1 } } },
            "monopolis_requestdiceroll 2 3",
            { expect: { turn: "jailed", modifiers: { preRolled: true }, debt: { amount: 50, creditor: -1, reason: "jail_fine" }, caps: { pay: true, roll: false } }, within: 6,
              ui: { classes: ["ShowPay", "CanPay"], notClasses: ["CanRoll"], buttons: ["PayRentButton"] } },
            "monopolis_debug money 0 10",
            { expect: { caps: { pay: false, bankrupt: true, trade: true } },
              ui: { buttons: ["PayRentButton", "StartTradeButton", "BankruptButton"], disabled: ["PayRentButton"] } },
            "monopolis_debug money 0 1500",
            "monopolis_requestpayrent",
            { expect: { turn: "landed", location: { 0: 15 }, landing: { kind: "buy" }, money: { 0: 1450 }, jailed: { 0: 0 } }, within: WALK },
        ],
    },
    {
        name: "trade-mid-debt",
        steps: [
            "monopolis_debug owe 0 1 50 teal1",
            "monopolis_debug money 0 1",
            { expect: { debt: { amount: 6, creditor: 1 }, caps: { trade: true } } },
            "monopolis_requesttrade",
            { expect: { ui: "trade", caps: { pay: false, trade: false, bankrupt: false } },
              ui: { classes: ["UItrade"], buttons: [] } },
            'monopolis_trade {"type":"add_property","property":"teal1","from":1,"to":2}',
            'monopolis_trade {"type":"confirm"}',
            'monopolis_trade {"type":"confirm"}',
            { expect: { ui: "n/a", owner: { teal1: 2 }, turn: "landed", debt: { amount: 6, creditor: 2, reason: "payrent" }, caps: { pay: false, bankrupt: true } }, within: 5,
              ui: { classes: ["UIna", "ShowPay"], buttons: ["PayRentButton", "StartTradeButton", "BankruptButton"], disabled: ["PayRentButton"] } },
            "monopolis_requesttrade",
            { expect: { ui: "trade" } },
            'monopolis_trade {"type":"add_property","property":"teal1","from":2,"to":0}',
            'monopolis_trade {"type":"confirm"}',
            'monopolis_trade {"type":"confirm"}',
            // The title came to the debtor mid-debt: nothing owed, end turn only (no trade back).
            { expect: { ui: "n/a", owner: { teal1: 0 }, landing: { kind: "free", why: "own" }, debt: null, caps: { endTurn: true, trade: false, bankrupt: false } }, within: 5,
              ui: { classes: ["landing_free"], notClasses: ["ShowPay"], buttons: ["EndturnButton"] } },
        ],
    },
    {
        name: "mortgage-decision",
        steps: [
            "monopolis_debug tradedmortgage 1 0 brown1",
            { expect: { task: "mortgage_decision", owner: { brown1: 0 }, houses: { brown1: -1 }, debt: { amount: 3, creditor: -1, reason: "mortgage_interest" }, caps: { pay: false, roll: false, trade: false } },
              ui: { classes: ["Task_mortgage_decision", "HasTask"], buttons: ["MortgageKeepButton", "MortgageUnmortgageButton"] } },
            "monopolis_mortgagechoice brown1 keep",
            { expect: { task: null, turn: "start", money: { 0: 1497 }, houses: { brown1: -1 } },
              ui: { classes: ["Task_none", "start"], buttons: ["RollDiceButton"] } },
        ],
    },
    {
        name: "bankrupt-confirm-to-player",
        steps: [
            "monopolis_debug bankruptplayer 2 1",
            { expect: { turn: "landed", pID: 2, debt: { amount: 6, creditor: 1, reason: "payrent" }, caps: { bankrupt: true, pay: false } } },
            "monopolis_requestbankrupt",
            { expect: { ui: "bankrupt_confirm", caps: { bankrupt: false, trade: false } },
              ui: { classes: ["UIbankrupt_confirm"], buttons: ["BankruptButton", "CancelBankruptButton"] } },
            "monopolis_cancelbankrupt",
            { expect: { ui: "n/a", alive: { 2: true }, caps: { bankrupt: true } } },
            "monopolis_requestbankrupt",
            { expect: { ui: "bankrupt_confirm" } },
            "monopolis_requestbankrupt",
            { expect: { alive: { 2: false }, owner: { brown1: 1, brown2: 1, railroad1: 1, magenta1: 1 }, money: { 1: 1605 } }, within: 5 },
        ],
    },
    {
        // Last: player 0 is out after this one.
        name: "bankrupt-confirm-to-bank",
        steps: [
            "monopolis_debug bankruptbank 0",
            { expect: { turn: "landed", pID: 0, debt: { amount: 9999, creditor: -1, reason: "tax" }, caps: { bankrupt: true, pay: false } },
              ui: { classes: ["CanBankrupt", "ShowPay"], buttons: ["PayRentButton", "StartTradeButton", "BankruptButton"], disabled: ["PayRentButton"] } },
            "monopolis_requestbankrupt",
            { expect: { ui: "bankrupt_confirm" },
              ui: { classes: ["UIbankrupt_confirm"], buttons: ["BankruptButton", "CancelBankruptButton"] } },
            "monopolis_requestbankrupt",
            { expect: { alive: { 0: false }, owner: { magenta1: -1, brown1: -1 } }, within: 5 },
        ],
    },
];

/** Mismatches between `expected` (a subset) and `actual`, as "path: expected X, got Y". Empty when it matches. */
export function mismatches(expected: unknown, actual: unknown, path = ""): string[] {
    if (expected !== null && typeof expected === "object" && !Array.isArray(expected)) {
        if (actual === null || typeof actual !== "object") {
            return [`${path || "."}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`];
        }
        const out: string[] = [];
        for (const [key, value] of Object.entries(expected as Record<string, unknown>)) {
            out.push(...mismatches(value, (actual as Record<string, unknown>)[key], path ? `${path}.${key}` : key));
        }
        // `modifiers: {}` means "no modifiers": an empty expected object must match an empty actual one.
        if (Object.keys(expected as object).length === 0 && Object.keys(actual as object).length > 0) {
            out.push(`${path || "."}: expected {}, got ${JSON.stringify(actual)}`);
        }
        return out;
    }
    if (JSON.stringify(expected) !== JSON.stringify(actual)) {
        return [`${path || "."}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`];
    }
    return [];
}
