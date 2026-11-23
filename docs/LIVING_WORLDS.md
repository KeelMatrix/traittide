# Living Worlds field guide

Living Worlds opens on a still portrait of a generated habitat. It shows the actual positions of the founders, rocks and food at tick zero. The smaller biome illustrations identify the three habitat families.

Screenshots from the production app show the [meadow selector](images/meadow-preview.png), [a followed hare in wetlands](images/living-worlds.png) and the [drylands selector on a narrow screen](images/drylands-mobile.png).

## Choose a world and follow a life

The first visit draws one unsigned 32-bit seed using browser cryptographic randomness. Switching biomes keeps that seed. **New seed** draws another. **Advanced seed → Preview seed** accepts 0 through 4,294,967,295. The latest preview request wins. You can cancel or retry a failed generation while your active simulation continues in its existing playback state.

**Start this world** starts the previewed recipe and replaces the previous active run. Each beginner world measures 960 × 576 units and starts with 54 creatures, a request for six rocks and 64 food sites, and a population cap of 216. The drylands rule reduces those 64 sites to 26. Creature proportions and initial genomes follow the seeded recipe.

| Creature | What to watch |
| --- | --- |
| Hare, a forager | Individuals seek food, avoid threats and can pass eight behavioral parameters to offspring. |
| Badger, a cooperator | Seeks food, remembers local sources and can transfer surplus energy to a nearby ally. |
| Fox, a hunter | Pursues nearby prey and gains energy on a successful kill. |
| Beetle, a wanderer | Changes heading and eats food within reach. |

Select a creature on the map or choose **Inspect a creature**. **Next creature** cycles through the living population by keyboard or pointer. **Follow creature** keeps the selected life in view. Its field notes show the controller's current behavior and, when available, its most recent observed interaction. A foraging label means seeking a source. Berry marks record actual feeding. Linked rings indicate an energy transfer, short slashes a strike, a star a birth and a cross a death. Brief marks are sampled from recent events. The census counts all births and deaths.

**Pause** freezes the simulation. **Step** advances one fixed tick. **Speed** changes playback pacing. Camera movement, selection and the system reduced-motion setting affect presentation only. The illustrated roles distinguish creatures visually. Their markings do not encode genomes. Open **Lab** for individual genes, lineage histories, configurable controls or the paired-study notebook. Switching workspaces shares the same worker and active run.

## What the land changes

| Biome | Food | Travel |
| --- | --- | --- |
| Meadow | Most sites are drawn from fertile clusters. Fertile sites regenerate at 1.25 times the configured rate. | Broad connected ground with scattered rocks and some rough patches. |
| Drylands | Uses 40% of requested sites, rounded up. Food concentrates at oases and regenerates at 0.45 times the configured rate. | Extensive rough ground slows movement to 70% of normal speed. |
| Wetlands | Food favors fertile shoreline cells. Fertile sites regenerate at 1.25 times the configured rate. | Deep water blocks travel. One connected network of banks and crossings remains. Shallow ground slows movement to 55% of normal speed. |

The terrain under the creature at the beginning of a movement step determines its speed for that step. Collision is swept over the whole segment against deep water, rocks and the boundary. Controllers receive the current ground and eight short local passability probes. They can steer around a bank while looking for food. They have no world map or route planner. Creatures can still get caught on a bank, exhaust their reserves or die out. Water shapes where creatures can travel and where shore food grows. The model has no thirst, swimming, weather or landscape editing.

## Recipe, report and replay

Classic Lab recipes use configuration version 1. Generated recipes require version 2 and a `world.habitat` object containing generator `version: 1` and a `biome` of `meadow`, `drylands` or `wetlands`. Keeping the new configuration distinct lets a reader that only understands classic worlds reject it. The ordinary `world`, `resources`, `agents`, `simulation` and `controllers` fields still specify the experiment.

`hab1-…` identifies a generated habitat using its generator settings, seed, dimensions, relevant resource and obstacle settings, and actual terrain cells. A simulation result also fingerprints mutable resources, creatures, counters, PRNG state and other simulation state. Generated results record the habitat ID alongside the complete recipe. Result imports validate current engine and configured controller versions and check the generated identity. Engine 1.2.0 uses version 1.1.0 of the six built-in controllers.

**Export result** records evidence at a particular tick. A **recipe** generates the initial world. A **result** replays from that world through the recorded commands and horizon. Neither format restores a paused in-memory session. The single-run CLI uses the same simulation as the browser.

```sh
npm run headless -- --biome drylands --seed 0 --ticks 600 --output output/drylands.json
```

```sh
npm run headless -- --input output/drylands.json --output output/drylands-replayed.json
```

For a multi-seed mutation study, match the actual generated terrain, initial resources, rocks, ecology stream state, physical founders and founder genomes across conditions. Later trajectories can diverge.

```sh
npm run natural-selection -- --biome wetlands --seeds 0,42 --ticks 900 --output output/wetlands-study.json
```

```sh
npm run natural-selection -- --verify output/wetlands-study.json
```

## Generation and code map

The generator combines smooth regional and finer local fields. Meadow and drylands place clusters around seeded centers. Wetlands derives banks and a ford and retains the largest four-connected traversable component. Rock placement preserves center-to-center routes. Food placement checks clearance. Founders are placed within a clear path of an actual food site, and offspring within a clear path of their parent. Bounded trials fall back to the validated anchor. An impossible layout reports a generation error. Valid geometry provides an initial opportunity to feed and move. It does not guarantee survival.

Each dimension must be an integer from 240 to 2,400 world units. The grid uses at most 8,192 cells, with nominal 24-unit cells. Generated recipes accept at most 80 requested rocks, 1–1,000 requested food sites and 0–500 starting creatures. A rock that cannot be placed after 32 attempts is skipped. The preview reports the actual number of food sites.

| Responsibility | Location |
| --- | --- |
| Habitat recipe validation, fields, connectivity and water collision | `src/engine/Terrain.ts`, `src/experiments/config.ts` |
| Rocks, resources, spawns, regeneration, perception and movement | `src/engine/World.ts`, `src/agents/groundSteering.ts` |
| Beginner defaults and shared simulation | `src/experiments/livingWorld.ts`, `src/engine/Simulation.ts` |
| Preview ownership, active run and workspace switches | `src/useWorldPreview.ts`, `src/workers/WorldPreviewWorker.ts`, `src/App.tsx` |
| Artwork, camera and selected-creature field notes | `src/rendering/`, `src/components/LivingWorlds.tsx` |
| Snapshot transport and replay checks | `src/workers/SimulationWorker.ts`, `src/store.ts`, `src/experiments/ExperimentRunner.ts`, `src/experiments/NaturalSelection.ts` |

Terrain, rock placement and resource placement have separately derived random streams. Ecology and heritable genetics keep their own streams. Terrain decoration uses a stateless visual hash. The live worker sends immutable terrain once per world epoch. Recurring snapshots reference its identity and carry mutable state plus a bounded recent event list. A paused scene redraws when state, the camera, selection or viewport size changes.
