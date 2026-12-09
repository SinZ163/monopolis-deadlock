import { after, Connection, createEntity, createModel, createParticle, entityPosition, findEntitiesByName, findHero, FrameEvent, heroes, killEntity, MovementSample, pawns, Player, readField, toast, Vector, vector, WorldObject } from "modlock";
import { Puppet } from "modlock/kit";
import { CustomNetTables, ServerPlayerState } from "./CustomNetTables";
import LocalNetTables from "./LocalNetTables";
import { clearTaskQueue, completeHeadTask, enqueueTask, getTaskQueue, insertTasksAt, isQueueEmpty, newTaskId, removeActorTasks, removeBirthdayPayDebts, setQueueResume, unshiftTasks } from "./taskQueue";
import { flag } from "./flags";

import "../src/common/common";

const DeepPrintTable = console.log;
const print = console.log;
function tostring(num: number) {
    return num.toFixed(0);
}

declare global {
    interface CDOTAGameRules {
        Addon: GameMode;
    }
}

const CardDeck: Record<Deck, CardAction[]> = {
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
const { TilesObj, TradeStateStatus, getDebt, allowedActions, getColourGroupInfo, isRepairsCardResult, resolveLanding } = globalThis.MonopolisCommon;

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
    placements: { key: string; pID: PlayerID; name: string; heroId: number; money: number; alive: boolean }[];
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
    OnDebugCommand(player: Player, arg: string): void {
      if (!flag("tools")) {
        return;
      }
      let args = arg.split(" ");
      console.log("Debug", args);
      if (args[0] === "money") {
        let pID = Number(args[1]);
        let value = Number(args[2]);
        let playerState = this.playerState.GetValue(tostring(pID));
        playerState.money = value;
        console.log(`Setting player ${pID} gold to ${value}`)
        this.SavePlayer(playerState);
        return;
      }
      if (args[0] === "draw") {
        const deck = args[1];
        const which = args[2] ?? "repairs";
        if (deck !== "chance" && deck !== "communitychest") {
          console.log("Usage: monopolis_debug draw <chance|communitychest> [repairs|fuckjail|jail|card text]");
          return;
        }
        const jailFreeAlias = which === "fuckjail" || which === "getoutofjail" || which === "jailfree" || which === "goojf";
        const birthdayAlias = which.toLowerCase() === "birthday";
        const matches = (card: CardAction) => (
            card.type === which
            || (jailFreeAlias && card.type === "fuckjail")
            || (birthdayAlias && card.type === "money_gain_others")
            || card.text === which
            || card.text === `CHANCE_${which}`
            || card.text === `COMMUNITYCHEST_${which}`
        );
        const index = this.currentDecks[deck].findIndex(matches);
        if (index < 0) {
          const holder = Object.values(this.playerState.GetAllValues()).find(ps =>
            (ps.jailCards ?? []).includes(deck) && matches({ type: "fuckjail", text: "card_fuckjail_text" })
          );
          if (holder) {
            console.log("Get Out of Jail Free from", deck, "is held by player", holder.pID);
            return;
          }
        }
        let card = index >= 0
            ? this.currentDecks[deck].splice(index, 1)[0]
            : CardDeck[deck].find(matches);
        if (!card) {
          console.log("No matching card in", deck, which);
          return;
        }
        this.currentDecks[deck].unshift(card);
        let current = this.GetCurrentPlayerState();
        const canForce = current.turnState.type === "card_prompt"
            || current.turnState.type === "start"
            || current.turnState.type === "endturn";
        if (canForce) {
          if (current.turnState.type !== "card_prompt" || current.turnState.deck !== deck) {
            this.net.SetTableValue("misc", "current_turn", {
              type: "card_prompt",
              pID: current.pID,
              rolls: current.turnState.rolls,
              deck,
            });
          }
          this.DrawCard(player, "");
          current = this.GetCurrentPlayerState();
          if (isRepairsCardResult(current.turnState)) {
            console.log("Drew repairs", current.turnState.repairs);
          } else {
            console.log("Drew", current.turnState.type === "card_result" ? current.turnState.card : current.turnState.type);
          }
        } else {
          console.log("Queued", card.text, "on", deck, "- current turn is", current.turnState.type);
        }
        return;
      }
      if (args[0] === "jail") {
        const current = this.GetCurrentPlayerState();
        const pID = args[1] !== undefined && args[1] !== "" ? Number(args[1]) : current.pID;
        if (!Number.isFinite(pID)) {
          console.log("Usage: monopolis_debug jail [pID] [turns]");
          return;
        }
        const jailTurns = args[2] !== undefined && args[2] !== "" ? Number(args[2]) : 3;
        if (!Number.isFinite(jailTurns)) {
          console.log("Usage: monopolis_debug jail [pID] [turns]");
          return;
        }
        if (pID === current.pID) {
          this.GotoJail();
          if (jailTurns !== 3) {
            const jailedNow = this.GetCurrentPlayerState();
            jailedNow.jailed = jailTurns;
            this.SavePlayer(jailedNow);
          }
          this.StartTurn();
          console.log("Jailed current player", pID);
          return;
        }
        const target = this.playerState.GetValue(tostring(pID));
        if (!target || !target.alive) {
          console.log("No alive player", pID);
          return;
        }
        target.connection.player.watchMovement(false);
        target.connection.player.teleport(vector.at(0, 0, 500), {pitch: 0, yaw: 0, roll: 0});
        target.jailed = jailTurns;
        target.location = -1;
        this.SavePlayer(target);
        console.log("Jailed player", pID, "(will prompt on their next turn)");
        return;
      }
      if (args[0] === "own") {
        this.OnDebugOwn(args.slice(1));
        return;
      }
      if (args[0] === "tradedmortgage") {
        this.OnDebugTradedMortgage(args.slice(1));
        return;
      }
      if (args[0] === "bankruptbank") {
        this.OnDebugBankruptBank(args.slice(1));
        return;
      }
      if (args[0] === "bankruptplayer") {
        this.OnDebugBankruptPlayer(args.slice(1));
        return;
      }
      if (args[0] === "forfeit") {
        this.OnDebugForfeit(args.slice(1));
        return;
      }
      if (args[0] === "caps") {
        // Same getDebt / allowedActions the HUD runs (common.ts), evaluated for the turn player.
        const turnPlayer = this.GetCurrentPlayerState();
        const { debt, caps, task } = this.GetActionContext(turnPlayer);
        const landing = turnPlayer.turnState.type === "landed" ? this.LandingOf(turnPlayer.turnState) : null;
        print("caps", JSON.stringify({ turn: turnPlayer.turnState.type, pID: turnPlayer.pID, money: turnPlayer.money, debt: debt ?? null, landing, modifiers: turnPlayer.turnState.modifiers ?? null, task: task?.type ?? null, caps }));
        return;
      }
      if (args[0] === "owe") {
        this.OnDebugOwe(args.slice(1));
        return;
      }
      if (args[0] === "queue") {
        this.OnDebugQueue(player, args.slice(1));
        return;
      }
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
    public activePuppet: Puppet | undefined;

    public readonly net = new CustomNetTables();
    private propMap: Record<Tiles, PropMapEntry> = makePropMap();
    public status: MatchStatus = "created";
    public result: MatchResult | undefined;

    constructor(
        public readonly matchId: number,
        public readonly roster: readonly RosterEntry[],
        private readonly hooks: MatchHooks,
    ) {
        this.propertyOwnership = new LocalNetTables(this.net, "property_ownership");
        this.playerState = new LocalNetTables(this.net, "player_state");
        this.miscState = new LocalNetTables(this.net, "misc");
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
        const playerState = this.playerState.GetValue(tostring(actorId));
        if (!playerState) {
            return current;
        }
        return { ...playerState, turnState: current.turnState };
    }
    /** True when `player` may act for the current actor (task actor / bidder, or the turn player if the queue is empty), or the tools flag is on. Not for auction bidders or trade participants, which have their own checks. */
    private CanActFor(player: Player, turnPlayer: { connection: { player: Player }, pID: PlayerID }): boolean {
        const actorId = this.GetActorId(turnPlayer.pID);
        if (actorId !== turnPlayer.pID) {
            const actor = this.playerState.GetValue(tostring(actorId));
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
        });
        return { ui, players, debt, caps, actor, task };
    }
    TradeEvent(player: Player, args: string): void {
        const event = JSON.parse(args) as MonopolisTradeEvent;
        let uiState = this.net.GetTableValue("misc", "ui_state");

        if (uiState.type !== "trade") return;
        let tradeState = this.miscState.GetValue("trade");
        let currentTrader = this.playerState.GetValue(tradeState.current.toFixed(0));
        let participantSet = new Set(tradeState.participants);
        if (tradeState.status === TradeStateStatus.ModifyTrade) {
            if (!flag("tools") && player.slot !== currentTrader.connection.player.slot) {return;}
            if (event.type === "add_property") {
                let propertyState = this.propertyOwnership.GetValue(event.property);
                // Only allow it going from the intended owner
                if (event.from !== propertyState.owner) return;
                if (event.from === event.to) return;
                let fromPlayer = this.playerState.GetValue(event.from.toFixed(0));
                let toPlayer = this.playerState.GetValue(event.to.toFixed(0));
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
                let fromPlayer = this.playerState.GetValue(event.from.toFixed(0));
                if (event.from === event.to) return;
                let toPlayer = this.playerState.GetValue(event.to.toFixed(0));
                if (!toPlayer.alive || !fromPlayer.alive) {
                    toast(currentTrader.connection.player, "#monpolis_trade_dead");
                    return;
                }
                if (fromPlayer.money + (tradeState.deltaMoney[event.from] ?? 0) < event.money) {
                    toast(currentTrader.connection.player, "#monopolis_trade_broke");
                    return;
                };
                tradeState.offers.push({type: "money", from: event.from, to: event.to, money: event.money});
                participantSet.add(event.from);
                participantSet.add(event.to);
                tradeState.deltaMoney[event.from] = (tradeState.deltaMoney[event.from] ?? 0) - event.money;
                tradeState.deltaMoney[event.to] = (tradeState.deltaMoney[event.to] ?? 0) + event.money;
            } else if (event.type === "remove_money") {
                let moneyOfferId = tradeState.offers.findIndex(offer => offer.type === "money" && offer.from === event.from && offer.to === event.to && offer.money === event.money);
                if (moneyOfferId > -1) {
                    let offer = tradeState.offers[moneyOfferId] as MoneyTradeOffer;
                    tradeState.deltaMoney[event.from] = (tradeState.deltaMoney[event.from] ?? 0) + offer.money;
                    tradeState.deltaMoney[event.to] = (tradeState.deltaMoney[event.to] ?? 0) - offer.money;
                    tradeState.offers.splice(moneyOfferId, 1);
                    participantSet = new Set(tradeState.offers.flatMap(offer => [offer.from, offer.to]));
                }
            } else if (event.type === "add_jailcard") {
                if (event.from === event.to) return;
                if (event.deck !== "chance" && event.deck !== "communitychest") return;
                let fromPlayer = this.playerState.GetValue(event.from.toFixed(0));
                let toPlayer = this.playerState.GetValue(event.to.toFixed(0));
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
                // TODO(house-rules): If a "tradeMustCoverDebt" house rule is enabled, check
                // getDebt(current.turnState, players) here (and before applying offers) and reject
                // trades that leave an in-debt turn player below debt.amount after tradeState.deltaMoney.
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
            // Test hack, confirm button (not accept) marks every participant as accepted
            if (flag("tradeAutoConfirm") && event.type === "confirm") {
                for (let participant of participantSet) {
                    tradeState.confirmations[participant] = true;
                }
            } else if (event.type === "accept") {
                tradeState.confirmations[localPlayer.pID] = true;
            }
            else if (event.type === "reject") {
                tradeState.confirmations[localPlayer.pID] = false;
                after(3, () => {
                    this.net.SetTableValue("misc", "ui_state", {type: "n/a"});
                });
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
                            let playerFromState = this.playerState.GetValue(offer.from.toFixed(0));
                            let playerToState = this.playerState.GetValue(offer.to.toFixed(0));
                            playerFromState.money -= offer.money;
                            playerToState.money += offer.money;
                            this.SavePlayer(playerFromState);
                            this.SavePlayer(playerToState);
                        } else if (offer.type === "jailcard") {
                            let playerFromState = this.playerState.GetValue(offer.from.toFixed(0));
                            let playerToState = this.playerState.GetValue(offer.to.toFixed(0));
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
        if (!caps.trade) return;

        const actor = this.GetActorPlayerState(current);
        this.net.SetTableValue("misc", "ui_state", {type: "trade"});
        this.miscState.SetValue("trade", {initiator: actor.pID, current: actor.pID, participants: [], offers: [], status: TradeStateStatus.ModifyTrade, confirmations: {}, deltaMoney: {}});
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
            const topState = this.playerState.GetValue(tostring(top.pID));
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
        print("Auction finalized", auctionState.property, result.type, result.type === "sold" ? `${result.pID}:${result.amount}` : "");
        after(3, () => {
            if (this.status !== "live") return;
            const liveHead = this.GetQueueHead();
            const live = this.net.GetTableValue("misc", "auction");
            // The match ended, the queue was rebuilt or another table opened in the meantime: nothing to apply.
            if (!liveHead || liveHead.id !== taskId || liveHead.type !== "auction" || !live || !live.result || live.serial !== serial) return;
            if (result.type === "sold") {
                const bidder = this.playerState.GetValue(tostring(result.pID));
                if (bidder && bidder.alive) {
                    bidder.money -= result.amount;
                    let property = this.propertyOwnership.GetValue(live.property);
                    property.owner = result.pID;
                    this.propertyOwnership.SetValue(live.property, property);
                    this.SavePlayer(bidder);
                } else {
                    print("Auction: winner", result.pID, "is gone, property stays unowned");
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
        const currentBidder = this.net.GetTableValue("player_state", auctionState.current_bidder.toFixed(0));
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
        let playerState = this.playerState.GetValue(tostring(auctionState.current_bidder));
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
            // A tax tile is rent owed to the bank: the money leaves the player and goes nowhere.
            const owner = this.playerState.GetValue(tostring(outcome.creditor));
            owner.money += outcome.amount;
            this.SavePlayer(owner);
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
        if (isBuy) {
            if (!caps.renovateBuy) {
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
            // If you want houses and aren't going to a hotel, needs to have houses in the market
            if (event.houseCount != 5 && delta > 0 && market.houses < delta) {
                toast(current.connection.player, "#monopolis_property_marketcrash");
                return;
            }
            // If you want a hotel, need a hotel in the market
            if (event.houseCount === 5 && delta > 0 && market.hotels < 1) {
                toast(current.connection.player, "#monopolis_property_marketcrash");
                return;
            }
            // If you are only removing the hotel and replacing with 4 houses, 4 houses need to be in the market
            if (delta === -1 && propertyState.houseCount === 5 && market.houses < 4) {
                toast(current.connection.player, "#monopolis_property_marketcrash");
                return;
            }
            // if you want a house/hotel and are poor, go away
            if (delta > 0 && current.money < tile.housePrice) {
                toast(current.connection.player, "#monopolis_property_broke");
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
            // Buy a hotel (hotels are on the market, delta must be 1 and can afford it)
            else if (event.houseCount === 5 && delta > 0) {
                propertyState.houseCount = 5;
                market.hotels -= 1;
                market.houses += 4;
                spawnBuilding(5);
                this.propMap[tile.id].house1?.remove();
                this.propMap[tile.id].house1 = undefined;
                this.propMap[tile.id].house2?.remove();
                this.propMap[tile.id].house2 = undefined;
                this.propMap[tile.id].house3?.remove();
                this.propMap[tile.id].house3 = undefined;
                this.propMap[tile.id].house4?.remove();
                this.propMap[tile.id].house4 = undefined;
                current.money -= tile.housePrice;
            }
            // Buy a house (cant be hotel, houses are on the market, delta must be 1 and can afford it)
            else if (event.houseCount > 0 && propertyState.houseCount !== -1 && delta > 0) {
                propertyState.houseCount += delta;
                market.houses -= delta;
                current.money -= tile.housePrice;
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
    private OpenAuctionTable(property: PurchasableTiles, firstBidder: PlayerID): void {
        const playerStates: Partial<Record<PlayerID, AuctionPlayerState>> = {};
        for (const player of Object.values(this.playerState.GetAllValues())) {
            playerStates[player.pID] = { hasWithdrawn: !player.alive };
        }
        const previous = this.net.GetTableValue("misc", "auction");
        this.net.SetTableValue("misc", "auction", {
            property,
            current_bid: 10,
            current_owner: -1,
            current_bidder: firstBidder,
            historical_bids: [],
            playerStates,
            first_bidder: firstBidder,
            serial: ((previous && previous.serial) || 0) + 1,
            log: [],
        });
    }
    /** Leave current_turn as-is (unowned), capture resume as endturn, enqueue the auction task, open the $10 bid table. */
    private StartAuctionTask(property: PurchasableTiles, firstBidder: PlayerID, rolls: Array<{dice1: number, dice2: number}>): void {
        this.OpenAuctionTable(property, firstBidder);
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

        const creditor = debt.creditor;
        if (creditor !== -1) {
            this.BankruptToPlayer(actor, creditor);
            return;
        }
        this.BankruptToTheBank(actor);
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
            const candidate = this.playerState.GetValue(tostring(index));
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
        this.OpenAuctionTable(head.property, head.firstBidder);
    }
    private CancelOpenTradeIfParticipant(pID: PlayerID): void {
        const ui = this.net.GetTableValue("misc", "ui_state");
        if (ui?.type !== "trade") {
            return;
        }
        const trade = this.miscState.GetValue("trade");
        if (!trade) {
            return;
        }
        const involved = trade.initiator === pID
            || trade.current === pID
            || (trade.participants ?? []).indexOf(pID) >= 0;
        if (!involved) {
            return;
        }
        this.net.SetTableValue("misc", "ui_state", { type: "n/a" });
        print("Cancelled open trade involving", pID);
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
     * Bank bankruptcy Buildings sell at half and go back to the market; cash is lost;
     * jail cards return to their decks; mortgages are cancelled; 
     * titles are auctioned clear in board-index order. NextTurn waits until the queue drains.
     */
    private BankruptToTheBank(debtor: ServerPlayerState & { turnState: TurnState }): void {
        const market = this.net.GetTableValue("misc", "housing_market");
        const titles: PurchasableTiles[] = [];
        let buildingsReturned = 0;
        for (const [id, state] of Object.entries(this.propertyOwnership.GetAllValues()) as [PurchasableTiles, PropertyOwnership][]) {
            if (state.owner !== debtor.pID) {
                continue;
            }
            const tile = TilesObj[id];
            if (tile && tile.type === "property" && state.houseCount > 0) {
                debtor.money += (tile.housePrice * state.houseCount) / 2;
                buildingsReturned += state.houseCount === 5 ? 1 : state.houseCount;
            }
            if (state.houseCount === 5) {
                market.hotels += 1;
            } else if (state.houseCount > 0) {
                market.houses += state.houseCount;
            }
            this.ClearOwnedTileProps(id);
            titles.push(id);
            this.propertyOwnership.SetValue(id, { owner: -1, houseCount: 0 });
        }
        this.net.SetTableValue("misc", "housing_market", market);
        const jailCards = [...(debtor.jailCards ?? [])];
        this.ReturnHeldJailCards(debtor);
        debtor.money = 0;
        debtor.alive = false;
        this.SavePlayer(debtor);
        this.net.SetTableValue("misc", "ui_state", { type: "n/a" });

        debtor.connection.player.kill();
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

        this.CancelOpenTradeIfParticipant(debtor.pID);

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
        titles.sort((a, b) => this.BoardIndexOf(a) - this.BoardIndexOf(b));
        print(
            "BankruptToTheBank",
            debtor.pID,
            "titles", titles.join(","),
            "buildingsReturned", buildingsReturned,
            "jailCards", jailCards.join(",") || "(none)",
            "cancelledTasks", cancelled.map((t) => t.id).join(",") || "(none)",
            "wasTurnPlayer", wasTurnPlayer,
        );

        const alive = Object.values(this.playerState.GetAllValues()).filter((ps) => ps.alive);
        if (alive.length <= 1) {
            clearTaskQueue(this.net);
            this.Finish(alive[0]);
            return;
        }

        const firstBidder = this.NextAliveAfter(debtor.pID);
        if (firstBidder === undefined) {
            clearTaskQueue(this.net);
            this.Finish(alive[0]);
            return;
        }

        const nextTurnResume: QueueResume = { mode: "next_turn", after: debtor.pID };
        const resumeIfEmpty = wasTurnPlayer ? nextTurnResume : this.DefaultQueueResume();

        if (titles.length === 0) {
            if (wasTurnPlayer) {
                if (this.IsQueueBusy()) {
                    setQueueResume(this.net, nextTurnResume);
                } else {
                    this.NextTurn();
                }
            } else if (!this.IsQueueBusy()) {
                // Last queued birthday debt may have just drained via bankruptcy (no titles).
                const leftover = getTaskQueue(this.net);
                const resume = leftover.resume;
                clearTaskQueue(this.net);
                this.ApplyQueueResume(resume);
            }
            if (wasCurrentBidder && liveAuction) {
                this.AdvanceAuctionTurn(liveAuction);
            }
            return;
        }

        const tasks: AuctionTask[] = titles.map((property) => ({
            id: newTaskId(),
            type: "auction",
            property,
            firstBidder,
        }));
        const head = this.GetQueueHead();
        const afterLiveAuction = !!head && head.type === "auction";
        if (afterLiveAuction) {
            insertTasksAt(this.net, 1, tasks, resumeIfEmpty);
        } else {
            unshiftTasks(this.net, tasks, resumeIfEmpty);
        }
        if (wasTurnPlayer) {
            setQueueResume(this.net, nextTurnResume);
        }

        if (wasCurrentBidder && liveAuction) {
            this.AdvanceAuctionTurn(liveAuction);
        } else if (!afterLiveAuction) {
            this.MaybeStartHeadAuction();
        }

        const q = getTaskQueue(this.net);
        print(
            "BankruptToTheBank queued",
            "firstBidder", firstBidder,
            "afterLiveAuction", afterLiveAuction,
            "resume", q.resume?.mode ?? "(none)",
            "tasks", JSON.stringify(q.tasks),
        );
    }

    private BankruptToPlayer(debtor: ServerPlayerState & { turnState: TurnState }, creditor: PlayerID): void {
        const creditorState = this.playerState.GetValue(tostring(creditor));
        if (!creditorState || !creditorState.alive || creditor === debtor.pID) {
            print("BankruptToPlayer: invalid creditor", creditor);
            return;
        }

        const market = this.net.GetTableValue("misc", "housing_market");
        const transferred: Array<[PurchasableTiles, PropertyOwnership]> = [];
        const mortgaged: PurchasableTiles[] = [];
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
            transferred.push([id, { owner: creditor, houseCount }]);
            if (houseCount === -1) {
                mortgaged.push(id);
            }
        }
        this.net.SetTableValue("misc", "housing_market", market);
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
        debtor.alive = false;
        this.SavePlayer(debtor);
        this.net.SetTableValue("misc", "ui_state", { type: "n/a" });

        const attacker = creditorState.connection.player.pawn()?.entity;
        const victim = debtor.connection.player.pawn()?.entity;
        if (attacker && victim) {
            killEntity({ attacker, victim });
        } else {
            debtor.connection.player.kill();
        }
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

        this.CancelOpenTradeIfParticipant(debtor.pID);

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
            "cancelledTasks", cancelled.map((t) => t.id).join(",") || "(none)",
            "wasTurnPlayer", wasTurnPlayer,
        );

        const alive = Object.values(this.playerState.GetAllValues()).filter((ps) => ps.alive);
        if (alive.length <= 1) {
            clearTaskQueue(this.net);
            this.Finish(alive[0]);
            return;
        }

        const nextTurnResume: QueueResume = { mode: "next_turn", after: debtor.pID };
        const resumeIfEmpty = wasTurnPlayer ? nextTurnResume : this.DefaultQueueResume();
        const head = this.GetQueueHead();
        const afterLiveAuction = !!head && head.type === "auction";

        if (mortgaged.length === 0) {
            if (wasTurnPlayer) {
                if (this.IsQueueBusy()) {
                    setQueueResume(this.net, nextTurnResume);
                } else {
                    this.NextTurn();
                }
            } else if (!this.IsQueueBusy()) {
                // Last queued birthday debt may have just drained via bankruptcy (no mortgaged titles).
                const leftover = getTaskQueue(this.net);
                const resume = leftover.resume;
                clearTaskQueue(this.net);
                this.ApplyQueueResume(resume);
            }
        } else {
            const tasks: MortgageDecisionTask[] = mortgaged.map((property) => ({
                id: newTaskId(),
                type: "mortgage_decision",
                actor: creditor,
                property,
                source: "bankruptcy",
            }));
            if (afterLiveAuction) {
                insertTasksAt(this.net, 1, tasks, resumeIfEmpty);
            } else {
                unshiftTasks(this.net, tasks, resumeIfEmpty);
            }
            if (wasTurnPlayer) {
                setQueueResume(this.net, nextTurnResume);
            }
        }

        if (wasCurrentBidder && liveAuction) {
            this.AdvanceAuctionTurn(liveAuction);
        }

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
            //this.miscState.SetValue("trade", {initiator: 0, current: 0, participants: [], offers: [], status: TradeStateStatus.ModifyTrade, confirmations: {}, deltaMoney: {}});
        }
        this.net.SetTableValue("misc", "current_turn", {pID: 0, rolls: [], type: "transition"});
        
        this.status = "live";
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

            this.playerState.SetValue(tostring(i), {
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

        
        if (flag("bankruptPlayer")) {
            const alivePlayers = Object.values(this.playerState.GetAllValues()).filter(p => p.alive);
            const victimId = (alivePlayers)[alivePlayers.length - 1].pID;
            if (alivePlayers.length >= 3 && victimId !== 0) {
                const victim = this.playerState.GetValue(tostring(victimId));
                victim.money = 0;
                victim.alive = false;
                this.SavePlayer(victim);
                print("TEST auction: marked player", victimId, "as bankrupt");
            } else {
                print("TEST auction: need 3+ alive players to fake a bankruptcy, skipping");
            }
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
        const playerState = this.playerState.GetValue(tostring(turnState.pID));
        let out = {...playerState, turnState: {...turnState}};
        return out as ServerPlayerState & {turnState: TurnState};
    }

    /** False once the player went bankrupt or forfeited; undefined when they are not in this match. */
    public IsAlive(key: string): boolean | undefined {
        return Object.values(this.playerState.GetAllValues()).find(ps => ps.key === key)?.alive;
    }
    public SavePlayer(player: ServerPlayerState & {turnState?: TurnState}) {
        let newPlayer = {...player};
        delete newPlayer.turnState;
        this.playerState.SetValue(tostring(player.pID), newPlayer);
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
            const goWidth = readField(tile, "CPointClientUIWorldPanel", "m_flWidth", "float32") as number;
            const goHeight = readField(tile, "CPointClientUIWorldPanel", "m_flHeight", "float32") as number;
            let pos = GetBoardTileLocation(0);
            this.goBounds = {minX: goPos.position.x, minY: goPos.position.y, maxX: goPos.position.x + goWidth, maxY: goPos.position.y + goHeight };
            this.goParticle = createParticle({
                resource: "particles/{addon}/go-square.vpcf",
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
            resource: "particles/{addon}/dest-ring.vpcf",
            position: positions[positions.length - 1],
            point: {index: 11, position: positions[positions.length - 1]},
        });
        current.connection.player.watchMovement(true);
    }
    public FoundHeroForGold() {
        let current = this.GetCurrentPlayerState();
        current.money += 200;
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
        let heroData = winner ? heroes.find(hero => hero.id === winner.heroId) : undefined;
        this.net.SetTableValue("misc", "current_turn", { pID: winner?.pID ?? -1, rolls: [], type: "postgame", winner_hero: heroData?.name ?? ""});
        this.net.SetTableValue("misc", "ui_state", { type: "n/a" });
        this.result = {
            matchId: this.matchId,
            winnerKey: winner?.key,
            winnerHero: heroData?.name,
            placements: Object.values(this.playerState.GetAllValues())
                .map(ps => ({ key: ps.key, pID: ps.pID, name: ps.connection.name, heroId: ps.heroId, money: ps.money, alive: ps.alive }))
                .sort((a, b) => Number(b.alive) - Number(a.alive) || b.money - a.money),
        };
        this.CleanupWorld();
        this.hooks.onPostgame(this, this.result);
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
        const creditor = this.ForfeitCreditorOf(debtor.pID);
        print("Forfeit", debtor.pID, key, "creditor", creditor);
        if (creditor !== -1) {
            this.BankruptToPlayer(debtor, creditor);
            return;
        }
        this.BankruptToTheBank(debtor);
    }

    /**
     * Outstanding debt for a mid-match leave. A player creditor wins over a bank 10%; 
     * no debt, or a debt only to the bank, goes to the bank.
     */
    private ForfeitCreditorOf(leaver: PlayerID): PlayerID {
        const official = this.net.GetTableValue("misc", "current_turn");
        const players = Object.values(this.playerState.GetAllValues());
        const q = getTaskQueue(this.net);

        for (const task of q.tasks) {
            if (task.type === "pay_debt" && task.actor === leaver && task.creditor >= 0) {
                const creditorState = this.playerState.GetValue(tostring(task.creditor));
                if (creditorState?.alive) {
                    return task.creditor;
                }
            }
        }

        const isTurnPayer = official?.pID === leaver;
        if (isTurnPayer && official) {
            const turnDebt = getDebt(official, players, this.propertyOwnership.GetAllValues());
            if (turnDebt && turnDebt.creditor >= 0) {
                const creditorState = this.playerState.GetValue(tostring(turnDebt.creditor));
                if (creditorState?.alive) {
                    return turnDebt.creditor;
                }
            }
            if (turnDebt) {
                return -1;
            }
        }

        for (const task of q.tasks) {
            if (task.type === "mortgage_decision" && task.actor === leaver) {
                return -1;
            }
        }
        return -1;
    }

    /** Tools: forfeit a player with no confirm modal. Usage: monopolis_debug forfeit [pID] */
    private OnDebugForfeit(args: string[]): void {
        const current = this.GetCurrentPlayerState();
        const raw = args[0];
        const pID = raw !== undefined && raw !== "" ? Number(raw) : current.pID;
        if (!Number.isFinite(pID)) {
            print("Usage: monopolis_debug forfeit [pID]");
            return;
        }
        const target = this.playerState.GetValue(tostring(pID));
        if (!target || !target.alive) {
            print("forfeit: no alive player", pID);
            return;
        }
        this.ForfeitPlayer(target.key);
    }

    /**
     * Tools: put a player on a landed turn owing rent to another player, or to the bank on a tax tile, so
     * forfeit / bankrupt can be tested against a player or bank debt. Usage: monopolis_debug owe <debtor> <creditor|-1|bank> [price] [property]
     */
    private OnDebugOwe(args: string[]): void {
        const debtorID = Number(args[0]);
        const creditorToken = args[1];
        if (!Number.isFinite(debtorID) || creditorToken === undefined) {
            print("Usage: monopolis_debug owe <debtor> <creditor|-1|bank> [price] [property]");
            return;
        }
        const creditor = (creditorToken === "bank" || creditorToken === "-1") ? -1 : Number(creditorToken);
        if (creditor !== -1 && !Number.isFinite(creditor)) {
            print("Usage: monopolis_debug owe <debtor> <creditor|-1|bank> [price] [property]");
            return;
        }
        const price = args[2] !== undefined && args[2] !== "" ? Number(args[2]) : 50;
        const property = (args[3] && args[3] !== "" ? args[3] : (creditor === -1 ? "tax1" : "brown1")) as PricedTiles;
        // The creditor is derived from the tile: a title is owed to its owner, a tax tile to the bank.
        const propertyTile = TilesObj[property];
        if (!propertyTile) {
            print("owe: unknown property", property);
            return;
        }
        if (creditor === -1 && propertyTile.type !== "tax") {
            print("owe: a bank debt needs a tax tile (e.g. tax1), got", property);
            return;
        }
        if (creditor !== -1 && !this.IsPurchasableTile(propertyTile)) {
            print("owe: a player debt needs a title, got", property);
            return;
        }
        const debtor = this.playerState.GetValue(tostring(debtorID));
        if (!debtor || !debtor.alive) {
            print("owe: no alive debtor", debtorID);
            return;
        }
        if (creditor !== -1) {
            const creditorState = this.playerState.GetValue(tostring(creditor));
            if (!creditorState?.alive) {
                print("owe: no alive creditor", creditor);
                return;
            }
        }
        const official = this.net.GetTableValue("misc", "current_turn");
        if (creditor === -1) {
            // A bank debt is a landing on a tax tile; the price arg overrides the tile's cost (debug only).
            const landed: LandedState = {
                type: "landed",
                pID: debtor.pID,
                rolls: official?.rolls ?? [],
                property: property as TaxTiles,
                modifiers: { debugBankDebt: { amount: price } },
            };
            this.net.SetTableValue("misc", "current_turn", landed);
            print("owe", "debtor", debtor.pID, "creditor", creditor, "price", price, "property", property, "landing", JSON.stringify(this.LandingOf(landed)));
            return;
        }
        // Make the creditor the owner; the rent is derived from the title (price is ignored for a player debt).
        this.propertyOwnership.SetValue(property as PurchasableTiles, { owner: creditor as PlayerID, houseCount: 0 });
        const landed: LandedState = { type: "landed", pID: debtor.pID, rolls: official?.rolls ?? [], property: property as PurchasableTiles };
        this.net.SetTableValue("misc", "current_turn", landed);
        print("owe", "debtor", debtor.pID, "creditor", creditor, "property", property, "landing", JSON.stringify(this.LandingOf(landed)), "(price arg ignored for a player debt)");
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
            const player = this.playerState.GetValue(tostring(resume.turn.pID));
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
            const other = this.playerState.GetValue(tostring(pID));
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
        const player = this.playerState.GetValue(tostring(birthdayPlayer));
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
        if (choice === "unmortgage") {
            propertyState.houseCount = 0;
            this.propertyOwnership.SetValue(property, propertyState);
        }
        this.SavePlayer(actor);
        print("MortgageChoice", choice, property, "cost", cost, "cash", actor.money, "houseCount", propertyState.houseCount);
        this.CompleteQueueTask();
    }
    private OnDebugOwn(args: string[]): void {
        const pID = Number(args[0]);
        const tileId = args[1] as PurchasableTiles;
        if (!Number.isFinite(pID) || !this.IsPurchasableTile(TilesObj[tileId])) {
            print("Usage: monopolis_debug own <pID> <tile> [mortgaged|houses <n>]");
            return;
        }
        let houseCount: -1 | 0 | 1 | 2 | 3 | 4 | 5 = 0;
        if (args[2] === "mortgaged") {
            houseCount = -1;
        } else if (args[2] === "houses") {
            const n = Number(args[3]);
            if (n === -1 || n === 0 || n === 1 || n === 2 || n === 3 || n === 4 || n === 5) {
                houseCount = n;
            } else {
                print("Usage: monopolis_debug own <pID> <tile> [mortgaged|houses <n>]");
                return;
            }
        }
        this.propertyOwnership.SetValue(tileId, { owner: pID as PlayerID, houseCount });
        print("own", pID, tileId, houseCount);
    }
    private OnDebugTradedMortgage(args: string[]): void {
        const from = Number(args[0]);
        const to = Number(args[1]);
        const tiles = args.slice(2).filter((id): id is PurchasableTiles => this.IsPurchasableTile(TilesObj[id as PurchasableTiles]));
        if (!Number.isFinite(from) || !Number.isFinite(to) || tiles.length === 0) {
            print("Usage: monopolis_debug tradedmortgage <from> <to> <tile> [tile...]");
            return;
        }
        const dest = this.playerState.GetValue(tostring(to));
        if (!dest || !dest.alive) {
            print("No alive player", to);
            return;
        }
        for (const id of tiles) {
            this.propertyOwnership.SetValue(id, { owner: to as PlayerID, houseCount: -1 });
        }
        this.EnqueueMortgageDecisions(to as PlayerID, tiles, "trade", this.DefaultQueueResume());
        const q = getTaskQueue(this.net);
        print("tradedmortgage", from, to, tiles.join(","), "tasks", JSON.stringify(q.tasks), "resume", q.resume?.mode ?? "(none)");
    }
    /**
     * Put `pID` (default: official turn player) in an unaffordable bank tax debt,
     * with a known mix of mortgaged, vacant, and built titles plus a jail card,
     * ready for the confirm-bankrupt click.
     */
    private OnDebugBankruptBank(args: string[]): void {
        const current = this.GetCurrentPlayerState();
        const pID = args[0] !== undefined && args[0] !== "" ? Number(args[0]) : current.pID;
        if (!Number.isFinite(pID)) {
            print("Usage: monopolis_debug bankruptbank [pID]");
            return;
        }
        const target = this.playerState.GetValue(tostring(pID));
        if (!target || !target.alive) {
            print("No alive player", pID);
            return;
        }
        const grants: Array<[PurchasableTiles, -1 | 0 | 2]> = [
            ["magenta1", 2],
            ["brown1", -1],
            ["railroad1", 0],
        ];
        for (const [id] of grants) {
            if (!this.IsPurchasableTile(TilesObj[id])) {
                print("bankruptbank: missing tile", id);
                return;
            }
        }
        const desired = new Set(grants.map(([id]) => id));
        const market = this.net.GetTableValue("misc", "housing_market");
        const returnBuildings = (id: PurchasableTiles, state: PropertyOwnership) => {
            if (state.houseCount === 5) {
                market.hotels += 1;
            } else if (state.houseCount > 0) {
                market.houses += state.houseCount;
            }
            this.ClearOwnedTileProps(id);
        };
        for (const [id, state] of Object.entries(this.propertyOwnership.GetAllValues()) as [PurchasableTiles, PropertyOwnership][]) {
            if (state.owner === target.pID || desired.has(id)) {
                returnBuildings(id, state);
                if (!desired.has(id)) {
                    this.propertyOwnership.SetValue(id, { owner: -1, houseCount: 0 });
                }
            }
        }
        for (const [id, houseCount] of grants) {
            if (houseCount > 0) {
                market.houses = Math.max(0, market.houses - houseCount);
            }
            this.propertyOwnership.SetValue(id, { owner: target.pID, houseCount });
        }
        this.net.SetTableValue("misc", "housing_market", market);

        const held = [...(target.jailCards ?? [])];
        let grantedDeck: Deck | undefined;
        if (held.indexOf("chance") >= 0) {
            grantedDeck = "chance";
        } else if (held.indexOf("communitychest") >= 0) {
            grantedDeck = "communitychest";
        } else {
            for (const deck of ["chance", "communitychest"] as Deck[]) {
                const index = this.currentDecks[deck].findIndex((card) => card.type === "fuckjail");
                if (index >= 0) {
                    this.currentDecks[deck].splice(index, 1);
                    grantedDeck = deck;
                    break;
                }
            }
            if (!grantedDeck) {
                grantedDeck = "chance";
            }
            target.jailCards = [...held, grantedDeck];
        }

        target.money = 0;
        this.SavePlayer(target);

        const tax = TilesObj["tax1"];
        const taxCost = tax && tax.type === "tax" ? tax.cost : 200;
        this.net.SetTableValue("misc", "current_turn", {
            pID: target.pID,
            type: "landed",
            rolls: current.turnState.rolls,
            property: "tax1",
            // Debug-only override: a 9999 bank debt instead of the tile's cost.
            modifiers: { debugBankDebt: { amount: 9999 } },
        });
        print(
            "bankruptbank",
            target.pID,
            "taxCost", taxCost,
            "price", 9999,
            "titles magenta1 houses 2, brown1 mortgaged, railroad1 vacant",
            "jailCard", grantedDeck,
            "market", JSON.stringify(market),
        );
    }

    /**
     * Put `debtor` in an unaffordable debt to `creditor`, with a known mix of
     * mortgaged, vacant, and built titles plus a jail card, ready for the
     * confirm-bankrupt click.
     */
    private OnDebugBankruptPlayer(args: string[]): void {
        const current = this.GetCurrentPlayerState();
        const debtorId = Number(args[0]);
        const creditorId = Number(args[1]);
        if (!Number.isFinite(debtorId) || !Number.isFinite(creditorId)) {
            print("Usage: monopolis_debug bankruptplayer <debtor> <creditor>");
            return;
        }
        if (debtorId === creditorId) {
            print("bankruptplayer: debtor and creditor must differ");
            return;
        }
        const target = this.playerState.GetValue(tostring(debtorId));
        const creditorState = this.playerState.GetValue(tostring(creditorId));
        if (!target || !target.alive) {
            print("No alive debtor", debtorId);
            return;
        }
        if (!creditorState || !creditorState.alive) {
            print("No alive creditor", creditorId);
            return;
        }
        const grants: Array<[PurchasableTiles, -1 | 0 | 2]> = [
            ["brown1", -1],
            ["brown2", -1],
            ["railroad1", 0],
            ["magenta1", 2],
        ];
        const creditorGrant: PurchasableTiles = "teal1";
        for (const [id] of grants) {
            if (!this.IsPurchasableTile(TilesObj[id])) {
                print("bankruptplayer: missing tile", id);
                return;
            }
        }
        if (!this.IsPurchasableTile(TilesObj[creditorGrant])) {
            print("bankruptplayer: missing tile", creditorGrant);
            return;
        }
        const desired = new Set(grants.map(([id]) => id));
        desired.add(creditorGrant);
        const market = this.net.GetTableValue("misc", "housing_market");
        const returnBuildings = (_id: PurchasableTiles, state: PropertyOwnership) => {
            if (state.houseCount === 5) {
                market.hotels += 1;
            } else if (state.houseCount > 0) {
                market.houses += state.houseCount;
            }
            this.ClearOwnedTileProps(_id);
        };
        for (const [id, state] of Object.entries(this.propertyOwnership.GetAllValues()) as [PurchasableTiles, PropertyOwnership][]) {
            if (state.owner === target.pID || state.owner === creditorState.pID || desired.has(id)) {
                returnBuildings(id, state);
                if (!desired.has(id)) {
                    this.propertyOwnership.SetValue(id, { owner: -1, houseCount: 0 });
                }
            }
        }
        for (const [id, houseCount] of grants) {
            if (houseCount > 0) {
                market.houses = Math.max(0, market.houses - houseCount);
            }
            this.propertyOwnership.SetValue(id, { owner: target.pID, houseCount });
        }
        this.propertyOwnership.SetValue(creditorGrant, { owner: creditorState.pID, houseCount: 0 });
        this.net.SetTableValue("misc", "housing_market", market);

        const held = [...(target.jailCards ?? [])];
        let grantedDeck: Deck | undefined;
        if (held.indexOf("chance") >= 0) {
            grantedDeck = "chance";
        } else if (held.indexOf("communitychest") >= 0) {
            grantedDeck = "communitychest";
        } else {
            for (const deck of ["chance", "communitychest"] as Deck[]) {
                const index = this.currentDecks[deck].findIndex((card) => card.type === "fuckjail");
                if (index >= 0) {
                    this.currentDecks[deck].splice(index, 1);
                    grantedDeck = deck;
                    break;
                }
            }
            if (!grantedDeck) {
                grantedDeck = "chance";
            }
            target.jailCards = [...held, grantedDeck];
        }

        // Below the title's rent (teal1: 6), so the derived debt is unaffordable.
        target.money = 5;
        this.SavePlayer(target);

        this.net.SetTableValue("misc", "ui_state", { type: "n/a" });
        this.net.SetTableValue("misc", "current_turn", {
            pID: target.pID,
            type: "landed",
            rolls: current.turnState.rolls,
            property: creditorGrant,
        });
        print(
            "bankruptplayer",
            "debtor", target.pID,
            "creditor", creditorState.pID,
            "money", 5,
            "titles brown1 mortgaged, brown2 mortgaged, railroad1 vacant, magenta1 houses 2",
            "creditorTitle", creditorGrant,
            "jailCard", grantedDeck,
            "expectedBuildingCash", 100,
            "expectedCashToCreditor", 105,
            "market", JSON.stringify(market),
        );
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

    private ParseResumeArg(token: string | undefined, fallback: QueueResume, currentPID: PlayerID, rolls: Array<{dice1: number, dice2: number}>): QueueResume {
        if (!token) {
            return fallback;
        }
        if (token === "restore") {
            return fallback;
        }
        if (token === "endturn") {
            return { mode: "restore", turn: { type: "endturn", pID: currentPID, rolls } };
        }
        if (token === "next_turn") {
            return { mode: "next_turn", after: currentPID };
        }
        if (token === "finish_birthday") {
            return { mode: "finish_birthday", birthdayPlayer: currentPID, rolls };
        }
        return fallback;
    }

    private ParseDebugQueueTask(args: string[], currentPID: PlayerID): { task: QueueTask; rest: string[] } | undefined {
        const kind = args[0];
        if (kind === "auction") {
            const property = (args[1] ?? "brown1") as PurchasableTiles;
            if (!this.IsPurchasableTile(TilesObj[property])) {
                print("Usage: monopolis_debug queue enqueue auction [property] [firstBidder] [restore|endturn|next_turn|finish_birthday]");
                print("Unknown or non-purchasable property", property);
                return undefined;
            }
            let i = 2;
            let firstBidder = currentPID;
            if (args[i] !== undefined && args[i] !== "" && Number.isFinite(Number(args[i]))) {
                firstBidder = Number(args[i]);
                i += 1;
            }
            return {
                task: { id: newTaskId(), type: "auction", property, firstBidder },
                rest: args.slice(i),
            };
        }
        if (kind === "mortgage") {
            const property = (args[1] ?? "brown1") as PurchasableTiles;
            if (!this.IsPurchasableTile(TilesObj[property])) {
                print("Usage: monopolis_debug queue enqueue mortgage [property] [actor] [trade|bankruptcy] [restore|endturn|next_turn|finish_birthday]");
                print("Unknown or non-purchasable property", property);
                return undefined;
            }
            let i = 2;
            let actor = currentPID;
            if (args[i] !== undefined && args[i] !== "" && Number.isFinite(Number(args[i]))) {
                actor = Number(args[i]);
                i += 1;
            }
            let source: "trade" | "bankruptcy" = "trade";
            if (args[i] === "trade") {
                source = "trade";
                i += 1;
            } else if (args[i] === "bankruptcy") {
                source = "bankruptcy";
                i += 1;
            }
            return {
                task: { id: newTaskId(), type: "mortgage_decision", actor, property, source },
                rest: args.slice(i),
            };
        }
        if (kind === "pay_debt") {
            let i = 1;
            let actor = currentPID;
            if (args[i] !== undefined && args[i] !== "" && Number.isFinite(Number(args[i]))) {
                actor = Number(args[i]);
                i += 1;
            }
            let amount = 10;
            if (args[i] !== undefined && args[i] !== "" && Number.isFinite(Number(args[i]))) {
                amount = Number(args[i]);
                i += 1;
            }
            let creditor: PlayerID = -1;
            if (args[i] !== undefined && args[i] !== "" && Number.isFinite(Number(args[i]))) {
                creditor = Number(args[i]);
                i += 1;
            }
            return {
                task: { id: newTaskId(), type: "pay_debt", actor, amount, creditor, reason: "birthday" },
                rest: args.slice(i),
            };
        }
        print("Usage: monopolis_debug queue");
        print("       monopolis_debug queue enqueue <auction|mortgage|pay_debt> [args] [restore|endturn|next_turn|finish_birthday]");
        print("       monopolis_debug queue unshift <auction|mortgage|pay_debt> [args]");
        print("       monopolis_debug queue complete");
        return undefined;
    }

    private OnDebugQueue(_player: Player, args: string[]): void {
        const current = this.GetCurrentPlayerState();
        const sub = args[0];
        if (sub === undefined || sub === "" || sub === "print" || sub === "status") {
            const q = getTaskQueue(this.net);
            print("current_turn", JSON.stringify(current.turnState));
            print("resume", q.resume ? JSON.stringify(q.resume) : "(none)");
            print("tasks", JSON.stringify(q.tasks));
            return;
        }
        if (sub === "complete") {
            this.CompleteQueueTask();
            const q = getTaskQueue(this.net);
            print("current_turn", JSON.stringify(this.net.GetTableValue("misc", "current_turn")));
            print("resume", q.resume ? JSON.stringify(q.resume) : "(none)");
            print("tasks", JSON.stringify(q.tasks));
            return;
        }
        if (sub === "enqueue" || sub === "unshift") {
            const parsed = this.ParseDebugQueueTask(args.slice(1), current.pID);
            if (!parsed) {
                return;
            }
            const fallback = this.DefaultQueueResume();
            const resume = this.ParseResumeArg(parsed.rest[0], fallback, current.pID, current.turnState.rolls);
            const q = sub === "unshift"
                ? unshiftTasks(this.net, [parsed.task], resume)
                : enqueueTask(this.net, parsed.task, resume);
            print(sub, parsed.task.type, parsed.task.id, "count", q.tasks.length, "resume", q.resume?.mode ?? "(none)");
            if (q.tasks[0] && q.tasks[0].id === parsed.task.id && parsed.task.type === "auction") {
                this.OpenAuctionTable(parsed.task.property, parsed.task.firstBidder);
            }
            return;
        }
        print("Unknown queue subcommand", sub);
        print("Usage: monopolis_debug queue | enqueue | unshift | complete");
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
        let nextIndex = currentTurn.pID as number;
        let nextPlayer: PlayerState;
        do {
            nextIndex = (nextIndex + 1) % Object.keys(this.playerState.GetAllValues()).length;
            nextPlayer = this.playerState.GetValue(tostring(nextIndex));
            print(nextPlayer.pID, nextPlayer.alive);
        } while (!nextPlayer.alive);
        let savedTurn: TurnState = { pID: nextPlayer.pID, rolls: [], type: "transition"};
        DeepPrintTable(savedTurn);
        this.net.SetTableValue("misc", "current_turn", savedTurn);
        this.StartTurn();
    }
}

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
