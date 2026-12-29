# Four experiments in artificial life

What can a population count hide? In 23 matched worlds, the same number of founding prey died by tick 120 with or without a one-tick refuge. The refuge changed which ones died. In a separate experiment a threat-response gene shifted the most in worlds with no hunters.

| Question | Experiment | Comparison |
| --- | --- | --- |
| [Can a refuge work after it disappears?](sanctuary.md) | One tick changes the hunt | 160 locations and 128 starting worlds |
| [Who loses when more food helps the group?](patches.md) | A plant nobody eats changes a survivor | 154 paired placements and 120 planting times |
| [Why do threat genes shift without hunters?](inheritance.md) | Two unused genes move with their families | 96 matched mutation pairs |
| [Why do the first two animals take over?](ration.md) | A feeding threshold changes who survives | 15 conditions across 32 seeds |

## Reproduce the collection

Use Node 24 or 26 from the repository root. Run `npm ci` once on a fresh checkout. On Windows, `npm.cmd` and `npx.cmd` also work.

```sh
npm run discover
npm run discover -- --check
npx vitest run src/tests/discoveries.test.ts --maxWorkers=2
```

The first command runs the simulations and prints summaries. The second runs them again and compares every [JSON record and SVG figure](results/) with the checked-in files, ignoring line-ending differences. The tests check specific mechanisms and controls. To inspect a single study, use its command below the figure. To regenerate reviewed outputs intentionally, replace `--check` with `--write`.

## Reading the evidence

These are exploratory experiments in engine 1.4.0. Seeds label reproducible worlds. Trying many sites or times in one world measures sensitivity within that world. Repeating a seed adds no independent evidence. The JSON files here are custom summaries for each experiment. Read them alongside the corresponding script. The Lab importers take [experiment results](../MECHANICS.md#determinism-and-exports) and [paired studies](../STUDIES.md) in their own formats.

An intervention at tick *t* happens before the step ending at *t* + 1. Agents act on local observations and can reuse an earlier decision. The engine applies feeding and attacks in ID order. Agents share an ecological random stream, so one changed decision can shift later draws. Genetics uses a separate stream. [Engine rules](../MECHANICS.md) · [Figure source](../../scripts/discoveries/figures.ts)
