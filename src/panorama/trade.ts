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

/**
 * A route's JSON, or {} when the attribute is empty. This file is included before hud.ts, and the
 * trade route fires while the script is still loading, so it cannot call ReadRoute.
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

/** Confirm and Accept stay off for an in-debt player the house rule would refuse. A keep-fee shortfall only warns. */
function SyncTradeDebtWarning() {
    const root = $.GetContextPanel();
    const note = $("#TradeSidebarNote") as LabelPanel;
    const session = ReadTradeRoute("session") as Partial<SessionView>;
    const trade = ReadTradeRoute("trade") as Partial<TradeState>;
    const turn = ReadTradeRoute("current_turn") as Partial<TurnState>;
    const queue = ReadTradeRoute("task_queue") as Partial<TaskQueueState>;
    const ui = ReadTradeRoute("ui_state") as Partial<UIState>;
    const playersMap = ReadTradeRoute("player_state") as PanoramaPlayerState;
    const ownership = ReadTradeRoute("property_ownership") as Record<string, PropertyOwnership>;

    let message: string | undefined;
    let charges: TradeDebtCharge[] | undefined;
    let block = false;
    const task = Array.isArray(queue.tasks) && queue.tasks.length > 0 ? queue.tasks[0] : undefined;
    const isMortgaged = (property: PurchasableTiles) => ownership[property]?.houseCount === -1;
    if (ui.type === "trade" && turn.type && typeof turn.pID === "number" && Array.isArray(trade.offers)) {
        const players = Object.values(playersMap);
        const actorFromTask = task ? queueActorId(task) : undefined;
        const actorId = actorFromTask !== undefined ? actorFromTask : turn.pID;
        const debtor = playersMap[actorId] ?? players.find(p => p.pID === actorId);
        // The block is only this actor, and only while they are already in debt.
        let coveredByDebt: PlayerID | undefined;
        if (debtor) {
            const breakdown = tradeDebtBreakdown({
                debtor: { pID: debtor.pID, money: debtor.money, name: debtor.connection?.name },
                debt: getDebt(turn as TurnState, players, ownership as OwnershipMap, task),
                offers: trade.offers,
                isMortgaged,
            });
            if (breakdown) {
                block = !!session.tradeMustCoverDebt;
                message = block ? breakdown.message : breakdown.warning;
                charges = breakdown.charges;
                coveredByDebt = debtor.pID;
            }
        }
        // Anyone taking a mortgaged title is warned when the money lines leave the keep fee unpaid.
        const roster = players
            .filter(player => typeof player.pID === "number")
            .map(player => ({ pID: player.pID, money: player.money, name: player.connection?.name }));
        const keep = tradeKeepFeeWarning({
            players: roster,
            offers: trade.offers,
            isMortgaged,
            except: coveredByDebt,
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
        // Same glue the send menu uses, so the icon stays centred on the number.
        const soul = '<img class="inlinegold" src="s2r://panorama/images/hud/icons/icon_soul.vsvg" />';
        note.text = shown
            ? message!.replace(/\d+/g, (count) => `<span class="SoulCount">${soul}\u2060${count}</span>`)
            : TRADE_NOTE;
        note.SetHasClass("DebtShort", block);
        note.SetHasClass("poor", block);
        note.SetHasClass("Warn", shown && !block);
        note.hittest = shown;
        bindDebtBreakdownTooltip(note, shown ? charges : undefined);
    }
    setTradeActionEnabled("TradeConfirmButton", !block);
    setTradeActionEnabled("TradeAcceptButton", !block);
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
 * Gives and gets price every offer on that side. Net is gets minus gives.
 * The balance is souls only, the same figure the debt warning calls "after this trade".
 * Property and jail cards do not move it.
 */
function fillOfferValue(section: Panel, pID: PlayerID, offers: readonly TradeOffers[]) {
    const side = tradePlayerValue(pID, offers, TradeTileMortgaged);
    const gives = section.FindChildTraverse("TradeOfferGivesFigure") as LabelPanel | null;
    const gets = section.FindChildTraverse("TradeOfferGetsFigure") as LabelPanel | null;
    const net = section.FindChildTraverse("TradeOfferNetFigure") as LabelPanel | null;
    const sign = section.FindChildTraverse("TradeOfferNet");
    if (gives) gives.text = side.gives.toFixed(0);
    if (gets) gets.text = side.gets.toFixed(0);
    if (net) net.text = formatTradeNet(side.net);
    if (sign) {
        sign.SetHasClass("Pos", side.net > 0);
        sign.SetHasClass("Neg", side.net < 0);
        sign.SetHasClass("Zero", side.net === 0);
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

Modlock.route("trade", (tradeState: TradeState) => {
    $.Msg("trade", tradeState);
    SyncTradeDebtWarning();
    if (!tradeState) {
        // hud.ts may not have loaded yet when this route first fires.
        if (typeof RefreshTradeStripOffers === "function") RefreshTradeStripOffers();
        SyncAllTradeMoneyPills();
        return;
    }
    SyncTradeSlotChrome(tradeState);

    const playerStates = JSON.parse($.GetContextPanel().GetAttributeString("modlock_route_player_state", "{}")) as PanoramaPlayerState;

    const summary = $("#TradeSummary");
    if (summary && summary.IsValid()) {
        summary.RemoveAndDeleteChildren();
        FillTradeOffers(summary, tradeState);
    }
    let tradeConfirmContainer = $("#TradeConfirmation");
    tradeConfirmContainer.SetHasClass("Hidden", tradeState.status === TradeStateStatus.ModifyTrade);
    $("#TradeAcceptButtons").SetHasClass("Hidden", tradeState.status === TradeStateStatus.Finalized);
    if (tradeState.status === TradeStateStatus.Confirmation) {
        let tradeConfirmPlayerContainer = $("#TradeConfirmationStatus");
        tradeConfirmPlayerContainer.RemoveAndDeleteChildren();
        for (let participant of Object.values(tradeState.participants)) {
            let playerPanel = $.CreatePanel("Panel", tradeConfirmPlayerContainer, "TradeConfirmPlayerSlot_" + participant);
            playerPanel.BLoadLayoutSnippet("TradeConfirmationSlot");
            playerPanel.SetHasClass("Accepted", tradeState.confirmations[participant] == true);
            playerPanel.SetHasClass("Rejected", tradeState.confirmations[participant] == false);
            (playerPanel.FindChildTraverse("PlayerImage") as CitadelAvatarImagePanel).steamid = playerStates[participant].steamId;
        }
    }
    SyncTradeDebtWarning();
    SyncAllTradeMoneyPills();
    if (typeof RefreshTradeStripOffers === "function") RefreshTradeStripOffers();
});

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