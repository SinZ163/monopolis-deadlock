import { command, onFrame, findEntities, onStart, addBot, players, entityName, entityPosition, writeField, after, onWorld, precache, createEntity, Player, Vector, vector, handoff, handedOff } from 'modlock'
import { CPointClientUIWorldPanel } from "modlock/entities";
import { heroes } from 'modlock';
import { drawHud } from "./hud";
import { GameMode } from './GameMode';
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
onStart((args) => {
  console.log("onStart args:", args);
  applyArgs(args);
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
    session.frame(frame.timeSeconds);
    const live = session.live;
    if (live) {
        if (frame.movement.length) {
            live.OnMovement(frame.movement);
        }
        live.OnFrame(frame);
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

command("monopolis_endturn", inMatch((game, player, args) => game.EndTurn(player, args)));
command("monopolis_requestdiceroll", inMatch((game, player, args) => game.RollDice(player, args)));
command("monopolis_requestpurchase", inMatch((game, player, args) => game.PurchaseProperty(player, args)));
command("monopolis_requestrenovation", inMatch((game, player, args) => game.ApplyRenovation(player, args)));
command("monopolis_requestpayrent", inMatch((game, player, args) => game.PayRent(player, args)));
command("monopolis_taskpay", inMatch((game, player, args) => game.PayQueueTask(player, args)));
command("monopolis_mortgagechoice", inMatch((game, player, args) => game.MortgageChoice(player, args)));
command("monopolis_usejailcard", inMatch((game, player, args) => game.UseJailCard(player, args)));
command("monopolis_requestauction", inMatch((game, player, args) => game.StartAuction(player, args)));
command("monopolis_requestcard", inMatch((game, player, args) => game.DrawCard(player, args)));
command("monopolis_acknowledgecard", inMatch((game, player, args) => game.AcknowledgeCard(player, args)));
command("monopolis_auctionbid", inMatch((game, player, args) => game.AuctionBid(player, args)));
command("monopolis_auctionwithdraw", inMatch((game, player, args) => game.AuctionWithdraw(player, args)));
command("monopolis_requestbankrupt", inMatch((game, player, args) => game.Bankrupt(player, args)));
command("monopolis_cancelbankrupt", inMatch((game, player, args) => game.CancelBankrupt(player, args)));
command("monopolis_requesttrade", inMatch((game, player, args) => game.StartTrade(player, args)));
command("monopolis_trade", inMatch((game, player, args) => game.TradeEvent(player, args)));
command("monopolis_debug", (player, args) => {
  // Debug commands may target the live match from anywhere (tools flag is checked inside).
  const game = session.matchOf(player) ?? session.live;
  game?.OnDebugCommand(player, args);
});

// Lobby commands. The HUD sends these through Modlock.press (see hud.tsx); the console
// commands are the fallback and are handy from chat (/monopolis_ready).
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

