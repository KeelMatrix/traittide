# Paired mutation studies

The workbench measures how enabling mutation changes outcomes across matched starting conditions. Choose **Paired study** on the Living Worlds start screen, or open **Lab → Experiments → Paired study**. Choose a scenario, copy the current experiment draft, or load a saved study configuration. Editing study settings does not apply the live draft.

**Quick start** runs three paired seeds with 60 starting agents and 600 ticks (20 simulated seconds) per condition. It demonstrates the comparison workflow. Founders have cooldowns before reproduction, so very short runs can finish without any heritable offspring.

**Mutation example** runs cooperation with seed 42, 30 starting agents, 900 ticks (30 simulated seconds), and samples every 60 ticks. With the preset’s mutation settings, verification observed 15 heritable births, nine changed offspring and maximum descendant generation two in the enabled condition. The disabled condition also had 15 heritable births and zero changed offspring. One seed and a short horizon characterize this example only.

For each seed, TraitTide constructs a mutation-enabled and a zero-mutation condition. It checks exact equality of initial ecological state and founder genomes before running the control. For generated recipes this includes every actual terrain cell, resource and rock. Use **Copy experiment draft on start** after opening a Living World in Lab, or pass `--biome meadow`, `--biome drylands` or `--biome wetlands` in the CLI. The optional isogenic reference also changes founder diversity to zero, and its environment is checked against the enabled condition. Ecological random draws can differ after the trajectories diverge.

Choose **Study environment** to retain the source recipe, apply the seasonal model, or hold the environment constant. The pairs share the same initial climate stream and the same subsequent regional dry spells. Result JSON records every spell through the measured tick. Enabled and disabled populations can consume different food amounts in the same weather. See the [environmental model and preset measurements](ENVIRONMENT.md).

Studies run one condition at a time in a separate browser worker. Progress counts processed ticks against the full plan. Cancelling retains finished conditions and discards the unfinished one. Keep the tab open until the study finishes. The browser keeps the latest report when storage is available. Export JSON for a durable copy, especially for larger studies.

## Reading results

The outcome table includes every planned seed and condition. Final population, heritable population, forager extinction, births, deaths and living lineages come from the completed simulation. The plot uses one scale per selected measure across every displayed seed and condition.

Under **Inspect a matched seed pair**, select a seed with both conditions complete. The two plots share scales across conditions and show only recorded samples. Expand **Sample values** for the same observations in a table. A bounded history can omit early samples while still keeping its separately recorded initial and final measurements. **Initial and final genes** shows normalized means and variances. **Recorded founder lineages** shows living members, births and deaths by founder. The hereditary outcomes table separates heritable births, changed offspring and maximum generation from ecosystem totals.

Paired differences are enabled minus disabled for each seed. Only completed matched pairs contribute. The isogenic reference has its own rows and stays outside that comparison. Each metric includes its sample size, excluded count, arithmetic mean and sample standard deviation (divide by N−1). Sample standard deviation requires at least two usable pairs. Extinction is undefined when no heritable founders were present. Gene means, variances and diversity are undefined when no heritable foragers remain. A pair with either value undefined is excluded from that metric.

These differences describe this sample. Mutation, selection, drift and mortality can all affect the results. The study makes no automatic adaptation or significance claim.

## CLI and file formats

```sh
npm run natural-selection -- --scenario cooperation --seeds 42,43,44 --population 60 --ticks 600 --output output/study.json --csv output/study.csv
npm run --silent natural-selection -- --scenario cooperation --seeds 42,43 --population 30 --ticks 90 --isogenic --stdout
npm run natural-selection -- --scenario cooperation --seeds 42 --population 30 --ticks 900 --sample-interval 60 --output output/mutation-example.json
npm run --silent natural-selection -- --verify output/mutation-example.json
npm run natural-selection -- --help
```

Use `--seeds` for a paired study. The `--seed` option selects the single-seed workflow. Add `--isogenic` for the third condition. `--stdout` prints JSON and sends diagnostics to stderr. If the CLI process receives an interrupt during a paired study, it saves completed conditions with cancelled status and exits with status 130.

A study accepts 1–12 distinct unsigned 32-bit seeds, 1–18,000 ticks per condition, 1–500 starting agents, and a population cap of at most 2,000. It retains up to 160 history samples per condition. Work is bounded by 120,000 total ticks and 80 million ticks multiplied by the configured population cap. The CLI's `--max-work` budget may impose a smaller limit.

Version 2 study JSON contains setup, engine and genetics versions, status, and each completed result with its controller versions and fingerprints. An imported report must match the plan, horizon and initial conditions. The workbench derives summaries from the validated runs. CSV contains a row for every planned condition and leaves missing measurements blank.

The browser and CLI export compact JSON. Both warn if a report exceeds the 20 MB (20,000,000 UTF-8 bytes) import limit. The file retains every completed condition. To keep large studies verifiable in TraitTide, run smaller groups of seeds.

## Verify saved evidence

**Imported evidence** has passed file validation. **Freshly computed evidence** came from the current simulation. Evidence loaded from browser storage is also labeled separately. Verification status is computed in the current session.

Choose **Verify saved measurements** to replay the saved completed conditions in the worker. The original remains available to inspect and export, and **Export recomputed evidence** saves the replay separately. **Full measurement match** means the replay agreed exactly on configuration, commands, horizon, samples, final measurements, genetics data and fingerprints. Creation timestamps are excluded, and the recorded report status remains independent of the replay. A matching fingerprint by itself only checks that field. A saved measurement can disagree with a replay even when its fingerprint matches.

**Measurement mismatch** lists up to eight field differences. **Verification incomplete** reports how many saved conditions were actually checked. Verification of a cancelled or partial report checks only its saved completed conditions and displays the planned conditions without evidence. Use **Start new study** separately to run the full plan.

The CLI prints JSON with the same outcome, counts, and field differences. It exits with 0 for a full match of the saved conditions, 2 for a mismatch, 1 for input or execution errors, and 130 when interrupted.
