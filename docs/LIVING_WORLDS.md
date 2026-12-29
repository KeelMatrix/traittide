# Living Worlds field guide

Start a generated habitat in **Living Worlds**. Its preview shows the actual positions of the founders, rocks and food at tick zero. The smaller biome illustrations identify the three habitat families. **Investigate Pip** opens a [fixed pair of replays](THE_EIGHTH_ANIMAL.md). **Paired study** opens the [mutation workbench](STUDIES.md) with its own configuration.

![The Wetlands habitat at tick 292 with the northwest dry spell in recovery and 45 creatures alive](images/wetlands.png)

This production capture uses Wetlands, seed 24, the default mixed community and seasonal conditions. At tick 292 the census shows 54 founders plus two births minus 11 deaths. Reproduce the same boundary with the command below.

```sh
npm run headless -- --biome wetlands --seed 24 --ticks 292 --output output/wetlands.json
```

## Choose a world and follow a life

The first visit draws one unsigned 32-bit seed using browser cryptographic randomness. Switching biomes keeps that seed. **New seed** draws another. **Advanced seed → Preview seed** accepts 0 through 4,294,967,295. The latest preview request wins. You can cancel or retry a failed generation while your active simulation continues in its existing playback state.

**Start this world** starts the previewed recipe and replaces the previous active run. The default mixed community measures 960 × 576 units, starts with 54 creatures, requests six rocks and 64 food sites, and has a population cap of 216. The drylands rule reduces those 64 sites to 26. Under **Environment settings**, **Family grove** starts with 30 creatures including one hunter, faster baseline regrowth, and a population cap of 120. **Constant conditions** disables seasons and regional events for a control run.

| Creature | What to watch |
| --- | --- |
| Hare, a forager | Individuals seek food, avoid threats and can pass eight behavioral parameters to offspring. |
| Badger, a cooperator | Seeks food, remembers local sources and can transfer surplus energy to a nearby ally. |
| Fox, a hunter | Pursues nearby prey and gains energy on a successful kill. |
| Beetle, a wanderer | Changes heading and eats food within reach. |

Select a creature on the map or choose **Inspect a creature**. **Next creature** cycles through the living population by keyboard or pointer. **Follow creature** keeps the selected life in view. Its field notes show the controller's current behavior and, when available, its most recent observed interaction. A foraging label means seeking a source. Berry marks record actual feeding. Linked rings indicate an energy transfer, short slashes a strike, a star a birth and a cross a death. Brief marks are sampled from recent events. The census counts all births and deaths.

**Pause** freezes the simulation. **Step** advances one fixed tick. **Speed** changes playback pacing. Camera movement, selection and the system reduced-motion setting affect presentation only. The illustrated roles distinguish creatures visually. Their markings do not encode genomes. Open **Lab** for individual genes, lineage histories, configurable controls or the paired-study notebook. Switching workspaces shares the same worker and active run.

### Keep a field journal

1. **Inspect a creature** selects a living hare when one is available. Enter a **Creature name** and choose **Bookmark creature**. The short description of its flank spots matches the portrait and map. The spots derive from its stable ID and carry no inherited information.
2. Choose **Inspect family** for a heritable hare. Name and bookmark the family. Its record counts all natural births, deaths, living members and living descendants. **Living family member** lists living relatives. **Inspect family member** explicitly selects one. The ancestry line follows the recorded parent of each individual and stops at the first unavailable link.
3. Resume. Each 360-tick cycle starts with growth. Scarcity and a local dry spell begin at offset 120. The dry spell peaks at 150. Both season and affected quadrant begin recovering at 240. Local dry pressure ends at 300. **Inspect local conditions** shows a nearby plant, its actual reserve, the configured base rate and each multiplier.
4. Choose a tick in **World chronicle**. Each entry comes from a recorded action, boundary or count. **Show recorded location** marks that measured point on the present landscape. **Inspect living participant** selects the same ID if it survives. The **Chronicle subject** selector filters to the selected creature or family. **Older** and **Newer** page through retained details.
5. Try a local intervention with **Edit habitat** and compare plant reserves as ticks pass. If the followed creature dies, its field notes show the recorded cause while retained. Choose a survivor from the family record to follow it. **Save world** preserves the population, tracked histories and personal journal.

Chronicle entries distinguish initial presence, introductions and natural births. Feeding and sharing milestones count interactions. A redistribution entry compares regional counts 120 ticks apart, requiring at least three additional creatures and an increase of at least 15 percentage points in population share. Movement, births, deaths and introductions can all change that share. Family survival entries compare living counts at scarcity and recovery. Gene differences shown in Lab describe measured differences. Neither observation establishes a cause or a beneficial adaptation. [Chronicle and family records](CREATURE_STORIES.md)

## What the land changes

| Biome | Food | Travel |
| --- | --- | --- |
| Meadow | Most sites are drawn from fertile clusters. Fertile sites regenerate at 1.25 times the configured rate. | Broad connected ground with scattered rocks and some rough patches. |
| Drylands | Uses 40% of requested sites, rounded up. Food concentrates at oases and regenerates at 0.45 times the configured rate. | Extensive rough ground slows movement to 70% of normal speed. |
| Wetlands | Food favors fertile shoreline cells. Fertile sites regenerate at 1.25 times the configured rate. | Deep water blocks travel. One connected network of banks and crossings remains. Shallow ground slows movement to 55% of normal speed. |

The terrain under the creature at the beginning of a movement step determines its speed for that step. Collision is swept over the whole segment against deep water, rocks and the boundary. Controllers receive the current ground and eight short local passability probes. They can steer around a bank while looking for food. A creature can still get caught on a bank, exhaust its reserves or die out.

Potential regrowth at each plant is the configured base rate multiplied by the biome and ground factor, the region's seasonal factor and its local-event factor. Refilling stops at capacity. Drylands has greater seasonal variation than wetlands, where fertile shorelines can also refill faster. Current exposure varies between quadrants. The shaded quarter and seasonal readout show a dry spell's onset, peak and recovery. Controllers sense only their immediate surroundings. The environment schedule uses a separate seeded stream and advances on simulation ticks. [Model, bounds and multi-seed measurements](ENVIRONMENT.md)

## Shape a habitat

1. Choose **Edit habitat**. The palette appears when the simulation pauses at a tick boundary. Select **Deep water** and drag over an empty patch. Release to apply the stroke. Use **Shallow crossing** to cut a walkable ford through the pond.
2. Select **Plant food** and put a food site beside the crossing. Plants start full, lose energy when eaten and refill under the active regrowth rule. **Food regrowth** changes that rule for the world. Removing the last plant leaves creatures with their remaining energy reserves.
3. Select **Introduce creature**, choose a species and place it on clear ground. The census counts introductions separately from births. Choose **Inspect** to select a creature or **Pan** to move the view. The cell readout reports the observed ground, creatures and food around the brush.
4. **Resume** advances the ecosystem. Watch creatures approach food or change direction near water and rocks. Give the habitat a **World name** and choose **Save world**. To capture a specific tick, pause before saving.

**Dry ground** restores walkable grass. **Place rock** adds a solid obstacle. Erase plants and rocks with their removal tools. A square brush covers 1 × 1, 3 × 3 or 5 × 5 cells. Each stroke can cover up to 64 distinct cells. Out-of-bounds brush edges clip at the world boundary. A placement that would trap a creature or food site rejects the whole stroke and gives a reason. Use a smaller brush or choose another patch.

**Mark sanctuary** creates a sandbox management rule. Hunters cannot target or strike prey inside the marked cells. Prey can still starve, age, reproduce and compete for food. The map outlines the protected area. **Erase sanctuary** removes the rule from the chosen cells.

With the map focused, use the arrow keys to move the brush and Enter to apply. Escape cancels a stroke, or finishes editing if no stroke is pending. **Undo** and **Redo** restore complete edits, including introduced creatures and their random draws. The paused session keeps up to eight steps within a combined 16 million UTF-16 code units. Finishing the edit session, stepping or resuming closes that history.

## Save and continue in My Worlds

**Save world** captures the active tick and personal observation journal. Check for **Saved in this browser** after the write finishes. If the world keeps running, the next tick creates unsaved changes. **Export world** downloads the checkpoint and journal, including changes in memory. When storage fails or fills, keep the tab open and export before closing it.

After reopening the app, choose the named habitat under **Continue your world**. Its card shows the saved population, season and selected bookmark when named. **My Worlds** also lists every saved habitat. The habitat opens paused at the saved tick. Time spent with the app closed advances zero simulation ticks. **Start this world** on the biome selector begins a fresh seeded world.

Open **Save details** on a My Worlds card to see its saved tick and revision. **Rename** changes the library name. **Duplicate** creates an independent copy of the saved state and journal. **Export** on a library card downloads the stored personal world. **Import world** reads that portable file with its display name, creature and family bookmarks and selection. **Delete** asks for confirmation before removing the library entry.

The library uses IndexedDB on the current browser origin. Changing browser profile, protocol, host or port opens a different library. Clearing site data removes local saves. For transfer or backup, keep an exported checkpoint file. Writes check the stored revision, so a competing tab can report a conflict. Export the in-memory version before opening the newer stored copy.

| Limit | Value |
| --- | --- |
| Library | 8 worlds and 48 MiB combined |
| Portable world, including personal journal and checkpoint | 16 MiB of UTF-8 JSON |
| Display name | 1–80 characters |
| Habitat terrain and fixtures | 8,192 cells, 80 rocks, 1,000 active food plants |
| Creatures | Configured cap up to 10,000 living creatures (216 for beginner worlds), 4,096 lifetime introductions |
| Observations | Configured metric history (up to 5,000 samples), up to 96 recent visual events, 128 recent chronicle facts |
| Bookmarks | 8 creatures and 4 families with names of up to 40 characters each. The current creature and family can also be tracked. |
| Detailed histories | Up to 32 retained facts per tracked subject. Oldest facts leave first. Cumulative counts persist. Removing a bookmark and selecting a different subject releases its dedicated history. Details visible in other retained histories remain available. |
| Intervention record | 10,000 ordered commands |
| World lifetime | 10,000,000 ticks. Playback pauses at the limit and the world remains available for export. |

## Recipe, report and replay

Classic Lab recipes use configuration version 1. Generated recipes require version 2 and a `world.habitat` object containing generator `version: 1` and a `biome` of `meadow`, `drylands` or `wetlands`. Keeping the new configuration distinct lets a reader that only understands classic worlds reject it. The ordinary `world`, `resources`, `agents`, `simulation` and `controllers` fields still specify the experiment.

`hab1-…` identifies the generated starting habitat using its generator settings, seed, dimensions, relevant resource and obstacle settings, and initial terrain cells. Editing keeps this origin identity. A simulation result also fingerprints mutable resources, creatures, counters, PRNG state and other simulation state. Generated results record the habitat ID alongside the complete recipe. Result imports validate current engine and configured controller versions and check the generated identity.

| Artifact | How to use it |
| --- | --- |
| World recipe | Generate the tick-zero world from its seed and initial configuration. |
| World checkpoint | Continue the living population directly with current terrain, ecology/genetics/environment RNG state, inherited traits, decision caches, environmental conditions and retained observations. |
| Experiment result | Inspect recorded measurements or recompute them from the recipe, the ordered interventions and the tick horizon. A matching fingerprint alone cannot authenticate the measurements. |

**Export world** writes a version 1 personal-world envelope containing the version 2 checkpoint for engine 1.4.0, the display name and observation journal. The checkpoint restores the environmental schedule and event sequence without replaying earlier ticks. Unsupported formats are rejected. **Export result** writes research evidence, including the environmental schedule, cumulative facts and retained world chronicle. Personal names and bookmarks are outside the scientific evidence. The headless CLI can advance a browser world by up to 100,000 additional ticks using the same engine. Supply a new output filename.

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
| Seasonal state, regional regrowth and inspection | `src/engine/Environment.ts`, `src/components/SeasonalConditions.tsx` |
| Recorded life events, bounded histories, family ancestry and chronicle UI | `src/analytics/Chronicle.ts`, `src/components/CreatureStories.tsx`, `src/components/FieldChronicle.tsx` |
| Portable personal journal, bookmarks and selected identities | `src/experiments/personalWorld.ts`, `src/usePersonalWorlds.ts` |
| Map input, brush preview, tool palette | `src/components/habitatMapInput.ts`, `src/rendering/HabitatBrush.ts`, `src/components/HabitatCreator.tsx` |
| Validated habitat transactions and edit history | `src/engine/HabitatEdit.ts`, `src/engine/HabitatHistory.ts` |
| Resumable state and library storage | `src/engine/Checkpoint.ts`, `src/engine/Simulation.ts`, `src/experiments/worldLibrary.ts` |
| Snapshot transport and replay checks | `src/workers/SimulationWorker.ts`, `src/store.ts`, `src/experiments/ExperimentRunner.ts`, `src/experiments/NaturalSelection.ts` |

Terrain, rock placement and resource placement have separately derived random streams. Ecology and heritable genetics keep their own streams. Terrain decoration uses a stateless visual hash. The live worker sends the terrain when the world or terrain revision changes. The renderer caches the painted terrain and draws plants, rocks and creatures from the latest snapshot. Brush previews use the same camera transform as creature selection. Input and state changes invalidate the paused scene on demand.

See [local verification](LOCAL_VERIFICATION.md) for production browser and continuation checks.
