# A threat response shifts in a world without hunters

Imagine ranking genes by how much their population averages changed. In 12 of 64 new worlds, the biggest shift was in a gene for avoiding hunters. **Those worlds never contained a hunter.**

![Changes in eight gene means across seeds 33–96. Threat avoidance leads in seven runs and threat distance leads in five.](results/inheritance.svg)

```sh
npm run discover -- inheritance --check
```

## Account for every family

Take seed 42, the first follow-up world where a threat gene leads. Sixteen founders start with a mean normalized threat-distance gene of 0.791. Nine births occur. By tick 600 only three animals remain, one each from families 5, 14 and 15. Their values are 0.840, 0.851 and 0.830. The mean rises to 0.840 with **zero mutation**.

Each offspring inherits a copy of its parent’s entire genome. Multiply each founder’s gene value by its family’s final size, sum and divide by the final population. That calculation reconstructs every final gene mean to within 10⁻¹² across all 96 mutation-free runs. An unused trait travels with the rest of the genome.

## Check that the genes really are inactive

The [foraging rule](../../src/agents/EvolvedForager.ts) uses these genes to detect or steer away from visible threats. For each opening observation, replay the controller with one normalized gene set first to 0, then to 1. Keep everything else fixed, including the random input. Compare the complete action and resulting random state. Neither decision enters the simulation.

| Opening population | Observations | See a hunter | Changed by avoidance | Changed by distance |
| --- | ---: | ---: | ---: | ---: |
| 16 foragers | 1,536 | 0 | 0 | 0 |
| 14 foragers and 2 hunters | 1,344 | 427 | 301 | 427 |

The second row checks that the test can detect a response. Only the hunter-free worlds run for 600 ticks.

## Repeat the ranking

Use a constant 480 × 300 world with 18 patches, 16 heritable founders and 0.1-second ticks. Compare the absolute shift in each of eight normalized means. [Paired initialization](../../src/experiments/NaturalSelection.ts) checks identical environments and genomes before switching mutation off. The enabled condition uses rate 0.1 per gene and magnitude 0.08.

| Seeds | Threat gene leads without mutation | With mutation |
| --- | ---: | ---: |
| Exploratory 1–32 | 10 / 32 | 11 / 32 |
| Follow-up 33–96 | 12 / 64 | 13 / 64 |

No ties or population extinctions occurred. Founder values can be clipped at the edges of the normalized range. The genes start with unequal variation, so there is no reason to expect each to lead equally often. Family turnover can mimic a signal of adaptation. This experiment cannot separate chance from selection on linked traits.

[Experiment](../../scripts/discoveries/inheritance.ts) · [Per-seed changes and founder weights](results/inheritance.json) · [All experiments](README.md)
