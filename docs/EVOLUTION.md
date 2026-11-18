# Evolutionary controller optimization

TraitTide optimizes **population-wide forager strategies between simulations**. Each candidate is an eight-parameter `evolved-forager` policy. The optimizer runs the engine, scores measured behavior, selects parents, recombines and mutates parameters, then evaluates another generation. In this mode, agents use the same fixed parameters throughout each run. Individual inheritance and mutation are available separately through [hereditary ecology](NATURAL_SELECTION.md).

## Run training

From the project directory on Windows:

```powershell
npm.cmd run evolve -- --seed 42 --generations 5 --population 10 --ticks 900 --output output/evolution.json --champion output/champion.json
npm.cmd run evolve -- --help
```

For a longer, 120-second evaluation horizon:

```powershell
npm.cmd run evolve -- --seed 42 --generations 5 --population 10 --ticks 3600 --training-seeds 101,202 --validation-seeds 1001,1002,1003 --output output/evolution.json --champion output/champion.json
```

`--population` means candidate strategies (default 10). `--agents` means initial simulated agents (default 240). `--seed` controls genetic operators; the explicitly separate training and validation seed lists initialize simulations. Existing scenario names are `balanced`, `scarcity`, `predators`, and `cooperation`. The optimizer keeps each scenario's other species and environmental settings and changes only the forager controller.

Generation progress goes to stderr; final scores and artifact locations go to stdout. Evaluations are sequential, without a worker pool, backend, or persistent background process. Existing report/champion files at the specified paths are replaced when training finishes. Keep separate output names for separate experiments.

## Genome and policy

The genome is a fixed tuple of eight finite numbers in `[0,1]`. Uniform initialization uses a dedicated seeded Mulberry32 generator. Candidate zero uses the documented defaults; the remaining initial candidates are random. Operators return independent copies. Versioned genome JSON uses `format: "traittide-genome"`, `version: 1`, and `genes`; invalid lengths, nonfinite values, unknown payload fields, and out-of-range genes are rejected.

Exported controller parameters use these interpretable ranges:

| Parameter | Range | Default | Influence |
| --- | --- | ---: | --- |
| `foodAttraction` | 0.25–3 | 2 | Food direction relative to exploratory heading and danger |
| `threatAvoidance` | 0.5–5 | 3 | Repulsion strength inside the activation radius |
| `threatDistance` | 0.1–1 × perception radius | 0.8 | Distance at which an observed hunter activates avoidance |
| `explorationRandomness` | 0.02–1.8 radians | 0.85 | Width of heading perturbation per decision |
| `movementThrottle` | 0.25–1 | 0.85 | Requested movement fraction; fleeing adds up to 0.2 |
| `restEnergy` | 0.55–0.98 × maximum energy | 0.88 | Reserve threshold for resting away from immediately edible food and danger |
| `memorySeconds` | 0–30 simulated seconds | 8 | Retention of an observed food location |
| `reproductionPreference` | 1–1.2 × engine threshold | 1 | Energy required before requesting reproduction |

Food attraction changes direction relative to an exploratory component, so it is not erased by steering normalization. Threat response blends with attraction: a risk-taking genome can trade safety for food. The controller has no access to distant entities or global simulation state. It receives the same detached observations as the baseline, remembers only observed locations, and cannot bypass collision, energy, reproduction, or action validation.

Resting still consumes maintenance energy and does not stop aging or attacks. The controller stops near food to eat; otherwise it can pursue current or remembered food, wander, or rest. Configuration import requires all eight named parameters with finite values inside their bounds; no executable code is accepted.

## Genetic algorithm

Each generation evaluates all candidates on the **same fixed training seeds**, in the same seed order. Every seed starts a fresh `Simulation`, with a separate RNG from the genetic algorithm. Training fitness is the arithmetic mean across seeds.

Candidates rank by descending fitness, then ascending persistent candidate ID. Tournament selection draws with replacement (default size 3). The best two candidates survive unchanged by default. Other candidates select two parents, use uniform crossover with probability 0.8, then mutate each gene independently with probability 0.2. Mutation adds zero-mean Gaussian noise with normalized standard deviation 0.12 and clamps to `[0,1]`. Parent IDs and birth generation are recorded. Elites are reevaluated under the same conditions; no historical evaluation cache changes accounting.

The champion is the highest training score seen, with the same ID tie-break. It is selected before any validation simulation. Held-out results never change selection or replace the champion. Genetic settings can be changed through `--tournament-size`, `--elitism`, `--crossover-rate`, `--mutation-rate`, and `--mutation-magnitude`.

## Fitness: sustainable-forager-v1

An external observer reads the real engine after each tick and retains references only to living foragers. It counts forager births and deaths, classifies removed agents using the engine's cause precedence, measures population through the latter half of the horizon, and integrates survival of the initial cohort. No simulation state or RNG is changed by measurement. Other species' births, survival, or energy cannot directly inflate the forager score.

Let:

- `N` = initial foragers; `F` = final foragers.
- `L` = mean forager population at tick endpoints strictly after `floor(ticks/2)`.
- `C` = initial-cohort alive-ticks / `(N × ticks)`, counting each cohort member alive at the start of a tick. This is restricted mean survival divided by the horizon, including still-living agents.
- `E` = final total forager energy / `(N × 140)`.
- `O` = number of surviving descendants; `B` = births; `S` = starvation deaths.

```text
score = 40 × min(F/N, 1.5)
      + 30 × min(L/N, 1.5)
      + 15 × C
      + 10 × min(E, 1)
      +  5 × min(O/N, 1)
      - 25 × min(S/(N+B), 1)
      - 40 × (1 - min(F/N, 1))
      - 100 if F = 0
```

Maximum score is 135. Negative scores are valid. Population rewards saturate; births alone earn no credit; only descendants still alive at the endpoint earn the small reproduction reward. Loss of population and starvation are penalized, with a separate extinction penalty. This reduces incentives for a brief birth burst followed by collapse. It cannot prove indefinite ecological stability: the default 900 ticks is only 30 simulated seconds, so use longer horizons when studying starvation, reproduction, or long-term persistence.

## Validation and baseline

Training requires at least two distinct seeds. Validation requires at least two different seeds, disjoint from training. Defaults are training `101,202` and validation `1001,1002,1003`.

After freezing the champion, the optimizer evaluates it on every validation seed. It evaluates the original `forager` policy on both seed sets with identical world, populations, resources, tick count, and all other policies. The report includes per-seed metrics and fingerprints, training and validation means, paired validation wins/ties/losses, and absolute score differences. `championOutperformedBaseline` means a strictly greater held-out mean for this experiment; it is not a significance test or a general superiority claim.

## Export and use in the browser

`output/evolution.json` is a versioned optimization report: complete settings, initial genomes, generation rankings/statistics, lineage, champion parameters/configuration, seed-level fitness measurements, baseline comparisons, engine/controller/optimizer versions, and PRNG metadata. Full simulation histories are not retained for every candidate. Rankings keep compact per-seed scores; detailed metrics are kept for champion and baseline.

`output/champion.json` is a normal complete TraitTide `ExperimentConfig`, selecting `evolved-forager` for the forager species. Its seed is the first validation seed. To use it:

1. Open TraitTide.
2. Choose **Import** and select `output/champion.json`.
3. Choose **Apply & restart**, then resume or run a fixed-length experiment.
4. Select a forager to see `evolved-forager` in the inspector.

The normal headless command also accepts it:

```powershell
npm.cmd run headless -- --input output/champion.json --ticks 3600 --output output/champion-run.json
```

The optimization report itself is not a simulation configuration. Import the separate champion file. Genomes can be serialized/deserialized programmatically through `Genome.ts`; the CLI starts fresh searches rather than resuming reports.

## Reproducibility, versions, and limits

Pin the implementation, configuration, and Node runtime to reproduce the full optimization. Simulation geometry continues using deterministic arithmetic helpers. Gaussian mutation uses the Marsaglia polar transform and native `Math.log`; different JS runtime versions may introduce tiny differences in mutation, so cross-runtime optimizer identity is not claimed. Numerical reports are deterministic in the tested runtime; creation timestamps are excluded from equality checks.

Original physical rules and controller versions stay unchanged. The optimization measurements below used engine `1.0.0`; Hereditary ecology adds an independent hereditary mode under engine `1.1.0` while preserving the offline optimizer's numerical behavior. Evolved controller version is `1.0.0`, optimizer version is `1.0.0`, and optimization/genome formats are version 1. Result imports require the current engine version and validate configured controller versions; older experiment configurations can still start new runs. Unrelated newly registered controllers do not invalidate an unchanged current-engine experiment.

Limits are 1–100 generations, 2–100 candidates, 30–18,000 ticks per simulation, 2–16 seeds per split, 1–500 initial agents, and a simulation population cap of at most 2,000. Elite count must be less than candidate count; tournament size cannot exceed it. A work budget rejects a run before simulation if:

```text
ticks × (generations × candidates × trainingSeeds
         + trainingSeeds + 2 × validationSeeds) > maxWork
```

`--max-work` defaults to 1,000,000 simulation ticks, with a hard ceiling of 20,000,000. It includes both baseline seed sets and champion validation. A small candidate population may require explicitly lowering tournament size or elitism. Work is a tick budget, not a wall-clock promise; world density and population growth affect cost. Histories, reports, and parameter dimensions have finite bounds.

This offline optimizer does not perform in-world genetic mutation. The separate [hereditary ecology mode](NATURAL_SELECTION.md) now provides that capability. Neuroevolution, neural networks, RL, checkpoints, additional evolved species, distributed execution, statistical significance testing, and a training UI remain outside scope.

## Executed validation

Executed November 17, 2026, on Windows 10, Node 26.7.0. The longer command above completed **five generations, ten candidates, 108 simulation evaluations, and 388,800 total ticks**. Each simulation began with 240 agents, including 132 individual foragers; its horizon was 3,600 ticks (120 simulated seconds). No validation seed participated in optimization.

| Generation | Best training fitness | Mean candidate fitness | Median candidate fitness |
| ---: | ---: | ---: | ---: |
| 1 | -82.944220 | -127.128121 | -137.787784 |
| 2 | -27.091000 | -110.465779 | -136.920408 |
| 3 | -5.670088 | -59.525746 | -33.358946 |
| 4 | -5.670088 | -27.209728 | -25.355708 |
| 5 | 17.326975 | -26.411814 | -9.498765 |

Champion candidate **39** achieved mean training fitness **17.326975**, versus **2.337486** for the original forager. The mean held-out scores were **22.722710** and **6.160297**, respectively: an absolute improvement of **16.562413** fitness points.

| Held-out seed | Champion fitness | Original forager fitness | Champion final foragers | Original final foragers |
| ---: | ---: | ---: | ---: | ---: |
| 1001 | 2.729900 | -11.818225 | 36 | 22 |
| 1002 | 21.464149 | 15.735916 | 57 | 50 |
| 1003 | 43.974081 | 14.563201 | 84 | 51 |

The champion beat the baseline on all three held-out seeds under this fitness function and horizon. Both still lost much of their starting population, and predation remained the main death cause. This result does not establish indefinite survival or superiority across other scenarios, seeds, horizons, or objectives. One optimization seed and three held-out seeds are a small experiment, not a statistical performance guarantee.

Winning parameters:

```json
{
  "foodAttraction": 1.214360083983097,
  "threatAvoidance": 4.140603426960297,
  "threatDistance": 1,
  "explorationRandomness": 0.85,
  "movementThrottle": 0.85,
  "restEnergy": 0.98,
  "memorySeconds": 15.481758169557299,
  "reproductionPreference": 1
}
```

Verification:

- Full automated suite: **233 tests passed in 11 files**, including the original simulation tests, all eight gene influences, genetic operators, constant populations/unchanged elites, real fitness accounting, deterministic multi-generation optimization, held-out-seed isolation, CLI errors and execution, and configuration/result round-trips.
- Strict TypeScript and Vite production build: **passed**.
- Original 3,000-tick deterministic reference: still **`4c57df14`**.
- Actual champion file imported through the normal production UI, and the inspector showed `evolved-forager`.
- Production browser worker at seed 1001 and 3,600 ticks: fingerprint **`01f79e57`**, matching the Node fitness evaluation exactly, with 36 surviving foragers. Browser console had no warnings or errors.
- Repeated the complete 108-evaluation optimization with identical arguments: the entire reports were deeply equal after removing only `createdAt`, and champion configuration files were byte-identical. SHA-256 of the compact report JSON without `createdAt`: `2477add964952580e78ebb93f4624d019bfd70d70418056aa1de9b466d02987d`.
- The existing headless CLI executed the exported champion for 3,600 ticks and independently produced **`01f79e57`**.

Artifacts produced locally: `output/evolution.json`, `output/champion.json`, `output/evolution-repeat.json`, `output/champion-repeat.json`, `output/champion-browser.json`, and `output/champion-headless.json`. The `output` directory is ignored by Git; preserve reports explicitly when archiving research runs.
