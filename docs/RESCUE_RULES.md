# Ecosystem Rescue rules and recorded solutions

A challenge opens paused at a frozen world tick. You can look around before spending credits. Habitat tools change the same creatures, food and terrain as in Living Worlds. Resume or step to see what happens. A challenge's elapsed clock starts at zero, even when a plant is already depleted or a family has several generations at the start.

## Three rescues

The built-in scenarios below each have a recorded successful attempt, an equally expensive insufficient attempt and a run with no interventions. Each recording uses ordinary challenge commands. The original evidence and a replay from the frozen checkpoint matched for all nine attempts. Coordinates below count columns from the left and rows from the top, starting at one.

| Challenge | Frozen circumstances | Recorded solution | Result |
| --- | --- | --- | --- |
| Meadow refuge, meadow seed 24 | At world tick 24, six grazers remain and the last four food sites have been removed. The plants hold zero food. Budget 4, deadline 75 elapsed ticks. | Plant one patch in column 3, row 7 near a grazer. Cost 2. Run for eight ticks. | Succeeded at world tick 32. One plant had 53.72 units left, all six creatures were alive and plant reserves had stayed above the required 12 units for eight ticks. |
| The lean season, drylands seed 0 | The world is already in scarcity at tick 135. Four food sites and ten living heritable families remain. Budget 5. At tick 255, check how many starting families are still represented. | At elapsed tick zero raise base regrowth from 0.2 to 10 units per second for 5 credits. Run through recovery onset to the deadline. | Succeeded at elapsed tick 120. Three starting families remained, plant reserves totaled 14.25 units and the three-family minimum held for the entire attempt. The requirement was 30 continuous ticks at the deadline in recovery. |
| Open shore, wetlands seed 11 | A community occupies both banks at world tick 36. The wetland has 35 shallow cells. Budget 4, deadline 90 elapsed ticks. | Paint two adjacent deep-water cells as shallow crossings in columns 9 and 10 of row 7. Cost 1 per cell. Resume. | Succeeded at elapsed tick 12. Two cells that started as deep water were traversable shallows. Four species remained. Both the two-cell objective and the three-species minimum held for 12 ticks. |

| Challenge | Insufficient intervention with the same expenditure | Without intervention |
| --- | --- | --- |
| Meadow refuge | Plant at elapsed tick 70 instead. The plant still holds 60 units at the deadline, but the qualifying window is only five ticks. | Six creatures still live. Food stays at zero for all 75 ticks and the objective fails. |
| The lean season | Set base regrowth to 4. Two starting families remain at tick 255 and plant reserves total 13.87 units. | One of the ten starting families remains and plant reserves total 2.00 units. |
| Open shore | Paint columns 9 and 11 of row 7. Both become shallow. Only column 9 started as deep water, so one qualifying crossing remains at the deadline. | All four species remain at the deadline, but zero deep-water cells were restored. |

Open shore measures the changed cells and the current species count. It does not count trips across a ford. The lean season counts descendants with a starting family's identity. The measurements describe these particular attempts and seeds.

A procedural variant takes an explicit unsigned 32-bit seed. It changes seeded geography and starting placements. It also varies the initial population, resource site count and rock count using the seed. Each selection generates one small world, advances it at most 135 ticks and freezes the resulting checkpoint. If generation or rule checks fail, the interface reports the problem. Variants and challenges shared by other users have a structural check. Only the three built-in maps above have these recorded solutions.

## What an objective measures

All objectives are lower bounds. A challenge can combine up to four different measurements. All must qualify together. The runner observes the initial boundary, every simulated tick and each accepted intervention.

| Measurement | What counts |
| --- | --- |
| Population and living non-hunters | Current living creatures. Population includes all four species. Living non-hunters includes foragers, cooperators and random walkers. An accepted introduction immediately enters these counts. |
| Represented species | Number of species that currently have at least one living creature, from zero to four. |
| Living heritable families | Distinct heritable-forager lineage IDs among living creatures, including introduced family roots. |
| Surviving starting families | Distinct lineages alive both now and when the challenge began. A descendant preserves its lineage even after its parent dies. An introduced family has a new lineage ID. |
| Natural births during attempt | Current cumulative natural births minus the count in the frozen start. Introductions and earlier births contribute zero. |
| Food energy and plant sites | Sum of the energy currently held in all food plants, or the number of existing sites. An empty plant remains a site. Planting adds a full site. Feeding depletes its reserve, and actual local regeneration refills it. |
| Shallow crossing cells | Number of terrain cells currently shallow. Restored crossings additionally require that the same cell started as deep water. |
| Sanctuary cells | Current number of marked cells. The sanctuary rule prevents hunting of prey inside these cells. |

A hold of one tick requires the measurement to qualify at both ends of a completed simulation interval. A valid edit can establish a threshold or reset a hold, but it adds zero elapsed time. Holds count from the start of this attempt. The required phase, if present, is checked at the completion boundary. The objective can start accumulating its hold in an earlier phase.

**Immediate** completion succeeds on the first qualifying boundary. **Deadline** completion checks every objective and the required phase exactly when elapsed time reaches the defined duration. Success takes precedence on that boundary. Otherwise the attempt fails at its deadline. Explicit abandonment ends an active attempt at the current boundary. Terminal attempts stop advancing. A retry starts a new attempt ID from the same frozen world.

## Credits and files

The price table belongs to the definition. Painting or removing costs the listed unit price for each distinct changed cell, including cells in a single brush stroke. Removing several plant or rock centers within one cell pays that cell's price once. Each introduced creature pays one cell's introduction price. An allowed base-regrowth change costs its listed flat price per accepted change in the range 0–10. A brush containing a no-op cell is rejected as a whole. An unaffordable, forbidden or geometrically invalid operation leaves the world, credits and objective streaks intact. Viewing, panning and changing playback speed are free. Measured attempts have no undo.

A definition contains the full starting checkpoint, versions, title, description, thresholds, initial measurements, allowed tools, prices, time limit and budget. Creating one from a personal world copies the current ecosystem and its recorded engine facts. Personal names, display settings and bookmark labels live in the personal-world envelope and are excluded. The author's title and description are deliberately shared text. A rules or starting-state change defines a different challenge. Comparison uses the entire canonical starting state and rules as well as the short identity.

An unfinished attempt adds its current checkpoint, attempt identity, ordered interventions with both clocks, spent and remaining credits, objective streaks and status. A result records the same evidence for a terminal attempt. Verification replays interventions at their original ticks and sequence, checks the recorded costs and measures the terminal state again. A matching result is a reproduction of the supplied starting state and rules.

| Limit | Value |
| --- | --- |
| Frozen checkpoint and history | 2 MiB, up to 512 pre-attempt commands |
| Horizon | Up to 3,600 additional ticks within the engine's 10,000,000-tick ceiling |
| Simulation work | Configured population cap up to 512, at most 1,000,000 population-cap × attempt ticks |
| Rules | 1–4 objectives, unit costs 1–100, budget 0–1,000 |
| Accepted interventions | 256 per attempt, up to 64 distinct cells per gesture |
| Portable challenge file | 12 MiB UTF-8 JSON |
| Local rescue shelf | 12 definitions, attempts and results combined, up to 48 MiB of encoded files per origin |
| Text | Title up to 80 printable characters, description up to 480 |

## Headless reproduction

Run each line from the repository root. Use fresh output filenames. Existing files are preserved. The CLI writes JSON to stdout and diagnostics to stderr. Verification returns exit code 0 for a match, 2 for a mismatch and 1 for an invalid request or file.

```powershell
node --import tsx scripts/challenge.ts list
node --import tsx scripts/challenge.ts definition --scenario lean-season --output output/lean-season-definition.json
node --import tsx scripts/challenge.ts validate --input output/lean-season-definition.json
node --import tsx scripts/challenge.ts run --scenario lean-season --solution --output output/lean-season-success.json
node --import tsx scripts/challenge.ts run --scenario lean-season --shortfall --output output/lean-season-shortfall.json
node --import tsx scripts/challenge.ts verify --input output/lean-season-success.json --output output/lean-season-verification.json
node --import tsx scripts/challenge.ts run --scenario open-shore --solution --ticks 5 --output output/open-shore-paused.json
node --import tsx scripts/challenge.ts run --input output/open-shore-paused.json --output output/open-shore-result.json
node --import tsx scripts/challenge.ts definition --scenario open-shore --variant-seed 105 --output output/open-shore-105.json
```

For an authored challenge, supply a plan file to `run --input`. Its JSON is an array of up to 256 entries and 128 KiB. Each entry contains an absolute attempt-relative tick and one allowed action. Array order settles ordering within a tick. The following plan covers the curated meadow solution. The CLI uses zero-based row-major cell indices, so column 3 of row 7 is cell 110 on this 18-column map.

```json
[{"elapsed":0,"action":{"tool":"plant","cells":[110]}}]
```

The scenario recipes are in `src/challenges/scenarios.ts`, and the recorded ordinary actions are in `curatedSolutions.ts`. `ChallengeDefinition.ts` validates rules and measures starting conditions. `Challenge.ts` owns deductions, objective streaks, status and replay. Both the browser worker and `scripts/challenge.ts` call this runner. [Challenge engine and evidence contract](CHALLENGE_RULES.md)
