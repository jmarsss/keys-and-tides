# Keys & Tides: what's left to do

Everything planned or talked about that is not in the game yet. Last updated Dec 24, 2026 (version 3.1).
Finished work is in the change log (`src/changelog.js`). The idea for the fishing game itself is in `GAME_IDEA.md`.

## Not finished yet

- [ ] **Full sharpness at 60 FPS on the Mac, all the time.** Since 3.1 the Mac runs at 56 to 60 FPS at full throttle (3.0: 31 to 47), but after half a minute or so it lowers the sharpness to get there.
  - Why: the MacBook Air has no fan, and its graphics chip gets about half as fast after some seconds of heavy work. New things have to be cheap enough for a warm chip, not a cool one.
  - Other apps count too. With the Claude window or an iPhone simulator busy on screen, the game got only 17% of the graphics chip and dropped to 12 FPS.
  - Next step: fewer triangles for the islands and the boat, and simpler paint on the boat.
- [ ] **Real recordings for everything besides the engine.** Rain, wind, beach waves, water against the boat, reel, cast and splashes have no sound yet. Free recordings are picked out; John has to say yes to downloading them.
- [ ] The Unreal version, with Unreal lighting (parked in `FishingGame/`)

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
