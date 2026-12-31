/// <reference path="general.d.ts" />
const TilesObj: Record<Tiles, SpaceDefinition> = {
    go: {
        type: "misc",
        id: "go",
        index: 0
    },
    brown1: {
        type: "property",
        category: "brown",
        categoryId: 0,
        id: "brown1",
        index: 1,
        purchasePrice: 60,
        housePrice: 50,
        rentPrice: 2,
        house1Price: 10,
        house2Price: 30,
        house3Price: 90,
        house4Price: 160,
        hotelPrice: 250
    },
    communitychest1: {
        type: "card",
        id: "communitychest1",
        index: 2,
        deck: "communitychest"
    },
    brown2: {
        type: "property",
        id: "brown2",
        category: "brown",
        categoryId: 0,
        index: 3,
        purchasePrice: 60,
        housePrice: 50,
        rentPrice: 4,
        house1Price: 20,
        house2Price: 60,
        house3Price: 180,
        house4Price: 320,
        hotelPrice: 450
    },
    tax1: {
        type: "tax",
        id: "tax1",
        index: 4,
        cost: 200
    },
    railroad1: {
        type: "railroad",
        id: "railroad1",
        categoryId: 9,
        index: 5,
        purchasePrice: 200,
        prices: [25, 50, 100, 200]
    },
    teal1: {
        type: "property",
        id: "teal1",
        category: "teal",
        categoryId: 1,
        index: 6,
        purchasePrice: 100,
        housePrice: 50,
        rentPrice: 6,
        house1Price: 30,
        house2Price: 90,
        house3Price: 270,
        house4Price: 400,
        hotelPrice: 550
    },
    chance1: {
        type: "card",
        id: "chance1",
        index: 7,
        deck: "chance"
    },
    teal2: {
        type: "property",
        id: "teal2",
        category: "teal",
        categoryId: 1,
        index: 8,
        purchasePrice: 100,
        housePrice: 50,
        rentPrice: 6,
        house1Price: 30,
        house2Price: 90,
        house3Price: 270,
        house4Price: 400,
        hotelPrice: 550
    },
    teal3: {
        type: "property",
        id: "teal3",
        category: "teal",
        categoryId: 1,
        index: 9,
        purchasePrice: 120,
        housePrice: 50,
        rentPrice: 8,
        house1Price: 40,
        house2Price: 100,
        house3Price: 300,
        house4Price: 450,
        hotelPrice: 600
    },
    jail: {
        type: "misc",
        id: "jail",
        index: 10
    },
    magenta1: {
        type: "property",
        id: "magenta1",
        category: "magenta",
        categoryId: 2,
        index: 11,
        purchasePrice: 140,
        housePrice: 100,
        rentPrice: 10,
        house1Price: 50,
        house2Price: 150,
        house3Price: 450,
        house4Price: 625,
        hotelPrice: 750
    },
    utility1: {
        type: "utility",
        id: "utility1",
        categoryId: 8,
        index: 12,
        purchasePrice: 150,
        multipliers: [4, 10]
    },
    magenta2: {
        type: "property",
        id: "magenta2",
        category: "magenta",
        categoryId: 2,
        index: 13,
        purchasePrice: 140,
        housePrice: 100,
        rentPrice: 10,
        house1Price: 50,
        house2Price: 150,
        house3Price: 450,
        house4Price: 625,
        hotelPrice: 750
    },
    magenta3: {
        type: "property",
        id: "magenta3",
        category: "magenta",
        categoryId: 2,
        index: 14,
        purchasePrice: 160,
        housePrice: 100,
        rentPrice: 12,
        house1Price: 60,
        house2Price: 180,
        house3Price: 500,
        house4Price: 700,
        hotelPrice: 900
    },
    railroad2: {
        type: "railroad",
        id: "railroad2",
        categoryId: 9,
        index: 15,
        purchasePrice: 200,
        prices: [25, 50, 100, 200]
    },
    orange1: {
        type: "property",
        id: "orange1",
        category: "orange",
        categoryId: 3,
        index: 16,
        purchasePrice: 180,
        housePrice: 100,
        rentPrice: 14,
        house1Price: 70,
        house2Price: 200,
        house3Price: 550,
        house4Price: 750,
        hotelPrice: 950
    },
    communitychest2: {
        type: "card",
        id: "communitychest2",
        index: 17,
        deck: "communitychest"
    },
    orange2: {
        type: "property",
        id: "orange2",
        category: "orange",
        categoryId: 3,
        index: 18,
        purchasePrice: 180,
        housePrice: 100,
        rentPrice: 14,
        house1Price: 70,
        house2Price: 200,
        house3Price: 550,
        house4Price: 750,
        hotelPrice: 950
    },
    orange3: {
        type: "property",
        id: "orange3",
        category: "orange",
        categoryId: 3,
        index: 19,
        purchasePrice: 200,
        rentPrice: 16,
        housePrice: 100,
        house1Price: 80,
        house2Price: 220,
        house3Price: 600,
        house4Price: 800,
        hotelPrice: 1000
    },
    freeparking: {
        type: "misc",
        id: "freeparking",
        index: 20
    },
    red1: {
        type: "property",
        id: "red1",
        category: "red",
        categoryId: 4,
        index: 21,
        purchasePrice: 220,
        housePrice: 150,
        rentPrice: 18,
        house1Price: 90,
        house2Price: 250,
        house3Price: 700,
        house4Price: 875,
        hotelPrice: 1050
    },
    chance2: {
        type: "card",
        id: "chance2",
        index: 22,
        deck: "chance"
    },
    red2: {
        type: "property",
        id: "red2",
        category: "red",
        categoryId: 4,
        index: 23,
        purchasePrice: 220,
        housePrice: 150,
        rentPrice: 18,
        house1Price: 90,
        house2Price: 250,
        house3Price: 700,
        house4Price: 875,
        hotelPrice: 1050
    },
    red3: {
        type: "property",
        id: "red3",
        category: "red",
        categoryId: 4,
        index: 24,
        purchasePrice: 240,
        housePrice: 150,
        rentPrice: 20,
        house1Price: 100,
        house2Price: 300,
        house3Price: 750,
        house4Price: 925,
        hotelPrice: 1100
    },
    railroad3: {
        type: "railroad",
        id: "railroad3",
        categoryId: 9,
        index: 25,
        purchasePrice: 200,
        prices: [25, 50, 100, 200]
    },
    yellow1: {
        type: "property",
        id: "yellow1",
        category: "yellow",
        categoryId: 5,
        index: 26,
        purchasePrice: 260,
        housePrice: 150,
        rentPrice: 22,
        house1Price: 110,
        house2Price: 330,
        house3Price: 800,
        house4Price: 950,
        hotelPrice: 1150
    },
    yellow2: {
        type: "property",
        id: "yellow2",
        category: "yellow",
        categoryId: 5,
        index: 27,
        purchasePrice: 260,
        housePrice: 150,
        rentPrice: 22,
        house1Price: 110,
        house2Price: 330,
        house3Price: 800,
        house4Price: 950,
        hotelPrice: 1150
    },
    utility2: {
        type: "utility",
        id: "utility2",
        categoryId: 8,
        index: 28,
        purchasePrice: 150,
        multipliers: [4, 10]
    },
    yellow3: {
        type: "property",
        id: "yellow3",
        category: "yellow",
        categoryId: 5,
        index: 29,
        purchasePrice: 280,
        housePrice: 150,
        rentPrice: 24,
        house1Price: 120,
        house2Price: 360,
        house3Price: 850,
        house4Price: 1025,
        hotelPrice: 1200
    },
    gotojail: {
        type: "misc",
        id: "gotojail",
        index: 30
    },
    green1: {
        type: "property",
        id: "green1",
        category: "green",
        categoryId: 6,
        index: 31,
        purchasePrice: 300,
        housePrice: 200,
        rentPrice: 26,
        house1Price: 130,
        house2Price: 390,
        house3Price: 900,
        house4Price: 1100,
        hotelPrice: 1275
    },
    green2: {
        type: "property",
        id: "green2",
        category: "green",
        categoryId: 6,
        index: 32,
        purchasePrice: 300,
        housePrice: 200,
        rentPrice: 26,
        house1Price: 130,
        house2Price: 390,
        house3Price: 900,
        house4Price: 1100,
        hotelPrice: 1275
    },
    communitychest3: {
        type: "card",
        id: "communitychest3",
        index: 33,
        deck: "communitychest"
    },
    green3: {
        type: "property",
        id: "green3",
        category: "green",
        categoryId: 6,
        index: 34,
        purchasePrice: 320,
        housePrice: 200,
        rentPrice: 28,
        house1Price: 150,
        house2Price: 450,
        house3Price: 1000,
        house4Price: 1200,
        hotelPrice: 1400
    },
    railroad4: {
        type: "railroad",
        id: "railroad4",
        categoryId: 9,
        index: 35,
        purchasePrice: 200,
        prices: [25, 50, 100, 200]
    },
    chance3: {
        type: "card",
        id: "chance3",
        index: 36,
        deck: "chance"
    },
    blue1: {
        type: "property",
        id: "blue1",
        category: "blue",
        categoryId: 7,
        index: 37,
        purchasePrice: 350,
        housePrice: 200,
        rentPrice: 35,
        house1Price: 175,
        house2Price: 500,
        house3Price: 1100,
        house4Price: 1300,
        hotelPrice: 1500
    },
    tax2: {
        type: "tax",
        id: "tax2",
        index: 38,
        cost: 100
    },
    blue2: {
        type: "property",
        id: "blue2",
        category: "blue",
        categoryId: 7,
        index: 39,
        purchasePrice: 400,
        housePrice: 200,
        rentPrice: 50,
        house1Price: 200,
        house2Price: 600,
        house3Price: 1400,
        house4Price: 1700,
        hotelPrice: 2000
    }
};
const locale: Record<string,string> = {
    "tile_go": "GO",

    "tile_brown1": "Mediterranean Avenue",
    "tile_short_brown1": "Mediterranean",
    "tile_brown2": "Baltic Avenue",
    "tile_short_brown2": "Baltic",

    "tile_teal1": "Oriental Avenue",
    "tile_short_teal1": "Oriental",
    "tile_teal2": "Vermont Avenue",
    "tile_short_teal2": "Vermont",
    "tile_teal3": "Connecticut Avenue",
    "tile_short_teal3": "Connecticut",

    "tile_magenta1": "St. Charles Place",
    "tile_short_magenta1": "St. Charles",
    "tile_magenta2": "States Avenue",
    "tile_short_magenta2": "States",
    "tile_magenta3": "Virginia Avenue",
    "tile_short_magenta3": "Virginia",

    "tile_orange1": "St. James Place",
    "tile_short_orange1": "St. James",
    "tile_orange2": "Tennessee Avenue",
    "tile_short_orange2": "Tennessee",
    "tile_orange3": "New York Avenue",
    "tile_short_orange3": "New York",

    "tile_red1": "Kentucky Avenue",
    "tile_short_red1": "Kentucky",
    "tile_red2": "Indiana Avenue",
    "tile_short_red2": "Indiana",
    "tile_red3": "Illinois Avenue",
    "tile_short_red3": "Illinois",

    "tile_yellow1": "Atlantic Avenue",
    "tile_short_yellow1": "Atlantic",
    "tile_yellow2": "Ventnor Avenue",
    "tile_short_yellow2": "Ventnor",
    "tile_yellow3": "Marvin Gardens",
    "tile_short_yellow3": "Marvin Gdns",

    "tile_green1": "Pacific Avenue",
    "tile_short_green1": "Pacific",
    "tile_green2": "North Carolina Avenue",
    "tile_short_green2": "N. Carolina",
    "tile_green3": "Pennslvania Avenue",
    "tile_short_green3": "Pennsylvania",

    "tile_blue1": "Park Place",
    "tile_short_blue1": "Park Place",
    "tile_blue2": "Boardwalk",
    "tile_short_blue2": "Boardwalk",

    "tile_railroad1": "Reading Railroad",
    "tile_short_railroad1": "Reading RR",
    "tile_railroad2": "Pennsylvania Railroad",
    "tile_short_railroad2": "Penn. RR",
    "tile_railroad3": "B & O Railroad",
    "tile_short_railroad3": "B. & O. RR",
    "tile_railroad4": "Short Line",
    "tile_short_railroad4": "Short Line",

    "tile_utility1": "Electric Company",
    "tile_short_utility1": "Electric Co.",
    "tile_utility2": "Water Works",
    "tile_short_utility2": "Water Works",

    "tile_chance1": "Chance",
    "tile_chance2": "Chance",
    "tile_chance3": "Chance",
    "tile_communitychest1": "Community Chest",
    "tile_communitychest2": "Community Chest",
    "tile_communitychest3": "Community Chest",

    "tile_tax1": "Income Tax",
    "tile_tax2": "Luxury Tax",
    
    // Following 3 aren't used but keep typescript happy that 100% of tiles have localization
    "tile_jail": "JAIL",
    "tile_freeparking": "Free Parking",
    "tile_gotojail": "Go To Jail",

    "go_above": "",
    "go_below": "GO",

    "freeparking_above": "FREE",
    "freeparking_below": "PARKING",

    "gotojail_above": "GO TO",
    "gotojail_below": "JAIL",

    "jail_above": "",
    "jail_below": "JAIL",

    "pay": "Pay",

    "auction": "Auction",
    "endturn": "End turn",
    "reroll": "Re-roll",
    "rolldice": "Roll Dice",
    "starttrade": "Start Trade",
    "monopolis_bankrupt": "Bankrupt",
    "monopolis_bankrupt_confirm": "Confirm bankrupt",
    "monopolis_cancel": "Cancel",
    "task_ribbon_yours": "Your decision",
    "task_ribbon_waiting": "Waiting for {s:name}",
    "turn_ribbon_yours": "Your turn",
    "turn_ribbon_waiting": "{s:name}'s turn",
    "task_ribbon_tools": "Acting for {s:name} (tools)",
    "task_remaining": "{d:count} remaining",
    "task_paused": "Your turn is paused — waiting for {s:name}",
    "task_type_pay_debt": "Birthday payment",
    "task_type_mortgage_decision": "Mortgage decision",
    "task_type_auction": "Auction",
    "task_debt_line": "Owes ${d:amount} to {s:creditor} — has ${d:cash}",
    "task_debt_line_you": "You owe ${d:amount} to {s:creditor} — you have ${d:cash}",
    "task_debt_bank": "the bank",
    "task_debt_birthday": "the birthday player",
    "task_debt_everyone": "every other player",
    "task_debt_raise": "They must raise funds (trade, sell, or mortgage) or go bankrupt.",
    "task_debt_raise_you": "You must raise funds (trade, sell, or mortgage) or go bankrupt.",
    "task_debt_ready": "Ready",
    "task_mortgage_title": "Mortgaged title",
    "task_mortgage_keep": "Keep mortgaged <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />{d:price}",
    "task_mortgage_keep_you": "Keep your mortgage <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />{d:price}",
    "task_mortgage_unmortgage": "Unmortgage <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />{d:price}",
    "drawcard": "Draw Card",

    "buyproperty": "Buy {s:property}",


    "payrent": "Pay <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />{d:price}",

    "deck_communitychest": "COMMUNITY CHEST",
    "deck_chance": "CHANCE",

    "card_money_gain": "Gain <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />{d:value}",
    "card_money_gain_others": "Gain <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />{d:total}",
    "card_money_lose": "Pay <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />{d:value}",
    "card_money_lose_others": "Pay <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />{d:total}",
    "card_repairs": "Pay <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />{d:value}",
    "card_repairs_house": "{d:count} house × <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:rate}</span> = <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:subtotal}</span>",
    "card_repairs_houses": "{d:count} houses × <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:rate}</span> = <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:subtotal}</span>",
    "card_repairs_hotel": "{d:count} hotel × <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:rate}</span> = <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:subtotal}</span>",
    "card_repairs_hotels": "{d:count} hotels × <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:rate}</span> = <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:subtotal}</span>",
    "card_repairs_none": "You have no houses or hotels.",

    "card_teleport": "OK",
    "card_teleport_category": "OK",
    "card_teleport_relative": "OK",
    "card_jail": "OK",
    "card_fuckjail": "Keep",
    "usejailcard": "Use Get Out of Jail Free",
    "jail_cards": "Free \u00d7{d:count}",
    "jail_card_chance": "Get Out of Jail Free (Chance)",
    "jail_card_communitychest": "Get Out of Jail Free (Community Chest)",
    "monopolis_trade_jailcard_held": "That player already has this card.",
    "monopolis_trade_jailcard_missing": "That player does not have this card.",

    "card_jail_text": "Go to Jail. Go directly to Jail. Do not pass GO, do not collect <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060200</span>.",
    "card_fuckjail_text": "Get out of Jail Free. This card may be kept until needed, or traded/sold.",

    "card_adv": "Advance to {s:dest}. If you pass Go, collect <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060200</span>.",
    "card_adv_go": "Advance to {s:dest}. (Collect <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060200</span>)",
    "card_adv_railroad1": "Take a trip to {s:dest}. If you pass Go, collect <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060200</span>.",
    "card_adv_blue2": "Take a walk on the {s:dest}.",
    "card_adv_utility": "Advance token to the nearest Utility. If unowned, you may buy it from the Bank. If owned, throw dice and pay owner a total 10 times the amount thrown.",
    "card_adv_railroad": "Advance to the next Railroad. If unowned, you may buy it from the Bank. If owned, pay the owner twice the rent to which they are otherwise entitled. If railroad is unowned, you may buy it from the Bank.",
    "card_adv_relative_back": "Go back {d:value} spaces.",

    "CHANCE_BankDividend": "Bank pays you dividend of <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:value}</span>.",
    "CHANCE_GeneralRepairs": "Make general repairs on all your property: For each house pay <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:house}</span>, For each hotel pay <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:hotel}</span>.",
    "CHANCE_Speeding": "Speeding fine <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:value}</span>",
    "CHANCE_Chairman": "You have been elected Chairman of the Board.<br> Pay each player <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:value}</span>.",
    "CHANCE_BuildingLoan": "Your building loan matures. Receive <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:value}</span>.",

    "COMMUNITYCHEST_BankError": "Bank error in your favor. Collect <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:value}</span>.",
    "COMMUNITYCHEST_Doctor": "Doctor's fees. Pay <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:value}</span>.",
    "COMMUNITYCHEST_Stock": "From sale of stock you get <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:value}</span>.",
    "COMMUNITYCHEST_HolidaySeason": "Holiday Fund matures. Receive <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:value}</span>.",
    "COMMUNITYCHEST_Income": "Income tax refund. Collect <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:value}</span>.",
    "COMMUNITYCHEST_Birthday": "It is your birthday. Collect <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:value}</span> from every player.",
    "COMMUNITYCHEST_LifeInsurance": "Life insurance matures - Collect <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:value}</span>.",
    "COMMUNITYCHEST_Hospital": "Hospital Fees. Pay <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:value}</span>.",
    "COMMUNITYCHEST_School": "School fees. Pay <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:value}</span>.",
    "COMMUNITYCHEST_Consultancy": "Receive <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:value}</span> consultancy fee.",
    "COMMUNITYCHEST_StreetRepairs": "You are assessed for street repairs: Pay <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:house}</span> per house and <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:hotel}</span> per hotel you own.",
    "COMMUNITYCHEST_Beauty": "You have won second prize in a beauty contest. Collect <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:value}</span>.",
    "COMMUNITYCHEST_Inherit": "You inherit <span class=\"goldamount\"><img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />\u2060{d:value}</span>.",

    "monopolis_propertymanagement_mortgaged": "Mortgaged",
    "monopolis_propertymanagement_owned": "Owned",
    "monopolis_propertymanagement_houses": "{d:houseCount} House",
    "monopolis_propertymanagement_hotel": "Hotel",

    "monopolis_auction_value": "Auction Value: ",
    "monopolis_auction_bid1_button": "Bid <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />1",
    "monopolis_auction_bid10_button": "Bid <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />10",
    "monopolis_auction_bid50_button": "Bid <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />50",
    "monopolis_auction_bid100_button": "Bid <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />100",
    "monopolis_auction_withdraw_button": "Withdraw",

    "monopolis_auction_bid1": "<img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />1",
    "monopolis_auction_bid10": "<img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />10",
    "monopolis_auction_bid50": "<img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />50",
    "monopolis_auction_bid100": "<img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />100",

    "monopolis_auction_failed": "Auction failed due to no bids, property remained unowned.",

    "auction_ask": "Ask",
    "auction_amount": "<img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />{d:amount}",
    "auction_leads": "{s:name} leads",
    "auction_no_bids": "No bids yet",
    "auction_hint": "Withdrawn bids stand until someone outbids them",
    "auction_scale_note": "Scale",
    "auction_list_price": "List",
    "auction_lot_badge_open": "On auction",
    "auction_lot_badge_sold": "Sold",
    "auction_lot_badge_unsold": "Unsold",
    "auction_set_title": "{s:group} set",
    "auction_set_unowned": "Unowned",
    "auction_set_on_auction": "On auction",
    "auction_set_stays": "Stays on the board",
    "auction_set_up_next": "Up next",
    "auction_queue_title": "Up next",
    "auction_tag_bidding": "Bidding",
    "auction_tag_leading": "Leading",
    "auction_tag_in": "In",
    "auction_tag_withdrew": "Withdrew",
    "auction_tag_bankrupt": "Bankrupt",
    "auction_tag_sold": "Sold",
    "auction_flag_high": "High bid",
    "auction_flag_sold": "Sold",
    "auction_flag_void": "Void",
    "auction_bid_stands": "Bid stands",
    "auction_no_bid": "No bid",
    "auction_passed": "Passed",
    "auction_status_sold": "Sold",
    "auction_status_no_sale": "No sale",
    "auction_banner_sold": "{s:name} won {s:property} for <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />{d:amount}. The deed is theirs.",
    "auction_banner_no_sale": "Nobody bid. {s:property} stays unowned. Nothing changed hands.",
    "auction_building_house": "House",
    "auction_building_hotel": "Hotel",
    "auction_banner_building_sold": "{s:name} won the {s:building} for <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />{d:amount}. They can place it on their turn.",
    "auction_banner_building_no_sale": "Nobody bid. The {s:building} stays in the bank.",
    "housing_market": "Houses {d:houses} · Hotels {d:hotels}",
    "pending_buildings": "You hold {s:what}. Place it on a legal lot for free.",
    "pending_buildings_other": "{s:name} holds {s:what}. They can place it on a legal lot for free.",
    "pending_house_one": "a house",
    "pending_house_many": "{d:count} houses",
    "pending_hotel_one": "a hotel",
    "pending_hotel_many": "{d:count} hotels",
    "auction_bid_result": "to <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />{d:amount}",
    "auction_bid_need": "Need <img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />{d:amount}",

    "lobby_picking_hero": "Picking hero",
    "lobby_spectating": "Spectating",
    "spectator_watching": "Spectators can't take actions",
    "trade_group_locked": "Locked: group has buildings",

    "monopolis_money": "<img class=\"inlinegold\" src=\"s2r://panorama/images/hud/icons/icon_soul.vsvg\" />{d:money}",

    "tradeconfirm_button": "Confirm",
    "tradecancel_button": "Cancel",
    "tradeaccept_button": "Accept",
    "tradereject_button": "Reject",
}


enum TradeStateStatus {
    ModifyTrade,
    Confirmation,
    Finalized,
}

interface DebtInfo {
    amount: number;
    creditor: PlayerID; // -1 = bank (or multi-creditor chairman; see reason)
    reason: "payrent" | "tax" | "card_fee" | "auxroll" | "jail_fine" | "repairs" | "mortgage_interest" | "birthday" | "chairman";
}

/** Title ownership as the server and the HUD both hold it. */
type OwnershipMap = Partial<Record<PurchasableTiles, PropertyOwnership>>;

interface ActionCaps {
    pay: boolean;           // PayRent or payment AcknowledgeCard (and optional early jail fine)
    acknowledge: boolean;   // non-payment card_result
    buy: boolean;           // landed on an unowned title: purchase or auction
    renovateSell: boolean;  // sell houses / mortgage
    renovateBuy: boolean;   // buy houses / unmortgage
    /** Place a building already won at auction. Free, including while raising money in debt. */
    placePending: boolean;
    trade: boolean;
    bankrupt: boolean;
    endTurn: boolean;
    roll: boolean;
    useJailCard: boolean;   // jailed, holding a Get Out of Jail Free card
}

function isRepairsCardResult(turn: TurnState): turn is RepairsCardResultState {
    return turn.type === "card_result" && turn.card.type === "repairs";
}

function moneyLoseAmount(turn: CardResultState, players: readonly PlayerState[]): number {
    const card = turn.card;
    if (card.type === "money_lose") return card.value;
    if (card.type === "money_lose_others") {
        const others = players.filter(ps => ps.pID !== turn.pID && ps.alive).length;
        return card.value * others;
    }
    return 0;
}

/** 10% of the mortgage value. MortgageChoice charges this to keep a title mortgaged. */
function mortgageInterestOf(property: PurchasableTiles): number {
    const tile = TilesObj[property];
    if (!tile || !("purchasePrice" in tile)) return 0;
    return Math.round((tile.purchasePrice / 2) * 0.10);
}

function unmortgageCostOf(property: PurchasableTiles): number {
    const tile = TilesObj[property];
    if (!tile || !("purchasePrice" in tile)) return 0;
    return Math.round((tile.purchasePrice / 2) * 1.10);
}

/** Souls `pID` holds once the trade's money lines have moved. Properties and jail cards do not move souls. */
function moneyAfterOffers(pID: PlayerID, money: number, offers: readonly TradeOffers[]): number {
    let next = money;
    for (const offer of offers) {
        if (offer.type !== "money") continue;
        if (offer.from === pID) next -= offer.money;
        if (offer.to === pID) next += offer.money;
    }
    return next;
}

/** Purchase price of a title, or half of it (rounded down) while that title is mortgaged. */
function titleTradeValue(property: PurchasableTiles, mortgaged: boolean): number {
    const tile = TilesObj[property];
    if (!tile || !("purchasePrice" in tile)) return 0;
    if (mortgaged) return Math.floor(tile.purchasePrice / 2);
    return tile.purchasePrice;
}

/** A Get Out of Jail Free card counts as the 50-soul fine it replaces. */
const JAIL_CARD_VALUE = 50;

/**
 * What one offer counts as in the trade. Souls count in full. A title counts at titleTradeValue.
 * A jail card counts as JAIL_CARD_VALUE.
 */
function tradeOfferValue(offer: TradeOffers, isMortgaged: (property: PurchasableTiles) => boolean): number {
    if (offer.type === "money") return offer.money;
    if (offer.type === "jailcard") return JAIL_CARD_VALUE;
    return titleTradeValue(offer.property, isMortgaged(offer.property));
}

/** One player's side of the trade. Net is gets minus gives. */
interface TradePlayerValue {
    gives: number;
    gets: number;
    net: number;
}

/** Gives, gets, and net for `pID`. An offer is valued on each side it touches. */
function tradePlayerValue(
    pID: PlayerID,
    offers: readonly TradeOffers[],
    isMortgaged: (property: PurchasableTiles) => boolean,
): TradePlayerValue {
    let gives = 0;
    let gets = 0;
    for (const offer of offers) {
        const value = tradeOfferValue(offer, isMortgaged);
        if (offer.from === pID) gives += value;
        if (offer.to === pID) gets += value;
    }
    return { gives, gets, net: gets - gives };
}

/** The whole trade, each offer counted once. The receiver's copy is the same offer. */
function tradeTotalValue(offers: readonly TradeOffers[], isMortgaged: (property: PurchasableTiles) => boolean): number {
    let total = 0;
    for (const offer of offers) total += tradeOfferValue(offer, isMortgaged);
    return total;
}

/** One line of what an in-debt player must still cover after this trade. */
interface TradeDebtCharge {
    amount: number;
    /** "Rent", or "Reading Railroad mortgage". */
    label: string;
}

function debtReasonLabel(reason: DebtInfo["reason"] | undefined): string {
    switch (reason) {
        case "payrent":
        case "auxroll": return "Rent";
        case "tax": return "Tax";
        case "card_fee": return "Fee";
        case "jail_fine": return "Jail fine";
        case "repairs": return "Repairs";
        case "mortgage_interest": return "Mortgage interest";
        case "birthday": return "Birthday";
        case "chairman": return "Chairman";
        default: return "Debt";
    }
}

/** Mortgaged titles `player` is receiving, once each, with the 10% keep fee. */
function incomingKeepFeeCharges(
    offers: readonly TradeOffers[],
    player: PlayerID,
    isMortgaged: (property: PurchasableTiles) => boolean,
): { property: PurchasableTiles; amount: number }[] {
    const rows: { property: PurchasableTiles; amount: number }[] = [];
    const seen: PurchasableTiles[] = [];
    for (const offer of offers) {
        if (offer.type !== "property" || offer.to !== player) continue;
        if (seen.indexOf(offer.property) >= 0) continue;
        seen.push(offer.property);
        if (!isMortgaged(offer.property)) continue;
        const amount = mortgageInterestOf(offer.property);
        if (amount > 0) rows.push({ property: offer.property, amount });
    }
    return rows;
}

function mortgageCharges(rows: { property: PurchasableTiles; amount: number }[], prefix = ""): TradeDebtCharge[] {
    return rows.map(row => {
        const tile = (locale as Record<string, string>)[`tile_${row.property}`] ?? row.property;
        return { amount: row.amount, label: `${prefix}${tile} mortgage` };
    });
}

/**
 * What an in-debt player would still owe after this trade: the debt, then the keep fee on each
 * mortgaged title they are taking. Undefined when they are not in debt or the money lines cover it.
 * `message` blocks the trade when `tradeMustCoverDebt` is on. `warning` is the same breakdown
 * with the flag off, and the trade is allowed.
 */
function tradeDebtBreakdown(opts: {
    debtor: { pID: PlayerID; money: number; name?: string };
    debt: { amount: number; reason?: DebtInfo["reason"] } | undefined;
    offers: readonly TradeOffers[];
    /** Mortgaged titles the debtor is taking add their keep fee to what they owe. */
    isMortgaged?: (property: PurchasableTiles) => boolean;
}): { message: string; warning: string; after: number; owes: number; charges: TradeDebtCharge[] } | undefined {
    if (!opts.debt) return undefined;
    // Able to pay already: not in debt, so neither the block nor the warning applies.
    if (opts.debtor.money >= opts.debt.amount) return undefined;
    const after = moneyAfterOffers(opts.debtor.pID, opts.debtor.money, opts.offers);
    const feeRows = opts.isMortgaged ? incomingKeepFeeCharges(opts.offers, opts.debtor.pID, opts.isMortgaged) : [];
    const fees = feeRows.reduce((sum, row) => sum + row.amount, 0);
    const owes = opts.debt.amount + fees;
    if (after >= owes) return undefined;
    const charges: TradeDebtCharge[] = [];
    if (opts.debt.amount > 0) charges.push({ amount: opts.debt.amount, label: debtReasonLabel(opts.debt.reason) });
    charges.push(...mortgageCharges(feeRows));
    const name = opts.debtor.name || "Someone";
    const body = `${name} would have ${after} after this trade, but owes ${owes}.`;
    return {
        message: `Not enough souls: ${body}`,
        warning: `Warning: ${body}`,
        after,
        owes,
        charges,
    };
}

interface TradeCashPlayer {
    pID: PlayerID;
    money: number;
    name?: string;
}

/**
 * A player taking mortgaged titles who would not have the 10% keep fee afterwards.
 * Undefined when they are taking none, or the money lines leave them enough.
 */
function keepFeeShortfall(
    player: TradeCashPlayer,
    offers: readonly TradeOffers[],
    isMortgaged: (property: PurchasableTiles) => boolean,
): { name: string; after: number; owes: number; charges: TradeDebtCharge[] } | undefined {
    const feeRows = incomingKeepFeeCharges(offers, player.pID, isMortgaged);
    if (feeRows.length === 0) return undefined;
    const owes = feeRows.reduce((sum, row) => sum + row.amount, 0);
    const after = moneyAfterOffers(player.pID, player.money, offers);
    if (after >= owes) return undefined;
    return {
        name: player.name || "Someone",
        after,
        owes,
        charges: mortgageCharges(feeRows),
    };
}

/**
 * Warning for every player who cannot cover the keep fee on mortgaged titles they are taking.
 * A player who is not in debt is included. This does not refuse the trade: the debt block stays
 * in tradeDebtBreakdown. `except` is a debtor whose fee is already listed in that breakdown.
 */
function tradeKeepFeeWarning(opts: {
    players: readonly TradeCashPlayer[];
    offers: readonly TradeOffers[];
    isMortgaged: (property: PurchasableTiles) => boolean;
    except?: PlayerID;
}): { warning: string; charges: TradeDebtCharge[] } | undefined {
    const ordered = [...opts.players].filter(player => typeof player.pID === "number" && player.pID !== opts.except);
    ordered.sort((a, b) => a.pID - b.pID);
    const rows: { name: string; after: number; owes: number; charges: TradeDebtCharge[] }[] = [];
    const seen: PlayerID[] = [];
    for (const player of ordered) {
        if (seen.indexOf(player.pID) >= 0) continue;
        seen.push(player.pID);
        const short = keepFeeShortfall(player, opts.offers, opts.isMortgaged);
        if (short) rows.push(short);
    }
    if (rows.length === 0) return undefined;
    // Several short players: the tooltip names whose fee each line is.
    const charges: TradeDebtCharge[] = [];
    for (const row of rows) {
        const prefix = rows.length > 1 ? `${row.name}: ` : "";
        charges.push(...row.charges.map(charge => ({ amount: charge.amount, label: `${prefix}${charge.label}` })));
    }
    const bodies = rows.map(row => `${row.name} would have ${row.after} after this trade, but the keep fee is ${row.owes}.`);
    return { warning: `Warning: ${bodies.join(" ")}`, charges };
}

function queueActorId(task: QueueTask | undefined, auction?: { current_bidder: PlayerID }): PlayerID | undefined {
    if (!task) return undefined;
    if (task.type === "auction") {
        if (auction && auction.current_bidder !== undefined) return auction.current_bidder;
        return task.firstBidder;
    }
    return task.actor;
}

/**
 * Dice total behind a normal utility rent: the last real roll of the turn. A Get Out of Jail doubles
 * roll adds a {1, -1} marker after the real roll, which is skipped.
 */
function utilityDiceSum(turn: TurnState): number | undefined {
    if (turn.type === "diceroll") return turn.dice1 + turn.dice2;
    for (let i = turn.rolls.length - 1; i >= 0; i--) {
        const roll = turn.rolls[i];
        if (roll.dice2 >= 0) return roll.dice1 + roll.dice2;
    }
    return undefined;
}

/**
 * Rent owed on a title owned by `state.owner`, for a player landed with `modifiers`.
 * Mortgaged titles owe 0. A railroad teleport doubles railroad rent; a utility teleport replaces the
 * normal utility rent with 10x the aux roll (undefined until that roll is made).
 */
function calculateRent(
    tile: PropertyDefinition | RailroadDefinition | UtilityDefinition,
    state: PropertyOwnership,
    ownership: OwnershipMap,
    turn: TurnState,
): number | undefined {
    if (state.houseCount === -1) return 0;
    const group = getColourGroupInfo(tile, state.owner, id => ownership[id] ?? { owner: -1, houseCount: 0 });
    const teleport = turn.modifiers?.teleport;
    if (tile.type === "property") {
        if (group.isMonopoly) {
            switch (state.houseCount) {
                case 5: return tile.hotelPrice;
                case 4: return tile.house4Price;
                case 3: return tile.house3Price;
                case 2: return tile.house2Price;
                case 1: return tile.house1Price;
                case 0: return tile.rentPrice * 2;
            }
        }
        return tile.rentPrice;
    }
    if (tile.type === "railroad") {
        const price = tile.prices[group.ownedCount - 1];
        return teleport?.category === "railroad" ? price * 2 : price;
    }
    if (teleport?.category === "utility") {
        const aux = turn.modifiers?.auxRoll;
        return aux ? 10 * (aux.dice1 + aux.dice2) : undefined;
    }
    const diceSum = utilityDiceSum(turn);
    // No dice to go on (e.g. a debug-forced landing): rent 0 rather than a crash.
    return diceSum === undefined ? 0 : tile.multipliers[group.ownedCount - 1] * diceSum;
}

/** What a landed turn resolves to right now. Nothing here is stored: it follows the title's current owner and the move's modifiers. */
type LandingOutcome =
    | { kind: "buy" }
    | { kind: "free"; why: "own" | "mortgaged" | "owner_out" }
    | { kind: "roll" }
    | { kind: "rent"; creditor: PlayerID; amount: number; aux: boolean };

/**
 * The one place a landing is decided, shared by getDebt / allowedActions, the server's handlers and the HUD.
 *   no owner -> buy (purchase or auction)
 *   the lander owns it, it is mortgaged, or its owner is out -> free (nothing owed)
 *   utility teleport onto a rival's utility, not rolled yet -> roll
 *   otherwise -> rent to the owner (aux: it is the utility card's 10x roll)
 *   tax tile -> rent to the bank (creditor -1) of the tile's cost
 */
function resolveLanding(turn: LandedState, players: readonly PlayerState[], ownership: OwnershipMap): LandingOutcome {
    const def = TilesObj[turn.property] as SpaceDefinition;
    if (def.type === "tax") {
        return { kind: "rent", creditor: -1, amount: turn.modifiers?.debugBankDebt?.amount ?? def.cost, aux: false };
    }
    const tile = def as PropertyDefinition | RailroadDefinition | UtilityDefinition;
    const state = ownership[turn.property as PurchasableTiles];
    if (!state || state.owner === -1) return { kind: "buy" };
    if (state.owner === turn.pID) return { kind: "free", why: "own" };
    if (state.houseCount === -1) return { kind: "free", why: "mortgaged" };
    if (!players.find(ps => ps.pID === state.owner)?.alive) return { kind: "free", why: "owner_out" };
    const amount = calculateRent(tile, state, ownership, turn);
    if (amount === undefined) return { kind: "roll" };
    const aux = tile.type === "utility" && turn.modifiers?.teleport?.category === "utility";
    return { kind: "rent", creditor: state.owner, amount, aux };
}

function getDebt(
    turn: TurnState,
    players: readonly PlayerState[],
    ownership: OwnershipMap,
    task?: QueueTask,
): DebtInfo | undefined {
    if (task) {
        if (task.type === "pay_debt") {
            return { amount: task.amount, creditor: task.creditor, reason: task.reason };
        }
        if (task.type === "mortgage_decision") {
            return { amount: mortgageInterestOf(task.property), creditor: -1, reason: "mortgage_interest" };
        }
        return undefined;
    }
    if (turn.type === "landed") {
        const outcome = resolveLanding(turn, players, ownership);
        if (outcome.kind !== "rent") return undefined;
        const reason = outcome.aux ? "auxroll" : TilesObj[turn.property].type === "tax" ? "tax" : "payrent";
        return { amount: outcome.amount, creditor: outcome.creditor, reason };
    }
    if (isRepairsCardResult(turn)) {
        const amount = turn.repairs.amount;
        if (amount > 0) return { amount, creditor: -1, reason: "repairs" };
        return undefined;
    }
    if (turn.type === "card_result") {
        const amount = moneyLoseAmount(turn, players);
        if (amount > 0) {
            // Chairman: pay each other player; bankruptcy uses BankruptToEveryone, not the bank.
            if (turn.card.type === "money_lose_others") {
                return { amount, creditor: -1, reason: "chairman" };
            }
            return { amount, creditor: -1, reason: "card_fee" };
        }
    }
    // Mandatory jail fine only; optional early pay (!preRolled) does not force debt/bankruptcy.
    if (turn.type === "jailed" && turn.modifiers?.preRolled) {
        return { amount: 50, creditor: -1, reason: "jail_fine" };
    }
    return undefined;
}

function holdsPendingBuilding(player: PlayerState): boolean {
    const pending = player.pendingBuildings;
    return !!pending && ((pending.houses ?? 0) > 0 || (pending.hotels ?? 0) > 0);
}

function allowedActions(opts: {
    turn: TurnState;
    ui: UIState;
    player: PlayerState;
    players: readonly PlayerState[];
    ownership: OwnershipMap;
    task?: QueueTask;
    tradesLocked?: boolean;
}): ActionCaps {
    const none: ActionCaps = {
        pay: false,
        acknowledge: false,
        buy: false,
        renovateSell: false,
        renovateBuy: false,
        placePending: false,
        trade: false,
        bankrupt: false,
        endTurn: false,
        roll: false,
        useJailCard: false,
    };
    if (opts.ui.type === "trade" || opts.ui.type === "bankrupt_confirm") {
        return none;
    }

    if (opts.task) {
        const debt = getDebt(opts.turn, opts.players, opts.ownership, opts.task);
        const inDebt = !!debt && opts.player.money < debt.amount;
        const canPayDebt = !!debt && opts.player.money >= debt.amount;
        if (opts.task.type === "pay_debt") {
            return {
                ...none,
                pay: canPayDebt,
                renovateSell: inDebt,
                placePending: inDebt && holdsPendingBuilding(opts.player),
                trade: !opts.tradesLocked && inDebt,
                bankrupt: inDebt,
            };
        }
        if (opts.task.type === "mortgage_decision") {
            // Keep / Unmortgage are popup buttons (later step); pay is not a rent button.
            return {
                ...none,
                renovateSell: inDebt,
                placePending: inDebt && holdsPendingBuilding(opts.player),
                trade: !opts.tradesLocked && inDebt,
                bankrupt: inDebt,
            };
        }
        // auction: official-turn actions stay off while a task is active.
        return none;
    }

    const debt = getDebt(opts.turn, opts.players, opts.ownership);
    const inDebt = !!debt && opts.player.money < debt.amount;
    const canPayDebt = !!debt && opts.player.money >= debt.amount;
    const canPayEarlyJail = opts.turn.type === "jailed" && !opts.turn.modifiers?.preRolled && opts.player.money >= 50;
    const landing = opts.turn.type === "landed" ? resolveLanding(opts.turn, opts.players, opts.ownership) : undefined;
    // A landing that resolves to "nothing owed" only after the fact (the debt's title was traded to the
    // debtor, or mortgaged, mid-debt) may just end the turn. Trade / renovation stay off there so the
    // title cannot be passed back and reopen the rent; a fresh free landing is written as endturn.
    const landedFree = landing?.kind === "free";

    return {
        pay: canPayDebt || canPayEarlyJail,
        acknowledge: opts.turn.type === "card_result" && !debt,
        buy: landing?.kind === "buy",
        renovateSell: opts.turn.type === "endturn" || inDebt,
        renovateBuy: opts.turn.type === "endturn" && !inDebt,
        // A held building spends no cash, so it can be placed while raising money, then sold.
        placePending: (opts.turn.type === "endturn" || inDebt) && holdsPendingBuilding(opts.player),
        trade: !opts.tradesLocked && (opts.turn.type === "endturn" || inDebt),
        bankrupt: inDebt,
        endTurn: opts.turn.type === "endturn" || landedFree,
        roll: opts.turn.type === "start" ||
            landing?.kind === "roll" ||
            (opts.turn.type === "jailed" && !opts.turn.modifiers?.preRolled),
        useJailCard: opts.turn.type === "jailed" && (opts.player.jailCards ?? []).length > 0,
    };
}

/** Ownership and building state of a colour group, railroad set, or utility pair. */
interface ColourGroupInfo {
    titles: Array<PropertyDefinition | RailroadDefinition | UtilityDefinition>;
    /** How many titles in the group are owned by the reference owner. */
    ownedCount: number;
    /** True when the reference owner holds every title in the group. */
    isMonopoly: boolean;
    /** True when any of the reference owner's titles has a house or hotel. */
    hasImprovements: boolean;
    /** True when any of the reference owner's titles is mortgaged. */
    hasMortgaged: boolean;
    /** Lowest houseCount among the reference owner's titles in the group. */
    minHouseCount: number;
    /** Highest houseCount among the reference owner's titles in the group. */
    maxHouseCount: number;
}

/**
 * Scan the colour group (or railroad/utility set) that `tile` belongs to.
 * Improvement, mortgage, and min/max house counts only include titles owned
 * by `referenceOwner`, matching the existing renovation and trade scans.
 */
function getColourGroupInfo(
    tile: PropertyDefinition | RailroadDefinition | UtilityDefinition,
    referenceOwner: PlayerID,
    ownershipOf: (id: PurchasableTiles) => PropertyOwnership,
): ColourGroupInfo {
    const titles = Object.values(TilesObj).filter((row): row is PropertyDefinition | RailroadDefinition | UtilityDefinition => {
        if (tile.type === "property") {
            return row.type === "property" && row.category === tile.category;
        }
        return row.type === tile.type;
    });

    let isMonopoly = true;
    let hasImprovements = false;
    let hasMortgaged = false;
    let ownedCount = 0;
    let minHouseCount = Number.MAX_SAFE_INTEGER;
    let maxHouseCount = -1 * Number.MAX_SAFE_INTEGER;

    for (const title of titles) {
        const ownership = ownershipOf(title.id);
        if (ownership.owner !== referenceOwner) {
            isMonopoly = false;
            continue;
        }
        ownedCount++;
        if (ownership.houseCount > 0) hasImprovements = true;
        if (ownership.houseCount === -1) hasMortgaged = true;
        if (ownership.houseCount < minHouseCount) minHouseCount = ownership.houseCount;
        if (ownership.houseCount > maxHouseCount) maxHouseCount = ownership.houseCount;
    }

    return { titles, ownedCount, isMonopoly, hasImprovements, hasMortgaged, minHouseCount, maxHouseCount };
}

/** True only when `pID` is in the trade's participant list. The player who opened the trade is not a participant until an offer includes them. */
function isTradeParticipant(participants: readonly PlayerID[] | undefined, pID: PlayerID): boolean {
    return (participants ?? []).indexOf(pID) !== -1;
}

/**
 * Money that leaves a player for the bank, and whether the Free Parking house rule banks it.
 * In the pot: Income/Luxury Tax, Chance/Community Chest fees paid to the bank (`card_fee`),
 * street repairs and general repairs, and the $50 jail fine.
 * Not in the pot: mortgage interest (keep, unmortgage, and the trade keep fee). Purchases,
 * buildings, auctions, and cash lost in a bankruptcy are not fees and are not in this list.
 */
const FREE_PARKING_SOURCES = ["tax", "card_fee", "repairs", "jail_fine", "mortgage_fee"] as const;
type FreeParkingSource = (typeof FREE_PARKING_SOURCES)[number];

function feedsFreeParking(source: FreeParkingSource): boolean {
    return source === "tax" || source === "card_fee" || source === "repairs" || source === "jail_fine";
}

/** The pot after one bank payment. Unchanged when the rule is off, the amount is empty, or the source is not in the pot. */
function nextFreeParkingPot(pot: number, source: FreeParkingSource, amount: number, enabled: boolean): number {
    if (!enabled || !(amount > 0) || !feedsFreeParking(source)) return pot;
    return pot + amount;
}

/** Landing on Free Parking. The rule pays the whole pot and resets it to $0. An empty pot pays nothing. */
function takeFreeParkingPot(pot: number, enabled: boolean): { pot: number; payout: number } {
    if (!enabled || !(pot > 0)) return { pot, payout: 0 };
    return { pot: 0, payout: pot };
}

/**
 * A developed monopoly cannot be traded: any house or hotel on the colour group locks every title in it
 * for that owner. A building on a set the player does not fully own does not lock, and other players' cards
 * are not locked.
 */
/**
 * What a legal house or hotel purchase does to the supply.
 * Houses and hotels are counted apart. A held building is placed before the bank is touched.
 * Exactly one left is auctioned. None left is a shortage. Two or more is a normal purchase.
 */
type BuildingSupplyAction = "place" | "auction" | "shortage" | "buy";
/** Seconds for a timed match. Short Timer wins if both rules somehow arrive enabled. */
function matchTimerSeconds(shortTimer: boolean, suddenDeath: boolean): number {
    if (shortTimer) return 20 * 60;
    if (suddenDeath) return 45 * 60;
    return 0;
}

/** If both match clocks are on, keep Short Timer and drop Sudden Death. */
function exclusiveMatchTimers(shortTimer: boolean, suddenDeath: boolean): { shortTimer: boolean; suddenDeath: boolean } {
    if (shortTimer && suddenDeath) return { shortTimer: true, suddenDeath: false };
    return { shortTimer, suddenDeath };
}

/**
 * Timed-match net worth: cash + printed price of unmortgaged titles + mortgage value of
 * mortgaged titles + cost of buildings on the board + what was paid for unplaced auction
 * buildings. The Free Parking pot is not included. Jail cards are not included.
 * A hotel counts as five houses at that street's house price.
 */
function playerNetWorth(
    player: { pID: PlayerID; money: number; pendingPaid?: { houses: number[]; hotels: number[] } },
    ownership: OwnershipMap,
): number {
    let worth = player.money;
    for (const [id, owned] of Object.entries(ownership)) {
        if (!owned || owned.owner !== player.pID) continue;
        const tile = TilesObj[id as Tiles];
        if (!tile || !("purchasePrice" in tile)) continue;
        if (owned.houseCount === -1) {
            worth += Math.floor(tile.purchasePrice / 2);
            continue;
        }
        worth += tile.purchasePrice;
        if (tile.type === "property" && owned.houseCount > 0) {
            const buildings = owned.houseCount === 5 ? 5 : owned.houseCount;
            worth += buildings * tile.housePrice;
        }
    }
    const paid = player.pendingPaid;
    if (paid) {
        for (const amount of paid.houses) worth += amount;
        for (const amount of paid.hotels) worth += amount;
    }
    return worth;
}

/** Living players first, then net worth, then cash, then lower seat. */
function compareTimedStanding(
    a: { alive: boolean; netWorth: number; money: number; pID: PlayerID },
    b: { alive: boolean; netWorth: number; money: number; pID: PlayerID },
): number {
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    if (b.netWorth !== a.netWorth) return b.netWorth - a.netWorth;
    if (b.money !== a.money) return b.money - a.money;
    return a.pID - b.pID;
}

/** Countdown text as m:ss, rounding up so 0:00 appears only when time is gone. No locale APIs. */
function formatMatchClock(seconds: number): string {
    const whole = Math.ceil(Math.max(0, seconds));
    const minutes = Math.floor(whole / 60);
    const rest = whole % 60;
    return `${minutes}:${rest < 10 ? "0" : ""}${rest}`;
}

function buildingSupplyAction(
    kind: "house" | "hotel",
    market: { houses: number; hotels: number },
    pending: { houses: number; hotels: number },
): BuildingSupplyAction {
    const held = kind === "house" ? pending.houses : pending.hotels;
    const left = kind === "house" ? market.houses : market.hotels;
    if (held > 0) return "place";
    if (left <= 0) return "shortage";
    if (left === 1) return "auction";
    return "buy";
}

function tradeGroupLocked(
    tile: PropertyDefinition | RailroadDefinition | UtilityDefinition,
    owner: PlayerID,
    ownershipOf: (id: PurchasableTiles) => PropertyOwnership,
): boolean {
    if (typeof owner !== "number" || owner < 0) return false;
    const group = getColourGroupInfo(tile, owner, ownershipOf);
    return group.isMonopoly && group.hasImprovements;
}

// Keep this file a plain script for Panorama's ordered layout includes.
// An explicit global also survives module scoping and tree-shaking in modlock.
declare var MonopolisCommon: {
    TilesObj: typeof TilesObj;
    locale: typeof locale;
    TradeStateStatus: typeof TradeStateStatus;
    getDebt: typeof getDebt;
    allowedActions: typeof allowedActions;
    queueActorId: typeof queueActorId;
    getColourGroupInfo: typeof getColourGroupInfo;
    isTradeParticipant: typeof isTradeParticipant;
    tradeGroupLocked: typeof tradeGroupLocked;
    isRepairsCardResult: typeof isRepairsCardResult;
    resolveLanding: typeof resolveLanding;
    moneyAfterOffers: typeof moneyAfterOffers;
    titleTradeValue: typeof titleTradeValue;
    tradeOfferValue: typeof tradeOfferValue;
    tradePlayerValue: typeof tradePlayerValue;
    tradeTotalValue: typeof tradeTotalValue;
    tradeDebtBreakdown: typeof tradeDebtBreakdown;
    tradeKeepFeeWarning: typeof tradeKeepFeeWarning;
    nextFreeParkingPot: typeof nextFreeParkingPot;
    takeFreeParkingPot: typeof takeFreeParkingPot;
    buildingSupplyAction: typeof buildingSupplyAction;
    matchTimerSeconds: typeof matchTimerSeconds;
    exclusiveMatchTimers: typeof exclusiveMatchTimers;
    playerNetWorth: typeof playerNetWorth;
    compareTimedStanding: typeof compareTimedStanding;
    formatMatchClock: typeof formatMatchClock;
};
globalThis.MonopolisCommon = { TilesObj, locale, TradeStateStatus, getDebt, allowedActions, queueActorId, getColourGroupInfo, isTradeParticipant, tradeGroupLocked, isRepairsCardResult, resolveLanding, moneyAfterOffers, titleTradeValue, tradeOfferValue, tradePlayerValue, tradeTotalValue, tradeDebtBreakdown, tradeKeepFeeWarning, nextFreeParkingPot, takeFreeParkingPot, buildingSupplyAction, matchTimerSeconds, exclusiveMatchTimers, playerNetWorth, compareTimedStanding, formatMatchClock };
// Curiosity Shop catalog. `implemented` marks rules this build actually runs. Placeholders must not
// invent gameplay. House rules are lobby state, not flags.
(() => {

const HOUSE_RULES: HouseRuleDef[] = [
    // Economy
    { id: "freeParking", name: "Free Parking Jackpot", category: "economy", tier: 1, implemented: true, glyph: "P",
      blurb: "Landing on Free Parking collects the jackpot pot. The pot starts empty and grows from taxes and fines paid to the Bank.",
      stats: [{ label: "Starts at", value: "$0" }, { label: "Pot grows from", value: "Taxes & fines" }] },
    { id: "doubleOnGo", name: "Double on GO", category: "economy", tier: 1, glyph: "GO",
      blurb: "Placeholder. Double salary for landing on GO is not in this build.", value: "$400" },
    { id: "tradeMustCoverDebt", name: "Trade Must Cover Debt", category: "economy", tier: 1, implemented: true, glyph: "=",
      blurb: "A trade must leave an in-debt player able to pay what they owe. Confirm and Accept stay refused until it does.",
      stats: [{ label: "Applies to", value: "Trades" }, { label: "Enforced", value: "On confirm" }] },
    { id: "noRentInJail", name: "No Rent in Jail", category: "economy", tier: 1, glyph: "||",
      blurb: "Placeholder. Jailed owners don't collect rent. This rule is not in this build." },
    { id: "salaryBonus", name: "Salary Bonus", category: "economy", tier: 1, glyph: "+",
      blurb: "Placeholder. Extra salary is not in this build.", value: "+$200" },
    { id: "bankInterest", name: "Bank Interest", category: "economy", tier: 1, glyph: "%",
      blurb: "Placeholder. Interest on cash is not in this build.", value: "5%" },
    { id: "highRollerPurse", name: "High Roller Purse", category: "economy", tier: 2, glyph: "$",
      blurb: "Placeholder. A larger starting purse is not in this build.", value: "$2,500" },
    { id: "mortgageGrace", name: "Mortgage Grace", category: "economy", tier: 2, glyph: "H",
      blurb: "Placeholder. Mortgage grace periods are not in this build." },
    { id: "communityChestPlus", name: "Community Chest Plus", category: "economy", tier: 2, glyph: "#",
      blurb: "Placeholder. Extra Community Chest cards are not in this build." },
    { id: "chanceWindfall", name: "Chance Windfall", category: "economy", tier: 2, glyph: "*",
      blurb: "Placeholder. Extra Chance payouts are not in this build." },
    { id: "loanShark", name: "Loan Shark", category: "economy", tier: 3, glyph: "!",
      blurb: "Placeholder. Player loans are not in this build." },
    { id: "propertyTaxHike", name: "Property Tax Hike", category: "economy", tier: 3, glyph: "^",
      blurb: "Placeholder. Raised property tax is not in this build.", value: "+10%" },
    { id: "bailBondMarket", name: "Bail Bond Market", category: "economy", tier: 3, glyph: "K",
      blurb: "Placeholder. Trading bail is not in this build." },
    { id: "noDebtMercy", name: "No Debt Mercy", category: "economy", tier: 4, glyph: "X",
      blurb: "Placeholder. Hard bankruptcy is not in this build." },
    { id: "inflationSpiral", name: "Inflation Spiral", category: "economy", tier: 4, glyph: "!",
      blurb: "Placeholder. Rising prices are not in this build.", value: "+10%" },

    // Specials
    { id: "chaosDecks", name: "Chaos Decks", category: "specials", tier: 1, glyph: "=",
      blurb: "Placeholder. Alternate Chance and Community Chest decks are not in this build." },
    { id: "cursedAlleyTax", name: "Cursed Alley Tax", category: "specials", tier: 1, glyph: "~",
      blurb: "Placeholder. Extra alley taxes are not in this build." },
    { id: "mysteryTokens", name: "Mystery Tokens", category: "specials", tier: 1, glyph: "?",
      blurb: "Placeholder. Board tokens are not in this build." },
    { id: "suddenDeath", name: "Sudden Death", category: "specials", tier: 2, implemented: true, glyph: "O",
      blurb: "The match has a 45-minute time limit. When time runs out, the current turn finishes and the richest living player wins.",
      value: "45 min",
      stats: [{ label: "Match limit", value: "45 min" }, { label: "Winner", value: "Richest living" }] },
    { id: "hauntedHouses", name: "Haunted Houses", category: "specials", tier: 2, glyph: "H",
      blurb: "Placeholder. Haunted houses are not in this build." },
    { id: "rentRoulette", name: "Rent Roulette", category: "specials", tier: 3, glyph: "@",
      blurb: "Placeholder. Randomised rent is not in this build." },
    { id: "hostileBuyout", name: "Hostile Buyout", category: "specials", tier: 4, glyph: "~",
      blurb: "Placeholder. Hostile buyouts are not in this build." },

    // Board & Pace
    { id: "speedDie", name: "Speed Die", category: "board", tier: 1, glyph: "5",
      blurb: "Placeholder. The Speed Die is not in this build." },
    { id: "snakeEyesBonus", name: "Snake Eyes Bonus", category: "board", tier: 1, glyph: "★",
      blurb: "Placeholder. A snake-eyes payout is not in this build.", value: "+$500" },
    { id: "railroadWarp", name: "Railroad Warp", category: "board", tier: 1, glyph: "#",
      blurb: "Placeholder. Railroad warps are not in this build." },
    { id: "jailbreak", name: "Jailbreak", category: "board", tier: 2, glyph: "K",
      blurb: "Placeholder. Jailbreak is not in this build." },
    { id: "horseAndCarriage", name: "Horse & Carriage", category: "board", tier: 3, glyph: "N",
      blurb: "Placeholder. Carriage movement is not in this build." },
    { id: "shortTimer", name: "Short Timer", category: "board", tier: 3, implemented: true, glyph: "O",
      blurb: "The match has a 20-minute time limit. When time runs out, the current turn finishes and the richest living player wins.",
      value: "20 min",
      stats: [{ label: "Match limit", value: "20 min" }, { label: "Winner", value: "Richest living" }] },
    { id: "finishLineFlags", name: "Finish Line Flags", category: "board", tier: 3, glyph: "F",
      blurb: "Placeholder. Finish-line flags are not in this build." },
    { id: "auctionEverything", name: "Auction Only", category: "board", tier: 4, glyph: "A",
      blurb: "Placeholder. Unowned properties can only be acquired at auction, with no direct buying. This rule is not in this build." },
    { id: "threeDiceChaos", name: "3-Dice Chaos", category: "board", tier: 4, glyph: "5",
      blurb: "Placeholder. Three-dice movement is not in this build." },
];

const HOUSE_RULE_PRESETS: Record<string, readonly string[]> = {
    classic: [],
    speed: ["shortTimer"],
    strict: ["tradeMustCoverDebt"],
};

const HOUSE_RULE_PRESET_LABEL: Record<string, string> = {
    classic: "Classic",
    speed: "Speed Monopolis",
    strict: "Strict Trades",
    custom: "Custom",
};

const HOUSE_RULE_CATEGORY_LABEL: Record<HouseRuleCategory, string> = {
    economy: "Economy",
    specials: "Specials",
    board: "Board & Pace",
};

const HOUSE_RULE_TIER_LABEL: Record<HouseRuleTier, string> = {
    1: "Tier 1 · Core",
    2: "Tier 2 · House",
    3: "Tier 3 · Wild",
    4: "Tier 4 · Experts Only",
};

function houseRuleById(id: string): HouseRuleDef | undefined {
    for (const rule of HOUSE_RULES) if (rule.id === id) return rule;
    return undefined;
}

function houseRulesIn(category: HouseRuleCategory, tier?: HouseRuleTier): HouseRuleDef[] {
    return HOUSE_RULES.filter(rule => rule.category === category && (tier === undefined || rule.tier === tier));
}

function matchingHousePreset(onIds: readonly string[]): string {
    const liveOn = onIds.slice().sort().join(",");
    for (const name of Object.keys(HOUSE_RULE_PRESETS)) {
        const want = HOUSE_RULE_PRESETS[name].slice().sort().join(",");
        if (want === liveOn) return name;
    }
    return "custom";
}

(globalThis as any).MonopolisHouseRules = {
    HOUSE_RULES,
    HOUSE_RULE_PRESETS,
    HOUSE_RULE_PRESET_LABEL,
    HOUSE_RULE_CATEGORY_LABEL,
    HOUSE_RULE_TIER_LABEL,
    houseRuleById,
    houseRulesIn,
    matchingHousePreset,
};

})();
