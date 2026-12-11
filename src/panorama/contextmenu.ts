// Right-click an owned trade tile, or a money entry, and send it to another player.
// ContextMenuScript is the engine menu: it anchors to this panel, and it closes on Escape
// or a click outside. DismissAllContextMenus closes it after a choice.

interface ContextMenuScriptPanel extends Panel {
    GetContentsPanel(): Panel;
}

function CloseTradeSendMenu() {
    $.DispatchEvent("DismissAllContextMenus");
}

/** Seated players other than `from`, in slot order, named as the trade column shows them. */
function otherTradeSeats(from: PlayerID): { pID: PlayerID; name: string }[] {
    const slots = $("#TradePlayerSlots");
    if (!slots) return [];
    const seats: { pID: PlayerID; name: string }[] = [];
    for (const slot of slots.Children()) {
        if (slot.BHasClass("Hidden")) continue;
        const pID = (slot.Data() as { pID?: PlayerID }).pID;
        if (typeof pID !== "number" || pID === from) continue;
        const label = slot.FindChildTraverse("PlayerName") as LabelPanel | null;
        const shown = label ? label.text : "";
        seats.push({ pID, name: shown !== "" ? shown : "Player " + pID });
    }
    return seats;
}

function OpenTradeSendMenu(anchor: Panel, send: (to: PlayerID) => void) {
    CloseTradeSendMenu();
    anchor.style.contextMenuPosition = "right";
    const menu = $.CreatePanel("ContextMenuScript", anchor, "TradeSendMenu") as ContextMenuScriptPanel;
    const contents = menu.GetContentsPanel();
    // The menu is moved into ContextMenuManager, outside the HUD stylesheet.
    // Loading a layout here gives the contents their own style scope.
    contents.BLoadLayout("file://{resources}/layout/{addon}/tradesend.xml", false, false);
    contents.SetPanelEvent("oncancel", CloseTradeSendMenu);
    const title = $.CreatePanel("Label", contents, "TradeSendTitle");
    title.AddClass("TradeSendTitle");
    title.text = "Send to\u2026";
    for (const seat of otherTradeSeats((anchor.Data() as { pID?: PlayerID }).pID as PlayerID)) {
        const row = $.CreatePanel("Button", contents, "TradeSendTo_" + seat.pID);
        row.AddClass("TradeSendRow");
        const name = $.CreatePanel("Label", row, "");
        name.hittest = false;
        name.text = seat.name;
        const to = seat.pID;
        row.SetPanelEvent("onactivate", () => {
            send(to);
            CloseTradeSendMenu();
        });
        row.SetFocus();
    }
}

/** Right-click an owned trade tile to send that property to another player. */
function BindTradeTileContextMenu(panel: Panel) {
    panel.SetPanelEvent("oncontextmenu", () => {
        if (panel.BHasClass("GroupLocked") || !panel.BHasClass("Owner")) return;
        const data = panel.Data() as { tile?: PurchasableTiles; pID?: PlayerID };
        if (typeof data.pID !== "number" || !data.tile) return;
        const property = data.tile;
        const from = data.pID;
        OpenTradeSendMenu(panel, (to) => {
            $.DispatchEvent("CitadelConCommand", `monopolis_trade ${JSON.stringify({ type: "add_property", property, from, to })}`);
        });
    });
}

/** Right-click a money entry to send its current amount to another player. */
function BindTradeMoneyContextMenu(panel: NumberEntryPanel) {
    panel.SetPanelEvent("oncontextmenu", () => {
        const from = (panel.Data() as { pID?: PlayerID }).pID;
        if (typeof from !== "number") return;
        const money = ReadTradeMoney(panel);
        if (!Number.isFinite(money) || money <= 0) return;
        OpenTradeSendMenu(panel, (to) => {
            $.DispatchEvent("CitadelConCommand", `monopolis_trade ${JSON.stringify({ type: "add_money", money, from, to })}`);
        });
    });
}
