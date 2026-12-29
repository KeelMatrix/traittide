import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { ENGINE_VERSION } from '../src/engine/Simulation';
import { patches } from './discoveries/patches';
import { sanctuary } from './discoveries/sanctuary';
import { inheritance } from './discoveries/inheritance';
import { ration } from './discoveries/ration';
import { patchMap, refugeTimeline, geneShifts, feedingChart } from './discoveries/figures';

const cases = {
  patches() {
    const data = patches();
    const { summary, pulseCount, changedPulses } = data;
    return { data, svg: patchMap(data), summary: { sites: data.sites.length, ...summary, pulseCount, changedPulses } };
  },
  sanctuary() {
    const data = sanctuary();
    const { rows, pulses, permanent } = data.panel;
    return { data, svg: refugeTimeline(data), summary: { eligible: rows.length, permanent,
      changedByPulseStart: pulses.map(p => p.changed), sites: data.sites } };
  },
  inheritance() {
    const data = inheritance();
    const { rows: _, ...summary } = data;
    return { data, svg: geneShifts(data), summary };
  },
  ration() {
    const data = ration();
    const summary = data.arms.map(({ label, byId, hiddenMeals, borrowedTargets, shares, totalFood }) =>
      ({ label, byId, hiddenMeals, borrowedTargets, shares, totalFood }));
    return { data, svg: feedingChart(data), summary };
  },
};

// Keep small records on one line so a changed seed is easy to spot in a diff.
function format(value: unknown, indent = ''): string {
  const raw = JSON.stringify(value);
  if (raw.length <= 800 || !value || typeof value !== 'object') return raw;
  const next = indent + '  ';
  const array = Array.isArray(value);
  const lines = Object.entries(value).map(([key, item]) =>
    next + (array ? '' : JSON.stringify(key) + ': ') + format(item, next));
  return (array ? '[' : '{') + '\n' + lines.join(',\n') + '\n' + indent + (array ? ']' : '}');
}

function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true,
    options: { write: { type: 'boolean' }, check: { type: 'boolean' } } });
  const names = positionals.length ? positionals : Object.keys(cases);
  if (values.write && values.check || names.some(name => !Object.hasOwn(cases, name))) {
    throw new Error('Usage: npm run discover -- [patches|sanctuary|inheritance|ration] [--check|--write]');
  }
  const directory = new URL('../docs/experiments/results/', import.meta.url);
  if (values.write) mkdirSync(directory, { recursive: true });
  for (const name of names) {
    const { data, summary, svg } = cases[name as keyof typeof cases]();
    console.log(name, format(summary));
    const json = format({ engineVersion: ENGINE_VERSION, ...data });
    for (const [ext, output] of Object.entries({ json, svg })) {
      const file = new URL(`${name}.${ext}`, directory);
      if (values.write) writeFileSync(file, output + '\n');
      if (values.check && readFileSync(file, 'utf8').replaceAll('\r\n', '\n') !== output + '\n') {
        throw new Error(`${name}.${ext} differs from the recorded experiment. Inspect the change before regenerating.`);
      }
    }
    if (values.check) console.log(`Verified ${name}.json and ${name}.svg`);
  }
}

try { main(); }
catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
