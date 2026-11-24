import { describe, expect, it } from 'vitest';
import { CYCLE_TICKS, EnvironmentDynamics, REGIONS, environmentAtTick, localRegeneration, regionAt } from '../engine/Environment';
import { Simulation } from '../engine/Simulation';
import { SimulationClock } from '../engine/SimulationClock';
import { livingWorldConfig } from '../experiments/livingWorld';
import { parseExperiment, toCSV } from '../experiments/ExperimentRunner';
import { studyCSV, StudyRunner } from '../experiments/Study';
import { naturalConfigurations, naturalSelectionCSV, prepareNaturalCondition } from '../experiments/NaturalSelection';
import type { Biome } from '../engine/Terrain';

function fixture(biome: Biome = 'meadow', seed = 24) {
  const config = livingWorldConfig(biome, seed);
  config.agents.population = 8;
  config.simulation.maxPopulation = 30;
  config.simulation.historyLimit = 8;
  config.resources.count = 12;
  return config;
}

describe('tick-driven seasonal ecology', () => {
  it('restores each side of every phase and event boundary without losing decisions, pressure or the next draw', () => {
    const sim = new Simulation(fixture()), future = new Simulation(fixture());
    for (const boundary of [120, 150, 240, 300, CYCLE_TICKS, 480]) {
      for (const tick of [boundary-1, boundary, boundary+1]) {
        sim.step(tick-sim.tick);
        const saved = sim.checkpoint();
        expect(saved.environment).toEqual(environmentAtTick(sim.config,tick));
        const continued = Simulation.restore(JSON.stringify(saved));
        expect(continued.checkpoint()).toEqual(saved);
        continued.step(3);
        future.step(tick + 3 - future.tick);
        expect(continued.checkpoint()).toEqual(future.checkpoint());
        expect(continued.result('fixed')).toEqual(future.result('fixed'));
        const independent = Simulation.restore(saved);
        independent.step(1); independent.step(2);
        expect(independent.checkpoint()).toEqual(continued.checkpoint());
      }
    }
    const uninterrupted = new Simulation(fixture());
    uninterrupted.step(sim.tick);
    expect(sim.result('same')).toEqual(uninterrupted.result('same'));
  });

  it('composes the actual base, site, season and regional dry spell for the next interval', () => {
    for (const biome of ['meadow','wetlands','drylands'] as const) {
      const config = fixture(biome);
      config.agents.population = 0;
      const sim = new Simulation(config);
      for (const tick of [0,120,150,240,300,360,840]) {
        sim.step(tick - sim.tick);
        sim.applyEnvironment({ regeneration: .8 });
        const food = sim.world.food[0];
        food.amount = 0;
        const rate = localRegeneration(sim.config,sim.world.terrain,sim.environment.reading,food);
        expect(rate.base).toBe(.8);
        expect(rate.biomeFactor).toBe(sim.world.regenerationFactor(food));
        expect(rate.effective).toBe(.8 * rate.biomeFactor * (rate.seasonalFactor * rate.eventFactor));
        expect(sim.initialConfig.resources.regeneration).toBe(.55);
        if (tick === 150) {
          const reading = sim.environment.reading;
          const dry = reading.dryRegion!;
          const west = dry.endsWith('west'), north = dry.startsWith('north');
          const point = { x: config.world.width * (west ? .25 : .75), y: config.world.height * (north ? .25 : .75) };
          const affected = localRegeneration(sim.config,sim.world.terrain,reading,point);
          expect(affected.eventFactor).toBe(.12);
          expect(affected.seasonalFactor).toBeLessThan(1);
          const other = localRegeneration(sim.config,sim.world.terrain,reading,{...point,x:config.world.width-point.x});
          expect(other.region).not.toBe(dry);
          expect(other.eventFactor).toBe(1);
        }
        sim.step();
        const exact = rate.base * sim.config.simulation.fixedDeltaTime * rate.biomeFactor * (rate.seasonalFactor * rate.eventFactor);
        expect(food.amount).toBe(exact);
        expect(sim.config.resources.regeneration).toBe(.8);
      }
    }
  });

  it('matches environment schedules across paired genetic treatments and exports every dry spell', () => {
    const config = fixture('wetlands', 7);
    const conditions = naturalConfigurations(config,true,true);
    const prepared = conditions.map(c => prepareNaturalCondition(c));
    expect(new Set(prepared.map(p => p.initialEnvironmentHash)).size).toBe(1);
    for (const p of prepared) p.simulation.step(3*CYCLE_TICKS+150);
    const records = prepared.map(p => p.finish('2026-01-01T00:00:00.000Z').result);
    const weather = records[0].environment;
    expect(weather.spellsStarted).toBe(4);
    expect(weather.dryRegions).toMatch(/^[0-3]{4}$/);
    for (const result of records) {
      expect(result.environment).toEqual(weather);
      expect(parseExperiment(JSON.stringify(result)).result?.environment).toEqual(weather);
    }
    const broken = structuredClone(records[0]);
    broken.environment.dryRegions = broken.environment.dryRegions.slice(1);
    expect(() => parseExperiment(JSON.stringify(broken))).toThrow(/Environmental schedule/);
  });

  it('exports each spell exactly once per condition in every CSV even with pruned metric history', () => {
    const config = fixture('wetlands', 24);
    config.simulation.historyLimit = 2;
    config.simulation.sampleInterval = 75;
    const runner = new StudyRunner({ config, seeds:[24], ticks:905, isogenic:false });
    runner.advance(905);
    runner.stop('cancelled');
    const completed = runner.report.runs[0].result;
    expect(completed.series[0].tick).toBeGreaterThan(480);
    const expected = Array.from(completed.environment.dryRegions, digit => REGIONS[Number(digit)]);
    expect(expected).toHaveLength(3);
    for (const csv of [toCSV(completed), naturalSelectionCSV({ conditions:runner.report.runs }), studyCSV(runner.report)]) {
      const [header, ...rows] = csv.trimEnd().split(/\r?\n/).map(row => row.split(','));
      const weather = header.indexOf('dry_regions_since_previous_row');
      const observed = rows.flatMap(row => row[weather].split(' ').filter(Boolean));
      expect(observed).toEqual(expected);
      const first = rows[0];
      expect(first[header.indexOf('environment_mode')]).toBe('seasonal');
      expect(Number(first[header.indexOf('dry_spells_started')])).toBeGreaterThanOrEqual(2);
    }
  });

  it('retains the constant ecology while refusing impossible environment or version fields', () => {
    const config = livingWorldConfig('meadow', 0, 'constant');
    const sim = new Simulation(config);
    sim.step(60);
    expect(sim.stateHash()).toBe('d7f6bd1d');
    const base = sim.checkpoint();
    sim.step(300);
    expect(sim.checkpoint().environment).toEqual(base.environment);
    expect(sim.result().environment.dryRegions).toBe('');
    const seasonal = new Simulation(fixture());
    seasonal.step(150);
    const cp = seasonal.checkpoint();
    for (const field of ['randomState','cycle','dryRegion','spellsStarted','phaseStartTick','dryStage']) {
      const altered = { ...cp, environment: { ...cp.environment, [field]: 'invalid' } };
      expect(() => Simulation.restore(altered)).toThrow(/Environmental schedule/);
    }
    expect(() => Simulation.restore({ ...cp, version: 1 })).toThrow(/unsupported/i);
    expect(() => parseExperiment(JSON.stringify({...seasonal.result(),version:1}))).toThrow(/version/i);
    expect(() => new Simulation({...config,environment:'automatic'} as never)).toThrow(/constant or seasonal/);
  });

  it('keeps independent streams and tick schedules under different playback speeds and pauses', () => {
    const config = fixture();
    const normal = new Simulation(config), fast = new Simulation(config);
    const clock = new SimulationClock(config.simulation.fixedDeltaTime);
    clock.setSpeed(10);
    clock.setPaused(true);
    clock.advance(1000,()=>fast.step());
    expect(fast.tick).toBe(0);
    clock.setPaused(false);
    for (let i=0; i<25; i++) clock.advance(config.simulation.fixedDeltaTime,()=>fast.step());
    normal.step(250);
    expect(fast.checkpoint()).toEqual(normal.checkpoint());
    // Consume no environmental draws through repeated evidence/viewport inspection.
    for (let i=0; i<8; i++) { fast.snapshot(); fast.stateHash(); fast.result(); fast.geneticsState(); }
    fast.random.next(); fast.geneticsRandom!.next();
    fast.step(240); normal.step(240);
    expect(fast.environment.checkpoint()).toEqual(normal.environment.checkpoint());
  });

  it('applies a user habitat edit during peak pressure and retains the exogenous clock in an empty world', () => {
    const config = fixture(); config.agents.population = 0; config.world.obstacles = 0;
    const sim = new Simulation(config);
    sim.step(150);
    const before = sim.environment.checkpoint();
    const t = sim.world.terrain!;
    const occupied = [...new Set(sim.world.food.map(f => Math.floor(f.y*t.rows/t.height)*t.cols+Math.floor(f.x*t.cols/t.width)))];
    sim.applyHabitat({tool:'remove-plant',cells:occupied});
    expect(sim.world.food.length).toBe(0);
    sim.applyHabitat({tool:'sanctuary',cells:[0]});
    expect(sim.world.protectedFromHunting({x:1,y:1})).toBe(true);
    sim.applyHabitat({tool:'plant',cells:[0]});
    expect(sim.world.food.length).toBe(1);
    sim.applyHabitat({tool:'remove-plant',cells:[0]});
    expect(sim.environment.checkpoint()).toEqual(before);
    sim.step(1020);
    expect(sim.metrics()).toMatchObject({population:0,availableFood:0});
    expect(sim.result().environment.dryRegions).toHaveLength(3);
    expect(Simulation.restore(sim.checkpoint()).checkpoint()).toEqual(sim.checkpoint());
  });

  it('records every actual regional draw in onset order, including repeats', () => {
    const config = fixture('drylands',0);
    const clock = new EnvironmentDynamics('seasonal',config.seed);
    let seen = '';
    for (let tick=1; tick<=40*CYCLE_TICKS; tick++) {
      const count = clock.reading.spellsStarted;
      clock.advance(tick);
      if (clock.reading.spellsStarted !== count) seen += REGIONS.indexOf(clock.reading.dryRegion!);
    }
    expect(seen).toHaveLength(40);
    expect(clock.evidence().dryRegions).toBe(seen);
    expect(clock.checkpoint()).toEqual(environmentAtTick(config,40*CYCLE_TICKS));
  });

  it('uses bounded state at long horizons with the declared quadrant convention', () => {
    const config = fixture();
    const tick = 10_000_000;
    const state = environmentAtTick(config,tick);
    const clock = new EnvironmentDynamics('seasonal',config.seed,state);
    const report = clock.evidence();
    expect(report.dryRegions.length).toBeLessThanOrEqual(27778);
    expect(report.dryRegions).toHaveLength(state.spellsStarted);
    expect(JSON.stringify(clock.checkpoint()).length).toBeLessThan(350);
    expect(regionAt({x:50,y:50},100,100)).toBe('southeast');
  });
});
