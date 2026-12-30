/// <reference path="../common/common.ts" />
// Lobby screen (lobby.xml), the Modlock layout shown in place of hud.xml while the player is in
// pregame (see modlock/hud.tsx). Reads the "session" route and presses ready / unready / spectate / unspectate / house rules.

const PHASE_LABEL: Record<SessionPhase, string> = {
    pregame: "In lobby",
    ingame: "Playing",
    spectating: "Watching",
    postgame: "Viewing results",
};

const houseRulesCatalog = MonopolisHouseRules.HOUSE_RULES;
const housePresetLabel = MonopolisHouseRules.HOUSE_RULE_PRESET_LABEL;
const rulesInCategory = MonopolisHouseRules.houseRulesIn;

type ShopTab = "all" | HouseRuleCategory;

let latestLobbySession: SessionView | undefined;
let lobbyRoot: Panel | undefined;
let shopTab: ShopTab = "all";
let shopHidden = false;
let shopQuery = "";
let shopBuilt = false;
let categoryBuilt: HouseRuleCategory | undefined;

function childLabel(panel: Panel, id: string): LabelPanel {
    return panel.FindChildTraverse(id) as LabelPanel;
}

/** `$` can miss collapsed panels in the UI preview; traverse from the layout root instead. */
function ui(id: string): Panel {
    const root = lobbyRoot ?? $.GetContextPanel();
    if (id === "LobbyRoot" || root.id === id) return root;
    const found = root.FindChildTraverse(id) ?? $(`#${id}`);
    if (!found) throw new Error(`missing panel #${id} from ${root.id}`);
    return found;
}

function catClass(category: HouseRuleCategory): string {
    return category === "economy" ? "CatEconomy" : category === "specials" ? "CatSpecials" : "CatBoard";
}

function loadSnippet(panel: Panel, name: string) {
    if (!panel.BLoadLayoutSnippet(name)) throw new Error(`missing snippet ${name}`);
}

function DrawLobby(view: SessionView) {
    try {
        DrawRoster(view);
        DrawBanner(view);
        DrawReady(view);
        DrawActiveRules(view);
        DrawShopChrome(view);
        if (!shopBuilt) BuildShop();
        RefreshShop(view);
    } catch (e) {
        $.Msg("lobby draw failed", e);
    }
}

function DrawRoster(view: SessionView) {
    const list = $("#LobbyPlayers");
    const seen: Record<string, boolean> = {};
    let ready = 0;
    let seated = 0;
    for (const p of view.players) {
        const id = `LobbyPlayer_${p.key.replace(/[^A-Za-z0-9_]/g, "_")}`;
        seen[id] = true;
        let row = list.FindChild(id);
        if (!row) {
            row = $.CreatePanel("Panel", list, id);
            row.AddClass("LobbyPlayerRow");
            loadSnippet(row, "LobbyPlayerRow");
        }
        row.SwitchClass("lobbyphase", `LobbyPhase_${p.phase}`);
        row.SetHasClass("LobbyReady", p.ready);
        row.SetHasClass("LobbyAway", p.away);
        row.SetHasClass("LobbySpectating", p.spectating);
        const picking = p.phase === "pregame" && !p.bot && p.heroId === 0 && !p.spectating;
        row.SetHasClass("LobbyPicking", picking);
        if (p.heroId > 0) row.SwitchClass("hero", `hero_${p.heroId}`);
        else row.SwitchClass("hero", "hero_none");

        const hero = row.FindChildTraverse("HeroImage") as CitadelHeroImagePanel | null;
        const placeholder = row.FindChildTraverse("Placeholder");
        const showPortrait = p.heroId > 0 && !p.spectating;
        if (hero) {
            hero.SetHasClass("Hidden", !showPortrait);
            if (p.heroId > 0) hero.SetHeroID(p.heroId);
        }
        placeholder?.SetHasClass("Hidden", showPortrait);

        const hostMark = p.key === view.hostKey ? " ★" : "";
        childLabel(row, "PlayerName").text = (p.bot ? `${p.name} (bot)` : p.name) + hostMark;
        let text = PHASE_LABEL[p.phase];
        if (p.phase === "pregame" && p.ready) text = "Ready";
        if (picking) text = locale["lobby_picking_hero"];
        if (p.phase === "pregame" && p.spectating) text = locale["lobby_spectating"];
        if (p.away) text += " (away)";
        childLabel(row, "PlayerStatus").text = text;

        if (!p.spectating && p.phase === "pregame") {
            seated++;
            if (p.ready) ready++;
        }
    }
    for (const row of list.Children()) {
        if (!seen[row.id]) row.DeleteAsync(0);
    }
    ($("#LobbyCount") as LabelPanel).text = `${ready.toFixed(0)} / ${seated.toFixed(0)}`;

    const status = $("#LobbyStatus") as LabelPanel;
    if (view.liveMatchId !== -1) status.text = "A match is in progress";
    else if (view.countdown >= 0) status.text = `Starting in ${view.countdown.toFixed(0)}...`;
    else {
        const waiting = view.players.find(p => p.phase === "pregame" && !p.spectating && !p.ready && !p.away);
        status.text = waiting ? `Waiting on ${waiting.name}` : "Waiting for everyone to ready up";
    }
}

function DrawBanner(view: SessionView) {
    const pill = $("#LobbyPostgamePill") as LabelPanel;
    const last = $("#LobbyLastResult") as LabelPanel;
    const showPill = view.postgameCount > 0;
    const showLast = !!view.lastResult && view.lastResult.winnerName !== "";
    pill.SetHasClass("Hidden", !showPill);
    last.SetHasClass("Hidden", !showLast);
    $("#LobbyBannerSep").SetHasClass("Hidden", !(showPill && showLast));
    $("#LobbyBanner").SetHasClass("Hidden", !(showPill || showLast));
    pill.text = view.postgameCount === 1 ? "1 player viewing results" : `${view.postgameCount.toFixed(0)} players viewing results`;
    if (view.lastResult) last.text = `Last match won by ${view.lastResult.winnerName}`;
}

function DrawReady(view: SessionView) {
    (ui("ReadyLabel") as LabelPanel).text = view.you.ready ? "NOT READY" : "READY";
    const readyButton = ui("ReadyButton");
    readyButton.SetHasClass("IsReady", view.you.ready);
    const canReady = view.you.ready || (view.you.hasHero && !view.you.spectating);
    readyButton.SetHasClass("poor", !canReady);
    readyButton.enabled = canReady;
    readyButton.SetHasClass("Hidden", view.you.spectating);
    for (const child of readyButton.Children()) child.enabled = canReady;
    ui("SpectateButton").SetHasClass("Hidden", view.you.spectating);
    ui("UnspectateButton").SetHasClass("Hidden", !view.you.spectating);
}

function DrawActiveRules(view: SessionView) {
    const list = $("#ActiveRuleList");
    const seen: Record<string, boolean> = {};
    let count = 0;
    for (const rule of houseRulesCatalog) {
        const state = view.houseRules[rule.id];
        if (!state?.on) continue;
        count++;
        const id = `ActiveRule_${rule.id}`;
        seen[id] = true;
        let row = list.FindChild(id);
        if (!row) {
            row = $.CreatePanel("Panel", list, id);
            row.AddClass("ActiveRule");
            loadSnippet(row, "LobbyActiveRule");
        }
        row.SwitchClass("rulecat", catClass(rule.category));
        childLabel(row, "RuleGlyph").text = rule.glyph;
        childLabel(row, "RuleName").text = rule.name;
        const value = childLabel(row, "RuleValue");
        value.SetHasClass("Hidden", !rule.value);
        if (rule.value) value.text = rule.value;
    }
    for (const row of list.Children()) {
        if (!seen[row.id]) row.DeleteAsync(0);
    }
    ($("#ActiveRuleCount") as LabelPanel).text = count === 1 ? "1 Active" : `${count.toFixed(0)} Active`;
    $("#ActiveRuleEmpty").SetHasClass("Hidden", count > 0);
}

function DrawShopChrome(view: SessionView) {
    const host = view.players.find(p => p.key === view.hostKey);
    const hostName = host?.name ?? "Host";
    const hostLine = view.youAreHost
        ? `★ Host: ${hostName} · Click a rule to toggle`
        : `★ Host: ${hostName} · House rules are read-only`;
    (ui("ShopHostLabel") as LabelPanel).text = hostLine;
    (ui("CatHostLabel") as LabelPanel).text = hostLine;
    const preset = housePresetLabel[view.housePreset] ?? "Custom";
    (ui("PresetLabel") as LabelPanel).text = `PRESET: ${preset.toUpperCase()}`;
    (ui("CatPresetLabel") as LabelPanel).text = preset.toUpperCase();
    ui("ResetButton").enabled = view.youAreHost;
    ui("PresetButton").enabled = view.youAreHost;
    ui("CatPresetButton").enabled = view.youAreHost;
}

function BuildShop() {
    FillAllTiles();
    shopBuilt = true;
}

function FillAllTiles() {
    for (const category of ["economy", "specials", "board"] as HouseRuleCategory[]) {
        for (const tier of [1, 2, 3, 4] as HouseRuleTier[]) {
            const grid = ui(`TierGrid_${category}_${tier}`);
            grid.RemoveAndDeleteChildren();
            for (const rule of rulesInCategory(category, tier)) CreateTile(grid, rule, `AllTile_${rule.id}`);
        }
    }
}

function CreateTile(parent: Panel, rule: HouseRuleDef, id: string): Panel {
    const tile = $.CreatePanel("Panel", parent, id);
    tile.AddClass("RuleTile");
    tile.AddClass(`Tier${rule.tier}`);
    tile.AddClass(catClass(rule.category));
    loadSnippet(tile, "LobbyRuleTile");
    childLabel(tile, "TileGlyph").text = rule.glyph;
    childLabel(tile, "TileName").text = rule.name;
    tile.SetPanelEvent("onmouseover", () => ShowRuleTooltip(rule.id, tile));
    tile.SetPanelEvent("onmouseout", () => HideRuleTooltip(tile));
    tile.SetPanelEvent("onactivate", () => ToggleRule(rule.id));
    return tile;
}

function RefreshShop(view: SessionView) {
    ui("CuriosityShop").SetHasClass("Hidden", shopHidden);
    ui("ShowShopButton").SetHasClass("Hidden", !shopHidden);

    const tabs: Record<ShopTab, string> = {
        all: "TabAll",
        economy: "TabEconomy", specials: "TabSpecials", board: "TabBoard",
    };
    for (const key of Object.keys(tabs) as ShopTab[]) {
        ui(tabs[key]).SetHasClass("Active", shopTab === key);
    }

    const category = shopTab === "economy" || shopTab === "specials" || shopTab === "board";
    ui("AllRulesView").SetHasClass("Hidden", shopTab !== "all");
    ui("CategoryView").SetHasClass("Hidden", !category);
    ui("ShopSheet").SetHasClass("SheetCat", category);
    ui("ShopSheet").SetHasClass("CatSpecialsSheet", shopTab === "specials");
    ui("ShopSheet").SetHasClass("CatBoardSheet", shopTab === "board");

    if (shopTab === "all") RefreshAllTiles(view);
    else if (shopTab === "economy" || shopTab === "specials" || shopTab === "board") RefreshCategory(view, shopTab);
}

function tileVisible(rule: HouseRuleDef): boolean {
    if (shopQuery !== "" && rule.name.toLowerCase().indexOf(shopQuery) === -1) return false;
    return true;
}

function paintTile(tile: Panel | null, rule: HouseRuleDef, view: SessionView) {
    if (!tile) return;
    const state = view.houseRules[rule.id] ?? { on: false, live: false };
    tile.SetHasClass("Equipped", state.on);
    tile.SetHasClass("Placeholder", !state.live);
    tile.SetHasClass("Hidden", shopTab === "all" && !tileVisible(rule));
    const value = tile.FindChildTraverse("TileValue") as LabelPanel | null;
    const check = tile.FindChildTraverse("TileCheck");
    if (value) {
        value.SetHasClass("Hidden", !rule.value);
        if (rule.value) value.text = rule.value;
    }
    check?.SetHasClass("Hidden", !state.on);
}

function RefreshAllTiles(view: SessionView) {
    for (const rule of houseRulesCatalog) paintTile(ui(`AllTile_${rule.id}`), rule, view);
}

function RefreshCategory(view: SessionView, category: HouseRuleCategory) {
    const titles: Record<HouseRuleCategory, { title: string; sub: string }> = {
        economy: { title: "MONOPOLIS\nMINT", sub: "HOUSE ECONOMY & BANKING" },
        specials: { title: "CURIO\nCABINET", sub: "HOUSE SPECIALS & SWINGS" },
        board: { title: "BOARD\nOFFICE", sub: "PACE, DICE & OPENING" },
    };
    const titleLines = titles[category].title.split("\n");
    (ui("CatMastTitle") as LabelPanel).text = titleLines[0] ?? "";
    (ui("CatMastTitle2") as LabelPanel).text = titleLines[1] ?? "";
    (ui("CatMastSub") as LabelPanel).text = titles[category].sub;
    if (categoryBuilt !== category) {
        for (const tier of [1, 2, 3, 4] as HouseRuleTier[]) {
            const grid = ui(`CatGrid_${tier}`);
            grid.RemoveAndDeleteChildren();
            for (const rule of rulesInCategory(category, tier)) CreateTile(grid, rule, `CatTile_${rule.id}`);
        }
        categoryBuilt = category;
    }
    for (const tier of [1, 2, 3, 4] as HouseRuleTier[]) {
        for (const rule of rulesInCategory(category, tier)) paintTile(ui(`CatTile_${rule.id}`), rule, view);
    }
}

function ShowRuleTooltip(id: string, tile: Panel) {
    tile.AddClass("Hovered");
    const view = latestLobbySession;
    const state = view?.houseRules[id] ?? { on: false, live: false };
    $.DispatchEvent(
        "UIShowCustomLayoutParametersTooltip",
        tile,
        "MonopolisHouseRuleTooltip",
        "file://{resources}/layout/{addon}/houserule.xml",
        `rule=${id}&on=${state.on ? 1 : 0}&live=${state.live ? 1 : 0}&host=${view?.youAreHost ? 1 : 0}`,
    );
}

function HideRuleTooltip(tile: Panel) {
    tile.RemoveClass("Hovered");
    $.DispatchEvent("UIHideCustomLayoutTooltip", tile, "MonopolisHouseRuleTooltip");
}

function ToggleRule(id: string) {
    const view = latestLobbySession;
    if (!view) return;
    const state = view.houseRules[id];
    if (!view.youAreHost || !state?.live) return;
    Modlock.press("house_rule", { id, on: !state.on });
}

Modlock.route("session", (view: SessionView | undefined) => {
    if (!view) return;
    latestLobbySession = view;
    lobbyRoot = $.GetContextPanel();
    DrawLobby(view);
});

function ToggleReady() {
    const ready = latestLobbySession?.you.ready ?? false;
    if (!ready && (!latestLobbySession?.you.hasHero || latestLobbySession.you.spectating)) return;
    if (!Modlock.press(ready ? "unready" : "ready")) {
        $.DispatchEvent("CitadelConCommand", ready ? "monopolis_unready" : "monopolis_ready");
    }
}

function ToggleSpectate() {
    if (latestLobbySession?.you.spectating) return;
    if (!Modlock.press("spectate")) {
        $.DispatchEvent("CitadelConCommand", "monopolis_spectate");
    }
}

function Unspectate() {
    if (!latestLobbySession?.you.spectating) return;
    if (latestLobbySession.you.phase !== "pregame") return;
    if (!Modlock.press("unspectate")) {
        $.DispatchEvent("CitadelConCommand", "monopolis_unspectate");
    }
}

function SelectShopTab(tab: string) {
    shopTab = tab as ShopTab;
    if (latestLobbySession) RefreshShop(latestLobbySession);
}

function OnShopSearch() {
    const search = $("#ShopSearch") as TextEntryPanel | null;
    shopQuery = (search?.text ?? "").toLowerCase();
    if (latestLobbySession) RefreshShop(latestLobbySession);
}

function CycleHousePreset() {
    const view = latestLobbySession;
    if (!view?.youAreHost) return;
    const order = ["classic", "speed", "strict"];
    const i = order.indexOf(view.housePreset);
    const next = order[(i + 1) % order.length];
    Modlock.press("house_preset", { name: next });
}

function ResetHouseRules() {
    if (!latestLobbySession?.youAreHost) return;
    Modlock.press("house_reset");
}

function ToggleShopHidden() {
    shopHidden = !shopHidden;
    if (latestLobbySession) RefreshShop(latestLobbySession);
}

// XML onactivate handlers look up these names on the layout context.
(globalThis as any).ToggleReady = ToggleReady;
(globalThis as any).ToggleSpectate = ToggleSpectate;
(globalThis as any).Unspectate = Unspectate;
(globalThis as any).SelectShopTab = SelectShopTab;
(globalThis as any).OnShopSearch = OnShopSearch;
(globalThis as any).CycleHousePreset = CycleHousePreset;
(globalThis as any).ResetHouseRules = ResetHouseRules;
(globalThis as any).ToggleShopHidden = ToggleShopHidden;
