import { ENVIRONMENT_COLUMNS, sampleEnvironmentCSV } from './environmentCSV';
import { validateChronicle } from '../analytics/chronicleValidation';
import { validateEnvironmentEvidence } from '../engine/Environment';
import { generateTerrain } from '../engine/Terrain';
import { BUILTIN_CONTROLLERS } from '../agents/controllers';
import { ENGINE_VERSION, type ExperimentConfig, type ExperimentResult } from '../engine/types';
import { validateConfig } from './config';
import { requireObject, validateCommands, validateMetricHistory, validateMetrics } from './resultValidation';
import { exceedsByteLimit } from './jsonSize';
import { validateGeneticsState, validateIntroductionEvidence } from './geneticsPersistence';
import { MAX_WORLD_TICKS } from '../engine/Checkpoint';

export const MAX_EXPERIMENT_BYTES = 20_000_000;

export function serializeExperiment(result: ExperimentResult): string {
  return JSON.stringify(result);
}

export function experimentSizeWarning(json: string): string | null {
  return exceedsByteLimit(json, MAX_EXPERIMENT_BYTES)
    ? 'The result exceeds the 20 MB import limit. Its data is intact, but TraitTide cannot reopen this file.'
    : null;
}

export function parseExperiment(text: string) {
  if (exceedsByteLimit(text, MAX_EXPERIMENT_BYTES)) throw new Error('Experiment file exceeds the 20 MB limit.');
  let value: unknown;
  try { value = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { throw new Error('This file is not valid JSON.'); }
  return parseExperimentValue(value);
}

function validateControllerVersions(input: unknown, config: ExperimentConfig) {
  const versionEntries = Object.entries(requireObject(input, 'Controller versions'));
  if (versionEntries.length > 1000) throw new Error('Too many controller versions in result.');
  const controllerVersions = Object.fromEntries(versionEntries.map(([id, version]) => {
    if (!id.trim() || id.length > 80 || typeof version !== 'string' || !version.trim() || version.length > 80) {
      throw new Error('Controller versions must map controller IDs to nonempty version strings of at most 80 characters.');
    }
    return [id, version] as const;
  }));
  // Only configured controllers are replay dependencies. Adding an unused
  // registry entry cannot invalidate an unchanged, current-format result.
  for (const id of new Set(Object.values(config.controllers).map(controller => controller.id))) {
    const controller = BUILTIN_CONTROLLERS.find(entry => entry.id === id);
    if (!controller) throw new Error(`Unknown controller: ${id}`);
    if (controllerVersions[id] !== controller.version) throw new Error(`Controller version mismatch: ${id}`);
  }
  return controllerVersions;
}

/** Validate one entry in an already decoded file, study or browser notebook. */
export function parseExperimentValue(value: unknown): { config: ExperimentConfig; result?: ExperimentResult } {
  if (!value || typeof value !== 'object' || !('format' in value) || value.format !== 'traittide-result') {
    return { config: validateConfig(value) };
  }
  const r = value as ExperimentResult, config = validateConfig(r.config);
  if (r.version !== 2 || r.engineVersion !== ENGINE_VERSION) throw new Error('Result uses a different engine version. Import its configuration separately to start a new experiment.');
  const worldId = config.world.habitat ? generateTerrain(config).id : undefined;
  if (r.worldId !== worldId) throw new Error('Generated world identity does not match the recorded recipe.');
  if (!Number.isInteger(r.ticks) || r.ticks < 0 || r.ticks > MAX_WORLD_TICKS) throw new Error('Invalid result tick count.');
  const environment = validateEnvironmentEvidence(r.environment, config, r.ticks);
  const controllerVersions = validateControllerVersions(r.controllerVersions, config);
  if (typeof r.name !== 'string' || !r.name.trim() || r.name.length > 120) throw new Error('Result name must contain 1–120 characters.');
  if (typeof r.createdAt !== 'string' || r.createdAt.length > 40 || !Number.isFinite(Date.parse(r.createdAt))) throw new Error('Result creation date is invalid.');
  if (typeof r.stateHash !== 'string' || !/^[0-9a-f]{8}$/.test(r.stateHash)) throw new Error('Result fingerprint must be eight hexadecimal characters.');
  const commands = validateCommands(r.commands, r.ticks, config.world);
  const summary = validateMetrics(r.summary, r.ticks, config);
  if (summary.tick !== r.ticks) throw new Error('Summary tick does not match run length.');
  const series = validateMetricHistory(r.series, config, summary, commands);
  const hereditary = config.controllers.forager.id === 'heritable-forager';
  if (!hereditary && r.genetics !== undefined) throw new Error('Genetics data requires the heritable-forager controller.');
  const genetics = hereditary ? validateGeneticsState(r.genetics, config, r.ticks, summary) : undefined;
  validateIntroductionEvidence(genetics, commands);
  if (worldId) validateChronicle(r.chronicle, { tick: r.ticks, config, commands, counters: summary.counters, genetics });
  else if (r.chronicle !== undefined) throw new Error('Unexpected world chronicle in a classic result.');
  return {
    config,
    result: {
      format: 'traittide-result', version: 2, environment, engineVersion: ENGINE_VERSION, controllerVersions,
      name: r.name, createdAt: r.createdAt, ticks: r.ticks, stateHash: r.stateHash, config, commands, summary, series,
      ...(genetics ? { genetics } : {}),
      ...(worldId ? { worldId, chronicle: structuredClone(r.chronicle!) } : {}),
    },
  };
}

export function toCSV(result: ExperimentResult): string {
  const rows = result.series.slice();
  // A terminal edit can change population and resources after the last scheduled sample.
  if (rows.at(-1)?.tick === result.summary.tick) rows.pop();
  rows.push(result.summary);
  const environmental = sampleEnvironmentCSV(result);
  return ['tick,time,population,forager,cooperator,hunter,random,average_energy,median_energy,available_food,food_energy,births,deaths,average_age,average_survival,growth_per_minute,food_consumed,sharing_events,energy_shared,hunting_events,introductions,seed,' + ENVIRONMENT_COLUMNS.join(','),
    ...rows.map(m => [m.tick, m.time, m.population, m.species.forager, m.species.cooperator, m.species.hunter, m.species.random, m.averageEnergy, m.medianEnergy, m.availableFood, m.totalFoodEnergy, m.births, m.deaths, m.averageAge, m.averageSurvival ?? '', m.growthRate, m.foodConsumed, m.counters.sharingEvents, m.counters.energyShared, m.counters.huntingEvents, m.counters.introductions ?? 0, result.config.seed, ...environmental(m.tick)].join(',')),
  ].join('\r\n');
}
