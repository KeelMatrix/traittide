import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultEvolutionConfig, plannedEvaluations, validateEvolutionConfig, type EvolutionConfig } from '../src/evolution/config';
import { runEvolution } from '../src/evolution/Evolution';

export const EVOLUTION_HELP = `TraitTide evolutionary controller optimization

Usage: npm.cmd run evolve -- [options]
  --seed N                Evolution PRNG seed, 0–4294967295 (default: 42)
  --generations N         Generations, 1–100 (default: 5)
  --population N          Candidate strategies, 2–100 (default: 10)
  --ticks N               Simulation ticks per seed, 30–18000 (default: 900)
  --training-seeds LIST   2–16 unique comma-separated seeds (default: 101,202)
  --validation-seeds LIST 2–16 unique held-out seeds (default: 1001,1002,1003)
  --scenario NAME         balanced, scarcity, predators, cooperation
                         (default: balanced)
  --agents N              Initial simulation agents, 1–500 (default: 240)
  --mutation-rate X       Per-gene probability, 0–1 (default: 0.2)
  --mutation-magnitude X  Gaussian standard deviation, 0–1 (default: 0.12)
  --crossover-rate X      Crossover probability, 0–1 (default: 0.8)
  --tournament-size N     Tournament draws, 2–population (default: 3)
  --elitism N             Unchanged elites, 1–population-1 (default: 2)
  --max-work N            Total simulation-tick budget, 1–20000000
                         (default: 1000000)
  --output FILE           Evolution report (default: output/evolution.json)
  --champion FILE         Importable experiment (default: output/champion.json)
  --help, -h              Show this help

Training and validation seeds must be disjoint unsigned 32-bit integers.
Every candidate uses the same training seeds in every generation. Held-out
validation compares the champion with the original forager under matched
conditions. Evaluations run sequentially; there are no background workers.

Work = ticks × (generations × population × training seed count
               + training seed count + 2 × validation seed count).
--population counts strategies; --agents counts simulated agents.
Mutation magnitude applies to normalized genes. All flags accept --name=value.
Report and champion paths must differ. Existing output files are replaced.

Example:
  npm.cmd run evolve -- --seed 42 --generations 5 --population 10 --ticks 900 --output output/evolution.json
`;

const FLAGS = new Set([
  'seed', 'generations', 'population', 'ticks', 'training-seeds', 'validation-seeds',
  'scenario', 'agents', 'mutation-rate', 'mutation-magnitude', 'crossover-rate',
  'tournament-size', 'elitism', 'max-work', 'output', 'champion',
]);

export interface EvolutionArguments {
  help: boolean;
  config: EvolutionConfig;
  output: string;
  champion: string;
}

function integer(value: string, flag: string): number {
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error(`--${flag} requires an unsigned integer.`);
  }
  return Number(value);
}

function probability(value: string, flag: string): number {
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) || !Number.isFinite(Number(value))) {
    throw new Error(`--${flag} requires a finite number from 0 to 1.`);
  }
  return Number(value);
}

function seedList(value: string, flag: string): number[] {
  const values = value.split(',');
  if (values.length < 2 || values.length > 16) throw new Error(`--${flag} requires 2–16 seeds.`);
  return values.map(seed => integer(seed.trim(), flag));
}

/** Pure argument parsing: importing this module never runs an optimization. */
export function parseEvolutionArgs(args: readonly string[]): EvolutionArguments {
  const values = new Map<string, string>();
  let help = false;
  for (let index = 0; index < args.length; index++) {
    const token = args[index];
    if (token === '--help' || token === '-h') {
      if (help) throw new Error('Duplicate --help argument.');
      help = true;
      continue;
    }
    const match = /^--([a-z-]+)(?:=(.*))?$/.exec(token);
    if (!match || !FLAGS.has(match[1])) throw new Error(`Unknown argument: ${token}`);
    const flag = match[1];
    if (values.has(flag)) throw new Error(`Duplicate --${flag} argument.`);
    const value = match[2] ?? args[++index];
    if (value === undefined || !value.trim() || value.startsWith('--') || value === '-h') {
      throw new Error(`--${flag} requires a value.`);
    }
    values.set(flag, value);
  }

  const config = defaultEvolutionConfig(values.get('scenario') ?? 'balanced');
  const integers = {
    seed: 'seed', generations: 'generations', population: 'population', ticks: 'ticks',
    'tournament-size': 'tournamentSize', elitism: 'elitism', 'max-work': 'maxWork',
  } as const;
  for (const [flag, key] of Object.entries(integers)) {
    const value = values.get(flag);
    if (value !== undefined) config[key] = integer(value, flag);
  }
  const probabilities = {
    'mutation-rate': 'mutationRate', 'mutation-magnitude': 'mutationMagnitude', 'crossover-rate': 'crossoverRate',
  } as const;
  for (const [flag, key] of Object.entries(probabilities)) {
    const value = values.get(flag);
    if (value !== undefined) config[key] = probability(value, flag);
  }
  for (const [flag, key] of [['training-seeds', 'trainingSeeds'], ['validation-seeds', 'validationSeeds']] as const) {
    const value = values.get(flag);
    if (value !== undefined) config[key] = seedList(value, flag);
  }
  const agents = values.get('agents');
  if (agents !== undefined) config.experiment.agents.population = integer(agents, 'agents');
  const output = values.get('output') ?? 'output/evolution.json';
  const champion = values.get('champion') ?? 'output/champion.json';
  // Windows paths are case-insensitive; preserve the same safety rule on other hosts.
  if (resolve(output).toLowerCase() === resolve(champion).toLowerCase()) {
    throw new Error('--output and --champion paths must differ.');
  }
  return { help, config: validateEvolutionConfig(config), output, champion };
}

async function main(): Promise<void> {
  const args = parseEvolutionArgs(process.argv.slice(2));
  if (args.help) { process.stdout.write(EVOLUTION_HELP); return; }
  const count = plannedEvaluations(args.config);
  process.stderr.write(`Sequential optimization: ${count} evaluations; ${count * args.config.ticks} simulation ticks.\n`);
  const report = runEvolution(args.config, generation => {
    process.stderr.write(
      `Generation ${generation.generation}/${args.config.generations}`
      + ` | best ${generation.best.toFixed(6)} | mean ${generation.mean.toFixed(6)}`
      + ` | median ${generation.median.toFixed(6)} | best-so-far ${generation.bestSoFar.toFixed(6)}`
      + ` | evaluations ${generation.completedEvaluations}/${count}\n`,
    );
  });
  report.reproducibility.runtime = { node: process.version, platform: process.platform, architecture: process.arch };
  await mkdir(dirname(resolve(args.output)), { recursive: true });
  await mkdir(dirname(resolve(args.champion)), { recursive: true });
  await writeFile(args.output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  await writeFile(args.champion, `${JSON.stringify(report.champion.configuration, null, 2)}\n`, 'utf8');
  process.stdout.write(
    `Completed ${report.completedEvaluations} evaluations.\n`
    + `Training fitness: champion ${report.champion.training.mean.toFixed(6)}; baseline ${report.baseline.training.mean.toFixed(6)}.\n`
    + `Validation fitness: champion ${report.champion.validation.mean.toFixed(6)}; baseline ${report.baseline.validation.mean.toFixed(6)}; delta ${report.comparison.validationDelta.toFixed(6)}.\n`
    + `Champion outperformed baseline on mean held-out fitness: ${report.comparison.championOutperformedBaseline ? 'yes' : 'no'}.\n`
    + `Evolution report: ${resolve(args.output)}\nChampion configuration: ${resolve(args.champion)}\n`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    process.stderr.write(`TraitTide evolution: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
