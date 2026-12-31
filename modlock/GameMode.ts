import { after, Connection, createModel, createParticle, entityPosition, findEntitiesByName, findHero, FrameEvent, heroes, killEntity, MovementSample, pawns, Player, readField, toast, type Timer, Vector, vector, WorldObject } from "modlock";
import { addonResources } from "./resources";
import { Puppet } from "modlock/kit";
import { CustomNetTables, ServerPlayerState } from "./CustomNetTables";
import LocalNetTables from "./LocalNetTables";
import { clearTaskQueue, completeHeadTask, enqueueTask, getTaskQueue, insertTasksAt, isQueueEmpty, newTaskId, removeActorTasks, removeBirthdayPayDebts, setQueueResume, unshiftTasks } from "./taskQueue";
import { flag, flagExists, flagValue } from "./flags";
import { FreeParkingVisual } from "./freeParkingVisual";
import type { DebugHost } from "./debug";

import "../src/common/common";

const DeepPrintTable = console.log;
const print = console.log;

declare global {
    interface CDOTAGameRules {
        Addon: GameMode;
    }
}

export const CardDeck: Record<Deck, CardAction[]> = {
    "chance": [
        {type: "teleport", dest: "go", text: "card_adv_go"},
        {type: "teleport", dest: "red3", text: "card_adv"},
        {type: "teleport", dest: "magenta1", text: "card_adv"},
        {type: "teleport_category", dest: "utility", text: "card_adv_utility"},
        {type: "teleport_category", dest: "railroad", text: "card_adv_railroad"}, // intentionally repeated
        {type: "teleport_category", dest: "railroad", text: "card_adv_railroad"},
        {type: "money_gain", value: 50, text: "CHANCE_BankDividend"},
        {type: "fuckjail", text: "card_fuckjail_text"},
        {type: "teleport_relative", value: -3, text: "card_adv_relative_back"},
        {type: "jail", text: "card_jail_text"},
        {type: "repairs", house: 25, hotel: 100, text: "CHANCE_GeneralRepairs"},
        {type: "money_lose", value: 15, text: "CHANCE_Speeding"},
        {type: "teleport", dest: "railroad1", text: "card_adv_railroad1"},
        {type: "teleport", dest: "blue2", text: "card_adv_blue2"},
        {type: "money_lose_others", value: 50, text: "CHANCE_Chairman"},
        {type: "money_gain", value: 150, text: "CHANCE_BuildingLoan"},
    ],
    "communitychest": [
        {type: "teleport", dest: "go", text: "card_adv_go"},
        {type: "money_gain", value: 200, text: "COMMUNITYCHEST_BankError"},
        {type: "money_lose", value: 50, text: "COMMUNITYCHEST_Doctor"},
        {type: "money_gain", value: 50, text: "COMMUNITYCHEST_Stock"},
        {type: "fuckjail", text: "card_fuckjail_text"},
        {type: "jail", text: "card_jail_text"},
        {type: "money_gain", value: 100, text: "COMMUNITYCHEST_HolidaySeason"},
        {type: "money_gain", value: 20, text: "COMMUNITYCHEST_Income"},
        {type: "money_gain_others", value: 10, text: "COMMUNITYCHEST_Birthday"},
        {type: "money_gain", value: 100, text: "COMMUNITYCHEST_LifeInsurance"},
        {type: "money_lose", value: 50, text: "COMMUNITYCHEST_Hospital"},
        {type: "money_lose", value: 50, text: "COMMUNITYCHEST_School"},
        {type: "money_gain", value: 25, text: "COMMUNITYCHEST_Consultancy"},
        {type: "repairs", house: 40, hotel: 115, text: "COMMUNITYCHEST_StreetRepairs"},
        {type: "money_gain", value: 10, text: "COMMUNITYCHEST_Beauty"},
        {type: "money_gain", value: 100, text: "COMMUNITYCHEST_Inherit"},
    ],
};

function localToWorld(origin: Vector, yawDeg: number, local: Vector): Vector {
    const r = (yawDeg * Math.PI) / 180;
    const c = Math.cos(r), s = Math.sin(r);
    return {
        x: origin.x + local.x * c - local.y * s,
        y: origin.y + local.x * s + local.y * c,
        z: origin.z + local.z,
    };
}

// The shared file is a Panorama script, not an ES module with named exports.
const { TilesObj, TradeStateStatus, getDebt, allowedActions, getColourGroupInfo, isRepairsCardResult, resolveLanding, tradeDebtBreakdown, nextFreeParkingPot, takeFreeParkingPot, buildingSupplyAction, matchTimerSeconds, exclusiveMatchTimers, playerNetWorth, compareTimedStanding } = globalThis.MonopolisCommon;

const TilesReverseLookup: Record<number,Tiles> = Object.fromEntries(Object.entries(TilesObj).map<[number, Tiles]>(val => [val[1].index, val[0] as Tiles]));

/** Count houses (1-4) and hotels (5) on the owner's colour-property titles, then the repairs fee. Mortgaged (-1) and vacant (0) count as nothing. Railroads and utilities are ignored. */
function getRepairsAssessment(
    card: RepairsCardAction,
    owner: PlayerID,
    properties: Readonly<Record<string, PropertyOwnership>>,
): RepairsCardResultState["repairs"] {
    let houses = 0;
    let hotels = 0;
    for (const [id, ownership] of Object.entries(properties)) {
        if (!ownership || ownership.owner !== owner) continue;
        const tile = TilesObj[id as Tiles];
        if (!tile || tile.type !== "property") continue;
        if (ownership.houseCount === 5) hotels += 1;
        else if (ownership.houseCount >= 1 && ownership.houseCount <= 4) houses += ownership.houseCount;
    }
    return { houses, hotels, amount: houses * card.house + hotels * card.hotel };
}

interface PropMapEntry {
    house1?: WorldObject;
    house2?: WorldObject;
    house3?: WorldObject;
    house4?: WorldObject;
    hotel?: WorldObject;
}

/** Titles left after buildings are sold at half; houseCount is 0 or -1 (mortgaged). */
interface DebtorEstateLiquidation {
    estate: Array<{ id: PurchasableTiles; houseCount: PropertyOwnership["houseCount"] }>;
    buildingsReturned: number;
    buildingCash: number;
}

/** Shared post-disposition context for bank / player (and later multi-creditor) bankruptcy. */
interface BankruptcyEliminationContext {
    wasTurnPlayer: boolean;
    wasCurrentBidder: boolean;
    liveAuction: AuctionState | undefined;
    cancelled: QueueTask[];
}
function makePropMap(): Record<Tiles, PropMapEntry> {
    return Object.fromEntries(Object.entries(TilesObj).map(val => [val[1].id, {}])) as Record<Tiles, PropMapEntry>;
}

/** One player in a match, as the session hands them to GameMode. pID is their index in the roster. */
export interface RosterEntry {
    key: string;
    connection: Connection;
}

/** Final standings of a finished match, copied out by the session for the lobby. */
export interface MatchResult {
    matchId: number;
    winnerKey: string | undefined;
    winnerHero: string | undefined;
    placements: { key: string; pID: PlayerID; name: string; heroId: number; money: number; alive: boolean; netWorth?: number }[];
}

/** Calls GameMode makes back into the session that owns it. */
export interface MatchHooks {
    /** A winner was decided. World props are already cleaned up; the net tables stay frozen for the podium. */
    onPostgame(game: GameMode, result: MatchResult): void;
    /** A player is out (bankrupt or forfeited) but the match goes on: park their hero on the stand. */
    onEliminated(game: GameMode, entry: RosterEntry): void;
}

export type MatchStatus = "created" | "live" | "postgame" | "disposed";

export class GameMode {
    /** Narrow handle for the `monopolis_debug` command (see debug.ts). */
    CreateDebugHost(): DebugHost {
        return {
            net: this.net,
            playerState: this.playerState,
            propertyOwnership: this.propertyOwnership,
            decks: this.currentDecks,
            GetCurrentPlayerState: () => this.GetCurrentPlayerState(),
            SavePlayer: (player) => this.SavePlayer(player),
            GetActionContext: (current) => this.GetActionContext(current),
            LandingOf: (turn) => this.LandingOf(turn),
            IsPurchasableTile: (tile): tile is PropertyDefinition | RailroadDefinition | UtilityDefinition => this.IsPurchasableTile(tile),
            DrawCard: (player, args) => this.DrawCard(player, args),
            GotoJail: () => this.GotoJail(),
            StartTurn: () => this.StartTurn(),
            ForfeitPlayer: (key) => this.ForfeitPlayer(key),
            ClearOwnedTileProps: (id) => this.ClearOwnedTileProps(id),
            EnqueueMortgageDecisions: (actor, properties, source, resume) => this.EnqueueMortgageDecisions(actor, properties, source, resume),
            DefaultQueueResume: () => this.DefaultQueueResume(),
            CompleteQueueTask: () => this.CompleteQueueTask(),
            OpenAuctionTable: (lot, firstBidder) => this.OpenAuctionTable(lot, firstBidder),
            FreeParkingView: () => this.FreeParkingView(),
            ClearFreeParking: () => this.ClearFreeParking(),
            MatchClockView: () => this.MatchClockView(),
            ShortenMatchClock: (seconds) => this.ShortenMatchClock(seconds),
            StopActivePuppet: () => {
                this.activePuppet?.pause();
                this.activePuppet = undefined;
            },
        };
    }
    OnMovement(movements: MovementSample[]) {
        let actor = this.activePuppet?.player;
        for (let movement of movements) {
            if (movement.player.slot !== actor?.slot) continue;
            if (this.goBounds
                 && movement.position.x >= this.goBounds.minX
                 && movement.position.x <= this.goBounds.maxX
                 && movement.position.y >= this.goBounds.minY
                 && movement.position.y <= this.goBounds.maxY)  {
                this.FoundHeroForGold();
                this.goBounds = undefined;
                this.goParticle?.remove();
                this.goParticle = undefined;
            } 
            if (this.destPos && vector.distance(movement.position, this.destPos) < 100) {
                this.FoundHero();
                this.destPos = undefined;
                this.destParticle?.remove();
                this.destParticle = undefined;
                actor.watchMovement(false);
            }
        }
    }
    private lastCheck: number = -1;
    private lastHero = new Map<number, number>();

    OnFrame(frame: FrameEvent) {
        if (this.status !== "live") return;
        if (frame.timeSeconds - this.lastCheck < 0.5) return;
        this.lastCheck = frame.timeSeconds;
        for (const { player, pawn } of pawns()) {
            if (!this.HasPlayer(player)) continue;
            if (this.lastHero.get(player.slot) === pawn.hero) continue;
            this.lastHero.set(player.slot, pawn.hero);
            // mid-swap placeholder, wait for the real hero
            if (pawn.hero === 0) continue;
            const localPlayer = Object.values(this.playerState.GetAllValues()).find(ps => ps.connection.player.slot === player.slot);
            
            if (localPlayer && localPlayer.heroId !== pawn.hero) {
                console.log("Changing hero", localPlayer.heroId, pawn.hero);
                localPlayer.heroId = pawn.hero;
                this.SavePlayer(localPlayer);
            }
        }
        this.SyncFreeParkingGate();
    }
    
    private currentDecks: Record<"chance"|"communitychest", CardAction[]> = {
        chance: [...CardDeck.chance],
        communitychest: [...CardDeck.communitychest],
    }

    private propertyOwnership: LocalNetTables<"property_ownership">;
    private playerState: LocalNetTables<"player_state">;
    private miscState: LocalNetTables<"misc">;

    private destParticle: WorldObject|undefined;
    private destPos: Vector | undefined;
    private goParticle: WorldObject | undefined;
    private goBounds: {minX: number, minY: number, maxX: number, maxY: number} | undefined;
    private readonly freeParkingVisual = new FreeParkingVisual();
    /** Incremented when a hero collects GO salary, so the camera can lift without polling money. */
    goPassSeq = 0;
    /** Incremented when Free Parking pays a jackpot, so the camera can take a closer look. */
    freeParkingCollectSeq = 0;
    public activePuppet: Puppet | undefined;

    public readonly net = new CustomNetTables();
    private propMap: Record<Tiles, PropMapEntry> = makePropMap();
    public status: MatchStatus = "created";
    public result: MatchResult | undefined;

    /** Lobby house rules frozen at match start. Flags can still force the same behaviour for testing. */
    public readonly houseRules: Readonly<Record<string, boolean>>;

    private matchClockTimer: Timer | undefined;
    private matchClockDeadlineMs = 0;
    private matchClockDuration = 0;
    private matchClockExpired = false;
    private matchClockRun = 0;
    private matchClockRule: MatchClockState["rule"] = "";

    constructor(
        public readonly matchId: number,
        public readonly roster: readonly RosterEntry[],
        private readonly hooks: MatchHooks,
        houseRules: Readonly<Record<string, boolean>> = {},
    ) {
        const frozen = { ...houseRules };
        const timers = exclusiveMatchTimers(frozen.shortTimer === true, frozen.suddenDeath === true);
        frozen.shortTimer = timers.shortTimer;
        frozen.suddenDeath = timers.suddenDeath;
        this.houseRules = Object.freeze(frozen);
        this.propertyOwnership = new LocalNetTables(this.net, "property_ownership");
        this.playerState = new LocalNetTables(this.net, "player_state");
        this.miscState = new LocalNetTables(this.net, "misc");
    }

    /** Frozen lobby rule, or a matching dev flag toggled for testing. */
    public ruleOn(id: string): boolean {
        if (this.houseRules[id]) return true;
        return flagExists(id) && flagValue(id) === true;
    }

    /** True when `player` holds a seat in this match (same slot and generation as when it started). */
    public HasPlayer(player: Player): boolean {
        const generation = player.connection()?.generation;
        return this.roster.some(entry => entry.connection.player.slot === player.slot
            && (generation === undefined || generation === entry.connection.generation));
    }
    public RosterEntryFor(key: string): RosterEntry | undefined {
        return this.roster.find(entry => entry.key === key);
    }
    /** Head of `misc.task_queue`, or undefined when the official turn is in control. */
    private GetQueueHead(): QueueTask | undefined {
        return getTaskQueue(this.net).tasks[0];
    }
    /** Player who must act now: auction bidder, task actor, or the official turn player. */
    private GetActorId(turnPID: PlayerID): PlayerID {
        const head = this.GetQueueHead();
        if (!head) {
            return turnPID;
        }
        if (head.type === "auction") {
            const auction = this.net.GetTableValue("misc", "auction");
            if (auction && auction.current_bidder !== undefined) {
                return auction.current_bidder;
            }
            return head.firstBidder;
        }
        return head.actor;
    }
    private GetActorPlayerState(current: ServerPlayerState & { turnState: TurnState }): ServerPlayerState & { turnState: TurnState } {
        const actorId = this.GetActorId(current.pID);
        if (actorId === current.pID) {
            return current;
        }
        const playerState = this.playerState.GetValue(actorId);
        if (!playerState) {
            return current;
        }
        return { ...playerState, turnState: current.turnState };
    }
    /** True when `player` may act for the current actor (task actor / bidder, or the turn player if the queue is empty), or the tools flag is on. Not for auction bidders or trade participants, which have their own checks. */
    private CanActFor(player: Player, turnPlayer: { connection: { player: Player }, pID: PlayerID }): boolean {
        const actorId = this.GetActorId(turnPlayer.pID);
        if (actorId !== turnPlayer.pID) {
            const actor = this.playerState.GetValue(actorId);
            if (actor) {
                return flag("tools") || player.slot === actor.connection.player.slot;
            }
        }
        return flag("tools") || player.slot === turnPlayer.connection.player.slot;
    }
    private GetActionContext(current: ServerPlayerState & { turnState: TurnState }, uiOverride?: UIState) {
        const ui = uiOverride ?? this.net.GetTableValue("misc", "ui_state") ?? { type: "n/a" };
        const players = Object.values(this.playerState.GetAllValues());
        const task = this.GetQueueHead();
        const actor = this.GetActorPlayerState(current);
        const ownership = this.propertyOwnership.GetAllValues();
        const debt = getDebt(current.turnState, players, ownership, task);
        const caps = allowedActions({
            turn: current.turnState,
            ui,
            player: actor,
            players,
            ownership,
            task,
            tradesLocked: this.TradesLocked(),
        });
        return { ui, players, debt, caps, actor, task };
    }
    /** Write the one money line for this pair. `money` of 0 removes it, and any older duplicates go with it. */
    private SetMoneyLine(trade: TradeState, from: PlayerID, to: PlayerID, money: number): void {
        const next: TradeOffers[] = [];
        let placed = false;
        for (const offer of trade.offers) {
            if (offer.type !== "money" || offer.from !== from || offer.to !== to) {
                next.push(offer);
                continue;
            }
            if (!placed && money > 0) {
                next.push({ type: "money", from, to, money });
                placed = true;
            }
        }
        if (!placed && money > 0) next.push({ type: "money", from, to, money });
        trade.offers = next;
    }
    /** Toast when `tradeMustCoverDebt` refuses `offers`. Keep fees on titles the debtor is taking are part of that total. */
    private TradeDebtShortfall(offers: readonly TradeOffers[]): string | undefined {
        if (!this.ruleOn("tradeMustCoverDebt")) return undefined;
        const current = this.GetCurrentPlayerState();
        const { debt, actor } = this.GetActionContext(current);
        return tradeDebtBreakdown({
            debtor: { pID: actor.pID, money: actor.money, name: actor.connection.name },
            debt,
            offers,
            isMortgaged: (property) => this.propertyOwnership.GetValue(property)?.houseCount === -1,
        })?.message;
    }
    TradeEvent(player: Player, args: string): void {
        const event = JSON.parse(args) as MonopolisTradeEvent;
        let uiState = this.net.GetTableValue("misc", "ui_state");

        if (uiState.type !== "trade") return;
        if (this.TradesLocked()) {
            this.net.SetTableValue("misc", "ui_state", { type: "n/a" });
            return;
        }
        let tradeState = this.miscState.GetValue("trade");
        if (!tradeState || typeof tradeState.current !== "number") {
            print("trade event ignored: no current trader", args);
            return;
        }
        if (!event || typeof event !== "object") {
            print("trade event ignored: not an event", args);
            return;
        }
        const endpoints = event as { from?: unknown; to?: unknown };
        if (("from" in endpoints && typeof endpoints.from !== "number") || ("to" in endpoints && typeof endpoints.to !== "number")) {
            print("trade event ignored: from/to is not a player", args);
            return;
        }
        let currentTrader = this.playerState.GetValue(tradeState.current);
        let participantSet = new Set(tradeState.participants);
        if (tradeState.status === TradeStateStatus.ModifyTrade) {
            if (!flag("tools") && player.slot !== currentTrader.connection.player.slot) {return;}
            if (event.type === "add_property") {
                let propertyState = this.propertyOwnership.GetValue(event.property);
                // Only allow it going from the intended owner
                if (event.from !== propertyState.owner) return;
                if (event.from === event.to) return;
                let fromPlayer = this.playerState.GetValue(event.from);
                let toPlayer = this.playerState.GetValue(event.to);
                if (!toPlayer.alive || !fromPlayer.alive) {
                    toast(currentTrader.connection.player, "#monpolis_trade_dead");
                    return;
                }
                const propDefinition = TilesObj[event.property];
                if (propDefinition.type === "property") {
                    const group = getColourGroupInfo(propDefinition, propertyState.owner, id => this.propertyOwnership.GetValue(id));
                    if (group.isMonopoly && group.hasImprovements) {
                        toast(currentTrader.connection.player, "#monopolis_trade_improvement");
                        return;
                    }
                }
                
                // don't duplicate
                if (tradeState.offers.find(offer => offer.type === "property" && offer.property === event.property)) {
                    toast(currentTrader.connection.player, "#monopolis_trade_inoffer");
                    return;
                }
                tradeState.offers.push({type: "property", from: event.from, to: event.to, property: event.property});
                participantSet.add(event.from);
                participantSet.add(event.to);
            } else if (event.type === "remove_property") {
                tradeState.offers = tradeState.offers.filter(offer => offer.type !== "property" || offer.property !== event.property);
                participantSet = new Set(tradeState.offers.flatMap(offer => [offer.from, offer.to]));
            } else if (event.type === "add_money") {
                if (event.from === event.to) return;
                const money = Number(event.money);
                if (!Number.isFinite(money) || money <= 0) return;
                const fromPlayer = this.playerState.GetValue(event.from);
                const toPlayer = this.playerState.GetValue(event.to);
                if (!toPlayer || !fromPlayer || !toPlayer.alive || !fromPlayer.alive) {
                    toast(currentTrader.connection.player, "#monpolis_trade_dead");
                    return;
                }
                // One line per giver → recipient. A drag adds to that line.
                let current = 0;
                let other = 0;
                for (const offer of tradeState.offers) {
                    if (offer.type !== "money" || offer.from !== event.from) continue;
                    if (offer.to === event.to) current += offer.money;
                    else other += offer.money;
                }
                const next = current + money;
                if (next + other > fromPlayer.money) {
                    const name = fromPlayer.connection.name || "Someone";
                    toast(player, `Not enough souls: ${name} is offering ${next + other} but has ${fromPlayer.money}.`, 8);
                    return;
                }
                this.SetMoneyLine(tradeState, event.from, event.to, next);
                participantSet = new Set(tradeState.offers.flatMap(offer => [offer.from, offer.to]));
            } else if (event.type === "remove_money") {
                this.SetMoneyLine(tradeState, event.from, event.to, 0);
                participantSet = new Set(tradeState.offers.flatMap(offer => [offer.from, offer.to]));
            } else if (event.type === "add_jailcard") {
                if (event.from === event.to) return;
                if (event.deck !== "chance" && event.deck !== "communitychest") return;
                let fromPlayer = this.playerState.GetValue(event.from);
                let toPlayer = this.playerState.GetValue(event.to);
                if (!toPlayer || !fromPlayer || !toPlayer.alive || !fromPlayer.alive) {
                    toast(currentTrader.connection.player, "#monpolis_trade_dead");
                    return;
                }
                if (!(fromPlayer.jailCards ?? []).includes(event.deck)) {
                    toast(currentTrader.connection.player, "#monopolis_trade_jailcard_missing");
                    return;
                }
                if ((toPlayer.jailCards ?? []).includes(event.deck)) {
                    toast(currentTrader.connection.player, "#monopolis_trade_jailcard_held");
                    return;
                }
                if (tradeState.offers.find(offer => offer.type === "jailcard" && offer.deck === event.deck)) {
                    toast(currentTrader.connection.player, "#monopolis_trade_inoffer");
                    return;
                }
                tradeState.offers.push({type: "jailcard", from: event.from, to: event.to, deck: event.deck});
                participantSet.add(event.from);
                participantSet.add(event.to);
            } else if (event.type === "remove_jailcard") {
                tradeState.offers = tradeState.offers.filter(offer => offer.type !== "jailcard" || offer.deck !== event.deck);
                participantSet = new Set(tradeState.offers.flatMap(offer => [offer.from, offer.to]));
            } else if (event.type === "confirm") {
                if (participantSet.size === 0) {
                    toast(currentTrader.connection.player, "#monopolis_trade_noparticipant");
                    return;
                }
                const refusal = this.TradeDebtShortfall(tradeState.offers);
                if (refusal) {
                    toast(player, refusal, 8);
                    return;
                }
                tradeState.status = TradeStateStatus.Confirmation;
                tradeState.confirmations = {}
            } else if (event.type === "cancel") {
                this.net.SetTableValue("misc", "ui_state", {type: "n/a"});
            }
        } else if (tradeState.status === TradeStateStatus.Confirmation) {
            const localPlayer = Object.values(this.playerState.GetAllValues()).find(ps => ps.connection.player.slot === player.slot);
            console.log(localPlayer?.pID, player.slot)
            if (!localPlayer) return;
            if (!flag("tools") && tradeState.participants.indexOf(localPlayer.pID) === -1) return;
            // One rejection cancels the trade. Accept and confirm cannot take that back while the close is pending.
            const alreadyRejected = Object.values(tradeState.confirmations).some(value => value === false);
            if (event.type === "reject") {
                if (tradeState.confirmations[localPlayer.pID] === false) return;
                tradeState.confirmations[localPlayer.pID] = false;
                if (!alreadyRejected) {
                    after(3, () => {
                        if (this.net.GetTableValue("misc", "ui_state")?.type !== "trade") return;
                        const live = this.miscState.GetValue("trade");
                        if (!live || live.status === TradeStateStatus.Finalized) return;
                        if (!Object.values(live.confirmations).some(value => value === false)) return;
                        this.net.SetTableValue("misc", "ui_state", {type: "n/a"});
                    });
                }
                return;
            }
            if (alreadyRejected) return;
            // Accept, and tradeAutoConfirm's second confirm (that one accepts for everyone).
            // The debt rule, including keep fees the debtor is taking, is read again here.
            const lockingIn = event.type === "accept" || (flag("tradeAutoConfirm") && event.type === "confirm");
            if (lockingIn) {
                const refusal = this.TradeDebtShortfall(tradeState.offers);
                if (refusal) {
                    toast(player, refusal, 8);
                    return;
                }
            }
            // Test hack, confirm button (not accept) marks every participant as accepted
            if (flag("tradeAutoConfirm") && event.type === "confirm") {
                for (let participant of participantSet) {
                    tradeState.confirmations[participant] = true;
                }
            } else if (event.type === "accept") {
                tradeState.confirmations[localPlayer.pID] = true;
            }
            let isSuccess = true;
            for (let participant of participantSet) {
                if (!tradeState.confirmations[participant]) {
                    isSuccess = false;
                    break;
                }
            }
            if (isSuccess) {
                tradeState.status = TradeStateStatus.Finalized;
                after(3, () => {
                    // A forfeit/bankrupt in the 3s window cancels the trade UI, so only apply if it is still finalized.
                    const liveTrade = this.miscState.GetValue("trade");
                    if (this.net.GetTableValue("misc", "ui_state")?.type !== "trade" || liveTrade?.status !== TradeStateStatus.Finalized) return;
                    this.net.SetTableValue("misc", "ui_state", {type: "n/a"});
                    for (let offer of tradeState.offers) {
                        if (offer.type === "property") {
                            let propertyState = this.propertyOwnership.GetValue(offer.property);
                            propertyState.owner = offer.to;
                            this.propertyOwnership.SetValue(offer.property, propertyState);
                        } else if (offer.type === "money") {
                            let playerFromState = this.playerState.GetValue(offer.from);
                            let playerToState = this.playerState.GetValue(offer.to);
                            playerFromState.money -= offer.money;
                            playerToState.money += offer.money;
                            this.SavePlayer(playerFromState);
                            this.SavePlayer(playerToState);
                        } else if (offer.type === "jailcard") {
                            let playerFromState = this.playerState.GetValue(offer.from);
                            let playerToState = this.playerState.GetValue(offer.to);
                            const fromCards = [...(playerFromState.jailCards ?? [])];
                            const cardIndex = fromCards.indexOf(offer.deck);
                            if (cardIndex < 0) continue;
                            if ((playerToState.jailCards ?? []).includes(offer.deck)) continue;
                            fromCards.splice(cardIndex, 1);
                            playerFromState.jailCards = fromCards;
                            playerToState.jailCards = [...(playerToState.jailCards ?? []), offer.deck];
                            this.SavePlayer(playerFromState);
                            this.SavePlayer(playerToState);
                        }
                    }
                    this.EnqueueMortgageDecisionsFromTrade(tradeState);
                });
            }
        } else {
            return;
        }
        
        tradeState.participants = [...participantSet];
        this.miscState.SetValue("trade", tradeState);
        DeepPrintTable(tradeState);
    }
    StartTrade(player: Player, args: string): void {
        let current = this.GetCurrentPlayerState();
        if (!this.CanActFor(player, current)) {return;}
        const { caps } = this.GetActionContext(current);
        if (!caps.trade || this.TradesLocked()) return;

        const actor = this.GetActorPlayerState(current);
        this.net.SetTableValue("misc", "ui_state", {type: "trade"});
        this.miscState.SetValue("trade", {initiator: actor.pID, current: actor.pID, participants: [], offers: [], status: TradeStateStatus.ModifyTrade, confirmations: {}});
    }

    /**
     * Roll back the top bid(s) held by a player who is no longer alive. Each bid adds its amount to
     * current_bid, so popping a dead bidder's entry subtracts it again; the high bid reverts to the
     * previous valid bidder, or to the $10 floor held by nobody (current_owner -1) when none is left.
     * Returns true if anything changed.
     */
    private RollBackDeadTopBids(auctionState: AuctionState): boolean {
        let changed = false;
        while (auctionState.historical_bids.length > 0) {
            const top = auctionState.historical_bids[auctionState.historical_bids.length - 1];
            const topState = this.playerState.GetValue(top.pID);
            if (topState && topState.alive) break;
            const from = auctionState.current_bid;
            auctionState.historical_bids.pop();
            auctionState.current_bid -= top.amount;
            changed = true;
            const below = auctionState.historical_bids[auctionState.historical_bids.length - 1];
            this.PushAuctionLog(auctionState, { type: "rollback", pID: top.pID, from, to: auctionState.current_bid, owner: below ? below.pID : -1 });
            print("Auction: rolled back dead top bid", top.pID, top.amount, "current_bid", auctionState.current_bid);
        }
        if (changed) {
            const newTop = auctionState.historical_bids[auctionState.historical_bids.length - 1];
            auctionState.current_owner = newTop ? newTop.pID : -1;
        }
        return changed;
    }
    /** Withdrawal / rollback rows for the auction panel. The client shows the newest 3. */
    private PushAuctionLog(auctionState: AuctionState, entry: AuctionLogEntry): void {
        const log = [...(auctionState.log ?? []), entry];
        auctionState.log = log.length > 6 ? log.slice(log.length - 6) : log;
    }
    /**
     * Publish the outcome (the panel shows it like a finalized trade), then after 3s apply it and close the task.
     * Bids, withdrawals and bankruptcy rollbacks are ignored while `result` is set.
     */
    private FinalizeAuction(auctionState: AuctionState, result: AuctionResult): void {
        const head = this.GetQueueHead();
        const taskId = head ? head.id : undefined;
        const serial = auctionState.serial;
        auctionState.result = result;
        this.net.SetTableValue("misc", "auction", auctionState);
        print("Auction finalized", auctionState.building ?? auctionState.property, result.type, result.type === "sold" ? `${result.pID}:${result.amount}` : "");
        after(3, () => {
            if (this.status !== "live") return;
            const liveHead = this.GetQueueHead();
            const live = this.net.GetTableValue("misc", "auction");
            // The match ended, the queue was rebuilt or another table opened in the meantime: nothing to apply.
            if (!liveHead || liveHead.id !== taskId || liveHead.type !== "auction" || !live || !live.result || live.serial !== serial) return;
            if (result.type === "sold") {
                const bidder = this.playerState.GetValue(result.pID);
                if (bidder && bidder.alive) {
                    bidder.money -= result.amount;
                    if (live.building) {
                        const pending = this.PendingCounts(bidder);
                        if (live.building === "house") pending.houses += 1;
                        else pending.hotels += 1;
                        this.SetPending(bidder, pending);
                        this.PushPendingPaid(bidder, live.building, result.amount);
                        const market = this.net.GetTableValue("misc", "housing_market");
                        if (live.building === "house") market.houses = Math.max(0, market.houses - 1);
                        else market.hotels = Math.max(0, market.hotels - 1);
                        this.net.SetTableValue("misc", "housing_market", market);
                        print("Auction: winner", result.pID, "holds an unplaced", live.building);
                    } else if (live.property) {
                        let property = this.propertyOwnership.GetValue(live.property);
                        property.owner = result.pID;
                        this.propertyOwnership.SetValue(live.property, property);
                    }
                    this.SavePlayer(bidder);
                } else {
                    print("Auction: winner", result.pID, "is gone,", live.building ? `${live.building} stays in the supply` : "property stays unowned");
                }
            }
            this.CompleteQueueTask();
        });
    }
    AdvanceAuctionTurn(auctionState: AuctionState) {
        if (!this.IsHeadAuction()) return;
        if (auctionState.result) return;
        // A dead player can never hold the high bid (never charged, never awarded the title).
        this.RollBackDeadTopBids(auctionState);
        let numRemaining = 0;
        for (let player of Object.values(auctionState.playerStates)) {
            if (player && !player.hasWithdrawn) {
                numRemaining++;
            }
        }
        if (numRemaining < 2) {
            print("All withdrawn");
            if (numRemaining === 0 && auctionState.current_owner === -1) {
                this.FinalizeAuction(auctionState, { type: "no_sale" });
                return;
            } else if (auctionState.current_owner !== -1) {
                this.FinalizeAuction(auctionState, { type: "sold", pID: auctionState.current_owner, amount: auctionState.current_bid });
                return;
            } else {
                // valid scenario, continue
            }
        }

        do {
            auctionState.current_bidder = (auctionState.current_bidder + 1) % Object.keys(auctionState.playerStates).length;
        } while(auctionState.playerStates[auctionState.current_bidder]!.hasWithdrawn);
        this.net.SetTableValue("misc", "auction", auctionState);
    }
    AuctionWithdraw(player: Player, args: string): void {
        let current = this.GetCurrentPlayerState();
        DeepPrintTable(current);
        if (!this.IsHeadAuction()) return;
        let auctionState = this.net.GetTableValue("misc", "auction");
        DeepPrintTable(auctionState);
        if (auctionState.result) return;
        const currentBidder = this.net.GetTableValue("player_state", auctionState.current_bidder);
        if (!flag("tools") && currentBidder.connection.player.slot !== player.slot) return;
        print("Lets play?");
        let playerState = auctionState.playerStates[auctionState.current_bidder];
        if (!playerState) {
            print("wtf?");
            return;
        }
        playerState.hasWithdrawn = true;
        this.PushAuctionLog(auctionState, { type: "withdraw", pID: auctionState.current_bidder, bidStands: auctionState.current_owner === auctionState.current_bidder });

        this.AdvanceAuctionTurn(auctionState);
    }
    AuctionBid(player: Player, args: string): void {
        if (!this.IsHeadAuction()) return;
        let auctionState = this.net.GetTableValue("misc", "auction");
        if (auctionState.result) return;
        let playerState = this.playerState.GetValue(auctionState.current_bidder);
        if (!flag("tools") && player.slot !== playerState.connection.player.slot) return;
        let amount = Number.parseInt(args, 10);
        if (amount !== 1 && amount !== 10 && amount !== 50 && amount !== 100) return;
        if ((amount + auctionState.current_bid) > playerState.money) {
            toast(playerState.connection.player, "#monopolis_auction_broke");
            return;
        }
        auctionState.historical_bids.push({
            amount: amount,
            pID: auctionState.current_bidder,
        });
        auctionState.current_bid += amount;
        auctionState.current_owner = auctionState.current_bidder;
        this.AdvanceAuctionTurn(auctionState);
    }
    AcknowledgeCard(player: Player, args: string): void {
        let current = this.GetCurrentPlayerState();
        if (!this.CanActFor(player, current)) {return;}
        if (current.turnState.type !== "landed" && current.turnState.type !== "card_result") {return;}
        const { ui, debt, caps } = this.GetActionContext(current);
        if (!caps.pay && !caps.acknowledge) {
            if (debt && ui.type === "n/a") {
                toast(current.connection.player, "#monopolis_broke");
            }
            return;
        }
        if (current.turnState.type === "landed") {
            // The utility card's 10x rent is paid from the card screen.
            if (caps.pay) this.PayLandedRent(current, current.turnState);
            return;
        }
        const result = current.turnState;
        let card = current.turnState.card;
        switch(card.type) {
            case "jail":
                this.GotoJail();
                return;
            case "fuckjail":
                break;
            case "money_gain":
                current.money += card.value;
                this.SavePlayer(current);
                break;
            case "money_gain_others":
                this.BeginBirthdayCollection(current, card.value);
                return;
            case "money_lose":
                current.money -= card.value;
                this.BankTook(card.value, "card_fee");
                this.SavePlayer(current);
                break;
            case "money_lose_others":
                let otherPlayers = [];
                for (let playerState of Object.values(this.playerState.GetAllValues())) {
                    if (playerState.pID === current.pID) continue;
                    if (playerState.alive) {
                        otherPlayers.push(playerState);
                    }
                }
                let cost = (card.value * otherPlayers.length);
                current.money -= cost;
                for (let playerState of otherPlayers) {
                    playerState.money += card.value;
                    this.SavePlayer(playerState);
                }
                this.SavePlayer(current);
                break;
            case "repairs": {
                if (!isRepairsCardResult(result)) break;
                const repairsDue = result.repairs.amount;
                if (repairsDue > 0) {
                    current.money -= repairsDue;
                    this.BankTook(repairsDue, "repairs");
                    this.SavePlayer(current);
                }
                break;
            }
            case "teleport":
                this.StartCardMove(current, TilesObj[card.dest].index);
                return;
            case "teleport_category": {
                const category = card.dest;
                let destinations = Object.values(TilesObj).filter(row => row.type === category);
                destinations.sort((a,b) => a.index - b.index);
                let dest = destinations[0];
                for (let destination of destinations) {
                    if (current.location < destination.index) {
                        dest = destination;
                        break;
                    }
                }
                this.StartCardMove(current, dest.index, { teleport: { category, deck: result.deck, card } });
                return;
            }
            case "teleport_relative":
                this.StartCardMove(current, current.location + card.value, undefined, card.value < 0);
                return;
        }
        this.net.SetTableValue("misc", "current_turn", {type: "endturn", pID: current.pID, rolls: result.rolls});
    }
    /**
     * A card moves the player: switch to moving first so the card cannot be acknowledged again while
     * the hero walks (that re-ran the move and could pay GO twice), and carry the move's modifiers to
     * the landing (FoundHero).
     */
    private StartCardMove(current: ServerPlayerState & { turnState: TurnState }, location: number, modifiers?: TurnModifiers, backwards = false): void {
        const destination = ((location % 40) + 40) % 40;
        const moving: MovingState = { pID: current.pID, type: "moving", rolls: current.turnState.rolls, destination };
        if (modifiers) moving.modifiers = modifiers;
        this.net.SetTableValue("misc", "current_turn", moving);
        if (backwards) {
            this.MoveBackwardToLocation(location);
        } else {
            this.MoveForwardToLocation(location);
        }
    }
    private LandingOf(turn: LandedState): LandingOutcome {
        return resolveLanding(turn, Object.values(this.playerState.GetAllValues()), this.propertyOwnership.GetAllValues());
    }
    /** Pay the rent a landed turn resolves to, to the title's current owner, then end the turn. Callers check caps.pay. */
    private PayLandedRent(current: ServerPlayerState & { turnState: TurnState }, turn: LandedState): void {
        const outcome = this.LandingOf(turn);
        if (outcome.kind !== "rent") {
            print("PayLandedRent: nothing owed", turn.property, JSON.stringify(outcome));
            return;
        }
        current.money -= outcome.amount;
        this.SavePlayer(current);
        if (outcome.creditor !== -1) {
            const owner = this.playerState.GetValue(outcome.creditor);
            owner.money += outcome.amount;
            this.SavePlayer(owner);
        } else {
            // A tax tile is rent owed to the bank. With the house rule on, that payment joins the Free Parking pot.
            this.BankTook(outcome.amount, "tax");
        }
        this.net.SetTableValue("misc", "current_turn", {type: "endturn", pID: current.pID, rolls: turn.rolls});
    }
    DrawCard(player: Player, args: string): void {
        let current = this.GetCurrentPlayerState();
        if (!this.CanActFor(player, current)) {return;}
        if (current.turnState.type !== "card_prompt") {return;}
        let card = this.currentDecks[current.turnState.deck].shift();
        if (!card)  {
            print("Why is the deck empty");
            return;
        }
        if (card.type !== "fuckjail") {
            this.currentDecks[current.turnState.deck].push(card);
        } else {
            current.jailCards = [...(current.jailCards ?? []), current.turnState.deck];
            this.SavePlayer(current);
        }
        const result: CardResultState = card.type === "repairs"
            ? {
                type: "card_result",
                pID: current.pID,
                rolls: current.turnState.rolls,
                deck: current.turnState.deck,
                card,
                repairs: getRepairsAssessment(card, current.pID, this.propertyOwnership.GetAllValues()),
            }
            : {
                type: "card_result",
                pID: current.pID,
                rolls: current.turnState.rolls,
                deck: current.turnState.deck,
                card,
            };
        this.net.SetTableValue("misc", "current_turn", result);
    }
    ApplyRenovation(player: Player, args: string): void {
        const event = JSON.parse(args) as { property: PurchasableTiles; houseCount: number; }; 

        let current = this.GetCurrentPlayerState();
        
        if (!this.CanActFor(player, current)) {return;}
        // Renovation is always on the actor's titles (they may be raising money off-turn).
        current = this.GetActorPlayerState(current);

        let tile = TilesObj[event.property] as (RailroadDefinition | UtilityDefinition | PropertyDefinition);
        let propertyState = this.propertyOwnership.GetValue(tile.id);

        // Asserts its ownable and if it is, its the actor
        if (propertyState?.owner !== current.pID) { return; }

        const { debt, caps } = this.GetActionContext(current);
        const isBuy = event.houseCount > propertyState.houseCount;
        // Placing a won building spends nothing, so it is allowed while raising money in debt.
        // Buying from the bank, or auctioning the last one, still needs a solvent build.
        const placingPending = isBuy && this.IsPendingPlacement(current, event, propertyState, tile);
        if (isBuy) {
            if (!caps.renovateBuy && !(placingPending && caps.placePending)) {
                if (debt && caps.renovateSell) {
                    toast(current.connection.player, "#monopolis_property_debt");
                }
                return;
            }
        } else if (!caps.renovateSell) {
            return;
        }

        let commonLogicUsed = false;
        if (propertyState.houseCount === 0 && event.houseCount === -1) {
            // 0 => -1, we are mortgaging
            current.money += tile.purchasePrice / 2;
            propertyState.houseCount = -1;
            commonLogicUsed = true;
        } else if (propertyState.houseCount === -1 && event.houseCount === 0) {
            // -1 => 0, we are unmortgaging and should take the money + 10% fee
            let cost = Math.round((tile.purchasePrice / 2) * 1.10);
            if (current.money < cost) {
                toast(current.connection.player, "#monopolis_property_broke");
                return;
            }
            current.money -= cost;
            propertyState.houseCount = 0;
            commonLogicUsed = true;
        }

        if (tile.type === "property") {
            const group = getColourGroupInfo(tile, propertyState.owner, id => this.propertyOwnership.GetValue(id));
            let currentDelta = group.maxHouseCount - group.minHouseCount;
            if (currentDelta > 1) {
                print("Wait what, this is illegal.");
                return;
            }
            
            let delta = event.houseCount - propertyState.houseCount;
            // Bound houseCount to legal values
            if (event.houseCount > 5 || event.houseCount < -1) {
                print("Illegal");
                return;
            }
            // Only allow increments of 1 or -1, OR -5
            // TODO: Reconsider this when I allow "blueprint mode" property management
            if (Math.abs(delta) > 1 && delta !== -5) {
                print("Illegal");
                return;
            }
            if (currentDelta > 0 && (event.houseCount > group.maxHouseCount || event.houseCount < group.minHouseCount)) {
                toast(current.connection.player, "#monopolis_property_buildevenly");
                return;
            }
            // If you don't have the monopoly fuck off
            if (event.houseCount > 0 && !group.isMonopoly) {
                toast(current.connection.player, "#monopolis_property_needmonopoly");
                return;
            }
            let market = this.net.GetTableValue("misc", "housing_market");
            
            DeepPrintTable({propertyState, event, delta, market, tile});
            // A buy of the last house, or the last hotel, is auctioned instead of sold at list price.
            // Houses and hotels are separate. A building already won is placed for free before the bank is touched.
            // None left still refuses. Selling a hotel back into four houses still needs four houses in the bank.
            const buyingHotel = event.houseCount === 5 && delta > 0;
            const buyingHouse = !buyingHotel && delta > 0 && event.houseCount > 0 && propertyState.houseCount !== -1;
            let placedFromPending = false;
            if (buyingHouse || buyingHotel) {
                const kind = buyingHotel ? "hotel" : "house";
                const action = buildingSupplyAction(kind, market, this.PendingCounts(current));
                if (action === "shortage") {
                    toast(current.connection.player, "#monopolis_property_marketcrash");
                    return;
                }
                if (action === "auction") {
                    this.StartBuildingAuction(kind, current, event.property);
                    return;
                }
                if (action === "place") {
                    placedFromPending = true;
                } else if (current.money < tile.housePrice) {
                    toast(current.connection.player, "#monopolis_property_broke");
                    return;
                }
            } else if (delta === -1 && propertyState.houseCount === 5 && market.houses < 4) {
                toast(current.connection.player, "#monopolis_property_marketcrash");
                return;
            }
            const spawnBuilding = (index: 1|2|3|4|5) => {
                let space = findEntitiesByName(tile.id)[0];
                let entPos = entityPosition(space);                
                let buildingFacing = {...entPos!.facing, yaw: (entPos!.facing.yaw + 90 % 360)};
                let propKey: (keyof PropMapEntry) = index === 5 ? "hotel" : `house${index}`;
                let position: Vector;
                let resource: string;
                let color: number;
                let scale: number;
                if (propKey === "hotel") {
                    position = localToWorld(entPos!.position, entPos!.facing.yaw, vector.at(62.5, 180, 0));
                    resource = "models/buildings_background/background_building01a.vmdl";
                    color = 0xC81E1EFF;
                    scale = 0.013;
                } else {
                    position = localToWorld(entPos!.position, entPos!.facing.yaw, vector.at(25*index, 180, 0));
                    resource = "models/backdrop/buildings/backdrop_building_dock_hotel.vmdl";
                    color = 0x00A046FF;
                    scale = 0.007;
                }
                this.propMap[tile.id][propKey] = createModel({
                    position,
                    facing: buildingFacing,
                    resource,
                    color,
                    scale,
                });
            }
            // Sell the hotel and not put houses back on
            if (delta === -5 && propertyState.houseCount === 5) {
                market.hotels += 1;
                propertyState.houseCount = 0;
                current.money += (tile.housePrice / 2) * 5;
                this.propMap[tile.id].hotel?.remove();
                this.propMap[tile.id].hotel = undefined;
            }
            // Buy a hotel, or place one won at auction. The four houses on the lot return to the bank either way.
            else if (event.houseCount === 5 && delta > 0) {
                propertyState.houseCount = 5;
                market.houses += 4;
                if (placedFromPending) {
                    const pending = this.PendingCounts(current);
                    pending.hotels -= 1;
                    this.SetPending(current, pending);
                    this.ShiftPendingPaid(current, "hotel");
                } else {
                    market.hotels -= 1;
                    current.money -= tile.housePrice;
                }
                spawnBuilding(5);
                this.propMap[tile.id].house1?.remove();
                this.propMap[tile.id].house1 = undefined;
                this.propMap[tile.id].house2?.remove();
                this.propMap[tile.id].house2 = undefined;
                this.propMap[tile.id].house3?.remove();
                this.propMap[tile.id].house3 = undefined;
                this.propMap[tile.id].house4?.remove();
                this.propMap[tile.id].house4 = undefined;
            }
            // Buy a house, or place one won at auction (already paid for, already out of the supply).
            else if (event.houseCount > 0 && propertyState.houseCount !== -1 && delta > 0) {
                propertyState.houseCount += delta;
                if (placedFromPending) {
                    const pending = this.PendingCounts(current);
                    pending.houses -= delta;
                    this.SetPending(current, pending);
                    for (let i = 0; i < delta; i++) this.ShiftPendingPaid(current, "house");
                } else {
                    market.houses -= delta;
                    current.money -= tile.housePrice;
                }
                let houseCount = event.houseCount;
                if (houseCount > 0 && houseCount < 5) {
                    // TODO: If delta is allowed to be >1 this needs to also spawn >1
                    spawnBuilding(houseCount as 1|2|3|4);
                }                    
            }
            // Sell a house/hotel
            else if (delta < 0 && event.houseCount !== -1) {
                if (propertyState.houseCount === 5) {
                    market.houses -= (5 + delta);
                    market.hotels += 1;
                    this.propMap[tile.id].hotel?.remove();
                    this.propMap[tile.id].hotel = undefined;
                    spawnBuilding(1);
                    spawnBuilding(2);
                    spawnBuilding(3);
                    spawnBuilding(4);
                } else {
                    market.houses -= delta;
                    let currentHouseCount = propertyState.houseCount;
                    if (currentHouseCount != 0 && currentHouseCount != -1) {
                        this.propMap[tile.id][`house${currentHouseCount}`]?.remove();
                        this.propMap[tile.id][`house${currentHouseCount}`] = undefined;
                    }
                }
                propertyState.houseCount += delta;
                current.money += (tile.housePrice / 2) * Math.abs(delta);
            } else if (commonLogicUsed) {}
            // 0 => -1, we are mortgaging and need to grant money
            else {
                print("Wait how did it make it this far");
                return;
            }
            
            this.net.SetTableValue("misc", "housing_market", market);
        }
        
        this.propertyOwnership.SetValue(tile.id, propertyState);
        this.SavePlayer(current);
        print("Saving the market, current property and player?");
    }
    private IsHeadAuction(): boolean {
        const head = this.GetQueueHead();
        return !!head && head.type === "auction";
    }
    private OpenAuctionTable(lot: { kind: "property"; property: PurchasableTiles } | { kind: "building"; building: "house" | "hotel"; property?: PurchasableTiles }, firstBidder: PlayerID): void {
        const playerStates: Partial<Record<PlayerID, AuctionPlayerState>> = {};
        for (const player of Object.values(this.playerState.GetAllValues())) {
            playerStates[player.pID] = { hasWithdrawn: !player.alive };
        }
        const previous = this.net.GetTableValue("misc", "auction");
        const table: AuctionState = {
            current_bid: 10,
            current_owner: -1,
            current_bidder: firstBidder,
            historical_bids: [],
            playerStates,
            first_bidder: firstBidder,
            serial: ((previous && previous.serial) || 0) + 1,
            log: [],
        };
        if (lot.kind === "building") {
            table.building = lot.building;
            if (lot.property) table.property = lot.property;
        } else table.property = lot.property;
        this.net.SetTableValue("misc", "auction", table);
    }
    /** Leave current_turn as-is (unowned), capture resume as endturn, enqueue the auction task, open the $10 bid table. */
    private StartAuctionTask(property: PurchasableTiles, firstBidder: PlayerID, rolls: Array<{dice1: number, dice2: number}>): void {
        this.OpenAuctionTable({ kind: "property", property }, firstBidder);
        enqueueTask(this.net, {
            id: newTaskId(),
            type: "auction",
            property,
            firstBidder,
        }, { mode: "restore", turn: { type: "endturn", pID: firstBidder, rolls } });
    }
    StartAuction(player: Player, args: string): void {
        let current = this.GetCurrentPlayerState();
        if (!this.CanActFor(player, current)) {return;}
        if (this.IsQueueBusy()) { print("StartAuction rejected: task queue is not empty"); return; }
        if (current.turnState.type !== "landed") {return;}
        if (!this.GetActionContext(current).caps.buy) {return;}
        // caps.buy is only on for an unowned title; a tax tile is never buyable.
        const property = current.turnState.property as PurchasableTiles;

        this.StartAuctionTask(property, current.pID, current.turnState.rolls);
        return;
    }
    
    Bankrupt(player: Player, args: string): void {
        const current = this.GetCurrentPlayerState();
        if (!this.CanActFor(player, current)) {return;}
        const uiState = this.net.GetTableValue("misc", "ui_state") ?? { type: "n/a" };
        if (uiState.type !== "n/a" && uiState.type !== "bankrupt_confirm") return;

        // Evaluate debt capability as if no modal were open so the confirm click still works while
        // ui_state === "bankrupt_confirm" (trade remains blocked above).
        const { debt, caps, actor } = this.GetActionContext(current, { type: "n/a" });
        if (!caps.bankrupt || !debt) return;
        // if you made it this far, you are genuinely broke, good job

        if (uiState.type === "n/a") {
            this.net.SetTableValue("misc", "ui_state", {type: "bankrupt_confirm"});
            return;
        }

        // Same disposition rule as a mid-match leave: an underlying player debt (paused rent, pending
        // pay_debt) wins over the bank 10% of a mortgage_decision in front; Chairman owes everyone.
        this.ApplyBankruptcyDisposition(actor);
    }
    /** Next alive seat after `pID` in turn order, wrapping. */
    private NextAliveAfter(pID: PlayerID): PlayerID | undefined {
        const all = this.playerState.GetAllValues();
        const count = Object.keys(all).length;
        if (count === 0) {
            return undefined;
        }
        let index = pID as number;
        for (let step = 0; step < count; step++) {
            index = (index + 1) % count;
            const candidate = this.playerState.GetValue(index);
            if (candidate?.alive) {
                return candidate.pID;
            }
        }
        return undefined;
    }
    /** If the head task is an auction, open a fresh $10 table for it. */
    private MaybeStartHeadAuction(): void {
        const head = this.GetQueueHead();
        if (!head || head.type !== "auction") {
            return;
        }
        if (head.building) {
            this.OpenAuctionTable({ kind: "building", building: head.building, property: head.property }, head.firstBidder);
        } else if (head.property) {
            this.OpenAuctionTable({ kind: "property", property: head.property }, head.firstBidder);
        }
    }
    /**
     * Auction the last house or hotel. The buyer opens the bidding and may bid.
     * The building stays in the supply until the sale applies. No sale leaves it there.
     * The turn in progress is restored afterwards so the winner can place on that turn.
     */
    private StartBuildingAuction(building: "house" | "hotel", actor: ServerPlayerState & { turnState: TurnState }, property: PurchasableTiles): void {
        if (this.IsQueueBusy()) {
            print("Building auction rejected: task queue is not empty");
            toast(actor.connection.player, "Another decision is already open.");
            return;
        }
        print("Building auction", building, "opened by", actor.pID, "on", property);
        this.OpenAuctionTable({ kind: "building", building, property }, actor.pID);
        enqueueTask(this.net, {
            id: newTaskId(),
            type: "auction",
            building,
            property,
            firstBidder: actor.pID,
        }, { mode: "restore", turn: actor.turnState });
    }
    /** True when this +1 is spending a house or hotel the player already holds, not buying from the bank. */
    private IsPendingPlacement(
        player: { pendingBuildings?: { houses: number; hotels: number } },
        event: { houseCount: number },
        propertyState: PropertyOwnership,
        tile: RailroadDefinition | UtilityDefinition | PropertyDefinition,
    ): boolean {
        if (tile.type !== "property") return false;
        if (event.houseCount !== propertyState.houseCount + 1) return false;
        const pending = this.PendingCounts(player);
        if (event.houseCount === 5) return pending.hotels > 0;
        return event.houseCount > 0 && pending.houses > 0;
    }
    private PendingCounts(player: { pendingBuildings?: { houses: number; hotels: number } }): { houses: number; hotels: number } {
        return {
            houses: player.pendingBuildings?.houses ?? 0,
            hotels: player.pendingBuildings?.hotels ?? 0,
        };
    }
    private SetPending(player: ServerPlayerState, pending: { houses: number; hotels: number }): void {
        if (pending.houses <= 0 && pending.hotels <= 0) {
            delete player.pendingBuildings;
            return;
        }
        player.pendingBuildings = {
            houses: Math.max(0, pending.houses),
            hotels: Math.max(0, pending.hotels),
        };
        if (!player.pendingBuildings.houses && !player.pendingBuildings.hotels) delete player.pendingPaid;
    }
    /** Unplaced auction buildings go back to the supply. They are not on a title, so they pay no cash. */
    private ReturnPendingBuildings(debtor: ServerPlayerState, market: { houses: number; hotels: number }): number {
        const pending = this.PendingCounts(debtor);
        const count = pending.houses + pending.hotels;
        if (count === 0) return 0;
        market.houses += pending.houses;
        market.hotels += pending.hotels;
        delete debtor.pendingBuildings;
        delete debtor.pendingPaid;
        return count;
    }
    /**
     * A player is out (forfeit or bankruptcy) while a trade is open. The initiator leaving, or no
     * counterparty left, cancels the whole trade with a toast. Otherwise a non-initiator participant is
     * dropped: their offer lines go, participants are rebuilt from the remaining offers, acceptances are
     * cleared and a confirmation goes back to editing, so the others can carry on. Returns true when the
     * trade stays open, so the caller leaves ui_state as trade.
     */
    private CancelOpenTradeIfParticipant(pID: PlayerID): boolean {
        const ui = this.net.GetTableValue("misc", "ui_state");
        if (ui?.type !== "trade") {
            return false;
        }
        let trade = this.miscState.GetValue("trade");
        if (!trade) {
            return false;
        }
        const involved = trade.initiator === pID
            || trade.current === pID
            || (trade.participants ?? []).indexOf(pID) >= 0;
        if (!involved) {
            return false;
        }
        const playerState = this.playerState.GetValue(pID);
        const name = playerState?.connection.name ?? String(pID);
        const toastAll = (message: string) => {
            for (let player of this.roster) {
                toast(player.connection.player, message);
            }
        };

        const updated = this.removeTradeParticipant(trade, pID, (id: PlayerID) => !!this.playerState.GetValue(id)?.alive);
        if (updated) {
            trade = updated;
            // trade.current is only ever the initiator, who is still in, so there is no turn to advance.
            this.miscState.SetValue("trade", trade);
            toastAll(`${name} left the trade`);
            return true;
        }

        this.net.SetTableValue("misc", "ui_state", { type: "n/a" });
        this.RosterEntryFor(playerState.key)
        toastAll(`Cancelled open trade involving ${name}`);
        return false;
    }
    /**
     * A player is out (forfeit or bankruptcy) while a trade is open. Returns the trade without a
     * non-initiator leaver (their offer lines removed, participants rebuilt from the remaining offers,
     * acceptances cleared, a confirmation back to editing), or null when the whole trade should be
     * cancelled: the leaver is the initiator, the trade is already finalized, or no other alive
     * participant is left to trade with.
     */
    private removeTradeParticipant(trade: TradeState, leaver: PlayerID, isAlive: (pID: PlayerID) => boolean): TradeState | null {
        if (trade.initiator === leaver || trade.status === TradeStateStatus.Finalized) {
            return null;
        }
        const offers = trade.offers.filter(offer => offer.from !== leaver && offer.to !== leaver);
        const participants = [...new Set(offers.flatMap(offer => [offer.from, offer.to]))];
        // A valid trade needs the initiator plus at least one other alive participant.
        if (!participants.some(id => id !== trade.initiator && isAlive(id))) {
            return null;
        }
        return {
            ...trade,
            offers,
            participants,
            confirmations: {},
            status: trade.status === TradeStateStatus.Confirmation ? TradeStateStatus.ModifyTrade : trade.status,
        };
    }

    private ClearOwnedTileProps(id: PurchasableTiles): void {
        const entry = this.propMap[id];
        if (!entry) {
            return;
        }
        for (const key of Object.keys(entry) as (keyof PropMapEntry)[]) {
            entry[key]?.remove();
            entry[key] = undefined;
        }
    }
    /**
     * Sell the debtor's buildings at half price into their cash, return stock to the housing
     * market, and clear world props. Ownership is left for the caller (bank clear vs transfer).
     */
    private LiquidateDebtorBuildings(debtor: ServerPlayerState): DebtorEstateLiquidation {
        const market = this.net.GetTableValue("misc", "housing_market");
        const estate: DebtorEstateLiquidation["estate"] = [];
        let buildingsReturned = 0;
        let buildingCash = 0;
        for (const [id, state] of Object.entries(this.propertyOwnership.GetAllValues()) as [PurchasableTiles, PropertyOwnership][]) {
            if (state.owner !== debtor.pID) {
                continue;
            }
            const tile = TilesObj[id];
            let houseCount: PropertyOwnership["houseCount"] = state.houseCount;
            if (tile && tile.type === "property" && state.houseCount > 0) {
                const sale = (tile.housePrice * state.houseCount) / 2;
                debtor.money += sale;
                buildingCash += sale;
                buildingsReturned += state.houseCount === 5 ? 1 : state.houseCount;
                houseCount = 0;
            }
            if (state.houseCount === 5) {
                market.hotels += 1;
            } else if (state.houseCount > 0) {
                market.houses += state.houseCount;
            }
            this.ClearOwnedTileProps(id);
            estate.push({ id, houseCount });
        }
        // Unplaced auction buildings are not on a title. Return them on every bankruptcy path,
        // including Chairman's BankruptToEveryone, with no cash.
        buildingsReturned += this.ReturnPendingBuildings(debtor, market);
        this.net.SetTableValue("misc", "housing_market", market);
        return { estate, buildingsReturned, buildingCash };
    }

    /**
     * Shared elimination spine after cash / jail cards / titles are disposed: mark dead, trade UI,
     * kill flavor, onEliminated, puppet pause, auction leave, drop their tasks / birthday debts.
     */
    private EliminateBankruptPlayer(
        debtor: ServerPlayerState & { turnState: TurnState },
        kill: () => void,
    ): BankruptcyEliminationContext {
        debtor.alive = false;
        this.SavePlayer(debtor);
        if (!this.CancelOpenTradeIfParticipant(debtor.pID)) {
            this.net.SetTableValue("misc", "ui_state", { type: "n/a" });
        }

        kill();
        after(3, () => {
            const entry = this.RosterEntryFor(debtor.key);
            if (entry && this.status === "live") this.hooks.onEliminated(this, entry);
        });

        const official = this.net.GetTableValue("misc", "current_turn");
        const wasTurnPlayer = official?.pID === debtor.pID;
        if (wasTurnPlayer) {
            this.activePuppet?.pause();
            this.activePuppet = undefined;
        }

        const liveAuction = this.net.GetTableValue("misc", "auction");
        // A finalized auction is already decided; FinalizeAuction's timer checks the winner is still alive.
        const auctionFinalized = !!liveAuction?.result;
        const wasCurrentBidder = this.IsHeadAuction() && !auctionFinalized && liveAuction?.current_bidder === debtor.pID;
        const auctionEntry = liveAuction?.playerStates?.[debtor.pID];
        if (liveAuction && auctionEntry && !auctionFinalized) {
            auctionEntry.hasWithdrawn = true;
            if (this.IsHeadAuction()) {
                const rolledBack = this.RollBackDeadTopBids(liveAuction);
                if (!rolledBack) this.PushAuctionLog(liveAuction, { type: "bankrupt", pID: debtor.pID });
            }
            // When they were the bidder, AdvanceAuctionTurn below publishes the rollback and the next
            // bidder in one table update, so the client animates the void once.
            if (!wasCurrentBidder) this.net.SetTableValue("misc", "auction", liveAuction);
        }

        const cancelled = removeActorTasks(this.net, debtor.pID);
        this.DropBirthdayCollectionIfCreditorDead(debtor.pID);
        return { wasTurnPlayer, wasCurrentBidder, liveAuction, cancelled };
    }

    /** ≤1 alive ends the match; returns true when finished. */
    private FinishIfFewAlive(): boolean {
        const alive = Object.values(this.playerState.GetAllValues()).filter((ps) => ps.alive);
        if (alive.length <= 1) {
            clearTaskQueue(this.net);
            this.Finish(alive[0]);
            return true;
        }
        return false;
    }

    /**
     * After elimination: queue follow-ups (bank auctions / mortgage decisions) after a live auction
     * head when needed, or resume next_turn / leftover resume when empty. AdvanceAuctionTurn when
     * the debtor was the current bidder; otherwise MaybeStartHeadAuction for a fresh auction head.
     */
    private SettleBankruptcyFollowUps(
        debtor: ServerPlayerState & { turnState: TurnState },
        ctx: BankruptcyEliminationContext,
        followUps: QueueTask[],
    ): { afterLiveAuction: boolean } {
        const { wasTurnPlayer, wasCurrentBidder, liveAuction } = ctx;
        const nextTurnResume: QueueResume = { mode: "next_turn", after: debtor.pID };
        const resumeIfEmpty = wasTurnPlayer ? nextTurnResume : this.DefaultQueueResume();
        const head = this.GetQueueHead();
        const afterLiveAuction = !!head && head.type === "auction";

        if (followUps.length === 0) {
            if (wasTurnPlayer) {
                if (this.IsQueueBusy()) {
                    setQueueResume(this.net, nextTurnResume);
                } else {
                    this.NextTurn();
                }
            } else if (!this.IsQueueBusy()) {
                // Last queued birthday debt may have just drained via bankruptcy (no follow-ups).
                const leftover = getTaskQueue(this.net);
                const resume = leftover.resume;
                clearTaskQueue(this.net);
                this.ApplyQueueResume(resume);
            }
            if (wasCurrentBidder && liveAuction) {
                this.AdvanceAuctionTurn(liveAuction);
            }
            return { afterLiveAuction };
        }

        if (afterLiveAuction) {
            insertTasksAt(this.net, 1, followUps, resumeIfEmpty);
        } else {
            unshiftTasks(this.net, followUps, resumeIfEmpty);
        }
        if (wasTurnPlayer) {
            setQueueResume(this.net, nextTurnResume);
        }

        if (wasCurrentBidder && liveAuction) {
            this.AdvanceAuctionTurn(liveAuction);
        } else if (!afterLiveAuction) {
            this.MaybeStartHeadAuction();
        }
        return { afterLiveAuction };
    }

    /** Face-value bank buyback for a clear title; half face while mortgaged (Orbanes Chairman ruling). */
    private TitleBankBuyback(id: PurchasableTiles, houseCount: PropertyOwnership["houseCount"]): number {
        const tile = TilesObj[id];
        if (!tile || !("purchasePrice" in tile)) {
            return 0;
        }
        return houseCount === -1 ? tile.purchasePrice / 2 : tile.purchasePrice;
    }

    /**
     * Queue clear-title auctions for `titles` after a bank-style bankruptcy. Returns false when there
     * is no next alive bidder (match already finished). Empty titles still settle resume / auction turn.
     */
    private SettleTitleAuctionFollowUps(
        debtor: ServerPlayerState & { turnState: TurnState },
        ctx: BankruptcyEliminationContext,
        titles: PurchasableTiles[],
        logPrefix: string,
    ): void {
        const firstBidder = this.NextAliveAfter(debtor.pID);
        if (firstBidder === undefined) {
            const alive = Object.values(this.playerState.GetAllValues()).filter((ps) => ps.alive);
            clearTaskQueue(this.net);
            this.Finish(alive[0]);
            return;
        }

        const followUps: AuctionTask[] = titles.map((property) => ({
            id: newTaskId(),
            type: "auction",
            property,
            firstBidder,
        }));
        const { afterLiveAuction } = this.SettleBankruptcyFollowUps(debtor, ctx, followUps);
        if (titles.length === 0) {
            return;
        }

        const q = getTaskQueue(this.net);
        print(
            logPrefix,
            "firstBidder", firstBidder,
            "afterLiveAuction", afterLiveAuction,
            "resume", q.resume?.mode ?? "(none)",
            "tasks", JSON.stringify(q.tasks),
        );
    }

    /**
     * Bank bankruptcy: buildings sell at half and go back to the market; cash is lost;
     * jail cards return to their decks; mortgages are cancelled;
     * titles are auctioned clear in board-index order. NextTurn waits until the queue drains.
     */
    private BankruptToTheBank(debtor: ServerPlayerState & { turnState: TurnState }): void {
        const { estate, buildingsReturned } = this.LiquidateDebtorBuildings(debtor);
        const titles: PurchasableTiles[] = [];
        for (const { id } of estate) {
            titles.push(id);
            // Mortgages are cancelled when titles return to the bank.
            this.propertyOwnership.SetValue(id, { owner: -1, houseCount: 0 });
        }

        const jailCards = [...(debtor.jailCards ?? [])];
        this.ReturnHeldJailCards(debtor);
        debtor.money = 0;

        const ctx = this.EliminateBankruptPlayer(debtor, () => {
            debtor.connection.player.kill();
        });
        titles.sort((a, b) => this.BoardIndexOf(a) - this.BoardIndexOf(b));
        print(
            "BankruptToTheBank",
            debtor.pID,
            "titles", titles.join(","),
            "buildingsReturned", buildingsReturned,
            "jailCards", jailCards.join(",") || "(none)",
            "cancelledTasks", ctx.cancelled.map((t) => t.id).join(",") || "(none)",
            "wasTurnPlayer", ctx.wasTurnPlayer,
        );

        if (this.FinishIfFewAlive()) {
            return;
        }

        this.SettleTitleAuctionFollowUps(debtor, ctx, titles, "BankruptToTheBank queued");
    }

    /**
     * Chairman (and any debt owed to every other player): Orbanes tournament ruling —
     * sell buildings @½, bank buys titles at face (half if mortgaged), split the cash as evenly
     * as possible (remainder +1 each starting from the drawer's left and going around), return
     * jail cards to their decks, then auction the titles the bank bought.
     */
    private BankruptToEveryone(debtor: ServerPlayerState & { turnState: TurnState }): void {
        const { estate, buildingsReturned, buildingCash } = this.LiquidateDebtorBuildings(debtor);
        const titles: PurchasableTiles[] = [];
        let buybackCash = 0;
        for (const { id, houseCount } of estate) {
            const price = this.TitleBankBuyback(id, houseCount);
            buybackCash += price;
            debtor.money += price;
            titles.push(id);
            this.propertyOwnership.SetValue(id, { owner: -1, houseCount: 0 });
        }

        const jailCards = [...(debtor.jailCards ?? [])];
        this.ReturnHeldJailCards(debtor);

        const recipients: ServerPlayerState[] = [];
        let cursor = this.NextAliveAfter(debtor.pID);
        const first = cursor;
        while (cursor !== undefined) {
            const other = this.playerState.GetValue(cursor);
            if (other && other.alive && other.pID !== debtor.pID) {
                recipients.push(other);
            }
            cursor = this.NextAliveAfter(cursor);
            if (cursor === first) {
                break;
            }
        }

        const estateCash = debtor.money;
        const shares: Array<{ pID: PlayerID; amount: number }> = [];
        if (recipients.length > 0) {
            const base = Math.floor(estateCash / recipients.length);
            const odd = estateCash - base * recipients.length;
            for (let i = 0; i < recipients.length; i++) {
                // Remainder dollars: +1 each starting from the drawer's left, round-robin.
                const amount = base + (i < odd ? 1 : 0);
                recipients[i].money += amount;
                this.SavePlayer(recipients[i]);
                shares.push({ pID: recipients[i].pID, amount });
            }
        }
        debtor.money = 0;

        const ctx = this.EliminateBankruptPlayer(debtor, () => {
            debtor.connection.player.kill();
        });
        titles.sort((a, b) => this.BoardIndexOf(a) - this.BoardIndexOf(b));
        print(
            "BankruptToEveryone",
            debtor.pID,
            "buildingCash", buildingCash,
            "buybackCash", buybackCash,
            "estateCash", estateCash,
            "shares", shares.map((s) => `${s.pID}:${s.amount}`).join(",") || "(none)",
            "titles", titles.join(",") || "(none)",
            "buildingsReturned", buildingsReturned,
            "jailCards", jailCards.join(",") || "(none)",
            "cancelledTasks", ctx.cancelled.map((t) => t.id).join(",") || "(none)",
            "wasTurnPlayer", ctx.wasTurnPlayer,
        );

        if (this.FinishIfFewAlive()) {
            return;
        }

        this.SettleTitleAuctionFollowUps(debtor, ctx, titles, "BankruptToEveryone queued");
    }

    private BankruptToPlayer(debtor: ServerPlayerState & { turnState: TurnState }, creditor: PlayerID): void {
        const creditorState = this.playerState.GetValue(creditor);
        if (!creditorState || !creditorState.alive || creditor === debtor.pID) {
            print("BankruptToPlayer: invalid creditor", creditor);
            return;
        }

        const { estate, buildingsReturned, buildingCash } = this.LiquidateDebtorBuildings(debtor);
        const transferred: Array<[PurchasableTiles, PropertyOwnership]> = [];
        const mortgaged: PurchasableTiles[] = [];
        for (const { id, houseCount } of estate) {
            transferred.push([id, { owner: creditor, houseCount }]);
            if (houseCount === -1) {
                mortgaged.push(id);
            }
        }
        for (const [id, state] of transferred) {
            this.propertyOwnership.SetValue(id, state);
        }

        const cashToCreditor = debtor.money;
        creditorState.money += debtor.money;
        debtor.money = 0;

        const movedCards: Deck[] = [];
        const returnedCards: Deck[] = [];
        const held = [...(debtor.jailCards ?? [])];
        const credHeld = [...(creditorState.jailCards ?? [])];
        for (const deck of held) {
            if (credHeld.indexOf(deck) >= 0) {
                this.currentDecks[deck].push({ type: "fuckjail", text: "card_fuckjail_text" });
                returnedCards.push(deck);
            } else {
                credHeld.push(deck);
                movedCards.push(deck);
            }
        }
        creditorState.jailCards = credHeld;
        debtor.jailCards = [];

        this.SavePlayer(creditorState);
        const ctx = this.EliminateBankruptPlayer(debtor, () => {
            const attacker = creditorState.connection.player.pawn()?.entity;
            const victim = debtor.connection.player.pawn()?.entity;
            if (attacker && victim) {
                killEntity({ attacker, victim });
            } else {
                debtor.connection.player.kill();
            }
        });
        mortgaged.sort((a, b) => this.BoardIndexOf(a) - this.BoardIndexOf(b));
        print(
            "BankruptToPlayer",
            debtor.pID,
            "creditor", creditor,
            "cash", cashToCreditor,
            "buildingCash", buildingCash,
            "titles", transferred.map(([id, st]) => `${id}:${st.houseCount}`).join(",") || "(none)",
            "mortgaged", mortgaged.join(",") || "(none)",
            "jailMoved", movedCards.join(",") || "(none)",
            "jailReturned", returnedCards.join(",") || "(none)",
            "buildingsReturned", buildingsReturned,
            "cancelledTasks", ctx.cancelled.map((t) => t.id).join(",") || "(none)",
            "wasTurnPlayer", ctx.wasTurnPlayer,
        );

        if (this.FinishIfFewAlive()) {
            return;
        }

        const followUps: MortgageDecisionTask[] = mortgaged.map((property) => ({
            id: newTaskId(),
            type: "mortgage_decision",
            actor: creditor,
            property,
            source: "bankruptcy",
        }));
        const { afterLiveAuction } = this.SettleBankruptcyFollowUps(debtor, ctx, followUps);

        const q = getTaskQueue(this.net);
        print(
            "BankruptToPlayer queued",
            "afterLiveAuction", afterLiveAuction,
            "resume", q.resume?.mode ?? "(none)",
            "tasks", JSON.stringify(q.tasks),
        );
    }
    CancelBankrupt(player: Player, args: string): void {
        const current = this.GetCurrentPlayerState();
        if (!this.CanActFor(player, current)) {return;}
        const ui = this.net.GetTableValue("misc", "ui_state");
        if (ui?.type !== "bankrupt_confirm") return;
        this.net.SetTableValue("misc", "ui_state", { type: "n/a" });
    }
    PayRent(player: Player, args: string): void {
        let current = this.GetCurrentPlayerState();
        print("Pay Rent", current.pID);

        if (!this.CanActFor(player, current)) {return;}

        let turnState = this.net.GetTableValue("misc", "current_turn");
        if (turnState.type !== "jailed" && turnState.type !== "landed") return;

        const { ui, caps } = this.GetActionContext(current);
        if (!caps.pay) {
            if (ui.type === "n/a") {
                toast(current.connection.player, "#monopolis_broke");
            }
            return;
        }

        if (turnState.type === "jailed") {
            current.money -= 50;
            this.BankTook(50, "jail_fine");
            this.SavePlayer(current);
            this.LeaveJail();
            current = this.GetCurrentPlayerState();
            if (turnState.modifiers?.preRolled) {
                let diceRoll = turnState.rolls.pop();
                if (!diceRoll) throw new Error("Why is there no dice roll?");
                this.net.SetTableValue("misc", "current_turn", {type: "diceroll", dice1: diceRoll.dice1, dice2: diceRoll.dice2, pID: current.pID, rolls: current.turnState.rolls});
                this.MoveForwardToLocation((current.location + diceRoll.dice1 + diceRoll.dice2) % 40);
            } else {
                this.StartTurn();
            }
            return;
        }

        if (turnState.type === "landed") {
            this.PayLandedRent(current, turnState);
            return;
        }
    }
    UseJailCard(player: Player, args: string): void {
        let current = this.GetCurrentPlayerState();
        if (!this.CanActFor(player, current)) {return;}

        let turnState = this.net.GetTableValue("misc", "current_turn");
        if (turnState.type !== "jailed") return;

        const { caps } = this.GetActionContext(current);
        if (!caps.useJailCard) return;

        const held = [...(current.jailCards ?? [])];
        const deck = held.shift();
        if (!deck) return;
        current.jailCards = held;
        this.currentDecks[deck].push({ type: "fuckjail", text: "card_fuckjail_text" });
        this.SavePlayer(current);
        this.LeaveJail();
        current = this.GetCurrentPlayerState();
        if (turnState.modifiers?.preRolled) {
            let diceRoll = turnState.rolls.pop();
            if (!diceRoll) throw new Error("Why is there no dice roll?");
            this.net.SetTableValue("misc", "current_turn", {type: "diceroll", dice1: diceRoll.dice1, dice2: diceRoll.dice2, pID: current.pID, rolls: current.turnState.rolls});
            this.MoveForwardToLocation((current.location + diceRoll.dice1 + diceRoll.dice2) % 40);
        } else {
            this.StartTurn();
        }
    }
    PurchaseProperty(player: Player, args: string): void {
        let current = this.GetCurrentPlayerState();
        print("Purchase Property", current.pID);

        if (!this.CanActFor(player, current)) {return;}
        if (this.IsQueueBusy()) { print("PurchaseProperty rejected: task queue is not empty"); return; }

        let turnState = this.net.GetTableValue("misc", "current_turn");
        if (turnState.type !== "landed") return;
        if (!this.GetActionContext(current).caps.buy) return;

        let tile = TilesObj[turnState.property];
        if (!this.IsPurchasableTile(tile)) return;
        let propertyState = this.propertyOwnership.GetValue(tile.id);

        if (current.money < tile.purchasePrice) {
            toast(current.connection.player, "#monopolis_broke");
            return;
        }
        current.money -= tile.purchasePrice;
        propertyState.owner = current.pID;
        this.SavePlayer(current);
        this.propertyOwnership.SetValue(tile.id, propertyState);
        this.net.SetTableValue("misc", "current_turn", {pID: current.pID, rolls: current.turnState.rolls, type: "endturn"});
    }

    public IsPurchasableTile(tile: SpaceDefinition): tile is PropertyDefinition | RailroadDefinition | UtilityDefinition {
        switch(tile.type) {
            case "property":
            case "railroad":
            case "utility":
                return true;
        }
        return false;
    }

    public StartGame(): void {
        print("Game starting!");
        this.net.SetTableValue("misc", "price_definition", TilesObj);
        this.net.SetTableValue("misc", "housing_market", {houses: 32, hotels: 12});
        this.SetFreeParkingAmount(0);
        this.net.SetTableValue("misc", "ui_state", {type: "n/a"});
        this.net.SetTableValue("misc", "task_queue", {tasks: []});
        this.currentDecks = {
            chance: ShuffleArray([...CardDeck.chance]),
            communitychest: ShuffleArray([...CardDeck.communitychest]),
        }

        let go = findEntitiesByName("go")[0];
        if (!go) {
            print("Warning: GO isn't on the map, this will fail.");
            return;
        }

        for (let tile of Object.values(TilesObj)) {
            if (this.IsPurchasableTile(tile)) {
                this.propertyOwnership.SetValue(tile.id, {
                    houseCount: 0,
                    owner: -1,
                });
            }
        }
        if (flag("randomOwnership")) {
            this.RandomiseOwnershipForTesting();
            //this.net.SetTableValue("misc", "ui_state", {type: "trade"});
            //this.miscState.SetValue("trade", {initiator: 0, current: 0, participants: [], offers: [], status: TradeStateStatus.ModifyTrade, confirmations: {}});
        }
        this.net.SetTableValue("misc", "current_turn", {pID: 0, rolls: [], type: "transition"});
        
        this.status = "live";
        this.StartMatchClock();
        for (let [i, { key, connection }] of ShuffleArray([...this.roster.entries()])) {

            let hero = connection.player.pawn();

            if (hero) {
                connection.player.teleport(
                    vector.add(entityPosition(go)!.position, vector.at(180, i * 30 + 5, 0)),
                    {pitch: 0, yaw: 180, roll: 0}
                );
            } else {
                print("Why is there no hero?");
                print(connection, hero);
            }

            this.playerState.SetValue(i, {
                connection,
                key,
                pID: i,
                money: 1500,
                location: 0,
                jailed: 0,
                jailCards: [],
                alive: true,
                heroId: connection.player.pawn()?.hero ?? 0,
            });
        }

        if (flag("startAuction")) {
            this.StartRandomAuctionForTesting();
            return;
        }
        
        if (flag("autoGameEnd")) {
            const alivePlayers = Object.values(this.playerState.GetAllValues()).filter(p => p.alive);
            for (let player of alivePlayers) {
                if (player.pID == 0) continue;
                player.alive = false;
                player.money = 0;
                this.SavePlayer(player);
            }
            this.NextTurn();
            return;   
        }
        this.StartTurn();
    }
    // TEMP TEST: same setup as StartAuction, minus the landed turn check, on a random unowned property.
    private StartRandomAuctionForTesting(): void {
        const candidates = Object.values(TilesObj).filter(tile => this.IsPurchasableTile(tile) && this.propertyOwnership.GetValue(tile.id).owner === -1) as Array<PropertyDefinition|RailroadDefinition|UtilityDefinition>;
        if (candidates.length === 0) {
            print("TEST auction: no unowned properties, starting a normal turn");
            this.StartTurn();
            return;
        }
        const tile = candidates[Math.floor(Math.random() * candidates.length)];
        const starter = 0;
        print("TEST auction: auctioning", tile.id, "starting with player", starter);

        this.net.SetTableValue("misc", "current_turn", {type: "landed", pID: starter, rolls: [], property: tile.id});
        this.StartAuctionTask(tile.id, starter, []);
    }
    private RandomiseOwnershipForTesting(): void {
        const playerCount = this.roster.length;
        if (playerCount === 0) return;
        for (const tile of Object.values(TilesObj)) {
            if (!this.IsPurchasableTile(tile)) continue;
            // Leave about 25% of tiles unowned so the for-sale state shows up
            if (Math.random() < 0.25) {
                this.propertyOwnership.SetValue(tile.id, { houseCount: 0, owner: -1 });
                continue;
            }
            const owner = Math.floor(Math.random() * playerCount) as PlayerID;
            const roll = Math.random();
            let houseCount: -1|0|1|2|3|4|5 = 0 as const;
            if (tile.type === "property") {
                // 15% mortgaged, 35% plain owned, 40% with 1-4 houses, 10% with a hotel
                //if (roll < 0.5) houseCount = 4;
                //else houseCount = 5;
            } else {
                // Railroads and utilities can only be owned or mortgaged
                houseCount = roll < 0.2 ? -1 : 0;
            }
            this.propertyOwnership.SetValue(tile.id, { houseCount, owner });
        }
    }

    public GetCurrentPlayerState() {
        const turnState = this.net.GetTableValue("misc", "current_turn");
        const playerState = this.playerState.GetValue(turnState.pID);
        let out = {...playerState, turnState: {...turnState}};
        return out as ServerPlayerState & {turnState: TurnState};
    }

    /** Facts the in-match camera reads: turn stage, jail, and the big auction/trade menus. */
    public CameraCue() {
        const current = this.GetCurrentPlayerState();
        const ui = this.net.GetTableValue("misc", "ui_state") ?? { type: "n/a" };
        const head = this.GetQueueHead();
        return {
            pID: current.pID,
            location: current.location,
            jailed: current.jailed,
            turnType: current.turnState.type,
            menu: head?.type === "auction" || ui.type === "trade",
            goPassSeq: this.goPassSeq,
            freeParkingCollectSeq: this.freeParkingCollectSeq,
        };
    }

    /** False once the player went bankrupt or forfeited; undefined when they are not in this match. */
    public IsAlive(key: string): boolean | undefined {
        return Object.values(this.playerState.GetAllValues()).find(ps => ps.key === key)?.alive;
    }
    public SavePlayer(player: ServerPlayerState & {turnState?: TurnState}) {
        let newPlayer = {...player};
        delete newPlayer.turnState;
        this.playerState.SetValue(player.pID, newPlayer);
    }

    public GotoJail() {
        let current = this.GetCurrentPlayerState();

        this.activePuppet?.pause();
        this.activePuppet = undefined;
        current.connection.player.watchMovement(false);
        current.connection.player.teleport(vector.at(0,0,500), {pitch: 0, yaw: 0, roll: 0});
        this.net.SetTableValue("misc", "current_turn", {type: "endturn", pID: current.pID, rolls: current.turnState.rolls});
        current.jailed = 3;
        current.location = -1;
        this.SavePlayer(current);
    }
    /** Put any held Get Out of Jail Free cards back on the bottom of their decks. */
    private ReturnHeldJailCards(player: ServerPlayerState) {
        const held = player.jailCards ?? [];
        if (held.length === 0) {
            player.jailCards = [];
            return;
        }
        for (const deck of held) {
            this.currentDecks[deck].push({ type: "fuckjail", text: "card_fuckjail_text" });
        }
        player.jailCards = [];
    }
    public LeaveJail() {
        let current = this.GetCurrentPlayerState();
        let pos = GetBoardTileLocation(10);
        // TODO: Make teleport pretty
        this.activePuppet?.pause();
        this.activePuppet = undefined;
        current.connection.player.watchMovement(false);
        current.connection.player.teleport(vector.add(pos, vector.at(0,0,500)), {pitch: 0, yaw: 0, roll: 0});
        current.jailed = 0;
        current.location = 10;
        this.SavePlayer(current);
    }

    public StartTurn(preRolled = false) {
        let current = this.GetCurrentPlayerState();
        print("Turn Start ", current.pID);

        print(current.jailed);
        if (preRolled || current.jailed > 0) {
            let indicators: Partial<Record<Tiles, number>> = {};
            for (let i = 1; i <= 12; i++) {
                if (i % 2 === 1 && current.jailed > 1) continue;
                let indicatorSpot = (10 + i) % 40;
                indicators[TilesReverseLookup[indicatorSpot]] = i;
            }
            this.net.SetTableValue("misc", "current_turn", {type: "jailed", pID: current.pID, rolls: current.turnState.rolls, indicators, ...(preRolled ? {modifiers: {preRolled: true as const}} : {})});
        } else {
            let currentPos = current.connection.player.pawn()!.position;
            let currentAngles = current.connection.player.pawn()!.cameraAngles;
            let destPos = GetBoardTileLocation(current.location);
            this.activePuppet = new Puppet(current.connection.player, {
                stepTicks: 64,
                x: [currentPos.x, destPos.x],
                y: [currentPos.y, destPos.y],
                z: [currentPos.z, destPos.z],
                // TODO: Track and correct for yaw
                yaw: [currentAngles.yaw, currentAngles.yaw],
            });
            this.activePuppet.play();
    
            let indicators: Partial<Record<Tiles, number>> = {};
            for (let i = 1; i <= 12; i++) {
                let indicatorSpot = (current.location + i) % 40;
                indicators[TilesReverseLookup[indicatorSpot]] = i;
            }
            this.net.SetTableValue("misc", "current_turn", {type: "start", pID: current.pID, rolls: current.turnState.rolls, indicators});
        }
    }
    public RollDice(player: Player, args: string) {
        let current = this.GetCurrentPlayerState();
        print("Roll Dice", current.pID);
        DeepPrintTable(current);

        if (!this.CanActFor(player, current)) {return;}
        const { caps } = this.GetActionContext(current);
        if (!caps.roll) return;

        let dice1 = 1 + Math.floor(Math.random() * 6);
        let dice2 = 1 + Math.floor(Math.random() * 6);
        if (flag("tools") && args.length > 0) {
            [dice1,dice2] = args.split(" ").map(val => Number(val));
        }

        if (current.turnState.type === "landed") {
            // The utility card's extra roll (caps.roll is only on for that landing): rent is now 10x it (resolveLanding).
            const landed = current.turnState;
            this.net.SetTableValue("misc", "current_turn", {...landed, modifiers: {...landed.modifiers, auxRoll: {dice1, dice2}}});
            return;
        }
        current.turnState.rolls = [...current.turnState.rolls, {dice1,dice2}];

        // We are in jail and did NOT get doubles :(
        if (current.jailed > 0 && dice1 !== dice2) {
            current.jailed--;
            this.SavePlayer(current);
            if (current.jailed === 0) {
                this.net.SetTableValue("misc", "current_turn", current.turnState);
                this.StartTurn(true);
            } else {
                this.net.SetTableValue("misc", "current_turn", {type: "endturn", pID: current.pID, rolls: current.turnState.rolls});
            }
            return;
        } else if (current.jailed > 0) {
            this.LeaveJail();
            let oldRolls = current.turnState.rolls;
            current = this.GetCurrentPlayerState();
            current.turnState.rolls = oldRolls;
            // cheesy logic to make sure its not treated as a double later on
            current.turnState.rolls.push({dice1: 1, dice2: -1});
        }
        let turnState: TurnState = {
            pID: current.pID,
            type: "diceroll",
            rolls: current.turnState.rolls,
            dice1,
            dice2,
        }
        this.net.SetTableValue("misc", "current_turn", turnState);

        if (dice1 === dice2 && turnState.rolls.length >= 3) {
            this.GotoJail();
            return;
        } else {
            let futureLocation = (current.location + dice1 + dice2) % 40;
            print(current.location, dice1, dice2, futureLocation);
            this.SavePlayer(current);
            this.MoveForwardToLocation(futureLocation);
        }
    }
    public MoveBackwardToLocation(futureLocation: number) {
        if (futureLocation < 0) {
            futureLocation = 40 + futureLocation;
        }
        return this.MoveForwardToLocation(futureLocation, true);
    }
    public MoveForwardToLocation(futureLocation: number, backwards = false) {
        let current = this.GetCurrentPlayerState();

        if (current.location > futureLocation && !backwards) {
            print("We are spawning go??");
            let tile = findEntitiesByName("go")[0];
            const goPos = entityPosition(tile)!;
            // Corner card is 200×200 in entity local space (prop_dynamic, not world panel).
            const corner = 200;
            const corners = [
                vector.at(0, 0, 0),
                vector.at(corner, 0, 0),
                vector.at(corner, corner, 0),
                vector.at(0, corner, 0),
            ].map((local) => localToWorld(goPos.position, goPos.facing.yaw, local));
            this.goBounds = {
                minX: Math.min(...corners.map((c) => c.x)),
                maxX: Math.max(...corners.map((c) => c.x)),
                minY: Math.min(...corners.map((c) => c.y)),
                maxY: Math.max(...corners.map((c) => c.y)),
            };
            let pos = GetBoardTileLocation(0);
            this.goParticle = createParticle({
                resource: addonResources().goSquare,
                position: pos,
                point: {index: 0, position: pos},
            })
        }

        let prevPosition = GetBoardTileLocation(current.location);
        let positions = [];
        let angles = [];
        do {            
            const delta = backwards ? -1 : 1;
            current.location = (current.location + delta) % 40;
            const position = GetBoardTileLocation(current.location);
            positions.push(position);
            angles.push(vector.yawToward(prevPosition, position));
            prevPosition = position;
        } while (current.location !== futureLocation);
        if (this.activePuppet) {
            this.activePuppet.pause();
        }
        let currentPos = current.connection.player.pawn()!.position;
        let currentAngles = current.connection.player.pawn()!.cameraAngles;
        this.activePuppet = new Puppet(current.connection.player, {
            stepTicks: 10,
            x: [currentPos.x, ...positions.map(pos => pos.x)],
            y: [currentPos.y, ...positions.map(pos => pos.y)],
            z: [currentPos.z, ...positions.map(pos => pos.z)],
            yaw: [currentAngles.yaw, ...angles],
        });
        console.log(this.activePuppet.track);
        this.activePuppet.play();
        this.SavePlayer(current);
        this.destPos = positions[positions.length - 1];
        this.destParticle = createParticle({
            resource: addonResources().destRing,
            position: positions[positions.length - 1],
            point: {index: 11, position: positions[positions.length - 1]},
        });
        current.connection.player.watchMovement(true);
    }
    public FoundHeroForGold() {
        let current = this.GetCurrentPlayerState();
        current.money += 200;
        this.goPassSeq++;
        this.SavePlayer(current);
    }
    public FoundHero() {
        let current = this.GetCurrentPlayerState();
        let property = TilesReverseLookup[current.location];
        let tile = TilesObj[property];
        const turn = current.turnState;
        // Move-scoped modifiers come only from a card move (moving); a dice move starts with none.
        const teleport = turn.type === "moving" ? turn.modifiers?.teleport : undefined;
        print("Found hero", current.pID, property, turn.type, teleport ? teleport.category : "");
        if (this.IsPurchasableTile(tile)) {
            const landed: LandedState = { pID: current.pID, type: "landed", rolls: turn.rolls, property: tile.id };
            if (teleport) landed.modifiers = { teleport };
            const outcome = this.LandingOf(landed);
            print("Landed", tile.id, JSON.stringify(outcome));
            if (outcome.kind === "free") {
                // Own / mortgaged title: nothing to decide, so the landing resolves straight to end turn.
                this.net.SetTableValue("misc", "current_turn", {type: "endturn", pID: current.pID, rolls: turn.rolls});
            } else {
                this.net.SetTableValue("misc", "current_turn", landed);
            }
        } else if (tile.type === "tax") {
            // Income / Luxury Tax: landed, resolving to rent owed to the bank (resolveLanding).
            this.net.SetTableValue("misc", "current_turn", {pID: current.pID, type: "landed", rolls: turn.rolls, property: tile.id});
        } else if (tile.id === "freeparking") {
            this.CollectFreeParking(current);
            this.SavePlayer(current);
            this.net.SetTableValue("misc", "current_turn", {type: "endturn", pID: current.pID, rolls: turn.rolls});
        } else if (tile.type === "card") {
            this.net.SetTableValue("misc", "current_turn", {type: "card_prompt", pID: current.pID, rolls: turn.rolls, deck: tile.deck});
        } else if (tile.id === "gotojail") {
            this.GotoJail();
        } else {
            this.SavePlayer(current);
            this.net.SetTableValue("misc", "current_turn", {type: "endturn", pID: current.pID, rolls: turn.rolls});
        }
    }

    public EndTurn(player: Player, args: string) {
        let current = this.GetCurrentPlayerState();
        print("End Turn", current.pID);

        if (!this.CanActFor(player, current)) {return;}
        const { caps } = this.GetActionContext(current);
        if (!caps.endTurn) return;

        let endturn = true;
        if (current.jailed === 0 && current.turnState.rolls.length > 0 && current.turnState.rolls.length < 3) {
            let diceRolls = current.turnState.rolls[current.turnState.rolls.length - 1];
            if (diceRolls.dice1 === diceRolls.dice2) {
                print("End turn bypassed by doubles?");
                endturn = false;
            }
        }
        if (endturn) {
            if (current.jailed === 0) {
                
                let currentTile = findEntitiesByName(TilesReverseLookup[current.location])[0];
                if (!currentTile) {
                    print(`Unable to find entity for tile ${TilesReverseLookup[current.location]} on location ${current.location}`);
                    return;
                }
                let offsetVector: Vector;
                if (current.location < 10) {
                    offsetVector = vector.at(50, 50, 0);
                } else if (current.location < 20) {
                    offsetVector = vector.at(50, -50, 0);
                } else if (current.location < 30) {
                    offsetVector = vector.at(-50, -50, 0);
                } else {
                    offsetVector = vector.at(-50, 50, 0);
                }
                let currentPos = current.connection.player.pawn()!.position;
                let currentAngles = current.connection.player.pawn()!.cameraAngles;
                let destPos = vector.add(entityPosition(currentTile)!.position, offsetVector);
                // TODO: Gracefully cleanup without deleting bots
                if (this.activePuppet) {
                    this.activePuppet.pause();
                }
                this.activePuppet = new Puppet(current.connection.player, {
                    stepTicks: 32,
                    x: [currentPos.x, destPos.x],
                    y: [currentPos.y, destPos.y],
                    z: [currentPos.z, destPos.z],
                    // TODO: Track and correct for yaw
                    yaw: [currentAngles.yaw, currentAngles.yaw],
                });
                this.activePuppet.play();
            }
            this.NextTurn();
        } else {
            let indicators: Partial<Record<Tiles, number>> = {};
            print(TilesReverseLookup);
            DeepPrintTable(TilesReverseLookup);
            for (let i = 1; i <= 12; i++) {
                let indicatorSpot = (current.location + i) % 40;
                indicators[TilesReverseLookup[indicatorSpot]] = i;
            }
            this.net.SetTableValue("misc", "current_turn", {type: "start", pID: current.pID, rolls: current.turnState.rolls, indicators});
        }
    }
    private Finish(winner: ServerPlayerState | undefined) {
        if (this.status !== "live") return;
        this.status = "postgame";
        this.ClearMatchClock();
        let heroData = winner ? heroes.find(hero => hero.id === winner.heroId) : undefined;
        this.net.SetTableValue("misc", "current_turn", { pID: winner?.pID ?? -1, rolls: [], type: "postgame", winner_hero: heroData?.name ?? ""});
        this.net.SetTableValue("misc", "ui_state", { type: "n/a" });
        const timed = this.matchClockDuration > 0;
        const ownership = this.propertyOwnership.GetAllValues();
        this.result = {
            matchId: this.matchId,
            winnerKey: winner?.key,
            winnerHero: heroData?.name,
            placements: Object.values(this.playerState.GetAllValues())
                .map(ps => ({
                    key: ps.key, pID: ps.pID, name: ps.connection.name, heroId: ps.heroId, money: ps.money, alive: ps.alive,
                    ...(timed ? { netWorth: playerNetWorth(ps, ownership) } : {}),
                }))
                .sort((a, b) => timed
                    ? compareTimedStanding(
                        { alive: a.alive, netWorth: a.netWorth ?? 0, money: a.money, pID: a.pID },
                        { alive: b.alive, netWorth: b.netWorth ?? 0, money: b.money, pID: b.pID },
                    )
                    : Number(b.alive) - Number(a.alive) || b.money - a.money),
        };
        this.CleanupWorld();
        this.hooks.onPostgame(this, this.result);
    }

    /** After the clock, the richest living player wins. Untimed matches never call this. */
    private FinishByNetWorth(): void {
        const ownership = this.propertyOwnership.GetAllValues();
        const ranked = Object.values(this.playerState.GetAllValues())
            .map(ps => ({ ps, netWorth: playerNetWorth(ps, ownership) }))
            .sort((a, b) => compareTimedStanding(
                { alive: a.ps.alive, netWorth: a.netWorth, money: a.ps.money, pID: a.ps.pID },
                { alive: b.ps.alive, netWorth: b.netWorth, money: b.ps.money, pID: b.ps.pID },
            ));
        const winner = ranked.find(entry => entry.ps.alive)?.ps;
        print("Match clock: finishing by net worth", winner ? `${winner.pID}:${playerNetWorth(winner, ownership)}` : "none");
        this.Finish(winner);
    }

    /**
     * Removes everything this match put in the world: building props, the go and destination
     * particles and the active puppet. Runs as soon as postgame starts, so the board is clean
     * for pregame and the next match while stragglers still look at this match's podium.
     */
    public CleanupWorld() {
        for (const entry of Object.values(this.propMap)) {
            for (const key of Object.keys(entry) as (keyof PropMapEntry)[]) {
                entry[key]?.remove();
                entry[key] = undefined;
            }
        }
        this.goParticle?.remove();
        this.goParticle = undefined;
        this.goBounds = undefined;
        this.freeParkingVisual.clear();
        this.destParticle?.remove();
        this.destParticle = undefined;
        this.destPos = undefined;
        const puppet = this.activePuppet;
        this.activePuppet = undefined;
        if (puppet) {
            // Puppet.stop() also removes a bot (see modlock kit/puppet.ts), so only pause a bot's puppet.
            if (puppet.player.connection()?.bot) puppet.pause();
            else puppet.stop();
            puppet.player.watchMovement(false);
        }
    }

    /** Last player mapped to this match has gone: drop the tables. Safe to call more than once. */
    public Dispose() {
        if (this.status === "disposed") return;
        this.ClearMatchClock();
        this.CleanupWorld();
        this.net.Clear();
        this.status = "disposed";
    }

    /**
     * A player left the server mid-match (seat ended, not just away). Their estate goes back to
     * the bank, they are marked out, and the turn moves on if it was theirs.
     */
    public ForfeitPlayer(key: string) {
        if (this.status !== "live") return;
        const state = Object.values(this.playerState.GetAllValues()).find(ps => ps.key === key);
        if (!state || !state.alive) return;
        const official = this.net.GetTableValue("misc", "current_turn");
        const debtor = { ...state, turnState: official };
        const disposition = this.BankruptcyDispositionOf(debtor.pID);
        print("Forfeit", debtor.pID, key, "disposition", JSON.stringify(disposition));
        this.ApplyBankruptcyDisposition(debtor, disposition);
    }

    private ApplyBankruptcyDisposition(
        debtor: ServerPlayerState & { turnState: TurnState },
        disposition = this.BankruptcyDispositionOf(debtor.pID),
    ): void {
        if (disposition.kind === "player") {
            this.BankruptToPlayer(debtor, disposition.creditor);
            return;
        }
        if (disposition.kind === "everyone") {
            this.BankruptToEveryone(debtor);
            return;
        }
        this.BankruptToTheBank(debtor);
    }

    /**
     * Where a bankruptcy's estate goes (Bankrupt button or mid-match leave).
     * A player creditor (paused rent / pay_debt) wins over a bank 10% mortgage_decision in front.
     * Chairman (money_lose_others) goes to every other alive player via BankruptToEveryone.
     * No debt, or a debt only to the bank, goes to the bank.
     */
    private BankruptcyDispositionOf(debtor: PlayerID):
        | { kind: "player"; creditor: PlayerID }
        | { kind: "everyone" }
        | { kind: "bank" } {
        const official = this.net.GetTableValue("misc", "current_turn");
        const players = Object.values(this.playerState.GetAllValues());
        const q = getTaskQueue(this.net);

        for (const task of q.tasks) {
            if (task.type === "pay_debt" && task.actor === debtor && task.creditor >= 0) {
                const creditorState = this.playerState.GetValue(task.creditor);
                if (creditorState?.alive) {
                    return { kind: "player", creditor: task.creditor };
                }
            }
        }

        const isTurnPayer = official?.pID === debtor;
        if (isTurnPayer && official) {
            const turnDebt = getDebt(official, players, this.propertyOwnership.GetAllValues());
            if (turnDebt?.reason === "chairman") {
                return { kind: "everyone" };
            }
            if (turnDebt && turnDebt.creditor >= 0) {
                const creditorState = this.playerState.GetValue(turnDebt.creditor);
                if (creditorState?.alive) {
                    return { kind: "player", creditor: turnDebt.creditor };
                }
            }
            if (turnDebt) {
                return { kind: "bank" };
            }
        }

        for (const task of q.tasks) {
            if (task.type === "mortgage_decision" && task.actor === debtor) {
                return { kind: "bank" };
            }
        }
        return { kind: "bank" };
    }

    private IsQueueBusy(): boolean {
        return !isQueueEmpty(getTaskQueue(this.net));
    }

    private DefaultQueueResume(): QueueResume {
        const turn = this.net.GetTableValue("misc", "current_turn");
        return { mode: "restore", turn };
    }

    private ApplyQueueResume(resume: QueueResume | undefined): void {
        if (!resume) {
            return;
        }
        const alive = Object.values(this.playerState.GetAllValues()).filter(ps => ps.alive);
        if (alive.length <= 1) {
            this.NextTurn();
            return;
        }
        if (resume.mode === "restore") {
            const player = this.playerState.GetValue(resume.turn.pID);
            if (player?.alive) {
                const turn = resume.turn;
                // A restored landed turn (a title or a tax tile) needs nothing: its outcome is derived from the current owner.
                // A move whose landing already ran while the queue was up (or never ran) is resolved again
                // from where the hero stands, so its modifiers (moving) still apply.
                if ((turn.type === "moving" || turn.type === "diceroll") && !this.destPos) {
                    this.net.SetTableValue("misc", "current_turn", turn);
                    if (player.location >= 0 && (turn.type !== "moving" || turn.destination === player.location)) {
                        print("Resume", turn.type + ": landing again at", player.location);
                        this.FoundHero();
                    } else {
                        print("Resume", turn.type + ": hero is not on the destination, ending the turn", player.location);
                        this.net.SetTableValue("misc", "current_turn", { type: "endturn", pID: turn.pID, rolls: turn.rolls });
                    }
                    return;
                }
                this.net.SetTableValue("misc", "current_turn", turn);
                return;
            }
            this.NextTurn();
            return;
        }
        if (resume.mode === "finish_birthday") {
            this.FinishBirthdayCollection(resume.birthdayPlayer, resume.rolls);
            return;
        }
        this.NextTurn();
    }

    /** After Acknowledge of Birthday: enqueue pay_debt only for others who cannot yet afford the gift. */
    private BeginBirthdayCollection(current: ServerPlayerState & { turnState: TurnState }, amount: number): void {
        const tasks: PayDebtTask[] = [];
        let pID = this.NextAliveAfter(current.pID);
        const first = pID;
        while (pID !== undefined && pID !== current.pID) {
            const other = this.playerState.GetValue(pID);
            if (other && other.alive && other.money < amount) {
                tasks.push({
                    id: newTaskId(),
                    type: "pay_debt",
                    actor: other.pID,
                    amount,
                    creditor: current.pID,
                    reason: "birthday",
                });
            }
            pID = this.NextAliveAfter(pID);
            if (pID === first) {
                break;
            }
        }
        if (tasks.length === 0) {
            print("BeginBirthdayCollection: everyone can already pay, collecting now");
            this.FinishBirthdayCollection(current.pID, current.turnState.rolls);
            return;
        }
        const resume: QueueResume = {
            mode: "finish_birthday",
            birthdayPlayer: current.pID,
            rolls: current.turnState.rolls,
        };
        for (const task of tasks) {
            enqueueTask(this.net, task, resume);
        }
        const q = getTaskQueue(this.net);
        print(
            "BeginBirthdayCollection",
            "birthday", current.pID,
            "amount", amount,
            "tasks", tasks.map((t) => t.actor).join(","),
            "resume", q.resume?.mode ?? "(none)",
        );
    }

    /** Take $10 from every other player still alive and credit the birthday player, then write endturn. */
    private FinishBirthdayCollection(birthdayPlayer: PlayerID, rolls: Array<{dice1: number, dice2: number}>): void {
        const player = this.playerState.GetValue(birthdayPlayer);
        if (!player || !player.alive) {
            print("FinishBirthdayCollection: birthday player is out, skip collection");
            this.NextTurn();
            return;
        }
        const amount = 10;
        let paid = 0;
        for (const other of Object.values(this.playerState.GetAllValues())) {
            if (other.pID === birthdayPlayer || !other.alive) {
                continue;
            }
            other.money -= amount;
            this.SavePlayer(other);
            paid++;
        }
        player.money += amount * paid;
        this.SavePlayer(player);
        this.net.SetTableValue("misc", "current_turn", {
            type: "endturn",
            pID: birthdayPlayer,
            rolls,
        });
        print("FinishBirthdayCollection", "birthday", birthdayPlayer, "paidBy", paid, "gained", amount * paid, "cash", player.money);
    }

    /** If the birthday player is out before collection, drop leftover birthday debts and skip the gift. */
    private DropBirthdayCollectionIfCreditorDead(pID: PlayerID): void {
        const q = getTaskQueue(this.net);
        if (!q.resume || q.resume.mode !== "finish_birthday" || q.resume.birthdayPlayer !== pID) {
            return;
        }
        const removed = removeBirthdayPayDebts(this.net);
        const next = getTaskQueue(this.net);
        if (next.tasks.length === 0) {
            clearTaskQueue(this.net);
        }
        print(
            "DropBirthdayCollectionIfCreditorDead",
            pID,
            "dropped", removed.map((t) => t.id).join(",") || "(none)",
            "remaining", getTaskQueue(this.net).tasks.length,
        );
    }

    private BoardIndexOf(property: PurchasableTiles): number {
        const tile = TilesObj[property];
        return tile && "index" in tile ? tile.index : 0;
    }
    private EnqueueMortgageDecisions(actor: PlayerID, properties: PurchasableTiles[], source: "trade" | "bankruptcy", resume: QueueResume): void {
        const unique: PurchasableTiles[] = [];
        for (const property of properties) {
            if (unique.indexOf(property) < 0) {
                unique.push(property);
            }
        }
        unique.sort((a, b) => this.BoardIndexOf(a) - this.BoardIndexOf(b));
        for (const property of unique) {
            enqueueTask(this.net, {
                id: newTaskId(),
                type: "mortgage_decision",
                actor,
                property,
                source,
            }, resume);
        }
        print("EnqueueMortgageDecisions", actor, source, unique.join(","), "count", unique.length);
    }

    /** After a finalized trade, enqueue Keep/Unmortgage decisions for mortgaged titles that changed hands, in board-index order. */
    private EnqueueMortgageDecisionsFromTrade(tradeState: TradeState): void {
        const received: Array<{ actor: PlayerID; property: PurchasableTiles }> = [];
        const seen: PurchasableTiles[] = [];
        for (const offer of tradeState.offers) {
            if (offer.type !== "property") {
                continue;
            }
            const state = this.propertyOwnership.GetValue(offer.property);
            if (!state || state.owner !== offer.to || state.houseCount !== -1) {
                continue;
            }
            if (seen.indexOf(offer.property) >= 0) {
                continue;
            }
            seen.push(offer.property);
            received.push({ actor: offer.to, property: offer.property });
        }
        if (received.length === 0) {
            print("EnqueueMortgageDecisionsFromTrade: no mortgaged titles changed hands");
            return;
        }
        received.sort((a, b) => this.BoardIndexOf(a.property) - this.BoardIndexOf(b.property));
        const tasks: MortgageDecisionTask[] = received.map((entry) => ({
            id: newTaskId(),
            type: "mortgage_decision",
            actor: entry.actor,
            property: entry.property,
            source: "trade",
        }));
        unshiftTasks(this.net, tasks, this.DefaultQueueResume());
        const q = getTaskQueue(this.net);
        print(
            "EnqueueMortgageDecisionsFromTrade",
            received.map((e) => `${e.property}->${e.actor}`).join(","),
            "count", tasks.length,
            "resume", q.resume?.mode ?? "(none)",
            "tasks", JSON.stringify(q.tasks),
        );
    }
    /** Keep (10%) or Unmortgage (110%) the head mortgage_decision. Keep leaves the title mortgaged. */
    public MortgageChoice(player: Player, args: string): void {
        const current = this.GetCurrentPlayerState();
        if (!this.CanActFor(player, current)) return;

        const { task, actor } = this.GetActionContext(current);
        if (!task || task.type !== "mortgage_decision") return;

        const parts = (args ?? "").trim().split(" ").filter(part => part !== "");
        const property = parts[0] as PurchasableTiles;
        const choice = parts[1];

        if (property !== task.property) return;
        if (choice !== "keep" && choice !== "unmortgage") return;

        const tile = TilesObj[property];
        if (!this.IsPurchasableTile(tile)) return;

        const propertyState = this.propertyOwnership.GetValue(property);
        if (!propertyState || propertyState.owner !== actor.pID) return;
        if (propertyState.houseCount !== -1) return;

        const mortgage = tile.purchasePrice / 2;
        const cost = choice === "keep"
            ? Math.round(mortgage * 0.10)
            : Math.round(mortgage * 1.10);
        
        if (actor.money < cost) {
            toast(actor.connection.player, "#monopolis_broke");
            return;
        }
        actor.money -= cost;
        // Keep is the 10% fee. Unmortgage pays the mortgage back plus that same 10%; only the fee could be a pot payment.
        const interest = choice === "keep" ? cost : cost - mortgage;
        this.BankTook(interest, "mortgage_fee");
        if (choice === "unmortgage") {
            propertyState.houseCount = 0;
            this.propertyOwnership.SetValue(property, propertyState);
        }
        this.SavePlayer(actor);
        print("MortgageChoice", choice, property, "cost", cost, "cash", actor.money, "houseCount", propertyState.houseCount);
        this.CompleteQueueTask();
    }

    /** Pay (complete) the head pay_debt task when the actor can afford it. Birthday does not deduct. */
    public PayQueueTask(player: Player, _args: string): void {
        const current = this.GetCurrentPlayerState();
        if (!this.CanActFor(player, current)) { return; }
        const { caps, debt, task, actor } = this.GetActionContext(current);
        if (!task || task.type !== "pay_debt") { return; }
        if (!caps.pay || !debt) {
            if (debt) {
                toast(actor.connection.player, "#monopolis_broke");
            }
            return;
        }
        this.CompleteQueueTask();
    }
    private CompleteQueueTask(): void {
        const { completed, queue, drained, resume } = completeHeadTask(this.net);
        if (!completed) {
            print("task queue is already empty");
            return;
        }
        print("Completed task", completed.id, completed.type, "remaining", queue.tasks.length);
        if (drained) {
            this.ApplyQueueResume(resume);
            print("Queue drained, resume applied", resume?.mode ?? "none");
        } else {
            this.MaybeStartHeadAuction();
        }
    }

    public NextTurn() {
        if (this.IsQueueBusy()) {
            print("NextTurn skipped: task queue is not empty");
            return;
        }
        const uiState = this.net.GetTableValue("misc", "ui_state");
        if (uiState?.type === "bankrupt_confirm") {
            this.net.SetTableValue("misc", "ui_state", { type: "n/a" });
        }
        let currentTurn = this.net.GetTableValue("misc", "current_turn");
        let playerStates = Object.values(this.playerState.GetAllValues()).filter(player => player.alive);
        print("Have we won yet?", playerStates.length);
        if (playerStates.length <= 1) {
            print("Win?");
            this.Finish(playerStates[0]);
            return;
        }
        if (this.matchClockExpired) {
            this.FinishByNetWorth();
            return;
        }
        let nextIndex = currentTurn.pID as number;
        let nextPlayer: PlayerState;
        do {
            nextIndex = (nextIndex + 1) % Object.keys(this.playerState.GetAllValues()).length;
            nextPlayer = this.playerState.GetValue(nextIndex);
            print(nextPlayer.pID, nextPlayer.alive);
        } while (!nextPlayer.alive);
        let savedTurn: TurnState = { pID: nextPlayer.pID, rolls: [], type: "transition"};
        DeepPrintTable(savedTurn);
        this.net.SetTableValue("misc", "current_turn", savedTurn);
        this.StartTurn();
    }

    /** Pot the HUD and the debug snapshot read. `shown` is the soul pile actually in the world. */
    public FreeParkingView(): { amount: number; shown: boolean; label: number | null } {
        return {
            amount: this.ruleOn("freeParking") ? this.FreeParkingAmount() : 0,
            shown: this.freeParkingVisual.shown,
            label: this.freeParkingVisual.labelValue,
        };
    }
    /** Empty the pot and clear the pile. */
    public ClearFreeParking(): void {
        this.SetFreeParkingAmount(0);
    }
    /** A bank payment. Taxes, card fees, repairs, and the jail fine grow the pot; mortgage interest is recorded and skipped. */
    private BankTook(amount: number, source: FreeParkingSource): void {
        const pot = this.FreeParkingAmount();
        const next = nextFreeParkingPot(pot, source, amount, this.ruleOn("freeParking"));
        if (next === pot) return;
        print("FreeParking", source, "+", amount, "pot", next);
        this.SetFreeParkingAmount(next);
    }
    /** Landed on Free Parking. Pays the whole pot and plays the native soul-pickup collect burst. An empty pot is a no-op: no $0 payout, toast, or burst. */
    private CollectFreeParking(player: ServerPlayerState): void {
        const taken = takeFreeParkingPot(this.FreeParkingAmount(), this.ruleOn("freeParking"));
        if (taken.payout <= 0) return;
        this.freeParkingVisual.collect();
        this.freeParkingCollectSeq++;
        player.money += taken.payout;
        print("FreeParking", player.pID, "collected", taken.payout);
        toast(player.connection.player, `Free Parking pays ${taken.payout}`, 8);
        this.SetFreeParkingAmount(taken.pot);
    }
    /** Hide the pile when the rule is off or the pot is empty, and refresh the pill when the pot changes. */
    private SyncFreeParkingGate(): void {
        const enabled = this.ruleOn("freeParking");
        const published = this.net.GetTableValue("misc", "free_parking");
        const amount = enabled ? (published?.amount ?? 0) : 0;
        if (!enabled && (published?.amount ?? 0) !== 0) {
            this.SetFreeParkingAmount(0);
            return;
        }
        if (this.freeParkingVisual.stale(amount) || !published || published.amount !== amount || published.shown !== this.freeParkingVisual.shown) {
            this.SetFreeParkingAmount(amount);
        }
    }
    private TradesLocked(): boolean {
        return this.matchClockExpired;
    }

    private MatchTimerSeconds(): number {
        const timers = exclusiveMatchTimers(this.ruleOn("shortTimer"), this.ruleOn("suddenDeath"));
        return matchTimerSeconds(timers.shortTimer, timers.suddenDeath);
    }

    private MatchClockRule(): MatchClockState["rule"] {
        const timers = exclusiveMatchTimers(this.ruleOn("shortTimer"), this.ruleOn("suddenDeath"));
        if (timers.shortTimer) return "shortTimer";
        if (timers.suddenDeath) return "suddenDeath";
        return "";
    }

    /** Publish the clock once. Clients count down from deadlineMs; the server does not tick. */
    private PublishMatchClock(): void {
        const active = this.matchClockDuration > 0;
        this.net.SetTableValue("misc", "match_clock", {
            active,
            deadlineMs: active ? this.matchClockDeadlineMs : 0,
            duration: this.matchClockDuration,
            expired: this.matchClockExpired,
            tradesLocked: this.TradesLocked(),
            run: this.matchClockRun,
            rule: this.matchClockRule,
        });
    }

    public MatchClockView(): MatchClockState {
        return this.net.GetTableValue("misc", "match_clock") ?? {
            active: false, deadlineMs: 0, duration: 0, expired: false, tradesLocked: false, run: 0, rule: "",
        };
    }

    private StartMatchClock(): void {
        const seconds = this.MatchTimerSeconds();
        this.matchClockRule = this.MatchClockRule();
        if (seconds <= 0) {
            this.matchClockDuration = 0;
            this.PublishMatchClock();
            return;
        }
        this.ArmMatchClock(seconds);
    }

    private ArmMatchClock(seconds: number): void {
        this.ClearMatchClockTimer();
        this.matchClockDuration = seconds;
        this.matchClockDeadlineMs = Date.now() + seconds * 1000;
        this.matchClockExpired = false;
        this.matchClockRun += 1;
        this.PublishMatchClock();
        this.matchClockTimer = after(seconds, () => this.OnMatchClockExpired());
        print("Match clock armed", seconds, "s", this.matchClockRule, "run", this.matchClockRun);
    }

    /** Debug/test: remaining time becomes `seconds`. Starts a Short Timer clock if none is running. */
    public ShortenMatchClock(seconds: number): void {
        if (this.status !== "live") return;
        if (!Number.isFinite(seconds) || seconds < 0) return;
        if (this.matchClockDuration <= 0) {
            this.matchClockRule = "shortTimer";
        }
        this.ArmMatchClock(seconds);
    }

    private OnMatchClockExpired(): void {
        this.matchClockTimer = undefined;
        if (this.status !== "live") return;
        this.matchClockExpired = true;
        this.matchClockDeadlineMs = Date.now();
        if (this.net.GetTableValue("misc", "ui_state")?.type === "trade") {
            this.net.SetTableValue("misc", "ui_state", { type: "n/a" });
        }
        this.PublishMatchClock();
        print("Match clock expired; trades locked, finish this turn");
        for (const ps of Object.values(this.playerState.GetAllValues())) {
            toast(ps.connection.player, "Time's up. Finish this turn.", 8);
        }
    }

    private ClearMatchClockTimer(): void {
        this.matchClockTimer?.cancel();
        this.matchClockTimer = undefined;
    }

    private ClearMatchClock(): void {
        this.ClearMatchClockTimer();
    }

    private PushPendingPaid(player: ServerPlayerState, kind: "house" | "hotel", amount: number): void {
        const paid = player.pendingPaid ?? { houses: [], hotels: [] };
        if (kind === "house") paid.houses = [...paid.houses, amount];
        else paid.hotels = [...paid.hotels, amount];
        player.pendingPaid = paid;
    }

    private ShiftPendingPaid(player: ServerPlayerState, kind: "house" | "hotel"): void {
        const paid = player.pendingPaid;
        if (!paid) return;
        if (kind === "house") paid.houses = paid.houses.slice(1);
        else paid.hotels = paid.hotels.slice(1);
        if (paid.houses.length === 0 && paid.hotels.length === 0) delete player.pendingPaid;
        else player.pendingPaid = paid;
    }

    /** `misc.free_parking.amount` is the pot. Visuals follow that value. */
    private FreeParkingAmount(): number {
        return this.net.GetTableValue("misc", "free_parking")?.amount ?? 0;
    }
    private SetFreeParkingAmount(amount: number): void {
        this.freeParkingVisual.sync(amount);
        // `shown` follows the pile that actually spawned, so a failed particle does not claim the pot is on the tile.
        this.net.SetTableValue("misc", "free_parking", { amount, shown: this.freeParkingVisual.shown });
    }
}

/**
 * The in-match game commands (the HUD's buttons). main.ts registers each as a console command that
 * reaches the sender's live match; the probe (tests/probe.ts) dispatches the same lines directly.
 */
export const gameCommands: Record<string, (game: GameMode, player: Player, args: string) => void> = {
    monopolis_endturn: (game, player, args) => game.EndTurn(player, args),
    monopolis_requestdiceroll: (game, player, args) => game.RollDice(player, args),
    monopolis_requestpurchase: (game, player, args) => game.PurchaseProperty(player, args),
    monopolis_requestrenovation: (game, player, args) => game.ApplyRenovation(player, args),
    monopolis_requestpayrent: (game, player, args) => game.PayRent(player, args),
    monopolis_taskpay: (game, player, args) => game.PayQueueTask(player, args),
    monopolis_mortgagechoice: (game, player, args) => game.MortgageChoice(player, args),
    monopolis_usejailcard: (game, player, args) => game.UseJailCard(player, args),
    monopolis_requestauction: (game, player, args) => game.StartAuction(player, args),
    monopolis_requestcard: (game, player, args) => game.DrawCard(player, args),
    monopolis_acknowledgecard: (game, player, args) => game.AcknowledgeCard(player, args),
    monopolis_auctionbid: (game, player, args) => game.AuctionBid(player, args),
    monopolis_auctionwithdraw: (game, player, args) => game.AuctionWithdraw(player, args),
    monopolis_requestbankrupt: (game, player, args) => game.Bankrupt(player, args),
    monopolis_cancelbankrupt: (game, player, args) => game.CancelBankrupt(player, args),
    monopolis_requesttrade: (game, player, args) => game.StartTrade(player, args),
    monopolis_trade: (game, player, args) => game.TradeEvent(player, args),
};

export function GetBoardTileLocation(tileId: number): Vector {
    let tile = findEntitiesByName(TilesReverseLookup[tileId])[0];
    if (!tile) {
        throw new Error("Tile not found");
    }
    const pos = entityPosition(tile)!;
    const isCorner = tileId % 10 === 0;
    const middleOffset = isCorner ? vector.at(100, 100, 0) : vector.at(62.5, 100, 0);
    return localToWorld(pos.position, pos.facing.yaw, middleOffset);
}

function ShuffleArray<T>(array: T[]): T[] {
    let currentIndex = array.length
    let randomIndex: number;

    // While there remain elements to shuffle...
    while (currentIndex != 0) {
  
      // Pick a remaining element...
      randomIndex = Math.floor(Math.random() * currentIndex);
      currentIndex--;
  
      // And swap it with the current element.
      [array[currentIndex], array[randomIndex]] = [
        array[randomIndex], array[currentIndex]];
    }
  
    return array;
}
