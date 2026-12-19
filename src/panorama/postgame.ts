/// <reference path="../common/common.ts" />

let postgameTurn: PostGameTurnState | undefined;
let postgamePlayers: Record<PlayerID, PlayerState> | undefined;
let heroSceneRetry: ScheduleID | undefined;

/**
 * A freshly created CitadelHeroSpotlight builds its HeroScenePanel after this layout's script runs,
 * and resets the scene's hero while it initialises, so the routes' first render comes too early.
 * Keep re-applying the hero for a few seconds whenever it doesn't read back. The preview UI has no
 * CitadelHeroSpotlight at all, so it never finds one there.
 */
function setSpotlightHero(heroId: number, attempt = 0) {
    heroSceneRetry = undefined;
    const spotlight = $("#MVPHeroSpotlight");
    if (!spotlight || !spotlight.IsValid()) return;
    const heroPanel = spotlight.FindChildTraverse("HeroScenePanel") as CitadelHeroScenePanelNewPanel | null;
    if (heroPanel && heroPanel.heroid !== heroId) heroPanel.heroid = heroId;
    if (attempt < 50) heroSceneRetry = $.Schedule(0.1, () => setSpotlightHero(heroId, attempt + 1));
}

function renderPostgame() {
    if (!postgameTurn || !postgamePlayers) return;
    const winner = postgamePlayers[postgameTurn.pID];
    if (!winner) return;

    const spotlightContainer = $("#MVPHeroSpotlight");
    spotlightContainer.AddClass("ShowingHero");
    spotlightContainer.SwitchClass("hero", postgameTurn.winner_hero);
    if (heroSceneRetry !== undefined) $.CancelScheduled(heroSceneRetry);
    setSpotlightHero(winner.heroId);
    ($("#MVPHeroLogo") as CitadelHeroLogoPanel).heroid = winner.heroId;
}

Modlock.route("player_state", (state: Record<PlayerID, PlayerState> | undefined) => {
    if (!state) return;
    postgamePlayers = state;
    renderPostgame();
});

Modlock.route("current_turn", (turnState: TurnState | undefined) => {
    if (!turnState || turnState.type !== "postgame") return;
    postgameTurn = turnState;
    renderPostgame();
});

/** Goes through Modlock.press (authenticated, only while this layout is shown); the console command is the fallback. */
function LeavePostgame() {
    if (!Modlock.press("leave_postgame")) {
        $.DispatchEvent("CitadelConCommand", "monopolis_leavepostgame");
    }
}
