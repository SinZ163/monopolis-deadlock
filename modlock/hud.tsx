import { players, route, show, type Player } from "modlock";
import { session } from "./session";

/** Routes that carry a match's net tables; cleared while the player is in pregame. */
const MATCH_ROUTES = ["current_turn", "ui_state", "auction", "trade", "price_definition", "property_ownership", "player_state", "task_queue"] as const;
/** Player slots that currently hold match routes, so pregame clears them once rather than every frame. */
const hasMatchRoutes = new Set<number>();

export function drawHud() {
    for (const connection of players()) {
        const player = connection.player;
        // Each player sees the tables of the match the session maps them to: the live match
        // (ingame/spectating) or the finished one whose podium they are still on (postgame).
        // In pregame the match routes are removed (see below) and the HUD hides the match panels by phase.
        // The session view goes first, so the HUD switches phase (and clears a finished match when
        // going back to the lobby) before the new match's tables arrive, never after.
        route(player, "session", session.viewFor(player));
        const state = session.viewedGame(player)?.net.state;
        if (state) {
            hasMatchRoutes.add(player.slot);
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
            route(player, "price_definition", state.misc?.price_definition);

            route(player, "property_ownership", state.property_ownership);
        } else if (hasMatchRoutes.delete(player.slot)) {
            // Pregame: drop the last match's routes. modlock only re-sends a route whose value
            // changed, and the client's ResetMatchHud wiped what they drew; without this the next
            // match's identical values (e.g. current_turn {type:"postgame"} again under
            // autoGameEnd) would never be sent, leaving Phase_postgame with turnType "lobby".
            for (const name of MATCH_ROUTES) route(player, name, undefined);
        }
        show(player, <Hud />)
    }
}

/** Presses from hud.xml's script (Modlock.press). The server already knows which player sent each one. */
function onHudAction(player: Player, action: string, _payload: unknown) {
    switch (action) {
        case "leave_postgame": session.leavePostgame(player); break;
        case "ready": session.setReady(player, true); break;
        case "unready": session.setReady(player, false); break;
    }
}

function Hud() {
    return (
        <panel style={{width: "100%", height: "100%"}}>
            <layout src="hud.xml" onAction={onHudAction} />
        </panel>
    )
}
