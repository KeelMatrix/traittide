# TraitTide

TraitTide is an experimental, local-first sandbox for studying how agent behavior shapes simulated ecosystems. Seeded runs let you reproduce and compare outcomes under the model's assumptions.

## Quick start

Use Node.js 24 or 26 and a recent browser. After dependency installation, the simulator and research tools run offline. They require only local files and browser storage.

```sh
npm ci
npm run dev
```

Open [TraitTide on localhost](http://127.0.0.1:5173/). On Windows, replace `npm` with `npm.cmd` if PowerShell blocks the npm script shim. You can also run `start-traittide.cmd` from the project folder.

To serve the production assets locally:

```sh
npm run build
npm run serve
```

Open [the production build](http://127.0.0.1:4173/).

## Run your first paired experiment

1. Open **Experiments** and choose **Paired study**.
2. Choose **Use quick start**. It uses the cooperation scenario, seeds 42–44, 60 starting agents, and 600 ticks per condition. That is 20 simulated seconds per condition and 3,600 ticks in total.
3. Choose **Start study**. Each seed runs once with mutation enabled and once with mutation disabled. The live simulation and its draft remain available.
4. Compare the rows for each seed, then read the paired differences. Export study JSON to replay the study or CSV to analyze the measured outcomes.

Use **Include isogenic reference** to add a third condition with identical founders and zero mutation. Cancelling keeps finished conditions and discards the run currently in progress. The results show missing measurements separately from measured zeroes.

```sh
npm run natural-selection -- --scenario cooperation --seeds 42,43,44 --population 60 --ticks 600 --output output/study.json --csv output/study.csv
```

See the workbench, CLI limits, report format and aggregation rules in the [paired study guide](docs/STUDIES.md).

## Explore the live ecosystem

- **Experiment setup** edits a draft. **Apply & restart** starts it from the supplied seed. **Live environment** records changes against the active run.
- Select an agent to inspect its energy, observations and behavior. In heritable runs, the **Lineage observatory** compares founder and living genomes and highlights surviving family members.
- Press **Space** to pause or resume, **.** to advance one tick, **R** to restart the current seed, or **N** to start with a new seed. **Escape** closes the notebook or clears selection.

The **original** forager uses fixed rules. **Fixed evolved parameters** uses one set of parameters for every forager, which you can optimize between runs with `npm run evolve`. **Heritable genomes** gives each forager its own parameters and allows mutation at birth. Reproduction and survival follow the simulated ecology in all three modes.

## Reproduce and compare

Export a simulation's JSON to keep its seed, configuration, logged live changes and final state fingerprint. Import it and use **Reproduce imported run** in the notebook, or run the headless CLI.

```sh
npm run headless -- --scenario balanced --seed 42 --ticks 3000 --output output/run.json
npm run headless -- --input output/run.json --output output/replayed.json
```

Study JSON also includes an ordinary simulation result for each finished condition. Export that result from the study table to replay it individually. Keep the engine and controller versions with your files and verify fingerprints when changing runtimes.

## Interpretation and limits

TraitTide models simplified agents and environments. Mutations, selection, mortality and drift can all change measured populations and genes. Comparisons describe the chosen seeds, settings and horizon. The application provides descriptive statistics and does not model neural learning. Check the sample counts, especially when diversity is undefined after extinction.

Runs keep bounded histories. Slow devices and dense worlds can reduce interactive speed. Browser storage has a quota, so export important runs and studies to disk.

- [Simulation mechanics and metric definitions](docs/MECHANICS.md)
- [Offline optimization and fitness](docs/EVOLUTION.md)
- [Hereditary ecology and lineage observatory](docs/NATURAL_SELECTION.md)
- [Local verification and Docker](docs/LOCAL_VERIFICATION.md)

Released under the [MIT License](LICENSE). Copyright (c) 2026 KeelMatrix.
