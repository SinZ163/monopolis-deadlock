import { command, onFrame, findEntities, onStart, addBot, players, entityName, entityPosition, writeField, writeFieldList, fireInput, after, onWorld, precache, createEntity, Player, Vector, vector, handoff, handedOff, readField } from 'modlock'
import { CInfoOffscreenPanoramaTexture, CPointClientUIWorldPanel } from "modlock/entities";
import { heroes } from 'modlock';
import { apply } from 'modlock/console';
import { drawHud } from "./hud";
import { GameMode, gameCommands } from './GameMode';
import { runDebugCommand } from './debug';
import { MonopolisProbe } from './tests/probe';
import { FreshMatchRun } from './tests/freshMatch';
import { session } from './session';
import { applyArgs, describeFlags, flag, FROM_COMMAND, setFlag, toolsEverEnabled } from './flags';
import { FREE_PARKING_RESOURCES } from './freeParkingVisual';
import {
  addonResources,
  addonResourcesUnresolved,
  loadAddonResources,
  rememberAddonFromPath,
  type AddonResources,
} from './resources';

import "../src/common/common";
const { TilesObj } = globalThis.MonopolisCommon;

const WORLDPANEL_LAYOUT = "file://{resources}/layout/{addon}/sinz_worldpanel.xml";

// Flags + first-load addon resource paths survive hot reload via handoff().
let flagOverrides: string[] = [];
function saveHandoff() {
  handoff(JSON.stringify({ flags: flagOverrides, resources: addonResources() }));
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
    const parsed = JSON.parse(handed) as { flags?: string[]; resources?: Partial<AddonResources>; session?: string };
    flagOverrides = parsed.flags ?? [];
    for (const a of flagOverrides) setFlag(a, FROM_COMMAND); // same rules as /flag
    if (loadAddonResources(parsed.resources)) {
      console.log(`addon resources after reload: ${addonResources().tileCard125}`);
    }
    console.log(`flags after reload overrides: ${describeFlags()}`);
  }
});


onStart(() => {
    const res = addonResources();
    precache({
        resources: [
            res.destRing,
            res.goSquare,
            // Soul-orb cluster, breakable-drop beam/ring, and collect burst. Not item_xp.
            ...FREE_PARKING_RESOURCES,
            "models/buildings_background/background_building01a.vmdl",
            "models/backdrop/buildings/backdrop_building_dock_hotel.vmdl",
            res.tileCard125,
            res.tileCard200,
        ]
    })
})

const CORNER_TILES = new Set<Tiles>(["go", "jail", "freeparking", "gotojail"]);

/**
 * Spawn tile card props from pano_* corner pivots 
 * Card meshes are corner-pivoted (0,0→125×200 / 0,0→200×200) in the same
 * local space as the old world panels, so GameMode localToWorld offsets work
 */
function replaceTileCardProps(): Map<Tiles, number> {
  const pending: { name: Tiles; position: Vector; facing: { pitch: number; yaw: number; roll: number } }[] = [];
  for (const entity of findEntities("info_offscreen_panorama_texture")) {
    const raw = entityName(entity);
    if (!raw || !raw.startsWith("pano_")) continue;
    const name = raw.slice("pano_".length) as Tiles;
    if (!TilesObj[name]) continue;
    const place = entityPosition(entity);
    if (!place) continue;
    pending.push({ name, position: place.position, facing: place.facing });
  }

  const res = addonResources();
  const created = new Map<Tiles, number>();
  for (const tile of pending) {
    const corner = CORNER_TILES.has(tile.name);
    const model = corner ? res.tileCard200 : res.tileCard125;
    const handle = createEntity({
      designerName: "prop_dynamic",
      subclass: "",
      team: 0,
      position: {
        x: tile.position.x,
        y: tile.position.y,
        z: Math.max(tile.position.z, 0) + 0.5,
      },
      facing: { ...tile.facing, yaw: tile.facing.yaw, roll: 0 },
      keyValues: [
        { key: "targetname", value: { text: tile.name } },
        { key: "model", value: { text: model } },
        { key: "solid", value: { integer: 0 } },
      ],
    });
    if (handle !== undefined) created.set(tile.name, handle.entity);
  }

  // First map load: capture the expanded addon id so hot reloads keep using
  // the paths that were actually precached.
  if (addonResourcesUnresolved() && created.size > 0) {
    const sample = created.values().next().value as number;
    const modelName = readField(sample, "CModelState", "m_ModelName", "string");
    if (typeof modelName === "string" && rememberAddonFromPath(modelName)) {
      console.log(`addon resources captured: ${addonResources().tileCard125}`);
      saveHandoff();
    } else {
      console.log(`addon resources capture failed (model=${String(modelName)})`);
    }
  }
  return created;
}

/** Offscreen RT map: pano_<tile> drives prop_dynamic named <tile>. */
function wireOffscreenTiles(tileProps: Map<Tiles, number>): number {
  let n = 0;
  for (const entity of findEntities("info_offscreen_panorama_texture")) {
    const name = entityName(entity);
    if (!name || !name.startsWith("pano_")) continue;
    const tile = name.slice("pano_".length) as Tiles;
    if (!TilesObj[tile]) continue;
    writeField(entity, "CInfoOffscreenPanoramaTexture", "m_szLayoutFileName", "string", WORLDPANEL_LAYOUT);
    const target = tileProps.get(tile);
    if (target !== undefined) {
      writeFieldList(entity, "CInfoOffscreenPanoramaTexture", "m_TargetEntities", "handle", [target]);
    }
    const pano = new CInfoOffscreenPanoramaTexture(entity);
    pano.inputAddCSSClass(`Entity_${tile}`);
    if (TilesObj[tile].type === "property") {
      pano.inputAddCSSClass(TilesObj[tile].category);
    }
    n += 1;
  }
  return n;
}

/** Legacy world-panel map. */
function wireWorldPanels(): number {
  let n = 0;
  for (const entity of findEntities("point_clientui_world_panel")) {
    const name = entityName(entity) as Tiles;
    if (!name || !TilesObj[name]) continue;
    const worldpanel = new CPointClientUIWorldPanel(entity);
    writeField(entity, "CBaseClientUIEntity", "m_DialogXMLName", "string", WORLDPANEL_LAYOUT);
    if (TilesObj[name].type === "property") {
      worldpanel.inputAddCSSClass(TilesObj[name].category);
    }
    n += 1;
  }
  return n;
}

/**
 * Expand layout/{addon}/… through a string_t write/read, then remember the addon id.
 * Tries offscreen panos first, then legacy world panels (m_DialogXMLName).
 */
function captureAddonResources(): boolean {
  if (!addonResourcesUnresolved()) return true;
  const tryExpand = (entity: number, className: string, field: string): boolean => {
    writeField(entity, className, field, "string", WORLDPANEL_LAYOUT);
    const expanded = readField(entity, className, field, "string");
    if (typeof expanded === "string" && rememberAddonFromPath(expanded)) {
      console.log(`addon resources captured: ${addonResources().tileCard125}`);
      saveHandoff();
      return true;
    }
    return false;
  };
  for (const entity of findEntities("info_offscreen_panorama_texture")) {
    if (tryExpand(entity, "CInfoOffscreenPanoramaTexture", "m_szLayoutFileName")) return true;
  }
  for (const entity of findEntities("point_clientui_world_panel")) {
    if (tryExpand(entity, "CBaseClientUIEntity", "m_DialogXMLName")) return true;
  }
  return false;
}

onWorld(() => {
  captureAddonResources();
  const tileProps = replaceTileCardProps();
  const offscreen = wireOffscreenTiles(tileProps);
  const worldPanels = wireWorldPanels();
  console.log(`tile UI: models=${tileProps.size} offscreen=${offscreen} worldpanels=${worldPanels}`);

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

// Lobby commands. The panorama layouts send these through Modlock.press (see hud.tsx); the console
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
command("monopolis_spectate", (player) => { session.spectate(player); saveHandoff(); });
command("monopolis_unspectate", (player) => { void session.unspectate(player); saveHandoff(); });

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

