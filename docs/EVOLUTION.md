# Optimizing a shared forager policy

Can a search over eight behavioral parameters beat the hand-written forager? TraitTide tests each candidate in fresh simulations. All foragers in a run use one fixed policy. Selection and mutation happen **between runs**. For inheritance within a world, see [hereditary ecology](NATURAL_SELECTION.md).

## Run a small search

From the repository root after `npm ci`, run three generations with six candidate policies and 30 animals per simulation.

```sh
npm run evolve -- --seed 42 --generations 3 --population 6 --agents 30 --ticks 900 --output output/evolution.json --champion output/champion.json
npm run headless -- --input output/champion.json --ticks 900 --output output/champion-run.json
```

On engine 1.4.0 with Node 26.7.0, the best training score rose from 132.934 to 133.012. Yet the selected policy **lost to the original forager on all three held-out seeds**. Its mean score was 130.515 against 133.341. The optimizer selects the best candidate it tried. The baseline uses a separate decision rule and can beat every candidate.

This short run uses the balanced scenario and a 30-second horizon. The maximum score is 135, leaving little room for improvement here. Try a longer horizon or a scarcer environment with fresh validation seeds before drawing broader conclusions.

- `evolution.json` records the settings, versions, initial genomes, rankings, parent IDs and per-seed scores. Inspect `champion.validation` alongside `baseline.validation` for the detailed measurements.
- `champion.json` is a complete experiment configuration using the first validation seed. Open **Lab → Import**, choose this file and select **Apply & restart** to inspect the policy.
- `champion-run.json` records the independent headless run. Compare its `stateHash` with `champion.validation.seeds[0].stateHash` in the report as a quick regression check.

Each invocation starts a fresh search. Existing files at the chosen paths are replaced.

## Genome and policy

The [genome](../src/evolution/Genome.ts) holds eight normalized numbers in `[0,1]`. Each maps linearly onto a parameter range. Candidate 0 uses these defaults. The other initial candidates draw uniformly in normalized space.

| Parameter | Range | Default | Influence |
| --- | --- | ---: | --- |
| `foodAttraction` | 0.25–3 | 2 | Weight of food direction relative to exploration and danger |
| `threatAvoidance` | 0.5–5 | 3 | Repulsion strength within the activation radius |
| `threatDistance` | 0.1–1 × perception radius | 0.8 | Distance at which a visible hunter activates avoidance |
| `explorationRandomness` | 0.02–1.8 radians | 0.85 | Width of the heading perturbation at each decision |
| `movementThrottle` | 0.25–1 | 0.85 | Requested speed fraction, with up to 0.2 extra when fleeing |
| `restEnergy` | 0.55–0.98 × maximum energy | 0.88 | Reserve threshold for resting away from food and danger |
| `memorySeconds` | 0–30 simulated seconds | 8 | Retention of an observed food location |
| `reproductionPreference` | 1–1.2 × engine threshold | 1 | Energy required to request reproduction |

The [controller](../src/agents/EvolvedForager.ts) blends food attraction, exploratory steering and hunter avoidance before normalizing direction. It uses detached local observations. The [engine](MECHANICS.md) enforces movement, energy and reproductive limits. Resting still costs energy.

## Selection and validation

1. The [optimizer](../src/evolution/Evolution.ts) evaluates every candidate on the same training seeds, by default 101 and 202. Training fitness is the arithmetic mean across seeds. Higher scores rank first, with ties going to the lower persistent candidate ID.
2. By default the top two survive unchanged. For each new candidate, two tournaments each draw three candidates with replacement. With probability 0.8, uniform crossover picks each gene from either winning parent. Otherwise the child copies the first winner.
3. Each gene has a 0.2 chance of receiving Gaussian noise with standard deviation 0.12. The result is clamped to `[0,1]`. Every candidate, including retained elites, is evaluated again.
4. The best training candidate across all generations is frozen before validation. The optimizer tests it on seeds 1001, 1002 and 1003 by default. The original `forager` runs on both seed sets under matched simulation settings.

The two seed lists must be disjoint. `championOutperformedBaseline` reports whether the held-out mean difference is positive. It carries no significance test. Reusing those scores to tune the search makes those seeds part of development.

## Fitness

[`sustainable-forager-v1`](../src/evolution/Evaluation.ts) observes living foragers after each tick. It counts births and classifies deaths using the engine's cause precedence. Other species affect the ecology but receive no direct credit.

| Symbol | Measurement |
| --- | --- |
| N, F | Initial and final forager counts |
| L | Mean forager count at tick endpoints strictly after `floor(ticks/2)` |
| C | Fraction of all initial-cohort animal-ticks survived, counting living founders at the start of each tick and dividing by `N × ticks` |
| E | Final total forager energy divided by `N × 140` |
| O, B, S | Living descendants at the end, cumulative births, cumulative starvation deaths |

```text
score = 40 × min(F/N, 1.5)
      + 30 × min(L/N, 1.5)
      + 15 × C
      + 10 × min(E, 1)
      +  5 × min(O/N, 1)
      - 25 × min(S/(N+B), 1)
      - 40 × (1 - min(F/N, 1))
      - (100 if F = 0, otherwise 0)
```

A burst of births earns reproduction credit only for descendants still alive at the end. Negative scores are possible. A high finite-horizon score cannot establish long-term persistence.

## Reproducibility and cost

`--seed` controls the search. `--training-seeds` and `--validation-seeds` initialize fresh simulations. Pin the revision and Node runtime when comparing reports. The optimizer uses native `Math.log` for Gaussian mutation, so small differences between runtimes may propagate through selection. Compare numerical results separately from timestamps and runtime metadata.

The [work budget](../src/evolution/config.ts) includes both baseline evaluations and champion validation. The example runs 44 evaluations for 39,600 ticks.

```text
ticks × (generations × candidates × trainingSeeds
         + trainingSeeds + 2 × validationSeeds)
```

`--max-work` defaults to 1,000,000 ticks with a ceiling of 20,000,000. Evaluations run sequentially. Population and density affect elapsed time. Use `npm run evolve -- --help` for all settings and limits.
