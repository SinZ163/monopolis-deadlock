function OnTradePropertyDragStart(panel: Panel, callback: any) {
    $.Msg("DragStart", panel);
    $.Msg("DragStart2", callback);
    if (panel.BHasClass("GroupLocked") || panel.BHasClass("Arriving")) {
        return false;
    }
    if (panel.BHasClass("Owner")) {
        let displayPanel = $.CreatePanel("Panel", panel, "TradeDragImage");
        (displayPanel.Data() as any).tile = (panel.Data() as any).tile;
        (displayPanel.Data() as any).category = (panel.Data() as any).category;
        (displayPanel.Data() as any).pID = (panel.Data() as any).pID;
        displayPanel.AddClass((panel.Data() as any).category);
        $.CreatePanel("Panel", displayPanel, "Body");
        $.CreatePanel("Panel", displayPanel, "MortgageSlash");
        displayPanel.SetHasClass("Owner", panel.BHasClass("Owner"));
        displayPanel.SetHasClass("Mortgaged", panel.BHasClass("Mortgaged"));
        displayPanel.AddClass("TradePropertyCategoryCell");
        callback.displayPanel = displayPanel;
        callback.offsetX = 0;
        callback.offsetY = 0;
    }
    return true;
}
function OnTradePropertyDragEnd(panel: Panel, draggedPanel: Panel) {
    $.Msg("DragEnd", panel.id, panel.Data());
    $.Msg("DragEnd2", draggedPanel.id, draggedPanel.Data());
    draggedPanel.DeleteAsync(0);
    return true;
}
function OnTradePropertyDragEnter(panel: Panel, draggedPanel: Panel) {
    $.Msg("DragEnter", panel.id, panel.Data());
    $.Msg("DragEnter2", draggedPanel.id, draggedPanel.Data());
}
function OnTradePropertyDragLeave(panel: Panel, draggedPanel: Panel) {
    $.Msg("DragLeave", panel.id, panel.Data());
    $.Msg("DragLeave2", draggedPanel.id, draggedPanel.Data());
}
function OnTradePropertyDragDrop(panel: Panel, draggedPanel: Panel) {
    $.Msg("DragDrop", panel.id, panel.Data());
    $.Msg("DragDrop2", draggedPanel.id, draggedPanel.Data());
    let newPID: PlayerID = (panel.Data() as any).pID;
    let oldPID: PlayerID = (draggedPanel.Data() as any).pID;
    // Ignore a drop whose target or dragged copy has no pID, rather than send "to":null or "from":null.
    if (typeof newPID !== "number" || typeof oldPID !== "number") {
        $.Msg("Trade drop ignored: no pID on", panel.id, newPID, oldPID);
        return;
    }
    // One drop can reach both the property container and its slot; handle it once.
    if ((draggedPanel.Data() as any).dropped) return;
    (draggedPanel.Data() as any).dropped = true;
    if (draggedPanel.BHasClass("TradePropertyCategoryCell")) {
        let tile: PurchasableTiles = (draggedPanel.Data() as any).tile;
        $.Msg(tile, oldPID, newPID);
        if (newPID !== oldPID) {
            SendTrade({ type: "add_property", property: tile, from: oldPID, to: newPID });
        }
    } else if (draggedPanel.BHasClass("TradeMoneyCell")) {
        // The amount was read from the source entry when the drag started.
        const value = Number((draggedPanel.Data() as any).money);
        if (newPID !== oldPID && Number.isFinite(value) && value > 0) {
            SendTrade({ type: "add_money", money: value, from: oldPID, to: newPID });
        }
    } else if (draggedPanel.BHasClass("TradeJailCardCell")) {
        let deck: Deck = (draggedPanel.Data() as any).deck;
        if (newPID !== oldPID) {
            SendTrade({ type: "add_jailcard", deck, from: oldPID, to: newPID });
        }
    }
}

function OnTradeJailCardDragStart(panel: Panel, callback: any) {
    let displayPanel = $.CreatePanel("Panel", panel, "TradeDragJailCard");
    const deck: Deck = (panel.Data() as any).deck;
    (displayPanel.Data() as any).deck = deck;
    (displayPanel.Data() as any).pID = (panel.Data() as any).pID;
    displayPanel.AddClass("JailKeycard");
    displayPanel.AddClass(deck);
    displayPanel.AddClass("TradeJailCardCell");
    const icon = $.CreatePanel("Image", displayPanel, "JailKeycardIcon") as ImagePanel;
    icon.SetImage(JailIcon(deck));
    callback.displayPanel = displayPanel;
    callback.offsetX = 0;
    callback.offsetY = 0;
    return true;
}
function OnTradeJailCardDragEnd(panel: Panel, draggedPanel: Panel) {
    draggedPanel.DeleteAsync(0);
    return true;
}

/**
 * The amount in a money NumberEntry. panel.text is the text the entry shows, which follows typing and the
 * +/- buttons straight away, while .value may lag until the entry commits. Prefer the shown text; fall back
 * to .value when the text is empty.
 */
function ReadTradeMoney(panel: NumberEntryPanel): number {
    const shown = String((panel as any).text ?? "").trim();
    if (shown !== "") {
        const n = Number(shown);
        if (Number.isFinite(n)) return n;
    }
    const value = Number(panel.value);
    return Number.isFinite(value) ? value : 0;
}

/** The souls entry beside a money pill, or the entry itself. */
function TradeMoneyEntry(panel: Panel): NumberEntryPanel | null {
    if (panel.paneltype === "NumberEntry") return panel as NumberEntryPanel;
    const row = panel.GetParent();
    return row ? row.FindChildTraverse("TransferMoney") as NumberEntryPanel : null;
}

/** True when `amount` is more than this giver can still add. Same room as the send menu. */
function TradeMoneyOverBudget(from: PlayerID, amount: number): boolean {
    if (amount <= 0) return false;
    return amount > MoneyRoom(TradeMenuPlayer(from)?.money ?? 0, TradeMenuOffers(), from);
}

/** The pill stays dim at 0, and turns poor (and stops dragging) when the entry is more than this player can add. */
function SyncTradeMoneyPill(entry: NumberEntryPanel) {
    const row = entry.GetParent();
    if (!row) return;
    const amount = Math.floor(ReadTradeMoney(entry));
    const from = (entry.Data() as { pID?: PlayerID }).pID;
    const poor = typeof from === "number" && TradeMoneyOverBudget(from, amount);
    row.SetHasClass("Empty", amount <= 0);
    row.SetHasClass("Poor", poor);
    const pill = row.FindChildTraverse("TradeMoneyPill");
    if (pill) pill.SetDraggable(!poor);
}

function SyncAllTradeMoneyPills() {
    for (let pID = 0; pID < 6; pID++) {
        const slot = $(`#TradePlayerSlot_${pID}`);
        if (!slot || !slot.IsValid()) continue;
        const entry = slot.FindChildTraverse("TransferMoney") as NumberEntryPanel | null;
        if (entry) SyncTradeMoneyPill(entry);
    }
}

function OnTradeMoneyDragStart(panel: Panel, callback: any) {
    const entry = TradeMoneyEntry(panel);
    if (!entry) return false;
    SyncTradeMoneyPill(entry);
    const money = Math.floor(ReadTradeMoney(entry));
    const from = (panel.Data() as { pID?: PlayerID }).pID;
    if (money <= 0 || typeof from !== "number" || entry.GetParent()?.BHasClass("Poor")) return false;
    $.DispatchEvent("UIHideTextTooltip");
    const displayPanel = $.CreatePanel("Panel", panel, "TradeDragMoney");
    displayPanel.AddClass("TradeMoneyCell");
    displayPanel.AddClass("TradeMoneyGhost");
    (displayPanel.Data() as any).money = money;
    (displayPanel.Data() as any).pID = (panel.Data() as any).pID;
    const icon = $.CreatePanel("Panel", displayPanel, "TradeMoneyGhostIcon");
    icon.AddClass("GoldIcon");
    const amount = $.CreatePanel("Label", displayPanel, "TradeMoneyGhostAmount") as LabelPanel;
    amount.text = String(money);
    callback.displayPanel = displayPanel;
    callback.offsetX = 0;
    callback.offsetY = 0;
    panel.AddClass("Dragging");
    return true;
}
function OnTradeMoneyDragEnd(panel: Panel, draggedPanel: Panel) {
    panel.RemoveClass("Dragging");
    draggedPanel.DeleteAsync(0);
    return true;
}

/**
 * Subtitle, and which cards say "In trade". Only tradeState.participants count;
 * the player who opened the trade is not in it until an offer includes them.
 */
function SyncTradeSlotChrome(tradeState?: TradeState) {
    if (!tradeState) {
        const raw = $.GetContextPanel().GetAttributeString("modlock_route_trade", "");
        if (raw !== "") {
            try { tradeState = JSON.parse(raw) as TradeState; } catch (e) { tradeState = undefined; }
        }
    }
    const playerRaw = $.GetContextPanel().GetAttributeString("modlock_route_player_state", "");
    let playerStates: PanoramaPlayerState = {};
    if (playerRaw !== "") {
        try { playerStates = JSON.parse(playerRaw) as PanoramaPlayerState; } catch (e) { playerStates = {}; }
    }

    const participants = tradeState?.participants ?? [];
    for (let pID = 0; pID < 6; pID++) {
        const slot = $(`#TradePlayerSlot_${pID}`);
        if (!slot || !slot.IsValid()) continue;
        const member = isTradeParticipant(participants, pID as PlayerID);
        slot.SetHasClass("InTrade", member);
        slot.SetHasClass("Idle", !member);
    }

    const sub = $("#TradeSubtitle");
    if (sub && sub.IsValid()) {
        let starterName = "";
        if (tradeState && typeof tradeState.initiator === "number") {
            const starter = playerStates[tradeState.initiator] ?? Object.values(playerStates).find(p => p.pID === tradeState!.initiator);
            starterName = starter?.connection?.name ?? "";
        }
        (sub as LabelPanel).text = starterName !== ""
            ? `Started by ${starterName}. Drag an item onto a player`
            : "Drag an item onto a player";
    }
}

const TRADE_NOTE = "Everyone in the trade must accept on the next screen. One rejection cancels it.";
const TRADE_SOUL_HTML = '<img class="inlinegold" src="s2r://panorama/images/hud/icons/icon_soul.vsvg" />';

/**
 * Route JSON for this script. The trade route can fire while this file is still loading, before
 * hud.js has defined ReadRoute, so this copy lives here.
 */
function ReadTradeRoute(name: string): any {
    const raw = $.GetContextPanel().GetAttributeString(`modlock_route_${name}`, "");
    if (raw === "") return {};
    try {
        return JSON.parse(raw);
    } catch (e) {
        return {};
    }
}

/** The in-debt shortfall for this trade, including keep fees on mortgaged titles the debtor is taking. */
interface ConfirmDebt {
    block: boolean;
    message: string;
    charges: TradeDebtCharge[];
    debtorId: PlayerID;
    after: number;
    owes: number;
}

/**
 * What the debtor would still owe after this trade. Undefined when they are not in debt or the
 * money lines already cover the debt and any keep fees they are taking. `block` is that shortfall
 * with the house rule on, which is what refuses Confirm and Accept.
 */
function ReadTradeDebt(): ConfirmDebt | undefined {
    const session = ReadTradeRoute("session") as Partial<SessionView>;
    const trade = ReadTradeRoute("trade") as Partial<TradeState>;
    const turn = ReadTradeRoute("current_turn") as Partial<TurnState>;
    const queue = ReadTradeRoute("task_queue") as Partial<TaskQueueState>;
    const ui = ReadTradeRoute("ui_state") as Partial<UIState>;
    const playersMap = ReadTradeRoute("player_state") as PanoramaPlayerState;
    const ownership = ReadTradeRoute("property_ownership") as Record<string, PropertyOwnership>;

    const task = Array.isArray(queue.tasks) && queue.tasks.length > 0 ? queue.tasks[0] : undefined;
    const isMortgaged = (property: PurchasableTiles) => ownership[property]?.houseCount === -1;
    if (ui.type !== "trade" || !turn.type || typeof turn.pID !== "number" || !Array.isArray(trade.offers)) return undefined;
    const players = Object.values(playersMap);
    const actorFromTask = task ? queueActorId(task) : undefined;
    const actorId = actorFromTask !== undefined ? actorFromTask : turn.pID;
    const debtor = playersMap[actorId] ?? players.find(p => p.pID === actorId);
    if (!debtor) return undefined;
    const breakdown = tradeDebtBreakdown({
        debtor: { pID: debtor.pID, money: debtor.money, name: debtor.connection?.name },
        debt: getDebt(turn as TurnState, players, ownership as OwnershipMap, task),
        offers: trade.offers,
        isMortgaged,
    });
    if (!breakdown) return undefined;
    const block = !!session.tradeMustCoverDebt;
    return {
        block,
        message: block ? breakdown.message : breakdown.warning,
        charges: breakdown.charges,
        debtorId: debtor.pID,
        after: breakdown.after,
        owes: breakdown.owes,
    };
}

/** Same glue the send menu uses, so the icon stays centred on the number. */
function withSoulCounts(message: string): string {
    return message.replace(/\d+/g, (count) => `<span class="SoulCount">${TRADE_SOUL_HTML}\u2060${count}</span>`);
}

/** Whether a title in the current ownership route is mortgaged. contextmenu.ts has not loaded yet on the first route. */
function TradeTileMortgaged(tile: PurchasableTiles): boolean {
    const ownership = ReadTradeRoute("property_ownership") as Record<string, PropertyOwnership>;
    const state = ownership[tile];
    return !!state && state.houseCount === -1;
}

/** The debt note, then any keep-fee warning for players that note does not already cover. */
function mergeTradeNote(current: string | undefined, keepWarning: string): string {
    if (!current) return keepWarning;
    const extra = keepWarning.replace(/^Warning: /, "");
    if (current.startsWith("Warning:")) return `${current} ${extra}`;
    return `${current} ${keepWarning}`;
}

/** True once anyone has rejected. That vote is not cleared before the trade closes. */
function tradeHasRejection(trade: Partial<TradeState> | undefined): boolean {
    const confirmations = trade?.confirmations;
    if (!confirmations) return false;
    for (const value of Object.values(confirmations)) {
        if (value === false) return true;
    }
    return false;
}

/** Confirm and Accept stay off for an in-debt player the house rule would refuse. A keep-fee shortfall only warns. */
function SyncTradeDebtWarning() {
    const root = $.GetContextPanel();
    const note = $("#TradeSidebarNote") as LabelPanel;
    const debt = ReadTradeDebt();
    let message = debt?.message;
    let charges = debt?.charges;
    const block = !!debt && debt.block;
    // Anyone else taking a mortgaged title is warned when the money lines leave the keep fee unpaid.
    const trade = ReadTradeRoute("trade") as Partial<TradeState>;
    const playersMap = ReadTradeRoute("player_state") as PanoramaPlayerState;
    const ui = ReadTradeRoute("ui_state") as Partial<UIState>;
    if (ui.type === "trade" && Array.isArray(trade.offers)) {
        const roster = Object.values(playersMap)
            .filter(player => player && typeof player.pID === "number")
            .map(player => ({ pID: player.pID, money: player.money, name: player.connection?.name }));
        const keep = tradeKeepFeeWarning({
            players: roster,
            offers: trade.offers,
            isMortgaged: TradeTileMortgaged,
            except: debt?.debtorId,
        });
        if (keep) {
            message = mergeTradeNote(message, keep.warning);
            charges = [...(charges ?? []), ...keep.charges];
        }
    }
    root.SetHasClass("TradeDebtShort", block);
    root.SetHasClass("TradeMortgageWarn", !!message && !block);
    if (note && note.IsValid()) {
        const shown = !!message;
        note.html = shown;
        note.text = shown ? withSoulCounts(message!) : TRADE_NOTE;
        note.SetHasClass("DebtShort", block);
        note.SetHasClass("poor", block);
        note.SetHasClass("Warn", shown && !block);
        note.hittest = shown;
        bindDebtBreakdownTooltip(note, shown ? charges : undefined);
    }
    setTradeActionEnabled("TradeConfirmButton", !block);
    // A rejection is already closing the trade. Accept must not look available for those 3 seconds.
    setTradeActionEnabled("TradeAcceptButton", !block && !tradeHasRejection(trade));
    // Money and debt can change while the confirm overlay is already up. The trade route does not fire then.
    refreshOpenConfirmation();
}

/** Rebuild the confirm overlay from the current trade when it is waiting on Accept. */
function refreshOpenConfirmation() {
    const trade = ReadTradeRoute("trade") as Partial<TradeState>;
    if (typeof TradeMenuPlayer !== "function" || typeof FillTradeConfirmation !== "function") return;
    if (!trade || trade.status === TradeStateStatus.ModifyTrade || typeof trade.status !== "number") return;
    if (!Array.isArray(trade.participants) || !Array.isArray(trade.offers)) return;
    FillTradeConfirmation(trade as TradeState);
}

/** The property card, same as the board and the trade tiles. `keep` stays clickable, such as a chip's remove button. */
function bindPropertyTooltip(panel: Panel, property: PurchasableTiles, keep?: Panel) {
    for (const child of panel.Children()) {
        if (child === keep) continue;
        child.hittest = false;
        for (const nested of child.Children()) {
            if (nested === keep) continue;
            nested.hittest = false;
        }
    }
    panel.hittest = true;
    panel.SetPanelEvent("onmouseover", () => {
        $.DispatchEvent(
            "UIShowCustomLayoutParametersTooltip",
            panel,
            "MonopolisPropertyTooltip",
            "file://{resources}/layout/{addon}/property.xml",
            `property=${property}`,
        );
    });
    panel.SetPanelEvent("onmouseout", () => {
        $.DispatchEvent("UIHideCustomLayoutTooltip", panel, "MonopolisPropertyTooltip");
    });
}

/** Hover the shortfall note for the lines that add up to what they owe. */
function bindDebtBreakdownTooltip(note: Panel, charges: TradeDebtCharge[] | undefined) {
    note.SetPanelEvent("onmouseover", () => {
        if (!charges || charges.length === 0) return;
        const lines = charges.map(charge => `${charge.amount}|${encodeURIComponent(charge.label)}`).join(",");
        $.DispatchEvent(
            "UIShowCustomLayoutParametersTooltip",
            note,
            "MonopolisDebtBreakdown",
            "file://{resources}/layout/{addon}/debtbreakdown.xml",
            `lines=${lines}`,
        );
    });
    note.SetPanelEvent("onmouseout", () => {
        $.DispatchEvent("UIHideCustomLayoutTooltip", note, "MonopolisDebtBreakdown");
    });
}

function setTradeActionEnabled(id: string, allowed: boolean) {
    const container = $(`#${id}`);
    if (!container) return;
    container.enabled = allowed;
    container.SetHasClass("DebtShort", !allowed);
    for (const child of container.Children()) {
        child.enabled = allowed;
    }
}

/** Seat order. Participants first, then anyone an offer still names. */
function tradeOfferPlayers(tradeState: TradeState): PlayerID[] {
    const ids = new Set<number>();
    for (const id of tradeState.participants ?? []) {
        if (typeof id === "number") ids.add(id);
    }
    for (const offer of tradeState.offers ?? []) {
        if (typeof offer.from === "number") ids.add(offer.from);
        if (typeof offer.to === "number") ids.add(offer.to);
    }
    return ([...ids] as PlayerID[]).sort((a, b) => a - b);
}

/** Chip label. The full deed name stays on the board and the send menu. */
function offerShortName(tile: PurchasableTiles): string {
    return locale["tile_short_" + tile] ?? locale["tile_" + tile] ?? tile;
}

function offerPlayerName(pID: PlayerID): string {
    const person = TradeMenuPlayer(pID);
    return person && person.name !== "" ? person.name : "Player " + pID;
}

function offerColour(offer: TradeOffers): string {
    if (offer.type === "property") return TileSwatch(offer.property);
    if (offer.type === "jailcard") return offer.deck;
    return "souls";
}

/** One money line per pair, so the other seat is enough to tell souls chips apart. */
function offerChipId(side: "gives" | "gets", pID: PlayerID, offer: TradeOffers): string {
    if (offer.type === "property") return `TradeOfferChip_${side}_${pID}_property_${offer.property}`;
    if (offer.type === "jailcard") return `TradeOfferChip_${side}_${pID}_jail_${offer.deck}`;
    const other = side === "gives" ? offer.to : offer.from;
    return `TradeOfferChip_${side}_${pID}_money_${other}`;
}

function bindOfferRemove(button: Panel, offer: TradeOffers) {
    if (offer.type === "property") {
        const property = offer.property;
        button.SetPanelEvent("onactivate", () => SendTrade({ type: "remove_property", property }));
        return;
    }
    if (offer.type === "money") {
        const money = offer.money;
        const from = offer.from;
        const to = offer.to;
        button.SetPanelEvent("onactivate", () => SendTrade({ type: "remove_money", money, from, to }));
        return;
    }
    const deck = offer.deck;
    button.SetPanelEvent("onactivate", () => SendTrade({ type: "remove_jailcard", deck }));
}

/** Gives points at the recipient, Gets points back at the giver. The name takes that hero's title colour. */
function addOfferWho(chip: Panel, id: string, before: Panel | undefined, other: PlayerID, arrow: string) {
    const wrap = $.CreatePanel("Panel", chip, id + "_Who");
    wrap.AddClass("TradeOfferWho");
    const person = TradeMenuPlayer(other);
    if (person && person.heroId > 0) wrap.SwitchClass("hero", "hero_" + person.heroId);
    // #PlayerName is how the hero sheets colour a name. This label is not inside a player card.
    const label = $.CreatePanel("Label", wrap, "PlayerName");
    label.text = arrow + " " + offerPlayerName(other);
    label.hittest = false;
    if (before) chip.MoveChildBefore(wrap, before);
}

function addOfferPrice(chip: Panel, id: string, before: Panel | undefined, amount: number, mortgaged: boolean) {
    const price = $.CreatePanel("Panel", chip, id + "_Price");
    price.AddClass("TradeOfferPrice");
    price.SetHasClass("Mortgaged", mortgaged);
    $.CreatePanel("Panel", price, id + "_PriceSoul").AddClass("TradeOfferPriceSoul");
    const value = $.CreatePanel("Label", price, id + "_PriceValue");
    value.text = amount.toFixed(0);
    value.hittest = false;
    if (before) chip.MoveChildBefore(price, before);
}

function FillOfferChip(parent: Panel, id: string, offer: TradeOffers, side: "gives" | "gets") {
    const chip = $.CreatePanel("Panel", parent, id);
    if (!chip.BLoadLayoutSnippet("TradeOfferChip")) return;
    const colour = offerColour(offer);
    chip.AddClass(offer.type === "money" ? "souls" : offer.type);
    chip.AddClass(colour);
    const mark = chip.FindChildTraverse("TradeOfferMark");
    const label = chip.FindChildTraverse("TradeOfferLabel") as LabelPanel | null;
    const remove = chip.Children().find(child => child.BHasClass("TradeOfferRemove"));
    if (offer.type === "property" && mark && label) {
        mark.AddClass("TradeOfferSwatch");
        mark.AddClass(colour);
        $.CreatePanel("Panel", mark, id + "_Lip").AddClass("TradeOfferLip");
        const mortgaged = TradeTileMortgaged(offer.property);
        if (mortgaged) {
            chip.AddClass("Mortgaged");
            mark.AddClass("Mortgaged");
            $.CreatePanel("Panel", mark, id + "_Slash").AddClass("TradeOfferSlash");
        }
        label.text = offerShortName(offer.property);
        addOfferPrice(chip, id, remove, titleTradeValue(offer.property, mortgaged), mortgaged);
    } else if (offer.type === "jailcard" && mark && label) {
        mark.AddClass("TradeOfferJail");
        mark.AddClass(offer.deck);
        const icon = $.CreatePanel("Image", mark, id + "_Icon") as ImagePanel;
        icon.SetImage(JailIcon(offer.deck));
        label.text = "Get Out of Jail Free";
        addOfferPrice(chip, id, remove, tradeOfferValue(offer, TradeTileMortgaged), false);
    } else if (offer.type === "money" && mark && label) {
        mark.AddClass("TradeOfferSoul");
        label.text = offer.money.toFixed(0);
    }
    const other = side === "gives" ? offer.to : offer.from;
    addOfferWho(chip, id, remove, other, side === "gives" ? "\u2192" : "\u2190");
    if (remove) bindOfferRemove(remove, offer);
    if (offer.type === "property") bindPropertyTooltip(chip, offer.property, remove);
}

function fillOfferLane(lane: Panel | null, pID: PlayerID, side: "gives" | "gets", offers: readonly TradeOffers[]) {
    if (!lane) return;
    let count = 0;
    for (const offer of offers) {
        const mine = side === "gives" ? offer.from === pID : offer.to === pID;
        if (!mine) continue;
        FillOfferChip(lane, offerChipId(side, pID, offer), offer, side);
        count++;
    }
    if (count === 0) {
        const none = $.CreatePanel("Label", lane, "TradeOfferNone_" + side + "_" + pID);
        none.AddClass("TradeOfferNone");
        none.text = "Nothing";
    }
}

/** Signed net. Zero reads as neither a gain nor a loss. */
function formatTradeNet(net: number): string {
    if (net > 0) return "+" + net.toFixed(0);
    if (net < 0) return "\u2212" + Math.abs(net).toFixed(0);
    return "\u00B10";
}

/**
 * One player's value row, and the souls they hold now and after the money lines move.
 * Gives and gets price every offer on that side. Net is gets minus gives, then the keep fee
 * on mortgaged titles this player is taking. The balance stays the money lines only.
 */
function fillOfferValue(section: Panel, pID: PlayerID, offers: readonly TradeOffers[]) {
    const side = tradePlayerValue(pID, offers, TradeTileMortgaged);
    const keepFee = incomingKeepFeeCharges(offers, pID, TradeTileMortgaged).reduce((sum, row) => sum + row.amount, 0);
    const netValue = side.net - keepFee;
    const gives = section.FindChildTraverse("TradeOfferGivesFigure") as LabelPanel | null;
    const gets = section.FindChildTraverse("TradeOfferGetsFigure") as LabelPanel | null;
    const net = section.FindChildTraverse("TradeOfferNetFigure") as LabelPanel | null;
    const sign = section.FindChildTraverse("TradeOfferNet");
    if (gives) gives.text = side.gives.toFixed(0);
    if (gets) gets.text = side.gets.toFixed(0);
    if (net) net.text = formatTradeNet(netValue);
    if (sign) {
        sign.SetHasClass("Pos", netValue > 0);
        sign.SetHasClass("Neg", netValue < 0);
        sign.SetHasClass("Zero", netValue === 0);
        sign.SetHasClass("Fee", keepFee > 0);
        if (keepFee > 0) {
            const message = "Includes the " + keepFee.toFixed(0) + " keep fee paid to the bank.";
            const row = sign.GetParent();
            if (row) row.hittest = true;
            for (const child of sign.Children()) {
                child.hittest = false;
                for (const nested of child.Children()) nested.hittest = false;
            }
            sign.hittest = true;
            sign.SetPanelEvent("onmouseover", () => {
                $.DispatchEvent("UIShowTextTooltip", sign, message);
            });
            sign.SetPanelEvent("onmouseout", () => {
                $.DispatchEvent("UIHideTextTooltip");
            });
        }
    }

    const now = TradeMenuPlayer(pID)?.money ?? 0;
    const after = moneyAfterOffers(pID, now, offers);
    const nowLabel = section.FindChildTraverse("TradeOfferBalanceNow") as LabelPanel | null;
    const afterLabel = section.FindChildTraverse("TradeOfferBalanceAfter") as LabelPanel | null;
    if (nowLabel) nowLabel.text = now.toFixed(0);
    if (afterLabel) afterLabel.text = after.toFixed(0);
}

/** Header total. Each offer is counted once, not again for the player who receives it. */
function fillTradeValueHeader(offers: readonly TradeOffers[]) {
    const figure = $("#TradeValueFigure") as LabelPanel | null;
    if (!figure) return;
    figure.text = tradeTotalValue(offers, TradeTileMortgaged).toFixed(0);
}

/**
 * The offer sidebar: one section per player, Gives and Gets beside the label,
 * then what that side is worth. Colour, price, mortgage, and the jail icon come
 * from the send menu. The x sends the same remove. The header total is the
 * whole trade, each offer once.
 */
function FillTradeOffers(summary: Panel, tradeState: TradeState) {
    const offers = tradeState.offers ?? [];
    fillTradeValueHeader(offers);
    for (const pID of tradeOfferPlayers(tradeState)) {
        const section = $.CreatePanel("Panel", summary, `TradeOfferPlayer_${pID}`);
        if (!section.BLoadLayoutSnippet("TradeOfferPlayer")) continue;
        const person = TradeMenuPlayer(pID);
        const coin = section.FindChildTraverse("TradeOfferCoin");
        if (coin && person && person.heroId > 0) coin.SwitchClass("hero", "hero_" + person.heroId);
        const hero = section.FindChildTraverse("TradeOfferHero") as CitadelHeroImagePanel | null;
        if (hero && person) hero.SetHeroID(person.heroId);
        const name = section.FindChildTraverse("TradeOfferName") as LabelPanel | null;
        if (name) name.text = offerPlayerName(pID);
        fillOfferLane(section.FindChildTraverse("TradeOfferGivesChips"), pID, "gives", offers);
        fillOfferLane(section.FindChildTraverse("TradeOfferGetsChips"), pID, "gets", offers);
        fillOfferValue(section, pID, offers);
    }
}

/**
 * The trade route can fire while this file is still loading, before the send menu (and the
 * confirm helpers further down this file) exist. Retry on the next frame instead of throwing,
 * which would skip the rest of the script.
 */
function OnTradeRoute(tradeState: TradeState, attempt = 0) {
    if (typeof TradeMenuPlayer !== "function" || typeof TilePrice !== "function" || typeof FillTradeConfirmation !== "function") {
        if (attempt < 8) $.Schedule(0, () => OnTradeRoute(tradeState, attempt + 1));
        return;
    }
    $.Msg("trade", tradeState);
    SyncTradeDebtWarning();
    if (!tradeState) {
        // hud.ts may not have loaded yet when this route first fires.
        FillTradeConfirmation(undefined);
        if (typeof RefreshTradeStripOffers === "function") RefreshTradeStripOffers();
        SyncAllTradeMoneyPills();
        return;
    }
    SyncTradeSlotChrome(tradeState);

    const summary = $("#TradeSummary");
    if (summary && summary.IsValid()) {
        summary.RemoveAndDeleteChildren();
        FillTradeOffers(summary, tradeState);
    }
    FillTradeConfirmation(tradeState);
    SyncTradeDebtWarning();
    SyncAllTradeMoneyPills();
    if (typeof RefreshTradeStripOffers === "function") RefreshTradeStripOffers();
}

/** Souls this player gives or gets. Properties and jail cards are not souls. */
function confirmSoulSum(pID: PlayerID, side: "gives" | "gets", offers: readonly TradeOffers[]): number {
    let sum = 0;
    for (const offer of offers) {
        if (offer.type !== "money") continue;
        const mine = side === "gives" ? offer.from === pID : offer.to === pID;
        if (mine) sum += offer.money;
    }
    return sum;
}

function signedAmount(value: number): string {
    if (value > 0) return "+" + value.toFixed(0);
    if (value < 0) return "-" + (-value).toFixed(0);
    return "0";
}

function joinNames(names: string[]): string {
    if (names.length <= 1) return names[0] ?? "";
    if (names.length === 2) return names[0] + " and " + names[1];
    let text = "";
    for (let i = 0; i < names.length; i++) {
        if (i > 0) text += i === names.length - 1 ? " and " : ", ";
        text += names[i];
    }
    return text;
}

function confirmLocalId(): PlayerID | undefined {
    const session = ReadTradeRoute("session") as Partial<SessionView>;
    const key = session.you?.key;
    if (!key) return undefined;
    const players = ReadTradeRoute("player_state") as PanoramaPlayerState;
    for (const player of Object.values(players)) {
        if (player.key === key) return player.pID;
    }
    return undefined;
}

function tradeStarterName(initiator: PlayerID): string {
    const players = ReadTradeRoute("player_state") as PanoramaPlayerState;
    const starter = players[initiator] ?? Object.values(players).find(p => p.pID === initiator);
    return starter?.connection?.name ?? "";
}

function confirmSeatStatus(pID: PlayerID, localId: PlayerID | undefined, confirmations: Partial<Record<PlayerID, boolean>>): { cls: "YourCall" | "Accepted" | "Waiting" | "Rejected"; text: string } {
    if (confirmations[pID] === true) return { cls: "Accepted", text: "Accepted" };
    if (confirmations[pID] === false) return { cls: "Rejected", text: "Rejected" };
    if (pID === localId) return { cls: "YourCall", text: "Your call" };
    return { cls: "Waiting", text: "Waiting" };
}

/** Escape a name before it goes into a label's HTML. */
function htmlEscape(text: string): string {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function confirmNameHtml(name: string): string {
    return `<span class="TradeConfirmEm">${htmlEscape(name)}</span>`;
}

/** Who has accepted, who is left, and why Accept might be off. One rejection still cancels the trade. */
function confirmFooterText(players: PlayerID[], localId: PlayerID | undefined, confirmations: Partial<Record<PlayerID, boolean>>, blocked: boolean): string {
    const rejected = players.filter(p => confirmations[p] === false);
    if (rejected.length > 0) {
        const names = rejected.map(p => confirmNameHtml(p === localId ? "You" : offerPlayerName(p)));
        return joinNames(names) + " rejected. One rejection cancels the trade.";
    }
    if (blocked) return "Accept is blocked until this trade covers what is owed.";
    const accepted = players.filter(p => confirmations[p] === true);
    const waiting = players.filter(p => confirmations[p] !== true);
    if (accepted.length === 0) return "Read it through, then accept or reject. One rejection cancels the trade.";
    if (waiting.length === 0) return "Everyone has accepted.";
    const acceptedNames = accepted.map(p => confirmNameHtml(p === localId ? "You" : offerPlayerName(p)));
    const waitingNames = waiting.map(p => confirmNameHtml(p === localId ? "you" : offerPlayerName(p)));
    const verb = accepted.length === 1 && accepted[0] !== localId ? "has" : "have";
    return joinNames(acceptedNames) + " " + verb + " accepted. Waiting on " + joinNames(waitingNames) + ". One rejection cancels the trade.";
}

function confirmLineId(side: "gives" | "gets", pID: PlayerID, offer: TradeOffers): string {
    if (offer.type === "property") return `TradeConfirmLine_${side}_${pID}_property_${offer.property}`;
    if (offer.type === "jailcard") return `TradeConfirmLine_${side}_${pID}_jail_${offer.deck}`;
    const other = side === "gives" ? offer.to : offer.from;
    return `TradeConfirmLine_${side}_${pID}_money_${other}`;
}

function fillConfirmWho(parent: Panel, other: PlayerID, arrow: string) {
    parent.RemoveAndDeleteChildren();
    const person = TradeMenuPlayer(other);
    if (person && person.heroId > 0) parent.SwitchClass("hero", "hero_" + person.heroId);
    const label = $.CreatePanel("Label", parent, "PlayerName");
    label.text = arrow + " " + offerPlayerName(other);
    label.hittest = false;
}

function fillConfirmLine(parent: Panel, id: string, offer: TradeOffers, side: "gives" | "gets") {
    const line = $.CreatePanel("Panel", parent, id);
    if (!line.BLoadLayoutSnippet("TradeConfirmLine")) return;
    const mark = line.FindChildTraverse("TradeConfirmMark");
    const name = line.FindChildTraverse("TradeConfirmLineName") as LabelPanel | null;
    const meta = line.FindChildTraverse("TradeConfirmLineMeta");
    const who = line.FindChildTraverse("TradeConfirmLineWho");
    if (offer.type === "property" && mark && name && meta) {
        const colour = offerColour(offer);
        mark.AddClass("TradeConfirmBar");
        mark.AddClass(colour);
        const mortgaged = TileMortgaged(offer.property);
        if (mortgaged) {
            line.AddClass("Mortgaged");
            mark.AddClass("Mortgaged");
        }
        name.text = offerShortName(offer.property);
        const shown = tradeOfferValue(offer, TradeTileMortgaged);
        const icon = $.CreatePanel("Panel", meta, id + "_Soul");
        icon.AddClass("TradeConfirmMetaSoul");
        const value = $.CreatePanel("Label", meta, id + "_Amt") as LabelPanel;
        value.AddClass("TradeConfirmMetaAmount");
        value.text = shown.toFixed(0);
        value.hittest = false;
    } else if (offer.type === "jailcard" && mark && name && meta) {
        mark.AddClass("TradeConfirmJail");
        mark.AddClass(offer.deck);
        const icon = $.CreatePanel("Image", mark, id + "_Icon") as ImagePanel;
        icon.SetImage(JailIcon(offer.deck));
        name.text = "Get Out of Jail Free";
        const deck = $.CreatePanel("Label", meta, id + "_Deck") as LabelPanel;
        deck.text = offer.deck === "chance" ? "Chance card" : "Community Chest";
        deck.hittest = false;
    } else if (offer.type === "money" && mark && name && meta) {
        line.AddClass("Souls");
        mark.AddClass("TradeConfirmSoul");
        name.text = offer.money.toFixed(0);
        const word = $.CreatePanel("Label", meta, id + "_Souls") as LabelPanel;
        word.text = "souls";
        word.hittest = false;
    }
    if (who) {
        const other = side === "gives" ? offer.to : offer.from;
        fillConfirmWho(who, other, side === "gives" ? "\u2192" : "\u2190");
    }
    if (offer.type === "property") bindPropertyTooltip(line, offer.property);
}

function fillConfirmLane(lane: Panel | null, pID: PlayerID, side: "gives" | "gets", offers: readonly TradeOffers[]) {
    if (!lane) return;
    lane.RemoveAndDeleteChildren();
    let count = 0;
    for (const offer of offers) {
        const mine = side === "gives" ? offer.from === pID : offer.to === pID;
        if (!mine) continue;
        fillConfirmLine(lane, confirmLineId(side, pID, offer), offer, side);
        count++;
    }
    if (count === 0) {
        const none = $.CreatePanel("Label", lane, "TradeConfirmNone_" + side + "_" + pID);
        none.AddClass("TradeConfirmNone");
        none.text = "Nothing";
    }
}

/** Keep-fee note for mortgaged titles this player is receiving. The shortfall that blocks Accept is the debt breakdown, not this note. */
function fillConfirmFee(column: Panel, pID: PlayerID, offers: readonly TradeOffers[], local: boolean, after: number, debt: ConfirmDebt | undefined) {
    const panel = column.FindChildTraverse("TradeConfirmFee");
    const body = column.FindChildTraverse("TradeConfirmFeeBody") as LabelPanel | null;
    const check = column.FindChildTraverse("TradeConfirmFeeCheck") as LabelPanel | null;
    if (!panel || !body || !check) return;
    const rows = incomingKeepFeeCharges(offers, pID, (property) => TileMortgaged(property));
    if (rows.length === 0) {
        panel.SetHasClass("Hidden", true);
        return;
    }
    panel.SetHasClass("Hidden", false);
    const name = offerPlayerName(pID);
    const safeName = htmlEscape(name);
    const total = rows.reduce((sum, row) => sum + row.amount, 0);
    let liftSum = 0;
    for (const row of rows) liftSum += unmortgageCostOf(row.property);
    const who = local ? "You" : safeName;
    const keepWord = rows.length === 1 ? "mortgage" : "mortgages";
    const them = rows.length === 1 ? "it" : "them";
    body.html = true;
    body.text = who + " will need to pay to keep the " + keepWord + " (" + withSoulCounts(total.toFixed(0)) + ") or unmortgage " + them + " (" + withSoulCounts(liftSum.toFixed(0)) + ").";
    // The whole box opens the per-title breakdown, not only the first line.
    for (const child of panel.Children()) {
        child.hittest = false;
        for (const nested of child.Children()) nested.hittest = false;
    }
    panel.hittest = true;
    bindDebtBreakdownTooltip(panel, mortgageCharges(rows));
    const debtorShort = !!debt && debt.debtorId === pID;
    const short = debtorShort || after < total;
    panel.SetHasClass("Short", short);
    panel.SetHasClass("Covers", !short);
    const have = local ? "you have" : safeName + " has";
    check.html = true;
    if (debtorShort && debt) {
        check.text = "After this trade " + have + " " + withSoulCounts(debt.after.toFixed(0)) + ", but owe " + withSoulCounts(debt.owes.toFixed(0)) + ".";
    } else if (short) {
        check.text = "After this trade " + have + " " + withSoulCounts(after.toFixed(0)) + ", short of the " + withSoulCounts(total.toFixed(0)) + " keep fee.";
    } else {
        check.text = "After this trade " + have + " " + withSoulCounts(after.toFixed(0)) + ". That covers the fee.";
    }
}

function setSignedTotal(column: Panel, panelId: string, labelId: string, value: number, keepFee = 0) {
    const panel = column.FindChildTraverse(panelId);
    const label = column.FindChildTraverse(labelId) as LabelPanel | null;
    if (panel) {
        panel.SetHasClass("Pos", value > 0);
        panel.SetHasClass("Neg", value < 0);
        panel.SetHasClass("Zero", value === 0);
        // The star marks a net that has the bank's keep fee taken out, so it no longer matches Gets minus Gives.
        panel.SetHasClass("Fee", keepFee > 0);
    }
    if (label) label.text = signedAmount(value);
    if (!panel || keepFee <= 0) return;
    const message = "Includes the " + keepFee.toFixed(0) + " keep fee paid to the bank.";
    for (const child of panel.Children()) {
        child.hittest = false;
        for (const nested of child.Children()) nested.hittest = false;
    }
    panel.hittest = true;
    panel.SetPanelEvent("onmouseover", () => {
        $.DispatchEvent("UIShowTextTooltip", panel, message);
    });
    panel.SetPanelEvent("onmouseout", () => {
        $.DispatchEvent("UIHideTextTooltip");
    });
}

function fillConfirmColumn(list: Panel, pID: PlayerID, tradeState: TradeState, localId: PlayerID | undefined, debt: ConfirmDebt | undefined) {
    const column = $.CreatePanel("Panel", list, "TradeConfirmPlayer_" + pID);
    if (!column.BLoadLayoutSnippet("TradeConfirmationSlot")) return;
    const offers = tradeState.offers ?? [];
    const person = TradeMenuPlayer(pID);
    const confirmations = tradeState.confirmations ?? {};

    // Portrait and name take this player's hero colour. The other names on each line take theirs.
    const head = column.FindChildTraverse("TradeConfirmHead");
    if (head && person && person.heroId > 0) head.SwitchClass("hero", "hero_" + person.heroId);
    const hero = column.FindChildTraverse("TradeConfirmHero") as CitadelHeroImagePanel | null;
    if (hero && person) hero.SetHeroID(person.heroId);
    const name = column.FindChildTraverse("PlayerName") as LabelPanel | null;
    if (name) name.text = offerPlayerName(pID);
    const isYou = localId === pID;
    column.SetHasClass("You", isYou);

    // Souls on hand, then souls once the money lines have moved. The keep fee stays out of this pair; the fee note compares against it.
    const money = person?.money ?? 0;
    const after = moneyAfterOffers(pID, money, offers);
    const nowLabel = column.FindChildTraverse("TradeConfirmSoulsNow") as LabelPanel | null;
    const afterLabel = column.FindChildTraverse("TradeConfirmSoulsAfter") as LabelPanel | null;
    if (nowLabel) nowLabel.text = money.toFixed(0);
    if (afterLabel) afterLabel.text = after.toFixed(0);

    const status = confirmSeatStatus(pID, localId, confirmations);
    const pill = column.FindChildTraverse("TradeConfirmPill") as LabelPanel | null;
    if (pill) pill.text = status.text;
    for (const cls of ["YourCall", "Accepted", "Waiting", "Rejected"] as const) {
        const on = cls === status.cls;
        column.SetHasClass(cls, on);
        pill?.SetHasClass(cls, on);
    }

    fillConfirmLane(column.FindChildTraverse("TradeConfirmGives"), pID, "gives", offers);
    fillConfirmLane(column.FindChildTraverse("TradeConfirmGets"), pID, "gets", offers);
    fillConfirmFee(column, pID, offers, isYou, after, debt);

    const worth = tradePlayerValue(pID, offers, TradeTileMortgaged);
    const givesLabel = column.FindChildTraverse("TradeConfirmGivesValue") as LabelPanel | null;
    const getsLabel = column.FindChildTraverse("TradeConfirmGetsValue") as LabelPanel | null;
    if (givesLabel) givesLabel.text = worth.gives.toFixed(0);
    if (getsLabel) getsLabel.text = worth.gets.toFixed(0);
    // Gives and gets are the trade. The keep fee is paid to the bank, so only the nets lose it.
    const keepFee = incomingKeepFeeCharges(offers, pID, (property) => TileMortgaged(property))
        .reduce((sum, row) => sum + row.amount, 0);
    const soulNet = confirmSoulSum(pID, "gets", offers) - confirmSoulSum(pID, "gives", offers);
    setSignedTotal(column, "TradeConfirmNetValue", "TradeConfirmNetValueAmount", worth.net - keepFee, keepFee);
    setSignedTotal(column, "TradeConfirmNetSouls", "TradeConfirmNetSoulsAmount", soulNet - keepFee, keepFee);
}

function fillConfirmBanner(debt: ConfirmDebt | undefined) {
    const block = $("#TradeConfirmBlock");
    const title = $("#TradeConfirmBlockTitle") as LabelPanel | null;
    const body = $("#TradeConfirmBlockBody") as LabelPanel | null;
    if (!block) return;
    const shown = !!debt;
    block.SetHasClass("Hidden", !shown);
    block.SetHasClass("Blocked", !!debt && debt.block);
    block.SetHasClass("Warn", !!debt && !debt.block);
    if (title) {
        title.text = !debt ? "" : debt.block ? "This trade can't be accepted yet" : "Souls may not cover what is owed";
    }
    if (body) {
        body.html = shown;
        body.text = shown ? withSoulCounts(debt!.message) : "";
        body.hittest = shown;
        bindDebtBreakdownTooltip(body, shown ? debt!.charges : undefined);
    }
}

/**
 * The confirm overlay. One column per player, then how many have accepted.
 * While the trade is still being edited the overlay stays collapsed.
 * A shortfall uses the same debt breakdown as the sidebar: the banner warns, and Accept
 * stays off only when that breakdown is blocking.
 */
function FillTradeConfirmation(tradeState: TradeState | undefined) {
    const root = $("#TradeConfirmation");
    if (!root || !root.IsValid()) return;
    if (!tradeState || tradeState.status === TradeStateStatus.ModifyTrade) {
        root.SetHasClass("Hidden", true);
        $("#TradeConfirmationStatus")?.RemoveAndDeleteChildren();
        $("#TradeConfirmBlock")?.SetHasClass("Hidden", true);
        return;
    }
    root.SetHasClass("Hidden", false);
    $("#TradeAcceptButtons")?.SetHasClass("Hidden", tradeState.status === TradeStateStatus.Finalized);

    const players = tradeOfferPlayers(tradeState);
    const offers = tradeState.offers ?? [];
    const localId = confirmLocalId();
    const debt = ReadTradeDebt();
    const confirmations = tradeState.confirmations ?? {};
    const accepted = players.filter(p => confirmations[p] === true).length;

    const starter = tradeStarterName(tradeState.initiator);
    const sub = $("#TradeConfirmSubtitle") as LabelPanel | null;
    if (sub) {
        sub.text = starter !== ""
            ? "Started by " + starter + " · read it through, then accept or reject"
            : "Read it through, then accept or reject";
    }
    const progress = $("#TradeConfirmProgressLabel") as LabelPanel | null;
    if (progress) progress.text = accepted.toFixed(0) + " of " + players.length.toFixed(0) + " accepted";
    const fill = $("#TradeConfirmProgressFill");
    if (fill) {
        const span = players.length === 0 ? 0 : Math.round((accepted / players.length) * 100);
        fill.style.width = span.toFixed(0) + "%";
    }

    fillConfirmBanner(debt);

    const list = $("#TradeConfirmationStatus");
    if (list) {
        list.RemoveAndDeleteChildren();
        for (const pID of players) fillConfirmColumn(list, pID, tradeState, localId, debt);
    }

    const moved = tradeTotalValue(offers, TradeTileMortgaged);
    const movedLabel = $("#TradeConfirmMovedAmount") as LabelPanel | null;
    if (movedLabel) movedLabel.text = moved.toFixed(0);

    const message = $("#TradeConfirmMessage") as LabelPanel | null;
    if (message) {
        message.html = true;
        message.text = confirmFooterText(players, localId, confirmations, !!debt && debt.block);
    }
}

/** Sends confirm. On the accept screen, with tradeAutoConfirm, that accepts for every participant. */
function TradeConfirm() {
    $.DispatchEvent('CitadelConCommand', `monopolis_trade ${JSON.stringify({type: "confirm"})}`);
}
function TradeCancel() {
    $.DispatchEvent('CitadelConCommand', `monopolis_trade ${JSON.stringify({type: "cancel"})}`);
}
function TradeAccept() {
    $.DispatchEvent('CitadelConCommand', `monopolis_trade ${JSON.stringify({type: "accept"})}`);
}
function TradeReject() {
    $.DispatchEvent('CitadelConCommand', `monopolis_trade ${JSON.stringify({type: "reject"})}`);
}

// Register after every helper in this file exists. The callback still waits if the send menu has not loaded.
Modlock.route("trade", (tradeState: TradeState) => OnTradeRoute(tradeState));