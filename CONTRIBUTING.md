# Contributing to TraitTide

Eight animals enter a dry spell. Eight are alive when it ends. **Would you notice that Pip is missing?**

In the original rescue in [The Eighth Animal](docs/THE_EIGHTH_ANIMAL.md), a birth hides a death in the population count. You can rewind the meadow, follow Pip’s decisions and move one berry patch to see how the story changes.

If you enjoy building games, designing interfaces or experimenting with simulations, we’d love your help exploring **what makes a player want to follow one animal through a changing world**.

## Start with one moment of play

Run `npm ci` and `npm run dev` ([setup guide](README.md#run-it-locally)). Pick a question that interests you. The ideas below are starting points, and we welcome other approaches.

| Design question | Something you could try |
| --- | --- |
| **What should I do first?** | In [Living Worlds](src/components/LivingWorlds.tsx), draw attention to one animal facing a choice. Explore which controls can wait until the player needs them. |
| **Why should I care about this animal?** | Use the [family records](docs/CREATURE_STORIES.md) to help a player recognize a familiar hare’s descendants when they return to a saved world. |
| **How could I have seen that coming?** | In [Pip’s replay](src/components/PipMystery.tsx), find a way to show the difference between spotting food, choosing it and reaching it. Leave the player a chance to predict the outcome. |
| **What would I try differently?** | After a [rescue](docs/ECOSYSTEM_RESCUE.md), let the player revisit a decision that put two goals in tension. Show enough evidence for a second attempt without giving away a solution. |

### A useful first contribution

Choose **Investigate Pip** and jump to **First bite · no planting**. At the same instant, Pip is still hungry in the original rescue. Could you make that first bite visible on the trail itself? What should happen to the cue when the player rewinds past it?

A small prototype, an annotated screenshot or a focused pull request can make a design idea easy to discuss. Show the moment before and after your change, explain what you expect the player to notice or try, and tell us how to reach it. For a visual change, replaying the same seed and actions helps separate the effect of the design from a different outcome in the meadow.

## Explore the simulation

Engine work and new experiments are welcome too. The [architecture guide](docs/ARCHITECTURE.md) traces a decision from the interface to the simulation. Here are three questions you can investigate.

- **Does feeding order explain the winners?** In the [one-plant experiment](scripts/discoveries/ration.ts), two policies occupy different ID ranges. Compare the existing policy-swap control with an experimental branch that alternates which end of the ID list feeds first. Keep movement, decision order, the initial positions and the total food budget fixed. Report survivors by ID and food consumed at both rates.
- **Does the refuge effect track decision timing?** Choose a fresh seed range and decision interval before running the [sanctuary experiment](scripts/discoveries/sanctuary.ts). Keep the rule for choosing a cell fixed. Report seeds with no visible prey separately and count substitutions as well as deaths.
- **Can a small change escape the verifier?** Extend the [study evidence tests](src/tests/study-evidence.test.ts) with a single edited measurement in a saved condition. Keep its fingerprint unchanged. Check which field is reported and that the original evidence remains available.

## Make it reproducible

For an experiment, include the commit, Node version, command, configuration, seeds, intervention ticks, horizon and metric. Distinguish a case found by searching from a test on new seeds. Include null results, extinctions and exclusions. Keep trial output under the ignored `output/` directory.

For a defect, a small seed and command sequence usually beats a video. For UI defects include the browser, viewport and exact controls used. Review exported worlds and challenge text for personal information before attaching them.

## Check a change

Run the closest check for your change. These examples cover the playable mystery and the published experiments.

```sh
npm run test:browser -- -- --grep "Pip mystery"
npx vitest run src/tests/discoveries.test.ts --maxWorkers=2
npm run discover -- --check
```

Use `npm run build` for TypeScript changes and a [focused production browser check](docs/LOCAL_VERIFICATION.md#browser) for interactions and workers.

Treat a changed fingerprint or figure as evidence to investigate. Check the first divergent tick, random draws, decision caches and command order. Document intentional changes to the [model](docs/MECHANICS.md), review version implications and update associated controls before regenerating data. A figure should come from the same run as its JSON.

Keep proposed changes focused. Include the command you ran and what it established. For artwork or dependencies, include the source, license and any required attribution.

For a suspected vulnerability, follow the [private reporting instructions](SECURITY.md) before sharing a reproduction.
