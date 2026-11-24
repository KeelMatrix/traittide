# TraitTide

TraitTide is an experimental, local-first ecosystem simulator. Shape a habitat, follow a creature as it feeds or flees, and save the living population to continue another day. Lab shows observations from the same simulation.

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
2. Choose **Start this world**, then **Edit habitat**. Paint **Deep water** on an empty patch and add a **Shallow crossing**. Use **Plant food** near the water and **Introduce creature** on clear ground.
3. Choose **Resume**. Click a creature or use **Inspect a creature**, then **Follow creature**. Open **Lab** for the same population, genealogy and measurements.
4. In Living Worlds, pause, give the habitat a **World name** and choose **Save world**. After closing and reopening the app, expand **My Worlds** and choose **Continue**. The population opens paused at its saved tick.
5. **Duplicate** a saved world to try a different intervention. **Export world** downloads a resumable checkpoint. **Export result** records measurements, interventions and the recipe for replay.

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
