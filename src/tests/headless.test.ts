import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { presetConfig } from '../experiments/config';
import { MAX_EXPERIMENT_BYTES, parseExperiment, serializeExperiment } from '../experiments/experimentFile';
import { runExperiment } from '../experiments/ExperimentRunner';

it('replays a portable result and rejects oversized input before decoding JSON', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'traittide-result-'));
  try {
    const path = join(directory, 'run.json');
    const replay = () => spawnSync(process.execPath, ['--import', 'tsx', 'scripts/headless.ts', '--input', path],
      { encoding: 'utf8', timeout: 10_000 });
    const original = runExperiment(presetConfig('cooperation', 0), 2);
    delete original.controllerVersions['evolved-forager'];
    await writeFile(path, '\uFEFF' + serializeExperiment(original));
    const accepted = replay();
    expect(accepted.status, accepted.stderr).toBe(0);
    const result = parseExperiment(accepted.stdout).result!;
    expect(result.stateHash).toBe(original.stateHash);
    expect(result.series).toEqual(original.series);
    expect(result.summary).toEqual(original.summary);

    await truncate(path, MAX_EXPERIMENT_BYTES + 1);
    const rejected = replay();
    expect(rejected.status).toBe(1);
    expect(rejected.stderr).toContain('20 MB limit');
    expect(rejected.stdout).toBe('');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 25_000);
