# TraitTide

**Adding food saved two animals. Why did a third starve?**

TraitTide is an **experimental artificial-life sandbox**. In its first playable mystery, *The Eighth Animal*, eight animals face a dry spell. Plant two berry patches and a young hare named Pip dies. Leave the meadow alone and Pip lives.

**Can you save all eight by moving one patch?** Follow Pip through two synchronized histories, rewind to the same moment and test your idea. The simulator decides who survives.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/the-eighth-animal.png">
  <img src="docs/images/the-eighth-animal.webp" alt="Two replays of Clover Hollow. Pip switches between berry patches and starves in the original rescue, but finds food after four seconds in the untouched meadow.">
</picture>

## Quick start

Install Node.js 24 or 26. From the project directory, install the locked dependencies.

```sh
npm ci
```

Start the local app and open [TraitTide on localhost](http://127.0.0.1:5173/).

```sh
npm run dev
```

On Windows, use `npm.cmd` if PowerShell blocks the npm script shim. You can also launch `start-traittide.cmd`. After installation, the app and its research tools run offline.

## Play The Eighth Animal

1. Choose **Investigate Pip** in Living Worlds. Compare the pale trails. The dashed line points to the animal’s food target. Jump between the first sighting, first switch and first bite, or drag the clock.
2. Choose **Rewind & move a patch**. Pick a square on the map, use the arrow keys or select a coordinate. **Test this site** replays the dry spell with just that change.
3. At **Recovery**, check who made it. Births don't replace any of the original eight. Look one cycle ahead to see which families remain, or **Continue in sandbox** to take over the meadow at recovery.

### Check the puzzle locally

The browser and command line use the same seeded TypeScript simulation. Run an independent sweep of every legal move or replay the original planting at D7. Replace D7 with a square from your own attempt.

```sh
npm run case:pip
npm run case:pip -- --site D7
```

[How the case works, evidence and optional spoilers](docs/THE_EIGHTH_ANIMAL.md) · [Case model](src/experiments/PipCase.ts) · [Verification script](scripts/pip-case.ts)

## Explore freely

Choose **Meet Clover & Bramble** for a shorter story. Plant near one family or leave the meadow alone. **Try another choice** starts at the same moment and lets you test both patches together.

<details>
<summary>See the guided story</summary>

![Clover and Bramble in their meadow, with two possible sites for a new berry patch](docs/images/clover-hollow.png)

</details>

Start a generated habitat in **Living Worlds**, solve a rescue with a limited budget in **Challenges**, or use **Lab** to measure an open sandbox and repeat experiments. The model uses simplified local rules. Its results describe the simulated world and do not predict real ecosystems.

## Try a rescue

Choose **Try a challenge → Meadow refuge → Start challenge**. Click a grazer to inspect it. The green grass and flowers are scenery, and this meadow has no edible patches. Choose **Plant food** to see its price and target, then place a patch near creatures you want to feed. **Run** advances the world. Watch how much food the creatures eat and how many survive to the deadline.

Use **Save attempt** to pause your visit and keep your progress in this browser. On return, choose the rescue by name under **Continue your rescue**. The Challenge shelf keeps saved results and lets you check a shared result or compare two approaches from the same start. Inside a personal world, **Create challenge from this world** starts an independent copy. [Rescue player and author guide](docs/ECOSYSTEM_RESCUE.md)

## Explore your first world

1. Choose **Meadow**, **Drylands** or **Wetlands**. The preview shows the actual founder population and food sites. **New seed** generates another layout. **Advanced seed** accepts an explicit seed, including zero.
2. For a smaller starting community, open **Environment settings** and choose **Family grove**. Choose **Start this world**, then **Inspect a creature**. Type a name or choose **Suggest a name**, then **Bookmark creature**. Follow **Family ties** to a parent or child. For heritable hares, **Inspect family** opens the wider lineage.
3. Watch **Seasonal conditions** as the ticks advance. During scarcity, a shaded quarter identifies the local dry spell. **Inspect local conditions** shows how the ground, season and event affect a plant's regrowth. Choose a tick in **World chronicle** to inspect the observation or locate its recorded position on the current map.
4. Use **Edit habitat** to plant food, make a pond and crossing, or introduce a creature on clear ground. Resume to see food consumption, births and deaths since the edit. These are totals across the habitat. Compare separate runs to investigate why they changed. **Follow creature** keeps the selected individual in view. Lab retains the same population and selection.
5. Pause, give the habitat a **World name** and choose **Save world**. On your next visit, choose its name under **Continue your world** to reopen it paused at the saved tick. No simulation runs while the app is closed. **Duplicate** makes an independent copy. **Export world** carries the live checkpoint, names, bookmarks and follow selection. **Export result** records measurements, the environmental schedule and the interventions for replay.

The world chronicle keeps 128 recent facts, with up to 32 more per selected or bookmarked subject. Eight creature and four family bookmarks fit in a world. The origin-local library holds eight worlds and 48 MiB total, with a 16 MiB limit per portable world. A failed write leaves the live world unsaved and available to export. [Environmental model](docs/ENVIRONMENT.md) · [Chronicle and family records](docs/CREATURE_STORIES.md)

Meadow has fertile patches, drylands has fewer and slower-regrowing food sites, and wetlands channels travel through shallow crossings. The hare, badger, fox and beetle silhouettes represent four simulated roles. In the beginner worlds, hares inherit individual behavioral parameters. Badgers, foxes and beetles use fixed policies. The offline optimizer can fit one shared set of forager parameters between runs. [Living Worlds field guide](docs/LIVING_WORLDS.md)

## Reproduce a world

This command runs the beginner wetlands recipe with seed zero for 900 fixed ticks.

```sh
npm run headless -- --biome wetlands --seed 0 --ticks 900 --output output/wetlands.json
```

Replay a downloaded result or the file above from its recorded initial conditions.

```sh
npm run headless -- --input output/wetlands.json --output output/wetlands-replayed.json
```

The seed identifies randomness within a recipe. Reproduction also requires its settings, generator and engine versions, command log and horizon. Reports replay from the beginning. A matching fingerprint alone cannot authenticate every supplied measurement.

To continue a downloaded checkpoint directly, supply the number of additional ticks and a new output path.

```sh
npm run headless -- --checkpoint my-world.json --ticks 300 --output continued.json
```

## Ask a paired research question

Open **Lab → Experiments → Paired study**. Choose **Use quick start** to run three matched cooperation seeds over 20 simulated seconds per condition, or **Use mutation example** for a longer single-seed demonstration. For a Living World, choose **Copy experiment draft on start** as the study source. Start the study, inspect a completed seed pair, then export the study JSON. **Verify saved measurements** recomputes completed evidence for comparison.

```sh
npm run natural-selection -- --biome meadow --seeds 42,43 --ticks 900 --output output/meadow-study.json --csv output/meadow-study.csv
```

Mutations, mortality, selection and drift can all change measured outcomes. Initial habitat access and a short observation window cannot establish long-term stability or beneficial adaptation. The model uses abstract energy units and simple local rules. [Paired studies and verification](docs/STUDIES.md)

## Production build and reference

```sh
npm run build
```

```sh
npm run serve
```

Open [the local production build](http://127.0.0.1:4173/). The compiled site and its module workers can also be served from static hosting.

- [Simulation mechanics and metric definitions](docs/MECHANICS.md)
- [Four reproducible experiments in artificial life](docs/experiments/README.md)
- [Offline optimization and fitness](docs/EVOLUTION.md)
- [Hereditary ecology and lineage observatory](docs/NATURAL_SELECTION.md)
- [Local verification and Docker](docs/LOCAL_VERIFICATION.md)

Released under the [MIT License](LICENSE). Copyright (c) 2026 KeelMatrix.
