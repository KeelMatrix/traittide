import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseNaturalSelectionArgs } from '../../scripts/natural-selection';
import { parseExperiment } from '../experiments/experimentFile';
import { runExperiment } from '../experiments/ExperimentRunner';
import type { NaturalSelectionReport } from '../experiments/NaturalSelection';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SCRIPT = join(ROOT, 'scripts', 'natural-selection.ts');

function invoke(args: string[]) {
  return spawnSync(process.execPath, ['--import', 'tsx', SCRIPT, ...args], {
    cwd: ROOT, encoding: 'utf8', timeout: 30_000, maxBuffer: 2_000_000,
  });
}

describe('natural selection CLI arguments', () => {
  it('provides bounded defaults with a valid heritable controller configuration', () => {
    const parsed = parseNaturalSelectionArgs([]);
    expect(parsed.ticks).toBe(18000);
    expect(parsed.plannedWork).toBe(18000);
    expect(parsed.config.agents.population).toBe(240);
    expect(parsed.config.simulation.sampleInterval).toBe(300);
    expect(parsed.config.controllers.forager).toEqual({
      id: 'heritable-forager', parameters: { founderSpread: 0.2, mutationRate: 0.1, mutationMagnitude: 0.08 },
    });
  });

  it('parses every option and accounts for all comparison work', () => {
    const parsed = parseNaturalSelectionArgs([
      '--scenario', 'scarcity', '--seed=0', '--ticks', '60', '--population', '10',
      '--founder-spread', '.3', '--mutation-rate', '.1', '--mutation-magnitude', '2e-1',
      '--sample-interval', '5', '--history-limit', '8', '--max-work', '180',
      '--compare', '--isogenic', '--output', 'report.json', '--csv', 'history.csv', '--config', 'experiment.json',
    ]);
    expect(parsed).toMatchObject({ ticks: 60, plannedWork: 180, maxWork: 180, compare: true, isogenic: true, csv: 'history.csv', configuration: 'experiment.json' });
    expect(parsed.config.seed).toBe(0);
    expect(parsed.config.agents.population).toBe(10);
    expect(parsed.config.resources.count).toBe(160);
    expect(parsed.config.simulation).toMatchObject({ sampleInterval: 5, historyLimit: 8 });
    expect(parsed.config.controllers.forager.parameters).toEqual({ founderSpread: 0.3, mutationRate: 0.1, mutationMagnitude: 0.2 });
  });

  it('preserves the declared environmental treatment and the small family community', () => {
    const parsed = parseNaturalSelectionArgs(['--biome', 'wetlands', '--community', 'family-grove', '--environment', 'constant']);
    expect(parsed.config.agents.population).toBe(30);
    expect(parsed.config.environment ?? 'constant').toBe('constant');
    expect(parseNaturalSelectionArgs(['--biome','drylands']).config.environment).toBe('seasonal');
  });

  it('allows explicitly isogenic, mutation-free single-condition controls', () => {
    const parsed = parseNaturalSelectionArgs(['--founder-spread', '0', '--mutation-rate', '0', '--mutation-magnitude', '0']);
    expect(parsed.config.controllers.forager.parameters).toEqual({ founderSpread: 0, mutationRate: 0, mutationMagnitude: 0 });
  });

  const invalid: [string[], string][] = [
    [['--environment', 'bogus'], 'constant or seasonal'],
    [['--community', 'family-grove'], 'requires --biome'],
    [['--community', 'bogus', '--biome', 'meadow'], 'mixed or family-grove'],
    [['--biome', 'bogus'], 'Choose meadow'],
    [['--scenario', 'balanced', '--biome', 'wetlands'], 'either --biome'],
    [['--unknown'], 'Unknown argument'],
    [['extra'], 'Unknown argument'],
    [['--seed', '1', '--seed=2'], 'Duplicate'],
    [['--compare', '--compare'], 'Duplicate'],
    [['--help', '-h'], 'Duplicate'],
    [['--seed'], 'requires a value'],
    [['--output', ' '], 'requires a value'],
    [['--ticks', '--compare'], 'requires a value'],
    [['--compare=true'], 'takes no value'],
    [['--isogenic=false'], 'takes no value'],
    [['--isogenic'], 'requires --compare'],
    [['--compare', '--mutation-rate', '0'], 'positive mutation rate'],
    [['--compare', '--mutation-magnitude', '0'], 'positive mutation magnitude'],
    [['--seed', '-1'], 'integer from 0'],
    [['--seed', '4294967296'], 'integer from 0'],
    [['--seed', 'NaN'], 'integer from 0'],
    [['--ticks', '30.5'], 'integer from 1'],
    [['--ticks', '0'], 'integer from 1'],
    [['--ticks', '180001'], 'integer from 1'],
    [['--population', '0'], 'integer from 1'],
    [['--population', '501'], 'integer from 1'],
    [['--mutation-rate', 'Infinity'], 'finite number'],
    [['--mutation-rate', 'NaN'], 'finite number'],
    [['--mutation-rate', '-0.1'], 'finite number'],
    [['--mutation-rate', '1.01'], 'finite number'],
    [['--mutation-magnitude', '.51'], 'finite number'],
    [['--founder-spread', '.51'], 'finite number'],
    [['--sample-interval', '0'], 'integer from 1'],
    [['--sample-interval', '3001'], 'integer from 1'],
    [['--history-limit', '1'], 'integer from 2'],
    [['--history-limit', '5001'], 'integer from 2'],
    [['--scenario', 'unknown'], 'Unknown scenario'],
    [['--max-work', '0'], 'integer from 1'],
    [['--max-work', '1000001'], 'integer from 1'],
    [['--ticks', '60', '--compare', '--max-work', '119'], 'exceeds --max-work'],
    [['--ticks', '60', '--compare', '--isogenic', '--max-work', '179'], 'exceeds --max-work'],
    [['--output', 'same.json', '--csv', './SAME.json'], 'paths must differ'],
    [['--output', 'same.json', '--config', './SAME.json'], 'paths must differ'],
    [['--csv', 'same.json', '--config', './SAME.json'], 'paths must differ'],
  ];
  it.each(invalid)('rejects malformed arguments %j', (args, message) => {
    expect(() => parseNaturalSelectionArgs(args)).toThrow(message);
  });
});

describe('natural selection CLI process', () => {
  it('prints help without running a simulation', () => {
    const child = invoke(['--help']);
    expect(child.error).toBeUndefined();
    expect(child.status).toBe(0);
    expect(child.stderr).toBe('');
    expect(child.stdout).toContain('No fitness ranking or artificial selection');
    expect(child.stdout).toContain('--isogenic');
  });

  it('rejects excessive work before running any simulations', () => {
    const child = invoke(['--ticks', '100', '--compare', '--max-work', '100']);
    expect(child.status).toBe(1);
    expect(child.stdout).toBe('');
    expect(child.stderr).toContain('Planned work 200 ticks exceeds --max-work 100');
  });

  it('runs matched controls and exports report, CSV, and browser-importable configuration', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'traittide-natural-cli-'));
    try {
      const output = join(directory, 'report.json');
      const csv = join(directory, 'history.csv');
      const configuration = join(directory, 'experiment.json');
      const child = invoke([
        '--seed', '42', '--ticks', '60', '--population', '10', '--sample-interval', '10',
        '--compare', '--isogenic', '--output', output, '--csv', csv, '--config', configuration,
      ]);
      expect(child.error).toBeUndefined();
      expect(child.status, child.stderr).toBe(0);
      expect(child.stderr).toContain('180 simulation ticks across 3 condition(s)');
      expect(child.stdout).toContain('mutation-enabled:');
      expect(child.stdout).toContain('mutation-disabled:');
      expect(child.stdout).toContain('isogenic:');
      const report = JSON.parse(await readFile(output, 'utf8')) as NaturalSelectionReport;
      expect(report.format).toBe('traittide-natural-selection');
      expect(report.version).toBe(2);
      expect(report.conditions).toHaveLength(3);
      expect(report.conditions[0].initialEnvironmentHash).toEqual(report.conditions[1].initialEnvironmentHash);
      expect(report.conditions[0].founderGenomeHash).toEqual(report.conditions[1].founderGenomeHash);
      expect(report.conditions.map(condition => condition.result.ticks)).toEqual([60, 60, 60]);
      expect(report.conditions[1].result.config.controllers.forager.parameters.mutationRate).toBe(0);
      expect(report.conditions[2].result.config.controllers.forager.parameters.founderSpread).toBe(0);
      const genetics = report.conditions[0].result.genetics;
      expect(genetics).toBeDefined();
      expect(genetics!.initial.diversity).toBeGreaterThan(0);
      expect(report.conditions[2].result.genetics!.initial.diversity).toBe(0);
      const rows = (await readFile(csv, 'utf8')).trim().split(/\r?\n/);
      expect(rows.length).toBeGreaterThan(4);
      expect(rows[0]).toContain('diversity');
      const imported = parseExperiment(await readFile(configuration, 'utf8'));
      expect(imported.config.controllers.forager.id).toBe('heritable-forager');
      expect(runExperiment(imported.config, 60).stateHash).toBe(report.conditions[0].result.stateHash);
    } finally {
      const target = resolve(directory), temporaryRoot = resolve(tmpdir());
      if (!target.startsWith(`${temporaryRoot}/`) && !target.startsWith(`${temporaryRoot}\\`)) {
        throw new Error('Test cleanup target escaped its temporary root.');
      }
      await rm(target, { recursive: true, force: true });
    }
  }, 30_000);
});
