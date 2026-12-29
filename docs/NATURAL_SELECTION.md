# Hereditary ecology and lineage research

An unused gene can spread when a family grows. In [96 hunter-free worlds](experiments/inheritance.md), the final mean of each gene in the mutation-free runs could be reconstructed from just the founder genomes and the number of living members of each family.

In a heritable population, every forager carries its own eight behavioral parameters. Food, energy, movement, predation and aging influence who reproduces. Offspring inherit a copy of their parent's genome with optional mutation at birth. The [offline optimizer](EVOLUTION.md) uses the same decision function for a separate task, selecting a single policy between runs.

## Compare three conditions

Run this from the repository root after `npm ci`. It simulates 30 seconds per condition and exports measurements, a time series and a browser configuration.

```sh
npm run natural-selection -- --scenario cooperation --seed 42 --population 30 --ticks 900 --sample-interval 60 --compare --isogenic --output output/natural-selection.json --csv output/natural-selection.csv --config output/heritable.json
```

All three populations reached **57 animals** in engine 1.4.0. Only the foragers carry genomes. Of 27 births per condition, 15 were heritable.

| Condition | Founder spread | Mutation probability per gene | Changed offspring | Final genetic diversity |
| --- | ---: | ---: | ---: | ---: |
| Mutation enabled | 0.2 | 0.1 | 9 | 0.01158414 |
| Mutation disabled | 0.2 | 0 | 0 | 0.01132611 |
| Isogenic | 0 | 0 | 0 | 0 |

The first two conditions start with identical founder genomes. The isogenic reference also removes initial genetic variation. Its population can grow with diversity fixed at zero. This single seed cannot establish a benefit from mutation.

### Choose the right file

- `natural-selection.json` is a version 2 `traittide-natural-selection` report. Each condition includes the initial comparison fingerprints and a simulation result with configuration, versions, measurements and genetics.
- `natural-selection.csv` contains the retained time series for each condition, including the final tick and environmental readings.
- `heritable.json` is the complete starting configuration of the enabled run. Open **Lab → Import**, choose this file and select **Apply & restart**. The following commands run and replay that same configuration locally.

```sh
npm run headless -- --input output/heritable.json --ticks 900 --output output/heritable-run.json
npm run headless -- --input output/heritable-run.json --output output/heritable-replay.json
```

Replaying an unchanged result starts from the original configuration and commands, then [compares saved measurements](../src/experiments/StudyVerification.ts) with recomputation. Changing the horizon or settings starts a different experiment. Use a world checkpoint to resume from a saved tick.

For a report you can reopen and verify in the workbench, use **Lab → Experiments → Paired study** or pass `--seeds`, even for one seed. That workflow writes a separate [study format](STUDIES.md) accepted by `npm run natural-selection -- --verify`. The single-seed `--seed` report above serves as a record of the conditions.

## What the controls hold fixed

[Initialization](../src/experiments/NaturalSelection.ts) compares the actual climate state, food, obstacles, terrain where present, ecological random state and physical founders. The mutation-disabled control must also match the enabled run's founder genomes. Any discrepancy stops the comparison.

A separate Mulberry32 stream supplies founder variation and mutation in stable founder and birth order. Its initial state is `(experimentSeed ^ 0x9e3779b9) >>> 0`. Drawing a genome leaves the ecological stream untouched. Once changed behavior alters interactions, later ecological draws can diverge. Whole-world fingerprints can differ from the start because treatments have different settings.

## From founder to offspring

The [eight genes](EVOLUTION.md#genome-and-policy) each take a value in `[0,1]`. The [hereditary operators](../src/evolution/HereditaryGenetics.ts) initialize each founder gene as follows.

```text
founderGene = clamp(defaultGene + uniform(-founderSpread, founderSpread), 0, 1)
```

Spread zero gives independent copies of the default genome. Clamping creates extra weight near the boundaries. For instance, the default reproduction preference is already at its lower bound.

At birth each gene independently has probability `mutationRate` of receiving a uniform perturbation bounded by `±mutationMagnitude`, followed by clamping. Zero rate or magnitude copies the genome without consuming genetics draws at birth. `mutatedOffspring` counts children whose genome actually changed. A selected gene at a boundary may stay unchanged.

There is one parent and no crossover. The [reproduction rules](MECHANICS.md#energy-accounting) still deduct eight energy units and give 45% of the remainder to the child. Individuals keep their genome for life. The simulator never uses measured genetic diversity or a fitness ranking to decide who reproduces.

## Reading lineage evidence

[Genetics measurements](../src/analytics/Genetics.ts) cover living heritable foragers. Each gene's population variance divides by the number alive. Diversity is the mean of the eight normalized variances and ranges from zero to 0.25. It measures spread and says little about behavioral differences or adaptation.

Check the heritable population first. When it reaches zero, raw summaries use zero for means, variances, diversity and mean living generation. The [paired study](STUDIES.md) excludes undefined diversity after extinction from its comparisons. Births, deaths, changed offspring and the maximum generation reached remain available.

Each founder's ID becomes its family's `lineageId`. Descendants keep that ID. Records retain founder genomes, each family's cumulative births and deaths, living count, maximum generation and extinction tick. Only living agents have full individual records in the genetics export. A dead intermediate parent can leave gaps in a family tree.

### Inspect a live world

In Lab, select **Forager policy → Heritable genomes** and choose **Apply & restart**. The **Lineage observatory** below the ecological charts lets you inspect families and sampled gene means.

- Compare living members with their founder. A family's mean gene shift averages the absolute changes between its current mean genome and the founder across the eight genes. Extinct families have no living mean.
- Select a family to highlight living members. **Inspect** selects its lowest-ID living member. **Export agent strategy** takes the selected individual's parameters and freezes them into a shared `evolved-forager` policy for a new seeded run.
- **Export evidence** saves the ordinary result, including genetics and the command history. Charts preview up to 160 retained samples plus the current endpoint. Exports include the full retained history. Initial and final measurements survive even when older samples roll off.

## Changing the experiment

Run `npm run natural-selection -- --help` for all options. Existing output paths are overwritten.

| Setting | Single-seed behavior |
| --- | --- |
| `--scenario` or `--biome` | Choose a classic scenario or a generated [Living World](LIVING_WORLDS.md). Biomes default to seasonal conditions. |
| `--population` | 1–500 animals across all species. A classic run defaults to 240. |
| `--founder-spread`, `--mutation-rate`, `--mutation-magnitude` | Defaults 0.2, 0.1 and 0.08. Comparison requires positive rate and magnitude. |
| `--sample-interval`, `--history-limit` | Defaults of 300 ticks between samples and 600 retained samples. |
| `--ticks`, `--max-work` | Default 18,000 ticks per condition and 100,000 ticks total. Multiply by one condition normally, two with `--compare` or three with `--compare --isogenic`. |

The [paired study limits](STUDIES.md#cli-and-file-formats) apply when using `--seeds`.
