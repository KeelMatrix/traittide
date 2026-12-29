import { describe, expect, it } from 'vitest';
import { Simulation } from '../engine/Simulation';
import { presetConfig, validateConfig } from '../experiments/config';
import { parseExperiment, toCSV } from '../experiments/experimentFile';
import { runExperiment } from '../experiments/ExperimentRunner';
import { validateCommands } from '../experiments/resultValidation';
import type { ExperimentConfig, ExperimentResult, ExternalCommand } from '../engine/types';
import { DEFAULT_GENOME, genomeToParameters } from '../evolution/Genome';
import { compareExperimentEvidence } from '../experiments/StudyVerification';

function config(): ExperimentConfig {
  const value = presetConfig('cooperation', 123);
  value.agents.population = 12;
  value.world.obstacles = 0;
  value.resources.count = 10;
  value.simulation.sampleInterval = 5;
  value.simulation.historyLimit = 12;
  return value;
}

const baseline = runExperiment(config(), 12);
const copyResult = (): ExperimentResult => structuredClone(baseline);

describe('configuration and result persistence', () => {
  it('round-trips a complete configuration with independent nested values', () => {
    const original = config();
    original.controllers.cooperator.parameters.shareThreshold = 80;
    const imported = parseExperiment(JSON.stringify(original));
    expect(imported.config).toEqual(original);
    expect(imported.result).toBeUndefined();
    imported.config.controllers.cooperator.parameters.shareThreshold = 999;
    expect(original.controllers.cooperator.parameters.shareThreshold).toBe(80);
  });

  it('round-trips every exported result field and reproduces its fingerprint', () => {
    const imported = parseExperiment(JSON.stringify(baseline));
    expect(imported.config).toEqual(baseline.config);
    expect(imported.result).toEqual(baseline);
    expect(runExperiment(imported.config, imported.result!.ticks, imported.result!.commands).stateHash).toBe(baseline.stateHash);
    imported.result!.summary.counters.behaviorSeconds.searching = 999;
    expect(baseline.summary.counters.behaviorSeconds.searching).not.toBe(999);
  });

  it('imports and reproduces current-format results without an unused evolved controller version', () => {
    const original = copyResult();
    delete original.controllerVersions['evolved-forager'];
    const imported = parseExperiment(JSON.stringify(original)).result!;
    expect(imported).toEqual(original);
    expect(imported.controllerVersions).not.toHaveProperty('evolved-forager');
    const replay = runExperiment(imported.config, imported.ticks, imported.commands);
    expect(compareExperimentEvidence(imported, replay)).toEqual([]);
    replay.controllerVersions.forager = 'changed';
    expect(compareExperimentEvidence(imported, replay)[0].field).toBe('result.controllerVersions.forager');
  });

  it('checks only configured controller versions and preserves detached metadata', () => {
    const original = copyResult();
    original.controllerVersions['evolved-forager'] = '9.0.0';
    const imported = parseExperiment(JSON.stringify(original)).result!;
    expect(imported.controllerVersions).toEqual(original.controllerVersions);
    expect(imported.controllerVersions).not.toBe(original.controllerVersions);
    imported.controllerVersions['evolved-forager'] = 'changed';
    expect(original.controllerVersions['evolved-forager']).toBe('9.0.0');
  });

  it.each(['missing', 'mismatched'])('rejects %s versions for a configured evolved controller', kind => {
    const evolvedConfig = config();
    evolvedConfig.controllers.forager = { id: 'evolved-forager', parameters: genomeToParameters(DEFAULT_GENOME) };
    const result = runExperiment(evolvedConfig, 12);
    if (kind === 'missing') delete result.controllerVersions['evolved-forager'];
    else result.controllerVersions['evolved-forager'] = '999.0.0';
    expect(() => parseExperiment(JSON.stringify(result))).toThrow('Controller version mismatch: evolved-forager');
  });

  it('rejects unknown configured controllers even when their version is supplied', () => {
    const original = copyResult();
    original.config.controllers.forager = { id: 'unknown-controller', parameters: {} };
    original.controllerVersions['unknown-controller'] = '1.0.0';
    expect(() => parseExperiment(JSON.stringify(original))).toThrow('Unknown controller: unknown-controller');
  });

  it('rejects malformed JSON and invalid configuration values', () => {
    expect(() => parseExperiment('{broken')).toThrow('not valid JSON');
    expect(() => parseExperiment('null')).toThrow();
    const invalid = config();
    invalid.agents.hunterRatio = 0.8;
    invalid.agents.cooperativeRatio = 0.8;
    expect(() => validateConfig(invalid)).toThrow('Species ratios');
    invalid.agents.hunterRatio = invalid.agents.cooperativeRatio = 0;
    invalid.simulation.fixedDeltaTime = 0;
    expect(() => parseExperiment(JSON.stringify(invalid))).toThrow('fixedDeltaTime');
  });

  const corruptions: [string, (result: ExperimentResult) => void][] = [
    ['object-shaped name', result => { Object.assign(result, { name: { text: 'Bad' } }); }],
    ['blank name', result => { result.name = ' '; }],
    ['missing creation date', result => { Reflect.deleteProperty(result, 'createdAt'); }],
    ['invalid creation date', result => { result.createdAt = 'not-a-date'; }],
    ['object creation date', result => { Object.assign(result, { createdAt: {} }); }],
    ['invalid state hash', result => { result.stateHash = 'not-a-fingerprint'; }],
    ['numeric state hash', result => { Object.assign(result, { stateHash: 12345678 }); }],
    ['unsupported engine version', result => { result.engineVersion = '999.0.0'; }],
    ['obsolete format version', result => { Object.assign(result, { version: 1 }); }],
    ['unsupported future format version', result => { Object.assign(result, { version: 3 }); }],
    ['incompatible controller version', result => { result.controllerVersions.forager = '999'; }],
    ['missing controller versions', result => { Reflect.deleteProperty(result, 'controllerVersions'); }],
    ['string controller versions', result => { Object.assign(result, { controllerVersions: '1.0.0' }); }],
    ['array controller versions', result => { Object.assign(result, { controllerVersions: ['1.0.0'] }); }],
    ['null controller versions', result => { Object.assign(result, { controllerVersions: null }); }],
    ['object-valued controller version', result => { Object.assign(result.controllerVersions, { forager: {} }); }],
    ['empty controller version', result => { result.controllerVersions.forager = ' '; }],
    ['oversized unused controller version', result => { result.controllerVersions['evolved-forager'] = 'x'.repeat(81); }],
    ['fractional total ticks', result => { result.ticks = 1.5; }],
    ['missing summary', result => { Reflect.deleteProperty(result, 'summary'); }],
    ['missing summary counters', result => { Reflect.deleteProperty(result.summary, 'counters'); }],
    ['missing counter field', result => { Reflect.deleteProperty(result.summary.counters, 'energyShared'); }],
    ['missing behavior seconds', result => { Reflect.deleteProperty(result.summary.counters, 'behaviorSeconds'); }],
    ['missing summary metric', result => { Reflect.deleteProperty(result.summary, 'averageEnergy'); }],
    ['missing series', result => { Reflect.deleteProperty(result, 'series'); }],
    ['missing retained sample', result => { result.series.splice(1, 1); }],
    ['off-schedule sample', result => {
      result.series[1].tick = 4;
      result.series[1].time = 4 * result.config.simulation.fixedDeltaTime;
    }],
    ['unaccounted animal', result => {
      result.summary.population++;
      result.summary.species.forager++;
      result.summary.behaviors.searching++;
    }],
    ['wrong starting species despite conserved population', result => {
      result.series[0].species.forager--;
      result.series[0].species.hunter++;
    }],
    ['regressing cumulative measurements', result => {
      result.series[1].foodConsumed = result.series[1].counters.foodConsumed = result.summary.foodConsumed + 1;
    }],
    ['unlogged introduction in sample', result => {
      const sample = result.series[1];
      sample.counters.introductions = 1;
      sample.population++;
      sample.species.forager++;
      sample.behaviors.searching++;
    }],
    ['missing series counters', result => { Reflect.deleteProperty(result.series[0], 'counters'); }],
    ['missing series metric', result => { Reflect.deleteProperty(result.series[0], 'averageEnergy'); }],
    ['unordered samples', result => { result.series.reverse(); }],
    ['duplicate sample ticks', result => { result.series[1] = structuredClone(result.series[0]); }],
    ['oversized metric history', result => { result.series = Array.from({ length: 13 }, () => structuredClone(result.summary)); }],
    ['summary timestamp mismatch', result => { result.summary.time += 1; }],
    ['summary tick mismatch', result => { result.summary.tick = 10; result.summary.time = 10 * result.config.simulation.fixedDeltaTime; }],
    ['population total mismatch', result => { result.summary.population += 1; }],
    ['species count mismatch', result => { result.summary.species.forager += 1; }],
    ['behavior count mismatch', result => { result.summary.behaviors.searching += 1; }],
    ['counter total mismatch', result => { result.summary.counters.deaths += 1; }],
    ['negative energy', result => { result.summary.averageEnergy = -1; }],
    ['fractional population', result => { result.summary.population = 1.5; }],
    ['null numeric metric', result => { Object.assign(result.summary, { medianEnergy: null }); }],
  ];

  it.each(corruptions)('rejects imported result with %s', (_name, corrupt) => {
    const value = copyResult();
    corrupt(value);
    expect(() => parseExperiment(JSON.stringify(value))).toThrow();
  });
});

describe('recorded environmental command replay', () => {
  it('replays tick-zero, repeated-tick, and terminal-tick commands in order', () => {
    const value = config();
    const commands: ExternalCommand[] = [
      { tick: 0, type: 'environment', values: { metabolism: 0.5 } },
      { tick: 0, type: 'environment', values: { regeneration: 0 } },
      { tick: 4, type: 'environment', values: { metabolism: 1.2 } },
      { tick: 12, type: 'environment', values: { regeneration: 2 } },
      { tick: 12, type: 'environment', values: { metabolism: 0.1 } },
    ];
    const direct = new Simulation(value);
    direct.applyEnvironment({ metabolism: 0.5 });
    direct.applyEnvironment({ regeneration: 0 });
    direct.step(4);
    direct.applyEnvironment({ metabolism: 1.2 });
    direct.step(8);
    direct.applyEnvironment({ regeneration: 2 });
    direct.applyEnvironment({ metabolism: 0.1 });
    const result = runExperiment(value, 12, commands);
    expect(result.commands).toEqual(commands);
    expect(result.stateHash).toBe(direct.stateHash());
    const imported = parseExperiment(JSON.stringify(result)).result!;
    expect(runExperiment(imported.config, imported.ticks, imported.commands).stateHash).toBe(result.stateHash);
    expect(result.config.agents.metabolism).toBe(value.agents.metabolism);
  });

  it('applies terminal commands even when run length is zero', () => {
    const commands: ExternalCommand[] = [{ tick: 0, type: 'environment', values: { metabolism: 3 } }];
    const result = runExperiment(config(), 0, commands);
    const direct = new Simulation(config());
    direct.applyEnvironment({ metabolism: 3 });
    expect(result.stateHash).toBe(direct.stateHash());
    expect(result.commands).toEqual(commands);
    expect(result.summary.tick).toBe(0);
    expect(parseExperiment(JSON.stringify(result)).result).toEqual(result);
  });

  const malformed: [string, unknown][] = [
    ['not an array', {}],
    ['null command', [null]],
    ['unknown command type', [{ tick: 0, type: 'teleport', values: {} }]],
    ['negative tick', [{ tick: -1, type: 'environment', values: {} }]],
    ['fractional tick', [{ tick: 0.5, type: 'environment', values: {} }]],
    ['out-of-range tick', [{ tick: 13, type: 'environment', values: {} }]],
    ['out-of-order ticks', [{ tick: 5, type: 'environment', values: {} }, { tick: 4, type: 'environment', values: {} }]],
    ['unknown setting', [{ tick: 0, type: 'environment', values: { speed: 50 } }]],
    ['invalid setting range', [{ tick: 0, type: 'environment', values: { metabolism: -1 } }]],
    ['missing values', [{ tick: 0, type: 'environment' }]],
    ['habitat edit in a classic world', [{ tick: 12, type: 'habitat', values: { tool: 'plant', cells: [0] } }]],
  ];

  it.each(malformed)('rejects malformed commands: %s', (_label, commands) => {
    expect(() => validateCommands(commands, 12, baseline.config.world)).toThrow();
    const result = copyResult();
    Object.assign(result, { commands });
    expect(() => parseExperiment(JSON.stringify(result))).toThrow();
  });

  it('detaches accepted command values from their source', () => {
    const source = [{ tick: 0, type: 'environment', values: { metabolism: 1 } }] satisfies ExternalCommand[];
    const accepted = validateCommands(source, 0, baseline.config.world);
    source[0].values.metabolism = 8;
    expect(accepted[0]).toEqual({ tick: 0, type: 'environment', values: { metabolism: 1 } });
  });

  it('checks brush cells against the actual habitat size before replay', () => {
    const world = { width: 241, height: 240, obstacles: 0, habitat: { biome: 'meadow', version: 1 } } as const;
    const commands = [{ tick: 12, type: 'habitat', values: { tool: 'plant', cells: [109] } }];
    expect(validateCommands(commands, 12, world)).toEqual(commands);
    commands[0].values.cells = [110];
    expect(() => validateCommands(commands, 12, world)).toThrow('inside the world');
  });
});

describe('CSV consistency', () => {
  it('includes the unsampled final tick and agrees with result metrics', () => {
    const lines = toCSV(baseline).split('\r\n').map(line => line.split(','));
    const headers = lines[0];
    const index = (key: string) => headers.indexOf(key);
    expect(headers).toHaveLength(29);
    expect(headers.slice(20)).toEqual(['introductions', 'seed', 'engine_version', 'environment_mode', 'seasonal_phase', 'dry_stage', 'dry_region', 'dry_spells_started', 'dry_regions_since_previous_row']);
    expect(lines.slice(1).map(row => Number(row[index('tick')]))).toEqual([0, 5, 10, 12]);
    for (const row of lines) expect(row).toHaveLength(headers.length);
    const last = lines.at(-1)!;
    expect(Number(last[index('population')])).toBe(baseline.summary.population);
    expect(Number(last[index('average_energy')])).toBe(baseline.summary.averageEnergy);
    expect(Number(last[index('food_consumed')])).toBe(baseline.summary.foodConsumed);
    expect(Number(last[index('sharing_events')])).toBe(baseline.summary.counters.sharingEvents);
    expect(Number(last[index('energy_shared')])).toBe(baseline.summary.counters.energyShared);
    expect(Number(last[index('hunting_events')])).toBe(baseline.summary.counters.huntingEvents);
    expect(last[index('average_survival')]).toBe('');
  });

  it('does not duplicate a final tick that was already sampled', () => {
    const result = runExperiment(config(), 10);
    const ticks = toCSV(result).split('\r\n').slice(1).map(row => Number(row.split(',')[0]));
    expect(ticks).toEqual([0, 5, 10]);
    expect(result.series.map(sample => sample.tick)).toEqual(ticks);
  });
});
