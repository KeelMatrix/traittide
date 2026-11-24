# Hereditary evolution and lineage research

TraitTide's `heritable-forager` expresses an individual behavioral genome. Food acquisition, movement costs, maintenance energy, predation, aging, and the existing reproduction thresholds determine whether its carrier survives and reproduces. Offspring inherit an independent copy of their parent's genome, with optional mutation at birth. There is no tournament, elite preservation, fitness ranking, mating, or externally assigned reproduction probability in this mode.

The offline `evolve` optimizer remains a separate workflow. Its `evolved-forager` still uses one configuration-wide parameter set, fixed throughout a simulation. Both controllers call the same decision function; the heritable controller obtains its parameters from the observed individual's genome instead. Observations remain detached, local, and subject to existing perception limits. Genome parameters do not bypass action validation or ecological rules.

For comparisons across several matched seeds, use the paired study workbench in Lab. Generated habitats check the complete terrain grid alongside the actual food, rocks, ecological RNG state, physical founders and founder genomes for every mutation-enabled/disabled pair. [Paired study workbench](STUDIES.md)

## Run an experiment

From the project directory on Windows:

```powershell
npm.cmd run natural-selection -- --scenario balanced --seed 42 --ticks 18000 --mutation-rate 0.1 --mutation-magnitude 0.08 --output output/natural-selection.json
```

Run matched mutation controls and export a CSV plus a normal browser configuration:

```powershell
npm.cmd run natural-selection -- --scenario balanced --seed 42 --ticks 18000 --compare --isogenic --output output/natural-selection.json --csv output/natural-selection.csv --config output/heritable.json
```

At the default timestep, 18,000 ticks is 600 simulated seconds. The comparison executes three conditions sequentially, totaling 54,000 simulation ticks. No browser, backend, worker pool, Python, network connection, or persistent process is required. Existing files at the requested output paths are replaced. Use distinct names to preserve separate experiments.

```powershell
npm.cmd run natural-selection -- --help
```

| Flag | Default | Accepted values / meaning |
| --- | --- | --- |
| `--scenario` | `balanced` | `balanced`, `scarcity`, `predators`, `cooperation` |
| `--biome` | Unset | Use a generated meadow, drylands or wetlands recipe in place of a classic scenario |
| `--seed` | `42` | Integer 0–4,294,967,295; initializes ecology and derives the separate genetics seed |
| `--ticks` | `18000` | Integer 1–180,000 per condition |
| `--population` | 240 in classic scenarios, 54 in beginner biomes | Integer 1–500 initial agents across all species |
| `--founder-spread` | `0.2` | Number 0–0.5 in normalized gene units |
| `--mutation-rate` | `0.1` | Per-gene probability 0–1 |
| `--mutation-magnitude` | `0.08` | Maximum absolute proposed perturbation 0–0.5 |
| `--sample-interval` | `300` | Integer 1–3,000 ticks between samples |
| `--history-limit` | `600` | Integer 2–5,000 retained samples per condition |
| `--compare` | Off | Run the configured mutation-enabled condition and a matched zero-rate control |
| `--isogenic` | Off | Add identical founders with no mutation; requires `--compare` |
| `--max-work` | `100000` | Integer 1–1,000,000 total simulation ticks across conditions |
| `--output` | `output/natural-selection.json` | JSON report path |
| `--csv` | None | Optional population-genetics time-series CSV path |
| `--config` | None | Optional complete TraitTide experiment configuration path |
| `--help`, `-h` | Off | Print help without running simulations |

Value flags accept both `--name value` and `--name=value`. Boolean flags take no value. Unknown or duplicate flags, invalid numeric values, work-budget overruns, and output paths that collide case-insensitively are rejected before execution. A comparison requires positive mutation rate and magnitude for its enabled condition; standalone zero-rate or zero-magnitude experiments are valid.

Work is `ticks × condition count`: one normally, two with `--compare`, three with `--compare --isogenic`. This budget counts simulation steps, not agent updates or wall-clock time. Density and ecological population growth affect cost. The runner also limits initial agents to 500 and the population cap to 2,000; CLI presets use that cap.

## Genome and founder distribution

Each heritable forager has exactly eight finite normalized genes in `[0,1]`, in the existing definition order. The external behavioral parameter for gene `g` is `minimum + g × (maximum − minimum)`.

| Gene | Decoded parameter range | Default parameter |
| --- | --- | ---: |
| Food attraction | `foodAttraction`: 0.25–3 steering weight | 2 |
| Threat avoidance | `threatAvoidance`: 0.5–5 steering weight | 3 |
| Threat activation distance | `threatDistance`: 0.1–1 × perception radius | 0.8 |
| Exploration randomness | `explorationRandomness`: 0.02–1.8 radians, full perturbation width | 0.85 |
| Movement throttle | `movementThrottle`: 0.25–1 × speed | 0.85 |
| Resting reserve threshold | `restEnergy`: 0.55–0.98 × maximum energy | 0.88 |
| Food-memory duration | `memorySeconds`: 0–30 simulated seconds | 8 |
| Reproduction preference | `reproductionPreference`: 1–1.2 × engine threshold | 1 |

For each founder gene, initialization uses:

```text
founderGene = clamp(defaultGene + uniform(-founderSpread, founderSpread), 0, 1)
```

`founderSpread=0` makes independent copies of the default genome. Positive spread creates deterministic variation; finite small populations need not have exactly the default mean. Clamping also makes distributions asymmetric near bounds and creates boundary mass. In particular, the default reproduction-preference gene is at its lower bound. Only the forager species can select `heritable-forager`; other species keep their configured policies and receive no hereditary genomes from this feature.

## Inheritance and mutation

When the existing lifecycle permits reproduction, the engine copies the parent's genome. For each gene independently, a genetics RNG draw selects mutation with probability `mutationRate`. A selected gene receives a uniform perturbation from `[-mutationMagnitude,+mutationMagnitude]`, then is clamped to `[0,1]`.

Mutation occurs only while creating an offspring. Decisions do not modify genomes. The parent's genome remains unchanged, and the child does not share the parent's array. This asexual process performs no crossover. Zero rate or magnitude produces an exact copied genome without consuming genetics RNG draws at birth. `mutatedOffspring` counts children whose resulting genome differs in at least one position, not attempted per-gene mutations; clamping can leave a selected boundary gene unchanged.

The existing energy rule remains intact: reproduction dissipates eight energy units, gives 45% of the remainder to the child, and leaves 55% with the parent. Thresholds, cooldowns, aging, population caps, and reproductive requests still govern eligibility. No measured genetics statistic feeds back into reproductive eligibility.

## Independent randomness and reproducibility

Ecological initialization and decisions retain the existing seeded Mulberry32 stream. A second Mulberry32 stream is seeded with:

```text
geneticsSeed = (experimentSeed XOR 0x9e3779b9) >>> 0
```

Only founder variation and hereditary mutation consume this genetics stream, in stable founder and birth order. Genome initialization therefore does not advance ecological randomness or change otherwise-identical initial food, obstacles, positions, energies, or physical traits. Later ecological divergence is expected when changed genomes produce different actions and reproductive histories.

Hereditary mutation uses basic bounded arithmetic rather than the offline optimizer's Gaussian transform. State fingerprints include the genetics RNG state and lineage/genetics state when this mode is active. Normal modes retain their original fingerprint inputs and ecological mechanics. Identical configurations, seeds, implementation versions, and runtime reproduce genetic and ecological state; timestamps are metadata and may differ. Validate fingerprints when moving between runtimes rather than assuming equivalence.

Paired conditions have different configuration values, so their complete state fingerprints can differ even before their behavior diverges. Use the report's dedicated initial-environment and founder-genome checks to establish matched starting conditions, rather than expecting whole-run hashes to match across treatments.

## Experimental controls

`--compare` creates:

1. **mutation-enabled:** the requested founder spread, mutation rate, and mutation magnitude.
2. **mutation-disabled:** the same configuration except `mutationRate=0`.

The runner compares actual initial ecological state and founder genomes before running the control. Mismatches cause an error; compact hashes are also included for audit. Both runs use the same world seed and initial population. The enabled condition's genetic stream can diverge after births; its ecological stream can then diverge because behavior differs. This is part of the treatment, not different starting conditions.

`--isogenic` adds a third condition with both `founderSpread=0` and `mutationRate=0`. It shares the initial ecological environment but deliberately changes the founder gene distribution. Ecological population changes can occur while its hereditary genome diversity remains zero.

A standalone isogenic control is also available:

```powershell
npm.cmd run natural-selection -- --seed 42 --ticks 18000 --founder-spread 0 --mutation-rate 0 --output output/isogenic.json
```

Mutation-disabled does not mean selection-disabled: genetically diverse founders can leave different numbers of descendants without new mutations. Differences between two runs do not by themselves establish a benefit from mutation. Replicate seeds, horizons, and environments before drawing broader conclusions.

## Measurements, lineages, and memory bounds

For the currently living heritable-forager population, measurements include population, eight normalized gene means, eight population variances, diversity, living and extinct founder lineages, mean living generation, lifetime maximum generation, cumulative heritable births/deaths, and cumulative changed offspring.

For `N>0`, each per-gene variance divides by `N`, not `N−1`. Means and variances use Welford accumulation in stable agent order. Diversity is:

```text
diversity = (variance(gene0) + ... + variance(gene7)) / 8
```

This is a measure of marginal normalized genetic spread, bounded between zero and 0.25. It does not measure beneficial adaptation, linkage among genes, behavioral distance, or performance. Dead agents do not contribute to living means or variances. When no heritable agents remain, means, variances, diversity, and mean living generation are zero conventions; they do not imply an extant all-zero genome. Lifetime counters and maximum generation remain available after extinction.

Every founder receives its own ID as `lineageId`; all descendants retain that identifier. Living agents expose agent ID, parent ID, lineage ID, generation, and genome. Each lineage retains only founder ID, cumulative births/deaths, living count, maximum generation, and extinction tick. Birth counts exclude founders. A lineage becomes extinct when its living count reaches zero.

There is no unbounded dead-agent object graph. Lineage records and initial founder genomes are bounded by the initial founder population. Final individual records cover only living agents, bounded by the configured population cap. A dead intermediate parent's full record is not retained, so the report cannot reconstruct every historical parent-child edge.

Genetics history samples at `simulation.sampleInterval`, retains at most `simulation.historyLimit` records, and drops the oldest samples when full. It never stores every individual's genome on every tick. Initial and final summaries remain separately available even if initial history samples roll off. CSV includes the final tick when it is not already a retained sample. Lifetime counters stay cumulative when history rolls over.

## Report, browser import, and versions

The JSON report has `format: "traittide-natural-selection"`, `version: 1`. It includes engine/genetics versions, seed, horizon, conditions, control differences, exact-initial-condition comparison status, interpretation limits, genetics RNG derivation, mutation method, processing order, and total executed ticks. Each condition contains a normal simulation result with full configuration, controller versions, ecological population/survival metrics, lifetime birth/death counters, deterministic fingerprint, and a `genetics` state.

The genetics state is version 1 and includes all three hereditary parameters; initial, post-founder, and final RNG states; initial/final gene distributions; bounded history; founder genomes; lineage summaries; and living agent ancestry/genomes. The CSV provides condition, seed, time/tick, heritable population, diversity, lineage counts, generation metrics, births/deaths, changed offspring, all eight means, and all eight variances.

Engine **1.3.0** and the built-in controllers **1.1.0** include local terrain steering. The hereditary operators and genetics state remain version 1.0.0 and version 1 respectively. Classic recipes use configuration version 1. Generated habitats require configuration version 2 and habitat generator version 1. The version 1 experiment result includes `worldId` for a generated run. Replay rejects incompatible engines and configured controllers. A compatible recipe can start a new run. [Generated habitats and evidence](LIVING_WORLDS.md)

The aggregate natural-selection report is a research report, not a browser configuration. Export the separate complete configuration with `--config` and use it as follows:

1. Open TraitTide.
2. Choose **Import** and select `output/heritable.json`.
3. Choose **Apply & restart**, then resume or run a fixed-length experiment.
4. Select a forager. Its inspector shows `heritable-forager`, parent, lineage, generation, and the eight decoded individual parameters.

The configuration selects this forager controller:

```json
{
  "id": "heritable-forager",
  "parameters": {
    "founderSpread": 0.2,
    "mutationRate": 0.1,
    "mutationMagnitude": 0.08
  }
}
```

All three fields are required, with no extra hereditary controller fields. This fragment is illustrative; `--config` writes the complete importable experiment. Ordinary simulation execution also accepts that file:

```powershell
npm.cmd run headless -- --input output/heritable.json --ticks 18000 --output output/heritable-run.json
npm.cmd run headless -- --input output/heritable-run.json --output output/heritable-replay.json
```

Replay recomputes the run and checks its final fingerprint. It does not resume a saved state. The `output` directory is ignored by Git; preserve research artifacts explicitly when archiving work.

## Live lineage observatory

The browser now exposes **Forager policy** in experiment setup. Select **Heritable genomes** to configure founder diversity, mutation probability, and magnitude directly. **Disable mutation**, **Isogenic control**, and **Restore genetics defaults** update the draft; **Apply & restart** starts it. Imported fixed evolved parameters survive switching away and back within the current setup session. Selecting a scenario still loads that preset's original configuration.

Heritable runs display a **Lineage observatory** under the ecological charts:

- Current heritable population, diversity, living/extinct families, maximum generation, and offspring whose genomes actually changed.
- Diversity and selectable gene-mean histories from real sampled measurements. Empty populations have no plotted gene mean. Display previews contain at most 160 original samples plus the current endpoint; exports retain the full configured history.
- Founder-versus-current gene means in decoded parameter units. Differences use normalized gene units. No founder mean is shown if the run started without heritable founders.
- Paginated living/extinct family records ordered by living members, then births, then founder ID. Mean gene shift is the mean absolute difference between a family's living mean genome and its founder genome; it is not a fitness score.
- Family selection highlights living members with gold rings in the world. Extinct families retain founder provenance but have no living mean. **Inspect** selects the lowest-ID living member; an individually selected agent takes priority for strategy capture.
- **Export agent strategy** creates a normal fixed `evolved-forager` configuration using that agent's exact decoded genome and the current environmental settings. This starts a new seeded population; it does not preserve the individual's physical traits or resume its world. **Export evidence** saves the complete ordinary result, including genetics and live command history.

The observatory changes no ecological rules, random consumption, engine/controller versions, or state fingerprints. Snapshot measurements are detached and bounded. No per-tick genomes or dead-agent object graph are added.

Verification for this UI extension: **408 automated tests pass**, and the strict TypeScript/Vite build passes. Browser checks cover setup controls, family highlighting, extinct-family handling, individual capture/import, preservation of imported policy parameters, and mobile layout. A real 18,000-tick cooperation run showed 21 living heritable agents across five families and 27 changed offspring. Its exported result replayed exactly through the existing headless CLI. Artifacts include `output/observatory-evidence.json`, `output/observatory-headless-replay.json`, and the captured agent #269 / lineage #49 strategy at `output/captured-agent-strategy.json`.

## Interpretation and limits

The system permits demographic changes, genetic drift, bottlenecks, loss of founder lineages, and extinction. Genome means may move and diversity may rise or fall. None of those observations alone demonstrates improved fitness or separates selection from drift. A single paired seed supplies a controlled example, not a statistical inference.

Selection operates within the specified ecology and fixed policy family. Founder physical traits such as speed also vary under existing initialization rules and are inherited without new mutation, so behavioral genome effects are not the only source of lineage differences. Clamped mutation is bounded but can bias gene distributions near parameter limits. There is no mating, sexual recombination, evolving predators/cooperators, speciation, neural genome, adaptive mutation rate, full historical ancestry graph, or inferred causal fitness landscape in this release.

## Historical demonstrations on engine 1.1.0

Measured November 17, 2026, with seed 42, 240 initial agents, 18,000 ticks per condition (600 simulated seconds), founder spread 0.2, mutation rate 0.1, and magnitude 0.08. Each scenario ran all three conditions, totaling 54,000 ticks. The exact commands for these artifact locations are:

```powershell
npm.cmd run natural-selection -- --scenario balanced --seed 42 --ticks 18000 --compare --isogenic --output output/natural-selection.json --csv output/natural-selection.csv --config output/heritable-config.json
npm.cmd run natural-selection -- --scenario cooperation --seed 42 --ticks 18000 --compare --isogenic --output output/natural-cooperation.json --csv output/natural-cooperation.csv --config output/heritable-cooperation-config.json
```

### Balanced ecosystem

All three conditions began with 132 heritable founders. The mutation-enabled and disabled pair shared initial-environment fingerprint `40173404` and founder-genome fingerprint `18fad1ad`. Initial diverse-founder diversity was **0.012352873**. Every heritable lineage eventually became extinct in all three conditions.

| Condition | Final heritable foragers | Heritable births / deaths | Changed offspring | Maximum generation | Final living / extinct lineages | Final diversity | State fingerprint |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Mutation enabled | 0 | 73 / 205 | 48 | 2 | 0 / 132 | 0 | `a8b3ed93` |
| Mutation disabled | 0 | 76 / 208 | 0 | 3 | 0 / 132 | 0 | `d9a0ab28` |
| Isogenic | 0 | 62 / 194 | 0 | 1 | 0 / 132 | 0 | `1012f048` |

The complete ecosystem also went extinct in the mutation-enabled run: 150 total births and 390 total deaths. The disabled run retained 75 agents of other species (255 total births, 420 deaths); the isogenic run retained 78 (230 total births, 392 deaths). Zero final gene means in these extinct heritable populations are the documented empty-population convention, not a shift toward an all-zero genotype.

### Cooperation scenario

This scenario began with 120 heritable foragers and 120 fixed-policy cooperators, without hunters or random walkers. The enabled/disabled pair shared initial-environment fingerprint `e8a4dca3` and founder-genome fingerprint `969892db`. Its initial diverse-founder diversity was **0.012302980**.

| Condition | Final heritable foragers | Heritable births / deaths | Changed offspring | Maximum generation | Final living / extinct lineages | Final diversity | State fingerprint |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Mutation enabled | 21 | 39 / 138 | 27 | 3 | 5 / 115 | 0.015273596 | `91eaf850` |
| Mutation disabled | 28 | 55 / 147 | 0 | 7 | 5 / 115 | 0.009316719 | `e011ae04` |
| Isogenic | 26 | 54 / 148 | 0 | 4 | 9 / 111 | 0 | `722601d5` |

Total ecosystem populations were 29, 35, and 26 respectively. Across all species, enabled recorded 60 births and 271 deaths; disabled recorded 72 births and 277 deaths; isogenic recorded 65 births and 279 deaths. In the enabled condition, measured diversity rose by **0.002970616**; in the disabled condition it fell by **0.002986261**. The isogenic genomes remained identical despite four generations of descendants.

The living populations' normalized mean genes changed as follows; values are rounded to six decimals:

| Gene | Initial diverse founders | Final mutation enabled | Final mutation disabled |
| --- | ---: | ---: | ---: |
| Food attraction | 0.627842 | 0.680673 | 0.645725 |
| Threat avoidance | 0.555095 | 0.611276 | 0.505622 |
| Threat activation distance | 0.781735 | 0.757479 | 0.705069 |
| Exploration randomness | 0.463859 | 0.544931 | 0.392541 |
| Movement throttle | 0.790592 | 0.873146 | 0.822344 |
| Resting reserve threshold | 0.762838 | 0.715431 | 0.773353 |
| Food-memory duration | 0.267048 | 0.260058 | 0.282680 |
| Reproduction preference | 0.055260 | 0.099253 | 0.070127 |

These runs demonstrate actual hereditary variation, births with changed genomes, multiple generations, lineage loss, and changing living gene distributions. **They do not demonstrate beneficial adaptation.** The mutation-disabled cooperation run had more surviving heritable foragers and more heritable births than its enabled counterpart. Both used one seed; neither outcome establishes a general advantage or disadvantage of mutation. Threat-related gene shifts in the predator-free cooperation scenario also illustrate why a changed mean alone cannot identify a selected benefit.

### Verification completed

- Full automated suite: **385 tests passed**, including genetics, lifecycle, lineage/variance accounting, CLI parsing and execution, persistence, and original simulation/optimizer regressions.
- Strict TypeScript and Vite production build: **passed**.
- The original baseline 3,000-tick reference remains **`4c57df14`**.
- A direct reproduction-bearing equivalence fixture compared the original fixed-parameter evolved policy with isogenic, mutation-disabled heritable agents: 40 initial agents, seed 42, and 1,800 ticks. Physical state, ecological RNG, and ecological counters matched exactly, including 39 heritable births, zero changed offspring, and zero hereditary diversity.
- Repeated the entire 54,000-tick cooperation comparison: reports were deeply equal after removing only creation timestamps; CSV files were byte-identical. Repeat artifacts are `output/natural-cooperation-repeat.json` and `.csv`.
- Imported `output/heritable-cooperation-config.json` through the normal production browser UI. The inspector displayed founder and descendant genomes, parent IDs, lineage IDs, and generations. At 18,000 ticks, the complete browser result matched Node exactly except for its timestamp, including all genetics measurements and retained genomes: **`91eaf850`**. The production browser console reported no warnings or errors.
- Imported the exported browser result and used **Reproduce imported run**: the UI verified **`91eaf850`**. The existing headless CLI also replayed `output/heritable-browser.json` to `output/heritable-headless-replay.json`, with the entire result equal except for its timestamp.
- The existing offline optimizer completed a two-generation, 24-evaluation validation run (`output/optimizer-smoke.json`). Its short-run champion did not beat its baseline; this check establishes continued operation, not optimization quality. The previously optimized champion still produced **`01f79e57`**, with 36 foragers at 3,600 ticks (`output/champion-regression.json`).
