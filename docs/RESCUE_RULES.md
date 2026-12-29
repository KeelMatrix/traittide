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

The shoreline goals measure new shallows and births. Passing both goals does not establish a bank-to-bank crossing or a cause for a particular birth.

### Seeded variants

Each explicit seed generates one bounded starting world. Seeded geography, initial placements and counts of creatures, rocks and resources can vary. The recipe advances at most 135 ticks before freezing the start. If preparation fails the error explains why. Structural validation does not certify a winning strategy.

A fixed sample used variant seeds 0, 1, 2 and 105 for every card. All twelve generated valid starts. The table reports **no-intervention outcomes** for every seed in that sample.

| Variant | Seed 0 | Seed 1 | Seed 2 | Seed 105 |
| --- | --- | --- | --- | --- |
| Meadow refuge | Failed, 3 grazers | Succeeded, 5 grazers | Succeeded, 6 grazers | Failed, 4 grazers |
| The lean season | Failed, 1 starting family | Succeeded, 3 families | Succeeded, 3 families | Failed, 0 families |
| Open shore | Failed, 2 births | Failed, 0 births | Failed, 2 births | Failed, 1 birth |

All four unedited wetlands had zero restored cells. Some meadow and dryland variants already meet their survival goal without a purchase. These outcomes cover the sampled seeds only.

See [challenge rules](CHALLENGE_RULES.md) for objective definitions, costs, retention limits and the replay contract.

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
