import { SPECIES, type Behavior, type Counters, type ExperimentConfig, type ExternalCommand, type Metrics } from '../engine/types';
import { MAX_INTRODUCTIONS, validateHabitatEdit } from '../engine/HabitatEdit';
import { habitatCellCount } from '../engine/Terrain';
import { validateLive } from './config';

export function validateCommands(input: unknown, endTick: number, world: ExperimentConfig['world']): ExternalCommand[] {
  if (!Array.isArray(input) || input.length > 10000) throw new Error('Commands must be an array with at most 10,000 entries.');
  let lastTick = 0;
  return input.map((entry: unknown) => {
    if (!entry || typeof entry !== 'object') throw new Error('Invalid external command.');
    const c = entry as Partial<ExternalCommand>;
    if (!Number.isInteger(c.tick) || c.tick! < lastTick || c.tick! > endTick) throw new Error('External commands must have ordered ticks within the run.');
    lastTick = c.tick!;
    if (c.type === 'habitat') {
      if (!world.habitat) throw new Error('Habitat edits require a generated habitat.');
      return { tick: lastTick, type: c.type, values: validateHabitatEdit(c.values, habitatCellCount(world)) };
    }
    if (c.type === 'environment') return { tick: lastTick, type: c.type, values: validateLive(c.values) };
    throw new Error('Unknown external command.');
  });
}

const BEHAVIORS: Behavior[] = ['searching', 'foraging', 'fleeing', 'hunting', 'resting', 'sharing'];
export function requireObject(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} must be an object.`);
  return value as Record<string, unknown>;
}
function finite(value: unknown, label: string, min = 0, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || (integer && !Number.isInteger(value))) throw new Error(`Invalid ${label} in result metrics.`);
  return value;
}
export function validateMetrics(value: unknown, endTick: number, config: ExperimentConfig): Metrics {
  const m = requireObject(value, 'Metrics'), speciesInput = requireObject(m.species, 'Species counts'), behaviorsInput = requireObject(m.behaviors, 'Behavior counts');
  const countersInput = requireObject(m.counters, 'Counters'), seconds = requireObject(countersInput.behaviorSeconds, 'Behavior seconds');
  const counters = {} as Counters;
  if (countersInput.introductions !== undefined) {
    counters.introductions = finite(countersInput.introductions, 'introductions', 1, true);
    if (counters.introductions > MAX_INTRODUCTIONS) throw new Error('Too many introductions.');
  }
  for (const key of ['births', 'deaths', 'starvation', 'predation', 'oldAge', 'feedingEvents', 'huntingEvents', 'sharingEvents'] as const) counters[key] = finite(countersInput[key], key, 0, true);
  for (const key of ['energyShared', 'foodConsumed', 'survivalTotal', 'distanceTotal'] as const) counters[key] = finite(countersInput[key], key);
  counters.behaviorSeconds = Object.fromEntries(BEHAVIORS.map(b => [b, finite(seconds[b], b)])) as Counters['behaviorSeconds'];
  const species = Object.fromEntries(SPECIES.map(s => [s, finite(speciesInput[s], s, 0, true)])) as Metrics['species'];
  const behaviors = Object.fromEntries(BEHAVIORS.map(b => [b, finite(behaviorsInput[b], b, 0, true)])) as Metrics['behaviors'];
  const result: Metrics = {
    tick: finite(m.tick, 'tick', 0, true), time: finite(m.time, 'time'), population: finite(m.population, 'population', 0, true), species, behaviors, counters,
    averageEnergy: finite(m.averageEnergy, 'averageEnergy'), medianEnergy: finite(m.medianEnergy, 'medianEnergy'), averageAge: finite(m.averageAge, 'averageAge'), availableFood: finite(m.availableFood, 'availableFood', 0, true),
    totalFoodEnergy: finite(m.totalFoodEnergy, 'totalFoodEnergy'), growthRate: finite(m.growthRate, 'growthRate', -Number.MAX_VALUE), averageSurvival: m.averageSurvival === null ? null : finite(m.averageSurvival, 'averageSurvival'),
    births: finite(m.births, 'births', 0, true), deaths: finite(m.deaths, 'deaths', 0, true), foodConsumed: finite(m.foodConsumed, 'foodConsumed'), averageDistance: finite(m.averageDistance, 'averageDistance'),
  };
  if (result.tick > endTick || Math.abs(result.time - result.tick * config.simulation.fixedDeltaTime) > 1e-6) throw new Error('Metric timestamp is inconsistent.');
  if (result.population > config.simulation.maxPopulation || Object.values(species).reduce((a, b) => a + b, 0) !== result.population || Object.values(behaviors).reduce((a, b) => a + b, 0) !== result.population) throw new Error('Metric population totals are inconsistent.');
  if (counters.deaths !== counters.starvation + counters.predation + counters.oldAge || result.births !== counters.births || result.deaths !== counters.deaths || result.foodConsumed !== counters.foodConsumed) throw new Error('Metric event totals are inconsistent.');
  const maxEvents = result.tick * config.simulation.maxPopulation;
  if (result.births > maxEvents || result.deaths > maxEvents ||
      result.population !== config.agents.population + (counters.introductions ?? 0) + result.births - result.deaths) {
    throw new Error('Metric population disagrees with births, deaths and introductions.');
  }
  return result;
}

/** Both ecological and hereditary samples retain the same suffix, starting at tick zero until full. */
export function sampleWindow(config: ExperimentConfig, endTick: number) {
  const { sampleInterval, historyLimit } = config.simulation;
  const total = Math.floor(endTick / sampleInterval) + 1;
  const count = Math.min(total, historyLimit);
  return { count, tickAt: (index: number) => (total - count + index) * sampleInterval };
}

function checkCumulative(previous: Counters, current: Counters): void {
  for (const key of Object.keys(previous) as (keyof Counters)[]) {
    if (key === 'behaviorSeconds') {
      if (BEHAVIORS.some(b => previous.behaviorSeconds[b] > current.behaviorSeconds[b])) {
        throw new Error('Behavior durations cannot decrease.');
      }
    } else if ((previous[key] ?? 0) > (current[key] ?? 0)) {
      throw new Error(`Cumulative ${key} cannot decrease.`);
    }
  }
}

export function validateMetricHistory(input: unknown, config: ExperimentConfig, summary: Metrics, commands: ExternalCommand[]): Metrics[] {
  const window = sampleWindow(config, summary.tick);
  if (!Array.isArray(input) || input.length !== window.count) throw new Error('Invalid metric history length.');
  let nextCommand = 0, introductions = 0;
  let previous: Counters | undefined;
  function checkSample(sample: Metrics, terminal = false) {
    // Commands at a sample tick happen after that sample, but before the final summary.
    while (nextCommand < commands.length && (terminal || commands[nextCommand].tick < sample.tick)) {
      const command = commands[nextCommand++];
      if (command.type === 'habitat' && command.values.tool === 'introduce') introductions += command.values.cells.length;
    }
    if ((sample.counters.introductions ?? 0) !== introductions) throw new Error('Recorded introductions disagree with metrics.');
    if (previous) checkCumulative(previous, sample.counters);
    previous = sample.counters;
  }
  const history = input.map((row, index) => {
    const sample = validateMetrics(row, summary.tick, config);
    if (sample.tick !== window.tickAt(index)) throw new Error('Metric samples must follow the configured sampling interval.');
    checkSample(sample);
    return sample;
  });
  checkSample(summary, true);
  return history;
}
