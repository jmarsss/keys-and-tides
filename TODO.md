# Keys & Tides: what's left to do

Everything planned or talked about that is not in the game yet. Last updated Dec 24, 2026 (version 2.8).
Finished work is in the change log (`src/changelog.js`). The idea for the fishing game itself is in `GAME_IDEA.md`.

## Not finished yet

- [ ] **Steady 60 FPS on the Mac, with rain on and off.** Not settled. On Dec 24 the same version (2.7) ran at a perfect 60 in one test and 33 to 41 a few minutes later, so something besides the new code changes the speed.
  - Tests with rain on ran between 30 and 53 FPS. Turning rain off, or hiding the drops, made little difference.
  - One frame takes about 15 ms at full sharpness, and the limit for 60 FPS is 16.7 ms, so there is little room to spare.
  - Next step: check whether the Mac is slowing down from heat, whether another app is using the graphics chip, and whether being plugged in changes it.
- [ ] **Finish checking the rain and wind.** Seen working from behind the boat, at the helm and in free cam. Still to check: dash cam, under water, night, sunset, the main menu, the highest engine power, and clicking the switch by hand.
- [ ] **Swirly lines on the water close to the camera**, noticed while testing the rain. Find out if the rain causes them or if they were there before.

## Next up

- [ ] **Strip the islands down to sand and rocks.** Take out all the trees, bushes, grass and other plants, the driftwood, seaweed, dock and hut.
- [ ] **Save where everything stood** before removing it, so new things can go back in the same spots.

## Later (wait for John's go-ahead)

- [ ] New trees, plants, dock and hut in the saved spots
- [ ] A player character
- [ ] Working the boat like in real life: put the key in, turn it, start the engine. The Mercury recording in `assets/sounds/source` has a real engine start at about 18 seconds
- [ ] Realistic sounds for everything else, from real recordings. Rain and wind have no sound yet
- [ ] Waves that act exactly like real ones, without cutting off suddenly. The barreling beach waves in 2.6 were a first step
- [ ] The fishing game: start with a small boat and a bad rod, catch fish, upgrade, build a fishing empire (`GAME_IDEA.md`)
  - [ ] Catching fish, with a hook that can stab the fish so it bleeds a little. The snapper's hook is already modeled but hidden
  - [ ] More realistic fish, the most common ones around the Keys first
  - [ ] Selling fish and buying upgrades
- [ ] The Unreal version, with Unreal lighting (parked in `FishingGame/`)

## Ideas mentioned, not decided

- Kayaks
- Lakes and other places besides the Keys
- Splashes and spray even closer to the reference video (Leo's game)
