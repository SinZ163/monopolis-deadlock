function OnTradePropertyDragStart(panel: Panel, callback: any) {
    $.Msg("DragStart", panel);
    $.Msg("DragStart2", callback);
    if (panel.BHasClass("GroupLocked")) {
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
            $.DispatchEvent('CitadelConCommand', `monopolis_trade ${JSON.stringify({type: "add_property", property: tile, from: oldPID, to: newPID})}`);
        }
    } else if (draggedPanel.BHasClass("TradeMoneyCell")) {
        // The amount was read from the source entry when the drag started.
        const value = Number((draggedPanel.Data() as any).money);
        if (newPID !== oldPID && Number.isFinite(value) && value > 0) {
            $.DispatchEvent('CitadelConCommand', `monopolis_trade ${JSON.stringify({type: "add_money", money: value, from: oldPID, to: newPID})}`);
        }
    } else if (draggedPanel.BHasClass("TradeJailCardCell")) {
        let deck: Deck = (draggedPanel.Data() as any).deck;
        if (newPID !== oldPID) {
            $.DispatchEvent('CitadelConCommand', `monopolis_trade ${JSON.stringify({type: "add_jailcard", deck, from: oldPID, to: newPID})}`);
        }
    }
}

function jailCardIcon(deck: Deck): string {
    return deck === "chance"
        ? "s2r://panorama/images/icons/icon_info.vsvg"
        : "s2r://panorama/images/icons/icon_treasure.vsvg";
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
    icon.SetImage(jailCardIcon(deck));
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

function OnTradeMoneyDragStart(panel: NumberEntryPanel, callback: any) {
    let displayPanel = $.CreatePanel("NumberEntry", panel, "TradeDragMoney");
    const money = ReadTradeMoney(panel);
    displayPanel.value = money;
    (displayPanel.Data() as any).money = money;
    (displayPanel.Data() as any).pID = (panel.Data() as any).pID;
    displayPanel.AddClass("TradeMoneyCell");
    callback.displayPanel = displayPanel;
    callback.offsetX = 0;
    callback.offsetY = 0;
}
function OnTradeMoneyDragEnd(panel: Panel, draggedPanel: Panel) {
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

Modlock.route("trade", (tradeState: TradeState) => {
    $.Msg("trade", tradeState);
    if (!tradeState) return;
    SyncTradeSlotChrome(tradeState);

    $("#TradeSummary").RemoveAndDeleteChildren();
    const playerStates = JSON.parse($.GetContextPanel().GetAttributeString("modlock_route_player_state", "{}")) as PanoramaPlayerState;
    const propertyOwnerships = JSON.parse($.GetContextPanel().GetAttributeString("modlock_route_property_ownership", "{}")) as Record<PurchasableTiles, PropertyOwnership>;

    for (let [i, offer] of Object.entries(tradeState.offers)) {
        let panel = $.CreatePanel("Panel", $("#TradeSummary"), "TradeSummary_" + i);
        panel.BLoadLayoutSnippet("TradeOfferRow");
        (panel.FindChildTraverse("PlayerFromImage") as CitadelAvatarImagePanel).steamid = playerStates[offer.from].steamId;
        (panel.FindChildTraverse("PlayerFromName") as CitadelUserNamePanel).steamid = playerStates[offer.from].steamId;
        (panel.FindChildTraverse("PlayerToImage") as CitadelAvatarImagePanel).steamid = playerStates[offer.to].steamId;
        (panel.FindChildTraverse("PlayerToName") as CitadelUserNamePanel).steamid = playerStates[offer.to].steamId;

        let contentsPanel = panel.FindChildTraverse("TradeSummaryContents");
        if (!contentsPanel) return;
        
        if (offer.type === "property") {
            let propertyInfo = TilesObj[offer.property];
            let propertyPanel = $.CreatePanel("Panel", contentsPanel, "TradePropertyContainer_"+i);

            propertyPanel.AddClass(propertyInfo.type === "property" ? propertyInfo.category : propertyInfo.type);
            let ownership = propertyOwnerships[offer.property];
            if (ownership.houseCount === 0) {
                propertyPanel.AddClass("Owner");
            } else {
                propertyPanel.AddClass("Mortgaged");
            }
            propertyPanel.AddClass("TradePropertyCategoryCell");
            contentsPanel.SetPanelEvent("onactivate", () => {
                $.DispatchEvent('CitadelConCommand', `monopolis_trade ${JSON.stringify({type: "remove_property", property: (offer as PropertyTradeOffer).property})}`);
            });
        } else if (offer.type === "money") {
            let moneyContainer = $.CreatePanel("Label", panel.FindChildTraverse("TradeSummaryContents")!, "TradeMoneyContainer_"+i);
            moneyContainer.html = true;
            moneyContainer.SetDialogVariableInt("money", offer.money);
            moneyContainer.AddClass("TradeMoneyText");
            moneyContainer.text = locale["monopolis_money"].replaceAll("{d:money}", offer.money.toFixed(0));
            contentsPanel.SetPanelEvent("onactivate", () => {
                let moneyOffer = offer as MoneyTradeOffer;
                $.DispatchEvent('CitadelConCommand', `monopolis_trade ${JSON.stringify({type: "remove_money", money: moneyOffer.money, from: moneyOffer.from, to: moneyOffer.to})}`);
            });
        } else if (offer.type === "jailcard") {
            let cardPanel = $.CreatePanel("Panel", contentsPanel, "TradeJailCardContainer_"+i);
            cardPanel.AddClass("JailKeycard");
            cardPanel.AddClass(offer.deck);
            const icon = $.CreatePanel("Image", cardPanel, "JailKeycardIcon") as ImagePanel;
            icon.SetImage(jailCardIcon(offer.deck));
            contentsPanel.SetPanelEvent("onactivate", () => {
                $.DispatchEvent('CitadelConCommand', `monopolis_trade ${JSON.stringify({type: "remove_jailcard", deck: (offer as JailCardTradeOffer).deck})}`);
            });
        }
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