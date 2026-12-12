/// <reference path="../common/common.ts" />
// Right-click "Send to…" menus for properties, Get Out of Jail Free cards, and souls.
//
// The shell and the player row live in tradesend.xml. This file fills the labels, loads one
// TradeSendRow snippet per other player, and sends the same trade commands as a drag.
// ContextMenuScript anchors to the cell and closes on Escape or a click outside.
//
// A later layout calls the same BindTrade* functions. Seats are the visible
// #TradePlayerSlots children, each with pID on the slot.

interface ContextMenuScriptPanel extends Panel {
    GetContentsPanel(): Panel;
}

interface TradeMenuPlayer {
    pID: PlayerID;
    money: number;
    alive: boolean;
    heroId: number;
    name: string;
}

interface TradeMenuSeat {
    pID: PlayerID;
    name: string;
    heroId: number;
}

function CloseTradeSendMenu() {
    $.DispatchEvent("DismissAllContextMenus");
}

type TradeSendEvent =
    | { type: "add_property"; property: PurchasableTiles; from: PlayerID; to: PlayerID }
    | { type: "remove_property"; property: PurchasableTiles }
    | { type: "add_money"; money: number; from: PlayerID; to: PlayerID }
    | { type: "add_jailcard"; deck: Deck; from: PlayerID; to: PlayerID }
    | { type: "remove_jailcard"; deck: Deck };

function SendTrade(event: TradeSendEvent) {
    $.DispatchEvent("CitadelConCommand", `monopolis_trade ${JSON.stringify(event)}`);
}

function ReadMenuRoute(name: string): any {
    const raw = $.GetContextPanel().GetAttributeString(`modlock_route_${name}`, "");
    if (raw === "") return undefined;
    try {
        return JSON.parse(raw);
    } catch (e) {
        return undefined;
    }
}

function TradeMenuPlayers(): TradeMenuPlayer[] {
    const raw = ReadMenuRoute("player_state");
    const players: TradeMenuPlayer[] = [];
    if (!raw || typeof raw !== "object") return players;
    for (const value of Object.values(raw as Record<string, any>)) {
        if (!value || typeof value.pID !== "number") continue;
        const connection = value.connection;
        const name = connection && connection.name ? String(connection.name) : "";
        players.push({
            pID: value.pID,
            money: Number(value.money) || 0,
            alive: value.alive !== false,
            heroId: Number(value.heroId) || 0,
            name,
        });
    }
    return players;
}

function TradeMenuPlayer(pID: PlayerID): TradeMenuPlayer | undefined {
    for (const player of TradeMenuPlayers()) {
        if (player.pID === pID) return player;
    }
    return undefined;
}

/** Seated players other than the giver, in slot order, skipping hidden and dead seats. */
function TradeMenuSeats(from: PlayerID): TradeMenuSeat[] {
    const slots = $("#TradePlayerSlots");
    if (!slots) return [];
    const seats: TradeMenuSeat[] = [];
    for (const slot of slots.Children()) {
        if (slot.BHasClass("Hidden")) continue;
        const pID = (slot.Data() as { pID?: PlayerID }).pID;
        if (typeof pID !== "number" || pID === from) continue;
        const player = TradeMenuPlayer(pID);
        if (player && !player.alive) continue;
        const label = slot.FindChildTraverse("PlayerName") as LabelPanel | null;
        const shown = label ? label.text : "";
        const name = shown !== "" ? shown : (player && player.name !== "" ? player.name : "Player " + pID);
        seats.push({ pID, name, heroId: player ? player.heroId : 0 });
    }
    return seats;
}

function TradeMenuOffers(): TradeOffers[] {
    const raw = ReadMenuRoute("trade");
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.offers)) return [];
    return raw.offers as TradeOffers[];
}

/** Souls already on the one line from this giver to this recipient. */
function MoneyBetween(offers: TradeOffers[], from: PlayerID, to: PlayerID): number {
    let total = 0;
    for (const offer of offers) {
        if (offer.type === "money" && offer.from === from && offer.to === to) total += offer.money;
    }
    return total;
}

/** Souls this giver has already committed, across every recipient. */
function MoneyOfferedBy(offers: TradeOffers[], from: PlayerID): number {
    let total = 0;
    for (const offer of offers) {
        if (offer.type === "money" && offer.from === from) total += offer.money;
    }
    return total;
}

/**
 * How many more souls this giver can add. add_money sums onto the pair's one line, and the
 * server refuses when that line plus the giver's other lines would pass their cash.
 */
function MoneyRoom(cash: number, offers: TradeOffers[], from: PlayerID): number {
    const room = cash - MoneyOfferedBy(offers, from);
    return room > 0 ? Math.floor(room) : 0;
}

/** The amount the souls entry shows. Not reduced to what the giver can afford. */
function SpecifiedSendAmount(amount: number): number {
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    return Math.floor(amount);
}

const INLINE_GOLD = '<img class="inlinegold" src="s2r://panorama/images/hud/icons/icon_soul.vsvg" />';

function SoulsHtml(amount: number): string {
    return INLINE_GOLD + "\u2060" + amount.toFixed(0);
}

function TileSwatch(tile: PurchasableTiles): string {
    const def = TilesObj[tile];
    return def.type === "property" ? def.category : def.type;
}

function TilePrice(tile: PurchasableTiles): number {
    const def = TilesObj[tile];
    return "purchasePrice" in def ? def.purchasePrice : 0;
}

function TileMortgaged(tile: PurchasableTiles): boolean {
    const ownership = ReadMenuRoute("property_ownership") as Record<string, PropertyOwnership> | undefined;
    const state = ownership ? ownership[tile] : undefined;
    return !!state && state.houseCount === -1;
}

function JailIcon(deck: Deck): string {
    return deck === "chance"
        ? "s2r://panorama/images/icons/icon_info.vsvg"
        : "s2r://panorama/images/icons/icon_treasure.vsvg";
}

function ReadMoneyEntry(panel: NumberEntryPanel): number {
    const shown = String((panel as any).text ?? "").trim();
    if (shown !== "") {
        const n = Number(shown);
        if (Number.isFinite(n)) return n;
    }
    const value = Number(panel.value);
    return Number.isFinite(value) ? value : 0;
}

interface SendMenu {
    kind: "property" | "jail" | "money";
    from: PlayerID;
    tile?: PurchasableTiles;
    deck?: Deck;
}

function OfferOf(menu: SendMenu, offers: TradeOffers[]): PropertyTradeOffer | JailCardTradeOffer | undefined {
    for (const offer of offers) {
        if (menu.kind === "property" && offer.type === "property" && offer.property === menu.tile) return offer;
        if (menu.kind === "jail" && offer.type === "jailcard" && offer.deck === menu.deck) return offer;
    }
    return undefined;
}

/** The preview loads a layout after this call returns. The game loads it immediately. */
function WhenMenuReady(contents: Panel, fill: () => void) {
    let tries = 0;
    const tick = () => {
        if (!contents.IsValid()) return;
        if (contents.FindChild("TradeSendHeading")) {
            fill();
            return;
        }
        if (tries++ > 40) return;
        $.Schedule(0.05, tick);
    };
    tick();
}

function FillSendHeader(contents: Panel, menu: SendMenu) {
    const swatch = contents.FindChildTraverse("TradeSendSwatch");
    const slash = contents.FindChildTraverse("TradeSendSlash");
    const jail = contents.FindChildTraverse("TradeSendJail");
    const soul = contents.FindChildTraverse("TradeSendSoul");
    const name = contents.FindChildTraverse("TradeSendItemName") as LabelPanel | null;
    const meta = contents.FindChildTraverse("TradeSendItemMeta") as LabelPanel | null;
    const header = contents.FindChild("TradeSendHeader");
    if (swatch) swatch.SetHasClass("Hidden", menu.kind !== "property");
    if (jail) jail.SetHasClass("Hidden", menu.kind !== "jail");
    if (soul) soul.SetHasClass("Hidden", menu.kind !== "money");
    if (menu.kind === "property" && menu.tile && swatch && name && meta) {
        const colour = TileSwatch(menu.tile);
        swatch.AddClass(colour);
        if (header) header.AddClass(colour);
        const mortgaged = TileMortgaged(menu.tile);
        if (slash) slash.SetHasClass("Hidden", !mortgaged);
        name.text = locale[`tile_${menu.tile}`];
        const price = TilePrice(menu.tile);
        const mortgage = Math.floor(price / 2);
        meta.html = true;
        meta.text = `Price ${SoulsHtml(price)}. Mortgage ${SoulsHtml(mortgage)}.` + (mortgaged ? " Mortgaged." : "");
        return;
    }
    if (menu.kind === "jail" && menu.deck && jail && name && meta) {
        jail.AddClass(menu.deck);
        if (header) header.AddClass(menu.deck);
        const icon = jail.FindChildTraverse("TradeSendJailIcon") as ImagePanel | null;
        if (icon) icon.SetImage(JailIcon(menu.deck));
        name.text = "Get Out of Jail Free";
        meta.text = (menu.deck === "chance" ? "Chance" : "Community Chest") + " card";
        return;
    }
    const player = TradeMenuPlayer(menu.from);
    const cash = player ? player.money : 0;
    const who = player && player.name !== "" ? player.name : "Player " + menu.from;
    if (header) header.AddClass("souls");
    if (name) name.text = "Souls";
    if (meta) {
        meta.html = true;
        meta.text = `${who} has ${SoulsHtml(cash)}`;
    }
}

function FillTradeSendMenu(contents: Panel, menu: SendMenu, startAmount: number) {
    const offers = TradeMenuOffers();
    const existing = OfferOf(menu, offers);
    FillSendHeader(contents, menu);
    const heading = contents.FindChild("TradeSendHeading") as LabelPanel | null;
    if (heading) {
        heading.text = menu.kind === "property" ? "Send property to…"
            : menu.kind === "jail" ? "Send jail card to…"
            : "Send souls to…";
    }
    const rows = contents.FindChild("TradeSendRows");
    if (!rows) return;
    const room = MoneyRoom(TradeMenuPlayer(menu.from)?.money ?? 0, offers, menu.from);
    const send = menu.kind === "money" ? SpecifiedSendAmount(startAmount) : 0;
    const over = menu.kind === "money" && send > room;
    // A property or jail card is already in one offer. Another add is rejected, so only the
    // current recipient stays active, and the other rows do not send.
    const offeredTo = existing ? existing.to : undefined;
    let focused = false;
    for (const seat of TradeMenuSeats(menu.from)) {
        const row = $.CreatePanel("Button", rows, "TradeSendTo_" + seat.pID);
        row.BLoadLayoutSnippet("TradeSendRow");
        const hero = row.FindChildTraverse("TradeSendHero") as CitadelHeroImagePanel | null;
        if (hero && seat.heroId) hero.SetHeroID(seat.heroId);
        const name = row.FindChildTraverse("TradeSendName") as LabelPanel | null;
        if (name) name.text = seat.name;
        const detail = row.FindChildTraverse("TradeSendDetail") as LabelPanel | null;
        const cue = row.FindChildTraverse("TradeSendCue") as LabelPanel | null;
        const offeredHere = offeredTo === seat.pID;
        if (offeredTo !== undefined && offeredHere) {
            row.AddClass("Offered");
            if (detail) {
                detail.RemoveClass("Hidden");
                detail.text = "Offered";
            }
            if (cue) cue.text = "✓";
        } else if (offeredTo !== undefined) {
            row.AddClass("Taken");
            row.enabled = false;
        } else if (menu.kind === "money" && detail) {
            const already = MoneyBetween(offers, menu.from, seat.pID);
            detail.RemoveClass("Hidden");
            detail.html = true;
            detail.SetHasClass("poor", over);
            if (already > 0 && send > 0) detail.text = `Send additional ${SoulsHtml(send)} totalling ${SoulsHtml(already + send)}`;
            else if (send > 0) detail.text = `Send ${SoulsHtml(send)}`;
            else detail.text = "Nothing to send";
        }
        const to = seat.pID;
        if (offeredTo === undefined) {
            row.SetPanelEvent("onactivate", () => {
                if (menu.kind === "property" && menu.tile) {
                    SendTrade({ type: "add_property", property: menu.tile, from: menu.from, to });
                } else if (menu.kind === "jail" && menu.deck) {
                    SendTrade({ type: "add_jailcard", deck: menu.deck, from: menu.from, to });
                } else if (send > 0 && !over) {
                    // Adds onto the one line for this pair. The row text is the amount they asked for.
                    SendTrade({ type: "add_money", money: send, from: menu.from, to });
                } else {
                    return;
                }
                CloseTradeSendMenu();
            });
        }
        if (!focused && (offeredHere || offeredTo === undefined)) {
            row.SetFocus();
            focused = true;
        }
    }
    const back = contents.FindChild("TradeSendReturn");
    const showReturn = !!existing && menu.kind !== "money";
    if (back) {
        back.SetHasClass("Hidden", !showReturn);
        if (showReturn) {
            back.SetPanelEvent("onactivate", () => {
                if (menu.kind === "property" && menu.tile) SendTrade({ type: "remove_property", property: menu.tile });
                else if (menu.kind === "jail" && menu.deck) SendTrade({ type: "remove_jailcard", deck: menu.deck });
                CloseTradeSendMenu();
            });
        }
    }
}

function OpenTradeSendMenu(anchor: Panel, menu: SendMenu, startAmount: number) {
    CloseTradeSendMenu();
    anchor.style.contextMenuPosition = "bottom";
    const popup = $.CreatePanel("ContextMenuScript", anchor, "TradeSendMenu") as ContextMenuScriptPanel;
    const contents = popup.GetContentsPanel();
    contents.AddClass("TradeSendMenu");
    contents.BLoadLayout("file://{resources}/layout/{addon}/tradesend.xml", false, false);
    contents.SetPanelEvent("oncancel", CloseTradeSendMenu);
    WhenMenuReady(contents, () => FillTradeSendMenu(contents, menu, startAmount));
}

/** Right-click an owned trade tile to send that property to another player. */
function BindTradeTileContextMenu(panel: Panel) {
    panel.SetPanelEvent("oncontextmenu", () => {
        if (panel.BHasClass("GroupLocked") || !panel.BHasClass("Owner")) return;
        const data = panel.Data() as { tile?: PurchasableTiles; pID?: PlayerID };
        if (typeof data.pID !== "number" || !data.tile) return;
        OpenTradeSendMenu(panel, { kind: "property", from: data.pID, tile: data.tile }, 0);
    });
}

/** Right-click a Get Out of Jail Free card in a trade slot. */
function BindTradeJailCardContextMenu(panel: Panel) {
    panel.SetPanelEvent("oncontextmenu", () => {
        const data = panel.Data() as { deck?: Deck; pID?: PlayerID };
        if (typeof data.pID !== "number" || (data.deck !== "chance" && data.deck !== "communitychest")) return;
        OpenTradeSendMenu(panel, { kind: "jail", from: data.pID, deck: data.deck }, 0);
    });
}

/** Right-click a souls entry. Each row says what sending the entry's current amount would do. */
function BindTradeMoneyContextMenu(panel: NumberEntryPanel) {
    panel.SetPanelEvent("oncontextmenu", () => {
        const from = (panel.Data() as { pID?: PlayerID }).pID;
        if (typeof from !== "number") return;
        OpenTradeSendMenu(panel, { kind: "money", from }, ReadMoneyEntry(panel));
    });
}
