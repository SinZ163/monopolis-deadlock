/// <reference path="../common/common.ts" />
// Lobby screen (lobby.xml), the Modlock layout shown in place of hud.xml while the player is in
// pregame (see modlock/hud.tsx). Reads the "session" route and presses ready / unready to its onAction.

const PHASE_LABEL: Record<SessionPhase, string> = {
    pregame: "In lobby",
    ingame: "Playing",
    spectating: "Watching",
    postgame: "Viewing results",
};

let latestLobbySession: SessionView | undefined;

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

Modlock.route("session", (view: SessionView | undefined) => {
    if (!view) return;
    latestLobbySession = view;
    DrawLobby(view);
});

/** Goes through Modlock.press (authenticated, only while this layout is shown); the console command is the fallback. */
function ToggleReady() {
    const ready = latestLobbySession?.you.ready ?? false;
    if (!ready && (!latestLobbySession?.you.hasHero || latestLobbySession.you.spectating)) return;
    if (!Modlock.press(ready ? "unready" : "ready")) {
        $.DispatchEvent("CitadelConCommand", ready ? "monopolis_unready" : "monopolis_ready");
    }
}
