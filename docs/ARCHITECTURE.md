# TraitTide architecture

The browser and the command line run the same TypeScript simulation. The engine advances in fixed ticks. The caller decides when to advance, what to change at a tick boundary and which measurements to keep.

## Where a run lives

```mermaid
flowchart TD
    UI["React interface"] --> Store["Live world store"]
    Store -->|commands| Live["Simulation worker"]
    Live -->|snapshots| Store
    Store --> Canvas["Canvas renderer"]
    UI --> Study["Study worker"]
    Study --> Pairs
    CLI["Node.js commands"] --> Pairs["Study runner"]
    CLI --> Replay["Experiment runner"]
    Live --> Sim["Simulation"]
    Pairs --> Sim
    Replay --> Sim
    Sim --> World["World and spatial indexes"]
    Sim -->|observations| Policy["Agent controllers"]
    Policy -->|actions| Sim
```

The diagram follows a live world, a paired study and a headless replay. Each run owns a separate simulation instance.

- **Live world.** [App](../src/App.tsx) coordinates configuration, selection and the notebook. The [store](../src/store.ts) sends commands to the [simulation worker](../src/workers/SimulationWorker.ts) and ignores replies from superseded sessions. The [renderer](../src/rendering/CanvasRenderer.ts) draws snapshots. Panning and zooming consume no simulation randomness.
- **Matched studies.** The [study worker](../src/workers/StudyWorker.ts) advances [StudyRunner](../src/experiments/Study.ts) in bounded chunks. The [Node command](../scripts/natural-selection.ts) uses the same runner. Cancellation preserves completed conditions. [Aggregation](../src/experiments/Study.ts) compares completed pairs and leaves undefined measurements out of their respective averages.
- **Rescues.** The [challenge worker](../src/workers/ChallengeWorker.ts) uses a [ChallengeSession](../src/challenges/Challenge.ts) to enforce the starting world, allowed actions, budget and deadline. A rescue runs independently of the personal world it came from.
- **Short replays.** The [Pip case](../src/experiments/PipCase.ts) branches from a [meadow checkpoint](../src/experiments/CloverHollow.ts). Its [worker](../src/workers/PipWorker.ts) returns frames for scrubbing and a separate recovery checkpoint for continuing in the sandbox.

## Follow a tick

[Simulation.stepOne](../src/engine/Simulation.ts) defines the order that gives the model its behavior.

1. Regrow food using the timestep, local terrain and environmental conditions.
2. Build [bounded observations](../src/engine/Observation.ts) for animals due to decide. Controllers receive copies of what they can sense. Other animals reuse cached actions. All new decisions precede movement.
3. Move animals and charge energy costs. Resolve interactions such as feeding and attacks in stable ID order. Two animals can target the same food, and the first can consume it before the second gets a turn.
4. Incorporate deaths and births, increment the tick, rebuild the spatial index and advance the environment. Record history at the configured sample interval.

This order explains the [feeding threshold experiment](experiments/ration.md). At 0.1 seconds per tick, a depleted plant regrows 0.9999 units at one rate and 1 unit at the other. Only the second amount meets the visibility threshold. An animal can still eat on a cached decision. The [experiment](../scripts/discoveries/ration.ts) repeats the comparison with a new decision every tick to test that explanation.

## Three ways to represent a world

| Representation | What it is for | What happens next |
| --- | --- | --- |
| Snapshot | Drawing and inspection | The next worker update can replace it. It lacks state needed to resume. |
| [Experiment result](../src/experiments/experimentFile.ts) | Reproducing a run and checking its measurements | The [runner](../src/experiments/ExperimentRunner.ts) starts from the original configuration, advances to each recorded tick and applies commands in order. |
| [Checkpoint](../src/engine/Checkpoint.ts) | Continuing at an exact tick boundary | Restore the agents, resources, cached actions, random states, counters and histories. A [personal world](../src/experiments/personalWorld.ts) adds names, bookmarks and view settings. |

The [world library](../src/experiments/worldLibrary.ts) checks the expected revision inside the IndexedDB write transaction. If another tab has saved a newer revision, the stale write fails. See [browser storage and exports](../PRIVACY.md).

## What makes a comparison meaningful

The seed initializes randomness. Reproduction also depends on the engine and controller versions, configuration, ordered edits and stopping tick. Animals share an ecological random stream. An intervention can change which animal consumes the next draw, even if the intervention lasts only [one tick](experiments/patches.md).

[Hereditary genetics](../src/evolution/HereditaryGenetics.ts) uses a separate random stream for founder genomes and mutation at birth. A [paired mutation study](../src/experiments/NaturalSelection.ts) starts both conditions with the same environment and founder genomes. The optional isogenic reference also changes founder diversity. The [offline optimizer](../src/evolution/Evolution.ts) evaluates shared policies between runs. It does not select parents inside a running ecosystem.

[Study verification](../src/experiments/StudyVerification.ts) compares recomputed measurements with the original report. A matching state fingerprint alone cannot establish that every reported value is correct.

## Check a change

Run `npm run discover -- ration --check` to regenerate the feeding experiment in memory and compare its JSON and SVG with the committed files. If an outcome changes, compare observations, cached actions and food transfers at the first differing tick before updating reference data.

[Local verification](LOCAL_VERIFICATION.md) · [Engine rules](MECHANICS.md) · [Study formats](STUDIES.md) · [Contributing](../CONTRIBUTING.md)
