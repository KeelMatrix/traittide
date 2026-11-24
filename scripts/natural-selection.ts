import { mkdir, open, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ExperimentConfig } from '../src/engine/types';
import { presetConfig, validateConfig } from '../src/experiments/config';
import { environmentMode } from '../src/engine/Environment';
import { communityPreset, livingWorldConfig } from '../src/experiments/livingWorld';
import { BIOMES, type Biome } from '../src/engine/Terrain';
import { naturalSelectionCSV, runNaturalSelection } from '../src/experiments/NaturalSelection';
import { StudyRunner, STUDY_LIMITS, parseStudy, parseStudySeeds, studyCSV, validateStudySetup, type StudySetup } from '../src/experiments/Study';
import { compareStudyEvidence, verificationTicks } from '../src/experiments/StudyVerification';

export const NATURAL_SELECTION_HELP = `TraitTide hereditary ecology experiments

Usage: npm.cmd run natural-selection -- [options]
  --verify FILE            Replay and compare completed conditions in saved study JSON
                           Use alone. Exit 0 for match, 2 for mismatch, 1 for errors.
  --scenario NAME          balanced, scarcity, predators, cooperation
                           (default: balanced)
  --community NAME         Initial biome community: mixed or family-grove
  --environment MODE       constant or seasonal (biomes default to seasonal)
  --biome NAME             Use a Living Worlds habitat instead of a Lab scenario
                           (meadow, drylands, wetlands; default 54 creatures)
  --seed N                 Ecology seed, 0–4294967295 (default: 42)
  --seeds LIST             Run a paired study with 1–12 distinct comma-separated seeds
  --ticks N                Ticks per condition, 1–180000 (default: 18000)
  --population N           Initial agents, 1–500 (default: 240)
  --founder-spread X       Founder perturbation, 0–0.5 (default: 0.2)
  --mutation-rate X        Per-gene probability, 0–1 (default: 0.1)
  --mutation-magnitude X   Bounded perturbation, 0–0.5 (default: 0.08)
  --sample-interval N      Sample every N ticks, 1–3000 (default: 300)
  --history-limit N        Retained samples, 2–5000 (default: 600)
  --compare                Run matched mutation-enabled and disabled conditions
  --isogenic               Also run identical founders without mutation;
                           requires --compare
  --max-work N             Total ticks across conditions, 1–1000000
                           (default: 100000)
  --output FILE            JSON report (default: output/natural-selection.json)
  --stdout                 Print JSON to stdout instead of writing a report file
  --csv FILE               Optional evolutionary time-series CSV
  --config FILE            Optional importable experiment configuration
  --help, -h               Show this help

Each agent inherits its parent's genome; only reproduction can mutate it.
Food, energy, predators, aging, and lifecycle rules determine reproductive
success. No fitness ranking or artificial selection is used.

The comparison keeps the same world seed and founder genomes; only mutation
rate changes. Isogenic founders intentionally have zero initial diversity.
Genetic or population changes do not establish beneficial adaptation.
Runs execute sequentially without background workers. Work = ticks ×
condition count (1 normally, 2 with --compare, 3 with --compare --isogenic).
All value flags accept --name=value. Boolean flags take no value.
Output paths must differ. Existing output files are replaced.

Example:
  npm.cmd run natural-selection -- --seed 42 --ticks 18000 --compare --isogenic --csv output/natural-selection.csv --config output/heritable.json
`;

const VALUE_FLAGS = new Set([
  'scenario', 'biome', 'environment', 'community', 'seed', 'seeds', 'ticks', 'population', 'founder-spread', 'mutation-rate',
  'mutation-magnitude', 'sample-interval', 'history-limit', 'max-work', 'output', 'csv', 'config',
]);
const BOOLEAN_FLAGS = new Set(['compare', 'isogenic', 'stdout']);

export interface NaturalSelectionArguments {
  help: boolean;
  config: ExperimentConfig;
  ticks: number;
  compare: boolean;
  isogenic: boolean;
  maxWork: number;
  plannedWork: number;
  output: string;
  csv?: string;
  configuration?: string;
  study?: StudySetup;
  stdout: boolean;
}

function integer(value: string, name: string, minimum: number, maximum: number): number {
  const parsed = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new Error(`--${name} must be an integer from ${minimum} to ${maximum}.`);
  }
  return parsed;
}

function boundedNumber(value: string, name: string, maximum: number): number {
  const parsed = Number(value);
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)
      || !Number.isFinite(parsed) || parsed < 0 || parsed > maximum) {
    throw new Error(`--${name} must be a finite number from 0 to ${maximum}.`);
  }
  return parsed;
}

/** Parsing is deterministic and import-safe: no simulation or file writes occur. */
export function parseNaturalSelectionArgs(args: readonly string[]): NaturalSelectionArguments {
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
    if (!match || (!VALUE_FLAGS.has(match[1]) && !BOOLEAN_FLAGS.has(match[1]))) {
      throw new Error(`Unknown argument: ${token}`);
    }
    const flag = match[1];
    if (values.has(flag)) throw new Error(`Duplicate --${flag} argument.`);
    if (BOOLEAN_FLAGS.has(flag)) {
      if (match[2] !== undefined) throw new Error(`--${flag} takes no value.`);
      values.set(flag, 'true');
      continue;
    }
    const value = match[2] ?? args[++index];
    if (value === undefined || !value.trim() || value.startsWith('--') || value === '-h') {
      throw new Error(`--${flag} requires a value.`);
    }
    values.set(flag, value);
  }

  const seed = integer(values.get('seed') ?? '42', 'seed', 0, 4_294_967_295);
  const biome = values.get('biome') as Biome | undefined;
  if (biome !== undefined && !BIOMES.includes(biome)) throw new Error('Choose meadow, drylands, or wetlands for --biome.');
  if (biome && values.has('scenario')) throw new Error('Choose either --biome or --scenario.');
  const community = communityPreset(values.get('community') ?? 'mixed');
  if (!biome && values.has('community')) throw new Error('--community requires --biome.');
  const config = biome ? livingWorldConfig(biome, seed, undefined, community) : presetConfig(values.get('scenario') ?? 'balanced');
  if (values.has('environment')) config.environment = environmentMode(values.get('environment'));
  config.name = `${config.name}: hereditary ecology`;
  config.seed = seed;
  config.agents.population = integer(values.get('population') ?? (biome ? String(config.agents.population) : '240'), 'population', 1, 500);
  config.simulation.maxPopulation = Math.max(config.agents.population, config.simulation.maxPopulation);
  config.simulation.sampleInterval = integer(values.get('sample-interval') ?? '300', 'sample-interval', 1, 3000);
  config.simulation.historyLimit = integer(values.get('history-limit') ?? (values.has('seeds') ? '160' : '600'), 'history-limit', 2, 5000);
  config.controllers.forager = {
    id: 'heritable-forager',
    parameters: {
      founderSpread: boundedNumber(values.get('founder-spread') ?? '0.2', 'founder-spread', 0.5),
      mutationRate: boundedNumber(values.get('mutation-rate') ?? '0.1', 'mutation-rate', 1),
      mutationMagnitude: boundedNumber(values.get('mutation-magnitude') ?? '0.08', 'mutation-magnitude', 0.5),
    },
  };
  const ticks = integer(values.get('ticks') ?? '18000', 'ticks', 1, 180_000);
  const maxWork = integer(values.get('max-work') ?? '100000', 'max-work', 1, 1_000_000);
  if (values.has('seed') && values.has('seeds')) throw new Error('Use --seed or --seeds, not both.');
  const seeds = values.has('seeds') ? parseStudySeeds(values.get('seeds')!) : undefined;
  const compare = values.has('compare') || !!seeds, isogenic = values.has('isogenic');
  if (isogenic && !compare) throw new Error('--isogenic requires --compare.');
  if (compare && config.controllers.forager.parameters.mutationRate === 0) {
    throw new Error('--compare requires a positive mutation rate for the enabled condition.');
  }
  if (compare && config.controllers.forager.parameters.mutationMagnitude === 0) {
    throw new Error('--compare requires a positive mutation magnitude for the enabled condition.');
  }
  const plannedWork = ticks * (seeds?.length ?? 1) * (compare ? isogenic ? 3 : 2 : 1);
  if (plannedWork > maxWork) throw new Error(`Planned work ${plannedWork} ticks exceeds --max-work ${maxWork}.`);
  if (values.has('stdout') && values.has('output')) throw new Error('Use --stdout or --output, not both.');
  const output = values.get('output') ?? (seeds ? 'output/study.json' : 'output/natural-selection.json');
  const csv = values.get('csv'), configuration = values.get('config');
  const paths = [output, csv, configuration].filter((path): path is string => path !== undefined);
  if (new Set(paths.map(path => resolve(path).toLowerCase())).size !== paths.length) {
    throw new Error('--output, --csv, and --config paths must differ.');
  }
  const study = seeds && validateStudySetup({ config, seeds, ticks, isogenic });
  return { help, config: validateConfig(config), ticks, compare, isogenic, maxWork, plannedWork, output, csv, configuration, study, stdout: values.has('stdout') };
}

async function save(path: string, contents: string): Promise<void> {
  await mkdir(dirname(resolve(path)), { recursive: true });
  await writeFile(path, contents, 'utf8');
}

async function verifyStudyFile(path: string) {
  const file = await open(path, 'r');
  let saved;
  try {
    // Bound the read itself even if another process replaces or grows the file.
    const bytes = Buffer.alloc(STUDY_LIMITS.bytes + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await file.read(bytes, length, bytes.length - length);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    if (length > STUDY_LIMITS.bytes) throw new Error('Study exceeds the 20 MB import limit.');
    saved = parseStudy(bytes.toString('utf8', 0, length).replace(/^\uFEFF/, ''));
  } finally { await file.close(); }
  const runner = new StudyRunner(saved.setup);
  const target = verificationTicks(saved);
  const cancel = () => runner.stop('cancelled');
  process.once('SIGINT', cancel);
  try {
    while (runner.doneTicks < target && runner.report.status === 'incomplete') {
      runner.advance(Math.min(24, target - runner.doneTicks));
      await new Promise<void>(done => setImmediate(done));
    }
    const result = compareStudyEvidence(saved, runner.report);
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    process.exitCode = runner.report.status === 'cancelled' ? 130 : result.outcome === 'matched' ? 0 : 2;
  } finally { process.removeListener('SIGINT', cancel); }
}

async function main(): Promise<void> {
  const raw = process.argv.slice(2);
  const verification = raw.find(arg => arg === '--verify' || arg.startsWith('--verify='));
  if (verification) {
    const path = verification === '--verify' ? raw[1] : verification.slice('--verify='.length);
    if (raw[0] !== verification || raw.length !== (verification === '--verify' ? 2 : 1) || !path || path.startsWith('--')) {
      throw new Error('Use --verify FILE by itself.');
    }
    await verifyStudyFile(path);
    return;
  }
  const args = parseNaturalSelectionArgs(raw);
  if (args.help) { process.stdout.write(NATURAL_SELECTION_HELP); return; }
  process.stderr.write(`Sequential hereditary ecology: ${args.plannedWork} simulation ticks across ${args.plannedWork / args.ticks} condition(s).\n`);
  if (args.study) {
    const runner = new StudyRunner(args.study);
    const cancel = () => runner.stop('cancelled');
    process.once('SIGINT', cancel);
    try {
      while (runner.report.status === 'incomplete') {
        runner.advance(24);
        await new Promise<void>(done => setImmediate(done));
      }
      const json = JSON.stringify(runner.report, null, 2) + '\n';
      if (args.stdout) process.stdout.write(json);
      else await save(args.output, json);
      if (args.csv) await save(args.csv, studyCSV(runner.report));
      if (args.configuration) await save(args.configuration, JSON.stringify(args.study.config, null, 2) + '\n');
      process.stderr.write(`Study ${runner.report.status}. ${runner.doneTicks}/${runner.totalTicks} ticks completed.\n`);
      if (runner.report.status === 'cancelled') process.exitCode = 130;
    } finally { process.removeListener('SIGINT', cancel); }
    return;
  }
  const report = runNaturalSelection(args.config, args.ticks, { compare: args.compare, isogenic: args.isogenic });
  if (args.stdout) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  else await save(args.output, `${JSON.stringify(report, null, 2)}\n`);
  if (args.csv) await save(args.csv, naturalSelectionCSV(report));
  if (args.configuration) await save(args.configuration, `${JSON.stringify(args.config, null, 2)}\n`);
  for (const condition of report.conditions) {
    const { summary, stateHash, genetics } = condition.result;
    (args.stdout ? process.stderr : process.stdout).write(
      `${condition.name}: population ${summary.population}; births ${summary.births}; deaths ${summary.deaths}; hash ${stateHash}.\n`
      + (genetics ? `  Heritable foragers ${genetics.final.population}; diversity ${genetics.initial.diversity.toFixed(8)} → ${genetics.final.diversity.toFixed(8)}; living lineages ${genetics.final.livingLineages}; extinct ${genetics.final.extinctLineages}; maximum generation ${genetics.final.maxGeneration}; heritable births ${genetics.final.heritableBirths}; mutated offspring ${genetics.final.mutatedOffspring}.\n` : ''),
    );
  }
  const diagnostics = args.stdout ? process.stderr : process.stdout;
  if (!args.stdout) diagnostics.write(`JSON report: ${resolve(args.output)}\n`);
  if (args.csv) diagnostics.write(`Time-series CSV: ${resolve(args.csv)}\n`);
  if (args.configuration) diagnostics.write(`Importable configuration: ${resolve(args.configuration)}\n`);
  diagnostics.write('Gene-frequency and population changes alone do not demonstrate beneficial adaptation.\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    process.stderr.write(`TraitTide natural selection: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
