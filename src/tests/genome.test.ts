import { describe, expect, it } from 'vitest';
import { Random } from '../engine/Random';
import { cloneGenome, crossover, DEFAULT_GENOME, deserializeGenome, GENE_DEFINITIONS, genomeToParameters, mutateGenome, randomGenome, serializeGenome, validateEvolvedParameters, validateGenome, type Genome } from '../evolution/Genome';

const zeros = (): Genome => [0, 0, 0, 0, 0, 0, 0, 0];
const ones = (): Genome => [1, 1, 1, 1, 1, 1, 1, 1];

describe('fixed normalized genome', () => {
  it('initializes reproducible, diverse candidates within all eight bounds', () => {
    const first = new Random(42), second = new Random(42);
    const candidates = Array.from({ length: 100 }, () => randomGenome(first));
    expect(candidates).toEqual(Array.from({ length: 100 }, () => randomGenome(second)));
    expect(new Set(candidates.map(genome => JSON.stringify(genome))).size).toBe(100);
    for (const genome of candidates) expect(validateGenome(genome)).toEqual(genome);
    expect(validateGenome(zeros())).toEqual(zeros());
    expect(validateGenome(ones())).toEqual(ones());
  });

  it('clones independent storage and does not expose imported arrays', () => {
    const source = cloneGenome(DEFAULT_GENOME), clone = cloneGenome(source), validated = validateGenome(source);
    clone[0] = source[0] === 0 ? 1 : 0;
    validated[1] = source[1] === 0 ? 1 : 0;
    expect(source).toEqual(DEFAULT_GENOME);
    expect(clone).not.toBe(source);
    expect(validated).not.toBe(source);
  });

  it.each([
    null, {}, [], Array(7).fill(0), Array(9).fill(0), new Array(8),
    [0, 0, 0, 0, 0, 0, 0, NaN], [Infinity, 0, 0, 0, 0, 0, 0, 0],
    [-0.001, 0, 0, 0, 0, 0, 0, 0], [1.001, 0, 0, 0, 0, 0, 0, 0],
    ['0', 0, 0, 0, 0, 0, 0, 0],
  ])('rejects malformed genome %#', invalid => {
    expect(() => validateGenome(invalid)).toThrow();
  });

  it('maps normalized endpoints to understandable parameter bounds and defaults', () => {
    const low = genomeToParameters(zeros()), high = genomeToParameters(ones()), defaults = genomeToParameters(DEFAULT_GENOME);
    for (const gene of GENE_DEFINITIONS) {
      expect(low[gene.name]).toBeCloseTo(gene.min, 14);
      expect(high[gene.name]).toBeCloseTo(gene.max, 14);
      expect(defaults[gene.name]).toBeCloseTo(gene.default, 14);
    }
    expect(validateEvolvedParameters(defaults)).toEqual(defaults);
    expect(validateEvolvedParameters(low)).toEqual(low);
    expect(validateEvolvedParameters(high)).toEqual(high);
  });
});

describe('genetic operators', () => {
  it('uniform crossover uses both parents, remains valid, and never mutates parents', () => {
    const a = zeros(), b = ones(), child = crossover(a, b, new Random(7));
    expect(child).toEqual(crossover(a, b, new Random(7)));
    expect(child).toContain(0);
    expect(child).toContain(1);
    expect(validateGenome(child)).toEqual(child);
    child[0] = 0.5;
    expect(a).toEqual(zeros());
    expect(b).toEqual(ones());
  });

  it('Gaussian mutation is reproducible and clamps large perturbations to valid endpoints', () => {
    const first = new Random(22), second = new Random(22), source = cloneGenome(DEFAULT_GENOME);
    const children = Array.from({ length: 200 }, () => mutateGenome(source, first, 1, 1));
    expect(children).toEqual(Array.from({ length: 200 }, () => mutateGenome(source, second, 1, 1)));
    expect(children.some(genome => genome.includes(0))).toBe(true);
    expect(children.some(genome => genome.includes(1))).toBe(true);
    expect(children.some(genome => JSON.stringify(genome) !== JSON.stringify(source))).toBe(true);
    for (const child of children) expect(validateGenome(child)).toEqual(child);
    expect(source).toEqual(DEFAULT_GENOME);
  });

  it('zero mutation rate or magnitude preserves values but returns independent storage', () => {
    for (const [rate, magnitude] of [[0, 1], [1, 0]]) {
      const mutated = mutateGenome(DEFAULT_GENOME, new Random(9), rate, magnitude);
      expect(mutated).toEqual(DEFAULT_GENOME);
      expect(mutated).not.toBe(DEFAULT_GENOME);
    }
  });

  it.each([-0.01, 1.01, NaN, Infinity])('rejects invalid mutation controls %s', value => {
    expect(() => mutateGenome(DEFAULT_GENOME, new Random(1), value, 0.2)).toThrow();
    expect(() => mutateGenome(DEFAULT_GENOME, new Random(1), 0.2, value)).toThrow();
  });
});

describe('genome and parameter serialization', () => {
  it('round-trips versioned JSON with independent values', () => {
    const original = randomGenome(new Random(123));
    const restored = deserializeGenome(serializeGenome(original));
    expect(restored).toEqual(original);
    expect(restored).not.toBe(original);
    expect(JSON.parse(serializeGenome(original))).toMatchObject({ format: 'traittide-genome', version: 1 });
  });

  it.each([
    '{', 'null', '[]', JSON.stringify(DEFAULT_GENOME),
    JSON.stringify({ format: 'other', version: 1, genes: DEFAULT_GENOME }),
    JSON.stringify({ format: 'traittide-genome', version: 2, genes: DEFAULT_GENOME }),
    JSON.stringify({ format: 'traittide-genome', version: 1, genes: [NaN, 0, 0, 0, 0, 0, 0, 0] }),
    JSON.stringify({ format: 'traittide-genome', version: 1, genes: DEFAULT_GENOME, execute: 'untrusted' }),
  ])('rejects invalid serialized import %#', serialized => {
    expect(() => deserializeGenome(serialized)).toThrow();
  });

  it('rejects missing, unknown, nonfinite, and out-of-range controller parameters', () => {
    const parameters = genomeToParameters(DEFAULT_GENOME);
    const missing: Record<string, number> = { ...parameters };
    delete missing.foodAttraction;
    expect(() => validateEvolvedParameters(missing)).toThrow();
    expect(() => validateEvolvedParameters({ ...parameters, unexpected: 1 })).toThrow();
    expect(() => validateEvolvedParameters(null)).toThrow();
    for (const gene of GENE_DEFINITIONS) {
      for (const value of [NaN, Infinity, gene.min - 0.01, gene.max + 0.01]) {
        expect(() => validateEvolvedParameters({ ...parameters, [gene.name]: value })).toThrow();
      }
    }
  });
});
