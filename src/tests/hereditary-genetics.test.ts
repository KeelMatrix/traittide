import { describe, expect, it } from 'vitest';
import { Random } from '../engine/Random';
import { DEFAULT_GENOME, validateGenome, type Genome } from '../evolution/Genome';
import { DEFAULT_GENETICS_PARAMETERS, founderGenome, geneticsSeed, inheritGenome, validateGeneticsParameters } from '../evolution/HereditaryGenetics';

describe('hereditary founder initialization', () => {
  it('produces independent exact defaults without consuming randomness when diversity is zero', () => {
    const random = new Random(13), state = random.state;
    const first = founderGenome(random, 0), second = founderGenome(random, 0);
    expect(first).toEqual(DEFAULT_GENOME);
    expect(second).toEqual(DEFAULT_GENOME);
    expect(first).not.toBe(second);
    expect(first).not.toBe(DEFAULT_GENOME);
    expect(random.state).toBe(state);
    first[0] = 0;
    expect(second).toEqual(DEFAULT_GENOME);
  });

  it('creates bounded positive founder diversity reproducibly in a dedicated stream', () => {
    const first = new Random(geneticsSeed(42)), second = new Random(geneticsSeed(42));
    const population = Array.from({ length: 100 }, () => founderGenome(first, 0.5));
    expect(population).toEqual(Array.from({ length: 100 }, () => founderGenome(second, 0.5)));
    expect(first.state).toBe(second.state);
    expect(new Set(population.map(genome => JSON.stringify(genome))).size).toBe(100);
    for (const genome of population) {
      expect(validateGenome(genome)).toEqual(genome);
      for (let index = 0; index < genome.length; index++) expect(Math.abs(genome[index] - DEFAULT_GENOME[index])).toBeLessThanOrEqual(0.5);
    }
  });

  it('does not advance the ecological stream and derives uint32 seeds consistently', () => {
    const ecology = new Random(42), control = new Random(42), genetics = new Random(geneticsSeed(42));
    for (let index = 0; index < 50; index++) {
      const genome = founderGenome(genetics, 0.2);
      inheritGenome(genome, genetics, 0.1, 0.08);
    }
    expect(ecology.state).toBe(control.state);
    expect(Array.from({ length: 10 }, ecology.next)).toEqual(Array.from({ length: 10 }, control.next));
    expect(geneticsSeed(42)).toBe((42 ^ 0x9e3779b9) >>> 0);
    for (const seed of [0, 1, 0xffffffff]) {
      expect(geneticsSeed(seed)).toBeGreaterThanOrEqual(0);
      expect(geneticsSeed(seed)).toBeLessThanOrEqual(0xffffffff);
      expect(geneticsSeed(seed)).not.toBe(seed);
    }
  });
});

describe('asexual bounded mutation', () => {
  it('inherits an independent copy, preserves its parent, and repeats the same mutation sequence', () => {
    const parent: Readonly<Genome> = Object.freeze([...DEFAULT_GENOME] as Genome);
    const first = new Random(123), second = new Random(123);
    const offspring = Array.from({ length: 100 }, () => inheritGenome(parent, first, 0.4, 0.5));
    expect(offspring).toEqual(Array.from({ length: 100 }, () => inheritGenome(parent, second, 0.4, 0.5)));
    expect(parent).toEqual(DEFAULT_GENOME);
    expect(offspring.some(genome => genome.some((gene, index) => gene !== parent[index]))).toBe(true);
    for (const genome of offspring) {
      expect(genome).not.toBe(parent);
      expect(validateGenome(genome)).toEqual(genome);
    }
  });

  it.each([[0, 0.5], [1, 0], [0, 0]])('rate %s and magnitude %s clone exactly without random draws', (rate, magnitude) => {
    const random = new Random(95), state = random.state;
    const child = inheritGenome(DEFAULT_GENOME, random, rate, magnitude);
    expect(child).toEqual(DEFAULT_GENOME);
    expect(child).not.toBe(DEFAULT_GENOME);
    expect(random.state).toBe(state);
  });

  it('clips outward mutation at both endpoints rather than leaving normalized bounds', () => {
    const low = new Random(1), high = new Random(1);
    low.next = () => 0;
    high.next = () => 0.999999;
    const zeros: Genome = [0, 0, 0, 0, 0, 0, 0, 0], ones: Genome = [1, 1, 1, 1, 1, 1, 1, 1];
    expect(inheritGenome(zeros, low, 1, 0.5)).toEqual(zeros);
    expect(inheritGenome(ones, high, 1, 0.5)).toEqual(ones);
    expect(inheritGenome(ones, low, 1, 0.5)).toEqual(Array(8).fill(0.5));
  });

  it.each([
    [], Array(7).fill(0), Array(9).fill(0), [NaN, 0, 0, 0, 0, 0, 0, 0],
    [Infinity, 0, 0, 0, 0, 0, 0, 0], [-0.01, 0, 0, 0, 0, 0, 0, 0], [1.01, 0, 0, 0, 0, 0, 0, 0],
  ])('rejects malformed parent genomes %# even when mutation is disabled', genome => {
    expect(() => inheritGenome(genome, new Random(1), 0, 0)).toThrow();
  });
});

describe('strict hereditary configuration validation', () => {
  it('accepts default and endpoint settings, returning independent storage', () => {
    const clean = validateGeneticsParameters(DEFAULT_GENETICS_PARAMETERS);
    expect(clean).toEqual(DEFAULT_GENETICS_PARAMETERS);
    expect(clean).not.toBe(DEFAULT_GENETICS_PARAMETERS);
    expect(validateGeneticsParameters({ founderSpread: 0, mutationRate: 0, mutationMagnitude: 0 })).toEqual({ founderSpread: 0, mutationRate: 0, mutationMagnitude: 0 });
    expect(validateGeneticsParameters({ founderSpread: 0.5, mutationRate: 1, mutationMagnitude: 0.5 })).toEqual({ founderSpread: 0.5, mutationRate: 1, mutationMagnitude: 0.5 });
  });

  it.each([
    null, [], {}, { founderSpread: 0.2, mutationRate: 0.1 },
    { ...DEFAULT_GENETICS_PARAMETERS, unknown: 0 },
    { ...DEFAULT_GENETICS_PARAMETERS, founderSpread: '0.2' },
    { ...DEFAULT_GENETICS_PARAMETERS, mutationRate: NaN },
    { ...DEFAULT_GENETICS_PARAMETERS, mutationMagnitude: Infinity },
  ])('rejects malformed parameter objects %#', value => {
    expect(() => validateGeneticsParameters(value)).toThrow();
  });

  it.each([-0.01, 0.500001, NaN, Infinity])('rejects invalid founder or mutation magnitude %s', value => {
    expect(() => founderGenome(new Random(1), value)).toThrow();
    expect(() => inheritGenome(DEFAULT_GENOME, new Random(1), 1, value)).toThrow();
    expect(() => validateGeneticsParameters({ ...DEFAULT_GENETICS_PARAMETERS, founderSpread: value })).toThrow();
    expect(() => validateGeneticsParameters({ ...DEFAULT_GENETICS_PARAMETERS, mutationMagnitude: value })).toThrow();
  });

  it.each([-0.01, 1.000001, NaN, Infinity])('rejects invalid mutation probability %s', value => {
    expect(() => inheritGenome(DEFAULT_GENOME, new Random(1), value, 0.1)).toThrow();
    expect(() => validateGeneticsParameters({ ...DEFAULT_GENETICS_PARAMETERS, mutationRate: value })).toThrow();
  });

  it.each([-1, 0.1, 0x100000000, NaN, Infinity])('rejects invalid experiment seed %s', value => {
    expect(() => geneticsSeed(value)).toThrow();
  });
});
