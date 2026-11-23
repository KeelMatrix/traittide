# TraitTide

TraitTide is an experimental, local-first ecosystem simulator. Explore a seeded habitat, follow one creature as it feeds or flees, then open Lab to investigate what changed. Every creature on the map belongs to the same simulation that produces the research reports.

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

## Explore your first world

1. Choose **Meadow**, **Drylands** or **Wetlands**. The preview shows the actual founder population and food sites. **New seed** generates another layout. **Advanced seed** accepts an explicit seed, including zero.
2. Choose **Start this world**. Click a creature, or use **Inspect a creature**, then **Follow creature**. Its field notes describe its current action. Use **Pause** and **Step** to see a single fixed tick.
3. Choose **Lab** to see the same population, genealogy and metrics. Returning to **Living Worlds** preserves the run. **Choose another world** previews alternatives while the current run keeps its playback state.
4. Choose **Export result** to retain the recipe, tick count, live parameter changes, measurements and final fingerprint. **Restart this world** begins the original recipe again.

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
