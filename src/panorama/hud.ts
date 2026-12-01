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

Modlock.route("auction", (auction: AuctionState) => {
    $.Msg("Auction| ", auction);
    if (!auction) return;

    const turnState = ReadRoute("current_turn") as TurnState;
    if (turnState.type === "auction") {
        const showcaseContainer = $("#AuctionPropertyShowcase");
        showcaseContainer.RemoveAndDeleteChildren();
        const auctionProperty = $.CreatePanel("Panel", showcaseContainer, "AuctionProperty");        auctionProperty.SetAttributeString("property", turnState.property);
        auctionProperty.SetAttributeString("property", turnState.property);
        auctionProperty.BLoadLayout("file://{resources}/layout/{addon}/property.xml", false, false);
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

function setPayControlState(containerId: string, canActivate: boolean, poor: boolean) {
    const container = $(`#${containerId}`);
    if (!container) return;
    container.SetHasClass("poor", poor);
    container.enabled = canActivate;
    for (const child of container.Children()) {
        child.enabled = canActivate;
    }
}

function refreshCaps() {
    const root = $.GetContextPanel();
    if (!latestTurnState || !latestTurnState.type) return;
    const turnPlayer = latestPlayerStates[latestTurnState.pID];
    if (!turnPlayer) {
        for (const cls of CAP_CLASSES) {
            root.RemoveClass(cls);
        }
        setPayControlState("PayRentButton", false, false);
        setPayControlState("CardResultButton", false, false);
        setPayControlState("UseJailCardButton", false, false);
        return;
    }
    const players = Object.values(latestPlayerStates);
    const caps = allowedActions({
        turn: latestTurnState,
        ui: latestUiState,
        player: turnPlayer,
        players,
    });
    const debt = getDebt(latestTurnState, players);
    const cantAfford = (!!debt && turnPlayer.money < debt.amount) ||
        (latestTurnState.type === "jailed" && !latestTurnState.preRolled && turnPlayer.money < 50);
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

    const isRentOrJail = latestTurnState.type === "payrent" || latestTurnState.type === "jailed";
    setPayControlState("PayRentButton", caps.pay, cantAfford && isRentOrJail);
    setPayControlState("UseJailCardButton", caps.useJailCard, false);
    const useJailCardLabel = $("#useJailCardLabel") as LabelPanel;
    if (useJailCardLabel) {
        useJailCardLabel.text = locale["usejailcard"];
    }

    const isCardPay = latestTurnState.type === "card_result" || latestTurnState.type === "auxroll_result";
    setPayControlState("CardResultButton", caps.pay || caps.acknowledge, cantAfford && isCardPay);
}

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
                    if (turnState.card.type === "money_lose_others") {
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

function AuctionBid(bidAmount: number) {
    $.Msg(bidAmount, typeof bidAmount);
    if (bidAmount !== 10 && bidAmount !== 50 && bidAmount !== 100) {
        return;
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

type PanoramaPlayerState = Record<string, PlayerState & { steamId: string, connection: {name: string, bot: boolean}} >;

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

let latestSession: SessionView | undefined;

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
    }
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
    $("#ReadyButton").SetHasClass("IsReady", view.you.ready);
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
    SendLobbyAction(ready ? "unready" : "ready", ready ? "monopolis_unready" : "monopolis_ready");
}
