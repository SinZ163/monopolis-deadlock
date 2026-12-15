/// <reference path="../common/common.ts" />
/** A soul mark centered in the row, the same way the trade send menu does it. */
function AddSoulAmount(parent: Panel, id: string, amount: number) {
    const row = $.CreatePanel("Panel", parent, id);
    row.AddClass("DebtBreakdownAmount");
    const icon = $.CreatePanel("Panel", row, id + "Icon");
    icon.AddClass("DebtBreakdownSoul");
    const value = $.CreatePanel("Label", row, id + "Value") as LabelPanel;
    value.AddClass("DebtBreakdownValue");
    value.text = amount.toFixed(0);
}

/** The custom tooltip layout is kept and shown again, so this re-reads `lines` whenever that attribute changes. */
let shownDebtLines: string | undefined;

/** Fill the debt-shortfall tooltip from the `lines` parameter: `amount|encoded label` rows. */
function onDebtBreakdown() {
    const list = $("#DebtBreakdownLines");
    const total = $("#DebtBreakdownTotal");
    if (!list || !total) return;
    const raw = $.GetContextPanel().GetAttributeString("lines", "");
    if (raw === shownDebtLines) return;
    shownDebtLines = raw;
    list.RemoveAndDeleteChildren();
    total.RemoveAndDeleteChildren();
    let sum = 0;
    let count = 0;
    const parts = raw === "" ? [] : raw.split(",");
    for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        const bar = part.indexOf("|");
        if (bar < 0) continue;
        const amount = Number(decodeURIComponent(part.slice(0, bar)));
        const label = decodeURIComponent(part.slice(bar + 1));
        if (!Number.isFinite(amount)) continue;
        sum += amount;
        count++;
        const row = $.CreatePanel("Panel", list, "DebtBreakdownRow_" + i);
        row.AddClass("DebtBreakdownRow");
        AddSoulAmount(row, "DebtBreakdownAmt_" + i, amount);
        const name = $.CreatePanel("Label", row, "Name") as LabelPanel;
        name.AddClass("DebtBreakdownName");
        name.text = label;
    }
    AddSoulAmount(total, "DebtBreakdownSum", sum);
    // One charge is the whole tooltip. The Owes total would only repeat that row.
    // $() does not return the layout's own panel, so the class goes on the lines' parent.
    list.GetParent()?.SetHasClass("Single", count === 1);
}

function watchDebtBreakdown() {
    onDebtBreakdown();
    $.Schedule(0.05, watchDebtBreakdown);
}
watchDebtBreakdown();
