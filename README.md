# Keys & Tides (Water Physics)

Built in three.js first, so it plays in a browser on the Mac. The Unreal version comes later (see the bottom).

Start it with `python3 serve.py`, then open http://localhost:8123 (needs internet: three.js loads from a CDN).

Go Fishing on the main menu is the game: start with a skiff and $20, catch fish, sell them at the dock, buy better gear. Free Ride is the big motorboat with everything unlocked.

Controls: K start or stop the engine, E rod, Space cast, set the hook and reel, A/D pull the rod during a fight, X let a fish go, Q get out and walk or get back in, T shop (at the dock or its door), W/S throttle and reverse, A/D steer, drag to look, scroll to zoom, C helm view, V dash cam, F free cam (W/A/S/D fly, E up, Q down, Shift faster, scroll changes speed; it can go underwater), R reset, G spawn fish (Free Ride), H fish finder, 1-6 water conditions, Tab show or hide the controls list, Esc main menu. The three-line button (top left) has time of day, bloom, water type (Keys, Inshore, Deep blue), a Rain and wind switch, engine power, an Underwater camera switch (lets the normal boat camera go under too), a Show FPS switch and a Main menu button. The game starts at full Retina sharpness; if frames come late it first softens only the water, then the whole picture, never below 70%, to protect 60 fps and raises it again when the Mac is free (`sharpness` in `src/main.js`). Best in Chrome; Safari runs it slowly.

The plan for the fishing game itself is in `GAME_IDEA.md`. What still needs to be done is in `TODO.md`.

Dash cam (view, camera look and time stamp): `src/dashcam.js`.

Change log and version number: `src/changelog.js` (add new versions at the top).

Main menu: `src/menu.js` draws the cartoon logo and the weathered wood signs; `src/main.js` steers the boat round a circle behind it (`CIRCLE`, `autopilot`) and drifts the camera with the mouse.

| File | What it does |
|---|---|
| `src/ocean.js` | Wind waves (FFT). Edit `SEA_STATES` to change wind speed (m/s) and fetch (m of open water) |
| `src/wake.js` | The boat's own waves and foam. Foam fade times are the `exp(-uDt/...)` lines |
| `src/boat.js` | Hull forces, engine, steering. Impact splash is `slam` (`SLAM` = slowest hit that splashes). Mass, balance point and thrust are near the top and in `step`. `tune` = how gently the wheel eases back at speed (`slow`, `soft`), how hard the hull grips sideways (`grip`) and resists spinning (`damp`) |
| `src/engine.js` | Engine sound: real outboard recordings blended by revs, load and propeller depth, then placed by distance, direction and under water. The revs and dial readings come from `engine` in `boat.js` |
| `tools/make_engine_loops.py` | Cuts the recordings in `assets/sounds/source` into seamless loops at a known engine speed. All are Creative Commons 0 from freesound.org: 334173 (abricenop), 454201 and 637744 (kyles) |
| `src/ambience.js` | All other sounds: rain, wind, beach, hull, reel, cast and splashes, and how loud each one is |
| `tools/make_game_sounds.py` | Cuts those sounds out of long recordings with Blender. All are Creative Commons 0 from freesound.org: rain 572429 (TRP), wind 876000 (SignatureSoundsOrg), beach 352356 (Alex_hears_things), hull 480838 (craigsmith), reel 118973 (esperri), splash 507091, drag 563556 and cast 529665 (paulprit), plop 853279 (el_boss) |
| `src/fishing.js` | Casting, bites, setting the hook, the fight (tension, drag, stamina), blood, landing, and the rod and reel |
| `src/career.js` | Money, gear and prices (`GEAR`), crews, your shop, and saving |
| `src/shop.js` | The 3D shop: camera spots (`SPOTS`), previews, your fish on ice, the map, and the cards |
| `src/walk.js` | Getting out of the boat, walking and running, and what you bump into |
| `tools/make_shop.py` | Builds the shop and everything for sale in Blender and bakes its light, by day and after dark (about a minute and a half). Overwrites `assets/shop.blend`, `shop.glb` and its pictures |
| `src/species.js` | The kinds of fish (`KINDS`: size, weight, price, depth, bite, strength) |
| `src/fish.js` | How fish swim, school and are drawn |
| `src/angler.js` | The player: poses, and hands that reach for things |
| `tools/make_skiff.py`, `tools/make_angler.py`, `tools/make_species.py` | Build the skiff, the player and the pictures of the new fish |
| `tools/shrink_glb.py` | Makes a `.glb` smaller. `make_shoreline.py` runs it by itself |
| `assets/plant-spots.json` | Where every plant, the dock and the hut stand |
| `src/water.js` | How the water looks: colour, sandy bottom, seagrass, foam. Edit `WATERS` for new places |
| `src/shore.js` | The islands: height map (`KEY`, `ISLETS`: x, z, radius, kind 0 mangrove / 1 sand cay / 2 half and half, stretch, turn), beach, planting, dock, thatched hut, shadows, and the waves that break on the beach (`SURF_H`, `PER`). `depthAt` = how deep the water is: flats, sandbars, channels, reef line, drop-off |
| `src/breakers.js` | The barreling part of big waves on the beach: the thrown lip (`LIP`), the crash and its splashes. Which waves break is decided by `plunge` in `src/shore.js` |
| `src/bubbles.js` | Propeller bubbles under water: blade-tip spirals, exhaust, milky jet. Amounts are the `n(...)` lines in `emit` |
| `src/spray.js` | Drops, mist and torn sheets of water, lit by the sun and carried by the wind. How much is thrown is decided in `boat.js` (`throwSpray`, `slam`, `burst`) |
| `src/sky.js` | Sky, sun and clouds |
| `src/weather.js` | Rain and wind: clouds, drops, splashes, gusts, wet boat. `DROPS` and `HITS` set how much rain; the rings on the water are `ring` in `src/water.js` |
| `tools/make_spray.py` | Makes the puffs and torn sheets in `assets/spray.png` with Blender |
| `tools/make_web_textures.py` | Packs `foam.png` and `seabed.png` for the browser |
| `tools/make_sand.py` | Makes `sand.png`: sand grains, trampled beach, ripples, seaweed and shells |
| `tools/make_foliage.py` | Models real leaves in Blender and photographs them into `assets/foliage.png` and `foliage_n.png` (about 30 s) |
| `tools/make_dock_wood.py` | Paints the dock's wood: `assets/dock_wood.jpg` and `dock_wood_n.jpg` (a few seconds) |
| `tools/make_dock.py` | Builds the dock in Blender. Overwrites `assets/dock.blend` and `dock.glb`. Its sizes are also in `DOCK` in `src/shore.js` |
| `tools/sign_fonts.py` | The lettering for every sign and label. Used by the scripts above, with fonts for Mac and Windows |
| `tools/make_shoreline.py` | Builds palms, mangroves, sea grape, sea oats, bushes, rocks and hut in Blender, with simpler versions for far away. Overwrites `assets/shoreline.blend` and `.glb` |
| `assets/snapper.blend` | The mangrove snapper to edit in Blender, with its hook, blood and movements. Its pictures are in `assets/snapper/`, so keep the two together. The game itself uses `assets/snapper.glb` |
| `tools/make_motorboat.py` | Builds the boat in Blender. This overwrites `assets/motorboat.blend` and `.glb`. The small parts, wiring and surface pictures are in `tools/boat_detail.py`, which it runs by itself |

A new boat needs a `HullCollider` mesh (closed, low-poly hull), a `WaterMask` lid, and `Outboard` / `Propeller` / `SteeringWheel` objects, with the bow along +Y in Blender. Material names matter: `Boat.detail` hides small and inside parts in the mirror and underwater passes by name.

## Unreal version (parked)

- Play: double-click `Play Fishing Game.command` (Esc quits), or open `FishingGame/FishingGame.uproject` and press Play.
- Controls: W/S throttle, A/D steer, mouse look, scroll zoom, C helm view, R reset, 1-4 water (glassy to rough), -/= engine power, L best lighting (slower).
- `FishingGame/Source/FishingGame/`: `WaterSim` (waves, wake, foam), `WaterThreads` (its own CPU threads), `WaterActor` (drawing, spray), `BoatPawn` (hull physics, controls, camera).
- `tools/export_unreal.py` exports the Blender boat; `FishingGame/Scripts/setup_project.py` rebuilds the imported assets, materials and Lake level.
