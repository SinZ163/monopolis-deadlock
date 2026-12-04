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
            var propertyContainer = $.CreatePanel("Panel", existingTradePanel, `TradePropertyContainer_${pID}`);
            propertyContainer.AddClass("TradePropertyContainer");
            $.RegisterEventHandler("DragEnter", propertyContainer, OnTradePropertyDragEnter);
            $.RegisterEventHandler("DragLeave", propertyContainer, OnTradePropertyDragLeave);
            $.RegisterEventHandler("DragDrop", propertyContainer, OnTradePropertyDragDrop);
            (propertyContainer.Data() as any).pID = pID;
            var moneyContainer = existingTradePanel.FindChildTraverse("TransferMoney") as NumberEntryPanel;
            $.RegisterEventHandler("DragStart", moneyContainer, OnTradeMoneyDragStart);
            $.RegisterEventHandler("DragEnd", moneyContainer, OnTradeMoneyDragEnd);
            (moneyContainer.Data() as any).pID = pID;
        }
    }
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
            let existingTradeCategoryContainer = tradePropertyContainer.FindChildTraverse(categoryTradeContainerId);
            if (!existingTradeCategoryContainer) {
                existingTradeCategoryContainer = $.CreatePanel("Panel", tradePropertyContainer, categoryTradeContainerId);
                existingTradeCategoryContainer.AddClass("TradePlayerSlotCategoryContainer");
            }
            if (!existingTradeCategoryContainer.FindChild(`TradeProperty_${pID}_${tile}`)) {
                let tradeTile = $.CreatePanel("Panel", existingTradeCategoryContainer, `TradeProperty_${pID}_${tile}`);
            
                $.CreatePanel("Panel", tradeTile, "Body");
                $.CreatePanel("Panel", tradeTile, "MortgageSlash");
                tradeTile.SetDraggable(true);
                tradeTile.AddClass(`TradePropertyCategoryCell`);
                tradeTile.AddClass(tileInfo.type === "property" ? tileInfo.category : tileInfo.type);
                $.RegisterEventHandler("DragStart", tradeTile, OnTradePropertyDragStart);
                $.RegisterEventHandler("DragEnd", tradeTile, OnTradePropertyDragEnd);
                (tradeTile.Data() as any).category = tileInfo.type === "property" ? tileInfo.category : tileInfo.type;
                (tradeTile.Data() as any).tile = tile;
                (tradeTile.Data() as any).pID = pID;
            }
            (existingTradeCategoryContainer.Data() as any).pID = pID;
        }
    }
});

Modlock.route("property_ownership", (ownership: Record<PurchasableTiles, PropertyOwnership>) => {
    if (!ownership) return;
    for (let [key, property] of Object.entries(ownership)) {
        OnPropertyChanged(key as PurchasableTiles, property, ownership);
    }
});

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
}

Modlock.route("auction", (auction: AuctionState) => {
    $.Msg("Auction| ", auction);
    if (!auction) return;
    latestAuction = auction;

    if (auction.property) {
        ensureAuctionProperty(auction.property);
    }
    
    //let currentPlayerColor = ColorToHexCode2(Players.GetPlayerColor(value.current_bidder));
    //$("#AuctionButtons").style.backgroundColor = `gradient ( linear, 0% 100%, 100% 0%, from( #00000000 ), to( ${currentPlayerColor} ) );`;
    ($("#AuctionButtons").style as any).backgroundColorOpacity = 1.0;
    //$("#AuctionButtons").style.backgroundColor = `gradient( radial, 50% 50%, 0% 0%, 20% 20%, from( #000000ff ), to( ${currentPlayerColor}ff ) );`;
    let historicalBidCount = $("#AuctionScreen").GetAttributeInt("historicalBids", 0);
    ($("#AuctionValueText") as LabelPanel).text = auction.current_bid.toFixed(0);
    let bids = auction.historical_bids;
    if (historicalBidCount > bids.length) {
        $("#BidHistory").RemoveAndDeleteChildren();
        historicalBidCount = 0;
    }

    // TODO: Show who is in vs withdrawn

    const playerStates = ReadRoute("player_state") as PanoramaPlayerState;
    for (let bidId = historicalBidCount; bidId < bids.length; bidId++) {
        let bid = bids[bidId];

        let bidPanel = $.CreatePanel("Panel", $("#BidHistory"), `Bid_${bidId}`);
        bidPanel.BLoadLayoutSnippet("AuctionBidHistoryRow");
        bidPanel.AddClass("Bid");
        //bidPanel.style.backgroundColor = ColorToHexCode2(Players.GetPlayerColor(bid.pID));
        $.Schedule(0, () => bidPanel.AddClass("Bid" + bid.amount));

        (bidPanel.FindChildTraverse("AuctionBidAvatar") as CitadelAvatarImagePanel).steamid = playerStates[bid.pID].steamId;
        (bidPanel.FindChildTraverse("AuctionBidName") as CitadelUserNamePanel).steamid = playerStates[bid.pID].steamId;
        (bidPanel.FindChildTraverse("AuctionBidLabel") as LabelPanel).text = locale["monopolis_auction_bid" + bid.amount];
    }
    $("#AuctionScreen").SetAttributeInt("historicalBids", bids.length);
    refreshCaps();
});

function OnPropertyChanged(tile: PurchasableTiles, value: PropertyOwnership, ownership: Record<PurchasableTiles, PropertyOwnership>) {
    let existingPanel = $(`#PropertyManagement_${tile}`);
    if (!existingPanel) {
        return;
    }

    // default to -2 so the -1's coming in from unowned cause the handler to run
    let currentOwner = existingPanel.GetAttributeInt("current_owner", -2);
    if (value.owner !== currentOwner) {
        existingPanel.RemoveClass(`Owner_${currentOwner}`);
        existingPanel.AddClass(`Owner_${value.owner}`);
        existingPanel.SetAttributeInt("current_owner", value.owner);
    }
    const playerStates = ReadRoute("player_state") as PanoramaPlayerState;
    const tileDef = TilesObj[tile] as PropertyDefinition | RailroadDefinition | UtilityDefinition;
    const group = getColourGroupInfo(tileDef, value.owner, id => ownership[id]);
    const groupLocked = value.owner > -1 && group.isMonopoly && group.hasImprovements;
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
    // Mark every title in a developed monopoly so vacant sisters cannot be dragged either.
    for (const title of group.titles) {
        for (let {pID} of Object.values(playerStates)) {
            const cell = $(`#TradeProperty_${pID}_${title.id}`);
            if (cell) cell.SetHasClass("GroupLocked", groupLocked && pID === value.owner);
        }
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


let latestTurnState: TurnState | undefined;
let latestPlayerStates: PanoramaPlayerState = {};
let latestUiState: UIState = { type: "n/a" };
let latestTaskQueue: TaskQueueState = { tasks: [] };

const CAP_CLASSES = [
    "CanTrade",
    "CanRenovateSell",
    "CanRenovateBuy",
    "CanBankrupt",
    "CanPay",
    "CanEndTurn",
    "CanRoll",
    "CanUseJailCard",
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
    const auction = latestAuction;
    const live = !!task && task.type === "auction" && !!auction;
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
        if (!live || !auction || !actor) {
            setPayControlPanelState(child, false, false);
            continue;
        }
        const poor = auctionBidResult(auction.current_bid, increment) > cash;
        setPayControlPanelState(child, isActor && !poor, poor);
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
    const debt = (hasTask && task && latestTurnState) ? getDebt(latestTurnState, players, task) : undefined;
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
        ensureAuctionProperty(property);
    }
    refreshMortgageDecisionPanel(task, actor);
    refreshAuctionBidButtons();
}

function refreshCaps() {
    const root = $.GetContextPanel();
    if (!latestTurnState || !latestTurnState.type) return;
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
        return;
    }
    const players = Object.values(latestPlayerStates);
    const caps = allowedActions({
        turn: latestTurnState,
        ui: latestUiState,
        player: capPlayer,
        players,
        task,
    });
    const debt = getDebt(latestTurnState, players, task);
    const cantAfford = (!!debt && capPlayer.money < debt.amount) ||
        (!task && latestTurnState.type === "jailed" && !latestTurnState.preRolled && capPlayer.money < 50);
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

    const isRentOrJail = !task && (latestTurnState.type === "payrent" || latestTurnState.type === "jailed");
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
            } else if (!task && latestTurnState.type === "payrent") {
                price = latestTurnState.price;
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

    const isCardPay = latestTurnState.type === "card_result" || latestTurnState.type === "auxroll_result";
    setPayControlState("CardResultButton", caps.pay || caps.acknowledge, cantAfford && isCardPay);
    refreshTaskChrome();
}

Modlock.route("task_queue", (queue: TaskQueueState | undefined) => {
    latestTaskQueue = (queue && Array.isArray(queue.tasks)) ? queue : { tasks: [] };
    $.Msg("TaskQueue", latestTaskQueue);
    refreshCaps();
});

Modlock.route("ui_state", (state: UIState) => {
    if (!state) return;
    latestUiState = state;
    let currentState = $.GetContextPanel().GetAttributeString("currentuistate", "undefined");
    $.Msg("UI Listener", currentState, state);
    if (currentState !== "undefined") {
        $.GetContextPanel().RemoveClass(currentState);
    }
    let type = "UI" + state.type.replace("/", "");
    $.GetContextPanel().AddClass(type);
    $.GetContextPanel().SetAttributeString("currentuistate", type);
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

Modlock.route("current_turn", (turnState: TurnState) => {
    $.Msg("CurrentTurn", turnState);
    if (!turnState) return;
    latestTurnState = turnState;
    let currentState = $.GetContextPanel().GetAttributeString("currentstate", "undefined");
    $.Msg(currentState, "|", turnState.type);

    if (currentState !== "undefined") {
        $.GetContextPanel().RemoveClass(currentState);
    }
    
    $.GetContextPanel().SwitchClass("turnType", turnState.type);
    $.GetContextPanel().SetAttributeString("currentstate", turnState.type);

    let currentTurn = $.GetContextPanel().GetAttributeInt("currentturn", -1);
    if (turnState.pID !== currentTurn) {
        $.GetContextPanel().RemoveClass("JailDice");
        $.GetContextPanel().RemoveClass(`Turn_${currentTurn}`);
        $.GetContextPanel().AddClass(`Turn_${turnState.pID}`);
        $.GetContextPanel().SetAttributeInt("currentturn", turnState.pID);
        $(`#MoneyTable_${currentTurn}`)?.RemoveClass("CurrentTurn");
        $(`#MoneyTable_${turnState.pID}`).AddClass("CurrentTurn");
    }

    let diceRolls = turnState.rolls;
    let isDoubles = (diceRolls.length > 0 && diceRolls.length < 3 && diceRolls[diceRolls.length - 1].dice1 === diceRolls[diceRolls.length - 1].dice2);

    try {
        if (!isDoubles && (turnState.type === "endturn" || turnState.type === "unowned" || turnState.type === "payrent")) {
            $.Msg("Attempting to cancel movement due to turn being over");
            let movementSchedule = $.GetContextPanel().GetAttributeInt("movementSchedule", -1);
            if (movementSchedule > -1) {
                $.CancelScheduled(movementSchedule as ScheduleID);
            }
        }
    } catch {}

    if (turnState.type === "diceroll" || turnState.type === "auxroll_result") {
        ($("#dice1") as LabelPanel).text = turnState.dice1.toFixed(0);
        ($("#dice2") as LabelPanel).text = turnState.dice2.toFixed(0);
        if (isDoubles) {
            ($("#endturnLabel") as LabelPanel).text = locale["reroll"];
        } else {
            ($("#endturnLabel") as LabelPanel).text = locale["endturn"];
        }
    }
    const playerStates = ReadRoute("player_state") as PanoramaPlayerState;
    let playerState = playerStates[turnState.pID];

    switch(turnState.type) {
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
        case "unowned":
            $("#buypropertyLabel").SetDialogVariable("property", locale[`tile_${turnState.property}`]);
            break;
        case "payrent":
            $("#payrentLabel").SetDialogVariableInt("price", turnState.price);
            break;
        case "jailed":
            $("#payrentLabel").SetDialogVariableInt("price", 50);
            break;
        case "card_prompt":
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
        case "auxroll_result":
            if (turnState.type === "card_result") {
                ($("#CardDeckType") as LabelPanel).text = locale[`deck_${turnState.deck}`];
            }
            let colourClass = "";
            $("#CardResultButton").RemoveClass("green");
            $("#CardResultButton").RemoveClass("red");

            // Set colours
            switch(turnState.card.type) {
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
                    if (turnState.type === "auxroll_result") {
                        colourClass = "red";
                    }
                    break;
            }
            let text: string;
            if (turnState.type === "auxroll_result") {
                text = locale["payrent"];
            } else {
                text = locale["card_" + turnState.card.type];
            }
            let resultText = locale[turnState.card.text];
            // Functional logic
            switch(turnState.card.type) {
                case "money_gain":
                case "money_gain_others":
                case "money_lose":
                case "money_lose_others":
                    resultText = resultText.replaceAll("{d:value}", turnState.card.value.toFixed(0));
                    text = text.replaceAll("{d:value}", turnState.card.value.toFixed(0));
                    if (turnState.card.type === "money_lose_others" || turnState.card.type === "money_gain_others") {
                        let aliveOthers = Object.values(playerStates).filter(player => player.pID !== turnState.pID && player.alive);
                        const value = turnState.card.value * aliveOthers.length;
                        resultText = resultText.replaceAll("{d:total}", value.toFixed(0));
                        text = text.replaceAll("{d:total}", value.toFixed(0));
                    }
                    break;
                case "repairs": {
                    resultText = resultText.replaceAll("{d:house}", turnState.card.house.toFixed(0))
                                        .replaceAll("{d:hotel}", turnState.card.hotel.toFixed(0));
                    if (!isRepairsCardResult(turnState)) break;
                    text = text.replaceAll("{d:value}", turnState.repairs.amount.toFixed(0));
                    break;
                }
                case "teleport":
                    resultText = resultText.replaceAll("{s:dest}", locale["tile_" + turnState.card.dest]);
                    break;
                case "teleport_relative":
                    resultText = resultText.replaceAll("{d:value}", Math.abs(turnState.card.value).toFixed(0));
                    text = text.replaceAll("{d:value}", Math.abs(turnState.card.value).toFixed(0));
                    break;
                case "teleport_category":
                    if (turnState.type === "auxroll_result") {
                        text = text.replaceAll("{d:price}", turnState.value.toFixed(0));
                    }
            }
            
            ($("#CardResultText") as LabelPanel).text = resultText;
            ($("#CardResultButtonText") as LabelPanel).text = text;
            if (isRepairsCardResult(turnState)) {
                showRepairsBreakdown(turnState);
            } else {
                hideRepairsBreakdown();
            }
            
            if (colourClass !== "") {
                $("#CardResultButton").AddClass(colourClass);
            }
            break;
        case "endturn":
            $.Msg(playerState);
            if (playerState.jailed > 0 && playerState.jailed < 3) {
                $.GetContextPanel().AddClass("JailDice");
                let diceRolls = turnState.rolls;
                ($("#dice1") as LabelPanel).text = diceRolls[diceRolls.length - 1].dice1.toFixed(0);
                ($("#dice2") as LabelPanel).text = diceRolls[diceRolls.length - 1].dice2.toFixed(0);
            }
            break;
    }

    refreshCaps();
});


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
    $.DispatchEvent('CitadelConCommand', `monopolis_auctionwithdraw`);
}

function jailCardIconUrl(deck: Deck): string {
    return deck === "chance"
        ? "s2r://panorama/images/icons/icon_info.vsvg"
        : "s2r://panorama/images/icons/icon_treasure.vsvg";
}

function syncJailKeycards(container: Panel | null, cards: readonly Deck[], opts: { pID: number, draggable: boolean }) {
    if (!container) return;
    container.RemoveAndDeleteChildren();
    container.SetHasClass("Hidden", cards.length === 0);
    for (const deck of cards) {
        const prefix = opts.draggable ? "trade" : "row";
        const card = $.CreatePanel("Panel", container, `JailKeycard_${prefix}_${opts.pID}_${deck}`);
        card.AddClass("JailKeycard");
        card.AddClass(deck);
        const icon = $.CreatePanel("Image", card, "JailKeycardIcon") as ImagePanel;
        icon.SetImage(jailCardIconUrl(deck));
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
        }
    }
}

type PanoramaPlayerState = Record<string, PlayerState & { steamId: string, key: string, connection: {name: string, bot: boolean}} >;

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
        syncJailKeycards(existingPanel.FindChildTraverse("JailCards"), player.jailCards ?? [], { pID: pID, draggable: false });
        syncJailKeycards(existingTradePanel.FindChildTraverse("JailCards"), player.jailCards ?? [], { pID: pID, draggable: true });
        //existingPanel.style.borderColor = ColorToHexCode2(Players.GetPlayerColor(Number.parseInt(pID) as PlayerID));

        let currentTurn = $.GetContextPanel().GetAttributeInt("currentturn", -1);
        if (currentTurn === player.pID) {
            // Jailed people dont get to reroll
            if (player.jailed > 0) {
                ($("#endturnLabel") as LabelPanel).text = locale["endturn"];
            }
        }

    }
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

let latestSession: SessionView | undefined = undefined;

const PHASE_LABEL: Record<SessionPhase, string> = {
    pregame: "In lobby",
    ingame: "Playing",
    spectating: "Watching",
    postgame: "Viewing results",
};

/** Clears what the last match left on the HUD, so a player back in the lobby doesn't see its turn state. */
function ResetMatchHud() {
    const root = $.GetContextPanel();
    const currentState = root.GetAttributeString("currentstate", "undefined");
    if (currentState !== "undefined") root.RemoveClass(currentState);
    root.SwitchClass("turnType", "lobby");
    root.SetAttributeString("currentstate", "undefined");
    const currentTurn = root.GetAttributeInt("currentturn", -1);
    root.RemoveClass(`Turn_${currentTurn}`);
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
    for (const slot of $("#TradePlayerSlots").Children()) slot.AddClass("Hidden");
    $("#MVPHeroSpotlight").RemoveClass("ShowingHero");
    latestTurnState = undefined;
}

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
    refreshCaps();
});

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
