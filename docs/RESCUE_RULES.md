# Ecosystem Rescue rules and recorded solutions

A rescue opens paused. Inspect a creature or the terrain first. Activate a paid tool when you are ready to change the habitat. Planting adds edible food, the shallow-water tool changes traversability, and regrowth changes how fast existing plants refill. You can save an unfinished rescue and return at the same moment.

## What to watch

| Rescue | First observation | When it finishes |
| --- | --- | --- |
| Meadow refuge | The grass is green but the meadow holds no edible food. Look for a cluster of hungry grazers before choosing a planting site. | At the 10-second deadline, at least five creatures must be alive and that minimum must have held for the last three simulated seconds. |
| The lean season | Several families gather around depleted sites. Inspect their distribution before deciding whether to refill those sites faster or plant elsewhere. | At the 12-second deadline in recovery, at least three of the starting families must still be represented, with that minimum held for the last three simulated seconds. |
| Open shore | The eastern half of the wetland has lost its food plants. Look at the deep water beside the inhabited shallows. Edible plants can grow in shallows. | Two cells that began as deep water must stay shallow for three simulated seconds. At least one natural birth must occur during the attempt. Both conditions must be met within 12 simulated seconds. |

All three cards use a 0.1-second timestep. An authored challenge inherits its own starting world's timestep. Pausing stops the clock and a placement itself consumes no simulated time.

## Recorded approaches

Each approach uses ordinary paid actions at the start of the attempt. Each was run through the CLI and checked against a full replay. Coordinates count from the upper left, starting at one. Only the **curated maps** have these verified solutions.

| Rescue | Successful approach | Another successful approach | Equally expensive insufficient approach |
| --- | --- | --- | --- |
| Meadow refuge, seed 24 | Plant at column 2, row 11 near the grazers. For 2 credits the group consumed 89.47 units across 52 feeding events. All six lived to the deadline. | Plant at column 7, row 10. Five grazers reached the deadline after 40 feeding events. | Plant at column 7, row 2, far from this group. All 85 food units remained untouched. Four grazers lived, two starved, and the five-creature hold had fallen to zero at the deadline. |
| The lean season, seed 0 | Change base regrowth to 7 for 5 credits. Three of ten original families survived at world tick 255. Their count stayed at or above three for the whole attempt. | Plant at column 5, row 9 and column 12, row 6. Three families survived for 4 credits, leaving one credit. | Base regrowth of 4 also cost 5 credits. Two families survived. At the deadline these plants actually held *more* food (15.09 units) than in the winning regrowth run (8.56 units). |
| Open shore, seed 11 | Shallow columns 9 and 10 in row 7. Plant on the new shallow in column 9. After 9.5 seconds, the community numbered 13 and had recorded a natural birth. | Plant on the other new shallow in column 10. A birth was recorded at 10.8 seconds with 12 creatures alive. Both approaches cost 4 credits. | Shallow columns 2 and 3 in row 1 and plant in column 2. Both cells counted as restored throughout the 12 seconds. The attempt failed because there were zero births. Twelve creatures from four species still lived. |

**Without intervention**, Meadow refuge ended with four grazers and no food, The lean season with one starting family, and Open shore with zero restored cells and zero births. All three attempts failed. The first two deadline starts were at world ticks 132 and 135. Open shore started at tick 36.

For the shoreline examples, a separate tick-by-tick observation counted each distinct living creature whose center occupied one of the restored cells at the end of a tick. The counts were five for the first win, six for the second, and zero for the distant planting. The challenge measures new shallows and births. The observations identify creatures using those cells. They do not establish a bank-to-bank crossing or a cause for a particular birth.

### Seeded variants

Each explicit seed generates one bounded starting world. Seeded geography, initial placements and counts of creatures, rocks and resources can vary. The recipe advances at most 135 ticks before freezing the start. If preparation fails the error explains why. Structural validation does not certify a winning strategy.

A fixed sample used variant seeds 0, 1, 2 and 105 for every card. All twelve generated valid starts. The table reports **no-intervention outcomes** for every seed in that sample.

| Variant | Seed 0 | Seed 1 | Seed 2 | Seed 105 |
| --- | --- | --- | --- | --- |
| Meadow refuge | Failed, 3 grazers | Succeeded, 5 grazers | Succeeded, 6 grazers | Failed, 4 grazers |
| The lean season | Failed, 1 starting family | Succeeded, 3 families | Succeeded, 3 families | Failed, 0 families |
| Open shore | Failed, 2 births | Failed, 0 births | Failed, 2 births | Failed, 1 birth |

All four unedited wetlands had zero restored cells. Some meadow and dryland variants already meet their survival goal without a purchase. These outcomes cover the sampled seeds only.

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
node --import tsx scripts/challenge.ts run --scenario lean-season --alternative --output output/lean-season-alternate.json
node --import tsx scripts/challenge.ts run --scenario lean-season --shortfall --output output/lean-season-shortfall.json
node --import tsx scripts/challenge.ts verify --input output/lean-season-success.json --output output/lean-season-verification.json
node --import tsx scripts/challenge.ts run --scenario open-shore --solution --ticks 5 --output output/open-shore-paused.json
node --import tsx scripts/challenge.ts run --input output/open-shore-paused.json --output output/open-shore-result.json
node --import tsx scripts/challenge.ts definition --scenario open-shore --variant-seed 105 --output output/open-shore-105.json
```

For an authored challenge, supply a plan file to `run --input`. Its JSON is an array of up to 256 entries and 128 KiB. Each entry contains an absolute attempt-relative tick and one allowed action. Array order settles ordering within a tick. The following plan covers the curated meadow solution. The CLI uses zero-based row-major cell indices, so column 2 of row 11 is cell 181 on this 18-column map.

```json
[{"elapsed":0,"action":{"tool":"plant","cells":[181]}}]
```

The scenario recipes are in `src/challenges/scenarios.ts`, and the recorded ordinary actions are in `curatedSolutions.ts`. `ChallengeDefinition.ts` validates rules and measures starting conditions. `Challenge.ts` owns deductions, objective streaks, status and replay. Both the browser worker and `scripts/challenge.ts` call this runner. [Challenge engine and evidence contract](CHALLENGE_RULES.md)
