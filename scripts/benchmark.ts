import { mkdir, writeFile } from 'node:fs/promises';
import { arch, cpus, platform, release } from 'node:os';
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { ENGINE_VERSION, Simulation } from '../src/engine/Simulation';
import { presetConfig } from '../src/experiments/config';

const HELP = `TraitTide simulation benchmark

Usage: npm run benchmark -- [options]
  --ticks INTEGER       Measured ticks per population (default: 600)
  --warmup INTEGER      Warmup ticks before measurement (default: 120)
  --populations LIST    Initial populations (default: 200,1000)
  --include-10000       Also measure the optional 10,000-agent case
  --seed INTEGER        Reproducible initial seed (default: 42)
  --scenario NAME       balanced, scarcity, predators, or cooperation
  --output FILE         Save JSON; otherwise write JSON to stdout
  --help                Show this help

Each case warms and measures the actual Simulation engine. Populations may
change during both periods. Measurements exclude initialization, warmup,
hashing, and file output, and include normal metric sampling. No rendering.
Examples:
  npm run benchmark -- --output output/benchmark.json
  npm run benchmark -- --include-10000 --ticks 300 --warmup 60
`;

function integer(value: string, name: string, minimum: number, maximum: number): number {
  if (!/^\d+$/.test(value)) throw new Error(`--${name} must be an integer from ${minimum} to ${maximum}.`);
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < minimum || number > maximum) throw new Error(`--${name} must be an integer from ${minimum} to ${maximum}.`);
  return number;
}

function parseArgs(args: string[]): Map<string, string> {
  const values = new Set(['ticks', 'warmup', 'populations', 'seed', 'scenario', 'output']);
  const flags = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token === '--help' || token === '-h' || token === '--include-10000') {
      const name = token === '--include-10000' ? 'include-10000' : 'help';
      if (flags.has(name)) throw new Error(`Duplicate --${name} argument.`);
      flags.set(name, 'true');
      continue;
    }
    const match = /^--([a-z-]+)(?:=(.*))?$/.exec(token);
    if (!match || !values.has(match[1])) throw new Error(`Unknown argument: ${token}`);
    if (flags.has(match[1])) throw new Error(`Duplicate --${match[1]} argument.`);
    const value = match[2] ?? args[++i];
    if (!value || value.startsWith('--')) throw new Error(`--${match[1]} requires a value.`);
    flags.set(match[1], value);
  }
  return flags;
}

async function main(): Promise<void> {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.has('help')) { process.stdout.write(HELP); return; }
  const ticks = integer(flags.get('ticks') ?? '600', 'ticks', 1, 10_000_000);
  const warmup = integer(flags.get('warmup') ?? '120', 'warmup', 0, 1_000_000);
  const seed = integer(flags.get('seed') ?? '42', 'seed', 0, 4_294_967_295);
  const populations = [...new Set((flags.get('populations') ?? '200,1000').split(',').map(value => integer(value.trim(), 'populations', 1, 10_000)))];
  if (flags.has('include-10000') && !populations.includes(10_000)) populations.push(10_000);
  if (populations.length > 50) throw new Error('Use at most 50 population sizes per benchmark.');
  const scenario = flags.get('scenario') ?? 'balanced';
  const rows = [];

  for (const population of populations) {
    const config = presetConfig(scenario, seed);
    config.agents.population = population;
    config.simulation.maxPopulation = Math.max(config.simulation.maxPopulation, population);
    const simulation = new Simulation(config);
    simulation.step(warmup);
    const measuredStartPopulation = simulation.agents.length;
    const started = performance.now();
    simulation.step(ticks);
    const elapsedMs = performance.now() - started;
    rows.push({
      initialPopulation: population,
      measuredStartPopulation,
      finalPopulation: simulation.agents.length,
      warmupTicks: warmup,
      measuredTicks: ticks,
      elapsedMs: Number(elapsedMs.toFixed(3)),
      millisecondsPerTick: Number((elapsedMs / ticks).toFixed(6)),
      ticksPerSecond: Number((ticks / (elapsedMs / 1000)).toFixed(3)),
      simulatedSecondsPerWallSecond: Number((ticks * config.simulation.fixedDeltaTime / (elapsedMs / 1000)).toFixed(3)),
      stateHash: simulation.stateHash(),
    });
  }

  const processors = cpus();
  const report = {
    format: 'traittide-benchmark', version: 1, engineVersion: ENGINE_VERSION,
    measuredAt: new Date().toISOString(),
    environment: { node: process.version, platform: platform(), architecture: arch(), osRelease: release(), cpu: processors[0]?.model ?? 'Unknown', logicalCores: processors.length },
    scenario, seed,
    method: 'One seeded simulation per initial population; warmup followed by timed fixed ticks. Initialization, warmup, hashing, file output, and rendering excluded. Normal metric collection included.',
    results: rows,
  };
  const json = `${JSON.stringify(report, null, 2)}\n`;
  const output = flags.get('output');
  if (output) {
    await mkdir(dirname(resolve(output)), { recursive: true });
    await writeFile(output, json, 'utf8');
    process.stderr.write(`Saved ${rows.length} benchmark cases to ${output}.\n`);
  } else process.stdout.write(json);
}

main().catch((error: unknown) => {
  process.stderr.write(`TraitTide benchmark: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
