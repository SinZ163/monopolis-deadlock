import { after, Connection, createEntity, createModel, createParticle, entityPosition, findEntitiesByName, findHero, FrameEvent, heroes, killEntity, MovementSample, pawns, Player, readField, toast, Vector, vector, WorldObject } from "modlock";
import { Puppet } from "modlock/kit";
import { CustomNetTables, ServerPlayerState } from "./CustomNetTables";
import LocalNetTables from "./LocalNetTables";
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
        //{type: "money_gain_others", value: 10, text: "COMMUNITYCHEST_Birthday"},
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
const { TilesObj, TradeStateStatus, getDebt, allowedActions, getColourGroupInfo, isRepairsCardResult } = globalThis.MonopolisCommon;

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
        const matches = (card: CardAction) => (
            card.type === which
            || (jailFreeAlias && card.type === "fuckjail")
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
          console.log("Usage: monopolis_debug jail [pID]");
          return;
        }
        if (pID === current.pID) {
          this.GotoJail();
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
        target.jailed = 3;
        target.location = -1;
        this.SavePlayer(target);
        console.log("Jailed player", pID, "(will prompt on their next turn)");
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
    /** True when `player` may act for `turnPlayer` (the player whose turn it is), or the tools flag is on. Not for auction bidders or trade participants. */
    private CanActFor(player: Player, turnPlayer: { connection: { player: Player } }): boolean {
        return flag("tools") || player.slot === turnPlayer.connection.player.slot;
    }
    private GetActionContext(current: ServerPlayerState & { turnState: TurnState }, uiOverride?: UIState) {
        const ui = uiOverride ?? this.net.GetTableValue("misc", "ui_state") ?? { type: "n/a" };
        const players = Object.values(this.playerState.GetAllValues());
        const debt = getDebt(current.turnState, players);
        const caps = allowedActions({
            turn: current.turnState,
            ui,
            player: current,
            players,
        });
        return { ui, players, debt, caps };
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

        this.net.SetTableValue("misc", "ui_state", {type: "trade"});
        this.miscState.SetValue("trade", {initiator: current.pID, current: current.pID, participants: [], offers: [], status: TradeStateStatus.ModifyTrade, confirmations: {}, deltaMoney: {}});
    }

    AdvanceAuctionTurn(auctionState: AuctionState) {
        let current = this.GetCurrentPlayerState();
        if (current.turnState.type !== "auction") return;
        let numRemaining = 0;
        for (let player of Object.values(auctionState.playerStates)) {
            if (player && !player.hasWithdrawn) {
                numRemaining++;
            }
        }
        if (numRemaining < 2) {
            print("All withdrawn");
            if (numRemaining === 0 && auctionState.current_owner === -1) {
                for (let {connection} of this.roster) {
                    toast(connection.player, "#monopolis_auction_failed");
                }
                this.net.SetTableValue("misc", "current_turn", {type: "endturn", pID: current.pID, rolls: current.turnState.rolls});
                return;
            } else if (auctionState.current_owner !== -1) {
                let bidder = this.playerState.GetValue(tostring(auctionState.current_owner));
                bidder.money -= auctionState.current_bid;
                let property = this.propertyOwnership.GetValue(current.turnState.property);
                property.owner = auctionState.current_owner;
                this.propertyOwnership.SetValue(current.turnState.property, property);
                this.SavePlayer(bidder);
                this.net.SetTableValue("misc", "current_turn", {type: "endturn", pID: current.pID, rolls: current.turnState.rolls});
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
        if (current.turnState.type !== "auction") return;
        let auctionState = this.net.GetTableValue("misc", "auction");
        DeepPrintTable(auctionState);
        const currentBidder = this.net.GetTableValue("player_state", auctionState.current_bidder.toFixed(0));
        if (!flag("tools") && currentBidder.connection.player.slot !== player.slot) return;
        print("Lets play?");
        let playerState = auctionState.playerStates[auctionState.current_bidder];
        if (!playerState) {
            print("wtf?");
            return;
        }
        playerState.hasWithdrawn = true;

        this.AdvanceAuctionTurn(auctionState);
    }
    AuctionBid(player: Player, args: string): void {
        let current = this.GetCurrentPlayerState();
        if (current.turnState.type !== "auction") return;
        let auctionState = this.net.GetTableValue("misc", "auction");
        let playerState = this.playerState.GetValue(tostring(auctionState.current_bidder));
        if (!flag("tools") && player.slot !== playerState.connection.player.slot) return;
        let amount = Number.parseInt(args, 10);
        if (amount !== 10 && amount !== 50 && amount !== 100) return;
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
        if (current.turnState.type !== "auxroll_result" && current.turnState.type !== "card_result") {return;}
        const { ui, debt, caps } = this.GetActionContext(current);
        if (!caps.pay && !caps.acknowledge) {
            if (debt && ui.type === "n/a") {
                toast(current.connection.player, "#monopolis_broke");
            }
            return;
        }
        if (current.turnState.type === "auxroll_result") {
            current.money -= current.turnState.value;
            let propertyOwnership = this.propertyOwnership.GetValue(TilesReverseLookup[current.location] as PurchasableTiles);
            let owner = this.playerState.GetValue(tostring(propertyOwnership.owner));
            owner.money += current.turnState.value;
            this.net.SetTableValue("misc", "current_turn", {type: "endturn", pID: current.pID, rolls: current.turnState.rolls});
            this.SavePlayer(current);
            this.SavePlayer(owner);
            return;
        }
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
                let playerCountGain = 0;
                for (let playerState of Object.values(this.playerState.GetAllValues())) {
                    if (playerState.pID === current.pID) continue;
                    if (!playerState.alive) { continue }
                    // TODO: Handle bankrupt scenario
                    playerState.money -= card.value;
                    this.SavePlayer(playerState);
                    playerCountGain++;
                }

                current.money += (card.value * playerCountGain);
                this.SavePlayer(current);
                break;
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
                if (!isRepairsCardResult(current.turnState)) break;
                const repairsDue = current.turnState.repairs.amount;
                if (repairsDue > 0) {
                    current.money -= repairsDue;
                    this.SavePlayer(current);
                }
                break;
            }
            case "teleport":
                this.MoveForwardToLocation(TilesObj[card.dest].index);
                return;
            case "teleport_category":
                let destinations = Object.values(TilesObj).filter(row => row.type === (card as TeleportCategoryCardAction).dest);
                destinations.sort((a,b) => a.index - b.index);
                let dest = destinations[0];
                for (let destination of destinations) {
                    if (current.location < destination.index) {
                        dest = destination;
                        break;
                    }
                }
                this.MoveForwardToLocation(dest.index);
                return;
            case "teleport_relative":
                if (card.value >= 0)
                    this.MoveForwardToLocation(current.location + card.value);
                else
                    this.MoveBackwardToLocation(current.location + card.value);
                return;
        }
        this.net.SetTableValue("misc", "current_turn", {type: "endturn", pID: current.pID, rolls: current.turnState.rolls});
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
                potentialBankrupt: -1,
                repairs: getRepairsAssessment(card, current.pID, this.propertyOwnership.GetAllValues()),
            }
            : {
                type: "card_result",
                pID: current.pID,
                rolls: current.turnState.rolls,
                deck: current.turnState.deck,
                card,
                potentialBankrupt: -1,
            };
        this.net.SetTableValue("misc", "current_turn", result);
    }
    ApplyRenovation(player: Player, args: string): void {
        const event = JSON.parse(args) as { property: PurchasableTiles; houseCount: number; }; 

        let current = this.GetCurrentPlayerState();
        
        if (!this.CanActFor(player, current)) {return;}

        let tile = TilesObj[event.property] as (RailroadDefinition | UtilityDefinition | PropertyDefinition);
        let propertyState = this.propertyOwnership.GetValue(tile.id);

        // Asserts its ownable and if it is, its the current player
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
    StartAuction(player: Player, args: string): void {
        let current = this.GetCurrentPlayerState();
        if (!this.CanActFor(player, current)) {return;}
        if (current.turnState.type !== "unowned") {return;}

        this.net.SetTableValue("misc", "current_turn", {type: "auction", pID: current.pID, rolls: current.turnState.rolls, property: current.turnState.property});
        let playerStates: Partial<Record<PlayerID, AuctionPlayerState>> = {};
        let playerInfo = this.playerState.GetAllValues();
        for (let player of Object.values(playerInfo)) {
            playerStates[player.pID] = {hasWithdrawn: !player.alive}
        }
        this.net.SetTableValue("misc", "auction", {
            current_bid: 0,
            current_owner: -1,
            current_bidder: current.pID,
            historical_bids: [],
            playerStates,
        });
        return;
    }
    
    Bankrupt(player: Player, args: string): void {
        let current = this.GetCurrentPlayerState();
        if (!this.CanActFor(player, current)) {return;}
        const uiState = this.net.GetTableValue("misc", "ui_state") ?? { type: "n/a" };
        if (uiState.type !== "n/a" && uiState.type !== "bankrupt_confirm") return;

        // Evaluate debt capability as if no modal were open so the confirm click still works while
        // ui_state === "bankrupt_confirm" (trade remains blocked above).
        const { debt, caps } = this.GetActionContext(current, { type: "n/a" });
        if (!caps.bankrupt || !debt) return;
        // if you made it this far, you are genuinely broke, good job

        if (uiState.type === "n/a") {
            this.net.SetTableValue("misc", "ui_state", {type: "bankrupt_confirm"});
            return;
        }
        const creditor = debt.creditor;
        let propertyStates = this.propertyOwnership.GetAllValues();
        let market = this.net.GetTableValue("misc", "housing_market");

        let modifiedProperties: Array<[string, PropertyOwnership]> = [];
        for (let [id, state] of Object.entries(propertyStates)) {
            if (state.owner === current.pID) {
                let propertyInfo = TilesObj[id as PurchasableTiles] as PropertyDefinition|RailroadDefinition|UtilityDefinition;
                if (propertyInfo.type === "property" && state.houseCount > 0) {
                    current.money += (propertyInfo.housePrice * state.houseCount)/2;
                }
                if (state.houseCount >= 0) {
                    if (state.houseCount === 5) {
                        market.hotels += 1;
                    } else {
                        market.houses += state.houseCount;
                    }
                    current.money += propertyInfo.purchasePrice / 2;
                }
                for (const [key, entity] of Object.entries(this.propMap[id as PurchasableTiles]) as [keyof PropMapEntry, PropMapEntry[keyof PropMapEntry]][]) {
                    if (entity !== undefined) {
                        entity.remove();
                        this.propMap[id as PurchasableTiles][key] = undefined;
                    }
                }
                modifiedProperties.push([id, {
                    owner: creditor,
                    // Mortgaged if going to other players but regular if its the bank
                    houseCount: creditor === -1 ? 0 : -1,
                }]);
            }
        }
        // when it isn't the bank
        // TODO: free parking house rule
        // TODO: Auction all the shit
        if (creditor !== -1) {
            let asshole = this.playerState.GetValue(tostring(creditor));
            asshole.money += current.money;
            this.SavePlayer(asshole);
            killEntity({
                attacker: asshole.connection.player.pawn()!.entity,
                victim: current.connection.player.pawn()!.entity,
            })
        } else {
            current.connection.player.kill();
        }
        after(3, () => {
            const entry = this.RosterEntryFor(current.key);
            if (entry && this.status === "live") this.hooks.onEliminated(this, entry);
        })
        for (let [id, state] of modifiedProperties) {
            this.propertyOwnership.SetValue(id as PurchasableTiles, state);
        }
        this.ReturnHeldJailCards(current);
        current.money = 0;
        current.alive = false;
        this.SavePlayer(current);
        this.net.SetTableValue("misc", "ui_state", {type: "n/a"});
        this.NextTurn();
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
        if (turnState.type !== "jailed" && turnState.type !== "payrent") return;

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
            if (turnState.preRolled) {
                let diceRoll = turnState.rolls.pop();
                if (!diceRoll) throw new Error("Why is there no dice roll?");
                this.net.SetTableValue("misc", "current_turn", {type: "diceroll", dice1: diceRoll.dice1, dice2: diceRoll.dice2, pID: current.pID, rolls: current.turnState.rolls});
                this.MoveForwardToLocation((current.location + diceRoll.dice1 + diceRoll.dice2) % 40);
            } else {
                this.StartTurn();
            }
            return;
        }

        let tile = TilesObj[turnState.property];
        // need this check because it may be tax which has no owner
        if (this.IsPurchasableTile(tile)) {
            let propertyState = this.propertyOwnership.GetValue(tile.id);
            let owner = this.playerState.GetValue(tostring(propertyState.owner));
            owner.money += turnState.price;
            this.SavePlayer(owner);
        }
        current.money -= turnState.price;
        this.SavePlayer(current);
        this.net.SetTableValue("misc", "current_turn", {pID: current.pID, rolls: current.turnState.rolls, type: "endturn"});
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
        if (turnState.preRolled) {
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

        let turnState = this.net.GetTableValue("misc", "current_turn");
        if (turnState.type !== "unowned") return;

        let tile = TilesObj[turnState.property];
        let propertyState = this.propertyOwnership.GetValue(turnState.property);
        if (!this.IsPurchasableTile(tile)) return;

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
    // TEMP TEST: same setup as StartAuction, minus the "unowned" turn check, on a random unowned property.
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

        this.net.SetTableValue("misc", "current_turn", {type: "auction", pID: starter, rolls: [], property: tile.id});
        let playerStates: Partial<Record<PlayerID, AuctionPlayerState>> = {};
        for (let player of Object.values(this.playerState.GetAllValues())) {
            playerStates[player.pID] = {hasWithdrawn: !player.alive};
        }
        this.net.SetTableValue("misc", "auction", {
            current_bid: 0,
            current_owner: -1,
            current_bidder: starter,
            historical_bids: [],
            playerStates,
        });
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
            this.net.SetTableValue("misc", "current_turn", {type: "jailed", pID: current.pID, rolls: current.turnState.rolls, indicators, preRolled});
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

        if (current.turnState.type === "auxroll_prompt") {
            let propertyState = this.propertyOwnership.GetValue(TilesReverseLookup[current.location] as PurchasableTiles);
            // TODO: Make more generic
            let value = 10 * (dice1 + dice2);
            this.net.SetTableValue("misc", "current_turn", {type: "auxroll_result", pID: current.pID, rolls: current.turnState.rolls, card: current.turnState.card, dice1, dice2, value, potentialBankrupt: propertyState.owner})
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
        print("Found hero");
        DeepPrintTable(current);
        print(property);
        if (this.IsPurchasableTile(tile)) {
            let propertyState = this.propertyOwnership.GetValue(tile.id);
            DeepPrintTable(this.propertyOwnership);
            DeepPrintTable(propertyState);
            // Owned property that isn't current player and it isn't mortgaged (-1)
            if (propertyState.owner > -1 && propertyState.owner !== current.pID && propertyState.houseCount >= 0) {
                print("Well you need to pay up now");
                const price = this.CalculateRent(tile, current, propertyState);
                DeepPrintTable({price, current, a:Number.isNaN(price)});
                if (Number.isNaN(price) && current.turnState.type === "card_result") {
                    this.net.SetTableValue("misc", "current_turn", {pID: current.pID, type: "auxroll_prompt", rolls: current.turnState.rolls, card: current.turnState.card});
                } else {
                    this.net.SetTableValue("misc", "current_turn", {pID: current.pID, type: "payrent", rolls: current.turnState.rolls, property: tile.id, price, potentialBankrupt: propertyState.owner});
                }
            }
            else if (propertyState.owner === -1) {
                this.net.SetTableValue("misc", "current_turn", {pID: current.pID, type: "unowned", rolls: current.turnState.rolls, property: tile.id});
            } else {
                // owner exists but either current player owns it or its mortgaged. skip to endturn state
                this.net.SetTableValue("misc", "current_turn", {type: "endturn", pID: current.pID, rolls: current.turnState.rolls});
            }
        } else if (tile.type === "tax") {
            this.net.SetTableValue("misc", "current_turn", {pID: current.pID, type: "payrent", rolls: current.turnState.rolls, property: tile.id, price: tile.cost, potentialBankrupt: -1});
        } else if (tile.type === "card") {
            this.net.SetTableValue("misc", "current_turn", {type: "card_prompt", pID: current.pID, rolls: current.turnState.rolls, deck: tile.deck});
        } else if (tile.id === "gotojail") {
            this.GotoJail();
        } else {
            this.SavePlayer(current);
            this.net.SetTableValue("misc", "current_turn", {type: "endturn", pID: current.pID, rolls: current.turnState.rolls});
        }
    }

    public CalculateRent(tile: PropertyDefinition | UtilityDefinition | RailroadDefinition, current: PlayerState, propertyState: PropertyOwnership): number {
        DeepPrintTable({tile, current, propertyState});
        let turnState = this.net.GetTableValue("misc", "current_turn");
        if (propertyState.houseCount === -1) { 
            return 0;
        }
        const group = getColourGroupInfo(tile, propertyState.owner, id => this.propertyOwnership.GetValue(id));
        if (tile.type === "property") {
            DeepPrintTable(group);
            print(group.isMonopoly);
            if (group.isMonopoly) {
                switch(propertyState.houseCount) {
                    case 5:
                        return tile.hotelPrice;
                    case 4:
                        return tile.house4Price;
                    case 3:
                        return tile.house3Price;
                    case 2:
                        return tile.house2Price;
                    case 1:
                        return tile.house1Price;
                    case 0:
                        return tile.rentPrice * 2;
                }
            }
            return tile.rentPrice;
        }
        else if (tile.type === "railroad") {
            let price = tile.prices[group.ownedCount - 1];
            if (turnState.type === "card_result" && turnState.card.type === "teleport_category") {
                return price * 2;
            }
            return price;
        } else {
            DeepPrintTable({turnState});
            if (turnState.type === "diceroll") {
                let diceSum = turnState.dice1 + turnState.dice2;
                return tile.multipliers[group.ownedCount - 1] * diceSum;
            } else if (turnState.type === "card_result") {
                return NaN;
            } else {
                throw "wtf why is it not diceroll state";
            }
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
        print("Forfeit", state.pID, key);
        const market = this.net.GetTableValue("misc", "housing_market");
        for (const [id, prop] of Object.entries(this.propertyOwnership.GetAllValues()) as [PurchasableTiles, PropertyOwnership][]) {
            if (prop.owner !== state.pID) continue;
            if (prop.houseCount === 5) market.hotels += 1;
            else if (prop.houseCount > 0) market.houses += prop.houseCount;
            const entry = this.propMap[id];
            for (const k of Object.keys(entry) as (keyof PropMapEntry)[]) {
                entry[k]?.remove();
                entry[k] = undefined;
            }
            this.propertyOwnership.SetValue(id, { owner: -1, houseCount: 0 });
        }
        this.net.SetTableValue("misc", "housing_market", market);
        this.ReturnHeldJailCards(state);
        state.money = 0;
        state.alive = false;
        this.SavePlayer(state);

        // TODO: an open auction or trade that involves them is not unwound yet.
        const auction = this.net.GetTableValue("misc", "auction");
        const auctionEntry = auction?.playerStates?.[state.pID];
        if (auctionEntry) auctionEntry.hasWithdrawn = true;

        const turn = this.net.GetTableValue("misc", "current_turn");
        if (turn?.pID === state.pID) {
            this.activePuppet?.pause();
            this.activePuppet = undefined;
            this.net.SetTableValue("misc", "ui_state", { type: "n/a" });
            this.NextTurn();
        } else if (Object.values(this.playerState.GetAllValues()).filter(ps => ps.alive).length <= 1) {
            this.NextTurn();
        }
    }

    public NextTurn() {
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
