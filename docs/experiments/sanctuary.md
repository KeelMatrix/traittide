# The refuge was gone before the first hit

Give animal #5 a sanctuary for one tenth of a second. Remove it before anyone gets hit. In seed 6 the hunter then follows exactly the same sequence of victims as it does with permanent protection, through tick 240.

![Victim timelines for no refuge, a one-tick refuge and permanent protection. Pulses starting at ticks 0, 1 and 2 change 69, 1 and 51 victim lists respectively.](results/sanctuary.svg)

```sh
npm run discover -- sanctuary --check
```

## Follow the hunter

Start at tick 0 with the [Clover Hollow recipe](../../src/experiments/CloverHollow.ts), seed 6, eight animals, hunter ratio 0.125, metabolism 1.5 and reproduction threshold 140. The [original lead](../THE_EIGHTH_ANIMAL.md#finding-another-mystery) suggested marking N9.

The [hunter](../../src/agents/controllers.ts) chooses the nearest visible prey. A sanctuary both hides prey from the hunter and blocks attacks inside the cell. At tick 0 the visible list starts with #5, then #1. Marking N9 hides #5. The hunter immediately moves toward #1. Neither branch lands a hit on that step. The ecological random states first differ at tick 11.

| Protection at N9 | Victims in order through tick 120 |
| --- | --- |
| None | #5, #4, #2 |
| Only 0 → 1 | #1, #6 |
| Only 1 → 2 | #5, #4, #2 |
| Only 2 → 3 | #1, #6, #4, #5 |
| Permanent | #1, #6 |

The hunter decides at 0, 2, 7, then every five ticks. Erasing a sanctuary leaves its last decision in force. The opening pulse and permanent branches have equal agent and food records after **every step** through 240. Their edit histories differ. By then both the untouched and protected branches have five kills. The protected branch loses #5 at 124, #4 at 154 and a newborn, #9, at 192.

## Does this travel?

Only **5 of 160** permanent single-cell placements change the founding victims in seed 6. For seeds 1–128, choose the nearest visible prey’s initial cell without looking ahead. Ten seeds have no visible prey at the start. In the other 118, compare each pulse with no edit at tick 120, counting only the seven founding prey.

The opening pulse changes 69 lists. **30 lose fewer animals, 16 lose more, and 23 lose the same number but different individuals.** Even among the 80 pairs with no opening hit and identical random states after step one, 48 lists change. Later pulses use the same cell, which the original prey may have left. Both occupancy and decision timing matter.

[Experiment](../../scripts/discoveries/sanctuary.ts) · [Hits, exclusions and seed records](results/sanctuary.json) · [All experiments](README.md)
