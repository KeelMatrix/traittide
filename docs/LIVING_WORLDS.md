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

The terrain under the creature at the beginning of a movement step determines its speed for that step. Collision is swept over the whole segment against deep water, rocks and the boundary. Controllers receive the current ground and eight short local passability probes. They can steer around a bank while looking for food. A creature can still get caught on a bank, exhaust its reserves or die out.

## Shape a habitat

1. Choose **Edit habitat**. The palette appears when the simulation pauses at a tick boundary. Select **Deep water** and drag over an empty patch. Release to apply the stroke. Use **Shallow crossing** to cut a walkable ford through the pond.
2. Select **Plant food** and put a food site beside the crossing. Plants start full, lose energy when eaten and refill under the active regrowth rule. **Food regrowth** changes that rule for the world. Removing the last plant leaves creatures with their remaining energy reserves.
3. Select **Introduce creature**, choose a species and place it on clear ground. The census counts introductions separately from births. Choose **Inspect** to select a creature or **Pan** to move the view. The cell readout reports the observed ground, creatures and food around the brush.
4. **Resume** advances the ecosystem. Watch creatures approach food or change direction near water and rocks. Give the habitat a **World name** and choose **Save world**. To capture a specific tick, pause before saving.

**Dry ground** restores walkable grass. **Place rock** adds a solid obstacle. Erase plants and rocks with their removal tools. A square brush covers 1 × 1, 3 × 3 or 5 × 5 cells. Each stroke can cover up to 64 distinct cells. Out-of-bounds brush edges clip at the world boundary. A placement that would trap a creature or food site rejects the whole stroke and gives a reason. Use a smaller brush or choose another patch.

**Mark sanctuary** creates a sandbox management rule. Hunters cannot target or strike prey inside the marked cells. Prey can still starve, age, reproduce and compete for food. The map outlines the protected area. **Erase sanctuary** removes the rule from the chosen cells.

With the map focused, use the arrow keys to move the brush and Enter to apply. Escape cancels a stroke, or finishes editing if no stroke is pending. **Undo** and **Redo** restore complete edits, including introduced creatures and their random draws. The paused session keeps up to eight steps within a combined 16 million UTF-16 code units. Finishing the edit session, stepping or resuming closes that history.

## Save and continue in My Worlds

**Save world** captures the active tick. Check for **Saved in this browser** after the write finishes. If the world keeps running, the next tick creates unsaved changes. **Export world** downloads the current checkpoint, including changes in memory. When storage fails or fills, keep the tab open and export before closing it.

After reopening the app, expand **My Worlds** and choose **Continue** on a card. The habitat opens paused at the saved tick. Time spent with the app closed advances zero simulation ticks. **Start this world** on the biome selector begins a fresh seeded world.

Each card shows the saved tick and population. **Rename** changes the library name. **Duplicate** creates an independent copy of the saved state. **Export** on a library card downloads the stored checkpoint. **Import world** reads a checkpoint file. **Delete** asks for confirmation before removing the library entry.

The library uses IndexedDB on the current browser origin. Changing browser profile, protocol, host or port opens a different library. Clearing site data removes local saves. For transfer or backup, keep an exported checkpoint file. Writes check the stored revision, so a competing tab can report a conflict. Export the in-memory version before opening the newer stored copy.

| Limit | Value |
| --- | --- |
| Library | 8 worlds and 48 MiB combined |
| Checkpoint or checkpoint import | 16 MiB of UTF-8 JSON |
| Display name | 1–80 characters |
| Habitat terrain and fixtures | 8,192 cells, 80 rocks, 1,000 active food plants |
| Creatures | Configured cap up to 10,000 living creatures (216 for beginner worlds), 4,096 lifetime introductions |
| Observations | Configured metric history (up to 5,000 samples), up to 96 recent visual events |
| Intervention record | 10,000 ordered commands |
| World lifetime | 10,000,000 ticks. Playback pauses at the limit and the world remains available for export. |

## Recipe, report and replay

Classic Lab recipes use configuration version 1. Generated recipes require version 2 and a `world.habitat` object containing generator `version: 1` and a `biome` of `meadow`, `drylands` or `wetlands`. Keeping the new configuration distinct lets a reader that only understands classic worlds reject it. The ordinary `world`, `resources`, `agents`, `simulation` and `controllers` fields still specify the experiment.

`hab1-…` identifies the generated starting habitat using its generator settings, seed, dimensions, relevant resource and obstacle settings, and initial terrain cells. Editing keeps this origin identity. A simulation result also fingerprints mutable resources, creatures, counters, PRNG state and other simulation state. Generated results record the habitat ID alongside the complete recipe. Result imports validate current engine and configured controller versions and check the generated identity.

| Artifact | How to use it |
| --- | --- |
| World recipe | Generate the tick-zero world from its seed and initial configuration. |
| World checkpoint | Continue the living population directly, with both random streams, current terrain, inherited traits, decision caches and observations. |
| Experiment result | Inspect recorded measurements or recompute them from the recipe, the ordered interventions and the tick horizon. A matching fingerprint alone cannot authenticate the measurements. |

Use **Export world** for a resumable checkpoint and **Export result** for research evidence. Checkpoint version 1 requires engine 1.3.0 and the recorded controller versions. The personal library stores display names separately and uses the filename to name an imported copy. The headless CLI can advance a browser checkpoint by up to 100,000 additional ticks using the same engine. Supply a new output filename.

```sh
npm run headless -- --checkpoint my-world.json --ticks 300 --output continued.json
```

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
| Map input, brush preview, tool palette | `src/components/habitatMapInput.ts`, `src/rendering/HabitatBrush.ts`, `src/components/HabitatCreator.tsx` |
| Validated habitat transactions and edit history | `src/engine/HabitatEdit.ts`, `src/engine/HabitatHistory.ts` |
| Resumable state and library storage | `src/engine/Checkpoint.ts`, `src/engine/Simulation.ts`, `src/experiments/worldLibrary.ts` |
| Snapshot transport and replay checks | `src/workers/SimulationWorker.ts`, `src/store.ts`, `src/experiments/ExperimentRunner.ts`, `src/experiments/NaturalSelection.ts` |

Terrain, rock placement and resource placement have separately derived random streams. Ecology and heritable genetics keep their own streams. Terrain decoration uses a stateless visual hash. The live worker sends the terrain when the world or terrain revision changes. The renderer caches the painted terrain and draws plants, rocks and creatures from the latest snapshot. Brush previews use the same camera transform as creature selection. Input and state changes invalidate the paused scene on demand.

See the [Habitat Creator verification report](HABITAT_CREATOR_VALIDATION.md) for the production journey and cross-platform continuation checks.
