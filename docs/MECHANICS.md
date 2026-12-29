# TraitTide mechanics and metric definitions

Engine **1.4.0** uses abstract world, energy and simulated-time units. Interpret the results as observations about this artificial ecosystem.

## Time and processing order

The default fixed timestep is `1/30` simulated second. The UI scheduler changes the number of ticks executed, never their duration. A headless `step(N)` performs the same ticks as the worker. Agents are created with monotonically increasing IDs and processed in that stable order. Newborns act starting on the next tick.

Initialization, restoration and introductions index the current population. Each tick proceeds in this order.

1. Regenerate each food source, capped by its capacity.
2. Decide for agents due for an observation, or without a cached action. The default interval is five ticks, staggered by agent ID. Decisions see start-of-tick positions and detached state copies.
3. Apply validated steering, swept obstacle/world-boundary collision, movement costs, aging, and cooldowns.
4. Apply eating, attacking, sharing, and reproduction in stable ID order using post-movement positions. Agents at maximum age cannot act but can still be targeted until removal if their health and energy remain positive. Earlier interactions can affect later agents' eligibility.
5. Remove dead agents and append newborns.
6. Increment the tick and rebuild the spatial index so observers and the next decision see the same population and positions.
7. Advance the seasonal schedule and collect a sample when due.

ID ordering is an explicit model choice and can introduce tie-breaking bias. Controllers use cached decisions between observations; an agent can continue toward a target that moved or died, but the engine revalidates every interaction.

## World and perception

Positions are continuous. Agent centers keep four units of clearance from the world boundary and rocks. The engine checks the full movement segment for crossings. In generated habitats, it also sweeps a square clearance hull against deep-water cells. Rough terrain scales movement to 70% and shallow terrain to 55%, sampled at the start of the move. Creatures can occupy the same spot. [Biome rules and generation](LIVING_WORLDS.md)

Spatial hash cells are 80 units. Queries filter by exact center distance. The nearest 24 usable food sources, nearest 24 allies, nearest 24 threats/prey, and up to 16 nearby obstacle centers are exposed. Agent ties break by ID. Food is perceivable when its amount is at least one energy unit. Generated habitats expose the current ground and eight local passability probes reaching up to the lesser of 24 units and the agent's perception range. Obstacles do not occlude sight. Cooperative food memories can refer to locations beyond the recipient's direct perception range because they came from a nearby ally.

Actions contain steering, throttle, a behavior label, optional target/eat/attack/share IDs, reproduction, and bounded working-memory fields. Steering/throttle are finite and constrained, target IDs are validated, accepted memory is copied, and engine distance/energy/cooldown/species rules determine whether an interaction succeeds. Policies never receive mutable world references. Custom controllers are trusted code, not a security sandbox.

## Energy accounting

| Mechanic | Rule |
| --- | --- |
| Initial reserves | Seeded uniform 65–105 energy per initial agent; maximum 140 for foragers/cooperators/random walkers, 165 for hunters |
| Regeneration | Each source receives `base rate × ground factor × seasonal factor × local event factor × dt`, capped at its capacity. A classic constant world uses a factor of one for each modifier. This regrowth adds external energy. |
| Maintenance | Every living movement-phase agent loses `metabolism × dt`, including resting agents. |
| Movement | Lose `0.015 × actual displacement` energy. |
| Eating | Non-hunters within 10 units transfer `min(source energy, 24 × dt, remaining reserve capacity)` from a source to themselves. |
| Attack | Hunters within 13 units of prey outside sanctuary cells deal 32 health damage, pay one energy, and receive a 0.65-second cooldown. Initial health is 60. |
| Successful hunt | On the lethal hit, gain `prey current energy × predatorEfficiency`, capped at the hunter's maximum. Prey is removed during death processing. Efficiency below one and cap overflow dissipate energy; configurations above one deliberately model an external energy bonus. |
| Sharing | A cooperative donor above 60 energy, within 18 units of a living non-hunter, transfers up to 12 energy without loss, bounded by donor reserve and receiver capacity. Cooldown: one second. The default policy requests sharing only above 100 energy when an ally is below 45. |
| Reproduction | A living agent at its threshold and with no reproduction cooldown may reproduce below the population cap. Deduct eight energy, give 45% of the remainder to its child, retain 55%, then wait 20 seconds. Hunters require 1.1 times the configured threshold. No energy is created by birth. |
| Death | Health ≤0, energy ≤0, or age at/above inherited maximum. Remaining reserves are discarded. Cause precedence: predation, starvation, age. |

Initial energy and food are seeded external input. Regeneration is ongoing input. Movement, maintenance, attacks, reproduction costs, overflow, and discarded dead-agent reserves remove energy. This is an open energy system; eating and sharing are conservative transfers.

Traits initially vary deterministically: speed 90–110% of the setting, hunter speed additionally ×1.22; hunter perception ×1.12; maximum age 85–115% of the configured age. Offspring copy parent traits and controller. In the optional `heritable-forager` mode, founders receive individual behavioral genomes and each birth may mutate a copied genome using a separate genetics PRNG. Other traits and species retain their original inheritance behavior. Newborns begin with full health, age zero, and a 20-second reproduction cooldown. No lifetime learning is implemented.

## Controller rules

- **Random:** bounded random heading changes, wall/obstacle avoidance, incidental eating within reach, reproduction when eligible. It does not seek food or flee hunters.
- **Forager:** flee visible hunters; seek nearby food; briefly retain a recent food location; rest at high reserves if no food is perceived; otherwise wander. Request reproduction at the threshold.
- **Cooperative:** forager behavior plus surplus energy sharing and nearby allies' recent food memories. Threat avoidance takes priority over sharing.
- **Hunter:** rest above 85% of maximum reserve, otherwise pursue nearest perceived prey and request attacks. Wander slowly without prey. Request reproduction at its higher threshold.
- **Evolved forager:** eight validated parameters control food attraction, threat repulsion and activation radius, exploration, speed, resting reserves, memory duration, and reproduction preference. The offline genetic optimizer chooses the parameters; they remain fixed during each simulation. Uses the same observations, action validation, and lifecycle as other policies. See [EVOLUTION.md](EVOLUTION.md).
- **Heritable forager:** the same decision policy decodes each individual's eight-gene genome. Founder diversity and mutation at birth can alter the distribution of behaviors. Existing ecology determines reproductive eligibility; there is no in-world fitness ranking or artificial selection. Descendants retain their founder's lineage ID. See [NATURAL_SELECTION.md](NATURAL_SELECTION.md).

No collective pattern is scripted. Report sharing as a fixed policy, never as learned cooperation. Both evolutionary modes affect only forager behavior; neither trains cooperative behavior or alters physical rules. In-world evolution may produce drift, bottlenecks, extinction, or adaptation; gene changes alone do not distinguish these explanations.

## Metric definitions

| Metric | Definition |
| --- | --- |
| Population/species | Living agents after the completed tick |
| Mean/median energy, mean age | Across currently living agents; zero for an empty population |
| Available food | Number of sources with at least one energy unit |
| Food reserve | Sum of energy across all sources, including depleted sources below one unit |
| Births/deaths | Cumulative events since initialization; initial agents are not births |
| Death causes | Mutually exclusive cumulative causes using the stated precedence |
| Growth rate | `(current − initial) / initial / elapsedSeconds × 60`; zero at tick zero or with zero initial population. UI displays this as percent of the initial population per minute, not a rolling growth estimate. |
| Average survival | Mean age at death over agents that died, `null` before any death; excludes still-living agents and is therefore censored |
| Food consumed | Cumulative energy transferred from food sources, not a source count |
| Feeding events | Successful agent-food transfer ticks; continuous eating can generate multiple events |
| Hunting events | Successful lethal attacks; one per killed prey |
| Sharing events/energy | Successful nonzero transfers and their cumulative energy |
| Behavior distribution | Current number of agents with each cached behavior label |
| Behavior seconds | Sum of `dt` across agents in each behavior during movement; cumulative agent-seconds, not elapsed wall time |
| Average distance | Total cumulative displacement of all agents / all agents ever spawned, including dead agents |
| Tick cost/TPS | Measured worker engine cost and wall-clock throughput; excludes snapshot serialization, rendering, and scheduling overhead from the per-tick cost |
| FPS | Completed Canvas animation frames per measured wall-clock interval; background-tab throttling can lower it |

History is a bounded sliding window. Summary counters cover the whole run even when old samples have been discarded. Live charts receive a compact view of every retained sample. Checkpoints and JSON results keep complete samples.

The engine samples at tick zero and at each configured interval, before commands stamped with that tick. The final summary includes terminal commands. For example, introducing a creature at a sampled final tick raises the summary population by one while the regular sample still records the earlier count. CSV uses the summary for its final row and includes that tick once.

## Determinism and exports

Mulberry32 supplies every engine/policy random value. Heritable mode adds an independent Mulberry32 stream seeded by `(seed ^ 0x9e3779b9) >>> 0` for founder genomes and birth mutation, preserving ecological initialization. Seasonal worlds use a third stream seeded by `(seed ^ 0x73a9d44b) >>> 0` to choose a quadrant at dry-spell onset. All streams resume from checkpoint state. [Seasonal mechanics and measurements](ENVIRONMENT.md)

Entity creation, decisions, spatial traversal, sorting, and interactions use stable ordering. State-affecting 2D math uses fixed arithmetic routines to avoid observed native trigonometric differences between Node and Chromium. Rendering uses its own interpolation and native Canvas math; neither changes engine state.

An environment command with tick `T` applies after exactly `T` completed ticks and before the next tick. Multiple commands at the same tick retain recorded order. Commands at the final tick are applied before final summary/fingerprint capture. Pause, speed, pan, zoom, selection, and rendering frequency do not alter physical rules, so they do not need entries in the command log.

For equivalent state, preserve the starting configuration (including seed), engine and controller versions, tick count and ordered commands. Classic recipes use configuration version 1. A generated world uses configuration version 2 with the version 1 habitat generator. [Generated recipes and limits](LIVING_WORLDS.md)

**Import checks consistency.** A result file must fit within 20,000,000 UTF-8 bytes. The browser and headless CLI check the versions of configured controllers, the retained sample schedule, population accounting and cumulative counters. Heritable runs must agree on forager counts across both histories. Plausible but incorrect measurements can still pass these checks.

**Replay checks measurements.** With the original settings, a standalone replay starts at tick zero and compares the recorded evidence, excluding creation time and versions of unused controllers. [Paired studies](STUDIES.md) compare completed conditions against a fresh run. Changing the settings creates a variation.

**Fingerprints depend on serialization.** The engine computes a 32-bit FNV-1a fingerprint over JSON containing the tick, ecological random state, next agent ID, active configuration, agents, food, counters and cached actions. Heritable runs include genetic random state, lineage counters and genetics measurements. Seasonal runs include climate state. Generated runs include terrain and placed rocks. Reordering object keys in a checkpoint can change the fingerprint even when the measurements agree. Preserve the original export for comparison. A matching fingerprint alone cannot authenticate a result.

Changes to policy/physics/math require versioning and fresh baseline validation. Floating point and custom controllers still warrant testing on a new JS runtime. The supplied validation includes same-runtime deterministic tests and an explicit browser-to-headless reproduction check.
