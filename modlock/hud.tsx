import { players, route, show, type Player } from "modlock";
import { session } from "./session";

export function drawHud() {
    for (const connection of players()) {
        const player = connection.player;
        const view = session.viewFor(player);
        // Each player sees the tables of the match the session maps them to: the live match
        // (ingame/spectating) or the finished one whose podium they are still on (postgame).
        // In pregame the board HUD is not shown at all, so each match loads a fresh hud.xml with
        // that match's tables already routed in the same frame.
        route(player, "session", view);
        const state = session.viewedGame(player)?.net.state;
        if (state) {
            // player_state first: the price_definition / property_ownership handlers read it to
            // build and colour each player's property tiles.
            route(player, "player_state", state.player_state && Object.fromEntries(
                Object.entries(state.player_state).map(([key, playerState]) => {
                    // Copy the connection without runtime-only/non-JSON fields.
                    const { player, steamId, ...connection } = playerState.connection;
                    return [key, { ...playerState, connection, steamId: steamId.toString() }];
                })
            ));
            route(player, "current_turn", state.misc?.current_turn);
            route(player, "ui_state", state.misc?.ui_state);
            route(player, "auction", state.misc?.auction);
            route(player, "trade", state.misc?.trade);
            route(player, "task_queue", state.misc?.task_queue);
            route(player, "free_parking", state.misc?.free_parking);
            route(player, "match_clock", state.misc?.match_clock);
            route(player, "price_definition", state.misc?.price_definition);
            route(player, "housing_market", state.misc?.housing_market);

            route(player, "property_ownership", state.property_ownership);
        }
        show(player, screenForPhase(view?.you.phase));
    }
}

function screenForPhase(phase: string | undefined) {
    switch (phase) {
        case "pregame": return <Lobby />;
        case "postgame": return <PostGame />;
        default: return <Hud />;
    }
}

/** Presses from postgame.xml's script (Modlock.press). The server already knows which player sent each one. */
function onPostGameAction(player: Player, action: string, _payload: unknown) {
    switch (action) {
        case "leave_postgame": session.leavePostgame(player); break;
    }
}

/** Presses from lobby.xml's script (Modlock.press). */
function onLobbyAction(player: Player, action: string, payload: unknown) {
    switch (action) {
        case "ready": session.setReady(player, true); break;
        case "unready": session.setReady(player, false); break;
        case "spectate": session.spectate(player); break;
        case "unspectate": void session.unspectate(player); break;
        case "house_rule": {
            const body = payload as { id?: string; on?: boolean } | undefined;
            if (body?.id) session.setLobbyHouseRule(player, body.id, !!body.on);
            break;
        }
        case "house_preset": {
            const body = payload as { name?: string } | undefined;
            if (body?.name) session.applyLobbyHousePreset(player, body.name);
            break;
        }
        case "house_reset": session.resetLobbyHouseRules(player); break;
    }
}

function Hud() {
    return (
        <panel style={{width: "100%", height: "100%"}}>
            <layout src="hud.xml" />
        </panel>
    )
}

function PostGame() {
    return (
        <panel style={{width: "100%", height: "100%"}}>
            <layout src="postgame.xml" onAction={onPostGameAction} />
        </panel>
    )
}

function Lobby() {
    return (
        <panel style={{width: "100%", height: "100%"}}>
            <layout src="lobby.xml" onAction={onLobbyAction} />
        </panel>
    )
}
