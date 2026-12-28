# monopolis-deadlock

## Maps
Included in the repo is hl_monopolis and hl_monopolis_offscreen. The former uses world panels, the later uses offscreen panorama binding to a model.

If updating the maps you'll need to copy/move `content/maps/<map>.vmap` into a CSDK12 content folder and compile it with [Source2MapCompiler](https://github.com/Angel-foxxo/Source2MapCompiler) using the CSDK12 bin_cs2 and then copy the resulting `<map>.vpk` to `modlock/maps/`.
If you use the Change Output functionality, incremental builds will not function as it moves the resulting output.

The auction portraits draw a scene map, not a map the match plays. Its source is `content/maps/buildings.vmap`, stored as binary DMX like the match maps. Compile that source in the CSDK content tree as `maps/scene-monopolis-deadlock/buildings.vmap`, so the archive holds `maps/scene-monopolis-deadlock/buildings.vmap_c`. Keep the filename `buildings`: a longer name that contains `monopolis` makes the compiler rewrite that substring in the embedded path. Copy the compiled `buildings.vpk` to `modlock/content/maps/buildings.vpk`. The build places it at `maps/scene-monopolis-deadlock/buildings.vpk`. The house and hotel props are the same stock models the board places: `models/backdrop/buildings/backdrop_building_dock_hotel.vmdl` and `models/buildings_background/background_building01a.vmdl`. The scene panels load `scene-monopolis-deadlock/buildings`.

## Panorama Typescript
Compile panorama side with `npm run build:panorama` or `npm run dev:panorama` for file watching

Compile the rest of the mod with `modlock build modlock` or `modlock dev --watch modlock`

## Tile card models

Sources live in `content/models/monopolis/` (`tile_card_125x200` / `tile_card_200x200` `.obj` + `.vmdl`). The OBJs are authored for Source2’s Y-up import remap so game local space is corner-pivoted `0..125×200` (edges) / `0..200×200` (corners).

Copy those into your modlock-tools `citadel_addons/monopolis/models/` tree (as `models/tile_card_*.obj` / `.vmdl`), then:

```powershell
$rc = "$env:USERPROFILE\modlock-tools\game\bin\win64\resourcecompiler.exe"
$game = "$env:USERPROFILE\modlock-tools\game\citadel"
$models = "$env:USERPROFILE\modlock-tools\content\citadel_addons\monopolis\models"
& $rc -game $game -fshallow -fnarrowwide -i "$models\tile_card_125x200.vmdl"
& $rc -game $game -fshallow -fnarrowwide -i "$models\tile_card_200x200.vmdl"
```

Copy the built `tile_card_*.vmdl_c` from `modlock-tools/game/citadel_addons/monopolis/models/` into `modlock/content/models/` (runtime loads `models/{addon}/tile_card_*.vmdl`).

## Tests

Everything runs headless in the modlock sandbox, so the game doesn't need to be running. You do need the compiled map in `modlock/maps/`, and for the HUD tests, Microsoft Edge.

| Command | What it checks | Time |
| --- | --- | --- |
| `npm run typecheck` | Both TypeScript projects (mod and Panorama) | ~3 s |
| `npm run test:unit` | The shared rules in `src/common/common.ts` (`resolveLanding`, `getDebt`, `allowedActions`), with no game | <1 s |
| `npm run test:probe` | Game logic: the mod's built-in probe (`modlock dev --sandbox modlock -- probe`) runs every scenario against the live match | ~20 s |
| `npm run test:ui` | The HUD: builds Panorama, runs the same scenarios through the sandbox and checks the HUD in the UI preview with playwright-core | ~40 s |
| `npm test` | All three test commands | ~1 min |

Each test prints one `PASS name` or `FAIL name: reason (expected vs got)` line, then a summary. The exit code is nonzero when anything fails. A failing HUD scenario saves one screenshot to `tests/.artifacts/ui/`. The full modlock logs are kept in `tests/.artifacts/*.log` (gitignored).

To run only the scenarios whose names contain some text, pass it after `--`, as in `npm run test:probe -- jail` or `npm run test:ui -- trade`.

The scenarios live in `modlock/tests/scenarios.ts`, which both the probe and the HUD runner read. Each one starts from `monopolis_debug reset`, which puts every title back with the bank and every player on GO with 1500, and makes it player 0's turn. A scenario is a list of console lines plus `expect` checks. An `expect` is a partial `monopolis_debug snapshot` (turn, landing, debt, caps, money, owners and so on) that has to match within a few seconds. A check can also carry a `ui` block: the HUD root classes that must or must not be there, the exact set of visible action buttons, and which of them are disabled. To add a test, add an entry to that table.

The tests find the modlock CLI in `$MODLOCK_BIN`, or else in the VS Code extension's newest copy, or else on `PATH`. The HUD preview uses port 4329; set `MONOPOLIS_PREVIEW_PORT` to change it.

`monopolis_debug` lives in `modlock/debug.ts`. It only works with the `tools` flag on and reaches the match through `GameMode.CreateDebugHost()`.
