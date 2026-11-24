import { describe, it, expect } from 'vitest';
import { ChallengeSession, comparableChallenges, verifyChallenge } from '../challenges/Challenge';
import { createScenario, CURATED_SCENARIOS } from '../challenges/scenarios';
import { curatedShortfall, curatedSolution } from '../challenges/curatedSolutions';

describe('curated rescue evidence', () => {
  const runs = [
    { key: 'meadow-refuge', tick: 24, elapsed: 8, spent: 2, living: 6, held: [8], passiveLiving: 6 },
    { key: 'lean-season', tick: 135, elapsed: 120, spent: 5, living: 3, held: [120], passiveLiving: 1 },
    { key: 'open-shore', tick: 36, elapsed: 12, spent: 2, living: 17, held: [12,12], passiveLiving: 14 },
  ] as const;
  it.each(runs)('provides an achievable $key brief and an independently verified failure', row => {
    const definition = createScenario(row.key);
    expect(definition.start.tick).toBe(row.tick);
    const session = new ChallengeSession(definition, 'solution');
    for (const {elapsed,action} of curatedSolution(row.key)) {
      session.step(elapsed-session.progress().elapsed);
      session.intervene(action);
    }
    session.step(definition.duration);
    const result = session.evidence();
    expect(result.progress).toMatchObject({ status: 'succeeded', tick: row.tick+row.elapsed, elapsed: row.elapsed,
      spent: row.spent, remaining: definition.budget-row.spent, measurements: {population:row.living} });
    expect(result.progress.objectives.map(o=>o.streak)).toEqual(row.held);
    expect(verifyChallenge(JSON.parse(JSON.stringify(result))).matched).toBe(true);
    const insufficient = new ChallengeSession(definition, 'passive');
    insufficient.step(definition.duration);
    const failed = insufficient.evidence();
    expect(failed.progress).toMatchObject({ status: 'failed', elapsed: definition.duration, spent: 0, measurements: {population:row.passiveLiving} });
    expect(verifyChallenge(JSON.parse(JSON.stringify(failed))).matched).toBe(true);
    if (row.key === 'open-shore') {
      expect(failed.progress.measurements).toMatchObject({ speciesDiversity:4,restoredCrossings:0 });
      expect(result.progress.measurements.restoredCrossings).toBe(2);
      expect(result.commands.map(c=>[c.elapsed,c.sequence,c.cost])).toEqual([[0,1,1],[0,2,1]]);
    } else if (row.key === 'lean-season') {
      expect(definition.start.environment.phase).toBe('scarcity');
      expect(result.checkpoint.environment.phase).toBe('recovery');
      expect(definition.baseline.originalFamilies).toBe(10);
      expect(result.progress.measurements.originalFamilies).toBe(3);
      expect(failed.progress.measurements.originalFamilies).toBe(1);
    } else {
      expect(definition.baseline.foodEnergy).toBe(0);
      expect(failed.progress.measurements.foodEnergy).toBe(0);
      expect(result.progress.measurements.foodEnergy).toBeCloseTo(53.721893333333334,10);
      expect(result.checkpoint.counters.feedingEvents).toBeGreaterThan(definition.start.counters.feedingEvents);
    }
  });

  it.each(runs)('preserves the measured $key shortfall even after spending the solution cost', row => {
    const definition = createScenario(row.key);
    const session = new ChallengeSession(definition, 'shortfall');
    for (const { elapsed, action } of curatedShortfall(row.key)) {
      session.step(elapsed - session.progress().elapsed);
      session.intervene(action);
    }
    session.step(definition.duration - session.progress().elapsed);
    const evidence = session.evidence();
    expect(evidence.progress).toMatchObject({ status: 'failed', spent: row.spent, elapsed: definition.duration });
    expect(verifyChallenge(evidence).matched).toBe(true);
    const [objective] = evidence.progress.objectives;
    if (row.key === 'meadow-refuge') expect(objective).toMatchObject({ value: 60, streak: 5, holdTicks: 8 });
    if (row.key === 'lean-season') expect(objective).toMatchObject({ value: 2, min: 3 });
    if (row.key === 'open-shore') expect(evidence.progress.measurements).toMatchObject({ crossings: 37, restoredCrossings: 1 });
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
