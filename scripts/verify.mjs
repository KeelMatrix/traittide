import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { base: { type: 'string', default: '/' } } });
const node = process.execPath;
const testArgs = ['node_modules/vitest/vitest.mjs', 'run', '--maxWorkers=2', 'src/tests'];
function run(args, capture = false) {
  const proc = spawnSync(node, args, { encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit' });
  if (proc.error) throw proc.error;
  if (proc.status !== 0) throw new Error(`Step failed: node ${args.join(' ')}`);
  return proc.stdout;
}
run(testArgs);
run(['node_modules/typescript/bin/tsc', '--noEmit']);
run(['node_modules/vite/bin/vite.js', 'build', '--base', values.base]);
const json = run(['--import', 'tsx', 'scripts/natural-selection.ts', '--scenario', 'cooperation',
  '--seeds', '42,43', '--population', '30', '--ticks', '90', '--isogenic', '--stdout'], true);
const report = JSON.parse(json);
assert.equal(report.status, 'completed');
assert.equal(report.runs.length, 6);
assert.deepEqual(report.runs.map(run => run.result.config.seed), [42, 42, 42, 43, 43, 43]);
const directory = join('output', 'verification');
mkdirSync(directory, { recursive: true });
const result = join(directory, 'study-condition.json'), replay = join(directory, 'replayed-condition.json');
writeFileSync(join(directory, 'study.json'), json);
writeFileSync(result, JSON.stringify(report.runs[0].result));
run(['--import', 'tsx', 'scripts/headless.ts', '--input', result, '--output', replay]);
assert.equal(JSON.parse(readFileSync(replay, 'utf8')).stateHash, report.runs[0].result.stateHash);
console.log('Bounded paired study and headless replay verified.');
