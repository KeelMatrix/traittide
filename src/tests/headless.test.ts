import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { link, mkdtemp, readFile, rm, symlink, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { presetConfig } from '../experiments/config';
import { MAX_EXPERIMENT_BYTES, parseExperiment, serializeExperiment } from '../experiments/experimentFile';
import { runExperiment } from '../experiments/ExperimentRunner';

it('protects the input through case aliases and hard links while allowing distinct outputs', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'traittide-alias-'));
  try {
    const source = join(directory, 'run.json');
    const original = serializeExperiment(runExperiment(presetConfig('cooperation', 0), 30));
    await writeFile(source, original);
    const replay = (output: string) => spawnSync(process.execPath, [
      '--import', 'tsx', 'scripts/headless.ts', '--input', source, '--ticks', '1', '--output', output,
    ], { encoding: 'utf8', timeout: 10_000 });

    // Observe the volume's actual case rules, including case-sensitive Windows directories.
    const upper = join(directory, 'RUN.JSON');
    const aliasesCase = existsSync(upper);
    const hardLink = join(directory, 'linked.json');
    await link(source, hardLink);
    const aliases = [source, hardLink];
    if (aliasesCase) aliases.push(upper);
    // Creating a symlink on Windows can require elevated privileges.
    if (process.platform !== 'win32') {
      const symbolicLink = join(directory, 'symbolic.json');
      await symlink(source, symbolicLink);
      aliases.push(symbolicLink);
    }
    for (const output of aliases) {
      const result = replay(output);
      expect(result.status, result.stderr).toBe(1);
      expect(result.stderr).toContain('Input and output paths must differ');
      expect(await readFile(source, 'utf8')).toBe(original);
    }

    const distinct = aliasesCase ? join(directory, 'other.json') : upper;
    await writeFile(distinct, original + 'obsolete'.repeat(1024));
    const result = replay(distinct);
    expect(result.status, result.stderr).toBe(0);
    expect(parseExperiment(await readFile(distinct, 'utf8')).result?.ticks).toBe(1);
    expect(await readFile(source, 'utf8')).toBe(original);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 45_000);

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
