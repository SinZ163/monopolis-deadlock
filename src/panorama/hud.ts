(() => {
    for (let pID of Array(6).keys()) {
        let existingPanel = $(`#MoneyTable_${pID}`);
        if (!existingPanel) {
            $.Msg("MoneyTable for pID", pID, "deos not exist?");
            existingPanel = $.CreatePanel("Panel", $("#MoneyTable"), `MoneyTable_${pID}`);
            existingPanel.AddClass("Hidden");

            existingPanel.BLoadLayoutSnippet("MoneyTableRow");
            var propertyContainer = $.CreatePanel("Panel", existingPanel.FindChildTraverse("PlayerContents")!, `MoneyPropertyContainer_${pID}`);
            propertyContainer.AddClass("MoneyPropertyContainer");
        }
        let existingTradePanel = $(`#TradePlayerSlot_${pID}`);
        if (!existingTradePanel) {
            $.Msg("TradePlayerSlot for pID", pID, "does not exist?", );
            existingTradePanel = $.CreatePanel("Panel", $("#TradePlayerSlots"), `TradePlayerSlot_${pID}`);
            existingTradePanel.BLoadLayoutSnippet("TradePlayerSlotEntry");
            existingTradePanel.AddClass("Hidden");

            (existingTradePanel.FindChildTraverse("PlayerImage") as CitadelAvatarImagePanel).steamid = "0";
            (existingTradePanel.FindChildTraverse("PlayerName") as CitadelUserNamePanel).steamid = "0";
            const tradeBody = existingTradePanel.FindChildTraverse("TradePlayerBody")!;
            const propertyContainer = $.CreatePanel("Panel", tradeBody, `TradePropertyContainer_${pID}`);
            propertyContainer.AddClass("TradePropertyContainer");
            $.RegisterEventHandler("DragEnter", propertyContainer, (_p: Panel, d: Panel) => OnTradePropertyDragEnter(propertyContainer, d));
            $.RegisterEventHandler("DragLeave", propertyContainer, (_p: Panel, d: Panel) => OnTradePropertyDragLeave(propertyContainer, d));
            $.RegisterEventHandler("DragDrop", propertyContainer, (_p: Panel, d: Panel) => OnTradePropertyDragDrop(propertyContainer, d));
            (propertyContainer.Data() as any).pID = pID;
            // The whole slot takes drops too, so a drop on the player's header or money entry counts.
            // Panorama passes the panel under the cursor (which may be an id-less child such as the money text), so bind the registered panel.
            const tradeSlot = existingTradePanel;
            $.RegisterEventHandler("DragDrop", tradeSlot, (_p: Panel, d: Panel) => OnTradePropertyDragDrop(tradeSlot, d));
            (existingTradePanel.Data() as any).pID = pID;
            const moneyContainer = existingTradePanel.FindChildTraverse("TransferMoney") as NumberEntryPanel;
            const pill = existingTradePanel.FindChildTraverse("TradeMoneyPill")!;
            moneyContainer.value = 0;
            $.RegisterEventHandler("DragStart", pill, OnTradeMoneyDragStart);
            $.RegisterEventHandler("DragEnd", pill, OnTradeMoneyDragEnd);
            (pill.Data() as any).pID = pID;
            (moneyContainer.Data() as any).pID = pID;
            moneyContainer.SetPanelEvent("onvaluechanged", () => SyncTradeMoneyPill(moneyContainer));
            SyncTradeMoneyPill(moneyContainer);
            pill.SetPanelEvent("onmouseover", () => {
                const poor = pill.GetParent()?.BHasClass("Poor") === true;
                $.DispatchEvent("UIShowTextTooltip", pill, poor ? "Not enough souls" : "Drag onto a player");
            });
            pill.SetPanelEvent("onmouseout", () => {
                $.DispatchEvent("UIHideTextTooltip");
            });
        }
        const moneyEntry = existingTradePanel.FindChildTraverse("TransferMoney") as NumberEntryPanel;
        const moneyPill = existingTradePanel.FindChildTraverse("TradeMoneyPill");
        if (moneyEntry) BindTradeMoneyContextMenu(moneyEntry);
        if (moneyPill) BindTradeMoneyContextMenu(moneyPill);
    }
    SyncTradeSlotChrome();
})();

/**
 * The current value of a route as JSON, or {} when there is none. A route the server cleared (pregame
 * routes undefined for the match tables) leaves the attribute as "", which JSON.parse would throw on.
 */
function ReadRoute(name: string): any {
    const raw = $.GetContextPanel().GetAttributeString(`modlock_route_${name}`, "");
    if (raw === "") return {};
    try {
        return JSON.parse(raw);
    } catch (e) {
        return {};
    }
}

Modlock.route("price_definition", (priceDefs) => {
    if (!priceDefs) return;
    let purchasabletiles = Object.entries(TilesObj).filter(([k,v]) => v.type === "property" || v.type === "railroad" || v.type === "utility") as Array<[PurchasableTiles, PropertyDefinition|RailroadDefinition|UtilityDefinition]>;
    for (let [tileStr, tileInfo] of purchasabletiles.sort((a,b) => (a[1].categoryId - b[1].categoryId) === 0 ? a[1].index - b[1].index : a[1].categoryId - b[1].categoryId)) {

        if (tileInfo.type !== "property" && tileInfo.type !== "railroad" && tileInfo.type !== "utility") {
            continue;
        }
        let tile = tileStr as PurchasableTiles;

        // price_definition arrives again for every match (pregame clears the match routes) and after a
        // hot reload, so reuse the panels built last time instead of appending duplicates by id.
        let panel = $("#PropertyManagement").FindChild(`PropertyManagement_${tile}`);
        if (!panel) {
            panel = $.CreatePanel("Panel", $("#PropertyManagement"), `PropertyManagement_${tile}`);
            panel.BLoadLayoutSnippet("PropertyManagementRow");
            (panel.FindChildTraverse("PropertyName") as LabelPanel).text = locale[`tile_${tile}`];
            panel.FindChildTraverse("BuyHouse")?.SetPanelEvent("onactivate", () => AddHouse(tile));
            panel.FindChildTraverse("SellHouse")?.SetPanelEvent("onactivate", () => RemoveHouse(tile));
        }
        let colourPanel = panel.FindChildTraverse("PropertyColour");
        if (!colourPanel) return;
        switch (tile) {
            case "brown1":
            case "brown2":
                colourPanel.AddClass("brown");
                break;
            case "teal1":
            case "teal2":
            case "teal3":
                colourPanel.AddClass("teal");
                break;
            case "magenta1":
            case "magenta2":
            case "magenta3":
                colourPanel.AddClass("magenta");
                break;
            case "orange1":
            case "orange2":
            case "orange3":
                colourPanel.AddClass("orange");
                break;
            case "red1":
            case "red2":
            case "red3":
                colourPanel.AddClass("red");
                break;
            case "yellow1":
            case "yellow2":
            case "yellow3":
                colourPanel.AddClass("yellow");
                break;
            case "green1":
            case "green2":
            case "green3":
                colourPanel.AddClass("green");
                break;
            case "blue1":
            case "blue2":
                colourPanel.AddClass("blue");
                break;
            case "railroad1":
            case "railroad2":
            case "railroad3":
            case "railroad4":
                colourPanel.AddClass("black");
                break;
            case "utility1":
            case "utility2":
                colourPanel.AddClass("white");
                break;
        }
        const playerStates = ReadRoute("player_state") as PanoramaPlayerState;
        for (let {pID} of Object.values(playerStates)) {
            let playerPropertyContainer = $(`#MoneyPropertyContainer_${pID}`);
            const categoryContainerId = `MoneyPropertyContainer_${pID}_${tileInfo.categoryId}`;
            let existingCategoryContainer = playerPropertyContainer.FindChildTraverse(categoryContainerId);
            if (!existingCategoryContainer) {
                existingCategoryContainer = $.CreatePanel("Panel", playerPropertyContainer, categoryContainerId);
                existingCategoryContainer.AddClass("MoneyPropertyCategoryContainer");
            }
            if (!existingCategoryContainer.FindChild(`MoneyProperty_${pID}_${tile}`)) {
                let propTile = $.CreatePanel("Panel", existingCategoryContainer, `MoneyProperty_${pID}_${tile}`);
                const CreateTooltip = () => {
                    const params = `property=${tile}`;
                    $.DispatchEvent(
                        'UIShowCustomLayoutParametersTooltip',
                        propTile,
                        'MonopolisPropertyTooltip',
                        'file://{resources}/layout/{addon}/property.xml',
                        params,
                    );
                };
                propTile.SetPanelEvent('onmouseover', CreateTooltip);
                propTile.SetPanelEvent('onmouseout', function() {
                    $.DispatchEvent('UIHideCustomLayoutTooltip', propTile, 'MonopolisPropertyTooltip');
                });
                propTile.AddClass(`MoneyPropertyCategoryCell`);
                propTile.AddClass(tileInfo.type === "property" ? tileInfo.category : tileInfo.type);
                $.CreatePanel("Panel", propTile, "Body");
                $.CreatePanel("Panel", propTile, "MortgageSlash");
            }
            
            const categoryTradeContainerId = `TradePlayerSlot_${pID}_${tileInfo.categoryId}`;
            let tradePropertyContainer = $(`#TradePropertyContainer_${pID}`);
            let groupColumn = tradePropertyContainer.FindChild(categoryTradeContainerId);
            if (!groupColumn) {
                groupColumn = $.CreatePanel("Panel", tradePropertyContainer, categoryTradeContainerId);
                groupColumn.BLoadLayoutSnippet("TradeGroupColumn");
            }
            const existingTradeCategoryContainer = groupColumn.FindChild("TradeTiles")!;
            if (!existingTradeCategoryContainer.FindChild(`TradeProperty_${pID}_${tile}`)) {
                let tradeTile = $.CreatePanel("Panel", existingTradeCategoryContainer, `TradeProperty_${pID}_${tile}`);
                tradeTile.BLoadLayoutSnippet("TradePropertyTile");
                tradeTile.SetDraggable(true);
                tradeTile.AddClass(tileInfo.type === "property" ? tileInfo.category : tileInfo.type);
                $.RegisterEventHandler("DragStart", tradeTile, OnTradePropertyDragStart);
                $.RegisterEventHandler("DragEnd", tradeTile, OnTradePropertyDragEnd);
                tradeTile.SetPanelEvent("onmouseover", () => {
                    if (!tradeTile.BHasClass("Owner")) return;
                    $.DispatchEvent(
                        "UIShowCustomLayoutParametersTooltip",
                        tradeTile,
                        "MonopolisPropertyTooltip",
                        "file://{resources}/layout/{addon}/property.xml",
                        `property=${tile}`,
                    );
                });
                tradeTile.SetPanelEvent("onmouseout", () => {
                    $.DispatchEvent("UIHideCustomLayoutTooltip", tradeTile, "MonopolisPropertyTooltip");
                });
                (tradeTile.Data() as any).category = tileInfo.type === "property" ? tileInfo.category : tileInfo.type;
                (tradeTile.Data() as any).tile = tile;
                (tradeTile.Data() as any).pID = pID;
            }
            const tradeTile = existingTradeCategoryContainer.FindChild(`TradeProperty_${pID}_${tile}`);
            if (tradeTile) BindTradeTileContextMenu(tradeTile);
            (existingTradeCategoryContainer.Data() as any).pID = pID;
            (groupColumn.Data() as any).pID = pID;
        }
    }
    RefreshTradeGroupLocks();
    RefreshTradeStripOffers();
});

// Declared before the first route: a route's handler runs as soon as it is registered, and the
// property_ownership one reads latestTurnState (a later declaration is a TDZ error in the layout script).
let latestTurnState: TurnState | undefined;
let latestPlayerStates: PanoramaPlayerState = {};
let latestUiState: UIState = { type: "n/a" };
let latestTaskQueue: TaskQueueState = { tasks: [] };
let latestSession: SessionView | undefined = undefined;

Modlock.route("property_ownership", (ownership: Record<PurchasableTiles, PropertyOwnership>) => {
    if (!ownership) return;
    for (let [key, property] of Object.entries(ownership)) {
        OnPropertyChanged(key as PurchasableTiles, property, ownership);
    }
    RefreshTradeGroupLocks();
    // A landing's outcome (buy / rent / roll / nothing owed) follows the owner, so re-render it.
    if (latestTurnState?.type === "landed") {
        renderTurn(latestTurnState);
    } else {
        refreshCaps();
    }
});

/** Title ownership for debt creditors; the route is the single source, nothing is mirrored. */
function readOwnership(): OwnershipMap {
    return (ReadRoute("property_ownership") as OwnershipMap | undefined) ?? {};
}

let latestAuction: AuctionState | undefined = undefined;

function ensureAuctionProperty(property: PurchasableTiles) {
    const showcaseContainer = $("#AuctionPropertyShowcase");
    if (!showcaseContainer) return;
    const existing = showcaseContainer.FindChild("AuctionProperty");
    if (existing && existing.GetAttributeString("property", "") === property) {
        return;
    }
    showcaseContainer.RemoveAndDeleteChildren();
    const auctionProperty = $.CreatePanel("Panel", showcaseContainer, "AuctionProperty");
    auctionProperty.SetAttributeString("property", property);
    auctionProperty.BLoadLayout("file://{resources}/layout/{addon}/property.xml", false, false);
    auctionProperty.AddClass("AuctionShowcase");
    for (const child of auctionProperty.Children()) {
        child.AddClass("AuctionShowcase");
    }
}

Modlock.route("auction", (auction: AuctionState) => {
    $.Msg("Auction| ", auction);
    if (!auction) return;
    latestAuction = auction;

    if (auction.property) {
        ensureAuctionProperty(auction.property);
    }
    $.Schedule(0, refreshCaps);
});

const AUCTION_FLOOR = 10;
/** Seat plate height (keep in sync with .AuctionPlate in hud.css). */
const AUCTION_PLATE = 104;
/** Left gutter for axis labels is 84px (keep in sync with #AuctionSeats padding-left and #AuctionListLabel width). */
/** Two-line axis label height (keep in sync with #AuctionListLabel / #AuctionScaleNote). */
const AUCTION_AXIS_LABEL = 42;
/** Fallback bar-area height if the podium has not laid out yet (keep in sync with #AuctionLines). */
const AUCTION_BAR_AREA = 352;
const AUCTION_BAR_MIN = 64;
/** Gap between the high-bid bar and the top of the bar area (ask / list labels). */
const AUCTION_BAR_HEADROOM = 12;
/** Matches the .AuctionBar height/opacity transition (1.0s) plus a frame. */
const AUCTION_VOID_MS = 1.1;

const AUCTION_GROUP_NAMES: Record<string, string> = {
    brown: "Brown", teal: "Light blue", magenta: "Pink", orange: "Orange",
    red: "Red", yellow: "Yellow", green: "Green", blue: "Dark blue",
    railroad: "Railroad", utility: "Utility",
};

function auctionAmount(amount: number): string {
    return locale["auction_amount"].replaceAll("{d:amount}", amount.toFixed(0));
}

function tileGroupClass(tile: PurchasableTiles): string {
    const def = TilesObj[tile];
    if (!def) return "";
    return def.type === "property" ? def.category : def.type;
}

function tileListPrice(tile: PurchasableTiles): number {
    const def = TilesObj[tile] as PropertyDefinition | RailroadDefinition | UtilityDefinition | undefined;
    return def && "purchasePrice" in def ? def.purchasePrice : 0;
}

/** Each bid adds its increment to the running ask, so a seat's standing bid is the running total after its latest entry. */
function auctionSeatTops(auction: AuctionState): Record<number, number> {
    const tops: Record<number, number> = {};
    let running = AUCTION_FLOOR;
    for (const bid of auction.historical_bids ?? []) {
        running += bid.amount;
        tops[bid.pID] = running;
    }
    // A bankrupt bidder's bid is void as soon as the auction says so (rollback/bankrupt log entry),
    // even if their player_state (alive=false) has not arrived yet.
    for (const entry of auction.log ?? []) {
        if (entry.type === "rollback" || entry.type === "bankrupt") delete tops[entry.pID];
    }
    return tops;
}

/** Axis-broken scale: once the ask passes ~2x the floor the axis starts at ~55% of it. */
function auctionScale(ask: number, listPrice: number, lowestBid?: number): { base: number, top: number } {
    // The floor must sit clearly below the lowest
    // standing bid. A base equal to the lowest bid (e.g. ask 110 -> base 60, bid 60) left
    // that bar at 0px of the scale and clipped its value label.
    let base = ask <= AUCTION_FLOOR ? 0 : Math.floor(ask * 0.55 / 10) * 10;
    if (lowestBid !== undefined && lowestBid > 0) {
        const below = Math.max(0, Math.floor((lowestBid - AUCTION_FLOOR) / 10) * 10);
        base = Math.min(base, below);
        if (lowestBid <= AUCTION_FLOOR * 2) base = 0;
    }
    const top = Math.max(ask * 1.08, listPrice * 1.04, AUCTION_FLOOR * 2, base + 20);
    return { base, top };
}

function auctionBarAreaPx(): number {
    const podium = $("#AuctionPodium");
    if (!podium) return AUCTION_BAR_AREA;
    // actuallayoutheight is in screen pixels. CSS/layout units are that divided by actualuiscale_y
    // (a 1440p or 4K HUD is typically a scaled 1080p layout). Subtract the plate only after the conversion.
    const scaleY = podium.actualuiscale_y || 1;
    const h = podium.actuallayoutheight / scaleY;
    if (h > AUCTION_PLATE + AUCTION_BAR_MIN) {
        // Never larger than the panel itself; a pre-layout or stale measure must not overflow the bar area.
        return Math.round(Math.min(h - AUCTION_PLATE, 540 - AUCTION_PLATE));
    }
    return AUCTION_BAR_AREA;
}

function auctionBarHeight(value: number, scale: { base: number, top: number }, area: number): number {
    const span = Math.max(1, scale.top - scale.base);
    const usable = Math.max(0, area - AUCTION_BAR_MIN - AUCTION_BAR_HEADROOM);
    const h = AUCTION_BAR_MIN + (value - scale.base) / span * usable;
    return Math.round(Math.max(AUCTION_BAR_MIN, Math.min(area, h)));
}

function setHeroOn(panel: Panel, heroId: number) {
    panel.SwitchClass("hero", `hero_${heroId}`);
    const image = panel.FindChildTraverse("HeroImage") as unknown as any;
    if (image && image.SetHeroID) image.SetHeroID(heroId);
}

function auctionSeatIds(auction: AuctionState): number[] {
    return Object.keys(auction.playerStates ?? {}).map((k) => Number.parseInt(k, 10)).filter((n) => !Number.isNaN(n)).sort((a, b) => a - b);
}

/** The auction table matching the head task, or undefined while the next table has not arrived yet. */
function currentAuctionFor(task: QueueTask | undefined): AuctionState | undefined {
    if (!task || task.type !== "auction" || !latestAuction) return undefined;
    if (latestAuction.property !== task.property) return undefined;
    return latestAuction;
}

/** An exception in one auction section must not stop the rest of the panel or refreshTaskChrome. */
function guarded(name: string, fn: () => void) {
    try {
        fn();
    } catch (e) {
        $.Msg("Auction| ", name, " failed: ", String(e));
    }
}

function renderAuction() {
    const screen = $("#AuctionScreen");
    if (!screen) return;
    const root = $.GetContextPanel();
    const task = headTask();
    const auction = currentAuctionFor(task);
    const result = auction ? auction.result : undefined;
    root.SetHasClass("AuctionFinalized", !!result);
    screen.SetHasClass("Finalized", !!result);
    screen.SetHasClass("Sold", !!result && result.type === "sold");
    screen.SetHasClass("NoSale", !!result && result.type === "no_sale");
    if (!task || task.type !== "auction" || !auction) return;

    // A new table (next queued title, or the same title re-opened) rebuilds the seats so bars grow from 0px again.
    const serial = auction.serial ?? 0;
    const tableKey = `${serial}:${auction.property}`;
    if (screen.GetAttributeString("auctiontable", "") !== tableKey) {
        screen.SetAttributeString("auctiontable", tableKey);
        $("#AuctionSeats").RemoveAndDeleteChildren();
    }

    const property = auction.property;
    const propertyName = locale[`tile_${property}`] ?? property;
    const listPrice = tileListPrice(property);
    const ask = auction.current_bid;
    const owner = auction.current_owner;
    const tops = auctionSeatTops(auction);
    const standing = Object.values(tops).filter((v) => v > 0);
    const lowestBid = standing.length > 0 ? Math.min(...standing) : undefined;
    const scale = auctionScale(ask, listPrice, lowestBid);
    const seats = auctionSeatIds(auction);

    guarded("property", () => ensureAuctionProperty(property));
    guarded("head", () => renderAuctionHead(auction, propertyName));
    guarded("lot", () => renderAuctionLot(auction));
    guarded("queue", () => renderAuctionQueue());

    // Axis: list price line, ask line, broken-axis note. Measure the live podium so the
    // high bid uses the height freed below the header (the chain/log row is gone).
    const area = auctionBarAreaPx();
    const lines = $("#AuctionLines");
    if (lines) lines.style.height = `${area}px`;
    // The podium resizes a frame after classes/children change (Finalized banner, wrapping Up next chips).
    // Re-measure then and redraw if the bar area moved, so bars and axis lines share one scale.
    $.Schedule(0.05, () => { if (auctionBarAreaPx() !== area) guarded("render", renderAuction); });
    const listLine = $("#AuctionListLine");
    const listY = auctionBarHeight(listPrice, scale, area);
    const askY = auctionBarHeight(ask, scale, area);
    const listLabel = $("#AuctionListLabel");
    // On-scale: line across the bars, annotation in the gutter at that height. Off-scale
    // (list below the broken axis): no stroke, label just above the scale note. At or above
    // the scale top (or a list that would sit past the top of the bar area): pin the line
    // and label to the top of the gutter, never above the bar area.
    const listOnScale = listPrice > scale.base && listPrice < scale.top;
    const listOffScale = listPrice > 0 && listPrice <= scale.base;
    const listAbove = listPrice > 0 && listPrice >= scale.top;
    const showList = listOnScale || listOffScale || listAbove;
    listLine.SetHasClass("Hidden", !showList);
    listLine.SetHasClass("OffScale", listOffScale);
    const lineY = listAbove ? area : (listOnScale ? Math.max(0, Math.min(area, listY)) : 0);
    listLine.style.marginBottom = `${lineY}px`;
    listLabel.SetHasClass("Hidden", !showList);
    ($("#AuctionListWord") as LabelPanel).text = locale["auction_list_price"];
    ($("#AuctionListValue") as LabelPanel).text = auctionAmount(listPrice);
    const askLine = $("#AuctionAskLine");
    askLine.SetHasClass("Hidden", owner === -1 || !!result);
    askLine.style.marginBottom = `${Math.max(0, Math.min(area, askY))}px`;
    const scaleNote = $("#AuctionScaleNote");
    const showScale = scale.base > 0;
    scaleNote.SetHasClass("Hidden", !showScale);
    ($("#AuctionScaleWord") as LabelPanel).text = locale["auction_scale_note"];
    ($("#AuctionScaleValue") as LabelPanel).text = auctionAmount(scale.base);
    // Labels are bottom-aligned and AUCTION_AXIS_LABEL tall; keep them fully inside [0, area].
    const maxLabelY = Math.max(0, area - AUCTION_AXIS_LABEL);
    let scaleY = 0;
    let labelY = 0;
    if (listAbove) {
        labelY = maxLabelY;
    } else if (listOnScale) {
        labelY = listY + 2;
        if (labelY > maxLabelY) {
            labelY = Math.max(0, listY - AUCTION_AXIS_LABEL);
        }
    } else if (listOffScale) {
        labelY = AUCTION_AXIS_LABEL + 2;
    }
    if (showScale && showList && labelY < scaleY + AUCTION_AXIS_LABEL + 18) {
        scaleY = 0;
        labelY = AUCTION_AXIS_LABEL + 2;
    }
    listLabel.style.marginBottom = `${Math.max(0, Math.min(maxLabelY, labelY))}px`;
    scaleNote.style.marginBottom = `${Math.max(0, Math.min(maxLabelY, scaleY))}px`;

    const seatsPanel = $("#AuctionSeats");
    for (const pID of seats) {
        renderAuctionSeat(seatsPanel, auction, pID, tops[pID], scale, area);
    }
    guarded("banner", () => renderAuctionBanner(auction, propertyName));
}

function renderAuctionHead(auction: AuctionState, propertyName: string) {
    const result = auction.result;
    ($("#AuctionAskLabel") as LabelPanel).text = locale["auction_ask"];
    ($("#AuctionValueText") as LabelPanel).text = auctionAmount(auction.current_bid);
    const lead = $("#AuctionLeadText") as LabelPanel;
    if (auction.current_owner !== -1) {
        lead.text = fillName(locale["auction_leads"], playerName(auction.current_owner));
    } else {
        lead.text = locale["auction_no_bids"];
    }
    lead.SetHasClass("Hidden", !!result);
    const pill = $("#AuctionStatusPill");
    pill.SetHasClass("Hidden", !result);
    ($("#AuctionStatusLabel") as LabelPanel).text = result ? locale[result.type === "sold" ? "auction_status_sold" : "auction_status_no_sale"] : "";
    // The hint only matters in the rare rollback case: a withdrawn player still holds the high bid.
    const ownerEntry = auction.current_owner !== -1 ? auction.playerStates[auction.current_owner as PlayerID] : undefined;
    const ownerPlayer = auction.current_owner !== -1 ? latestPlayerStates[auction.current_owner] : undefined;
    const standing = !!ownerEntry && ownerEntry.hasWithdrawn && !!ownerPlayer && ownerPlayer.alive;
    const hint = $("#AuctionHint") as LabelPanel;
    hint.text = locale["auction_hint"];
    hint.SetHasClass("Hidden", !standing || !!result);
}

function renderAuctionLot(auction: AuctionState) {
    const result = auction.result;
    ($("#AuctionLotBadgeLabel") as LabelPanel).text = locale[
        !result ? "auction_lot_badge_open" : (result.type === "sold" ? "auction_lot_badge_sold" : "auction_lot_badge_unsold")
    ];
    const def = TilesObj[auction.property] as PropertyDefinition | RailroadDefinition | UtilityDefinition | undefined;
    const rows = $("#AuctionSetRows");
    const title = $("#AuctionSetTitle") as LabelPanel;
    if (!def || (def.type !== "property" && def.type !== "railroad" && def.type !== "utility")) {
        rows.RemoveAndDeleteChildren();
        title.text = "";
        return;
    }
    const group = tileGroupClass(auction.property);
    title.text = locale["auction_set_title"].replaceAll("{s:group}", AUCTION_GROUP_NAMES[group] ?? group);
    const ownership = ReadRoute("property_ownership") as Record<PurchasableTiles, PropertyOwnership>;
    const info = getColourGroupInfo(def, -1, (id) => ownership[id] ?? { owner: -1, houseCount: 0 });
    const queued = new Set<string>();
    for (const t of (latestTaskQueue.tasks ?? []).slice(1)) {
        if (t.type === "auction") queued.add(t.property);
    }
    const wanted = info.titles.map((t) => t.id as string);
    if (rows.GetAttributeString("titles", "") !== wanted.join(",")) {
        rows.RemoveAndDeleteChildren();
        rows.SetAttributeString("titles", wanted.join(","));
    }
    for (const title of info.titles) {
        const id = title.id as PurchasableTiles;
        let row = rows.FindChild(`SetRow_${id}`);
        if (!row) {
            row = $.CreatePanel("Panel", rows, `SetRow_${id}`);
            row.BLoadLayoutSnippet("AuctionSetRow");
            for (const child of row.Children()) {
                if (child.BHasClass("AuctionSwatch")) child.AddClass(group);
            }
        }
        (row.FindChildTraverse("SetName") as LabelPanel).text = locale[`tile_${id}`] ?? id;
        const ownerLabel = row.FindChildTraverse("PlayerName") as LabelPanel;
        const status = row.FindChildTraverse("SetStatus") as LabelPanel;
        const isLot = id === auction.property;
        row.SetHasClass("Lot", isLot && !result);
        let ownerPID = -1;
        let statusText = "";
        if (isLot) {
            if (result && result.type === "sold") {
                ownerPID = result.pID;
            } else if (result) {
                statusText = locale["auction_set_stays"];
            } else {
                statusText = locale["auction_set_on_auction"];
            }
        } else if (queued.has(id)) {
            statusText = locale["auction_set_up_next"];
        } else {
            const o = ownership[id];
            if (o && o.owner >= 0) {
                ownerPID = o.owner;
            } else {
                statusText = locale["auction_set_unowned"];
            }
        }
        if (ownerPID >= 0) {
            const p = latestPlayerStates[ownerPID];
            ownerLabel.text = playerName(ownerPID);
            ownerLabel.RemoveClass("Hidden");
            if (p) row.SwitchClass("hero", `hero_${p.heroId}`);
        } else {
            ownerLabel.text = "";
            ownerLabel.AddClass("Hidden");
            row.SwitchClass("hero", "hero_none");
        }
        status.text = statusText;
        status.SetHasClass("Hidden", statusText === "");
    }
}

/** Bankruptcy-to-bank auctions queue the debtor's other titles; show them as chips. */
function renderAuctionQueue() {
    const queue = $("#AuctionQueue");
    const chips = $("#AuctionQueueChips");
    const upcoming = (latestTaskQueue.tasks ?? []).slice(1).filter((t): t is AuctionTask => t.type === "auction");
    queue.SetHasClass("Hidden", upcoming.length === 0);
    ($("#AuctionQueueTitle") as LabelPanel).text = locale["auction_queue_title"];
    const key = upcoming.map((t) => t.id).join(",");
    if (chips.GetAttributeString("tasks", "") === key) return;
    chips.SetAttributeString("tasks", key);
    chips.RemoveAndDeleteChildren();
    for (const t of upcoming) {
        const chip = $.CreatePanel("Panel", chips, `QueueChip_${t.id}`);
        chip.BLoadLayoutSnippet("AuctionQueueChip");
        for (const child of chip.Children()) {
            if (child.BHasClass("AuctionSwatch")) child.AddClass(tileGroupClass(t.property));
        }
        (chip.FindChildTraverse("ChipName") as LabelPanel).text = locale[`tile_${t.property}`] ?? t.property;
    }
}

function renderAuctionSeat(seatsPanel: Panel, auction: AuctionState, pID: number, top: number | undefined, scale: { base: number, top: number }, area: number) {
    const player = latestPlayerStates[pID];
    const result = auction.result;
    let seat = seatsPanel.FindChild(`AuctionSeat_${pID}`);
    let created = false;
    if (!seat) {
        seat = $.CreatePanel("Panel", seatsPanel, `AuctionSeat_${pID}`);
        seat.BLoadLayoutSnippet("AuctionSeat");
        seat.SetAttributeInt("renderedtop", 0);
        created = true;
    }
    if (player) setHeroOn(seat, player.heroId);
    (seat.FindChildTraverse("PlayerName") as LabelPanel).text = playerName(pID);

    const broke = (!!player && !player.alive)
        || (auction.log ?? []).some((e) => (e.type === "rollback" || e.type === "bankrupt") && e.pID === pID);
    const withdrawn = !broke && !!auction.playerStates[pID as PlayerID]?.hasWithdrawn;
    const acting = !result && !broke && !withdrawn && auction.current_bidder === pID;
    const leading = !broke && auction.current_owner === pID;
    const won = !!result && result.type === "sold" && result.pID === pID;
    seat.SetHasClass("Acting", acting);
    // "Bid stands" is only for a withdrawn player whose bid is still the top bid (rollback edge case);
    // an outbid withdrawn player just reads as out.
    const standing = withdrawn && leading;
    seat.SetHasClass("Withdrawn", withdrawn);
    seat.SetHasClass("Standing", standing);
    seat.SetHasClass("Broke", broke);
    seat.SetHasClass("Leading", leading && !result);
    seat.SetHasClass("Won", won);

    const tag = seat.FindChildTraverse("SeatTag") as LabelPanel;
    let tagKey = "auction_tag_in";
    if (acting) tagKey = "auction_tag_bidding";
    else if (won) tagKey = "auction_tag_sold";
    else if (withdrawn) tagKey = "auction_tag_withdrew";
    else if (broke) tagKey = "auction_tag_bankrupt";
    else if (leading && !result) tagKey = "auction_tag_leading";
    tag.text = locale[tagKey];
    tag.SwitchClass("tag", tagKey.replace("auction_tag_", "Tag_"));

    const bar = seat.FindChildTraverse("SeatBar")!;
    const flag = seat.FindChildTraverse("SeatFlag") as LabelPanel;
    const value = seat.FindChildTraverse("SeatValue") as LabelPanel;
    const sub = seat.FindChildTraverse("SeatSub") as LabelPanel;
    const noBid = seat.FindChildTraverse("SeatNoBid") as LabelPanel;
    const rendered = seat.GetAttributeInt("renderedtop", 0);
    // A bankrupt seat never holds a bid: whatever it showed is voided (shrinks to 0px and fades).
    const target = broke ? 0 : (top ?? 0);

    if (target > 0) {
        seat.RemoveClass("Voiding");
        seat.RemoveClass("NoBar");
        flag.text = won ? locale["auction_flag_sold"] : ((leading && !result) ? locale["auction_flag_high"] : "");
        flag.SetHasClass("Hidden", flag.text === "");
        value.text = auctionAmount(target);
        sub.text = standing ? locale["auction_bid_stands"] : "";
        sub.SetHasClass("Hidden", sub.text === "");
        noBid.AddClass("Hidden");
        const height = `${auctionBarHeight(target, scale, area)}px`;
        if (created || rendered === 0) {
            // Same as the old bid rows: start at 0px, then let the height transition run.
            bar.style.height = "0px";
            $.Schedule(0, () => { if (bar.IsValid()) bar.style.height = height; });
        } else {
            bar.style.height = height;
        }
        seat.SetAttributeInt("renderedtop", target);
        return;
    }

    if (rendered > 0 && !created) {
        // Rollback: keep the old value on the bar while it shrinks and fades.
        seat.AddClass("Voiding");
        flag.text = locale["auction_flag_void"];
        flag.RemoveClass("Hidden");
        sub.text = "";
        sub.AddClass("Hidden");
        bar.style.height = "0px";
        seat.SetAttributeInt("renderedtop", 0);
        $.Schedule(AUCTION_VOID_MS, () => {
            if (!seat || !seat.IsValid() || seat.GetAttributeInt("renderedtop", 0) !== 0) return;
            seat.AddClass("NoBar");
            seat.RemoveClass("Voiding");
        });
        noBid.AddClass("Hidden");
        return;
    }
    if (seat.BHasClass("Voiding")) return;
    seat.AddClass("NoBar");
    bar.style.height = "0px";
    seat.SetAttributeInt("renderedtop", 0);
    noBid.text = broke ? "" : locale[withdrawn ? "auction_passed" : "auction_no_bid"];
    noBid.SetHasClass("Hidden", noBid.text === "");
}

/** Seats in the order they are asked: from the opening bidder, round-robin. */
function renderAuctionBanner(auction: AuctionState, propertyName: string) {
    const text = $("#AuctionBannerText") as LabelPanel;
    const result = auction.result;
    if (!result) {
        text.text = "";
        return;
    }
    if (result.type === "sold") {
        text.text = fillName(locale["auction_banner_sold"], playerName(result.pID))
            .replaceAll("{s:property}", propertyName)
            .replaceAll("{d:amount}", result.amount.toFixed(0));
    } else {
        text.text = locale["auction_banner_no_sale"].replaceAll("{s:property}", propertyName);
    }
}

/** Hover text while a colour group cannot be traded because it has buildings. */
function setGroupLockTooltip(panel: Panel | null, locked: boolean) {
    if (!panel) return;
    if (locked) {
        const message = locale["trade_group_locked"];
        panel.SetPanelEvent("onmouseover", () => {
            $.DispatchEvent("UIShowTextTooltip", panel, message);
        });
        panel.SetPanelEvent("onmouseout", () => {
            $.DispatchEvent("UIHideTextTooltip");
        });
    } else {
        panel.SetPanelEvent("onmouseover", () => {});
        panel.SetPanelEvent("onmouseout", () => {
            $.DispatchEvent("UIHideTextTooltip");
        });
    }
}

/**
 * Any house or hotel on a full colour group locks every title in that group on the owner's card,
 * and leaves every other card unlocked. Vacant sisters are locked too, so they cannot be dragged.
 */
function RefreshTradeGroupLocks() {
    const ownership = ReadRoute("property_ownership") as Record<PurchasableTiles, PropertyOwnership>;
    const playerStates = ReadRoute("player_state") as PanoramaPlayerState;
    const seen: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(ownership)) {
        const tileDef = TilesObj[key as PurchasableTiles];
        if (!tileDef || (tileDef.type !== "property" && tileDef.type !== "railroad" && tileDef.type !== "utility")) continue;
        const groupKey = `${value.owner}:${tileDef.type === "property" ? tileDef.category : tileDef.type}`;
        if (seen[groupKey]) continue;
        seen[groupKey] = true;
        const locked = tradeGroupLocked(tileDef, value.owner, id => ownership[id]);
        const group = getColourGroupInfo(tileDef, value.owner, id => ownership[id]);
        for (const title of group.titles) {
            for (const player of Object.values(playerStates)) {
                const onOwner = locked && player.pID === value.owner;
                const cell = $(`#TradeProperty_${player.pID}_${title.id}`);
                if (cell) cell.SetHasClass("GroupLocked", onOwner);
                const column = $(`#TradePlayerSlot_${player.pID}_${title.categoryId}`);
                if (!column) continue;
                column.SetHasClass("GroupLocked", onOwner);
                setGroupLockTooltip(column, onOwner);
                setGroupLockTooltip(column.FindChild("TradeTiles"), onOwner);
                setGroupLockTooltip(column.FindChild("TradeGroupLock"), onOwner);
            }
        }
    }
}

function OnPropertyChanged(tile: PurchasableTiles, value: PropertyOwnership, ownership: Record<PurchasableTiles, PropertyOwnership>) {
    let existingPanel = $(`#PropertyManagement_${tile}`);
    if (!existingPanel) {
        return;
    }

    existingPanel.SwitchClass("owner", `Owner_${value.owner}`);
    const playerStates = ReadRoute("player_state") as PanoramaPlayerState;
    for (let {pID} of Object.values(playerStates)) {
        let playerTile = $(`#MoneyProperty_${pID}_${tile}`);
        playerTile.SetHasClass("Unowned", value.owner === -1);
        playerTile.SetHasClass("Owner", value.owner === pID);
        playerTile.SetHasClass("Mortgaged", value.houseCount === -1);
        playerTile.SetHasClass("Owned", value.owner > -1 && value.owner !== pID);
        let tradeTile = $(`#TradeProperty_${pID}_${tile}`);
        tradeTile.SetHasClass("Unowned", value.owner === -1);
        tradeTile.SetHasClass("Owner", value.owner === pID);
        tradeTile.SetHasClass("Mortgaged", value.houseCount === -1);
        tradeTile.SetHasClass("Owned", value.owner > -1 && value.owner !== pID);
    }
    // TODO: Proper naming convention for houses / hotels
    // TODO: Block + and - buttons in correct conditions
    let text = "";
    switch (value.houseCount) {
        case 5: 
            text = "monopolis_propertymanagement_hotel";
            break;
        case 4:
        case 3:
        case 2:
        case 1:
            existingPanel.FindChildTraverse("PropertyStatus")?.SetDialogVariableInt("houseCount", value.houseCount);
            text = "monopolis_propertymanagement_houses";
            break;
        case 0:
            text = "monopolis_propertymanagement_owned"
            break;
        case -1:
            text = "monopolis_propertymanagement_mortgaged";
            break;
    }
    let propertyStatus = (existingPanel.FindChildTraverse("PropertyStatus") as LabelPanel);
    propertyStatus.text = locale[text];
}


const CAP_CLASSES = [
    "CanBuy",
    "CanTrade",
    "CanRenovateSell",
    "CanRenovateBuy",
    "CanBankrupt",
    "CanPay",
    "CanEndTurn",
    "CanRoll",
    "CanUseJailCard",
    "ShowPay",
] as const;

function setPayControlPanelState(container: Panel, canActivate: boolean, poor: boolean) {
    container.SetHasClass("poor", poor);
    container.enabled = canActivate;
    for (const child of container.Children()) {
        child.enabled = canActivate;
    }
}

function setPayControlState(containerId: string, canActivate: boolean, poor: boolean) {
    const container = $(`#${containerId}`);
    if (!container) return;
    setPayControlPanelState(container, canActivate, poor);
}

const AUCTION_BID_INCREMENTS = [1, 10, 50, 100] as const;

/** Resulting bid for increment N: with no bids the floor is $10, so Bid N costs 10+N; later bids are high bid + N. */
function auctionBidResult(currentBid: number, increment: number): number {
    return currentBid + increment;
}

function refreshAuctionBidButtons() {
    const row = $("#AuctionButtons");
    if (!row) return;
    const children = row.Children();
    const task = headTask();
    const auction = currentAuctionFor(task);
    // Finalized: the buttons are hidden (.AuctionFinalized) and stay disabled until the task closes.
    const live = !!task && task.type === "auction" && !!auction && !auction.result;
    const actorPID = queueActorId(task, auction);
    const localPID = localPlayerId();
    const tools = !!(latestSession && latestSession.tools);
    const isNamedActor = live && localPID !== undefined && actorPID !== undefined && localPID === actorPID;
    const toolsActing = live && tools && !isNamedActor && actorPID !== undefined;
    const isActor = !!(isNamedActor || toolsActing);
    const actor = actorPID !== undefined ? latestPlayerStates[actorPID] : undefined;
    const cash = actor ? actor.money : 0;

    for (let i = 0; i < children.length; i++) {
        const child = children[i];
        const increment = AUCTION_BID_INCREMENTS[i];
        if (increment === undefined) {
            // Withdraw (and any trailing controls) is never poor.
            setPayControlPanelState(child, isActor, false);
            continue;
        }
        const sub = child.FindChildTraverse("AuctionBidSub") as LabelPanel | null;
        if (!live || !auction || !actor) {
            setPayControlPanelState(child, false, false);
            if (sub) sub.text = "";
            continue;
        }
        const resultBid = auctionBidResult(auction.current_bid, increment);
        const poor = resultBid > cash;
        setPayControlPanelState(child, isActor && !poor, poor);
        if (sub) {
            sub.text = locale[poor ? "auction_bid_need" : "auction_bid_result"].replaceAll("{d:amount}", resultBid.toFixed(0));
        }
    }
}

function headTask(): QueueTask | undefined {
    const tasks = latestTaskQueue && latestTaskQueue.tasks;
    if (!tasks || tasks.length === 0) return undefined;
    return tasks[0];
}

function localPlayerId(): number | undefined {
    const key = latestSession?.you.key;
    if (!key) return undefined;
    for (const player of Object.values(latestPlayerStates)) {
        if (player.key === key) return player.pID;
    }
    return undefined;
}

function playerName(pID: number): string {
    const player = latestPlayerStates[pID];
    return (player && player.connection && player.connection.name) || "Player";
}

function fillName(template: string, name: string): string {
    return template.replaceAll("{s:name}", name);
}

const TASK_CHROME_IDS = [
    "PayRentButton",
    "UseJailCardButton",
    "EndturnButton",
    "StartTradeButton",
    "BankruptButton",
    "CardResultButton",
    "CardPromptButton",
    "AuxRollDiceButton",
    "RollDiceButton",
    "BuyPropertyButton",
    "AuctionButton",
    "PropertyManagement",
    "MortgageKeepButton",
    "MortgageUnmortgageButton",
];
/** Enabled state for these is owned by setPayControlState, not the watching pass. */
const CAPS_MANAGED_CHROME = new Set(["PayRentButton", "CardResultButton", "UseJailCardButton", "MortgageKeepButton", "MortgageUnmortgageButton"]);

function setPanelTreeEnabled(panel: Panel | null, enabled: boolean) {
    if (!panel) return;
    panel.enabled = enabled;
    for (const child of panel.Children()) {
        setPanelTreeEnabled(child, enabled);
    }
}

function applyWatchingToPanel(panel: Panel, watching: boolean, message: string, manageEnabled: boolean) {
    if (watching) {
        panel.SetPanelEvent("onmouseover", () => {
            $.DispatchEvent("UIShowTextTooltip", panel, message);
        });
        panel.SetPanelEvent("onmouseout", () => {
            $.DispatchEvent("UIHideTextTooltip");
        });
        setPanelTreeEnabled(panel, false);
    } else {
        panel.SetPanelEvent("onmouseover", () => {});
        panel.SetPanelEvent("onmouseout", () => {
            $.DispatchEvent("UIHideTextTooltip");
        });
        if (manageEnabled) {
            setPanelTreeEnabled(panel, true);
        }
    }
}

function applyWatchingChrome(watching: boolean, message: string) {
    for (const id of TASK_CHROME_IDS) {
        applyWatchingToPanel($(`#${id}`), watching, message, !CAPS_MANAGED_CHROME.has(id));
    }
    const auctionButtons = $("#AuctionButtons");
    if (auctionButtons) {
        for (const child of auctionButtons.Children()) {
            applyWatchingToPanel(child, watching, message, true);
        }
    }
}

function syncActingRow(actorPID: number | undefined) {
    const root = $.GetContextPanel();
    const previous = root.GetAttributeInt("actingpid", -1);
    if (previous === (actorPID ?? -1)) {
        if (actorPID !== undefined) {
            $(`#MoneyTable_${actorPID}`)?.AddClass("Acting");
        }
        return;
    }
    if (previous !== -1) {
        $(`#MoneyTable_${previous}`)?.RemoveClass("Acting");
    }
    if (actorPID !== undefined) {
        $(`#MoneyTable_${actorPID}`)?.AddClass("Acting");
        root.SetAttributeInt("actingpid", actorPID);
    } else {
        root.SetAttributeInt("actingpid", -1);
    }
}

function refreshTaskChrome() {
    const root = $.GetContextPanel();
    const task = headTask();
    const hasTask = !!task;
    const actorPID = queueActorId(task, latestAuction);
    const localPID = localPlayerId();
    const tools = !!(latestSession && latestSession.tools);
    const isNamedActor = hasTask && localPID !== undefined && actorPID !== undefined && localPID === actorPID;
    const toolsActing = hasTask && tools && !isNamedActor && actorPID !== undefined;
    const isActor = isNamedActor || toolsActing;
    // A spectator (no tools) is watching all the time, not only while a task is up, so the bottom bar
    // dims and disables the same way the auction buttons do. With tools on they can act for the turn player.
    const spectatorWatching = !hasTask && !tools && latestSession?.you.phase === "spectating";
    const watching = (hasTask && !isActor) || spectatorWatching;
    const actorName = actorPID !== undefined ? playerName(actorPID) : "Player";

    // Between tasks the regular turn still governs the current player; keep the top panel up to say whose turn it is.
    const phase = latestSession?.you.phase;
    const turnPID = latestTurnState ? latestTurnState.pID : undefined;
    const hasTurn = !hasTask && turnPID !== undefined && (phase === "ingame" || phase === "spectating");
    root.SetHasClass("HasTask", hasTask);
    root.SetHasClass("HasTurn", hasTurn);
    root.SetHasClass("IsActor", isActor);
    root.SetHasClass("Watching", watching);
    root.SetHasClass("ToolsActing", toolsActing);
    root.SwitchClass("taskType", task ? `Task_${task.type}` : "Task_none");
    syncActingRow(hasTask ? actorPID : undefined);

    const ribbon = $("#TaskRibbon") as LabelPanel;
    const subtitle = $("#TaskSubtitle") as LabelPanel;
    const remaining = $("#TaskRemaining") as LabelPanel;
    const paused = $("#TaskPausedNote") as LabelPanel;
    const debtLine = $("#TaskDebtLine") as LabelPanel;
    const debtRaise = $("#TaskDebtRaise") as LabelPanel;
    const players = Object.values(latestPlayerStates);
    const debt = (hasTask && task && latestTurnState) ? getDebt(latestTurnState, players, readOwnership(), task) : undefined;
    const actor = actorPID !== undefined ? latestPlayerStates[actorPID] : undefined;
    if (debtLine && debtRaise) {
        if (debt && actor) {
            let creditor = locale["task_debt_bank"];
            if (debt.reason === "birthday") {
                creditor = debt.creditor >= 0 ? playerName(debt.creditor) : locale["task_debt_birthday"];
            } else if (debt.creditor >= 0) {
                creditor = playerName(debt.creditor);
            }
            const debtLineKey = isNamedActor ? "task_debt_line_you" : "task_debt_line";
            debtLine.text = locale[debtLineKey]
                .replaceAll("{d:amount}", debt.amount.toFixed(0))
                .replaceAll("{s:creditor}", creditor)
                .replaceAll("{d:cash}", actor.money.toFixed(0));
            debtLine.RemoveClass("Hidden");
            if (actor.money < debt.amount) {
                debtRaise.text = locale[isNamedActor ? "task_debt_raise_you" : "task_debt_raise"];
                debtRaise.RemoveClass("Hidden");
            } else {
                debtRaise.text = "";
                debtRaise.AddClass("Hidden");
            }
        } else {
            debtLine.text = "";
            debtLine.AddClass("Hidden");
            debtRaise.text = "";
            debtRaise.AddClass("Hidden");
        }
    }
    if (ribbon) {
        if (!hasTask) {
            if (!hasTurn || turnPID === undefined) {
                ribbon.text = "";
            } else if (localPID !== undefined && localPID === turnPID) {
                ribbon.text = locale["turn_ribbon_yours"];
            } else if (tools) {
                ribbon.text = fillName(locale["task_ribbon_tools"], playerName(turnPID));
            } else {
                ribbon.text = fillName(locale["turn_ribbon_waiting"], playerName(turnPID));
            }
        } else if (toolsActing) {
            ribbon.text = fillName(locale["task_ribbon_tools"], actorName);
        } else if (isNamedActor) {
            ribbon.text = locale["task_ribbon_yours"];
        } else {
            ribbon.text = fillName(locale["task_ribbon_waiting"], actorName);
        }
    }
    if (subtitle) {
        subtitle.text = (hasTask && task) ? (locale[`task_type_${task.type}`] ?? task.type) : "";
    }
    if (remaining) {
        const waitingCount = hasTask ? latestTaskQueue.tasks.length - 1 : 0;
        if (waitingCount > 0) {
            remaining.text = locale["task_remaining"].replaceAll("{d:count}", waitingCount.toFixed(0));
            remaining.RemoveClass("Hidden");
        } else {
            remaining.text = "";
            remaining.AddClass("Hidden");
        }
    }
    if (paused) {
        const officialPID = latestTurnState ? latestTurnState.pID : undefined;
        const showPaused = hasTask && localPID !== undefined && officialPID !== undefined && localPID === officialPID && localPID !== actorPID;
        if (showPaused) {
            paused.text = fillName(locale["task_paused"], actorName);
            paused.RemoveClass("Hidden");
        } else {
            paused.text = "";
            paused.AddClass("Hidden");
        }
    }

    applyWatchingChrome(watching, spectatorWatching ? locale["spectator_watching"] : fillName(locale["task_ribbon_waiting"], actorName));
    if (task && task.type === "auction") {
        const property = (latestAuction && latestAuction.property) ? latestAuction.property : task.property;
        guarded("property", () => ensureAuctionProperty(property));
    }
    guarded("render", renderAuction);
    refreshMortgageDecisionPanel(task, actor);
    guarded("buttons", refreshAuctionBidButtons);
}

function refreshCaps() {
    const root = $.GetContextPanel();
    if (!latestTurnState || !latestTurnState.type) {
        SyncTradeDebtWarning();
        return;
    }
    const task = headTask();
    const actorPID = queueActorId(task, latestAuction);
    const capPlayerId = (task && actorPID !== undefined) ? actorPID : latestTurnState.pID;
    const capPlayer = latestPlayerStates[capPlayerId];
    if (!capPlayer) {
        for (const cls of CAP_CLASSES) {
            root.RemoveClass(cls);
        }
        setPayControlState("PayRentButton", false, false);
        setPayControlState("CardResultButton", false, false);
        setPayControlState("UseJailCardButton", false, false);
        refreshTaskChrome();
        SyncTradeDebtWarning();
        return;
    }
    const players = Object.values(latestPlayerStates);
    const caps = allowedActions({
        turn: latestTurnState,
        ui: latestUiState,
        player: capPlayer,
        players,
        ownership: readOwnership(),
        task,
    });
    const debt = getDebt(latestTurnState, players, readOwnership(), task);
    const cantAfford = (!!debt && capPlayer.money < debt.amount) ||
        (!task && latestTurnState.type === "jailed" && !latestTurnState.modifiers?.preRolled && capPlayer.money < 50);
    root.SetHasClass("CanBuy", caps.buy);
    root.SetHasClass("CanTrade", caps.trade);
    root.SetHasClass("CanRenovateSell", caps.renovateSell);
    root.SetHasClass("CanRenovateBuy", caps.renovateBuy);
    root.SetHasClass("CanBankrupt", caps.bankrupt);
    root.SetHasClass("CanPay", caps.pay);
    root.SetHasClass("CanEndTurn", caps.endTurn);
    root.SetHasClass("CanRoll", caps.roll);
    root.SetHasClass("CanUseJailCard", caps.useJailCard);

    const bankruptLabel = $("#bankruptLabel") as LabelPanel;
    if (bankruptLabel) {
        bankruptLabel.text = locale[latestUiState.type === "bankrupt_confirm" ? "monopolis_bankrupt_confirm" : "monopolis_bankrupt"];
    }
    const cancelLabel = $("#cancelBankruptLabel") as LabelPanel;
    if (cancelLabel) {
        cancelLabel.text = locale["monopolis_cancel"];
    }

    // Rent and tax use the pay button; the utility card's 10x rent (reason auxroll) pays from the card screen.
    const isRentOrJail = !task && (latestTurnState.type === "jailed" ||
        (latestTurnState.type === "landed" && (debt?.reason === "payrent" || debt?.reason === "tax")));
    const isPayDebtTask = !!task && task.type === "pay_debt";
    const payLabel = $("#payrentLabel") as LabelPanel;
    if (payLabel) {
        // Assigning locale["payrent"] (which contains {d:price}) via .text
        // does not bind Panorama dialog variables; the token shows as {d:PRICE}.
        // Substitute the amount, then set the dialog var as a backup.
        if (isPayDebtTask) {
            payLabel.text = locale["task_debt_ready"];
        } else {
            let price: number | undefined;
            if (isRentOrJail && debt) {
                price = debt.amount;
            } else if (!task && latestTurnState.type === "jailed") {
                price = 50;
            }
            if (price !== undefined) {
                const amount = price.toFixed(0);
                payLabel.text = locale["payrent"]
                    .replaceAll("{d:price}", amount)
                    .replaceAll("{d:PRICE}", amount);
                payLabel.SetDialogVariableInt("price", price);
            }
        }
    }
    // The pay button shows whenever a debt (or the jail fine) is on the table, even one that cannot be paid yet:
    // it then sits disabled and red beside Trade / Bankrupt. caps.pay only enables it.
    root.SetHasClass("ShowPay", isRentOrJail || isPayDebtTask);
    setPayControlState("PayRentButton", caps.pay, cantAfford && (isRentOrJail || isPayDebtTask));
    const isMortgageTask = !!task && task.type === "mortgage_decision";
    if (isMortgageTask) {
        const costs = mortgageCostsOf(task.property);
        const keepCost = costs.keep;
        const liftCost = costs.lift;
        const cash = capPlayer.money;
        $("#mortgageKeepLabel")?.SetDialogVariableInt("price", keepCost);
        $("#mortgageUnmortgageLabel")?.SetDialogVariableInt("price", liftCost);
        setPayControlState("MortgageKeepButton", cash >= keepCost, cash < keepCost);
        setPayControlState("MortgageUnmortgageButton", cash >= liftCost, cash < liftCost);
    } else {
        setPayControlState("MortgageKeepButton", false, false);
        setPayControlState("MortgageUnmortgageButton", false, false);
    }
    setPayControlState("UseJailCardButton", caps.useJailCard, false);
    const useJailCardLabel = $("#useJailCardLabel") as LabelPanel;
    if (useJailCardLabel) {
        useJailCardLabel.text = locale["usejailcard"];
    }

    const isCardPay = latestTurnState.type === "card_result" || (latestTurnState.type === "landed" && debt?.reason === "auxroll");
    setPayControlState("CardResultButton", caps.pay || caps.acknowledge, cantAfford && isCardPay);
    refreshTaskChrome();
    SyncTradeDebtWarning();
}

Modlock.route("task_queue", (queue: TaskQueueState | undefined) => {
    latestTaskQueue = (queue && Array.isArray(queue.tasks)) ? queue : { tasks: [] };
    $.Msg("TaskQueue", latestTaskQueue);
    refreshCaps();
});

Modlock.route("ui_state", (state: UIState) => {
    if (!state) return;
    latestUiState = state;
    $.Msg("UI Listener", state);
    $.GetContextPanel().SwitchClass("uiState", "UI" + state.type.replace("/", ""));
    refreshCaps();
});


function setRepairsBreakdownLine(id: string, text: string | undefined) {
    const label = $(`#${id}`) as LabelPanel;
    if (!text) {
        label.text = "";
        label.AddClass("Hidden");
        return;
    }
    label.text = text;
    label.RemoveClass("Hidden");
}

function fillRepairsTerm(key: string, count: number, rate: number): string {
    return locale[key]
        .replaceAll("{d:count}", count.toFixed(0))
        .replaceAll("{d:rate}", rate.toFixed(0))
        .replaceAll("{d:subtotal}", (count * rate).toFixed(0));
}

function showRepairsBreakdown(turn: RepairsCardResultState) {
    const { houses, hotels } = turn.repairs;
    if (houses === 0 && hotels === 0) {
        setRepairsBreakdownLine("CardRepairsHouses", undefined);
        setRepairsBreakdownLine("CardRepairsHotels", undefined);
        setRepairsBreakdownLine("CardRepairsNone", locale["card_repairs_none"]);
    } else {
        const houseText = houses > 0
            ? fillRepairsTerm(houses === 1 ? "card_repairs_house" : "card_repairs_houses", houses, turn.card.house)
            : undefined;
        const hotelText = hotels > 0
            ? fillRepairsTerm(hotels === 1 ? "card_repairs_hotel" : "card_repairs_hotels", hotels, turn.card.hotel)
            : undefined;
        setRepairsBreakdownLine("CardRepairsHouses", houseText);
        setRepairsBreakdownLine("CardRepairsHotels", hotelText);
        setRepairsBreakdownLine("CardRepairsNone", undefined);
    }
    ($("#CardRepairsBreakdown") as Panel).RemoveClass("Hidden");
}

function hideRepairsBreakdown() {
    setRepairsBreakdownLine("CardRepairsHouses", undefined);
    setRepairsBreakdownLine("CardRepairsHotels", undefined);
    setRepairsBreakdownLine("CardRepairsNone", undefined);
    ($("#CardRepairsBreakdown") as Panel).AddClass("Hidden");
}

/**
 * What a landed turn resolves to right now. It has no stored outcome: resolveLanding follows the title's
 * owner, so it changes live with a trade, a mortgage or a purchase. A tax tile is a landed turn too and
 * resolves to rent owed to the bank.
 *
 * The HUD reads a turn in two ways. Buttons follow allowedActions (the Can* / ShowPay classes in
 * refreshCaps). Panels (dice, card screen) follow the state itself: the root carries the turn's real type
 * (turnType: diceroll, card_prompt, card_result, jailed, ...) and, for a landed turn, the outcome kind
 * (landing: landing_buy / landing_free / landing_roll / landing_rent, plus landing_aux for the utility card's 10x rent).
 */
function landingOf(turn: TurnState): LandingOutcome | undefined {
    if (turn.type !== "landed") return undefined;
    const players = Object.values((ReadRoute("player_state") as PanoramaPlayerState | undefined) ?? latestPlayerStates);
    return resolveLanding(turn, players, readOwnership());
}

/** A jailed player's last roll stays up on their end-turn screen. */
function showJailDice(turnState: TurnState, playerState: PanoramaPlayerState[PlayerID] | undefined) {
    $.Msg(playerState);
    if (!playerState) return;
    if (playerState.jailed > 0 && playerState.jailed < 3) {
        $.GetContextPanel().AddClass("JailDice");
        const diceRolls = turnState.rolls;
        ($("#dice1") as LabelPanel).text = diceRolls[diceRolls.length - 1].dice1.toFixed(0);
        ($("#dice2") as LabelPanel).text = diceRolls[diceRolls.length - 1].dice2.toFixed(0);
    }
}

Modlock.route("current_turn", (turnState: TurnState) => {
    $.Msg("CurrentTurn", turnState);
    if (!turnState) return;
    latestTurnState = turnState;
    renderTurn(turnState);
});

function renderTurn(turnState: TurnState) {
    const landing = landingOf(turnState);
    // The utility card's 10x rent: paid from the card screen, with the extra roll's dice up.
    const isAuxResult = landing?.kind === "rent" && landing.aux;
    $.Msg(turnState.type, landing ? "->" + landing.kind : "");

    $.GetContextPanel().SwitchClass("turnType", turnState.type);
    $.GetContextPanel().SwitchClass("landing", landing ? `landing_${landing.kind}` : "landing_none");
    $.GetContextPanel().SetHasClass("landing_aux", isAuxResult);

    let currentTurn = $.GetContextPanel().GetAttributeInt("currentturn", -1);
    if (turnState.pID !== currentTurn) {
        $.GetContextPanel().RemoveClass("JailDice");
        $.GetContextPanel().SwitchClass("turnPlayer", `Turn_${turnState.pID}`);
        $.GetContextPanel().SetAttributeInt("currentturn", turnState.pID);
        $(`#MoneyTable_${currentTurn}`)?.RemoveClass("CurrentTurn");
        $(`#MoneyTable_${turnState.pID}`).AddClass("CurrentTurn");
    }

    let diceRolls = turnState.rolls;
    let isDoubles = (diceRolls.length > 0 && diceRolls.length < 3 && diceRolls[diceRolls.length - 1].dice1 === diceRolls[diceRolls.length - 1].dice2);

    try {
        // Nothing left to walk: the turn is over, or the landing is a buy / nothing owed / plain rent.
        const landingSettled = !!landing && (landing.kind !== "roll" && !isAuxResult);
        if (!isDoubles && (turnState.type === "endturn" || landingSettled)) {
            $.Msg("Attempting to cancel movement due to turn being over");
            let movementSchedule = $.GetContextPanel().GetAttributeInt("movementSchedule", -1);
            if (movementSchedule > -1) {
                $.CancelScheduled(movementSchedule as ScheduleID);
            }
        }
    } catch {}

    const shownDice = turnState.type === "diceroll" ? turnState
        : isAuxResult ? turnState.modifiers?.auxRoll : undefined;
    if (shownDice) {
        ($("#dice1") as LabelPanel).text = shownDice.dice1.toFixed(0);
        ($("#dice2") as LabelPanel).text = shownDice.dice2.toFixed(0);
        if (isDoubles) {
            ($("#endturnLabel") as LabelPanel).text = locale["reroll"];
        } else {
            ($("#endturnLabel") as LabelPanel).text = locale["endturn"];
        }
    }
    const playerStates = ReadRoute("player_state") as PanoramaPlayerState;
    let playerState = playerStates[turnState.pID];

    switch (turnState.type) {
        case "start":
            let moneyContainer = $("#MoneyTable");
            if (moneyContainer.BHasClass("Hidden")) {
                for (let row of moneyContainer.Children()) {
                    let pID = row.id.split("_")[1];
                    //row.style.backgroundColor = ColorToHexCode2(Players.GetPlayerColor(Number.parseInt(pID) as PlayerID));
                }
                moneyContainer.RemoveClass("Hidden");
            }
            break;
        case "postgame":
            if (turnState.type !== "postgame") break;
            const spotlightContainer = $("#MVPHeroSpotlight");
            spotlightContainer.AddClass("ShowingHero");
            spotlightContainer.SwitchClass("hero", turnState.winner_hero);
            const heroPanel = spotlightContainer.FindChildTraverse("HeroScenePanel") as CitadelHeroScenePanelNewPanel;
            // Should always exist but preview UI doesn't know what the CitadelHeroSpotlight would be and misses it
            if (heroPanel) {
                heroPanel.heroid = playerState.heroId;
            }
            ($("#MVPHeroLogo") as CitadelHeroLogoPanel).heroid = playerState.heroId;
            break;
        case "jailed":
            $("#payrentLabel").SetDialogVariableInt("price", 50);
            break;
        case "card_prompt":
            if (turnState.type !== "card_prompt") break;
            let imageUrl: string;
            switch (turnState.deck) {
                case "chance":
                    imageUrl = "s2r://panorama/images/icons/icon_info.vsvg";
                    break;
                case "communitychest":
                    imageUrl = "s2r://panorama/images/icons/icon_treasure.vsvg";
                    break;
            } 
            ($("#CardPromptImage") as ImagePanel).SetImage(imageUrl);
            ($("#CardDeckType") as LabelPanel).text = locale[`deck_${turnState.deck}`];
            break;
        case "card_result":
        case "landed": {
            if (turnState.type === "landed") {
                if (landing?.kind === "buy") {
                    $("#buypropertyLabel").SetDialogVariable("property", locale[`tile_${turnState.property}`]);
                    break;
                }
                if (landing?.kind === "free") {
                    showJailDice(turnState, playerState);
                    break;
                }
                // Rent: the label and amount come from getDebt in refreshCaps.
                if (landing?.kind === "rent" && !landing.aux) break;
            }
            // card_result shows its own card; the utility card's roll and 10x rent show the teleport card that started the move.
            const shown = turnState.type === "card_result" ? turnState : turnState.modifiers?.teleport;
            if (!shown) break;
            const auxDebt = isAuxResult ? getDebt(turnState, Object.values(playerStates ?? latestPlayerStates), readOwnership()) : undefined;
            ($("#CardDeckType") as LabelPanel).text = locale[`deck_${shown.deck}`];
            let colourClass = "cardColour_none";

            // Set colours
            switch(shown.card.type) {
                case "money_gain":
                case "money_gain_others":
                case "fuckjail":
                    colourClass = "green";
                    break;
                case "jail":
                case "repairs":
                case "money_lose":
                case "money_lose_others":
                    colourClass = "red";
                    break;
                case "teleport_category":
                    if (isAuxResult) {
                        colourClass = "red";
                    }
                    break;
            }
            let text: string;
            if (isAuxResult) {
                text = locale["payrent"];
            } else {
                text = locale["card_" + shown.card.type];
            }
            let resultText = locale[shown.card.text];
            // Functional logic
            switch(shown.card.type) {
                case "money_gain":
                case "money_gain_others":
                case "money_lose":
                case "money_lose_others":
                    resultText = resultText.replaceAll("{d:value}", shown.card.value.toFixed(0));
                    text = text.replaceAll("{d:value}", shown.card.value.toFixed(0));
                    if (shown.card.type === "money_lose_others" || shown.card.type === "money_gain_others") {
                        let aliveOthers = Object.values(playerStates).filter(player => player.pID !== turnState.pID && player.alive);
                        const value = shown.card.value * aliveOthers.length;
                        resultText = resultText.replaceAll("{d:total}", value.toFixed(0));
                        text = text.replaceAll("{d:total}", value.toFixed(0));
                    }
                    break;
                case "repairs": {
                    resultText = resultText.replaceAll("{d:house}", shown.card.house.toFixed(0))
                                        .replaceAll("{d:hotel}", shown.card.hotel.toFixed(0));
                    if (!isRepairsCardResult(turnState)) break;
                    text = text.replaceAll("{d:value}", turnState.repairs.amount.toFixed(0));
                    break;
                }
                case "teleport":
                    resultText = resultText.replaceAll("{s:dest}", locale["tile_" + shown.card.dest]);
                    break;
                case "teleport_relative":
                    resultText = resultText.replaceAll("{d:value}", Math.abs(shown.card.value).toFixed(0));
                    text = text.replaceAll("{d:value}", Math.abs(shown.card.value).toFixed(0));
                    break;
                case "teleport_category":
                    if (isAuxResult) {
                        text = text.replaceAll("{d:price}", (auxDebt?.amount ?? 0).toFixed(0));
                    }
            }
            
            ($("#CardResultText") as LabelPanel).text = resultText;
            ($("#CardResultButtonText") as LabelPanel).text = text;
            if (isRepairsCardResult(turnState)) {
                showRepairsBreakdown(turnState);
            } else {
                hideRepairsBreakdown();
            }
            
            $("#CardResultButton").SwitchClass("cardColour", colourClass);
            break;
        }
        case "endturn":
            showJailDice(turnState, playerState);
            break;
    }

    refreshCaps();
}


function RollDice() {
    $.DispatchEvent('CitadelConCommand', `monopolis_requestdiceroll`);
}

function BuyProperty() {
    $.DispatchEvent('CitadelConCommand', `monopolis_requestpurchase`);
}
function Auction() {
    $.DispatchEvent('CitadelConCommand', `monopolis_requestauction`);
}

function PayRent() {
    if (!$("#PayRentButton")?.enabled) return;
    const task = headTask();
    if (task && task.type === "pay_debt") {
        $.DispatchEvent('CitadelConCommand', `monopolis_taskpay`);
        return;
    }
    $.DispatchEvent('CitadelConCommand', `monopolis_requestpayrent`);
}
function UseJailCard() {
    if (!$("#UseJailCardButton")?.enabled) return;
    $.DispatchEvent('CitadelConCommand', `monopolis_usejailcard`);
}

function Endturn() {
    $.DispatchEvent('CitadelConCommand', `monopolis_endturn`);
}

function Bankrupt() {
    $.DispatchEvent('CitadelConCommand', `monopolis_requestbankrupt`);
}

function CancelBankrupt() {
    $.DispatchEvent('CitadelConCommand', `monopolis_cancelbankrupt`);
}

function StartTrade() {
    $.DispatchEvent('CitadelConCommand', `monopolis_requesttrade`);
}

function DrawCard() {
    $.Msg("Draw card?");
    $.DispatchEvent('CitadelConCommand', `monopolis_requestcard`);
}
function AcknowledgeCard() {
    if (!$("#CardResultButton")?.enabled) return;
    $.DispatchEvent('CitadelConCommand', `monopolis_acknowledgecard`);
}

function mortgageCostsOf(property: PurchasableTiles): { keep: number, lift: number } {
    const tile = TilesObj[property];
    if (!tile || !("purchasePrice" in tile)) return { keep: 0, lift: 0 };
    const mortgage = tile.purchasePrice / 2;
    return { keep: Math.round(mortgage * 0.10), lift: Math.round(mortgage * 1.10) };
}

function ensureMortgageProperty(property: PurchasableTiles) {
    const showcaseContainer = $("#MortgagePropertyShowcase");
    if (!showcaseContainer) return;
    const existing = showcaseContainer.FindChild("MortgageProperty");
    if (existing && existing.GetAttributeString("property", "") === property) {
        return;
    }
    showcaseContainer.RemoveAndDeleteChildren();
    const panel = $.CreatePanel("Panel", showcaseContainer, "MortgageProperty");
    panel.SetAttributeString("property", property);
    panel.BLoadLayout("file://{resources}/layout/{addon}/property.xml", false, false);
}

function refreshMortgageDecisionPanel(task: QueueTask | undefined, actor: PanoramaPlayerState[number] | undefined) {
    const title = $("#MortgageDecisionTitle") as LabelPanel;
    if (!title) return;
    if (!task || task.type !== "mortgage_decision") {
        title.text = "";
        return;
    }
    ensureMortgageProperty(task.property);
    const costs = mortgageCostsOf(task.property);
    const keepCost = costs.keep;
    const liftCost = costs.lift;
    const localPID = localPlayerId();
    const isNamedActor = actor !== undefined && localPID !== undefined && localPID === actor.pID;
    title.text = locale["task_mortgage_title"];

    const keepLabel = $("#mortgageKeepLabel") as LabelPanel;
    if (keepLabel) {
        keepLabel.text = locale[isNamedActor ? "task_mortgage_keep_you" : "task_mortgage_keep"]
            .replaceAll("{d:price}", keepCost.toFixed(0));
        keepLabel.SetDialogVariableInt("price", keepCost);
    }
    const liftLabel = $("#mortgageUnmortgageLabel") as LabelPanel;
    if (liftLabel) {
        liftLabel.text = locale["task_mortgage_unmortgage"]
            .replaceAll("{d:price}", liftCost.toFixed(0));
        liftLabel.SetDialogVariableInt("price", liftCost);
    }
}

function MortgageChoice(choice: "keep"|"unmortgage") {
    const task = headTask();
    if (!task || task.type !== "mortgage_decision") return;
    if (choice !== "keep" && choice !== "unmortgage") return;
    const buttonId = choice === "keep" ? "MortgageKeepButton" : "MortgageUnmortgageButton";
    if (!$(`#${buttonId}`)?.enabled) return;
    $.DispatchEvent("CitadelConCommand", `monopolis_mortgagechoice ${task.property} ${choice}`);
}

function AuctionBid(bidAmount: number) {
    $.Msg(bidAmount, typeof bidAmount);
    if (bidAmount !== 1 && bidAmount !== 10 && bidAmount !== 50 && bidAmount !== 100) {
        return;
    }
    // Server still rejects unaffordable bids; skip the command when the button is already poor.
    if (latestAuction) {
        if (latestAuction.result) return;
        const actorPID = queueActorId(headTask(), latestAuction);
        const actor = actorPID !== undefined ? latestPlayerStates[actorPID] : undefined;
        if (!actor || auctionBidResult(latestAuction.current_bid, bidAmount) > actor.money) {
            return;
        }
    }
    $.DispatchEvent('CitadelConCommand', `monopolis_auctionbid ${bidAmount}`);
}
function AuctionWithdraw() {
    $.Msg("Withdraw");
    if (latestAuction && latestAuction.result) return;
    $.DispatchEvent('CitadelConCommand', `monopolis_auctionwithdraw`);
}

function jailCardIconUrl(deck: Deck): string {
    return deck === "chance"
        ? "s2r://panorama/images/icons/icon_info.vsvg"
        : "s2r://panorama/images/icons/icon_treasure.vsvg";
}

function currentTradeOffers(): TradeOffers[] {
    const trade = ReadRoute("trade") as Partial<TradeState> | undefined;
    if (!trade || !Array.isArray(trade.offers)) return [];
    return trade.offers;
}

function buildJailKeycard(container: Panel, id: string, deck: Deck, opts: { pID: number, draggable: boolean, flow: "none" | "leaving" | "arriving" }) {
    const card = $.CreatePanel("Panel", container, id);
    card.AddClass("JailKeycard");
    card.AddClass(deck);
    card.SetHasClass("Leaving", opts.flow === "leaving");
    card.SetHasClass("Arriving", opts.flow === "arriving");
    const icon = $.CreatePanel("Image", card, "JailKeycardIcon") as ImagePanel;
    icon.SetImage(jailCardIconUrl(deck));
    const dash = $.CreatePanel("Panel", card, "LeavingDash");
    dash.AddClass("LeavingDash");
    dash.hittest = false;
    const dashParts = [
        "SegH EdgeTop Slot0", "SegH EdgeTop Slot1", "SegH EdgeTop Slot2", "SegH EdgeTop Slot3",
        "SegH EdgeBot Slot0", "SegH EdgeBot Slot1", "SegH EdgeBot Slot2", "SegH EdgeBot Slot3",
        "SegV EdgeLeft Slot0", "SegV EdgeLeft Slot1", "SegV EdgeRight Slot0", "SegV EdgeRight Slot1",
    ];
    for (let i = 0; i < dashParts.length; i++) {
        const seg = $.CreatePanel("Panel", dash, "LeavingSeg" + i);
        for (const name of dashParts[i].split(" ")) seg.AddClass(name);
    }
    const tooltip = locale[`jail_card_${deck}`];
    card.SetPanelEvent("onmouseover", () => {
        $.DispatchEvent("UIShowTextTooltip", card, tooltip);
    });
    card.SetPanelEvent("onmouseout", () => {
        $.DispatchEvent("UIHideTextTooltip");
    });
    if (opts.draggable) {
        card.SetDraggable(true);
        card.AddClass("TradeJailCardCell");
        (card.Data() as any).deck = deck;
        (card.Data() as any).pID = opts.pID;
        $.RegisterEventHandler("DragStart", card, OnTradeJailCardDragStart);
        $.RegisterEventHandler("DragEnd", card, OnTradeJailCardDragEnd);
        BindTradeJailCardContextMenu(card);
    }
}

/** Money-table copies stay on the gold row. The trade strip has its own panel. */
function syncJailKeycards(container: Panel | null, cards: readonly Deck[], pID: number) {
    if (!container) return;
    container.RemoveAndDeleteChildren();
    container.SetHasClass("Hidden", cards.length === 0);
    for (const deck of cards) {
        buildJailKeycard(container, `JailKeycard_row_${pID}_${deck}`, deck, { pID, draggable: false, flow: "none" });
    }
}

function playerById(pID: number): PanoramaPlayerState[number] | undefined {
    const players = ReadRoute("player_state") as PanoramaPlayerState;
    return players[pID] ?? Object.values(players).find(player => player.pID === pID);
}

/**
 * Held cards sit on the gold row, next to the player's money. A card in an offer is Leaving on the giver
 * and drawn again as Arriving on the recipient, who does not hold it yet.
 */
function syncTradeJailStrip(pID: number) {
    const slot = $(`#TradePlayerSlot_${pID}`);
    if (!slot || !slot.IsValid()) return;
    const container = slot.FindChildTraverse("JailCards");
    if (!container || !container.IsValid()) return;
    const held = playerById(pID)?.jailCards ?? [];
    const offers = currentTradeOffers().filter((offer): offer is JailCardTradeOffer => offer.type === "jailcard");
    const leaving = new Set(offers.filter(offer => offer.from === pID).map(offer => offer.deck));
    const arriving = offers.filter(offer => offer.to === pID && held.indexOf(offer.deck) < 0);
    container.RemoveAndDeleteChildren();
    container.SetHasClass("Hidden", held.length === 0 && arriving.length === 0);
    for (const deck of held) {
        buildJailKeycard(container, `JailKeycard_trade_${pID}_${deck}`, deck, {
            pID,
            draggable: true,
            flow: leaving.has(deck) ? "leaving" : "none",
        });
    }
    for (const offer of arriving) {
        buildJailKeycard(container, `JailKeycard_arrive_${pID}_${offer.deck}`, offer.deck, {
            pID,
            draggable: false,
            flow: "arriving",
        });
    }
}

/** Leaving on the giver's tile, Arriving on the recipient's. Both strips already contain every title. */
function RefreshTradePropertyOutlines() {
    const leaving = new Set<string>();
    const arriving = new Set<string>();
    for (const offer of currentTradeOffers()) {
        if (offer.type !== "property") continue;
        leaving.add(offer.from + "_" + offer.property);
        arriving.add(offer.to + "_" + offer.property);
    }
    const players = ReadRoute("player_state") as PanoramaPlayerState;
    for (const [key, def] of Object.entries(TilesObj)) {
        if (def.type !== "property" && def.type !== "railroad" && def.type !== "utility") continue;
        const tile = key as PurchasableTiles;
        for (const player of Object.values(players)) {
            const cell = $(`#TradeProperty_${player.pID}_${tile}`);
            if (!cell || !cell.IsValid()) continue;
            const mark = player.pID + "_" + tile;
            cell.SetHasClass("Leaving", leaving.has(mark));
            cell.SetHasClass("Arriving", arriving.has(mark));
        }
    }
}

function RefreshTradeStripOffers() {
    RefreshTradePropertyOutlines();
    for (let pID = 0; pID < 6; pID++) syncTradeJailStrip(pID);
}

type PanoramaPlayerState = Record<PlayerID, PlayerState & { steamId: string, key: string, connection: {name: string, bot: boolean}} >;

Modlock.route("player_state", (state: PanoramaPlayerState) => {
    $.Msg("Player state!", state);
    if (!state) return;
    latestPlayerStates = state;

    for (let player of Object.values(state)) {
        const pID = player.pID;
        let existingPanel = $(`#MoneyTable_${pID}`);
        let existingTradePanel = $(`#TradePlayerSlot_${pID}`);

        if (existingPanel.BHasClass("Hidden")) {
            existingPanel.RemoveClass("Hidden");
            existingPanel.SetHasClass("IsBot", player.connection.bot);

            (existingPanel.FindChildTraverse("PlayerImage") as CitadelAvatarImagePanel).steamid = player.steamId;
            (existingPanel.FindChildTraverse("PlayerName") as LabelPanel).text = player.connection.name;
        }
        if (existingTradePanel.BHasClass("Hidden")) {
            existingTradePanel.RemoveClass("Hidden");
            existingTradePanel.SetHasClass("IsBot", player.connection.bot);

            (existingTradePanel.FindChildTraverse("PlayerImage") as CitadelAvatarImagePanel).steamid = player.steamId;
            (existingTradePanel.FindChildTraverse("PlayerName") as LabelPanel).text = player.connection.name;
        }

        existingPanel.SetHasClass("bankrupt", !player.alive);        
        existingPanel.SwitchClass("hero", `hero_${player.heroId}`);
        existingTradePanel.SwitchClass("hero", `hero_${player.heroId}`);
        
        (existingPanel.FindChildTraverse("HeroName") as LabelPanel).SetDialogVariableInt("hero_id", player.heroId);
        (existingTradePanel.FindChildTraverse("HeroName") as LabelPanel).SetDialogVariableInt("hero_id", player.heroId);
        
        (existingPanel.FindChildTraverse("HeroImage") as unknown as any).SetHeroID(player.heroId);
        (existingTradePanel.FindChildTraverse("HeroImage") as CitadelHeroImagePanel).SetHeroID(player.heroId);



        (existingPanel.FindChildTraverse("GoldAmount") as LabelPanel).text = player.money.toFixed(0);
        (existingTradePanel.FindChildTraverse("GoldAmount") as LabelPanel).text = player.money.toFixed(0);
        syncJailKeycards(existingPanel.FindChildTraverse("JailCards"), player.jailCards ?? [], pID);
        //existingPanel.style.borderColor = ColorToHexCode2(Players.GetPlayerColor(Number.parseInt(pID) as PlayerID));

        let currentTurn = $.GetContextPanel().GetAttributeInt("currentturn", -1);
        if (currentTurn === player.pID) {
            // Jailed people dont get to reroll
            if (player.jailed > 0) {
                ($("#endturnLabel") as LabelPanel).text = locale["endturn"];
            }
        }

    }
    SyncTradeSlotChrome();
    SyncAllTradeMoneyPills();
    RefreshTradeGroupLocks();
    RefreshTradeStripOffers();
    refreshCaps();
});

function AddHouse(tile: PurchasableTiles) {
    $.Msg("Adding house to ", tile);
    const propertyOwnerships = ReadRoute("property_ownership") as Record<PurchasableTiles, PropertyOwnership>;
    const property = propertyOwnerships[tile];
    if (!property) return;
    if (property.houseCount > 5) return;
    $.DispatchEvent('CitadelConCommand', `monopolis_requestrenovation ${JSON.stringify({property: tile, houseCount: property.houseCount + 1})}`);
}
function RemoveHouse(tile: PurchasableTiles) {
    $.Msg("Removing house from ", tile);
    const propertyOwnerships = ReadRoute("property_ownership") as Record<PurchasableTiles, PropertyOwnership>;
    const property = propertyOwnerships[tile];
    if (!property) return;
    if (property.houseCount < -1) return;
    $.DispatchEvent('CitadelConCommand', `monopolis_requestrenovation ${JSON.stringify({property: tile, houseCount: property.houseCount - 1})}`);
}

// ---------------------------------------------------------------------------------------------
// Session / lobby (route "session", see modlock/session.ts). The phase class on the root decides
// which screen shows: Phase_pregame -> #LobbyScreen, Phase_postgame -> the podium of the match
// this player finished, Phase_ingame / Phase_spectating -> the board HUD (spectators get no buttons).
// ---------------------------------------------------------------------------------------------


const PHASE_LABEL: Record<SessionPhase, string> = {
    pregame: "In lobby",
    ingame: "Playing",
    spectating: "Watching",
    postgame: "Viewing results",
};

/** Clears what the last match left on the HUD, so a player back in the lobby doesn't see its turn state. */
function ResetMatchHud() {
    const root = $.GetContextPanel();
    root.SwitchClass("turnType", "lobby");
    root.SwitchClass("landing", "landing_none");
    root.RemoveClass("landing_aux");
    // Switch to "none" rather than removing by hand: SwitchClass remembers the slot's value and would not
    // add the same Turn_<pID> back after a manual remove.
    root.SwitchClass("turnPlayer", "Turn_none");
    root.RemoveClass("JailDice");
    root.SetAttributeInt("currentturn", -1);
    $("#MoneyTable").AddClass("Hidden");
    for (const row of $("#MoneyTable").Children()) {
        row.AddClass("Hidden");
        row.RemoveClass("CurrentTurn");
        row.RemoveClass("Acting");
    }
    root.RemoveClass("HasTask");
    root.RemoveClass("HasTurn");
    root.RemoveClass("IsActor");
    root.RemoveClass("Watching");
    root.RemoveClass("ToolsActing");
    root.SwitchClass("taskType", "Task_none");
    root.SetAttributeInt("actingpid", -1);
    latestTaskQueue = { tasks: [] };
    latestAuction = undefined;
    root.RemoveClass("AuctionFinalized");
    for (const slot of $("#TradePlayerSlots").Children()) slot.AddClass("Hidden");
    $("#MVPHeroSpotlight").RemoveClass("ShowingHero");
    latestTurnState = undefined;
}

let sceneProbed = false;

Modlock.route("session", (view: SessionView | undefined) => {
    // Breadcrumbs: the client has crashed right after connect, so log each step to console.log.
    $.Msg("Session view ", view ? view.you.phase : "none");
    if (!view) return;
    const previous = latestSession;
    latestSession = view;
    const root = $.GetContextPanel();
    root.SwitchClass("phase", `Phase_${view.you.phase}`);

    // Back in the lobby from a match or podium: wipe the old match's HUD state. Pregame gets no
    // match routes, so nothing overwrites this afterwards. Joining a match never resets here: that
    // match's routes may already have been applied (current_turn only re-sends on change), and
    // resetting would clobber them with turnType "lobby". Its own routes replace the old values.
    // Skipped on the very first view: there is no old match state to clear yet.
    const changedMatch = previous !== undefined && previous.you.matchId !== view.you.matchId;
    if (previous !== undefined && view.you.phase === "pregame" && (changedMatch || previous.you.phase !== "pregame")) {
        ResetMatchHud();
        $.Msg("Session: reset match HUD");
    }

    DrawLobby(view);
    $.Msg("Session: lobby drawn");
    if (view.you.phase === "pregame" && !sceneProbed) {
        sceneProbed = true;
        $.Schedule(0.2, probeScenePanel);
    }
    refreshCaps();
});

/** Names to try on the scene panel beyond whatever for-in already listed. */
const SCENE_PROBE_NAMES = [
    "map", "rotate", "yawmin", "yawmax", "pitchmin", "pitchmax", "yawaxis", "pitchaxis",
    "acceleration", "rotation_entity_name", "passive_rotation_speed",
    "heroid", "heroscenestyle", "particleName", "useMapCamera", "cameraOrigin", "lookAt", "fov",
    "farPlane", "squarePixels", "startActive", "syncSpawn", "renderdeferred", "deferredalpha",
    "FireEntityInput", "PlayEntitySoundEvent", "SetCustomPostProcessMaterial", "LerpToCameraEntity",
    "SetAG2ControlParameterSymbol", "SetAG2ControlParameterBool",
    "StartParticles", "StopParticlesImmediately", "StopParticlesWithEndcaps",
    "SetUnit", "SetScenePanelToLocalHero", "ReloadScene", "SetMap", "GetMapName",
    "SetCamera", "ResetCamera", "SetLookAt", "PlaySequence", "SetRotation", "SetYaw", "GetYaw",
];

function describeMember(obj: any, key: string): string {
    try {
        const value = obj[key];
        const kind = value === undefined ? "undefined" : typeof value;
        if (kind === "string" || kind === "number" || kind === "boolean") {
            return `${key}:${kind}=${value}`;
        }
        return `${key}:${kind}`;
    } catch {
        return `${key}:throws`;
    }
}

/** Log the lobby scene panel's own members, then any extra names a scene panel might have. */
function probeScenePanel() {
    const panel = $("#LobbySceneHouse") as any;
    if (!panel) {
        $.Msg("SceneProbe: LobbySceneHouse is missing");
        return;
    }
    const seen: Record<string, true> = {};
    const lines: string[] = [];
    const take = (key: string, line: string) => {
        if (seen[key]) return;
        seen[key] = true;
        lines.push(line);
    };
    try {
        for (const key in panel) {
            take(String(key), describeMember(panel, String(key)));
        }
    } catch (err) {
        $.Msg("SceneProbe for-in failed ", err);
    }
    for (const name of SCENE_PROBE_NAMES) {
        if (seen[name]) continue;
        const line = describeMember(panel, name);
        if (!line.endsWith(":undefined")) take(name, line);
    }
    $.Msg("SceneProbe paneltype=", panel.paneltype, " members=", lines.length);
    for (let i = 0; i < lines.length; i += 12) {
        $.Msg("SceneProbe ", lines.slice(i, i + 12).join(" | "));
    }
    $.Schedule(2, probeSceneFocus);
}

/**
 * rotation_entity_name is captured when a portrait loads. Writing it later reads back and does not
 * retarget the spin, so each building is its own panel and the focus switch shows that panel.
 */
const SCENE_FOCUS = [
    { entity: "house", camera: "camera_house", panelId: "LobbySceneHouse" },
    { entity: "hotel", camera: "camera_hotel", panelId: "LobbySceneHotel" },
];
let sceneFocusIndex = 0;

function probeSceneFocus() {
    const focus = SCENE_FOCUS[sceneFocusIndex % SCENE_FOCUS.length];
    sceneFocusIndex++;
    for (const other of SCENE_FOCUS) {
        const panel = $("#" + other.panelId);
        if (panel) panel.SetHasClass("Hidden", other.panelId !== focus.panelId);
    }
    const panel = $("#" + focus.panelId) as any;
    const label = $("#LobbySceneSpikeLabel") as LabelPanel;
    if (label) label.text = `Focus ${focus.entity}`;
    $.Msg("SceneProbe show ", focus.panelId, " lerp ", focus.camera);
    if (panel && panel.IsValid()) {
        try {
            $.Msg("SceneProbe LerpToCameraEntity -> ", panel.LerpToCameraEntity(focus.camera, 0.75));
        } catch (err) {
            $.Msg("SceneProbe LerpToCameraEntity threw ", err);
        }
    }
    $.Schedule(4, probeSceneFocus);
}

/**
 * Text-only rows, created once per player and updated in place. No native avatar panels and no
 * delete-and-recreate on every update (the first version rebuilt CitadelAvatarImage rows on each
 * route change, a suspect for the access violation right after connect).
 */
function DrawLobby(view: SessionView) {
    const list = $("#LobbyPlayers");
    const seen: Record<string, boolean> = {};
    for (const p of view.players) {
        const id = `LobbyPlayer_${p.key.replace(/[^A-Za-z0-9_]/g, "_")}`;
        seen[id] = true;
        let row = list.FindChild(id);
        if (!row) {
            row = $.CreatePanel("Panel", list, id);
            row.AddClass("LobbyPlayerRow");
            const name = $.CreatePanel("Label", row, "LobbyPlayerName");
            name.AddClass("LobbyPlayerName");
            const status = $.CreatePanel("Label", row, "LobbyPlayerStatus");
            status.AddClass("LobbyPlayerStatus");
        }
        row.SwitchClass("lobbyphase", `LobbyPhase_${p.phase}`);
        row.SetHasClass("LobbyReady", p.ready);
        row.SetHasClass("LobbyAway", p.away);
        row.SetHasClass("LobbyYou", p.key === view.you.key);
        (row.FindChild("LobbyPlayerName") as LabelPanel).text = p.bot ? `${p.name} (bot)` : p.name;
        let text = PHASE_LABEL[p.phase];
        if (p.phase === "pregame" && p.ready) text = "Ready";
        // Humans only: bots get their hero assigned for them.
        if (p.phase === "pregame" && !p.bot && p.heroId === 0) text = locale["lobby_picking_hero"];
        // Joined the spectator team on purpose: not picking a hero, not waited for.
        if (p.phase === "pregame" && p.spectating) text = locale["lobby_spectating"];
        if (p.away) text += " (away)";
        (row.FindChild("LobbyPlayerStatus") as LabelPanel).text = text;
    }
    for (const row of list.Children()) {
        if (!seen[row.id]) row.DeleteAsync(0);
    }

    const pill = $("#LobbyPostgamePill") as LabelPanel;
    pill.SetHasClass("Hidden", view.postgameCount === 0);
    pill.text = view.postgameCount === 1 ? "1 player still viewing results" : `${view.postgameCount.toFixed(0)} players still viewing results`;

    const status = $("#LobbyStatus") as LabelPanel;
    if (view.liveMatchId !== -1) status.text = "A match is in progress";
    else if (view.countdown >= 0) status.text = `Starting in ${view.countdown.toFixed(0)}...`;
    else status.text = "Waiting for everyone to ready up";

    const last = $("#LobbyLastResult") as LabelPanel;
    last.SetHasClass("Hidden", !view.lastResult || view.lastResult.winnerName === "");
    if (view.lastResult) last.text = `Last match won by ${view.lastResult.winnerName}`;

    ($("#ReadyLabel") as LabelPanel).text = view.you.ready ? "Not ready" : "Ready";
    const readyButton = $("#ReadyButton");
    readyButton.SetHasClass("IsReady", view.you.ready);
    // Readying up needs a hero (the server refuses it too); un-readying is always allowed.
    const canReady = view.you.ready || (view.you.hasHero && !view.you.spectating);
    readyButton.SetHasClass("poor", !canReady);
    readyButton.enabled = canReady;
    // Spectators have nothing to ready up for, so the button isn't shown at all.
    readyButton.SetHasClass("Hidden", view.you.spectating);
    for (const child of readyButton.Children()) child.enabled = canReady;
}

/** Lobby actions go through Modlock.press (authenticated, only while this HUD is shown); the console command is the fallback. */
function SendLobbyAction(action: string, fallbackCommand: string) {
    if (!Modlock.press(action)) {
        $.DispatchEvent('CitadelConCommand', fallbackCommand);
    }
}

function LeavePostgame() {
    SendLobbyAction("leave_postgame", "monopolis_leavepostgame");
}

function ToggleReady() {
    const ready = latestSession?.you.ready ?? false;
    if (!ready && (!latestSession?.you.hasHero || latestSession.you.spectating)) return;
    SendLobbyAction(ready ? "unready" : "ready", ready ? "monopolis_unready" : "monopolis_ready");
}
