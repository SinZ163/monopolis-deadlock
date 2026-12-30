/// <reference path="../common/common.ts" />
// Native shop-style tooltip for a lobby house rule. Shown with
// UIShowCustomLayoutParametersTooltip from lobby.ts.

let shownRuleKey: string | undefined;

function onHouseRuleTooltip() {
    const root = $.GetContextPanel();
    const id = root.GetAttributeString("rule", "");
    const on = root.GetAttributeString("on", "0") === "1";
    const live = root.GetAttributeString("live", "0") === "1";
    const host = root.GetAttributeString("host", "0") === "1";
    const key = `${id}|${on}|${live}|${host}`;
    if (key === shownRuleKey) return;
    shownRuleKey = key;

    const rule = MonopolisHouseRules.houseRuleById(id);
    if (!rule) return;
    const tip = $("#HouseRuleTooltip") ?? root;
    tip.SwitchClass("rulecat", rule.category === "economy" ? "CatEconomy" : rule.category === "specials" ? "CatSpecials" : "CatBoard");
    ($("#HouseRuleName") as LabelPanel).text = rule.name;
    const equipped = on ? " · Equipped" : "";
    const soon = live ? "" : " · Coming soon";
    ($("#HouseRuleSub") as LabelPanel).text = `${MonopolisHouseRules.HOUSE_RULE_CATEGORY_LABEL[rule.category]} · ${MonopolisHouseRules.HOUSE_RULE_TIER_LABEL[rule.tier]}${equipped}${soon}`;
    ($("#HouseRuleBlurb") as LabelPanel).text = rule.blurb;

    const stats = $("#HouseRuleStats");
    stats.RemoveAndDeleteChildren();
    for (const stat of rule.stats ?? []) {
        const cell = $.CreatePanel("Panel", stats, "");
        cell.AddClass("HouseRuleStat");
        const label = $.CreatePanel("Label", cell, "") as LabelPanel;
        label.AddClass("HouseRuleStatKey");
        label.text = stat.label;
        const value = $.CreatePanel("Label", cell, "") as LabelPanel;
        value.AddClass("HouseRuleStatVal");
        value.text = stat.value;
    }
    stats.SetHasClass("Hidden", !(rule.stats && rule.stats.length));

    let hint = "";
    if (!live) hint = "Not in this build yet";
    else if (!host) hint = "Host only";
    else hint = on ? "Click to unequip" : "Click to equip";
    ($("#HouseRuleHint") as LabelPanel).text = hint;
}

function watchHouseRuleTooltip() {
    onHouseRuleTooltip();
    $.Schedule(0.05, watchHouseRuleTooltip);
}
watchHouseRuleTooltip();
