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
    /** Notice text that must be on screen. `{}` stands in for the giver's name. */
    toast?: string;
    /** Whether the Houses / Hotels supply banner is on screen. */
    housingMarket?: boolean;
    /** Match clock has a box and is the topmost panel at its center. */
    clockOnTop?: boolean;
    /** Hover the debt note and require these strings in the breakdown tooltip. */
    breakdown?: string[];
    /** Trade seats that show "In trade". Every other seat must show "Drop here to add". The opener is not included unless they are a participant. */
    tradeIn?: number[];
    /** Colour columns (TradePlayerSlot_<pID>_<categoryId>) that must or must not show the group lock, and individual title cells. */
    tradeLock?: { locked: string[], unlocked?: string[], cells?: string[], freeCells?: string[] };
    /**
     * Leaving / Arriving on property tiles and jail cards. `stripJail` ids must sit in that player's
     * gold row, next to their money, and not on the property strip.
     * `absent` ids must not be in the HUD.
     */
    tradeFlow?: { leaving?: string[], arriving?: string[], unmarked?: string[], absent?: string[], stripJail?: string[] };
    /**
     * Confirm overlay. `progress` is a substring of the "n of m accepted" label.
     * `block` strings must appear in the shortfall banner. `blocked` is that banner in its
     * refusing state, which is the debt breakdown with the house rule on.
     */
    confirm?: {
        shown?: boolean;
        blocked?: boolean;
        progress?: string;
        acceptDisabled?: boolean;
        block?: string[];
    };
}

export interface CheckStep {
    /** Omitted for a HUD-only check: the probe skips the step, the HUD runner skips the snapshot (it needs tools). */
    expect?: Record<string, unknown>;
    /** Seconds the expectation may take to come true. */
    within?: number;
    ui?: UiExpect;
}

export type Step = string | CheckStep;

export interface Scenario {
    name: string;
    /**
     * End the current match for real (forfeit down to one player, so it goes through postgame), take everyone
     * back to the lobby and let the ready countdown start a new GameMode before this scenario. The probe checks
     * the new match is clean: new match id, everyone alive with 1500, no owned titles, no open trade.
     */
    freshMatch?: boolean;
    /**
     * Flags (`/flag` syntax, e.g. "startAuction") set before this scenario's fresh match starts, so the new match
     * boots with them, and switched off again when the scenario ends. Only with `freshMatch`.
     */
    flags?: string[];
    /** Skip the leading `reset` so the match-start state the flags produced is what the steps see. */
    noReset?: boolean;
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

/** Buy teal1 and stop on an end turn, so trade is allowed and nobody is in debt. */
const TRADE_TURN: Step[] = [
    "monopolis_debug owe 0 1 50 teal1",
    "monopolis_debug own -1 teal1",
    "monopolis_requestpurchase",
    { expect: { turn: "endturn", caps: { trade: true }, debt: null, owner: { teal1: 0 }, money: { 0: 1400 } } },
];

const WALK = 20; // seconds a hero walk may take in the sandbox

/**
 * Player 0 is on an end turn. Pass the other three seats so player 0 can roll again.
 * Each walks from GO to Jail with 4+6, which is just visiting and not doubles.
 */
const PASS_OTHER_TURNS: Step[] = [
    "monopolis_endturn",
    { expect: { turn: "start", pID: 1 }, within: 10 },
    "monopolis_requestdiceroll 4 6",
    { expect: { turn: "endturn", pID: 1, location: { 1: 10 } }, within: WALK },
    "monopolis_endturn",
    { expect: { turn: "start", pID: 2 }, within: 10 },
    "monopolis_requestdiceroll 4 6",
    { expect: { turn: "endturn", pID: 2, location: { 2: 10 } }, within: WALK },
    "monopolis_endturn",
    { expect: { turn: "start", pID: 3 }, within: 10 },
    "monopolis_requestdiceroll 4 6",
    { expect: { turn: "endturn", pID: 3, location: { 3: 10 } }, within: WALK },
    "monopolis_endturn",
    { expect: { turn: "start", pID: 0 }, within: 10 },
];

export const scenarios: Scenario[] = [
    {
        name: "start-roll-only",
        steps: [
            { expect: { turn: "start", debt: null, caps: { roll: true, endTurn: false, trade: false } },
              ui: { classes: ["start", "CanRoll"], buttons: ["RollDiceButton"], housingMarket: false } },
        ],
    },
    {
        // End turn with no titles still opens property management, but the supply banner stays down.
        name: "housing-market-hidden-without-property",
        steps: [
            "monopolis_debug endturn",
            { expect: { turn: "endturn", caps: { renovateSell: true, endTurn: true } },
              ui: { classes: ["endturn", "CanRenovateSell", "CanEndTurn"], buttons: ["EndturnButton", "StartTradeButton"], housingMarket: false } },
            "monopolis_debug own 0 teal1",
            { expect: { owner: { teal1: 0 } },
              ui: { housingMarket: true } },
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
              ui: { classes: ["endturn", "CanEndTurn"], buttons: ["EndturnButton", "StartTradeButton"], housingMarket: true } },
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
        // Player 0 opens the trade but never offers, so they are not a participant. Player 1 holds a developed
        // orange monopoly (a house on one title) plus a lone brown; the house locks every orange tile, not the brown.
        name: "trade-badge-and-group-lock",
        steps: [
            "monopolis_debug own 1 orange1 houses 1",
            "monopolis_debug own 1 orange2",
            "monopolis_debug own 1 orange3",
            "monopolis_debug own 1 brown1",
            "monopolis_debug owe 0 bank 50 tax1",
            "monopolis_debug money 0 1",
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_property","property":"brown1","from":1,"to":2}',
            { expect: { ui: "trade", trade: { initiator: 0, participants: [1, 2] } },
              ui: {
                classes: ["UItrade"],
                buttons: [],
                tradeIn: [1, 2],
                tradeLock: {
                    locked: ["TradePlayerSlot_1_3"],
                    unlocked: ["TradePlayerSlot_1_0", "TradePlayerSlot_0_3"],
                    cells: ["TradeProperty_1_orange1", "TradeProperty_1_orange2", "TradeProperty_1_orange3"],
                    freeCells: ["TradeProperty_1_brown1", "TradeProperty_0_orange1"],
                },
                tradeFlow: {
                    leaving: ["TradeProperty_1_brown1"],
                    arriving: ["TradeProperty_2_brown1"],
                    unmarked: ["TradeProperty_1_orange1", "TradeProperty_0_brown1"],
                },
              } },
        ],
    },
    {
        // Chance Get Out of Jail Free leaves player 0's strip and arrives on player 3. brown1 does the same, 1 → 2.
        name: "trade-strip-outlines",
        steps: [
            "monopolis_debug draw chance fuckjail",
            { expect: { turn: "card_result" } },
            "monopolis_debug money 0 0",
            "monopolis_debug owe 0 1 2 brown1",
            { expect: { turn: "landed", pID: 0, owner: { brown1: 1 }, money: { 0: 0 } } },
            "monopolis_requesttrade",
            { expect: { ui: "trade", trade: { offers: [] } } },
            'monopolis_trade {"type":"add_property","property":"brown1","from":1,"to":2}',
            'monopolis_trade {"type":"add_jailcard","deck":"chance","from":0,"to":3}',
            { expect: { ui: "trade", trade: { offers: [
                { type: "property", from: 1, to: 2, property: "brown1" },
                { type: "jailcard", from: 0, to: 3, deck: "chance" },
            ] } },
              ui: { tradeFlow: {
                leaving: ["TradeProperty_1_brown1", "JailKeycard_trade_0_chance"],
                arriving: ["TradeProperty_2_brown1", "JailKeycard_arrive_3_chance"],
                unmarked: ["TradeProperty_1_teal1", "TradeProperty_0_brown1", "TradeProperty_2_brown2"],
                stripJail: ["JailKeycard_trade_0_chance", "JailKeycard_arrive_3_chance"],
              } } },
            'monopolis_trade {"type":"remove_property","property":"brown1"}',
            'monopolis_trade {"type":"remove_jailcard","deck":"chance"}',
            { expect: { ui: "trade", trade: { offers: [] } },
              ui: { tradeFlow: {
                unmarked: ["TradeProperty_1_brown1", "TradeProperty_2_brown1", "JailKeycard_trade_0_chance"],
                absent: ["JailKeycard_arrive_3_chance"],
                stripJail: ["JailKeycard_trade_0_chance"],
              } } },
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
        // Player 0 owes player 1 rent and receives mortgaged brown2 (a trade would do this): the mortgage_decision is
        // the head task and the landed rent is the paused turn. Keep (10%) puts the rent back and it pays normally.
        name: "mortgage-decision-keep-resumes-payrent",
        steps: [
            "monopolis_debug owe 0 1 50 teal1",
            "monopolis_debug own 2 brown2 mortgaged",
            "monopolis_debug tradedmortgage 2 0 brown2",
            { expect: { task: "mortgage_decision", turn: "landed", pID: 0, queue: [{ type: "mortgage_decision", actor: 0, property: "brown2", source: "trade" }], debt: { amount: 3, creditor: -1, reason: "mortgage_interest" }, caps: { pay: false } },
              ui: { classes: ["Task_mortgage_decision", "HasTask"] } },
            "monopolis_mortgagechoice brown2 keep",
            { expect: { task: null, queue: [], turn: "landed", pID: 0, money: { 0: 1497 }, houses: { brown2: -1 }, debt: { amount: 6, creditor: 1, reason: "payrent" }, caps: { pay: true, roll: false, endTurn: false } },
              ui: { classes: ["landed", "landing_rent", "ShowPay", "CanPay"], buttons: ["PayRentButton"] } },
            "monopolis_requestpayrent",
            { expect: { turn: "endturn", pID: 0, queue: [], money: { 0: 1491, 1: 1506 }, houses: { brown2: -1 } } },
        ],
    },
    {
        // Same, but unmortgage (110%): the title comes back live, then the paused rent pays.
        name: "mortgage-decision-unmortgage-resumes-payrent",
        steps: [
            "monopolis_debug owe 0 1 50 teal1",
            "monopolis_debug own 2 brown2 mortgaged",
            "monopolis_debug tradedmortgage 2 0 brown2",
            { expect: { task: "mortgage_decision", turn: "landed", pID: 0 } },
            "monopolis_mortgagechoice brown2 unmortgage",
            { expect: { task: null, queue: [], turn: "landed", pID: 0, money: { 0: 1467 }, houses: { brown2: 0 }, debt: { amount: 6, creditor: 1, reason: "payrent" }, caps: { pay: true } } },
            "monopolis_requestpayrent",
            { expect: { turn: "endturn", pID: 0, queue: [], money: { 0: 1461, 1: 1506 }, houses: { brown2: 0 } } },
        ],
    },
    {
        // The watcher view with the tools flag off. Player 1 owes a mortgage_decision, player 0 is the local seat.
        // The watcher still sees the Keep / Unmortgage buttons, but disabled.
        // With tools on, player 0 acts for player 1 (ToolsActing); with tools off it only watches, and its press
        // is refused. The HUD-only steps (no expect) read the HUD while tools is off, because monopolis_debug
        // needs tools; the tools flag comes back on before the logic checks.
        name: "watcher-tools-off-mortgage-decision",
        steps: [
            "monopolis_debug own 2 brown1 mortgaged",
            "monopolis_debug tradedmortgage 2 1 brown1",
            { expect: { task: "mortgage_decision", queue: [{ type: "mortgage_decision", actor: 1, property: "brown1", source: "trade" }] },
              ui: { classes: ["HasTask", "Task_mortgage_decision", "IsActor", "ToolsActing"], notClasses: ["Watching"] } },
            "flag no-tools",
            { ui: { classes: ["HasTask", "Task_mortgage_decision", "Watching"], notClasses: ["IsActor", "ToolsActing"], buttons: ["MortgageKeepButton", "MortgageUnmortgageButton"], disabled: ["MortgageKeepButton", "MortgageUnmortgageButton"] } },
            "monopolis_mortgagechoice brown1 keep",
            { ui: { classes: ["HasTask", "Task_mortgage_decision", "Watching"], notClasses: ["IsActor", "ToolsActing"], buttons: ["MortgageKeepButton", "MortgageUnmortgageButton"], disabled: ["MortgageKeepButton", "MortgageUnmortgageButton"] } },
            "flag tools",
            { expect: { task: "mortgage_decision", queue: [{ type: "mortgage_decision", actor: 1, property: "brown1", source: "trade" }], money: { 1: 1500 } },
              ui: { classes: ["HasTask", "IsActor", "ToolsActing"], notClasses: ["Watching"] } },
            "monopolis_mortgagechoice brown1 keep",
            { expect: { task: null, queue: [], money: { 1: 1497 }, houses: { brown1: -1 } } },
        ],
    },
    {
        // Player 0 owes player 1 rent and, mid-debt, receives mortgaged brown2, so a mortgage_decision for player 0 is
        // the head task. Player 0 cannot pay and goes bankrupt from that task. The rent owed to player 1 is the real
        // underlying debt, so player 0's mortgage_decision is voided, brown2 goes to player 1 still mortgaged, and
        // player 1 gets a mortgage_decision of their own for it.
        name: "mortgage-decision-bankrupt-to-player",
        steps: [
            "monopolis_debug owe 0 1 50 teal1",
            "monopolis_debug own 2 brown2 mortgaged",
            "monopolis_debug tradedmortgage 2 0 brown2",
            "monopolis_debug money 0 0",
            { expect: { task: "mortgage_decision", pID: 0, owner: { teal1: 1, brown2: 0 }, debt: { amount: 3, creditor: -1, reason: "mortgage_interest" }, caps: { bankrupt: true } } },
            "monopolis_requestbankrupt",
            { expect: { ui: "bankrupt_confirm" } },
            "monopolis_requestbankrupt",
            { expect: { alive: { 0: false }, owner: { brown2: 1, teal1: 1 }, houses: { brown2: -1 }, queue: [{ type: "mortgage_decision", actor: 1, property: "brown2", source: "bankruptcy" }] }, within: 5 },
        ],
    },
    {
        // Player 1 is not the turn player (player 0 is, at start), but received mortgaged brown2, so player 1 has a
        // mortgage_decision. Player 1 cannot pay the 10% and goes bankrupt from that task: to the bank.
        freshMatch: true,
        name: "mortgage-decision-offturn-bankrupt-to-bank",
        steps: [
            "monopolis_debug own 2 brown2 mortgaged",
            "monopolis_debug tradedmortgage 2 1 brown2",
            "monopolis_debug money 1 0",
            { expect: { task: "mortgage_decision", turn: "start", pID: 0, owner: { brown2: 1 }, debt: { amount: 3, creditor: -1, reason: "mortgage_interest" } } },
            "monopolis_requestbankrupt",
            { expect: { ui: "bankrupt_confirm" } },
            "monopolis_requestbankrupt",
            { expect: { alive: { 1: false }, owner: { brown2: -1 } }, within: 5 },
        ],
    },
    {
        // Same as mortgage-decision-bankrupt-to-player, but player 0 leaves the server (forfeit) while the
        // mortgage_decision is the head task. Same outcome: player 1 gets brown2 mortgaged and its decision.
        freshMatch: true,
        name: "mortgage-decision-forfeit-to-player",
        steps: [
            "monopolis_debug owe 0 1 50 teal1",
            "monopolis_debug own 2 brown2 mortgaged",
            "monopolis_debug tradedmortgage 2 0 brown2",
            "monopolis_debug money 0 0",
            { expect: { task: "mortgage_decision", pID: 0, debt: { amount: 3, creditor: -1, reason: "mortgage_interest" } } },
            "monopolis_debug forfeit 0",
            { expect: { alive: { 0: false }, owner: { brown2: 1, teal1: 1 }, houses: { brown2: -1 }, queue: [{ type: "mortgage_decision", actor: 1, property: "brown2", source: "bankruptcy" }] }, within: 5 },
        ],
    },
    {
        // A non-initiator participant forfeits: the trade stays open without them and their offer line goes.
        // Fresh match: the mortgage-decision bankruptcies above leave player 0 out and a bank auction queued.
        freshMatch: true,
        name: "trade-participant-forfeit-keeps-trade",
        steps: [
            // Player 0 is in debt, so it may open a trade. Offers: 1 gives 0 teal1, 3 gives 0 teal2 and 50 (3 players in the trade).
            "monopolis_debug own 1 teal1",
            "monopolis_debug own 3 teal2",
            "monopolis_debug owe 0 1 50 brown1",
            "monopolis_debug money 0 1",
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_property","property":"teal1","from":1,"to":0}',
            'monopolis_trade {"type":"add_property","property":"teal2","from":3,"to":0}',
            'monopolis_trade {"type":"add_money","from":3,"to":0,"money":50}',
            // One confirm (while editing) moves the trade to confirmation; player 1 has accepted.
            'monopolis_trade {"type":"confirm"}',
            'monopolis_trade {"type":"accept"}',
            { expect: { ui: "trade", trade: { initiator: 0, participants: [1, 0, 3], status: 1, offers: [{ type: "property", from: 1, to: 0, property: "teal1" }, { type: "property", from: 3, to: 0, property: "teal2" }, { type: "money", from: 3, to: 0, money: 50 }] } } },
            "monopolis_debug forfeit 3",
            // Back to editing, confirmations cleared, player 3's property and money lines gone.
            { expect: { alive: { 3: false }, ui: "trade", trade: { initiator: 0, participants: [1, 0], offers: [{ type: "property", from: 1, to: 0, property: "teal1" }], status: 0, confirmations: {} } }, within: 5 },
        ],
    },
    {
        // Fresh match: a filtered run (e.g. "bankrupt") reaches this straight after the mortgage-decision bankruptcies,
        // which leave players out and a task queued.
        freshMatch: true,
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
        // Fresh match: by now players 2 and 3 are out, so player 0 going bankrupt to the bank would leave only
        // player 1 and end the match into postgame.
        freshMatch: true,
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
    {
        // Orbanes Chairman ruling: buildings @½, bank buys titles (face / half if mortgaged), split cash
        // evenly with remainder +1 each from the drawer's left around the table, then auction clear titles.
        // Estate: cash 6 + magenta houses (2×100/2=100) + buybacks brown1 30 + railroad1 200 + magenta1 140 = 476.
        // Among players 1,2,3: base 158, odd 2 → 159, 159, 158 (round-robin from left).
        freshMatch: true,
        name: "chairman-bankrupt-to-everyone",
        steps: [
            "monopolis_debug bankrupteveryone 0",
            { expect: { turn: "card_result", pID: 0, debt: { amount: 150, creditor: -1, reason: "chairman" }, caps: { bankrupt: true, pay: false } } },
            "monopolis_requestbankrupt",
            { expect: { ui: "bankrupt_confirm" } },
            "monopolis_requestbankrupt",
            { expect: {
                alive: { 0: false, 1: true, 2: true, 3: true },
                owner: { magenta1: -1, brown1: -1, railroad1: -1 },
                money: { 0: 0, 1: 1659, 2: 1659, 3: 1658 },
                queue: [
                    { type: "auction", property: "brown1", firstBidder: 1 },
                    { type: "auction", property: "railroad1", firstBidder: 1 },
                    { type: "auction", property: "magenta1", firstBidder: 1 },
                ],
            }, within: 5 },
        ],
    },
    {
        // The initiator forfeits: the whole trade is cancelled (ui_state cleared). Fresh match, because the
        // first match ended with players 0, 2 and 3 out.
        freshMatch: true,
        name: "trade-initiator-forfeit-cancels-trade",
        steps: [
            // Player 3 opens the trade; offers: 1 gives 3 teal1, 2 gives 3 teal2 (3 players in the trade).
            "monopolis_debug reset 3",
            "monopolis_debug own 1 teal1",
            "monopolis_debug own 2 teal2",
            "monopolis_debug owe 3 1 50 brown1",
            "monopolis_debug money 3 1",
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_property","property":"teal1","from":1,"to":3}',
            'monopolis_trade {"type":"add_property","property":"teal2","from":2,"to":3}',
            { expect: { ui: "trade", trade: { initiator: 3, participants: [1, 3, 2] } } },
            "monopolis_debug forfeit 3",
            { expect: { alive: { 3: false }, ui: "n/a", trade: null }, within: 5 },
        ],
    },
    {
        // Fresh match: the initiator (player 3) was forfeited in the previous scenario.
        freshMatch: true,
        name: "trade-last-counterparty-forfeit-cancels-trade",
        steps: [
            // Player 0 opens a 2-player trade with player 2 as the only counterparty.
            "monopolis_debug own 2 teal2",
            "monopolis_debug owe 0 1 50 brown1",
            "monopolis_debug money 0 1",
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_property","property":"teal2","from":2,"to":0}',
            { expect: { ui: "trade", trade: { initiator: 0, participants: [2, 0] } } },
            "monopolis_debug forfeit 2",
            { expect: { alive: { 2: false }, ui: "n/a", trade: null }, within: 5 },
        ],
    },
    {
        // Birthday card: player 1 cannot cover the $10, so it gets a pay_debt task to player 0 and the collection is paused
        // (resume finish_birthday). Player 1 is the last debtor and goes bankrupt with no titles: the debt is settled
        // from their estate (their cash goes to player 0, the creditor), the collection finishes for everyone still
        // in, and player 0's turn continues at end turn.
        freshMatch: true,
        name: "birthday-last-debtor-bankrupt-no-titles",
        steps: [
            "monopolis_debug money 1 5",
            "monopolis_debug draw communitychest birthday",
            { expect: { turn: "card_result", pID: 0 } },
            "monopolis_acknowledgecard",
            { expect: { task: "pay_debt", queue: [{ type: "pay_debt", actor: 1, amount: 10, creditor: 0, reason: "birthday" }], debt: { amount: 10, creditor: 0, reason: "birthday" }, caps: { bankrupt: true, pay: false } } },
            "monopolis_requestbankrupt",
            { expect: { ui: "bankrupt_confirm" } },
            "monopolis_requestbankrupt",
            { expect: { alive: { 0: true, 1: false, 2: true, 3: true }, task: null, queue: [], turn: "endturn", pID: 0, ui: "n/a", money: { 0: 1525, 1: 0, 2: 1490, 3: 1490 } }, within: 5 },
        ],
    },
    {
        // Birthday card with two debtors queued; the birthday player (player 0, the turn player) forfeits mid-collection.
        // DropBirthdayCollectionIfCreditorDead removes both birthday debts, nobody is charged, and the turn moves on.
        freshMatch: true,
        name: "birthday-player-forfeit-drops-collection",
        steps: [
            "monopolis_debug money 1 5",
            "monopolis_debug money 2 5",
            "monopolis_debug draw communitychest birthday",
            "monopolis_acknowledgecard",
            { expect: { task: "pay_debt", queue: [{ type: "pay_debt", actor: 1, amount: 10, creditor: 0, reason: "birthday" }, { type: "pay_debt", actor: 2, amount: 10, creditor: 0, reason: "birthday" }] } },
            "monopolis_debug forfeit 0",
            { expect: { alive: { 0: false, 1: true, 2: true, 3: true }, task: null, queue: [], turn: "start", pID: 1, ui: "n/a", money: { 1: 5, 2: 5, 3: 1500 } }, within: 5 },
        ],
    },
    {
        // The official turn player forfeits with nothing queued: the next alive seat gets a clean StartTurn.
        freshMatch: true,
        name: "forfeit-turn-player-starts-next",
        steps: [
            "monopolis_debug forfeit 0",
            { expect: { alive: { 0: false, 1: true }, turn: "start", pID: 1, task: null, queue: [], ui: "n/a", money: { 1: 1500, 2: 1500, 3: 1500 } }, within: 5 },
        ],
    },
    {
        // The turn player forfeits owning a title: the bank auctions it (queue resume next_turn). When the auction
        // drains (everyone withdraws, no sale) the queue hands over to the next alive player's start.
        freshMatch: true,
        name: "forfeit-turn-player-auction-drains-to-next-start",
        steps: [
            "monopolis_debug own 0 teal1",
            "monopolis_debug forfeit 0",
            { expect: { alive: { 0: false }, task: "auction", owner: { teal1: -1 }, queue: [{ type: "auction", property: "teal1", firstBidder: 1 }] }, within: 5 },
            "monopolis_auctionwithdraw",
            "monopolis_auctionwithdraw",
            "monopolis_auctionwithdraw",
            { expect: { task: null, queue: [], turn: "start", pID: 1, ui: "n/a", owner: { teal1: -1 } }, within: 10 },
        ],
    },
    {
        // The auction flag preset's match-start auction (StartRandomAuctionForTesting). The match boots with
        // flag startAuction: no StartTurn, the board is a landed turn for player 0 with an auction task on a random
        // unowned title, and the queue resumes to an end turn for player 0 (they never roll). Player 0 buys it with a
        // $10 bid, the rest withdraw, and end turn reaches player 1's start, so the game is not stuck.
        freshMatch: true,
        flags: ["startAuction"],
        noReset: true,
        name: "auction-preset-match-start-auction",
        steps: [
            { expect: { task: "auction", turn: "landed", pID: 0, ui: "n/a" }, within: 5 },
            "monopolis_auctionbid 10",
            "monopolis_auctionwithdraw",
            "monopolis_auctionwithdraw",
            "monopolis_auctionwithdraw",
            { expect: { task: null, queue: [], turn: "endturn", pID: 0, money: { 0: 1480, 1: 1500, 2: 1500, 3: 1500 } }, within: 10 },
            "monopolis_endturn",
            { expect: { turn: "start", pID: 1, task: null, queue: [] }, within: 5 },
        ],
    },
    {
        // A spectator board with no task. Player 0 forfeits and becomes a spectator (Phase_spectating) while the match
        // goes on. With tools off the board is watch-only: the Watching chrome, no task, no actor. The bar is dimmed, not
        // removed: the turn player's Roll button shows, disabled (the HUD keeps the Can* classes for the turn player).
        // The HUD-only step runs with tools off; tools comes back on before the logic check.
        freshMatch: true,
        name: "spectator-board-no-task",
        steps: [
            "monopolis_debug forfeit 0",
            { expect: { alive: { 0: false }, turn: "start", pID: 1, task: null, queue: [] }, within: 5 },
            "flag no-tools",
            { ui: { classes: ["Phase_spectating", "Watching"], notClasses: ["HasTask", "IsActor", "ToolsActing", "CanPay", "CanBuy", "CanEndTurn", "CanBankrupt", "CanTrade"], buttons: ["RollDiceButton"], disabled: ["RollDiceButton"] } },
            "flag tools",
            { expect: { turn: "start", pID: 1, task: null } },
        ],
    },
    {
        // One souls line per giver → recipient. A second drag adds to it. remove_money clears it.
        // A drag over the giver's souls is refused and toasted; incoming trade souls do not raise the cap.
        // Fresh match: the spectator scenario forfeited player 0.
        freshMatch: true,
        name: "trade-money-one-per-pair",
        steps: [
            "monopolis_debug owe 0 1 50 brown1",
            "monopolis_debug money 0 1",
            "monopolis_debug money 1 100",
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_money","from":1,"to":0,"money":40}',
            { expect: { ui: "trade", trade: { initiator: 0, participants: [1, 0], status: 0, offers: [{ type: "money", from: 1, to: 0, money: 40 }] } } },
            'monopolis_trade {"type":"add_money","from":1,"to":0,"money":50}',
            { expect: { trade: { offers: [{ type: "money", from: 1, to: 0, money: 90 }], participants: [1, 0] } } },
            // 90 + 40 would be 130. The line stays 90.
            'monopolis_trade {"type":"add_money","from":1,"to":0,"money":40}',
            { expect: { trade: { offers: [{ type: "money", from: 1, to: 0, money: 90 }] } },
              ui: { toast: "Not enough souls: {} is offering 130 but has 100." } },
            // Drop the 90 and send 60 + 40, the whole 100. One more soul is refused.
            'monopolis_trade {"type":"remove_money","from":1,"to":0,"money":90}',
            'monopolis_trade {"type":"add_money","from":1,"to":0,"money":60}',
            'monopolis_trade {"type":"add_money","from":1,"to":2,"money":40}',
            { expect: { trade: { participants: [1, 0, 2], offers: [{ type: "money", from: 1, to: 0, money: 60 }, { type: "money", from: 1, to: 2, money: 40 }] } } },
            'monopolis_trade {"type":"add_money","from":1,"to":2,"money":1}',
            { expect: { trade: { offers: [{ type: "money", from: 1, to: 0, money: 60 }, { type: "money", from: 1, to: 2, money: 40 }] } },
              ui: { toast: "Not enough souls: {} is offering 101 but has 100." } },
            // The amount does not have to match; there is only one line for the pair.
            'monopolis_trade {"type":"remove_money","from":1,"to":0,"money":1}',
            'monopolis_trade {"type":"remove_money","from":1,"to":2,"money":1}',
            { expect: { trade: { offers: [], participants: [] } } },
            // Player 0's soul coming the other way does not let player 1 offer more than 100.
            'monopolis_trade {"type":"add_money","from":0,"to":1,"money":1}',
            'monopolis_trade {"type":"add_money","from":1,"to":0,"money":500}',
            { expect: { trade: { offers: [{ type: "money", from: 0, to: 1, money: 1 }] } },
              ui: { toast: "Not enough souls: {} is offering 500 but has 100." } },
            'monopolis_trade {"type":"add_money","from":1,"to":0,"money":40}',
            // First confirm locks the deal. The second, with tradeAutoConfirm, accepts it.
            'monopolis_trade {"type":"confirm"}',
            'monopolis_trade {"type":"confirm"}',
            // Player 0 pays 1 and receives 40 (ends at 40). Player 1 pays 40 and receives 1 (100 - 40 + 1).
            { expect: { ui: "n/a", trade: null, money: { 0: 40, 1: 61 } }, within: 5 },
        ],
    },
    {
        // Buy teal1 so the turn is an end turn (trade is allowed, nobody is in debt).
        // brown1's mortgage is 30; the keep fee is 10% = 3. teal2 is not mortgaged, so it adds nothing.
        // Exactly 3 souls passes, then the keep decision is queued for brown1 only.
        name: "trade-keep-fee-affordable",
        steps: [
            ...TRADE_TURN,
            "monopolis_debug own 1 brown1 mortgaged",
            "monopolis_debug own 1 teal2",
            "monopolis_debug money 0 3",
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_property","property":"brown1","from":1,"to":0}',
            'monopolis_trade {"type":"add_property","property":"teal2","from":1,"to":0}',
            { expect: { trade: { status: 0, offers: [{ type: "property", from: 1, to: 0, property: "brown1" }, { type: "property", from: 1, to: 0, property: "teal2" }] }, money: { 0: 3 } },
              ui: { notClasses: ["TradeMortgageWarn", "TradeDebtShort"] } },
            'monopolis_trade {"type":"confirm"}',
            'monopolis_trade {"type":"confirm"}',
            { expect: {
                ui: "n/a", trade: null, money: { 0: 3, 1: 1500 },
                owner: { brown1: 0, teal2: 0 }, houses: { brown1: -1, teal2: 0 },
                task: "mortgage_decision", debt: { amount: 3, creditor: -1, reason: "mortgage_interest" },
                queue: [{ type: "mortgage_decision", actor: 0, property: "brown1", source: "trade" }],
            }, within: 5 },
        ],
    },
    {
        // 2 souls cannot cover brown1's keep fee of 3. Nobody is in debt, so the note warns
        // and confirm is still allowed. A later trade where player 2 is the receiver warns too.
        name: "trade-keep-fee-blocks-confirm",
        steps: [
            ...TRADE_TURN,
            "monopolis_debug own 1 brown1 mortgaged",
            "monopolis_debug money 0 2",
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_property","property":"brown1","from":1,"to":0}',
            { expect: { ui: "trade", money: { 0: 2 }, owner: { brown1: 1 }, houses: { brown1: -1 }, trade: { status: 0, confirmations: {}, offers: [{ type: "property", from: 1, to: 0, property: "brown1" }] } },
              ui: { classes: ["TradeMortgageWarn"], notClasses: ["TradeDebtShort"], toast: "Warning: {} would have 2 after this trade, but the keep fee is 3." } },
            'monopolis_trade {"type":"confirm"}',
            { expect: { trade: { status: 1 } } },
            'monopolis_trade {"type":"reject"}',
            { expect: { ui: "n/a", trade: null, owner: { brown1: 1 } }, within: 5 },
            "monopolis_debug money 0 1500",
            "monopolis_debug money 2 0",
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_property","property":"brown1","from":1,"to":2}',
            { expect: { ui: "trade", money: { 0: 1500, 2: 0 }, owner: { brown1: 1 }, trade: { status: 0, participants: [1, 2], confirmations: {} } },
              ui: { classes: ["TradeMortgageWarn"], notClasses: ["TradeDebtShort"], toast: "Warning: {} would have 0 after this trade, but the keep fee is 3." } },
            'monopolis_trade {"type":"confirm"}',
            { expect: { trade: { status: 1 } } },
        ],
    },
    {
        // Confirm while player 2 can afford the fee, then take their souls away. Nobody is in debt,
        // so the note warns and accept is still allowed.
        name: "trade-keep-fee-blocks-accept",
        steps: [
            ...TRADE_TURN,
            "monopolis_debug own 1 brown1 mortgaged",
            "monopolis_debug money 2 10",
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_property","property":"brown1","from":1,"to":2}',
            'monopolis_trade {"type":"confirm"}',
            { expect: { ui: "trade", trade: { status: 1, confirmations: {}, participants: [1, 2] } } },
            "monopolis_debug money 2 0",
            { expect: { ui: "trade", money: { 2: 0 }, owner: { brown1: 1 }, trade: { status: 1 } },
              ui: { classes: ["TradeMortgageWarn"], notClasses: ["TradeDebtShort"], toast: "Warning: {} would have 0 after this trade, but the keep fee is 3." } },
            'monopolis_trade {"type":"accept"}',
            { expect: { trade: { status: 1, confirmations: { 0: true } } } },
            'monopolis_trade {"type":"confirm"}',
            { expect: { ui: "n/a", trade: null, owner: { brown1: 2 }, money: { 2: 0 }, task: "mortgage_decision", queue: [{ type: "mortgage_decision", actor: 2, property: "brown1", source: "trade" }] }, within: 5 },
        ],
    },
    {
        // 2 souls cannot cover a fee of 3. One soul coming the other way makes post-trade cash 3.
        name: "trade-keep-fee-incoming-cash",
        steps: [
            ...TRADE_TURN,
            "monopolis_debug own 1 brown1 mortgaged",
            "monopolis_debug money 0 2",
            "monopolis_debug money 1 1500",
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_property","property":"brown1","from":1,"to":0}',
            'monopolis_trade {"type":"add_money","from":1,"to":0,"money":1}',
            { expect: { trade: { offers: [{ type: "property", from: 1, to: 0, property: "brown1" }, { type: "money", from: 1, to: 0, money: 1 }] }, money: { 0: 2 } },
              ui: { notClasses: ["TradeMortgageWarn", "TradeDebtShort"] } },
            'monopolis_trade {"type":"confirm"}',
            'monopolis_trade {"type":"confirm"}',
            { expect: {
                ui: "n/a", trade: null, money: { 0: 3, 1: 1499 },
                owner: { brown1: 0 }, houses: { brown1: -1 },
                task: "mortgage_decision",
                queue: [{ type: "mortgage_decision", actor: 0, property: "brown1", source: "trade" }],
            }, within: 5 },
        ],
    },
    {
        // brown1 and brown2 are 3 each. 5 souls covers one fee and not the sum, so the note warns.
        // 6 covers both, and the warning goes away.
        name: "trade-keep-fee-sums",
        steps: [
            ...TRADE_TURN,
            "monopolis_debug own 1 brown1 mortgaged",
            "monopolis_debug own 1 brown2 mortgaged",
            "monopolis_debug money 0 5",
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_property","property":"brown1","from":1,"to":0}',
            'monopolis_trade {"type":"add_property","property":"brown2","from":1,"to":0}',
            { expect: { ui: "trade", money: { 0: 5 }, owner: { brown1: 1, brown2: 1 }, trade: { status: 0, confirmations: {} } },
              ui: { classes: ["TradeMortgageWarn"], notClasses: ["TradeDebtShort"], toast: "Warning: {} would have 5 after this trade, but the keep fee is 6." } },
            'monopolis_trade {"type":"cancel"}',
            { expect: { ui: "n/a", trade: null } },
            "monopolis_debug money 0 6",
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_property","property":"brown1","from":1,"to":0}',
            'monopolis_trade {"type":"add_property","property":"brown2","from":1,"to":0}',
            { expect: { trade: { status: 0, offers: [{ type: "property", from: 1, to: 0, property: "brown1" }, { type: "property", from: 1, to: 0, property: "brown2" }] }, money: { 0: 6 } },
              ui: { notClasses: ["TradeMortgageWarn", "TradeDebtShort"] } },
            'monopolis_trade {"type":"confirm"}',
            'monopolis_trade {"type":"confirm"}',
            { expect: {
                ui: "n/a", trade: null, money: { 0: 6, 1: 1500 },
                owner: { brown1: 0, brown2: 0 }, houses: { brown1: -1, brown2: -1 },
                queue: [
                    { type: "mortgage_decision", actor: 0, property: "brown1", source: "trade" },
                    { type: "mortgage_decision", actor: 0, property: "brown2", source: "trade" },
                ],
            }, within: 5 },
        ],
    },
    {
        // Two receivers would be short on keep fees and one can pay. Nobody is in debt, so the
        // note warns and confirm is still allowed.
        name: "trade-keep-fee-all-short",
        steps: [
            ...TRADE_TURN,
            "monopolis_debug own 1 brown1 mortgaged",
            "monopolis_debug own 1 brown2 mortgaged",
            "monopolis_debug own 1 teal2 mortgaged",
            "monopolis_debug money 0 1",
            "monopolis_debug money 2 0",
            "monopolis_debug money 3 100",
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_property","property":"brown1","from":1,"to":0}',
            'monopolis_trade {"type":"add_property","property":"brown2","from":1,"to":3}',
            'monopolis_trade {"type":"add_property","property":"teal2","from":1,"to":2}',
            { expect: {
                ui: "trade", money: { 0: 1, 2: 0, 3: 100 },
                owner: { brown1: 1, brown2: 1, teal2: 1 },
                trade: { status: 0, confirmations: {}, participants: [1, 0, 3, 2] },
            },
              ui: { classes: ["TradeMortgageWarn"], notClasses: ["TradeDebtShort"], toast: "Warning: {} would have 1 after this trade, but the keep fee is 3. {} would have 0 after this trade, but the keep fee is 5." } },
            'monopolis_trade {"type":"confirm"}',
            { expect: { trade: { status: 1 } } },
        ],
    },
    {
        // Same shortfall as trade-debt-keep-fee, but the rule is off: the note warns, listing the
        // rent and the keep fee, and confirm is still allowed.
        freshMatch: true,
        name: "trade-debt-warn",
        steps: [
            "monopolis_debug owe 0 1 50 teal1",
            "monopolis_debug money 0 1",
            "monopolis_debug own 1 brown1 mortgaged",
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_property","property":"brown1","from":1,"to":0}',
            'monopolis_trade {"type":"add_money","from":1,"to":0,"money":6}',
            { expect: { ui: "trade", money: { 0: 1 }, trade: { status: 0 } },
              ui: { classes: ["TradeMortgageWarn"], notClasses: ["TradeDebtShort"], toast: "Warning: {} would have 7 after this trade, but owes 9.", breakdown: ["9", "6", "Rent", "3", "Mediterranean Avenue mortgage"] } },
            'monopolis_trade {"type":"confirm"}',
            { expect: { trade: { status: 1 } } },
        ],
    },
    {
        // House rule tradeMustCoverDebt. Player 0 owes 6 rent on teal1 and holds 1 soul. Receiving 10
        // leaves 11, which covers the debt, so the trade completes.
        freshMatch: true,
        flags: ["tradeMustCoverDebt"],
        name: "trade-debt-covered",
        steps: [
            "monopolis_debug owe 0 1 50 teal1",
            "monopolis_debug money 0 1",
            "monopolis_debug money 1 100",
            { expect: { debt: { amount: 6, creditor: 1, reason: "payrent" }, money: { 0: 1, 1: 100 }, caps: { trade: true, pay: false } } },
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_money","from":1,"to":0,"money":10}',
            { expect: { trade: { offers: [{ type: "money", from: 1, to: 0, money: 10 }] } },
              ui: { notClasses: ["TradeDebtShort"] } },
            'monopolis_trade {"type":"confirm"}',
            'monopolis_trade {"type":"confirm"}',
            { expect: { ui: "n/a", trade: null, money: { 0: 11, 1: 90 }, debt: { amount: 6, creditor: 1 }, caps: { pay: true, bankrupt: false } }, within: 5 },
        ],
    },
    {
        // Same debt. Four souls would leave 5, below 6, so confirm stays in editing and toasts the clicker.
        // A later line of 5 covers, until the debtor's cash is taken away: accept and the auto-confirm are refused.
        // The 3s apply window does not re-check the debt, so souls pulled back after lock-in still move.
        freshMatch: true,
        flags: ["tradeMustCoverDebt"],
        name: "trade-debt-short",
        steps: [
            "monopolis_debug owe 0 1 50 teal1",
            "monopolis_debug money 0 1",
            "monopolis_debug money 1 100",
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_money","from":1,"to":0,"money":4}',
            'monopolis_trade {"type":"confirm"}',
            { expect: { ui: "trade", money: { 0: 1, 1: 100 }, trade: { status: 0, offers: [{ type: "money", from: 1, to: 0, money: 4 }], participants: [1, 0] } },
              ui: { classes: ["TradeDebtShort"], toast: "Not enough souls: {} would have 5 after this trade, but owes 6.", confirm: { shown: false } } },
            'monopolis_trade {"type":"remove_money","from":1,"to":0}',
            'monopolis_trade {"type":"add_money","from":1,"to":0,"money":5}',
            'monopolis_trade {"type":"confirm"}',
            { expect: { trade: { status: 1, offers: [{ type: "money", from: 1, to: 0, money: 5 }], confirmations: {} } } },
            // 0 + 5 is below 6. Accept must not record, and confirm must not accept for everyone.
            "monopolis_debug money 0 0",
            'monopolis_trade {"type":"accept"}',
            { expect: { ui: "trade", money: { 0: 0, 1: 100 }, trade: { status: 1, offers: [{ type: "money", from: 1, to: 0, money: 5 }], confirmations: {} } },
              ui: { classes: ["TradeDebtShort"], toast: "Not enough souls: {} would have 5 after this trade, but owes 6.",
                    confirm: { shown: true, blocked: true, acceptDisabled: true, progress: "0 of 2", block: ["can't be accepted", "would have", "owes"] } } },
            'monopolis_trade {"type":"confirm"}',
            { expect: { trade: { status: 1, confirmations: {} }, money: { 0: 0, 1: 100 } },
              ui: { classes: ["TradeDebtShort"], toast: "Not enough souls: {} would have 5 after this trade, but owes 6." } },
            // Covers again, so confirm locks it in. Pulling the soul back does not cancel the apply.
            "monopolis_debug money 0 1",
            'monopolis_trade {"type":"confirm"}',
            "monopolis_debug money 0 0",
            { expect: { ui: "n/a", trade: null, money: { 0: 5, 1: 95 }, debt: { amount: 6 } }, within: 5,
              ui: { notClasses: ["TradeDebtShort"], classes: ["UIna", "ShowPay"], buttons: ["PayRentButton", "StartTradeButton", "BankruptButton"], disabled: ["PayRentButton"] } },
        ],
    },
    {
        // brown1's keep fee is 3. Six souls leave player 0 with 7, short of the 6 rent plus that fee.
        // Eight souls leave 9, which covers both, and the keep decision is queued.
        freshMatch: true,
        flags: ["tradeMustCoverDebt"],
        name: "trade-debt-keep-fee",
        steps: [
            "monopolis_debug owe 0 1 50 teal1",
            "monopolis_debug money 0 1",
            "monopolis_debug own 1 brown1 mortgaged",
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_property","property":"brown1","from":1,"to":0}',
            'monopolis_trade {"type":"add_money","from":1,"to":0,"money":6}',
            'monopolis_trade {"type":"confirm"}',
            { expect: { ui: "trade", money: { 0: 1 }, owner: { brown1: 1 }, houses: { brown1: -1 }, trade: { status: 0 } },
              ui: { classes: ["TradeDebtShort"], toast: "Not enough souls: {} would have 7 after this trade, but owes 9.", breakdown: ["9", "6", "Rent", "3", "Mediterranean Avenue mortgage"], confirm: { shown: false } } },
            'monopolis_trade {"type":"remove_money","from":1,"to":0}',
            'monopolis_trade {"type":"add_money","from":1,"to":0,"money":8}',
            'monopolis_trade {"type":"confirm"}',
            'monopolis_trade {"type":"confirm"}',
            { expect: {
                ui: "n/a", trade: null, money: { 0: 9, 1: 1492 },
                owner: { brown1: 0 }, houses: { brown1: -1 },
                task: "mortgage_decision",
                queue: [{ type: "mortgage_decision", actor: 0, property: "brown1", source: "trade" }],
            }, within: 5 },
        ],
    },
    {
        // The rule is on, but the debt is already paid (end turn, nothing owed). Giving away every soul stands.
        freshMatch: true,
        flags: ["tradeMustCoverDebt"],
        name: "trade-debt-solvent",
        steps: [
            "monopolis_debug owe 0 1 50 teal1",
            "monopolis_requestpayrent",
            { expect: { turn: "endturn", debt: null, money: { 0: 1494, 1: 1506 }, caps: { trade: true, pay: false, bankrupt: false } } },
            "monopolis_requesttrade",
            'monopolis_trade {"type":"add_money","from":0,"to":1,"money":1494}',
            'monopolis_trade {"type":"confirm"}',
            'monopolis_trade {"type":"confirm"}',
            { expect: { ui: "n/a", trade: null, turn: "endturn", debt: null, money: { 0: 0, 1: 3000 } }, within: 5 },
        ],
    },
    {
        // Flag off: a tax still leaves the player, and Free Parking still pays nothing. No pile.
        name: "free-parking-vanilla",
        steps: [
            "monopolis_requestdiceroll 1 3",
            { expect: { turn: "landed", location: { 0: 4 }, debt: { amount: 200, reason: "tax" } }, within: WALK },
            "monopolis_requestpayrent",
            { expect: { turn: "endturn", money: { 0: 1300 }, freeParking: { amount: 0, shown: false, label: null } },
              ui: { notClasses: ["FreeParkingPot"], buttons: ["EndturnButton", "StartTradeButton"] } },
            ...PASS_OTHER_TURNS,
            // From tile 4, 11+5 reaches Free Parking (20) without passing GO.
            "monopolis_requestdiceroll 11 5",
            { expect: { turn: "endturn", location: { 0: 20 }, money: { 0: 1300 }, freeParking: { amount: 0, shown: false, label: null } }, within: WALK,
              ui: { classes: ["endturn"], notClasses: ["FreeParkingPot"], buttons: ["EndturnButton", "StartTradeButton"] } },
        ],
    },
    {
        // House rule on. The pot opens empty, with no soul pile. Tax, a bank fee, the jail fine,
        // and street repairs add to it. Landing on Free Parking pays the whole pot and clears the pile.
        freshMatch: true,
        flags: ["freeParking"],
        name: "free-parking-pot",
        steps: [
            { expect: { turn: "start", money: { 0: 1500 }, freeParking: { amount: 0, shown: false, label: null } },
              ui: { notClasses: ["FreeParkingPot"] } },
            "monopolis_requestdiceroll 1 3",
            { expect: { turn: "landed", location: { 0: 4 }, debt: { amount: 200, reason: "tax" } }, within: WALK },
            "monopolis_requestpayrent",
            { expect: { turn: "endturn", money: { 0: 1300 }, freeParking: { amount: 200, shown: true, label: 200 } },
              ui: { classes: ["FreeParkingPot"] } },
            "monopolis_debug draw communitychest COMMUNITYCHEST_Doctor",
            "monopolis_acknowledgecard",
            { expect: { turn: "endturn", money: { 0: 1250 }, freeParking: { amount: 250, shown: true, label: 250 } },
              ui: { classes: ["FreeParkingPot", "endturn"] } },
            ...PASS_OTHER_TURNS,
            // From tile 4, 11+5 reaches Free Parking (20) without passing GO.
            "monopolis_requestdiceroll 11 5",
            { expect: { turn: "endturn", location: { 0: 20 }, money: { 0: 1500 }, freeParking: { amount: 0, shown: false, label: null } }, within: WALK,
              ui: { classes: ["endturn"], notClasses: ["FreeParkingPot"], buttons: ["EndturnButton", "StartTradeButton"] } },
            "monopolis_debug jail 0",
            "monopolis_requestpayrent",
            { expect: { money: { 0: 1450 }, freeParking: { amount: 50, shown: true, label: 50 } }, within: 6,
              ui: { classes: ["FreeParkingPot"] } },
            "monopolis_debug own 0 brown1 houses 1",
            "monopolis_debug draw communitychest COMMUNITYCHEST_StreetRepairs",
            "monopolis_acknowledgecard",
            { expect: { turn: "endturn", money: { 0: 1410 }, houses: { brown1: 1 }, freeParking: { amount: 90, shown: true, label: 90 } },
              ui: { classes: ["FreeParkingPot", "endturn"] } },
        ],
    },
    {
        // House rule on, pot still empty. Landing on Free Parking pays nothing: money stays put and no pile appears.
        freshMatch: true,
        flags: ["freeParking"],
        name: "free-parking-empty",
        steps: [
            { expect: { turn: "start", money: { 0: 1500 }, freeParking: { amount: 0, shown: false, label: null } },
              ui: { notClasses: ["FreeParkingPot"] } },
            // From GO, 11+9 reaches Free Parking (20) without passing GO.
            "monopolis_requestdiceroll 11 9",
            { expect: { turn: "endturn", location: { 0: 20 }, money: { 0: 1500 }, freeParking: { amount: 0, shown: false, label: null } }, within: WALK,
              ui: { classes: ["endturn"], notClasses: ["FreeParkingPot"], buttons: ["EndturnButton", "StartTradeButton"] } },
        ],
    },
    {
        // The last house in the supply is auctioned, not sold at the $50 list price. The buyer bids first.
        // Winning holds the house unplaced. On the restored end turn it goes on a legal lot for free,
        // a second house on that lot is refused (build evenly), and selling it back is the normal half price.
        name: "building-auction-last-house",
        steps: [
            "monopolis_debug own 0 brown1",
            "monopolis_debug own 0 brown2",
            "monopolis_debug market 1 12",
            "monopolis_debug endturn",
            { expect: { turn: "endturn", caps: { renovateBuy: true }, owner: { brown1: 0, brown2: 0 }, houses: { brown1: 0, brown2: 0 }, market: { houses: 1, hotels: 12 }, pending: {} } },
            'monopolis_requestrenovation {"property":"brown1","houseCount":1}',
            { expect: {
                task: "auction", turn: "endturn", pID: 0,
                queue: [{ type: "auction", building: "house", property: "brown1", firstBidder: 0 }],
                houses: { brown1: 0 }, money: { 0: 1500 }, market: { houses: 1, hotels: 12 }, pending: {},
            }, ui: { classes: ["Task_auction", "HasTask", "AuctionBuilding", "AuctionHouse"], notClasses: ["CanBuy", "HasPendingHouse"], buttons: [] } },
            "monopolis_auctionbid 10",
            "monopolis_auctionwithdraw",
            "monopolis_auctionwithdraw",
            "monopolis_auctionwithdraw",
            { expect: {
                task: null, queue: [], turn: "endturn", pID: 0,
                money: { 0: 1480 }, pending: { 0: { houses: 1, hotels: 0 } },
                market: { houses: 0, hotels: 12 }, houses: { brown1: 0, brown2: 0 },
            }, within: 10, ui: { classes: ["endturn", "CanEndTurn", "HasPendingHouse"], notClasses: ["HasTask", "AuctionHouse"], buttons: ["EndturnButton", "StartTradeButton"] } },
            'monopolis_requestrenovation {"property":"brown1","houseCount":1}',
            { expect: { turn: "endturn", task: null, money: { 0: 1480 }, houses: { brown1: 1, brown2: 0 }, market: { houses: 0 }, pending: {} } },
            'monopolis_requestrenovation {"property":"brown1","houseCount":2}',
            { expect: { houses: { brown1: 1, brown2: 0 }, money: { 0: 1480 }, market: { houses: 0 }, pending: {} } },
            'monopolis_requestrenovation {"property":"brown1","houseCount":0}',
            { expect: { houses: { brown1: 0 }, money: { 0: 1505 }, market: { houses: 1, hotels: 12 }, pending: {} } },
        ],
    },
    {
        // Two houses left is still a list-price buy. The supply falling to one does not auction this purchase.
        name: "building-auction-not-last-house",
        steps: [
            "monopolis_debug own 0 brown1",
            "monopolis_debug own 0 brown2",
            "monopolis_debug market 2 12",
            "monopolis_debug endturn",
            'monopolis_requestrenovation {"property":"brown1","houseCount":1}',
            { expect: { task: null, turn: "endturn", money: { 0: 1450 }, houses: { brown1: 1 }, market: { houses: 1, hotels: 12 }, pending: {} } },
        ],
    },
    {
        // An empty house supply still refuses. There is no building to auction.
        name: "building-auction-no-houses-left",
        steps: [
            "monopolis_debug own 0 brown1",
            "monopolis_debug own 0 brown2",
            "monopolis_debug market 0 12",
            "monopolis_debug endturn",
            'monopolis_requestrenovation {"property":"brown1","houseCount":1}',
            { expect: { task: null, queue: [], turn: "endturn", money: { 0: 1500 }, houses: { brown1: 0 }, market: { houses: 0, hotels: 12 }, pending: {} } },
        ],
    },
    {
        // No monopoly: the build is refused before the supply is considered, so the last house is not auctioned.
        name: "building-auction-needs-monopoly",
        steps: [
            "monopolis_debug own 0 brown1",
            "monopolis_debug market 1 12",
            "monopolis_debug endturn",
            'monopolis_requestrenovation {"property":"brown1","houseCount":1}',
            { expect: { task: null, queue: [], money: { 0: 1500 }, houses: { brown1: 0 }, market: { houses: 1 }, pending: {} } },
        ],
    },
    {
        // Everyone passes. The house stays in the bank and the buyer is not charged.
        name: "building-auction-no-bids",
        steps: [
            "monopolis_debug own 0 brown1",
            "monopolis_debug own 0 brown2",
            "monopolis_debug market 1 12",
            "monopolis_debug endturn",
            'monopolis_requestrenovation {"property":"brown1","houseCount":1}',
            { expect: { task: "auction", queue: [{ type: "auction", building: "house", property: "brown1", firstBidder: 0 }] } },
            "monopolis_auctionwithdraw",
            "monopolis_auctionwithdraw",
            "monopolis_auctionwithdraw",
            "monopolis_auctionwithdraw",
            { expect: {
                task: null, queue: [], turn: "endturn", pID: 0,
                money: { 0: 1500 }, pending: {}, market: { houses: 1, hotels: 12 }, houses: { brown1: 0 },
            }, within: 10 },
        ],
    },
    {
        // The last hotel is its own auction. Placing it is free and returns that lot's four houses to the bank.
        name: "building-auction-last-hotel",
        steps: [
            "monopolis_debug own 0 brown1 houses 4",
            "monopolis_debug own 0 brown2 houses 4",
            "monopolis_debug market 10 1",
            "monopolis_debug endturn",
            'monopolis_requestrenovation {"property":"brown1","houseCount":5}',
            { expect: {
                task: "auction",
                queue: [{ type: "auction", building: "hotel", property: "brown1", firstBidder: 0 }],
                houses: { brown1: 4, brown2: 4 }, market: { houses: 10, hotels: 1 }, money: { 0: 1500 }, pending: {},
            }, ui: { classes: ["Task_auction", "AuctionBuilding", "AuctionHotel"], notClasses: ["AuctionHouse"], buttons: [] } },
            "monopolis_auctionbid 10",
            "monopolis_auctionwithdraw",
            "monopolis_auctionwithdraw",
            "monopolis_auctionwithdraw",
            { expect: {
                task: null, turn: "endturn", money: { 0: 1480 },
                pending: { 0: { houses: 0, hotels: 1 } },
                market: { houses: 10, hotels: 0 }, houses: { brown1: 4, brown2: 4 },
            }, within: 10, ui: { classes: ["HasPendingHotel", "endturn"], notClasses: ["HasPendingHouse", "HasTask"] } },
            'monopolis_requestrenovation {"property":"brown1","houseCount":5}',
            { expect: { houses: { brown1: 5, brown2: 4 }, money: { 0: 1480 }, market: { houses: 14, hotels: 0 }, pending: {} } },
        ],
    },
    {
        // A held hotel is not spent on a house. The house is bought from the bank at list price.
        name: "building-auction-held-hotel-does-not-place-as-house",
        steps: [
            "monopolis_debug own 0 brown1",
            "monopolis_debug own 0 brown2",
            "monopolis_debug pending 0 0 1",
            "monopolis_debug market 10 12",
            "monopolis_debug endturn",
            'monopolis_requestrenovation {"property":"brown1","houseCount":1}',
            { expect: {
                task: null, money: { 0: 1450 }, houses: { brown1: 1 },
                market: { houses: 9, hotels: 12 }, pending: { 0: { houses: 0, hotels: 1 } },
            } },
        ],
    },
    {
        // A held house can be placed while the player is short on a rent, then sold at half price.
        // Buying from the bank stays refused until they are solvent.
        name: "building-auction-place-while-in-debt",
        steps: [
            "monopolis_debug own 0 brown1",
            "monopolis_debug own 0 brown2",
            "monopolis_debug money 0 0",
            "monopolis_debug owe 0 1 50 teal1",
            { expect: { turn: "landed", debt: { amount: 6, creditor: 1 }, caps: { renovateBuy: false, placePending: false, renovateSell: true }, money: { 0: 0 }, houses: { brown1: 0 } },
              ui: { classes: ["CanRenovateSell", "CanBankrupt"], notClasses: ["CanRenovateBuy", "CanPlacePending"], buttons: ["PayRentButton", "StartTradeButton", "BankruptButton"], disabled: ["PayRentButton"] } },
            'monopolis_requestrenovation {"property":"brown1","houseCount":1}',
            { expect: { houses: { brown1: 0 }, money: { 0: 0 }, pending: {} } },
            "monopolis_debug pending 0 1 0",
            { expect: { caps: { placePending: true, renovateBuy: false }, pending: { 0: { houses: 1, hotels: 0 } } },
              ui: { classes: ["CanPlacePending", "HasPendingHouse"], notClasses: ["CanRenovateBuy"], buttons: ["PayRentButton", "StartTradeButton", "BankruptButton"], disabled: ["PayRentButton"] } },
            'monopolis_requestrenovation {"property":"brown1","houseCount":1}',
            { expect: { houses: { brown1: 1, brown2: 0 }, money: { 0: 0 }, pending: {}, caps: { placePending: false } } },
            'monopolis_requestrenovation {"property":"brown1","houseCount":0}',
            { expect: { houses: { brown1: 0 }, money: { 0: 25 }, market: { houses: 33 }, pending: {} } },
        ],
    },
    {
        // An unplaced house is not on a title. Bankruptcy returns it to the supply and pays nothing for it.
        // Player 1 goes out, so the suite can still reset player 0 afterwards.
        name: "building-auction-bankrupt-returns-unplaced",
        steps: [
            "monopolis_debug market 4 12",
            "monopolis_debug pending 1 1 0",
            "monopolis_debug owe 1 bank 9999 tax1",
            { expect: { pID: 1, pending: { 1: { houses: 1, hotels: 0 } }, market: { houses: 4, hotels: 12 } } },
            "monopolis_requestbankrupt",
            "monopolis_requestbankrupt",
            { expect: { alive: { 0: true, 1: false }, turn: "start", pID: 2, task: null, queue: [], pending: {}, market: { houses: 5, hotels: 12 }, money: { 0: 1500 } }, within: 5 },
            // Later HUD checks assume every seat is still in the match. Reset does not bring a dead seat back.
            "monopolis_debug revive 1",
        ],
    },
    {
        // Chairman bankruptcy uses the same liquidation spine. The unplaced house still returns
        // to the supply, and the two houses already on magenta1 come back with it.
        // Fresh match: the Chairman scenario above leaves player 0 out and title auctions queued.
        freshMatch: true,
        name: "building-auction-chairman-returns-unplaced",
        steps: [
            "monopolis_debug market 4 12",
            "monopolis_debug pending 1 1 0",
            "monopolis_debug bankrupteveryone 1",
            { expect: { pID: 1, pending: { 1: { houses: 1, hotels: 0 } }, market: { houses: 2, hotels: 12 }, debt: { reason: "chairman" } } },
            "monopolis_requestbankrupt",
            "monopolis_requestbankrupt",
            { expect: { alive: { 0: true, 1: false }, pending: {}, market: { houses: 5, hotels: 12 } }, within: 5 },
            "monopolis_debug revive 1",
        ],
    },
    {
        name: "match-timer-short",
        freshMatch: true,
        flags: ["shortTimer"],
        steps: [
            { expect: { clock: { active: true, duration: 1200, expired: false, tradesLocked: false, rule: "shortTimer" } },
              ui: { classes: ["MatchClockOn"] } },
            "monopolis_debug owe 0 1 50 teal1",
            "monopolis_debug own -1 teal1",
            "monopolis_requestpurchase",
            { expect: { turn: "endturn", caps: { trade: true } } },
            "monopolis_requesttrade",
            { expect: { ui: "trade", clock: { active: true, expired: false } },
              ui: { classes: ["MatchClockOn", "UItrade"], clockOnTop: true } },
            "monopolis_trade {\"type\":\"cancel\"}",
            { expect: { ui: "n/a", trade: null } },
            "monopolis_debug timer 1",
            { expect: { clock: { active: true, expired: true, tradesLocked: true }, caps: { trade: false, endTurn: true } }, within: 4,
              ui: { classes: ["MatchClockOn", "MatchClockExpired"] } },
            "monopolis_requesttrade",
            { expect: { ui: "n/a", trade: null, clock: { tradesLocked: true } } },
            "monopolis_debug timer 600",
            { expect: { clock: { active: true, expired: false, tradesLocked: false }, caps: { trade: true } } },
        ],
    },
    {
        name: "match-timer-both-flags",
        freshMatch: true,
        flags: ["shortTimer", "suddenDeath"],
        steps: [
            { expect: { clock: { active: true, duration: 1200, rule: "shortTimer", expired: false } } },
        ],
    },
    {
        name: "match-timer-off",
        freshMatch: true,
        steps: [
            { expect: { clock: { active: false, expired: false, tradesLocked: false } },
              ui: { notClasses: ["MatchClockOn"] } },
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
