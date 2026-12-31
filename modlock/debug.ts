/**
 * `monopolis_debug` console command (tools flag only). Everything here is test/debug tooling;
 * it reaches into the live match through the small `DebugHost` surface that GameMode hands out
 * via `GameMode.CreateDebugHost()`, so GameMode keeps its internals private.
 */
import { Player, vector } from "modlock";
import type { CustomNetTables, ServerPlayerState } from "./CustomNetTables";
import type LocalNetTables from "./LocalNetTables";
import { clearTaskQueue, enqueueTask, getTaskQueue, newTaskId, unshiftTasks } from "./taskQueue";
import { flag } from "./flags";
import { CardDeck } from "./GameMode";

import "../src/common/common";
const { TilesObj, isRepairsCardResult } = globalThis.MonopolisCommon;

const print = console.log;

type CurrentPlayerState = ServerPlayerState & { turnState: TurnState };

/** What the debug command may touch on a GameMode. Built by GameMode.CreateDebugHost(). */
export interface DebugHost {
    readonly net: CustomNetTables;
    readonly playerState: LocalNetTables<"player_state">;
    readonly propertyOwnership: LocalNetTables<"property_ownership">;
    /** The live (mutable) draw piles. */
    readonly decks: Record<Deck, CardAction[]>;
    GetCurrentPlayerState(): CurrentPlayerState;
    SavePlayer(player: ServerPlayerState & { turnState?: TurnState }): void;
    GetActionContext(current: CurrentPlayerState): { debt: DebtInfo | undefined; caps: ActionCaps; task: QueueTask | undefined };
    LandingOf(turn: LandedState): LandingOutcome;
    IsPurchasableTile(tile: SpaceDefinition): tile is PropertyDefinition | RailroadDefinition | UtilityDefinition;
    DrawCard(player: Player, args: string): void;
    GotoJail(): void;
    StartTurn(): void;
    ForfeitPlayer(key: string): void;
    ClearOwnedTileProps(id: PurchasableTiles): void;
    EnqueueMortgageDecisions(actor: PlayerID, properties: PurchasableTiles[], source: "trade" | "bankruptcy", resume: QueueResume): void;
    DefaultQueueResume(): QueueResume;
    CompleteQueueTask(): void;
    OpenAuctionTable(lot: { kind: "property"; property: PurchasableTiles } | { kind: "building"; building: "house" | "hotel"; property?: PurchasableTiles }, firstBidder: PlayerID): void;
    /** Stop a hero walk in progress (reset only). */
    StopActivePuppet(): void;
    /** The Free Parking pot and whether its soul pile is in the world. */
    FreeParkingView(): { amount: number; shown: boolean; label: number | null };
    /** Empty the pot and clear the pile (reset). */
    ClearFreeParking(): void;
    MatchClockView(): MatchClockState;
    ShortenMatchClock(seconds: number): void;
}

/** Everything a test asserts on, in one JSON-able object (see modlock/tests/scenarios.ts). */
export interface DebugSnapshot {
    turn: TurnState["type"];
    pID: PlayerID;
    landing: LandingOutcome | null;
    debt: DebtInfo | null;
    caps: ActionCaps;
    task: QueueTask["type"] | null;
    ui: UIState["type"];
    modifiers: TurnModifiers;
    money: Record<PlayerID, number>;
    location: Record<PlayerID, number>;
    jailed: Record<PlayerID, number>;
    alive: Record<PlayerID, boolean>;
    owner: Record<string, PlayerID>;
    houses: Record<string, number>;
    /** The open trade, or null when ui_state is not trade. */
    trade: { initiator: PlayerID; participants: PlayerID[]; offers: TradeOffers[]; status: TradeStateStatus; confirmations: Partial<Record<PlayerID, boolean>> } | null;
    /** Queued tasks in order (head first), without ids. */
    queue: Array<Omit<QueueTask, "id">>;
    /** Free Parking pot. `shown` is the soul pile; `label` is the amount on its pill, or null when the pile is down. */
    freeParking: { amount: number; shown: boolean; label: number | null };
    /** Houses and hotels still in the bank. */
    market: { houses: number; hotels: number };
    /** Unplaced auction buildings, only for players who hold any. */
    pending: Record<PlayerID, { houses: number; hotels: number }>;
    clock: MatchClockState;
}

function tradeSnapshot(game: DebugHost): DebugSnapshot["trade"] {
    if (game.net.GetTableValue("misc", "ui_state")?.type !== "trade") return null;
    const trade = game.net.GetTableValue("misc", "trade");
    if (!trade) return null;
    return { initiator: trade.initiator, participants: trade.participants, offers: trade.offers, status: trade.status, confirmations: trade.confirmations };
}
/** Same getDebt / allowedActions the HUD runs, evaluated for the turn player, plus the tables tests look at. */
export function buildSnapshot(game: DebugHost): DebugSnapshot {
    const current = game.GetCurrentPlayerState();
    const { debt, caps, task } = game.GetActionContext(current);
    const money: Record<PlayerID, number> = {};
    const location: Record<PlayerID, number> = {};
    const jailed: Record<PlayerID, number> = {};
    const alive: Record<PlayerID, boolean> = {};
    for (const ps of Object.values(game.playerState.GetAllValues())) {
        const key = ps.pID;
        money[key] = ps.money;
        location[key] = ps.location;
        jailed[key] = ps.jailed;
        alive[key] = ps.alive;
    }
    const owner: Record<string, PlayerID> = {};
    const houses: Record<string, number> = {};
    for (const [id, state] of Object.entries(game.propertyOwnership.GetAllValues()) as [PurchasableTiles, PropertyOwnership][]) {
        owner[id] = state.owner;
        houses[id] = state.houseCount;
    }
    const pending: Record<PlayerID, { houses: number; hotels: number }> = {};
    for (const ps of Object.values(game.playerState.GetAllValues())) {
        const heldHouses = ps.pendingBuildings?.houses ?? 0;
        const heldHotels = ps.pendingBuildings?.hotels ?? 0;
        if (heldHouses > 0 || heldHotels > 0) pending[ps.pID] = { houses: heldHouses, hotels: heldHotels };
    }
    return {
        turn: current.turnState.type,
        pID: current.pID,
        landing: current.turnState.type === "landed" ? game.LandingOf(current.turnState) : null,
        debt: debt ?? null,
        caps,
        task: task?.type ?? null,
        ui: (game.net.GetTableValue("misc", "ui_state") ?? { type: "n/a" }).type,
        modifiers: current.turnState.modifiers ?? {},
        money, location, jailed, alive, owner, houses,
        trade: tradeSnapshot(game),
        queue: getTaskQueue(game.net).tasks.map(({ id, ...task }) => task),
        freeParking: game.FreeParkingView(),
        market: game.net.GetTableValue("misc", "housing_market") ?? { houses: 0, hotels: 0 },
        pending,
        clock: game.MatchClockView(),
    };
}

/**
 * Tools: put the match back to a known baseline for tests. Every title back to the bank, buildings back
 * to the market, no tasks or modal, every alive player on GO with 1500, out of jail and without jail cards,
 * then a fresh turn for `pID` (default 0). Usage: monopolis_debug reset [pID]
 */
function debugReset(game: DebugHost, args: string[]): void {
    const pID = args[0] !== undefined && args[0] !== "" ? Number(args[0]) : 0;
    const target = game.playerState.GetValue(pID);
    if (!Number.isFinite(pID) || !target || !target.alive) {
        print("Usage: monopolis_debug reset [pID] (an alive player)");
        return;
    }
    game.StopActivePuppet();
    clearTaskQueue(game.net);
    game.net.SetTableValue("misc", "ui_state", { type: "n/a" });
    game.net.SetTableValue("misc", "housing_market", { houses: 32, hotels: 12 });
    for (const [id, state] of Object.entries(game.propertyOwnership.GetAllValues()) as [PurchasableTiles, PropertyOwnership][]) {
        if (state.owner !== -1 || state.houseCount !== 0) {
            game.ClearOwnedTileProps(id);
            game.propertyOwnership.SetValue(id, { owner: -1, houseCount: 0 });
        }
    }
    for (const deck of ["chance", "communitychest"] as Deck[]) {
        // Held Get Out of Jail Free cards go back to their deck.
        for (const ps of Object.values(game.playerState.GetAllValues())) {
            for (const held of ps.jailCards ?? []) {
                if (held === deck) {
                    const card = CardDeck[deck].find(c => c.type === "fuckjail");
                    if (card) game.decks[deck].push(card);
                }
            }
        }
    }
    for (const ps of Object.values(game.playerState.GetAllValues())) {
        if (!ps.alive) continue;
        ps.money = 1500;
        ps.jailed = 0;
        ps.jailCards = [];
        ps.location = 0;
        delete ps.pendingBuildings;
        delete ps.pendingPaid;
        game.SavePlayer(ps);
    }
    game.ClearFreeParking();
    game.net.SetTableValue("misc", "current_turn", { type: "transition", pID, rolls: [] });
    game.StartTurn();
    print("reset", "turn", pID);
}

function debugSnapshot(game: DebugHost, args: string[]): void {
    print("SNAPSHOT", args[0] ?? "-", JSON.stringify(buildSnapshot(game)));
}

export function runDebugCommand(game: DebugHost, player: Player, arg: string): void {
  if (!flag("tools")) {
    return;
  }
  let args = arg.split(" ");
  console.log("Debug", args);
  if (args[0] === "money") {
    let pID = Number(args[1]);
    let value = Number(args[2]);
    let playerState = game.playerState.GetValue(pID);
    playerState.money = value;
    console.log(`Setting player ${pID} gold to ${value}`)
    game.SavePlayer(playerState);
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
    const index = game.decks[deck].findIndex(matches);
    if (index < 0) {
      const holder = Object.values(game.playerState.GetAllValues()).find(ps =>
        (ps.jailCards ?? []).includes(deck) && matches({ type: "fuckjail", text: "card_fuckjail_text" })
      );
      if (holder) {
        console.log("Get Out of Jail Free from", deck, "is held by player", holder.pID);
        return;
      }
    }
    let card = index >= 0
        ? game.decks[deck].splice(index, 1)[0]
        : CardDeck[deck].find(matches);
    if (!card) {
      console.log("No matching card in", deck, which);
      return;
    }
    game.decks[deck].unshift(card);
    let current = game.GetCurrentPlayerState();
    const canForce = current.turnState.type === "card_prompt"
        || current.turnState.type === "start"
        || current.turnState.type === "endturn";
    if (canForce) {
      if (current.turnState.type !== "card_prompt" || current.turnState.deck !== deck) {
        game.net.SetTableValue("misc", "current_turn", {
          type: "card_prompt",
          pID: current.pID,
          rolls: current.turnState.rolls,
          deck,
        });
      }
      game.DrawCard(player, "");
      current = game.GetCurrentPlayerState();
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
    const current = game.GetCurrentPlayerState();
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
      game.GotoJail();
      if (jailTurns !== 3) {
        const jailedNow = game.GetCurrentPlayerState();
        jailedNow.jailed = jailTurns;
        game.SavePlayer(jailedNow);
      }
      game.StartTurn();
      console.log("Jailed current player", pID);
      return;
    }
    const target = game.playerState.GetValue(pID);
    if (!target || !target.alive) {
      console.log("No alive player", pID);
      return;
    }
    target.connection.player.watchMovement(false);
    target.connection.player.teleport(vector.at(0, 0, 500), {pitch: 0, yaw: 0, roll: 0});
    target.jailed = jailTurns;
    target.location = -1;
    game.SavePlayer(target);
    console.log("Jailed player", pID, "(will prompt on their next turn)");
    return;
  }
  if (args[0] === "own") {
    debugOwn(game, args.slice(1));
    return;
  }
  if (args[0] === "tradedmortgage") {
    debugTradedMortgage(game, args.slice(1));
    return;
  }
  if (args[0] === "bankruptbank") {
    debugBankruptBank(game, args.slice(1));
    return;
  }
  if (args[0] === "bankruptplayer") {
    debugBankruptPlayer(game, args.slice(1));
    return;
  }
  if (args[0] === "bankrupteveryone" || args[0] === "bankruptchairman") {
    debugBankruptEveryone(game, args.slice(1));
    return;
  }
  if (args[0] === "forfeit") {
    debugForfeit(game, args.slice(1));
    return;
  }
  if (args[0] === "caps") {
    // Same getDebt / allowedActions the HUD runs (common.ts), evaluated for the turn player.
    const turnPlayer = game.GetCurrentPlayerState();
    const { debt, caps, task } = game.GetActionContext(turnPlayer);
    const landing = turnPlayer.turnState.type === "landed" ? game.LandingOf(turnPlayer.turnState) : null;
    print("caps", JSON.stringify({ turn: turnPlayer.turnState.type, pID: turnPlayer.pID, money: turnPlayer.money, debt: debt ?? null, landing, modifiers: turnPlayer.turnState.modifiers ?? null, task: task?.type ?? null, caps }));
    return;
  }
  if (args[0] === "owe") {
    debugOwe(game, args.slice(1));
    return;
  }
  if (args[0] === "reset") {
    debugReset(game, args.slice(1));
    return;
  }
  if (args[0] === "snapshot") {
    debugSnapshot(game, args.slice(1));
    return;
  }
  if (args[0] === "queue") {
    debugQueue(game, player, args.slice(1));
    return;
  }
  if (args[0] === "market") {
    const houses = Number(args[1]);
    const hotels = Number(args[2]);
    if (!Number.isInteger(houses) || !Number.isInteger(hotels) || houses < 0 || hotels < 0) {
      print("Usage: monopolis_debug market <houses> <hotels>");
      return;
    }
    game.net.SetTableValue("misc", "housing_market", { houses, hotels });
    print("market", houses, hotels);
    return;
  }
  if (args[0] === "endturn") {
    const current = game.GetCurrentPlayerState();
    const pID = args[1] !== undefined && args[1] !== "" ? Number(args[1]) : current.pID;
    const target = game.playerState.GetValue(pID);
    if (!Number.isFinite(pID) || !target || !target.alive) {
      print("Usage: monopolis_debug endturn [pID]");
      return;
    }
    game.net.SetTableValue("misc", "current_turn", { type: "endturn", pID: target.pID, rolls: current.turnState.rolls });
    print("endturn", target.pID);
    return;
  }
  if (args[0] === "revive") {
    const pID = Number(args[1]);
    const target = Number.isFinite(pID) ? game.playerState.GetValue(pID) : undefined;
    if (!target) {
      print("Usage: monopolis_debug revive <pID>");
      return;
    }
    target.alive = true;
    if (target.money <= 0) target.money = 1500;
    target.location = 0;
    target.jailed = 0;
    delete target.pendingBuildings;
    game.SavePlayer(target);
    print("revive", pID);
    return;
  }
    if (args[0] === "pending") {
    const pID = Number(args[1]);
    const houses = Number(args[2]);
    const hotels = args[3] !== undefined && args[3] !== "" ? Number(args[3]) : 0;
    const target = game.playerState.GetValue(pID);
    if (!Number.isFinite(pID) || !target || !Number.isInteger(houses) || !Number.isInteger(hotels) || houses < 0 || hotels < 0) {
      print("Usage: monopolis_debug pending <pID> <houses> <hotels>");
      return;
    }
    if (houses === 0 && hotels === 0) {
      delete target.pendingBuildings;
      delete target.pendingPaid;
    } else {
      target.pendingBuildings = { houses, hotels };
      target.pendingPaid = {
        houses: Array.from({ length: houses }, () => 50),
        hotels: Array.from({ length: hotels }, () => 50),
      };
    }
    game.SavePlayer(target);
    print("pending", pID, houses, hotels);
    return;
  }
  if (args[0] === "timer") {
    const seconds = Number(args[1]);
    if (!Number.isFinite(seconds) || seconds < 0) {
      print("Usage: monopolis_debug timer <seconds>");
      return;
    }
    game.ShortenMatchClock(seconds);
    print("timer", JSON.stringify(game.MatchClockView()));
    return;
  }
}

/** Tools: forfeit a player with no confirm modal. Usage: monopolis_debug forfeit [pID] */
function debugForfeit(game: DebugHost, args: string[]): void {
    const current = game.GetCurrentPlayerState();
    const raw = args[0];
    const pID = raw !== undefined && raw !== "" ? Number(raw) : current.pID;
    if (!Number.isFinite(pID)) {
        print("Usage: monopolis_debug forfeit [pID]");
        return;
    }
    const target = game.playerState.GetValue(pID);
    if (!target || !target.alive) {
        print("forfeit: no alive player", pID);
        return;
    }
    game.ForfeitPlayer(target.key);
}

/**
 * Tools: put a player on a landed turn owing rent to another player, or to the bank on a tax tile, so
 * forfeit / bankrupt can be tested against a player or bank debt. Usage: monopolis_debug owe <debtor> <creditor|-1|bank> [price] [property]
 */
function debugOwe(game: DebugHost, args: string[]): void {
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
    if (creditor !== -1 && !game.IsPurchasableTile(propertyTile)) {
        print("owe: a player debt needs a title, got", property);
        return;
    }
    const debtor = game.playerState.GetValue(debtorID);
    if (!debtor || !debtor.alive) {
        print("owe: no alive debtor", debtorID);
        return;
    }
    if (creditor !== -1) {
        const creditorState = game.playerState.GetValue(creditor);
        if (!creditorState?.alive) {
            print("owe: no alive creditor", creditor);
            return;
        }
    }
    const official = game.net.GetTableValue("misc", "current_turn");
    if (creditor === -1) {
        // A bank debt is a landing on a tax tile; the price arg overrides the tile's cost (debug only).
        const landed: LandedState = {
            type: "landed",
            pID: debtor.pID,
            rolls: official?.rolls ?? [],
            property: property as TaxTiles,
            modifiers: { debugBankDebt: { amount: price } },
        };
        game.net.SetTableValue("misc", "current_turn", landed);
        print("owe", "debtor", debtor.pID, "creditor", creditor, "price", price, "property", property, "landing", JSON.stringify(game.LandingOf(landed)));
        return;
    }
    // Make the creditor the owner; the rent is derived from the title (price is ignored for a player debt).
    game.propertyOwnership.SetValue(property as PurchasableTiles, { owner: creditor as PlayerID, houseCount: 0 });
    const landed: LandedState = { type: "landed", pID: debtor.pID, rolls: official?.rolls ?? [], property: property as PurchasableTiles };
    game.net.SetTableValue("misc", "current_turn", landed);
    print("owe", "debtor", debtor.pID, "creditor", creditor, "property", property, "landing", JSON.stringify(game.LandingOf(landed)), "(price arg ignored for a player debt)");
}

function debugOwn(game: DebugHost, args: string[]): void {
    const pID = Number(args[0]);
    const tileId = args[1] as PurchasableTiles;
    if (!Number.isFinite(pID) || !game.IsPurchasableTile(TilesObj[tileId])) {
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
    game.propertyOwnership.SetValue(tileId, { owner: pID as PlayerID, houseCount });
    print("own", pID, tileId, houseCount);
}

function debugTradedMortgage(game: DebugHost, args: string[]): void {
    const from = Number(args[0]);
    const to = Number(args[1]);
    const tiles = args.slice(2).filter((id): id is PurchasableTiles => game.IsPurchasableTile(TilesObj[id as PurchasableTiles]));
    if (!Number.isFinite(from) || !Number.isFinite(to) || tiles.length === 0) {
        print("Usage: monopolis_debug tradedmortgage <from> <to> <tile> [tile...]");
        return;
    }
    const dest = game.playerState.GetValue(to);
    if (!dest || !dest.alive) {
        print("No alive player", to);
        return;
    }
    for (const id of tiles) {
        game.propertyOwnership.SetValue(id, { owner: to as PlayerID, houseCount: -1 });
    }
    game.EnqueueMortgageDecisions(to as PlayerID, tiles, "trade", game.DefaultQueueResume());
    const q = getTaskQueue(game.net);
    print("tradedmortgage", from, to, tiles.join(","), "tasks", JSON.stringify(q.tasks), "resume", q.resume?.mode ?? "(none)");
}

/**
 * Put `pID` (default: official turn player) in an unaffordable bank tax debt,
 * with a known mix of mortgaged, vacant, and built titles plus a jail card,
 * ready for the confirm-bankrupt click.
 */
function debugBankruptBank(game: DebugHost, args: string[]): void {
    const current = game.GetCurrentPlayerState();
    const pID = args[0] !== undefined && args[0] !== "" ? Number(args[0]) : current.pID;
    if (!Number.isFinite(pID)) {
        print("Usage: monopolis_debug bankruptbank [pID]");
        return;
    }
    const target = game.playerState.GetValue(pID);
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
        if (!game.IsPurchasableTile(TilesObj[id])) {
            print("bankruptbank: missing tile", id);
            return;
        }
    }
    const desired = new Set(grants.map(([id]) => id));
    const market = game.net.GetTableValue("misc", "housing_market");
    const returnBuildings = (id: PurchasableTiles, state: PropertyOwnership) => {
        if (state.houseCount === 5) {
            market.hotels += 1;
        } else if (state.houseCount > 0) {
            market.houses += state.houseCount;
        }
        game.ClearOwnedTileProps(id);
    };
    for (const [id, state] of Object.entries(game.propertyOwnership.GetAllValues()) as [PurchasableTiles, PropertyOwnership][]) {
        if (state.owner === target.pID || desired.has(id)) {
            returnBuildings(id, state);
            if (!desired.has(id)) {
                game.propertyOwnership.SetValue(id, { owner: -1, houseCount: 0 });
            }
        }
    }
    for (const [id, houseCount] of grants) {
        if (houseCount > 0) {
            market.houses = Math.max(0, market.houses - houseCount);
        }
        game.propertyOwnership.SetValue(id, { owner: target.pID, houseCount });
    }
    game.net.SetTableValue("misc", "housing_market", market);

    const held = [...(target.jailCards ?? [])];
    let grantedDeck: Deck | undefined;
    if (held.indexOf("chance") >= 0) {
        grantedDeck = "chance";
    } else if (held.indexOf("communitychest") >= 0) {
        grantedDeck = "communitychest";
    } else {
        for (const deck of ["chance", "communitychest"] as Deck[]) {
            const index = game.decks[deck].findIndex((card) => card.type === "fuckjail");
            if (index >= 0) {
                game.decks[deck].splice(index, 1);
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
    game.SavePlayer(target);

    const tax = TilesObj["tax1"];
    const taxCost = tax && tax.type === "tax" ? tax.cost : 200;
    game.net.SetTableValue("misc", "current_turn", {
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
function debugBankruptPlayer(game: DebugHost, args: string[]): void {
    const current = game.GetCurrentPlayerState();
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
    const target = game.playerState.GetValue(debtorId);
    const creditorState = game.playerState.GetValue(creditorId);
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
        if (!game.IsPurchasableTile(TilesObj[id])) {
            print("bankruptplayer: missing tile", id);
            return;
        }
    }
    if (!game.IsPurchasableTile(TilesObj[creditorGrant])) {
        print("bankruptplayer: missing tile", creditorGrant);
        return;
    }
    const desired = new Set(grants.map(([id]) => id));
    desired.add(creditorGrant);
    const market = game.net.GetTableValue("misc", "housing_market");
    const returnBuildings = (_id: PurchasableTiles, state: PropertyOwnership) => {
        if (state.houseCount === 5) {
            market.hotels += 1;
        } else if (state.houseCount > 0) {
            market.houses += state.houseCount;
        }
        game.ClearOwnedTileProps(_id);
    };
    for (const [id, state] of Object.entries(game.propertyOwnership.GetAllValues()) as [PurchasableTiles, PropertyOwnership][]) {
        if (state.owner === target.pID || state.owner === creditorState.pID || desired.has(id)) {
            returnBuildings(id, state);
            if (!desired.has(id)) {
                game.propertyOwnership.SetValue(id, { owner: -1, houseCount: 0 });
            }
        }
    }
    for (const [id, houseCount] of grants) {
        if (houseCount > 0) {
            market.houses = Math.max(0, market.houses - houseCount);
        }
        game.propertyOwnership.SetValue(id, { owner: target.pID, houseCount });
    }
    game.propertyOwnership.SetValue(creditorGrant, { owner: creditorState.pID, houseCount: 0 });
    game.net.SetTableValue("misc", "housing_market", market);

    const held = [...(target.jailCards ?? [])];
    let grantedDeck: Deck | undefined;
    if (held.indexOf("chance") >= 0) {
        grantedDeck = "chance";
    } else if (held.indexOf("communitychest") >= 0) {
        grantedDeck = "communitychest";
    } else {
        for (const deck of ["chance", "communitychest"] as Deck[]) {
            const index = game.decks[deck].findIndex((card) => card.type === "fuckjail");
            if (index >= 0) {
                game.decks[deck].splice(index, 1);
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
    game.SavePlayer(target);

    game.net.SetTableValue("misc", "ui_state", { type: "n/a" });
    game.net.SetTableValue("misc", "current_turn", {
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

/**
 * Put `pID` (default: official turn player) on an unaffordable Chairman card_result, with a known
 * mix of mortgaged / vacant / built titles plus a jail card, ready for confirm-bankrupt → everyone.
 */
function debugBankruptEveryone(game: DebugHost, args: string[]): void {
    const current = game.GetCurrentPlayerState();
    const pID = args[0] !== undefined && args[0] !== "" ? Number(args[0]) : current.pID;
    if (!Number.isFinite(pID)) {
        print("Usage: monopolis_debug bankrupteveryone [pID]");
        return;
    }
    const target = game.playerState.GetValue(pID);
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
        if (!game.IsPurchasableTile(TilesObj[id])) {
            print("bankrupteveryone: missing tile", id);
            return;
        }
    }
    const desired = new Set(grants.map(([id]) => id));
    const market = game.net.GetTableValue("misc", "housing_market");
    const returnBuildings = (id: PurchasableTiles, state: PropertyOwnership) => {
        if (state.houseCount === 5) {
            market.hotels += 1;
        } else if (state.houseCount > 0) {
            market.houses += state.houseCount;
        }
        game.ClearOwnedTileProps(id);
    };
    for (const [id, state] of Object.entries(game.propertyOwnership.GetAllValues()) as [PurchasableTiles, PropertyOwnership][]) {
        if (state.owner === target.pID || desired.has(id)) {
            returnBuildings(id, state);
            if (!desired.has(id)) {
                game.propertyOwnership.SetValue(id, { owner: -1, houseCount: 0 });
            }
        }
    }
    for (const [id, houseCount] of grants) {
        if (houseCount > 0) {
            market.houses = Math.max(0, market.houses - houseCount);
        }
        game.propertyOwnership.SetValue(id, { owner: target.pID, houseCount });
    }
    game.net.SetTableValue("misc", "housing_market", market);

    const held = [...(target.jailCards ?? [])];
    let grantedDeck: Deck | undefined;
    if (held.indexOf("chance") >= 0) {
        grantedDeck = "chance";
    } else if (held.indexOf("communitychest") >= 0) {
        grantedDeck = "communitychest";
    } else {
        for (const deck of ["chance", "communitychest"] as Deck[]) {
            const index = game.decks[deck].findIndex((card) => card.type === "fuckjail");
            if (index >= 0) {
                game.decks[deck].splice(index, 1);
                grantedDeck = deck;
                break;
            }
        }
        if (!grantedDeck) {
            grantedDeck = "chance";
        }
        target.jailCards = [...held, grantedDeck];
    }

    // Cash 6 makes estate 476 among 3 others (base 158, rem 2) so round-robin odd dollars differ from
    // dumping the whole remainder on the drawer's left.
    target.money = 6;
    game.SavePlayer(target);

    const others = Object.values(game.playerState.GetAllValues()).filter(
        (ps) => ps.alive && ps.pID !== target.pID,
    );
    const perPlayer = 50;
    const amount = perPlayer * others.length;
    // brown1 mortgaged buyback 30 + railroad1 200 + magenta1 vacant after houses sold:
    // houses 2 * housePrice 100 / 2 = 100 building cash; magenta buyback 140; total buyback 370 + buildings 100 + cash 6.
    game.net.SetTableValue("misc", "ui_state", { type: "n/a" });
    game.net.SetTableValue("misc", "current_turn", {
        pID: target.pID,
        type: "card_result",
        rolls: current.turnState.rolls,
        deck: "chance",
        card: { type: "money_lose_others", value: perPlayer, text: "CHANCE_Chairman" },
    });
    print(
        "bankrupteveryone",
        target.pID,
        "debt", amount,
        "others", others.map((ps) => ps.pID).join(","),
        "money", 6,
        "titles magenta1 houses 2, brown1 mortgaged, railroad1 vacant",
        "jailCard", grantedDeck,
        "expectedBuildingCash", 100,
        "expectedBuyback", 30 + 200 + 140,
        "expectedEstate", 6 + 100 + 370,
        "expectedShares", "159,159,158",
        "market", JSON.stringify(market),
    );
}

function parseResumeArg(game: DebugHost, token: string | undefined, fallback: QueueResume, currentPID: PlayerID, rolls: Array<{dice1: number, dice2: number}>): QueueResume {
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

function parseDebugQueueTask(game: DebugHost, args: string[], currentPID: PlayerID): { task: QueueTask; rest: string[] } | undefined {
    const kind = args[0];
    if (kind === "auction") {
        const property = (args[1] ?? "brown1") as PurchasableTiles;
        if (!game.IsPurchasableTile(TilesObj[property])) {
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
        if (!game.IsPurchasableTile(TilesObj[property])) {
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

function debugQueue(game: DebugHost, _player: Player, args: string[]): void {
    const current = game.GetCurrentPlayerState();
    const sub = args[0];
    if (sub === undefined || sub === "" || sub === "print" || sub === "status") {
        const q = getTaskQueue(game.net);
        print("current_turn", JSON.stringify(current.turnState));
        print("resume", q.resume ? JSON.stringify(q.resume) : "(none)");
        print("tasks", JSON.stringify(q.tasks));
        return;
    }
    if (sub === "complete") {
        game.CompleteQueueTask();
        const q = getTaskQueue(game.net);
        print("current_turn", JSON.stringify(game.net.GetTableValue("misc", "current_turn")));
        print("resume", q.resume ? JSON.stringify(q.resume) : "(none)");
        print("tasks", JSON.stringify(q.tasks));
        return;
    }
    if (sub === "enqueue" || sub === "unshift") {
        const parsed = parseDebugQueueTask(game, args.slice(1), current.pID);
        if (!parsed) {
            return;
        }
        const fallback = game.DefaultQueueResume();
        const resume = parseResumeArg(game, parsed.rest[0], fallback, current.pID, current.turnState.rolls);
        const q = sub === "unshift"
            ? unshiftTasks(game.net, [parsed.task], resume)
            : enqueueTask(game.net, parsed.task, resume);
        print(sub, parsed.task.type, parsed.task.id, "count", q.tasks.length, "resume", q.resume?.mode ?? "(none)");
        if (q.tasks[0] && q.tasks[0].id === parsed.task.id && parsed.task.type === "auction") {
            if (parsed.task.building) {
                game.OpenAuctionTable({ kind: "building", building: parsed.task.building, property: parsed.task.property }, parsed.task.firstBidder);
            } else if (parsed.task.property) {
                game.OpenAuctionTable({ kind: "property", property: parsed.task.property }, parsed.task.firstBidder);
            }
        }
        return;
    }
    print("Unknown queue subcommand", sub);
    print("Usage: monopolis_debug queue | enqueue | unshift | complete");
}
