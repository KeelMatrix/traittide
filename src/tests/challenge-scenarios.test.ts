import { describe, it, expect } from 'vitest';
import { ChallengeSession, comparableChallenges, verifyChallenge } from '../challenges/Challenge';
import { createScenario, CURATED_SCENARIOS, type ScenarioKey } from '../challenges/scenarios';
import { curatedAlternative, curatedShortfall, curatedSolution, type PlannedIntervention } from '../challenges/curatedSolutions';
import { cellAt } from '../engine/Terrain';

function play(key: ScenarioKey, plan: PlannedIntervention[] = []) {
  const d = createScenario(key);
  const session = new ChallengeSession(d, 'calibration');
  for (const {elapsed, action} of plan) {
    session.step(elapsed - session.progress().elapsed);
    session.intervene(action);
  }
  const restored = new Set(plan.flatMap(({action}) => action.tool === 'crossing' ? action.cells : []));
  const visitors = new Set<number>();
  while (session.progress().status === 'active') {
    session.step();
    if (restored.size) {
      for (const a of session.snapshot().agents) {
        const cell = cellAt(session.terrain, a.x, a.y);
        if (d.start.terrain!.cells[cell] === 'water' && restored.has(cell)) visitors.add(a.id);
      }
    }
  }
  const evidence = session.evidence();
  const verification = verifyChallenge(JSON.parse(JSON.stringify(evidence)));
  expect(verification.matched).toBe(true);
  expect(verification.recomputed).toEqual(evidence);
  return {
    evidence, progress: evidence.progress, visitors: visitors.size,
    feedings: evidence.checkpoint.counters.feedingEvents - d.start.counters.feedingEvents,
    starved: evidence.checkpoint.counters.starvation - d.start.counters.starvation,
    eaten: evidence.checkpoint.counters.foodConsumed - d.start.counters.foodConsumed,
  };
}

describe('curated rescue evidence', () => {
  it('measures survival through real feeding in the meadow and preserves the cost of a distant uneaten plant', () => {
    const key = 'meadow-refuge';
    const win = play(key, curatedSolution(key));
    const other = play(key, curatedAlternative(key));
    const misplaced = play(key, curatedShortfall(key));
    const passive = play(key);
    expect(win.evidence.definition.start.tick).toBe(132);
    expect(win.evidence.definition.baseline).toMatchObject({population: 6, foodEnergy: 0});
    expect(win.progress).toMatchObject({status: 'succeeded', elapsed: 100, spent: 2, remaining: 2,
      objectives: [{metric: 'population', value: 6, min: 5, holdTicks: 30, streak: 100}]});
    expect(win).toMatchObject({feedings: 52, starved: 0});
    expect(win.eaten).toBeCloseTo(89.47, 2);
    expect(other.progress).toMatchObject({status: 'succeeded', spent: 2, measurements: {population: 5}});
    expect(other).toMatchObject({feedings: 40, starved: 1});
    expect(misplaced.progress).toMatchObject({status: 'failed', spent: 2, objectives: [{value: 4, streak: 0}],
      measurements: {foodSites: 1, foodEnergy: 85}});
    expect(misplaced).toMatchObject({feedings: 0, starved: 2});
    expect(passive.progress).toMatchObject({status: 'failed', spent: 0, measurements: {foodEnergy: 0, population: 4}});
  });
  it('measures the starting families still present at recovery under regrowth and local planting', () => {
    const key = 'lean-season';
    const win = play(key, curatedSolution(key));
    const local = play(key, curatedAlternative(key));
    const weak = play(key, curatedShortfall(key));
    const passive = play(key);
    expect(win.evidence.definition.start.environment.phase).toBe('scarcity');
    expect(win.evidence.definition.baseline.originalFamilies).toBe(10);
    expect(win.evidence.checkpoint.environment.phase).toBe('recovery');
    expect(win.progress).toMatchObject({status: 'succeeded', elapsed: 120, tick: 255, spent: 5,
      objectives: [{metric: 'originalFamilies', min: 3, value: 3, streak: 120, holdTicks: 30}]});
    expect(local.progress).toMatchObject({status: 'succeeded', spent: 4, remaining: 1, measurements: {originalFamilies: 3}});
    expect(weak.progress).toMatchObject({status: 'failed', spent: 5, objectives: [{value: 2, streak: 0}]});
    expect(passive.progress).toMatchObject({status: 'failed', spent: 0, measurements: {originalFamilies: 1}});
  });
  it('distinguishes restored shoreline from an observed birth and measures actual use of the new shallows', () => {
    const key = 'open-shore';
    const win = play(key, curatedSolution(key));
    const other = play(key, curatedAlternative(key));
    const distant = play(key, curatedShortfall(key));
    const passive = play(key);
    expect(win.evidence.definition.start.food.every(f => f.x < win.evidence.definition.start.config.world.width / 2)).toBe(true);
    expect(win.progress).toMatchObject({status: 'succeeded', elapsed: 95, spent: 4, measurements: {population: 13},
      objectives: [{metric: 'restoredCrossings', value: 2, streak: 95}, {metric: 'births', value: 1}]});
    expect(win.evidence.commands.map(c => [c.elapsed, c.sequence, c.cost])).toEqual([[0,1,1],[0,2,1],[0,3,2]]);
    expect(other.progress).toMatchObject({status: 'succeeded', elapsed: 108, spent: 4, measurements: {population: 12, births: 1}});
    expect(distant.progress).toMatchObject({status: 'failed', elapsed: 120, spent: 4,
      objectives: [{value: 2, satisfied: true}, {value: 0, satisfied: false}]});
    expect([win.visitors, other.visitors, distant.visitors]).toEqual([5,6,0]);
    expect(passive.progress).toMatchObject({status: 'failed', spent: 0, measurements: {population: 12, restoredCrossings: 0, births: 0}});
  });
  it('gives all recalibrated starts and rules distinct identities from the reviewed scenarios', () => {
    const prior = ['rescue1-856f3f91711b1a11', 'rescue1-d8098bd921f9005b', 'rescue1-3dad10ff11182a69'];
    for (const [index, card] of CURATED_SCENARIOS.entries()) {
      expect(createScenario(card.key).id).not.toBe(prior[index]);
    }
  });

  it.each(CURATED_SCENARIOS)('freezes a reproducible $key variant with changed habitat and conditions', card => {
    const builtIn = createScenario(card.key);
    const copy = createScenario(card.key, 105);
    expect(copy.start.config.seed).toBe(105);
    expect(copy.start.config.agents.population).not.toBe(builtIn.start.config.agents.population);
    expect(copy.start.terrain!.id).not.toBe(builtIn.start.terrain!.id);
    expect(comparableChallenges(copy,builtIn)).toBe(false);
    expect(comparableChallenges(copy,createScenario(card.key,105))).toBe(true);
  });
  it.each([-1, 0x100000000, 1.5, NaN])('rejects invalid variant seed %s', seed => {
    expect(()=>createScenario('open-shore',seed)).toThrow('seed');
  });
});
