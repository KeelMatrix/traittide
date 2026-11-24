# TraitTide

TraitTide is an experimental, local-first ecosystem simulator. Name a hare, follow its family through a dry spell, shape its habitat and save the living population to continue another day. Try an optional ecosystem rescue to manage a frozen habitat with a limited intervention budget. Lab shows measurements from your open sandbox world.

![A generated TraitTide habitat in Living Worlds](docs/images/living-worlds.png)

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

## Try a rescue

Choose **Try a challenge → Meadow refuge → Start challenge**. The six creatures begin without a food plant. Select **Plant food** and click clear ground near a grazer, or enter column 3 and row 7 and choose **Apply to cell**. The plant adds food immediately and costs two credits. Choose **Run**. The objective requires eight consecutive ticks with at least 12 energy in the plants. The debrief reports the measured outcome and the resources you spent.

Choose **Challenges → Challenge shelf** to continue a saved attempt, review a result, verify a shared file or compare attempts that started under identical rules and conditions. **My Worlds** continues your unrestricted personal habitats. Inside one of those worlds, **Create challenge from this world** opens an independent draft at its current tick. The original stays paused while you test the copy. [Rescue player and author guide](docs/ECOSYSTEM_RESCUE.md)

## Explore your first world

1. Choose **Meadow**, **Drylands** or **Wetlands**. The preview shows the actual founder population and food sites. **New seed** generates another layout. **Advanced seed** accepts an explicit seed, including zero.
2. For a smaller starting community, open **Environment settings** and choose **Family grove**. Choose **Start this world**, then **Inspect a creature**. Give it a name and choose **Bookmark creature**. Choose **Inspect family** to name or bookmark its lineage.
3. Watch **Seasonal conditions** as the ticks advance. During scarcity, a shaded quarter identifies the local dry spell. **Inspect local conditions** shows how the ground, season and event affect a plant's regrowth. Choose a tick in **World chronicle** to inspect the observation or locate its recorded position on the current map.
4. Use **Edit habitat** to plant food, make a pond and crossing, or introduce a creature on clear ground. Resume and watch the reserves. **Inspect family member** selects a living relative, and **Follow creature** follows that individual. Lab retains the same population and selection.
5. Pause, give the habitat a **World name** and choose **Save world**. Reopen **My Worlds → Continue** to return paused at the saved tick. No simulation runs while the app is closed. **Duplicate** makes an independent copy. **Export world** carries the live checkpoint, names, bookmarks and follow selection. **Export result** records measurements, the environmental schedule and the interventions for replay.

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
- [Offline optimization and fitness](docs/EVOLUTION.md)
- [Hereditary ecology and lineage observatory](docs/NATURAL_SELECTION.md)
- [Local verification and Docker](docs/LOCAL_VERIFICATION.md)

Released under the [MIT License](LICENSE). Copyright (c) 2026 KeelMatrix.
