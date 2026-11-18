# TraitTide

TraitTide is an experimental research sandbox for exploring simulated ecosystems and inherited agent behavior. Its simplified ecology supports reproducible experiments; results should be interpreted within the model's assumptions rather than as predictions of biological systems.

A local-first multi-agent research sandbox. React + TypeScript + Vite, Canvas 2D, and a dedicated simulation worker. Four baseline policies, an optimized forager, and an individually heritable forager compete, forage, hunt, share energy, reproduce, and die in a continuous 2D world. All charts come from the engine. A sequential genetic optimizer discovers population-wide parameters between experiments; a separate hereditary mode lets individual genomes pass to offspring and mutate inside the ecosystem.

## Run on Windows

Requires Node.js 22.12 or newer and a modern browser. This project was developed and tested on Windows 10 with Node 26.7.0. Install dependencies once; running experiments needs no network, API keys, accounts, Docker, or cloud services.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open **http://127.0.0.1:5173/**. You can also double-click **start-traittide.cmd**; it installs missing dependencies, starts Vite, and opens the browser. The server binds to loopback. Use Ctrl+C in its terminal to stop it.

```powershell
npm.cmd test                 # Vitest correctness and worker protocol tests
npm.cmd run build           # Strict TypeScript check + production bundle
npm.cmd run preview         # Serve production build at http://127.0.0.1:4173/
npm.cmd run benchmark -- --output output/benchmark.json
npm.cmd run evolve -- --seed 42 --generations 5 --population 10 --ticks 900
npm.cmd run natural-selection -- --seed 42 --ticks 18000 --compare --isogenic
```

Dependencies are pinned in `package.json` and `package-lock.json`. On other operating systems, use `npm` in place of `npm.cmd`.

## Explore the workstation

- **Canvas:** click an agent to inspect it; drag to pan; scroll to zoom. The right toolbar controls trails, selected-agent perception, the 80-unit spatial grid, labels, fit, and follow. Population rows also select a living member of that species.
- **Playback:** pause/resume, single-step, restart with the same seed, or generate a new seed. Speeds are 0.25×, 0.5×, 1×, 2×, 5×, and 10×. Resets pause at tick zero so you can inspect initial conditions.
- **Configuration:** presets and sliders edit a draft. **Apply & restart** explicitly starts that configuration. Advanced settings expose world dimensions, obstacles, movement, perception, reproduction, metabolism, hunting efficiency, and the random baseline ratio. Invalid configurations produce an explanation without resetting the world.
- **Live environment:** change regeneration, metabolism, or predator efficiency at the current tick. **Apply live change** records a command. Restart restores the original starting configuration; exported results preserve all applied commands.
- **Analytics:** population by species, available food, mean energy, births/deaths, and reserve energy update from actual simulation state. Expand **Behavior & outcomes** for death causes, feeding, hunting, sharing, survival, growth, and movement.
- **Inspector:** energy, health, age, generation, policy, parent, target, perception counts, food memory, and recent behavior changes. Heritable foragers also show their founder lineage and eight decoded individual genome parameters. Perception counts reflect the most recent decision and are capped observations, not a global census.
- **Hereditary research:** choose **Heritable genomes** under **Forager policy**, set founder diversity and mutation, then **Apply & restart**. The **Lineage observatory** below the world shows measured diversity, gene histories, and living/extinct families. Select a family to highlight its members, inspect a survivor, or export that individual's exact strategy as a fixed `evolved-forager` experiment. Mutation-disabled and isogenic controls are available in setup; all changes remain drafts until restart.

| Shortcut | Action |
| --- | --- |
| Space | Pause / resume |
| `.` | Pause and execute one fixed tick |
| R | Restart original configuration and seed |
| N | Restart with a new seed |
| Escape | Close a dialog / deselect |

Text inputs retain normal editing shortcuts. Buttons retain native Space activation.

## Scenarios

| Preset | Actual engine changes |
| --- | --- |
| Balanced ecosystem | 240 agents, 10% hunters, 30% cooperators, 5% random walkers, 480 renewable food sources, low trophic efficiency |
| Resource scarcity | 160 sources, 0.22 energy/source/second regeneration, 6% hunters |
| Predator explosion | 32% hunters, 360 sources, 0.85 trophic efficiency |
| Cooperation experiment | Equal initial individual/cooperative foragers, no hunters or random walkers, 200 sources, 0.25 regeneration |

The presets select the original fixed policies. Optimization can tune a forager policy between runs; hereditary mode can vary the same policy's parameters among individuals and descendants. Births, depletion, clustering, extinction, and population changes arise from behavior and resource constraints. The balanced preset is tuned to avoid a rapid complete collapse, not to guarantee permanent coexistence. Hunters can go extinct; some conditions eliminate every agent. Compare multiple seeds before interpreting a result.

## Save, reproduce, and compare

**Save config** downloads the draft as versioned JSON. **Import** validates a configuration or result and loads its configuration as a draft. Import never silently resets the active run.

**Save run** keeps up to eight completed/current results in this browser's local storage. **Export** downloads a portable JSON result containing the initial configuration, engine/controller versions, timestamp, actual tick count, external command sequence, summary, bounded metric history, and state fingerprint. **Export CSV** writes metric samples and includes the final tick if it falls between regular samples. Browser storage is optional; use file exports for durable copies.

In **Experiments**, choose a fixed number of ticks and **Restart & run**. This uses the draft configuration, runs the same engine in its worker, pauses exactly at the target tick, and saves the result. Change a parameter and repeat. The table compares final population, births/deaths, observed survival, and food consumed. The latest two runs include population plots, seeds, tick counts, configuration differences, and command-log differences. Their plots have independent scales, labeled explicitly.

To reproduce an exported result, import it and select **Reproduce imported run**. It recomputes from the beginning, applies recorded changes at their original ticks, and verifies the final fingerprint. This is deterministic recomputation, **not an instant saved-state resume or a timeline playback system**. Zero-tick exports are valid too.

## Headless experiments

The engine has no React, Canvas, DOM, worker, or rendering imports. The CLI uses exactly the same `Simulation` and controllers as the UI.

```powershell
npm.cmd run headless -- --scenario scarcity --seed 42 --ticks 10000 --population 500 --output output/scarcity.json
npm.cmd run headless -- --scenario cooperation --seeds 1,2,3,4,5 --ticks 10000 --output output/batch.json
npm.cmd run headless -- --input output/scarcity.json --output output/reproduced.json
npm.cmd run headless -- --help
```

`--input` accepts configurations or results. Results default to their saved tick count and command log. Unchanged reproductions must match the fingerprint or exit nonzero. Explicit seed/population/tick overrides create a variation; shortening a run drops commands after the requested endpoint. Batch mode returns an array of results, not an aggregated statistical analysis. Unknown flags and malformed files are rejected.

For clean machine-readable stdout, suppress npm's script banner:

```powershell
npm.cmd run --silent headless -- --seed 42 --ticks 1000
```

Or invoke `node --import tsx scripts/headless.ts` directly. Omit `--output` to print JSON; diagnostics go to stderr.

Programmatic API:

```ts
import { Simulation } from './src/engine/Simulation';
import { presetConfig } from './src/experiments/config';
import { runExperiment, survivalFitness } from './src/experiments/ExperimentRunner';

const config = presetConfig('balanced', 42);
const simulation = new Simulation(config);
simulation.step(300);
simulation.applyEnvironment({ regeneration: 0.1 });
simulation.step(300);
const result = simulation.result();

const equivalent = runExperiment(config, 600, result.commands);
console.assert(equivalent.stateHash === result.stateHash);
console.log(survivalFitness.evaluate(result));
```

## Architecture and extension points

| Module | Responsibility |
| --- | --- |
| `src/engine` | Seeded PRNG, deterministic math, fixed clock, stable tick processing, world geometry, spatial indices, types |
| `src/agents` | Registered baseline, evolved, and heritable policies; shared parameterized forager decision rule |
| `src/analytics` | Ecological and population-genetics measurements; bounded samples and compact lineage counters |
| `src/experiments` | Versioned validation, presets, headless runner, controlled hereditary experiments, CSV, persistence, fitness interface |
| `src/evolution` | Bounded genomes; offline genetic optimization; independent founder and hereditary mutation operators |
| `src/workers` | Time scheduling, pause/step/speed, batching, command application, snapshot/export protocol |
| `src/rendering` | Camera, Canvas rendering, bounded trails and snapshot interpolation; never mutates simulation state |
| `src/components` | Controls, inspector, metric charts, comparison notebook |
| `src/store.ts` | Worker bridge and external React subscription store |
| `scripts` | Headless simulation, offline optimization, hereditary ecology, and measured benchmark CLIs |

### Add a controller

Implement `AgentController` with a unique `id`, a version, and `decide(observation, context)`. Observations are detached copies of the agent and nearby entities; controllers have no world reference. Return an action. Do not mutate the engine, use wall time, perform asynchronous I/O, or call uncontrolled randomness. Use `context.random()` for every stochastic decision and the engine's math helpers for state-affecting geometry.

```ts
import type { AgentController } from './src/engine/types';
import { BUILTIN_CONTROLLERS } from './src/agents/controllers';

const conservative: AgentController = {
  id: 'conservative',
  version: '1.0.0',
  decide(observation) {
    return {
      steering: { x: 0, y: 0 },
      throttle: 0,
      behavior: 'resting',
      reproduce: observation.self.energy > observation.reproductionThreshold,
    };
  },
};

config.controllers.forager = { id: conservative.id, parameters: {} };
const customRun = new Simulation(config, [...BUILTIN_CONTROLLERS, conservative]);
customRun.step(300);
```

For browser/CLI availability, add the controller to `BUILTIN_CONTROLLERS`. Numeric policy parameters live in the configuration. Keep their validation inside the policy or extend the config validator. Bump controller/engine versions when behavior changes. Runtime plugin loading is not implemented.

### Evolutionary optimization

Run `npm.cmd run evolve -- --help` for the headless genetic optimizer. It evolves eight behavioral parameters of `evolved-forager`, evaluates every candidate on common training seeds, preserves elites, and compares its champion with the original forager on separate validation seeds. `--population` counts candidate strategies; `--agents` counts initial simulated agents.

```powershell
npm.cmd run evolve -- --seed 42 --generations 5 --population 10 --ticks 3600 --output output/evolution.json --champion output/champion.json
```

Import `output/champion.json` through the existing UI **Import** button, then **Apply & restart**. The forager species uses the optimized controller; the rest of the ecosystem retains its configured policies. No source edits are required. The report records actual scores, genomes, lineage, rankings, per-seed champion/baseline measurements, versions, and random-state metadata. A positive validation difference is evidence for those tested seeds and horizon, not a universal improvement.

Read [docs/EVOLUTION.md](docs/EVOLUTION.md) for gene ranges, exact fitness equations, resource limits, reproducibility, and measured results.

The optimizer evolves whole strategies **between simulations**. It remains independent of the hereditary mode below: `evolved-forager` still uses one fixed parameter set throughout each simulation.

### Hereditary evolution inside the ecosystem

`heritable-forager` gives each original forager its own bounded eight-gene genome. Founders vary around the default policy. Offspring copy their parent's genome, optionally mutate it, and retain their founder lineage. Food, energy, predation, aging, and existing reproduction rules determine which individuals leave descendants; there is no fitness ranking or externally assigned reproductive probability.

```powershell
npm.cmd run natural-selection -- --scenario balanced --seed 42 --ticks 18000 --compare --isogenic --output output/natural-selection.json --csv output/natural-selection.csv --config output/heritable.json
npm.cmd run natural-selection -- --help
```

This runs mutation-enabled, mutation-disabled, and isogenic conditions sequentially. The first two share the exact initial environment and founder genomes. Reports contain measured gene means/variances, diversity, lineage survival, births/deaths, changed offspring, generation depth, bounded history, and reproducibility fingerprints. A change in population or gene frequency does not establish beneficial adaptation or distinguish selection from drift.

Import `output/heritable.json` through **Import → Apply & restart**, then select a forager to inspect its genome, parent, lineage, and generation. Normal headless execution and result replay also support this controller. Read [docs/NATURAL_SELECTION.md](docs/NATURAL_SELECTION.md) for exact flags, inheritance rules, metrics, control design, and limitations.

Neural policies, reinforcement learning, sexual reproduction, distributed execution, and a Tauri wrapper remain outside the implemented scope.

## Mechanics, reproducibility, and limits

Read [docs/MECHANICS.md](docs/MECHANICS.md) for equations, processing order, observation limits, metric definitions, and determinism boundaries. [docs/VALIDATION.md](docs/VALIDATION.md) records executed checks and measured performance.

Current practical limits:

- Spatial hashing avoids global all-to-all queries, but dense worlds still cost more. Initial population accepts 0–10,000; the default population cap is 2,000. Sustained 10,000-agent interactive performance is not claimed.
- The worker publishes snapshots at a bounded rate; rendering interpolates known positions. At high speed or under load, achieved ticks/second may fall below the requested multiplier. The fixed timestep never changes. Excess wall-clock backlog is capped at one simulated second.
- Metric history retains at most 600 samples by default, one sample/30 ticks (20 simulated minutes at the default timestep). Lifetime counters remain cumulative. Configurable history is limited to 5,000 samples; live command logs to 10,000 entries. Eight browser-saved runs may exceed a browser's storage quota; an error directs you to JSON export.
- Renewable food and circular obstacles are fixed in place. There is no terrain map editor, seasonal system, occlusion model, agent-agent collision, or pathfinding. Crowded small worlds can pack fewer obstacles than requested. Death removes an agent; it does not create a carcass.
- Resource sharing and local food-information exchange are explicit cooperative rules. The default sharing policy does not guarantee cooperators outperform individualists.
- Configuration imports are limited to 20 MB. Results must match supported format, engine, and controller versions. No backward compatibility layer is provided.
- A state fingerprint is a compact non-cryptographic regression check. Store the complete config and command log, pin implementation versions, and validate a new runtime before relying on cross-runtime scientific comparisons.

Build output is static and contains no server backend.

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 KeelMatrix.
