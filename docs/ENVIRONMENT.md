# Environmental change

Living Worlds starts with a tick-driven seasonal cycle. Under the world picker’s environment settings, choose a constant environment for a control or **Family grove** for a smaller, longer-running observation. The default mixed community starts with 54 creatures. Family grove begins with 30, including one hunter, a population cap of 120, a reproduction threshold of 95, base metabolism of 0.6, maximum age of 120 simulated seconds and base food regeneration of 0.9 units per second. Every introduction after creation comes from a recorded user command.

## Read the habitat

The map is divided at its horizontal and vertical midpoints. At a dividing line, a point belongs to the east or south side. The environmental reading applies to the interval that starts at the displayed tick. Each cycle is 360 ticks, or 12 simulated seconds at the standard step size.

| Cycle offset | Seasonal phase | Dry spell in the selected quadrant | Local event multiplier |
| --- | --- | --- | ---: |
| 0–119 | Growth | None | 1.00 |
| 120–149 | Scarcity | Onset | 0.45 |
| 150–239 | Scarcity | Peak | 0.12 |
| 240–299 | Recovery | Recovering | 0.75 |
| 300–359 | Recovery | Ended | 1.00 |

The other three quadrants keep a local event multiplier of 1. At offset 120 the climate stream chooses the affected quadrant uniformly. A region can experience repeated spells. Growth, scarcity and recovery repeat at fixed tick offsets. The region is stochastic. Pausing and closing the world preserve its tick.

A plant gains **base regeneration × site factor × seasonal factor × local event multiplier** food units per simulated second, up to its capacity. Drylands has a 0.45 site factor. Elsewhere fertile cells have 1.25 and other cells have 1. Each quadrant has a seasonal exposure, 0.70 northwest, 1.00 northeast, 0.85 southwest and 1.15 southeast. Multiply exposure by 1.00 in drylands, 0.80 in meadow or the classic arena, and 0.55 in wetlands to find that location’s sensitivity. Its seasonal factor is 1 plus sensitivity times the phase coefficient, +0.45 during growth, −0.80 during scarcity and +0.22 during recovery. In constant mode both seasonal and local event factors stay at 1.

For example, take base regeneration 1 in the northeast at the peak of its own dry spell. A dryland plant regains 1 × 0.45 × 0.20 × 0.12 = 0.0108 units per second. A fertile wetland shore regains 1 × 1.25 × 0.56 × 0.12 = 0.084. Available food also depends on feeding and plant capacity. There is no separate weather damage or energy subsidy. Weather changes the refill rate only. A brush edit can add vegetation or change a base rate while these temporary multipliers continue to apply. Sanctuary protection and ordinary starvation and aging rules keep their usual meanings.

## Reproduction evidence

The engine owns the schedule in `src/engine/Environment.ts`. One independent Mulberry32 stream starts at the unsigned experiment seed XOR 0x73a9d44b and advances once per dry-spell onset. Ecological and genetic decisions use separate streams. Personal names, tracking and redraws consume zero climate draws. The checkpoint retains the current phase boundaries, most recent affected region, event stage and count, and the exact next-draw state. Restore validates these against the seed and saved tick in constant work.

Each experiment result carries the complete regional sequence in `environment.dryRegions`, one digit per onset. Digits 0, 1, 2, 3 mean northwest, northeast, southwest, southeast. With a 10-million-tick result ceiling, the sequence has at most 27,778 digits. Together with the initial recipe, engine version, tick and command log it identifies every pressure that governed regeneration. Paired studies share one exogenous schedule per seed across their conditions. A replay compares the recomputed measurements as well as the fingerprints.

Measurement and study CSV files include the engine version, mode, phase, dry stage, active region and cumulative number of spells. The final column spells out newly affected quadrant names since the preceding retained row of that condition. The first row includes earlier spells even when metric samples have aged out. A completed study summary row includes the entire regional schedule for that condition. JSON also contains the full recipe and intervention log needed for replay.

To run one family grove from a terminal, print its ordinary experiment result with this command.

```powershell
node --import tsx scripts/headless.ts --biome wetlands --community family-grove --seed 24 --environment seasonal --ticks 3600
```

For mutation-enabled and disabled conditions sharing the same environmental schedule, run this command.

```powershell
node --import tsx scripts/natural-selection.ts --biome wetlands --community family-grove --environment seasonal --seeds 0,24,42 --ticks 900 --stdout
```

## Illustrative cohort

The fixed cohort contains every combination of three biomes and seeds 0, 24 and 42. Each seasonal and constant pair starts from the same family-grove recipe, terrain, founder positions and genomes. Each simulation runs 3,600 ticks. The comparator changes only the environmental mode. Reproduce all 18 trajectories and their measurements with the following command.

```powershell
node --import tsx scripts/observe-ecology.ts
```

Each seasonal run experienced ten dry spells and began with 22 heritable founder lineages. Births and deaths count every species. Lineages and maximum generation count heritable foragers. A redistribution counts a quadrant gaining at least three living creatures and at least 15 percentage points of total population share between two 120-tick censuses. Births, deaths and movement can all contribute.

| Biome | Seed | Population, seasonal | Population, constant | Births | Deaths | Living / extinct lineages | Max generation | Redistributions |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Meadow | 0 | 32 | 18 | 39 | 37 | 8 / 14 | 2 | 0 |
| Meadow | 24 | 9 | 35 | 47 | 68 | 2 / 20 | 2 | 0 |
| Meadow | 42 | 35 | 56 | 54 | 49 | 10 / 12 | 3 | 0 |
| Drylands | 0 | 4 | 7 | 15 | 41 | 1 / 21 | 1 | 1 |
| Drylands | 24 | 2 | 4 | 12 | 40 | 0 / 22 | 2 | 0 |
| Drylands | 42 | 4 | 3 | 11 | 37 | 1 / 21 | 1 | 2 |
| Wetlands | 0 | 33 | 47 | 42 | 39 | 10 / 12 | 2 | 2 |
| Wetlands | 24 | 26 | 14 | 49 | 53 | 7 / 15 | 4 | 0 |
| Wetlands | 42 | 21 | 11 | 38 | 47 | 6 / 16 | 2 | 3 |

Drylands seed 24 lost all heritable lineages by tick 3,600 while two creatures of other species remained. Wetlands seed 24 reached the fourth descendant generation. Drylands seed 42 recorded two qualifying regional changes. None of these observations establishes why an individual moved, why a lineage persisted, or whether an inherited difference conferred an advantage.

The command also measures mean food units per plant in the first affected quadrant at onset, recovery onset and the spell’s end (ticks 120, 240 and 300). For the northwest in seed 24, the readings were 17.77 → 12.80 → 12.84 in meadow, 0.82 → 0.28 → 0.98 in drylands and 11.44 → 8.08 → 7.49 in wetlands. Recovery raised the local refill rate across all three worlds. Consumption and the remaining food differed.
