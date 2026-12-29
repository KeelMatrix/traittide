import { constants, mkdir, open, stat, writeFile } from 'node:fs/promises';
import { readBoundedFile } from './boundedFile';
import { dirname, resolve } from 'node:path';
import { runExperiment } from '../src/experiments/ExperimentRunner';
import { MAX_EXPERIMENT_BYTES, parseExperiment, serializeExperiment, experimentSizeWarning } from '../src/experiments/experimentFile';
import { cloneConfig, presetConfig, validateConfig } from '../src/experiments/config';
import { communityPreset, livingWorldConfig } from '../src/experiments/livingWorld';
import { environmentMode } from '../src/engine/Environment';
import { BIOMES, type Biome } from '../src/engine/Terrain';
import type { ExperimentResult } from '../src/engine/types';
import { MAX_CHECKPOINT_BYTES, MAX_WORLD_TICKS } from '../src/engine/Checkpoint';
import { validatePersonalWorld, trackingIds } from '../src/experiments/personalWorld';
import { Simulation } from '../src/engine/Simulation';
import { compareExperimentEvidence } from '../src/experiments/StudyVerification';

const HELP = `TraitTide headless experiments

Usage: npm run headless -- [options]
  --scenario NAME    balanced, scarcity, predators, or cooperation
                     Aliases: resource-scarcity, predator-explosion
  --biome NAME       Living Worlds recipe: meadow, drylands, or wetlands
  --community NAME   Initial biome community: mixed or family-grove
  --environment MODE constant or seasonal (biomes default to seasonal)
  --seed INTEGER     Seed from 0 to 4294967295 (default: 42)
  --seeds LIST       Comma-separated seeds; produces a result array
  --ticks INTEGER    Fixed simulation ticks, 0–10000000 (default: 10000)
  --population N     Initial agents, 0–10000; raises the cap if needed
  --input FILE       Import a configuration or exported experiment result
  --checkpoint FILE  Continue a personal world or engine checkpoint in the same format
                     Requires --ticks (additional ticks, 0–100000)
  --output FILE      Save JSON to a separate file. Omit to write to stdout.
  --help             Show this help

An imported result replays its original configuration, ticks, and live
commands. Unchanged runs must reproduce the recorded measurements. Explicit overrides
start a variation; shortening --ticks excludes later recorded commands.
--seed and --seeds are exclusive. Choose one of --input, --biome or --scenario.
Examples:
  npm run headless -- --seed 42 --ticks 10000 --population 500
  npm run headless -- --scenario scarcity --seeds 1,2,3 --output results.json
  npm run headless -- --input results/run.json --output results/replay.json
  npm run headless -- --checkpoint my-world.json --ticks 30 --output continued.json
`;

const ALIASES: Record<string, string> = { 'resource-scarcity': 'scarcity', 'predator-explosion': 'predators', 'balanced-ecosystem': 'balanced', 'cooperation-experiment': 'cooperation' };
const FLAGS = new Set(['scenario', 'biome', 'environment', 'community', 'seed', 'seeds', 'ticks', 'population', 'input', 'checkpoint', 'output']);

function parseArgs(args: string[]): Map<string, string> {
  const parsed = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token === '--help' || token === '-h') {
      if (parsed.has('help')) throw new Error('Duplicate --help argument.');
      parsed.set('help', 'true');
      continue;
    }
    const match = /^--([a-z-]+)(?:=(.*))?$/.exec(token);
    if (!match || !FLAGS.has(match[1])) throw new Error(`Unknown argument: ${token}`);
    const name = match[1];
    if (parsed.has(name)) throw new Error(`Duplicate --${name} argument.`);
    const value = match[2] ?? args[++i];
    if (!value || value.startsWith('--')) throw new Error(`--${name} requires a value.`);
    parsed.set(name, value);
  }
  return parsed;
}

function integer(value: string, name: string, maximum: number): number {
  if (!/^\d+$/.test(value)) throw new Error(`--${name} must be an integer from 0 to ${maximum}.`);
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result > maximum) throw new Error(`--${name} must be an integer from 0 to ${maximum}.`);
  return result;
}

async function saveExperiment(output: string, json: string, input?: string): Promise<void> {
  await mkdir(dirname(resolve(output)), { recursive: true });
  if (!input) return writeFile(output, json, 'utf8');

  // Case variants, symlinks and hard links can name the same file. Open without
  // truncation and keep the checked handle for both truncation and writing.
  const source = await stat(input, { bigint: true });
  const file = await open(output, constants.O_WRONLY | constants.O_CREAT);
  try {
    const target = await file.stat({ bigint: true });
    if (source.dev === target.dev && source.ino === target.ino) {
      throw new Error('Input and output paths must differ.');
    }
    await file.truncate(0);
    await file.writeFile(json, 'utf8');
  } finally {
    await file.close();
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.has('help')) { process.stdout.write(HELP); return; }
  if (args.has('checkpoint')) {
    if ([...args.keys()].some(key => !['checkpoint', 'ticks', 'output'].includes(key)) || !args.has('ticks'))
      throw new Error('--checkpoint requires --ticks and accepts only --output as an extra option.');
    const ticks = integer(args.get('ticks')!, 'ticks', 100_000);
    const source = args.get('checkpoint')!, output = args.get('output');
    if (output && resolve(source) === resolve(output)) throw new Error('Input and output paths must differ.');
    const value: unknown = JSON.parse(await readBoundedFile(source, MAX_CHECKPOINT_BYTES, 'Checkpoint', '16 MiB'));
    const personal = value && typeof value === 'object' && 'format' in value && value.format === 'traittide-personal-world'
      ? validatePersonalWorld(value) : null;
    const sim = Simulation.restore(personal ? personal.checkpoint : value);
    if (personal) {
      const { creatureIds, familyIds } = trackingIds(personal.view);
      sim.trackStories(creatureIds, familyIds);
    }
    sim.step(ticks);
    const checkpoint = sim.checkpoint();
    const json = JSON.stringify(personal ? { ...personal, checkpoint } : checkpoint);
    if (Buffer.byteLength(json) > MAX_CHECKPOINT_BYTES) throw new Error('Resulting checkpoint exceeds the 16 MiB limit.');
    if (output) {
      await mkdir(dirname(resolve(output)), { recursive: true });
      await writeFile(output, json, { encoding: 'utf8', flag: 'wx' });
      process.stderr.write(`Saved continued world at tick ${sim.tick} to ${output}.\n`);
    } else process.stdout.write(json);
    return;
  }
  if (args.has('seed') && args.has('seeds')) throw new Error('Use --seed or --seeds, not both.');
  if (args.has('input') && args.has('scenario')) throw new Error('Use --input or --scenario, not both.');
  if (args.has('biome') && (args.has('input') || args.has('scenario'))) throw new Error('--biome requires a new world. Use it separately from --input and --scenario.');
  const mode = args.has('environment') ? environmentMode(args.get('environment')) : undefined;
  const community = communityPreset(args.get('community') ?? 'mixed');
  if (args.has('community') && !args.has('biome')) throw new Error('--community requires --biome.');
  const biome = args.get('biome') as Biome | undefined;
  if (biome !== undefined && !BIOMES.includes(biome)) throw new Error('Choose meadow, drylands, or wetlands for --biome.');
  if (args.has('input') && args.has('output') && resolve(args.get('input')!) === resolve(args.get('output')!)) throw new Error('Input and output paths must differ.');

  const scenario = args.get('scenario') ?? 'balanced';
  const imported = args.has('input')
    ? parseExperiment(await readBoundedFile(args.get('input')!, MAX_EXPERIMENT_BYTES, 'Experiment', '20 MB'))
    : undefined;
  const base = imported?.config ?? (biome ? livingWorldConfig(biome, 42, mode, community) : presetConfig(ALIASES[scenario] ?? scenario));
  const ticks = args.has('ticks') ? integer(args.get('ticks')!, 'ticks', MAX_WORLD_TICKS) : imported?.result?.ticks ?? 10_000;
  const batch = args.has('seeds');
  const seedValues = batch ? args.get('seeds')!.split(',') : [args.get('seed') ?? String(base.seed)];
  if (seedValues.length > 1000) throw new Error('--seeds supports at most 1,000 seeds per batch.');
  const seeds = seedValues.map(seed => integer(seed.trim(), batch ? 'seeds' : 'seed', 4_294_967_295));
  const population = args.has('population') ? integer(args.get('population')!, 'population', 10_000) : undefined;
  const commands = imported?.result?.commands.filter(command => command.tick <= ticks) ?? [];
  const results: ExperimentResult[] = [];

  for (const seed of seeds) {
    const config = biome ? livingWorldConfig(biome, seed, mode, community) : cloneConfig(base);
    config.seed = seed;
    if (mode) config.environment = mode;
    if (population !== undefined) {
      config.agents.population = population;
      config.simulation.maxPopulation = Math.max(config.simulation.maxPopulation, population);
    }
    const clean = validateConfig(config);
    const source = imported?.result;
    const unchanged = source && ticks === source.ticks && JSON.stringify(clean) === JSON.stringify(source.config);
    const result = runExperiment(clean, ticks, commands);
    if (unchanged) {
      const difference = compareExperimentEvidence(source, result)[0];
      if (difference) throw new Error(`Replay mismatch at ${difference.field}: saved ${difference.saved}, recomputed ${difference.recomputed}.`);
    }
    results.push(result);
  }

  const json = (batch ? JSON.stringify(results) : serializeExperiment(results[0])) + '\n';
  const warning = !batch && experimentSizeWarning(json);
  if (warning) process.stderr.write(`Warning: ${warning}\n`);
  const output = args.get('output');
  if (output) {
    await saveExperiment(output, json, args.get('input'));
    process.stderr.write(`Saved ${results.length} experiment${results.length === 1 ? '' : 's'} to ${output}.\n`);
  } else process.stdout.write(json);
}

main().catch((error: unknown) => {
  process.stderr.write(`TraitTide: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
