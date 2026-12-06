function onTooltip() { 
    const property = $.GetContextPanel().GetAttributeString("property", "go") as Tiles;
    const propertyData = TilesObj[property];
    $.Msg("Hello World from a property tooltip " + property);

    $.GetContextPanel().SwitchClass("category", propertyData.type === "property" ? propertyData.category : propertyData.type);


    ($("#PropertyLabel") as LabelPanel).text = locale[`tile_${property}`];
    // TODO: Utility/Railroad
    if (propertyData?.type == "property") {
        // TODO: Update based on state
        ($("#ActiveRentValue") as LabelPanel).text = propertyData.rentPrice.toFixed(0);


        ($("#PurchasePrice") as LabelPanel).text = propertyData.purchasePrice.toFixed(0);
        ($("#MortgageValue") as LabelPanel).text = Math.round(propertyData.purchasePrice / 2).toFixed(0);
        ($("#BuildingCostValue") as LabelPanel).text = propertyData.housePrice.toFixed(0);
        ($("#BaseRentValue") as LabelPanel).text = propertyData.rentPrice.toFixed(0);
        ($("#MonopolyRentValue") as LabelPanel).text = (propertyData.rentPrice * 2).toFixed(0);
        ($("#house1RentValue") as LabelPanel).text = propertyData.house1Price.toFixed(0);
        ($("#house2RentValue") as LabelPanel).text = propertyData.house2Price.toFixed(0);
        ($("#house3RentValue") as LabelPanel).text = propertyData.house3Price.toFixed(0);
        ($("#house4RentValue") as LabelPanel).text = propertyData.house4Price.toFixed(0);
        ($("#hotelRentValue") as LabelPanel).text = propertyData.hotelPrice.toFixed(0);
        // Reset railroad/utility overrides so a reused tooltip/card does not keep
        // those labels or collapsed house rows when showing a street property.
        ($("#BaseRent").Children()[0] as LabelPanel).text = "Base Rent";
        ($("#MonopolyRent").Children()[0] as LabelPanel).text = "Rent with full colour set";
        for (const id of ["BuildingCost", "house1Rent", "house2Rent", "house3Rent", "house4Rent", "hotelRent"]) {
            $(`#${id}`).style.visibility = "visible";
        }

    } else if (propertyData?.type === "railroad" || propertyData?.type === "utility") {
        // No houses on these: show price, mortgage and the rent for 1 owned / the full set only.
        const isRail = propertyData.type === "railroad";
        const noun = isRail ? "railroad" : "utility";
        const first = isRail ? propertyData.prices[0].toFixed(0) : `${propertyData.multipliers[0]}x`;
        const last = isRail ? propertyData.prices[propertyData.prices.length - 1].toFixed(0) : `${propertyData.multipliers[propertyData.multipliers.length - 1]}x`;
        const lastCount = isRail ? propertyData.prices.length : propertyData.multipliers.length;
        ($("#PurchasePrice") as LabelPanel).text = propertyData.purchasePrice.toFixed(0);
        ($("#MortgageValue") as LabelPanel).text = Math.round(propertyData.purchasePrice / 2).toFixed(0);
        ($("#ActiveRentValue") as LabelPanel).text = first;
        ($("#BaseRentValue") as LabelPanel).text = first;
        ($("#MonopolyRentValue") as LabelPanel).text = last;
        ($("#BaseRent").Children()[0] as LabelPanel).text = `Rent with 1 ${noun}`;
        ($("#MonopolyRent").Children()[0] as LabelPanel).text = `Rent with ${lastCount} ${isRail ? "railroads" : "utilities"}`;
        for (const id of ["BuildingCost", "house1Rent", "house2Rent", "house3Rent", "house4Rent", "hotelRent"]) {
            $(`#${id}`).style.visibility = "collapse";
        }
    }
}
onTooltip();