import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { base: { type: 'string', default: '/' } } });
const node = process.execPath;
mkdirSync('output', { recursive: true });
const directory = mkdtempSync(resolve('output', 'verification-'));
console.log(`Verification artifacts: ${directory}`);

function run(args, capture = false, expectedStatus = 0) {
  const proc = spawnSync(node, args, { encoding: 'utf8', maxBuffer: 4_000_000,
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit' });
  if (proc.error) throw proc.error;
  if (proc.status !== expectedStatus) throw new Error(`Expected exit ${expectedStatus}, got ${proc.status}: node ${args.join(' ')}`);
  return proc.stdout;
}
const selection = ['--import', 'tsx', 'scripts/natural-selection.ts'];
run(['node_modules/vitest/vitest.mjs', 'run', '--maxWorkers=2', 'src/tests']);
run(['node_modules/typescript/bin/tsc', '--noEmit']);
run(['node_modules/vite/bin/vite.js', 'build', '--base', values.base, '--outDir', join(directory, 'dist')]);
const json = run([...selection, '--scenario', 'cooperation',
  '--seeds', '42,43', '--population', '30', '--ticks', '90', '--isogenic', '--stdout'], true);
const report = JSON.parse(json);
assert.equal(report.status, 'completed');
assert.equal(report.runs.length, 6);
assert.deepEqual(report.runs.map(run => run.result.config.seed), [42, 42, 42, 43, 43, 43]);
const result = join(directory, 'study-condition.json'), replay = join(directory, 'replayed-condition.json');
writeFileSync(join(directory, 'study.json'), json);
writeFileSync(result, JSON.stringify(report.runs[0].result));
run(['--import', 'tsx', 'scripts/headless.ts', '--input', result, '--output', replay]);
assert.equal(JSON.parse(readFileSync(replay, 'utf8')).stateHash, report.runs[0].result.stateHash);
console.log('Fast paired study and headless replay verified.');

const mutation = run([...selection, '--scenario', 'cooperation',
  '--seeds', '42', '--population', '30', '--ticks', '900', '--sample-interval', '60', '--stdout'], true);
const measured = JSON.parse(mutation);
assert.equal(measured.status, 'completed');
assert.equal(measured.runs.length, 2);
const genes = measured.runs[0].result.genetics.final;
assert.ok(genes.heritableBirths > 0 && genes.mutatedOffspring > 0 && genes.maxGeneration > 0);
const genuine = join(directory, 'mutation-study.json'), edited = join(directory, 'edited-study.json');
writeFileSync(genuine, mutation);
const verified = JSON.parse(run([...selection, '--verify', genuine], true));
assert.equal(verified.outcome, 'matched');
assert.equal(verified.checked, 2);
writeFileSync(join(directory, 'verification.json'), JSON.stringify(verified, null, 2) + '\n');
measured.runs[0].result.summary.averageEnergy += 1;
writeFileSync(edited, JSON.stringify(measured));
const mismatch = JSON.parse(run([...selection, '--verify', edited], true, 2));
assert.equal(mismatch.fingerprintsMatched, 2);
assert.equal(mismatch.outcome, 'mismatch');
assert.equal(mismatch.differences[0].field, 'runs[0].result.summary.averageEnergy');
writeFileSync(join(directory, 'mismatch.json'), JSON.stringify(mismatch, null, 2) + '\n');
console.log(`Mutation-active evidence matched. Heritable births ${genes.heritableBirths}, changed offspring ${genes.mutatedOffspring}, maximum generation ${genes.maxGeneration}. Edited measurement detected.`);

const headless = ['--import', 'tsx', 'scripts/headless.ts'];
for (const biome of ['meadow', 'drylands', 'wetlands']) {
  const file = join(directory, biome + '.json');
  run([...headless, '--biome', biome, '--seed', '0', '--ticks', '60', '--output', file]);
  const original = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(original.config.world.habitat.biome, biome);
  assert.match(original.worldId, /^hab1-[0-9a-f]{8}$/);
  const replayed = JSON.parse(run([...headless, '--input', file], true));
  assert.deepEqual({ ...replayed, createdAt: original.createdAt }, original);
  console.log(`${biome} seed zero: ${original.worldId}, tick 60 state ${original.stateHash}. Full evidence replay matched.`);
}
const habitatStudy = join(directory, 'wetlands-study.json');
run([...selection, '--biome', 'wetlands', '--seeds', '0,1', '--ticks', '90', '--output', habitatStudy]);
const pairs = JSON.parse(readFileSync(habitatStudy, 'utf8')).runs;
assert.equal(pairs.length, 4);
assert.equal(pairs[0].result.worldId, pairs[1].result.worldId);
assert.equal(pairs[2].result.worldId, pairs[3].result.worldId);
assert.notEqual(pairs[0].result.worldId, pairs[2].result.worldId);
assert.equal(JSON.parse(run([...selection, '--verify', habitatStudy], true)).outcome, 'matched');
console.log('Verified both matched wetland seed pairs.');

// Run the public reproductions against the committed evidence without rewriting it.
run(['--import', 'tsx', 'scripts/discover.ts', '--check'], true);
console.log('Verified all four experiment records and figures.');
run(['--import', 'tsx', 'scripts/pip-case.ts'], true);
console.log('Verified the two opening replays and all alternative planting sites.');
