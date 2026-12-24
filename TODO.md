# Keys & Tides: what's left to do

Everything planned or talked about that is not in the game yet. Last updated Dec 24, 2026 (version 3.2).
Finished work is in the change log (`src/changelog.js`). The idea for the fishing game itself is in `GAME_IDEA.md`.

## Not finished yet

- [ ] **Steady 60 FPS on the Mac, with rain on and off.** Can only be checked on the Mac. On Dec 24 version 2.7 ran at a perfect 60 in one test and 33 to 41 a few minutes later, so something besides the code changes the speed.
  - On the Windows PC, 3.0 takes roughly 1 millisecond more per frame than 2.8 (the player, more fish and plants), so test this first.
  - Next step: check whether the Mac is slowing down from heat, whether another app is using the graphics chip, and whether being plugged in changes it.
- [ ] **Real recordings for everything besides the engine.** Rain, wind, beach waves, water against the boat, reel, cast and splashes have no sound yet. Nine free recordings are picked out and John said yes. Next step: he signs in at freesound.org in Chrome on the Windows PC, then they can be downloaded.
- [ ] The Unreal version, with Unreal lighting (parked in `FishingGame/`)

## Later, not now

- [ ] A better player: either realistic, or clearly cartoonish while everything else stays realistic. It does not have to be GTA level
- [ ] Pulling the string to start the skiff's motor, with a nice animation
- [ ] Nicer animations for the player in general

## Done in 3.2

- [x] Getting out of the boat and walking around
- [x] A 3D shop you go into, with zoomed-in previews and your own fish
- [x] Switching boats in Settings for Free Ride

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
