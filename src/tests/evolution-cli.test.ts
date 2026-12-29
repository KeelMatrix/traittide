import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseEvolutionArgs } from '../../scripts/evolve';
import type { EvolutionReport } from '../evolution/Evolution';
import { parseExperiment } from '../experiments/experimentFile';
import { runExperiment } from '../experiments/ExperimentRunner';
import { validateConfig } from '../experiments/config';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SCRIPT = join(ROOT, 'scripts', 'evolve.ts');

function invoke(args: string[]) {
  return spawnSync(process.execPath, ['--import', 'tsx', SCRIPT, ...args], {
    cwd: ROOT, encoding: 'utf8', timeout: 30_000, maxBuffer: 2_000_000,
  });
}

describe('evolution command-line arguments', () => {
  it('provides modest defaults and parses all configurable settings', () => {
    const defaults = parseEvolutionArgs([]);
    expect(defaults.config.population).toBe(10);
    expect(defaults.config.generations).toBe(5);
    expect(defaults.output).toBe('output/evolution.json');
    expect(defaults.champion).toBe('output/champion.json');
    const parsed = parseEvolutionArgs([
      '--seed=8', '--generations', '2', '--population', '4', '--ticks', '30',
      '--training-seeds', '1, 2', '--validation-seeds', '3,4', '--scenario', 'scarcity',
      '--mutation-rate', '0.1', '--mutation-magnitude', '2e-1', '--crossover-rate', '.7',
      '--tournament-size', '2', '--elitism', '1', '--max-work', '100000', '--agents', '20',
      '--output', 'report.json', '--champion', 'winner.json',
    ]);
    expect(parsed.config).toMatchObject({
      seed: 8, generations: 2, population: 4, ticks: 30, scenario: 'scarcity',
      trainingSeeds: [1, 2], validationSeeds: [3, 4], mutationRate: 0.1,
      mutationMagnitude: 0.2, crossoverRate: 0.7, tournamentSize: 2, elitism: 1, maxWork: 100000,
    });
    expect(parsed.config.experiment.agents.population).toBe(20);
    expect(parsed.config.experiment.resources.count).toBe(160);
  });

  const invalid: [string[], string][] = [
    [['--unknown', '1'], 'Unknown argument'],
    [['--seed', '1', '--seed', '2'], 'Duplicate'],
    [['--seed'], 'requires a value'],
    [['--seed', '--ticks', '30'], 'requires a value'],
    [['--seed', 'NaN'], 'unsigned integer'],
    [['--seed', '-1'], 'unsigned integer'],
    [['--ticks', '30.5'], 'unsigned integer'],
    [['--ticks', '29'], 'Evaluation ticks'],
    [['--mutation-rate', 'Infinity'], 'finite number'],
    [['--mutation-rate', '1.1'], 'Mutation rate'],
    [['--population', '101'], 'Candidate population'],
    [['--training-seeds', '1,1'], 'duplicate'],
    [['--training-seeds', '1,2', '--validation-seeds', '2,3'], 'disjoint'],
    [['--validation-seeds', '1'], '2–16'],
    [['--validation-seeds', '1,'], 'unsigned integer'],
    [['--scenario', 'unknown'], 'Unknown scenario'],
    [['--max-work', '1'], 'exceeds --max-work'],
    [['--agents', '501'], '1–500'],
    [['--tournament-size', '11'], 'cannot exceed'],
    [['--elitism', '10'], 'smaller'],
    [['--output', 'same.json', '--champion', './SAME.json'], 'paths must differ'],
    [['--output', ' '], 'requires a value'],
    [['--help', '-h'], 'Duplicate'],
  ];
  it.each(invalid)('rejects malformed arguments %j', (args, message) => {
    expect(() => parseEvolutionArgs(args)).toThrow(message);
  });
});

describe('evolution CLI process', () => {
  it('prints useful help and exits without optimization', () => {
    const child = invoke(['--help']);
    expect(child.error).toBeUndefined();
    expect(child.status).toBe(0);
    expect(child.stdout).toContain('Initial simulation agents');
    expect(child.stdout).toContain('Training and validation seeds must be disjoint');
    expect(child.stderr).toBe('');
  });

  it('returns a clear error and nonzero exit for invalid settings', () => {
    const child = invoke(['--generations', '0']);
    expect(child.status).toBe(1);
    expect(child.stdout).toBe('');
    expect(child.stderr).toContain('Generations must be an integer from 1 to 100');
  });

  it('trains multiple generations and exports an executable champion through the real CLI', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'traittide-evolution-cli-'));
    try {
      const output = join(directory, 'report.json'), champion = join(directory, 'winner.json');
      const child = invoke([
        '--seed', '42', '--generations', '2', '--population', '3', '--ticks', '30', '--agents', '20',
        '--training-seeds', '101,202', '--validation-seeds', '1001,1002', '--output', output, '--champion', champion,
      ]);
      expect(child.error).toBeUndefined();
      expect(child.status, child.stderr).toBe(0);
      expect(child.stderr).toContain('Generation 1/2');
      expect(child.stderr).toContain('Generation 2/2');
      expect(child.stderr).toContain('best-so-far');
      expect(child.stdout).toContain('Completed 18 evaluations');
      const report = JSON.parse(await readFile(output, 'utf8')) as EvolutionReport;
      expect(report.format).toBe('traittide-evolution');
      expect(report.generations).toHaveLength(2);
      expect(report.completedEvaluations).toBe(18);
      expect(report.totalSimulationTicks).toBe(540);
      expect(report.reproducibility.runtime?.node).toBe(process.version);
      expect(report.champion.validation.seeds.map(result => result.seed)).toEqual([1001, 1002]);
      const imported = parseExperiment(await readFile(champion, 'utf8'));
      expect(imported.config).toEqual(validateConfig(report.champion.configuration));
      expect(imported.config.controllers.forager.id).toBe('evolved-forager');
      const run = runExperiment(imported.config, 30);
      expect(run.ticks).toBe(30);
      expect(run.summary.population).toBeGreaterThan(0);
      expect(Number.isFinite(report.champion.training.mean)).toBe(true);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 30_000);
});
