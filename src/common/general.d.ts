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

interface BaseState {
    pID: PlayerID;
    rolls: Array<{dice1: number, dice2: number}>,
}
interface BankruptableState extends BaseState {
    potentialBankrupt: PlayerID;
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
    preRolled: boolean;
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
interface PayRentState extends BankruptableState {
    type: "payrent";
    property: PricedTiles;
    price: number;
}
interface UnOwnedState extends BaseState {
    type: "unowned";
    property: PurchasableTiles;
}

interface CardPendingState extends BaseState {
    type: "card_prompt",
    deck: Deck
}
interface BaseCardResultState extends BankruptableState {
    type: "card_result",
    deck: Deck,
    card: Exclude<CardAction, RepairsCardAction>,
}
interface RepairsCardResultState extends BankruptableState {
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

interface AuxRollPromptState extends BaseState {
    type: "auxroll_prompt",
    card: CardAction,
}
interface AuxRollResultState extends BankruptableState {
    type: "auxroll_result",
    card: CardAction,
    dice1: number,
    dice2: number,
    value: number
}

type TurnState = TransitionTurnState | PostGameTurnState | JailedState | StartTurnState | DiceRollState | PayRentState | UnOwnedState | EndTurnState | CardPendingState | CardResultState | AuxRollPromptState | AuxRollResultState;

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
    property: PurchasableTiles,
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
    property: PurchasableTiles;
    /** Decliner on an unowned landing; next alive after the bankrupt / leaver on a bank-bankruptcy auction. */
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
    deltaMoney: Partial<Record<PlayerID, number>>,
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
    alive: boolean;
    heroId: number;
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

/** The per-player "session" route: the lobby as this player sees it. */
interface SessionView {
    /** hasHero is false until a hero is picked; the server refuses "ready" until then. */
    you: { key: string; phase: SessionPhase; ready: boolean; hasHero: boolean; spectating: boolean; matchId: number };
    /** True when the tools flag is on; display-only, the server is still authoritative. */
    tools: boolean;
    /** The match being played right now, -1 when the board is free. */
    liveMatchId: number;
    /** Seconds until the ready-up start, -1 when no countdown is running. */
    countdown: number;
    players: SessionViewPlayer[];
    /** Humans still on a podium. */
    postgameCount: number;
    lastResult?: { matchId: number; winnerName: string; winnerHero: string };
}
