# The berry patch nobody ate

In [The Eighth Animal](../THE_EIGHTH_ANIMAL.md), adding two plants saves seven of eight animals but costs Pip his life. One of those plants, L7, can change who survives even if it disappears after a single step with all its food intact.

![Two maps compare each planting site alone and with L7. At 55 sites the group gains survivors while Pip is lost.](results/patches.svg)

```sh
npm run discover -- patches --check
```

## Separate the two plants

Restore seed 31 at tick 120, including cached decisions and the random states for ecology, inheritance and climate. For each legal site other than L7, plant there alone, then replay with both plants in a single edit sorted by cell. The 154 sites include D7, the starting placement, plus the 153 alternatives in the interactive case. Count only the original eight at tick 240.

Adding L7 improves survival at 114 of 154 sites, ties at 38 and worsens it at two. Pip goes from alive to dead at 64 sites, **55 of them group improvements**. The reverse happens at L2 and F6. No single placement in the sweep saves all eight. Twenty pairs do.

## Remove the plant before it feeds anyone

Drop the other plant entirely. Test each possible one-step visit by L7, starting at ticks 120 through 239. **Only 123 → 124 changes the survivor list.** This is a deliberately selected exception.

| Treatment | Original survivors at 240 | Pip’s first meal after 120 | Pip’s fate |
| --- | --- | ---: | --- |
| No planting | 1, 2, 4, 5, 8 | 160 | Alive |
| L7 from 120 | 1, 2, 3, 4, 5, 7 | 210 | Starves at 237 |
| L7 for 123 → 124 | 1, 2, 3, 4, 5 | None | Starves at 228 |

Only Bramble (#7) can see the brief plant. At removal it still holds 95 units. At tick 128 Bramble pursues its remembered location instead of wandering. This skips a random draw. At 129 Clover gets the same observation in both runs and takes different actions.

Pip never sees L7 in a decision. At tick 132 his observations already differ. Replaying just that decision with the pulse observation and the untouched random input restores his untouched action. His positions first differ at 133.

At 160 Pip is **9.63 units** from the plant at F5 in the control and **10.26** after the pulse. Feeding requires a distance of at most 10. Pip eats only in the control. One step later Fern (#3) feeds there in both. The replay isolates the effect on one decision. Later competition and shared randomness remain intertwined.

[Experiment](../../scripts/discoveries/patches.ts) · [Decisions, meals and all placements](results/patches.json) · [All experiments](README.md)
