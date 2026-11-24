# Rescue challenge rules

A challenge starts at a specific frame of a living habitat. Its terrain, plants and current reserves, creatures, ancestry, cached decisions, prior interventions, environmental phase, histories and three random streams come from the frozen checkpoint. The attempt's first boundary is elapsed tick 0. The world clock keeps its original tick. Closing a saved attempt leaves both clocks at the last save.

The definition fixes the objectives, their measured baselines, duration, budget, permitted actions and prices. Labels, bookmark names and the personal-world journal live outside the checkpoint. A shared definition includes the simulation's retained facts and tracked numeric identities. The title and description you enter for a challenge travel with its file. [Curated rescue cases and CLI](RESCUE_RULES.md)

## Reading an objective

Every objective has a minimum and a continuous hold in elapsed ticks. To express a hold or deadline in simulated seconds, multiply its ticks by the starting world's `config.simulation.fixedDeltaTime`. The underlying measurements are engine quantities.

| Quantity | Measurement at this boundary |
| --- | --- |
| Living creatures | All living agents across the four species. Includes introduced individuals. |
| Living non-hunters | Living foragers, cooperators and random agents. |
| Represented species | Count of the four species with at least one living member. |
| Living heritable families | Distinct lineage IDs among living heritable foragers. An introduced heritable founder starts a new family. |
| Surviving starting families | Distinct families with living members both in the frozen start and now. Any living member of that same lineage counts, including a natural descendant. Introducing a new founder cannot restore an extinct starting family. |
| Natural births during attempt | Current cumulative births minus births in the frozen start. Introductions have their own counter. |
| Food energy in plants | Sum of the current amounts across actual food sites. Consumption and regrowth both change it. |
| Food plants | Number of current resource sites. A depleted site remains a site. |
| Shallow crossing cells | Total current shallow cells, including any present in the frozen start. |
| Starting deep-water cells now shallow | Number of currently shallow cells that were deep water in the frozen start. Painting a dry cell shallow leaves this measure unchanged. |
| Sanctuary cells | Total currently marked cells, including any present in the frozen start. The existing sandbox hunting protection applies to prey inside them. |

A hold of zero uses the current measurement. A hold of three requires three whole qualifying intervals, starting when the value first meets the minimum. For example, reaching two plants at elapsed tick 7 and keeping both through tick 10 earns three ticks. An accepted intervention that breaks the threshold resets the streak immediately. Re-establishing it at the same tick starts a fresh streak at zero. Additional edits, watching the map and pausing earn zero ticks. A start already above the minimum begins with a streak of zero.

The runner checks all objectives at creation, after each simulation tick and after each accepted intervention. **Immediate** completion succeeds at the first qualifying boundary, including elapsed tick zero. **Deadline** completion evaluates success after exactly the configured number of simulation ticks. All objectives and the required environmental phase must match at the same success boundary. The phase requirement applies at evaluation. A metric can accrue its hold through several phases.

The final tick evaluates success first. Any remaining active attempt then fails. Actions submitted after a terminal boundary are rejected. Explicit abandonment ends an active attempt at its current tick. Finishing with an empty population follows the chosen objectives and deadline. A fresh retry gets a separate attempt identity.

## Paying for interventions

A habitat gesture is one ordered transaction. Its price is the tool's unit cost times the number of changed cells. For an introduction, each selected cell introduces one individual of the chosen species. For removal, one paid cell removes the plants or rock centers in that cell. A change in base regeneration costs one unit price and sets the base to a value between 0 and 10. Biome, seasonal and regional modifiers continue to apply.

Every cell in a paid brush must change. If any cell is already in the requested state, has nothing to remove, or fails the ordinary habitat geometry or capacity rules, the whole gesture is rejected. The budget, world state, RNG, accepted-command log and objective streaks stay intact. Repeating a regrowth value also costs nothing and produces a rejection. Multiple accepted gestures at one tick receive increasing sequence numbers. The runner applies and evaluates them in that order. A success can close an immediate attempt between two gestures at the same tick.

Inspection, camera controls, playback speed and pausing are free. Measured attempts offer no undo. Sandbox editing retains its original undo history.

## Files and evidence

| File | Contents and use |
| --- | --- |
| Challenge definition, version 1 | Frozen start checkpoint, engine and rules versions, identity, objective baselines, rules and descriptive text. Starting it produces a fresh attempt. |
| Unfinished attempt, version 1 | Definition plus current checkpoint, attempt identity, ordered interventions with elapsed and absolute ticks and charged costs, current measurements, budget and continuous streaks. Opens paused. |
| Challenge result, version 1 | The completed or abandoned attempt, including its final checkpoint and terminal measurements. An abandonment records its elapsed tick separately from the claimed outcome. |

Engine 1.4.0, challenge rules version 1 and checkpoint schema 2 are required. A compact deterministic ID indexes a definition. Comparisons also check the entire canonical frozen start and rules. Equal titles or seeds do not establish comparability. Changing a title alone preserves comparability. Changing the terrain, tick, inherited population, even an unused allowed tool price, or any objective changes the underlying comparison.

The recalibrated curated cards produce new identities. Imported files still supply their own complete start and rules. For example, checking a previously exported Meadow refuge result evaluates the population or food objective specified in that file. Loading a title from the current card catalog is never part of verification.

Verification restores the frozen checkpoint and replays only the attempt's accepted actions and elapsed ticks. It recomputes every debit, streak, environmental check and outcome. The original and recomputed evidence remain available separately. A mismatch identifies the first differing field or rejected action. Verification includes the entire ending checkpoint, including hidden decision caches, RNG and chronicle. Resuming verifies the saved evidence and continues the reconstructed boundary state. This does not require replaying any ticks preceding the frozen start.

A matching replay establishes that the supplied start and interventions produce the reported observations under these rules. Anyone with a different start or command plan can produce another file. The formats provide reproducibility and structural checks, not authentication of the author or proof that a scenario has a winning strategy.

## Work and retention limits

| Limit | Value |
| --- | --- |
| Frozen start | 2 MiB of compact UTF-8 checkpoint JSON, up to 512 prior world commands, generated habitat with the current built-in controller registry |
| Portable file | 12 MiB of UTF-8 JSON per definition, unfinished attempt or result |
| Attempt horizon | 1–3,600 ticks, ending by world tick 10,000,000 |
| Population and compute | Maximum configured population 512 and at most 1,000,000 population-cap × attempt ticks |
| Retained samples | At most 700 projected metric samples and 700 genetics samples. Projection uses the existing histories, sample interval, history limit and requested duration. |
| Goals | One to four different measurable objectives with positive thresholds, integer thresholds for counts, hold lengths from zero to the attempt duration |
| Actions and budget | Up to 256 accepted commands, up to 64 unique cells per brush, budget 0–1,000, positive integer tool prices 1–100 |
| Descriptions | Printable title 1–80 characters and description up to 480 characters |

The limits apply before playing, including for a copied My World. They reserve space for the frozen and current checkpoints and bound replay work. A budget of 1,000 can purchase at most 1,000 changed cells, which also bounds newly introduced lineage records. Food/geometry limits, the chronicle's own retention and the 512-agent cap continue to apply. Validation rejects logically impossible original-family counts, unreachable deadline phases, thresholds above physical bounds, and combinations whose necessary purchases exceed the budget. Structural checks leave competing resource use, emergent population dynamics and general solvability to actual play.

The shared types, constructor, identity comparison and work checks live in `src/challenges/ChallengeDefinition.ts`. Mutation, continuous intervals, capture, replay and verification live in `src/challenges/Challenge.ts`. Both browser and Node use those modules. Focused regressions exercise rejected-command purity, same-tick precedence, exact copied state, pruning, continuation and tampered claims.

## Bounded capacity probe

Native Node 26.7.0 on Windows completed this 700-tick fixture with 320 starting heritable foragers, 400 plants, all 256 command slots used, 512 living individuals at the end and 700 entries in both histories. The frozen start measured 532,630 bytes. The whole ending evidence measured 2,580,405 bytes and matched full replay. Sizes are compact serialized UTF-8 bytes.

```powershell
npx.cmd vitest run src/tests/challenge.test.ts --maxWorkers=1
node --import tsx --input-type=module -e "import{Simulation}from'./src/engine/Simulation.ts';import{createChallenge,ChallengeSession,verifyChallenge}from'./src/challenges/Challenge.ts';import{livingWorldConfig}from'./src/experiments/livingWorld.ts';let c=livingWorldConfig('wetlands',24);Object.assign(c.simulation,{maxPopulation:512,historyLimit:700,sampleInterval:1});Object.assign(c.agents,{population:320,hunterRatio:0,cooperativeRatio:0,randomRatio:0});c.resources.count=400;const s=new Simulation(c),d=createChallenge(s.checkpoint(),{title:'Retention check',description:'',duration:700,budget:1000,completion:'deadline',requiredPhase:'any',objectives:[{metric:'foodSites',min:1,holdTicks:700}],costs:{regeneration:1}});const r=new ChallengeSession(d,'capacity');for(let i=0;i<256;i++)r.intervene({tool:'regeneration',value:1+i%2});r.step(700);const e=r.evidence();console.log('bytes',Buffer.byteLength(JSON.stringify(d.start)),Buffer.byteLength(JSON.stringify(e)),'retained',e.checkpoint.history.length,e.checkpoint.genetics.history.length,'pop',e.progress.measurements.population,'commands',e.commands.length,'verification',verifyChallenge(e).matched);"
```
