/**
 * This file contains some general types related to your game that can be shared between
 * front-end (Panorama) and back-end (VScripts). Only put stuff in here you need to share.
 */

type PlayerID = number;

interface Color {
    r: number,
    g: number,
    b: number
}

interface UnitData {
    name: string,
    level: number
}

type Deck = "chance"|"communitychest";

type HouseTiles = 
|    "brown1"
|    "brown2"

|    "teal1"
|    "teal2"
|    "teal3"

|    "magenta1"
|    "magenta2"
|    "magenta3"

|    "orange1"
|    "orange2"
|    "orange3"

|    "red1"
|    "red2"
|    "red3"

|    "yellow1"
|    "yellow2"
|    "yellow3"

|    "green1"
|    "green2"
|    "green3"

|    "blue1"
|    "blue2";

type RailroadTiles =
|    "railroad1"
|    "railroad2"
|    "railroad3"
|    "railroad4";

type UtilityTiles = 
|    "utility1"
|    "utility2";

type PurchasableTiles = 
|    HouseTiles
|    RailroadTiles
|    UtilityTiles;

type TaxTiles = 
|    "tax1"
|    "tax2";

type PricedTiles = 
| PurchasableTiles
| TaxTiles;

type CardTiles = 
|    "chance1"
|    "chance2"
|    "chance3"
|    "communitychest1"
|    "communitychest2"
|    "communitychest3";

type Tiles = 
| PricedTiles
| CardTiles
|    "go"
|    "jail"
|    "freeparking"
|    "gotojail";


type SpaceDefinition = PropertyDefinition | TaxDefinition | RailroadDefinition | UtilityDefinition | CardDefinition | MiscDefinition;

interface BaseDefinition {
    index: number;
    id: Tiles;
}
interface PropertyDefinition extends BaseDefinition {
    type: "property";
    id: HouseTiles;
    category: string;
    purchasePrice: number;
    housePrice: number;
    rentPrice: number;
    house1Price: number;
    house2Price: number;
    house3Price: number;
    house4Price: number;
    hotelPrice: number;
    categoryId: number;
}
interface TaxDefinition extends BaseDefinition {
    type: "tax";
    id: TaxTiles;
    cost: number;
}
interface RailroadDefinition extends BaseDefinition {
    type: "railroad";
    id: RailroadTiles;
    purchasePrice: number;
    prices: number[];
    categoryId: number;
}
interface UtilityDefinition extends BaseDefinition {
    type: "utility";
    id: UtilityTiles;
    purchasePrice: number;
    multipliers: number[];
    categoryId: number;
}

interface CardDefinition extends BaseDefinition {
    type: "card";
    deck: Deck;
} 
interface MiscDefinition extends BaseDefinition {
    type: "misc";
}

interface NullUIState {
    type: "n/a";
}
interface BankruptConfirmationUIState {
    type: "bankrupt_confirm";
}
interface TradeUIState {
    type: "trade";
}
type UIState = NullUIState | BankruptConfirmationUIState | TradeUIState;

/**
 * Extra facts a turn state carries so that later code (and a queue restore) does not have to guess
 * why the game is where it is. Add a key here together with its lifetime.
 *
 * Lifetime rules (apply to every key):
 *  - A modifier belongs to the state it is written on. Writers build every turn state explicitly and
 *    only pass `modifiers` on when the modifier is meant to continue, so the default is "cleared":
 *    NextTurn / StartGame write fresh states, and RollDice starts a new move with none.
 *  - Modifiers are plain data inside the TurnState, so a queue restore (QueueResume.restore) and the
 *    preview snapshots keep them with no extra work.
 *  - Omit `modifiers` (or the key) when nothing is set. Never store false / empty placeholders.
 *
 * Lifetime scopes, per key (the scope says how long the writer must keep passing it on):
 *  - stage: lives on the state that was written with it and ends when that stage ends.
 *      preRolled: set when a third failed jail roll re-enters jailed; ends when the fine is paid
 *      (pay or jail card -> diceroll) or the turn passes. It outlives one move (the restore and the
 *      HUD read it for the whole jailed stage) but is never carried onto another state.
 *  - move: written when a move starts and carried moving -> landed only. Every other write drops it
 *      (pay, buy, auction and end turn all write a fresh state), so a doubles reroll never inherits it.
 *      teleport: written by AcknowledgeCard for a nearest-railroad / nearest-utility card.
 *      auxRoll: written by RollDice on a landed state whose teleport is "utility".
 */
interface TurnModifiers {
    /** jailed, stage: the third failed roll was made. The $50 fine is now forced (a debt) and the last roll in rolls is the move to take once it is paid. */
    preRolled?: true;
    /** moving / landed, move: this move came from an "advance to the nearest railroad / utility" card. */
    teleport?: TeleportModifier;
    /** landed, move: the extra roll a utility teleport asks for on a rival's utility (rent is 10x its sum). */
    auxRoll?: { dice1: number, dice2: number };
    /**
     * landed on a tax tile, debug only: a fixed amount owed to the bank instead of the tile's cost. Set by
     * `monopolis_debug owe <debtor> bank <amount>` and the bankruptbank preset to test a bank debt of any size.
     * Never written in normal play; lives as long as the landed state.
     */
    debugBankDebt?: { amount: number };
}
/** The card behind a teleport move, kept so rent rules and the HUD (deck label, card text) can read it. */
interface TeleportModifier {
    /** Railroad: rent is doubled. Utility: roll again and pay 10x the roll. */
    category: TeleportCategoryCardAction["dest"];
    deck: Deck;
    card: TeleportCategoryCardAction;
}
interface BaseState {
    pID: PlayerID;
    rolls: Array<{dice1: number, dice2: number}>,
    modifiers?: TurnModifiers,
}

interface TransitionTurnState extends BaseState {
    type: "transition";
}
interface PostGameTurnState extends BaseState {
    type: "postgame";
    winner_hero: string;
}

interface JailedState extends BaseState {
    type: "jailed";
    indicators: Partial<Record<Tiles, number>>;
}
interface StartTurnState extends BaseState {
    type: "start";
    indicators: Partial<Record<Tiles, number>>;
}
interface EndTurnState extends BaseState {
    type: "endturn";
}
interface DiceRollState extends BaseState {
    type: "diceroll";
    dice1: number;
    dice2: number;
}
/**
 * A card is moving the player (teleport, nearest railroad / utility, go back three). Nothing can be
 * done until the landing resolves, so the card cannot be acknowledged again. Carries the move's
 * modifiers (teleport) to the landing.
 */
interface MovingState extends BaseState {
    type: "moving";
    /** Board index the move ends on. */
    destination: number;
}
/**
 * The player stands on a title and the landing has not been resolved yet. Nothing about the outcome
 * is stored: resolveLanding (common.ts) derives it from the title's current owner and the modifiers,
 * so a queue restore, a trade or a mortgage just changes what it resolves to.
 *   unowned -> buy / auction; rival owner -> rent (or the utility card's extra roll first);
 *   own / mortgaged / owner out -> nothing owed, end turn.
 * A tax tile (Income / Luxury Tax) is a landed turn too: rent owed to the bank, the tile's cost.
 */
interface LandedState extends BaseState {
    type: "landed";
    property: PricedTiles;
}

interface CardPendingState extends BaseState {
    type: "card_prompt",
    deck: Deck
}
interface BaseCardResultState extends BaseState {
    type: "card_result",
    deck: Deck,
    card: Exclude<CardAction, RepairsCardAction>,
}
interface RepairsCardResultState extends BaseState {
    type: "card_result",
    deck: Deck,
    card: RepairsCardAction,
    /** Houses, hotels and fee snapshotted when the card is drawn. */
    repairs: {
        houses: number,
        hotels: number,
        amount: number,
    },
}
type CardResultState = BaseCardResultState | RepairsCardResultState;

type TurnState = TransitionTurnState | PostGameTurnState | JailedState | StartTurnState | DiceRollState | MovingState | LandedState | EndTurnState | CardPendingState | CardResultState;

interface BaseCardAction {
    text: string
}

interface TeleportCardAction extends BaseCardAction {
    type: "teleport",
    dest: Tiles,
}
interface TeleportCategoryCardAction extends BaseCardAction {
    type: "teleport_category",
    dest: "railroad" | "utility",
}
interface TeleportRelativeCardAction extends BaseCardAction {
    type: "teleport_relative",
    value: number
}

interface MoneyGainCardAction extends BaseCardAction {
    type: "money_gain",
    value: number,
}
interface MoneyGainOthersCardAction extends BaseCardAction {
    type: "money_gain_others",
    value: number,
}
interface MoneyLoseCardAction extends BaseCardAction {
    type: "money_lose",
    value: number,
}
interface MoneyLoseOthersCardAction extends BaseCardAction {
    type: "money_lose_others",
    value: number,
}

interface GOTOJailCardAction extends BaseCardAction {
    type: "jail"
}
interface FUCKJailCardAction extends BaseCardAction {
    type: "fuckjail"
}

interface RepairsCardAction extends BaseCardAction {
    type: "repairs",
    house: number,
    hotel: number,
    text: "CHANCE_GeneralRepairs" | "COMMUNITYCHEST_StreetRepairs",
}

type CardAction = TeleportCardAction | TeleportCategoryCardAction | TeleportRelativeCardAction | MoneyGainCardAction | MoneyLoseCardAction | MoneyGainOthersCardAction | MoneyLoseOthersCardAction | GOTOJailCardAction | FUCKJailCardAction | RepairsCardAction;

interface AuctionPlayerState {
    hasWithdrawn: boolean
}
/** Set once the auction is decided; the panel shows it for ~3s (like a finalized trade) before the task closes. */
type AuctionResult =
    | { type: "sold"; pID: PlayerID; amount: number }
    | { type: "no_sale" };

/** Withdrawals and bankruptcy rollbacks, oldest first (server keeps the last few). */
type AuctionLogEntry =
    /** `bidStands`: they held the high bid when they withdrew (it stands until someone outbids it). */
    | { type: "withdraw"; pID: PlayerID; bidStands: boolean }
    /** A dead player's top bid was voided: the ask went from `from` back to `to`, now held by `owner` (-1 = nobody). */
    | { type: "rollback"; pID: PlayerID; from: number; to: number; owner: PlayerID }
    /** Went bankrupt mid-auction without holding the high bid. */
    | { type: "bankrupt"; pID: PlayerID };

interface AuctionState {
    /** Title on the block. On a building auction, the lot the buyer was building on. */
    property?: PurchasableTiles,
    /** Last house or hotel from the supply. Absent for a title auction. */
    building?: "house" | "hotel",
    current_bid: number,
    current_bidder: PlayerID,
    current_owner: PlayerID,
    
    playerStates: Partial<Record<PlayerID, AuctionPlayerState>>,    
    historical_bids: Array<{
        pID: PlayerID,
        amount: number
    }>
    /** Seat that opened the bidding (turn-order chain starts here). */
    first_bidder?: PlayerID,
    /** Bumps every time a fresh table opens, so the client can tell a new auction from a rollback. */
    serial?: number,
    log?: AuctionLogEntry[],
    /** Present = finalized; bids and withdrawals are ignored until the task closes. */
    result?: AuctionResult,
}

/** Snapshot of how to continue once the queue drains. Captured once, when the queue first becomes non-empty. */
type QueueResume =
    | { mode: "restore"; turn: TurnState }
    | { mode: "finish_birthday"; birthdayPlayer: PlayerID; rolls: Array<{dice1: number, dice2: number}> }
    | { mode: "next_turn"; after: PlayerID };

type QueueTask =
    | AuctionTask
    | MortgageDecisionTask
    | PayDebtTask;

interface AuctionTask {
    id: string;
    type: "auction";
    /** Title auction. On a building auction, the lot the buyer was building on. */
    property?: PurchasableTiles;
    /** Building auction: the last house or hotel in the supply. */
    building?: "house" | "hotel";
    /** Decliner on an unowned landing; the buyer who hit the last building; next alive after the bankrupt / leaver on a bank-bankruptcy auction. */
    firstBidder: PlayerID;
}

interface MortgageDecisionTask {
    id: string;
    type: "mortgage_decision";
    actor: PlayerID;
    property: PurchasableTiles;
    source: "trade" | "bankruptcy";
}

interface PayDebtTask {
    id: string;
    type: "pay_debt";
    actor: PlayerID;
    amount: number;
    creditor: PlayerID;
    reason: "birthday";
}

interface TaskQueueState {
    /** Head is the active task. Empty means the official turn is in control. */
    tasks: QueueTask[];
    resume?: QueueResume;
}

interface PropertyTradeOffer {
    type: "property";
    property: PurchasableTiles;
    from: PlayerID;
    to: PlayerID;
}
interface MoneyTradeOffer {
    type: "money";
    money: number;
    from: PlayerID;
    to: PlayerID;
}
interface JailCardTradeOffer {
    type: "jailcard";
    deck: Deck;
    from: PlayerID;
    to: PlayerID;
}
type TradeOffers = PropertyTradeOffer | MoneyTradeOffer | JailCardTradeOffer;
interface TradeState {
    initiator: PlayerID,
    current: PlayerID,
    participants: PlayerID[],
    offers: TradeOffers[],
    confirmations: Partial<Record<PlayerID, boolean>>,
    status: TradeStateStatus
}


interface PlayerState {
    pID: PlayerID;
    money: number;
    location: number;
    jailed: number;
    /** Get Out of Jail Free cards this player is holding, recorded as the deck each came from. */
    jailCards: Deck[];
    /**
     * Houses and hotels won at a supply auction and not yet placed.
     * Absent when the player holds none.
     */
    pendingBuildings?: { houses: number; hotels: number };
    /** What was paid for each unplaced auction building, in the same order they were won. */
    pendingPaid?: { houses: number[]; hotels: number[] };
    alive: boolean;
    heroId: number;
}

/** Match clock published once at start, again if the debug hook shortens it, and again at expiry. */
interface MatchClockState {
    active: boolean;
    /** Unix milliseconds when the clock hits zero. Clients count down from this. */
    deadlineMs: number;
    duration: number;
    expired: boolean;
    tradesLocked: boolean;
    /** Bumps when the clock is armed or shortened, so a HUD reload can tell a new clock from the old one. */
    run: number;
    rule: "shortTimer" | "suddenDeath" | "";
}

interface PropertyOwnership {
    houseCount: -1|0|1|2|3|4|5;
    owner: PlayerID;
}

/** Where a player is in the lobby lifecycle (see modlock/session.ts). */
type SessionPhase = "pregame" | "ingame" | "spectating" | "postgame";

interface SessionViewPlayer {
    key: string;
    name: string;
    steamId: string;
    bot: boolean;
    away: boolean;
    ready: boolean;
    /** On the spectator team on purpose: shown as "Spectating", never seated, never waited for. */
    spectating: boolean;
    phase: SessionPhase;
    heroId: number;
    /** The match they are attached to, -1 in pregame. */
    matchId: number;
}

type HouseRuleCategory = "economy" | "specials" | "board";
type HouseRuleTier = 1 | 2 | 3 | 4;

/** Catalog entry for the Curiosity Shop. Unimplemented tiles stay placeholders. */
interface HouseRuleDef {
    id: string;
    name: string;
    category: HouseRuleCategory;
    tier: HouseRuleTier;
    /** True when this build actually runs the rule. Independent of dev flags. */
    implemented?: boolean;
    glyph: string;
    blurb: string;
    /** Shown on the tile and in Active House Rules when the rule is on. */
    value?: string;
    stats?: { label: string; value: string }[];
}

declare const MonopolisHouseRules: {
    HOUSE_RULES: HouseRuleDef[];
    HOUSE_RULE_PRESETS: Record<string, readonly string[]>;
    HOUSE_RULE_PRESET_LABEL: Record<string, string>;
    HOUSE_RULE_CATEGORY_LABEL: Record<HouseRuleCategory, string>;
    HOUSE_RULE_TIER_LABEL: Record<HouseRuleTier, string>;
    houseRuleById(id: string): HouseRuleDef | undefined;
    houseRulesIn(category: HouseRuleCategory, tier?: HouseRuleTier): HouseRuleDef[];
    matchingHousePreset(onIds: readonly string[]): string;
};

interface HouseRuleState {
    on: boolean;
    live: boolean;
}

/** The per-player "session" route: the lobby as this player sees it. */
interface SessionView {
    /** hasHero is false until a hero is picked; the server refuses "ready" until then. */
    you: { key: string; phase: SessionPhase; ready: boolean; hasHero: boolean; spectating: boolean; matchId: number };
    /** True when the tools flag is on; display-only, the server is still authoritative. */
    tools: boolean;
    /** House rule tradeMustCoverDebt. Display-only; confirm and accept still check it on the server. */
    tradeMustCoverDebt: boolean;
    /** The match being played right now, -1 when the board is free. */
    liveMatchId: number;
    /** Seconds until the ready-up start, -1 when no countdown is running. */
    countdown: number;
    players: SessionViewPlayer[];
    /** Humans still on a podium. */
    postgameCount: number;
    lastResult?: { matchId: number; winnerName: string; winnerHero: string };
    /** First present human, by slot. Empty when the lobby has no humans. */
    hostKey: string;
    youAreHost: boolean;
    /** Lobby or frozen match house-rule state keyed by id. Placeholders are live:false. */
    houseRules: Record<string, HouseRuleState>;
    housePreset: string;
}
