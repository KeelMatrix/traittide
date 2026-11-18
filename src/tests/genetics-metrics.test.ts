import { describe, expect, it } from 'vitest';
import { GeneticsTracker } from '../analytics/Genetics';
import { Random } from '../engine/Random';
import type { Agent } from '../engine/types';
import type { Genome } from '../evolution/Genome';
import { inheritGenome } from '../evolution/HereditaryGenetics';

const genome = (value: number): Genome => [value, value, value, value, value, value, value, value];

function agent(id: number, genes: number[], parent?: Agent): Agent {
  return {
    id, parentId: parent?.id ?? null, lineageId: parent?.lineageId ?? id, generation: parent ? parent.generation + 1 : 0,
    species: 'forager', controller: 'heritable-forager', x: 1, y: 1, vx: 0, vy: 0, angle: 0,
    energy: 100, health: 60, age: 0, traits: { speed: 20, perception: 100, maxEnergy: 140, maxAge: 480, genome: [...genes] },
    behavior: 'searching', targetId: null, memory: { food: null, heading: 0 }, cooldown: 0, reproductionCooldown: 0, distance: 0,
    perceived: { food: 0, allies: 0, threats: 0 }, recentActions: [],
  };
}

describe('living population genetics', () => {
  it('measures exact normalized gene means and population variances from living agents', () => {
    const tracker = new GeneticsTracker(), low = agent(1, genome(0)), high = agent(2, genome(1));
    tracker.onBirth(low); tracker.onBirth(high);
    expect(tracker.metrics([low, high], 30, 1 / 30)).toEqual({
      tick: 30, time: 1, population: 2, meanGenes: genome(0.5), geneVariances: genome(0.25), diversity: 0.25,
      livingLineages: 2, extinctLineages: 0, maxGeneration: 0, meanGeneration: 0,
      heritableBirths: 0, mutatedOffspring: 0, heritableDeaths: 0,
    });
  });

  it('excludes dead agents and nonheritable species or policies from living distributions', () => {
    const tracker = new GeneticsTracker(), low = agent(1, genome(0)), high = agent(2, genome(1));
    tracker.onBirth(low); tracker.onBirth(high); tracker.onDeath(low, 10);
    const fixedPolicy = { ...agent(3, genome(0)), controller: 'evolved-forager' };
    const otherSpecies = { ...agent(4, genome(0)), species: 'hunter' as const };
    tracker.onBirth(fixedPolicy); tracker.onBirth(otherSpecies);
    const current = tracker.metrics([high, fixedPolicy, otherSpecies], 10, 0.1);
    expect(current.population).toBe(1);
    expect(current.meanGenes).toEqual(genome(1));
    expect(current.geneVariances).toEqual(genome(0));
    expect(current.diversity).toBe(0);
    expect(current.livingLineages).toBe(1);
    expect(current.extinctLineages).toBe(1);
    expect(current.heritableDeaths).toBe(1);
  });

  it('returns finite zero distributions for an empty or extinct population', () => {
    const empty = new GeneticsTracker().metrics([], 0, 1 / 30);
    expect(empty.population).toBe(0);
    expect(empty.meanGenes).toEqual(genome(0));
    expect(empty.geneVariances).toEqual(genome(0));
    expect(empty.diversity).toBe(0);
    expect(empty.meanGeneration).toBe(0);
    const tracker = new GeneticsTracker(), founder = agent(1, genome(0.5));
    tracker.onBirth(founder); tracker.onDeath(founder, 1);
    const extinct = tracker.metrics([], 1, 1 / 30);
    expect(extinct).toMatchObject({ population: 0, diversity: 0, meanGeneration: 0, livingLineages: 0, extinctLineages: 1, heritableDeaths: 1 });
    expect(JSON.stringify(extinct)).not.toContain('null');
    for (const value of Object.values(extinct)) {
      if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true);
      else for (const item of value) expect(Number.isFinite(item)).toBe(true);
    }
  });
});

describe('compact lifetime lineage accounting', () => {
  it('tracks inherited lineages, birth and death counts, living mean generation, and lifetime maximum generation', () => {
    const tracker = new GeneticsTracker(), founder = agent(10, genome(0));
    const child = agent(11, genome(0.5), founder), grandchild = agent(12, genome(0.5), child), greatGrandchild = agent(13, genome(1), grandchild);
    tracker.onBirth(founder); tracker.onBirth(child, founder); tracker.onBirth(grandchild, child); tracker.onBirth(greatGrandchild, grandchild);
    expect(tracker.metrics([founder, child, grandchild, greatGrandchild], 3, 1)).toMatchObject({
      population: 4, livingLineages: 1, extinctLineages: 0, maxGeneration: 3, meanGeneration: 1.5, heritableBirths: 3, mutatedOffspring: 2, heritableDeaths: 0,
    });
    tracker.onDeath(founder, 4); tracker.onDeath(child, 5); tracker.onDeath(grandchild, 6); tracker.onDeath(greatGrandchild, 7);
    expect(tracker.metrics([], 7, 1)).toMatchObject({
      population: 0, livingLineages: 0, extinctLineages: 1, maxGeneration: 3, meanGeneration: 0, heritableBirths: 3, mutatedOffspring: 2, heritableDeaths: 4,
    });
    expect(tracker.lineages()).toEqual([{ lineageId: 10, founderId: 10, births: 3, deaths: 4, living: 0, maxGeneration: 3, extinctAtTick: 7 }]);
  });

  it('counts changed offspring genomes rather than mutation attempts that clip to unchanged endpoints', () => {
    const tracker = new GeneticsTracker(), founder = agent(1, genome(0)), random = new Random(1);
    random.next = () => 0;
    const unchanged = agent(2, inheritGenome(founder.traits.genome!, random, 1, 0.5), founder);
    const changed = agent(3, [0.01, 0, 0, 0, 0, 0, 0, 0], founder);
    tracker.onBirth(founder); tracker.onBirth(unchanged, founder); tracker.onBirth(changed, founder);
    expect(tracker.metrics([founder, unchanged, changed], 1, 1)).toMatchObject({ heritableBirths: 2, mutatedOffspring: 1 });
  });

  it('keeps a lineage alive until its last member dies and exports detached records in founder order', () => {
    const tracker = new GeneticsTracker(), second = agent(8, genome(0.5)), first = agent(2, genome(0.5)), child = agent(9, genome(0.5), first);
    tracker.onBirth(second); tracker.onBirth(first); tracker.onBirth(child, first); tracker.onDeath(first, 1);
    expect(tracker.metrics([second, child], 1, 1)).toMatchObject({ livingLineages: 2, extinctLineages: 0 });
    const records = tracker.lineages();
    expect(records.map(record => record.founderId)).toEqual([2, 8]);
    expect(records[0]).toMatchObject({ births: 1, deaths: 1, living: 1, extinctAtTick: null });
    records[0].living = 999;
    records.pop();
    expect(tracker.lineages()).toHaveLength(2);
    expect(tracker.lineages()[0].living).toBe(1);
    tracker.onDeath(child, 2);
    expect(tracker.lineages()[0].extinctAtTick).toBe(2);
  });

  it('rejects broken provenance and malformed genomes before registering births', () => {
    const tracker = new GeneticsTracker(), founder = agent(1, genome(0.5));
    expect(() => tracker.onBirth({ ...founder, lineageId: undefined })).toThrow();
    expect(() => tracker.onBirth({ ...founder, lineageId: 2 })).toThrow();
    expect(() => tracker.onBirth({ ...founder, traits: { ...founder.traits, genome: [0] } })).toThrow();
    tracker.onBirth(founder);
    expect(() => tracker.onBirth(founder)).toThrow();
    const child = agent(2, genome(0.5), founder);
    expect(() => tracker.onBirth({ ...child, parentId: 77 }, founder)).toThrow();
    expect(() => tracker.onBirth({ ...child, lineageId: 77 }, founder)).toThrow();
    expect(() => tracker.onBirth({ ...child, generation: 2 }, founder)).toThrow();
    expect(tracker.metrics([founder], 0, 1).heritableBirths).toBe(0);
  });
});
