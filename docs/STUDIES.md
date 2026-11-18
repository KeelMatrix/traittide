# Paired mutation studies

The workbench measures how enabling mutation changes outcomes across matched starting conditions. Open **Experiments → Paired study** and choose a scenario, copy the current experiment draft, or load a saved study configuration. Editing study settings does not apply the live draft. The quick start runs six conditions for 600 ticks each with 60 starting agents.

For each seed, TraitTide constructs a mutation-enabled and a zero-mutation condition. It checks exact equality of initial ecological state and founder genomes before running the control. The optional isogenic reference also changes founder diversity to zero, and its environment is checked against the enabled condition. Ecological random draws can differ after the trajectories diverge.

Studies run one condition at a time in a separate browser worker. Progress counts processed ticks against the full plan. Cancelling retains finished conditions and discards the unfinished one. Keep the tab open until the study finishes. The browser keeps the latest report when storage is available. Export JSON for a durable copy, especially for larger studies.

## Reading results

The outcome table includes every planned seed and condition. Final population, heritable population, forager extinction, births, deaths and living lineages come from the completed simulation. The plot uses one scale per selected measure across every displayed seed and condition.

Paired differences are enabled minus disabled for each seed. Only completed matched pairs contribute. The isogenic reference has its own rows and stays outside that comparison. Each metric includes its sample size, excluded count, arithmetic mean and sample standard deviation (divide by N−1). Sample standard deviation requires at least two usable pairs. Diversity is undefined when no heritable foragers remain, and a pair with either value undefined is excluded from that metric.

These differences describe this sample. Mutation, selection, drift and mortality can all affect the results. The study makes no automatic adaptation or significance claim.

## CLI and file formats

```sh
npm run natural-selection -- --scenario cooperation --seeds 42,43,44 --population 60 --ticks 600 --output output/study.json --csv output/study.csv
npm run --silent natural-selection -- --scenario cooperation --seeds 42,43 --population 30 --ticks 90 --isogenic --stdout
npm run natural-selection -- --help
```

Use `--seeds` for a paired study. The `--seed` option selects the single-seed workflow. Add `--isogenic` for the third condition. `--stdout` prints JSON and sends diagnostics to stderr. If the CLI process receives an interrupt during a paired study, it saves completed conditions with cancelled status and exits with status 130.

A study accepts 1–12 distinct unsigned 32-bit seeds, 1–18,000 ticks per condition, 1–500 starting agents, and a population cap of at most 2,000. It retains up to 160 history samples per condition. Work is bounded by 120,000 total ticks and 80 million ticks multiplied by the configured population cap. The CLI's `--max-work` budget may impose a smaller limit.

Version 1 study JSON contains setup, engine and genetics versions, status, and each completed result with its controller versions and fingerprints. An imported report must match the plan, horizon and initial conditions. The workbench derives summaries from the validated runs. Use **Reproduce study** to rerun the plan and verify the fingerprints of saved conditions. Timing metadata is excluded from deterministic comparisons. CSV contains a row for every planned condition and leaves missing measurements blank.
