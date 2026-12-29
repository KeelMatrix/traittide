# A feeding advantage disappears at one unit per tick

Increase a plant’s growth rate from 9.999 to 10 units per second. Across 32 matched worlds, total food consumed rises from 13,345.376 to 13,357.721 units. Survivors fall from **88 to 64** out of 256 starting animals per treatment. At the higher rate, **exactly #1 and #2 survive every time**.

![Each column represents one seed. At least one of IDs 5–8 survives in every column at 9.999 units per second. Only IDs 1 and 2 survive in all 32 worlds at 10.](results/ration.svg)

```sh
npm run discover -- ration --check
```

## Why the decimal matters

Place eight animals and one plant in a clear 100 × 100 arena. All can see across it. Use seeds 1–32, metabolism 4, a capacity of 80 and an unreachable reproduction threshold of 160. IDs 1–4 use the plain forager policy and 5–8 the cooperative policy. Turn off donations, leaving the ability to follow an ally’s food memory. Count survivors after 36 seconds.

1. At 0.1 seconds per step, an empty plant regrows **0.9999 or 1** before sensing. [Observations](../../src/engine/Observation.ts) require at least one unit.
2. Decisions last up to five ticks. A cached eating action can still take a fraction of a unit. At the lower rate, 6,197 transfers occur on steps when the plant holds less than one unit after regrowth. At 10 there are zero.
3. At 10 the plant is always detectable when decisions are made. The [engine](../../src/engine/Simulation.ts) feeds eligible animals in ascending ID order. Lower IDs can exhaust the supply before later IDs get a turn.

## Try to break the effect

Each cell gives total survivors among **IDs 1–4 / IDs 5–8** across the same 32 seeds. Each group starts with 128 animals across those worlds.

| Condition | 9.999 | 10 |
| --- | ---: | ---: |
| Original policies, donations off | 26 / 62 | 64 / 0 |
| Both use plain foraging | 72 / 7 | 64 / 0 |
| Exchange the two policies | 102 / 0 | 64 / 0 |
| Allow donations | 24 / 63 | 64 / 0 |
| Decide every tick | 64 / 0 | 64 / 0 |
| Halve the step, decide every 10 ticks | 33 / 48 | 28 / 60 |

The later group also leads at rates 8, 9 and 9.99 with original policies. At 9.999, cooperative agents acquire a remembered target from an ally 1,827 times. Switching policies changes both information access and later random draws. The comparisons cannot assign a survival benefit to any one borrowed memory.

The sharp reversal depends on a visibility threshold, cached actions and fixed processing order. Halving the step preserves the half-second decision interval but also changes movement, bite sizes and memory duration in seconds. This is a sensitivity test of the simulator. A general benefit of cooperation would be a much stronger claim.

[Experiment](../../scripts/discoveries/ration.ts) · [All 480 trials and event totals](results/ration.json) · [All experiments](README.md)
