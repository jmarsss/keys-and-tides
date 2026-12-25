# Keys & Tides: what's left to do

Everything planned or talked about that is not in the game yet. Last updated Dec 25, 2026 (version 3.7).
Finished work is in the change log (`src/changelog.js`). The idea for the fishing game itself is in `GAME_IDEA.md`.

## Not finished yet

- [ ] The Unreal version, with Unreal lighting (parked in `FishingGame/`)

## Later, not now

- [ ] A better player: either realistic, or clearly cartoonish while everything else stays realistic. It does not have to be GTA level
- [ ] Pulling the string to start the skiff's motor, with a nice animation
- [ ] Nicer animations for the player in general

## Good to know about speed on the Mac

- The MacBook Air has no fan, and its graphics chip gets about half as fast after some seconds of heavy work. New things have to be cheap enough for a warm chip.
- The processor matters just as much: before 3.4 it needed about 17 milliseconds per picture, and 60 FPS allows 16.7. Lowering the sharpness does not help with that.
- Other apps count too. With the Claude window or an iPhone simulator busy on screen, the game once got only 17% of the graphics chip.
- If it ever gets too slow again: fewer triangles and simpler paint for the boat come next.

## Done in 3.7

- [x] The Mac version (3.6) and the Windows version (3.3) combined into one
- [x] Real recordings for rain, wind, beach waves, water against the boat, reel, cast and splashes (made on Windows)
- [x] Evening light in the shop (made on Windows)

## Done in 3.6

- [x] A fitting font for every sign and label

## Done in 3.5

- [x] A shorter, more realistic dock with better wood

## Done in 3.4

- [x] Full sharpness at 60 FPS on the Mac

## Done in 3.3

- [x] Windows 3.2 (walking and the 3D shop) brought to the Mac, together with the speed work from 3.1

## Done in 3.2

- [x] Getting out of the boat and walking around
- [x] A 3D shop you go into, with zoomed-in previews and your own fish
- [x] Switching boats in Settings for Free Ride

## Done in 3.1

- [x] Mac version updated with everything from Windows 3.0, and made much faster

## Done in 3.0

- [x] Rain and wind checked: dash cam, under water, night, sunset, main menu, highest engine power, and the switch
- [x] Swirly lines on the water close to the camera
- [x] Islands stripped to sand and rocks (add `?bare` to the address), with every spot saved in `assets/plant-spots.json`
- [x] New trees, plants, dock and hut in the saved spots
- [x] A player character
- [x] Starting the boat with the key
- [x] Beach waves that wash out instead of cutting off
- [x] The fishing game: skiff and bad rod, hook and blood, five kinds of fish, selling, upgrades, crews and your own shop

## Ideas mentioned, not decided

- Kayaks
- Lakes and other places besides the Keys
- Splashes and spray even closer to the reference video (Leo's game)
