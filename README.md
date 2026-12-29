# TraitTide

[![CI](https://github.com/KeelMatrix/traittide/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/KeelMatrix/traittide/actions/workflows/ci.yml)

**[Launch TraitTide in your browser](https://keelmatrix.github.io/traittide/)** · [Follow Pip's story](#follow-one-animal-through-two-histories) · [Run locally](#run-it-locally)

**A faster-growing plant left fewer survivors.** Raise its regrowth from 9.999 to 10 units per second and the survivor count falls from **88 to 64** across 32 matched worlds. At the higher rate, the same two animals survive every time. They have the lowest IDs.

TraitTide is an experimental artificial-life sandbox built in TypeScript. It lets you trace an unexpected outcome back to the rules of a simulation, change one condition and replay the same starting world.

![Survival at 36 seconds across 32 seeds. At 9.999 units per second every run has a survivor among animals 5–8. At 10, only animals 1 and 2 survive in every run.](docs/experiments/results/ration.svg)

Each world starts with eight animals and one plant. In a tenth of a second, an empty plant grows **0.9999 or 1 unit**. Animals can see it at one unit. They can keep eating on a cached decision even when they can no longer see it. The engine serves eligible animals in ID order.

Make every animal decide every tick and the difference disappears. Both rates leave only #1 and #2 alive. This is a finding about how the simulator schedules decisions and feeding. It tells us little about cooperation in nature.

[Read the controls](docs/experiments/ration.md) · [Inspect 480 trials](docs/experiments/results/ration.json) · [Read the experiment code](scripts/discoveries/ration.ts)

## Run it locally

Use Node.js 24 or 26 and npm. From the repository root, install the locked dependencies and reproduce the figure.

```sh
npm ci
npm run discover -- ration --check
```

Expect `Verified ration.json and ration.svg`. The command runs the simulations and compares both outputs with the checked-in files. Run `npm run discover -- --check` for all four experiments. No browser required.

To open the interactive sandbox, run the following command and visit [127.0.0.1:5173](http://127.0.0.1:5173/).

```sh
npm run dev
```

On Windows, use `npm.cmd` if PowerShell blocks `npm`, or launch [start-traittide.cmd](start-traittide.cmd). The app runs locally. Saves belong to this browser and origin. Export worlds before clearing site data and check names and notes before sharing files.

## Follow one animal through two histories

Choose **Investigate Pip → First bite · no planting**. Both replays start at the same tick in the same meadow. Four seconds later, Pip has eaten on the right. On the left, two extra patches have drawn him onto a different path.

![Production replay at 4.0 seconds. Pip targets D7 without a bite in the planted meadow. In the untouched meadow he just ate at F5.](docs/images/first-bite.png)

At **Recovery**, five of the original eight survive in the untouched meadow. With the two patches, seven survive but Pip starves. Choose **Rewind & move a patch** to try another placement. [Check all 153 alternatives](docs/THE_EIGHTH_ANIMAL.md) with `npm run case:pip`.

To explore freely, pick a biome and **Start this world**. Or choose **Paired study → Use mutation example → Start study**. In that example, each run has 15 heritable births. Nine offspring have changed genomes with mutation enabled and zero with it disabled. **Verify saved measurements** reruns both conditions and compares the evidence.

## What else changes the outcome?

| Observation | How to investigate |
| --- | --- |
| A one-tick refuge changed which founding prey died by tick 120 in 69 of 118 eligible worlds. In 23 of those worlds, the same number of founding prey died. | [Compare the hunter’s timelines](docs/experiments/sanctuary.md) |
| A berry patch appeared for one tick, fed nobody and changed who survived. Only one of 120 timings did this. | [Trace the shared random stream](docs/experiments/patches.md) |
| In 12 of 64 follow-up worlds with no hunters or mutation, a threat-response gene showed the largest shift in population mean. | [Reconstruct the averages from family sizes](docs/experiments/inheritance.md) |
| A small evolutionary search improved its training score and lost to the hand-written policy on every held-out seed. | [Reproduce the three validation runs](docs/EVOLUTION.md) |

These are exploratory results for specific configurations and horizons. A hundred placements in one meadow still describe one meadow. [Methods and reproduction commands](docs/experiments/README.md)

## Inside the simulator

- **One engine, two ways to run it.** [Simulation](src/engine/Simulation.ts) advances fixed ticks. Policies see bounded observations from a spatial index before the engine resolves movement and interactions. React coordinates [workers](src/workers/) and a [Canvas renderer](src/rendering/CanvasRenderer.ts). Node runs the same engine without the UI.
- **Rewind or resume.** A [replay](src/experiments/ExperimentRunner.ts) starts from a versioned recipe and applies ordered, tick-stamped commands. A [checkpoint](src/engine/Checkpoint.ts) resumes mid-run, including cached actions and the random states for ecology, inheritance and climate.
- **Check the measurements.** [Paired studies](src/experiments/Study.ts) match environments and founder genomes before changing mutation. [Verification](src/experiments/StudyVerification.ts) recomputes completed conditions and compares recorded fields. A matching state fingerprint alone cannot establish that the reported measurements are correct.

[Architecture and data flow](docs/ARCHITECTURE.md) · [Mechanics and metrics](docs/MECHANICS.md) · [Living Worlds](docs/LIVING_WORLDS.md) · [Seasonal ecology](docs/ENVIRONMENT.md) · [Inheritance](docs/NATURAL_SELECTION.md) · [Study formats](docs/STUDIES.md) · [Rescue scenarios](docs/ECOSYSTEM_RESCUE.md)

## Try to break a result

Contributions are welcome. Try the food experiment with an alternating feeding order, or repeat the refuge experiment with fresh seeds and a different decision interval. Keep the original run as a control and report where the effect disappears. [How to contribute](CONTRIBUTING.md) · [Build and verify locally](docs/LOCAL_VERIFICATION.md)

[Security](SECURITY.md) · [Privacy](PRIVACY.md) · [MIT license](LICENSE) · [Bundled software notices](public/THIRD_PARTY_NOTICES.txt)
