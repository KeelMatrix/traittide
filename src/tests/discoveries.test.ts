import { isDeepStrictEqual } from 'node:util';
import { expect, it } from 'vitest';
import { patches } from '../../scripts/discoveries/patches';
import { sanctuary } from '../../scripts/discoveries/sanctuary';
import { inheritance } from '../../scripts/discoveries/inheritance';
import { ration } from '../../scripts/discoveries/ration';
import { Simulation } from '../engine/Simulation';
import { startMeadow } from '../experiments/CloverHollow';
import { parseAddress } from '../experiments/pipAddress';

it('distinguishes an extra survivor from saving Pip and verifies the one-tick pulse without observers', () => {
  const { pulse, control, sites, changedPulses, pulseCount } = patches();
  expect(new Set(sites.map(s => s.site)).size).toBe(154);
  expect(sites.filter(s => s.single.includes(8) && !s.pair.includes(8) && s.pair.length > s.single.length)).toHaveLength(55);
  expect(pulseCount).toBe(120);
  expect(changedPulses).toEqual([{ tick: 123, survivors: [1, 2, 3, 4, 5] }]);
  expect(pulse).toMatchObject({ pipSawL7: false, seeingL7At123: [7], amountAt124: 95, firstDifferentRandomState: 129,
    oneDrawBehindAt129: true, sameCloverObservationAt129: true, sameCloverActionAt129: false,
    samePipActionAt132: false, controlRandomRestoresPipAction: true, firstDifferentPipPosition: 133,
    at160: { feeders: [] }, at161: { feeders: [3] }, firstMealTick: null, pipDeathTick: 228, cause: 'starvation' });
  expect(control.at160.feeders).toEqual([8]);
  expect(control.at160.distance).toBeLessThanOrEqual(10);
  expect(pulse.at160.distance).toBeGreaterThan(10);
  const { start } = startMeadow();
  const sim = Simulation.restore(start);
  sim.step(3);
  const cells = [parseAddress('L7')];
  sim.applyHabitat({ tool: 'plant', cells });
  sim.step();
  sim.applyHabitat({ tool: 'remove-plant', cells });
  sim.step(240 - sim.tick);
  expect(sim.agents.filter(a => a.id <= 8).map(a => a.id)).toEqual(pulse.survivors);
}, 30_000);

it('separates attack timing, victim identity and the horizon of the sanctuary effect', () => {
  const { control, permanent, pulses, panel, sites } = sanctuary();
  const deaths = (arm: typeof control) => arm.hits.filter(h => h.fatal).map(h => [h.tick, h.id]);
  expect(deaths(control)).toEqual([[10, 5], [38, 4], [65, 2], [167, 6], [201, 1]]);
  expect(deaths(permanent)).toEqual([[15, 1], [38, 6], [124, 5], [154, 4], [192, 9]]);
  expect(pulses[0]).toEqual(permanent);
  expect(pulses[1]).toEqual(control);
  expect(pulses[0].matchesPermanent).toBe(true);
  expect(sites.tested).toBe(160);
  expect(panel.rows).toHaveLength(118);
  expect(new Set([...panel.excluded, ...panel.rows.map(r => r.seed)]).size).toBe(128);
  const isolated = panel.rows.filter(r => !r.openingHit && r.openingRandomMatched);
  expect(isolated).toHaveLength(80);
  expect(isolated.filter(r => !isDeepStrictEqual(r.control, r.pulses[0]))).toHaveLength(48);
  expect(panel.pulses.map(p => p.changed)).toEqual([69, 1, 51, 0, 0, 0, 0, 7]);
  expect(panel.pulses[0]).toMatchObject({ fewer: 30, more: 16, sameCountDifferentVictims: 23 });
}, 30_000);

it('detects changes in unused genes and checks the same controller with real threats', () => {
  const { rows, replication, withHunters, withoutHunters } = inheritance();
  expect(withoutHunters).toEqual({ observations: 1536, withThreat: 0, avoidanceChanges: 0, distanceChanges: 0 });
  expect(withHunters.avoidanceChanges).toBeGreaterThan(0);
  expect(withHunters.distanceChanges).toBeGreaterThan(0);
  expect(replication.clonal).toMatchObject({ runs: 64, threatLeads: 12, extinct: 0, ties: 0 });
  expect(replication.mutation.threatLeads).toBe(13);
  expect(rows.every(r => r.clonal.mutatedOffspring === 0)).toBe(true);
  expect(rows.some(r => r.mutation.mutatedOffspring > 0)).toBe(true);
  const example = rows.find(r => r.seed === 42)!.clonal;
  if (!example.change || !example.example) throw new Error('Missing founder counts for the worked example.');
  const families = example.example;
  const initial = families.reduce((s, f) => s + f.threatDistance, 0) / families.length;
  const final = families.reduce((s, f) => s + f.threatDistance * f.living, 0) / example.population;
  expect(example.largest).toBe('threatDistance');
  expect(final - initial).toBeCloseTo(example.change[2], 12);
}, 30_000);

it('checks the food threshold against policy swaps and both timing controls', () => {
  const { seeds, arms } = ration();
  const arm = (label: string) => arms.find(a => a.label === label)!;
  const below = arm('rate-9.999');
  const threshold = arm('rate-10');
  expect(below.survivors.flat()).toHaveLength(88);
  expect(threshold.survivors.flat()).toHaveLength(64);
  expect(threshold.totalFood).toBeGreaterThan(below.totalFood);
  expect(threshold.totalFood / below.totalFood).toBeLessThan(1.001);
  expect(below.survivors.every(ids => ids.some(id => id > 4))).toBe(true);
  expect(below).toMatchObject({ shares: 0, hiddenMeals: 6197, borrowedTargets: 1827 });
  expect(arm('plain-9.999').borrowedTargets).toBe(0);
  for (const name of ['rate-10', 'plain-10', 'reversed-10', 'donations-10', 'every-tick-9.999', 'every-tick-10']) {
    expect(arm(name).survivors).toEqual(seeds.map(() => [1, 2]));
    expect(arm(name).hiddenMeals).toBe(0);
  }
  expect(arm('half-step-10').survivors.filter(ids => ids.some(id => id > 4))).toHaveLength(31);
}, 30_000);
