# Contributing to TraitTide

A small counterexample can be more useful here than another simulation mode. Start with a question, isolate a change and leave someone else a way to check it.

For a suspected vulnerability, follow the [private reporting instructions](SECURITY.md) before sharing a reproduction.

## Three places to start

- **Does feeding order explain the winners?** In the [one-plant experiment](scripts/discoveries/ration.ts), two policies occupy different ID ranges. Compare the existing policy-swap control with an experimental branch that alternates which end of the ID list feeds first. Keep movement, decision order, the initial positions and the total food budget fixed. Report survivors by ID and food consumed at both rates.
- **Does the refuge effect track decision timing?** Choose a fresh seed range and decision interval before running the [sanctuary experiment](scripts/discoveries/sanctuary.ts). Keep the rule for choosing a cell fixed. Report seeds with no visible prey separately and count substitutions as well as deaths.
- **Can a small change escape the verifier?** Extend the [study evidence tests](src/tests/study-evidence.test.ts) with a single edited measurement in a saved condition. Keep its fingerprint unchanged. Check which field is reported and that the original evidence remains available.

## Make it reproducible

For an experiment, include the commit, Node version, command, configuration, seeds, intervention ticks, horizon and metric. Distinguish a case found by searching from a test on new seeds. Include null results, extinctions and exclusions. Keep trial output under the ignored `output/` directory.

For a defect, a small seed and command sequence usually beats a video. For UI defects include the browser, viewport and exact controls used. Review exported worlds and challenge text for personal information before attaching them.

## Check a change

After `npm ci`, run the closest test. For example, these cover the four published experiments.

```sh
npx vitest run src/tests/discoveries.test.ts --maxWorkers=2
npm run discover -- --check
```

Use `npm run build` for TypeScript changes and a [focused production browser check](docs/LOCAL_VERIFICATION.md#browser) for interactions and workers.

Treat a changed fingerprint or figure as evidence to investigate. Check the first divergent tick, random draws, decision caches and command order. Document intentional changes to the [model](docs/MECHANICS.md), review version implications and update associated controls before regenerating data. A figure should come from the same run as its JSON.

Keep proposed changes focused. Include the command you ran and what it established. For artwork or dependencies, include the source, license and any required attribution.
