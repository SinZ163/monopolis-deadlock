import { command, onFrame, findEntities, onStart, addBot, players, entityName, entityPosition, writeField, after, onWorld, precache, createEntity, Player, Vector, vector, handoff, handedOff } from 'modlock'
import { CPointClientUIWorldPanel } from "modlock/entities";
import { heroes } from 'modlock';
import { apply } from 'modlock/console';
import { drawHud } from "./hud";
import { GameMode, gameCommands } from './GameMode';
import { runDebugCommand } from './debug';
import { MonopolisProbe } from './tests/probe';
import { FreshMatchRun } from './tests/freshMatch';
import { session } from './session';
import { applyArgs, describeFlags, flag, FROM_COMMAND, setFlag, toolsEverEnabled } from './flags';

import "../src/common/common";
const { TilesObj } = globalThis.MonopolisCommon;

// Flags come from args after `--`, e.g. `modlock dev --watch modlock -- test` (see flags.ts).
// /flag overrides made at runtime are carried across hot reloads with handoff().
let flagOverrides: string[] = [];
function saveHandoff() {
  handoff(JSON.stringify({ flags: flagOverrides }));
}
let probe: MonopolisProbe | undefined;
onStart((args) => {
  // Bots can already hold the hideout hero. Without this, selectHero fails and the player never gets a camera.
  apply({ citadel_allow_duplicate_heroes: true });
  console.log("onStart args:", args);
  // `only=<text>` (probe runs) picks the scenarios whose name contains <text>; it is not a flag.
  const only = args.find(a => a.startsWith("only="))?.slice(5);
  applyArgs(args.filter(a => !a.startsWith("only=")));
  if (flag("runProbe")) probe = new MonopolisProbe(only);
  const handed = handedOff();
  if (handed) {
    const parsed = JSON.parse(handed) as { flags: string[], session?: string };
    flagOverrides = parsed.flags;
    for (const a of flagOverrides) setFlag(a, FROM_COMMAND); // same rules as /flag
    console.log(`flags after reload overrides: ${describeFlags()}`);
  }
});


onStart(() => {
    precache({
        resources: [
            "particles/{addon}/dest-ring.vpcf",
            "particles/{addon}/go-square.vpcf",
            "models/buildings_background/background_building01a.vmdl",
            "models/backdrop/buildings/backdrop_building_dock_hotel.vmdl"
        ]
    })
})


onWorld(() => {
  let entities = findEntities("point_clientui_world_panel")
  for (let entity of entities) {
    let name = entityName(entity) as Tiles;
    if (!name) continue;
    let worldpanel = new CPointClientUIWorldPanel(entity)
    let pos = entityPosition(entity)
    writeField(entity, "CBaseClientUIEntity", "m_DialogXMLName", "string", "file://{resources}/layout/{addon}/sinz_worldpanel.xml");
    if (TilesObj[name].type === "property") {
      worldpanel.inputAddCSSClass(TilesObj[name].category)
    }
  }

  const botCount = flag("bots");
  function ensureBots(attempt = 0) {
    const missing = botCount - players().filter(c => c.bot).length;
    for (let i = 0; i < missing; i++) {
      const hero = heroes[Math.floor(Math.random() * heroes.length)];
      const spawn = session.botSpawn();
      const bot = addBot({ name: hero.title, team: 3, hero: hero.id, position: spawn?.position ?? { x: 0, y: 0, z: 1 } });
      if (bot && spawn) session.reserveStand(bot, spawn.standSlot);
    }
    if (players().filter(c => c.bot).length < botCount && attempt < 10) {
      after(0.5, () => ensureBots(attempt + 1)); // old bots still leaving, try again shortly
      return;
    }
    if (flag("autoStart")) {
      after(3, () => start());
    }
  }
  ensureBots(0);
})

session.install();
onStart(() => {
  session.adoptExisting();
});


onFrame(frame => {
    lastFrameTime = frame.timeSeconds;
    session.frame(frame.timeSeconds);
    const live = session.live;
    if (live) {
        if (frame.movement.length) {
            live.OnMovement(frame.movement);
        }
        live.OnFrame(frame);
    }
    probe?.tick(live, frame.timeSeconds);
    if (live && live.status === "live") lastLiveMatchId = live.matchId;
    if (freshMatch) {
        const result = freshMatch.tick(frame.timeSeconds);
        if (result !== "waiting") {
            console.log(result === "clean" ? `FRESHMATCH clean: after match ${freshMatch.from}, new match ${session.live?.matchId} live` : `FRESHMATCH fail: ${result}`);
            freshMatch = undefined;
        }
    }
    drawHud();
});

/**
 * Game commands only reach the live match the sender has a seat in; spectators and podium players are ignored.
 * With the tools flag on, a spectator (or eliminated player) may still drive the live match they are watching.
 */
function inMatch(handler: (game: GameMode, player: Player, args: string) => void) {
  return (player: Player, args: string) => {
    let game = session.matchOf(player);
    if (!game && flag("tools")) {
      const watched = session.viewedGame(player);
      if (watched?.status === "live") game = watched;
    }
    if (game) handler(game, player, args);
  };
}

for (const [name, handler] of Object.entries(gameCommands)) {
  command(name, inMatch(handler));
}
command("monopolis_debug", (player, args) => {
  // Debug commands may target the live match from anywhere (tools flag is checked inside).
  const game = session.matchOf(player) ?? session.live;
  if (game) runDebugCommand(game.CreateDebugHost(), player, args);
});

// Lobby commands. The HUD sends these through Modlock.press (see hud.tsx); the console
// commands are the fallback and are handy from chat (/monopolis_ready).
let lastLiveMatchId = -1;
let lastFrameTime = 0;
let freshMatch: FreshMatchRun | undefined;
// Test tooling (tools flag): end the current match for real and start a new one through the lobby, the same
// sequence the probe runs for `freshMatch: true` scenarios. Logs FRESHMATCH clean|fail. Works with no live match.
command("monopolis_test_freshmatch", () => {
  if (!flag("tools")) return;
  freshMatch = new FreshMatchRun(lastFrameTime, lastLiveMatchId);
});
command("monopolis_leavepostgame", (player) => session.leavePostgame(player));
command("monopolis_ready", (player) => { session.setReady(player, true); saveHandoff(); });
command("monopolis_unready", (player) => { session.setReady(player, false); saveHandoff(); });

function start(player?: Player) {
  const why = session.startMatch(true);
  if (why) {
    console.log("start refused:", why);
    player?.chat(`Can't start: ${why}`);
  }
}

// /flag              -> list flags that differ from defaults
// /flag name[=value] -> set one (or a preset); works once tools has been on at some point this launch
// /flag no-<name>    -> turn a flag off, or the flags a preset sets itself (no-auction)
// /flag no-tools     -> temporarily turns tools off; /flag tools turns it back on. A launch without tools
//                       never gets /flag at all.
command("flag", (player, args) => {
  if (!toolsEverEnabled()) return;
  if (args === "") { player.chat(`flags: ${describeFlags()}`); return; }
  const { error, notes } = setFlag(args, FROM_COMMAND);
  if (error) { player.chat(error); return; }
  flagOverrides.push(args);
  saveHandoff();
  for (const note of notes) player.chat(note);
  player.chat(`flags: ${describeFlags()}`);
});

command('start', (player) => {
  player.chat('Hello from monopolis-deadlock!!');
  start(player);
});

