import type { Random } from '../engine/Random';

/** Normalized genes in the immutable definition order below. Operators return copies. */
export type Genome = [number, number, number, number, number, number, number, number];

export const GENE_DEFINITIONS = [
  { name: 'foodAttraction', min: 0.25, max: 3, default: 2, unit: 'steering weight', description: 'Food attraction relative to exploratory heading and threat avoidance.' },
  { name: 'threatAvoidance', min: 0.5, max: 5, default: 3, unit: 'steering weight', description: 'Repulsion from a threat inside the activation radius.' },
  { name: 'threatDistance', min: 0.1, max: 1, default: 0.8, unit: 'fraction of perception', description: 'Distance at which an observed threat activates avoidance.' },
  { name: 'explorationRandomness', min: 0.02, max: 1.8, default: 0.85, unit: 'radians per decision', description: 'Maximum total width of the random heading perturbation.' },
  { name: 'movementThrottle', min: 0.25, max: 1, default: 0.85, unit: 'fraction of speed', description: 'Preferred movement speed; fleeing adds up to 0.2.' },
  { name: 'restEnergy', min: 0.55, max: 0.98, default: 0.88, unit: 'fraction of maximum energy', description: 'Rest above this energy reserve when away from food and danger.' },
  { name: 'memorySeconds', min: 0, max: 30, default: 8, unit: 'simulation seconds', description: 'Maximum time to pursue an observed food location after losing sight.' },
  { name: 'reproductionPreference', min: 1, max: 1.2, default: 1, unit: 'reproduction threshold multiplier', description: 'Minimum energy requested for reproduction; engine rules still apply.' },
] as const;

export type GeneName = typeof GENE_DEFINITIONS[number]['name'];
export type EvolvedParameters = Record<GeneName, number>;

export const DEFAULT_GENOME: Genome = GENE_DEFINITIONS.map(gene => (gene.default - gene.min) / (gene.max - gene.min)) as Genome;

export function validateGenome(value: unknown): Genome {
  if (!Array.isArray(value) || value.length !== GENE_DEFINITIONS.length) throw new Error('Genome must contain exactly eight normalized genes.');
  for (let index = 0; index < value.length; index++) {
    if (typeof value[index] !== 'number' || !Number.isFinite(value[index]) || value[index] < 0 || value[index] > 1) {
      throw new Error(`Genome gene ${index} (${GENE_DEFINITIONS[index].name}) must be a finite number from 0 to 1.`);
    }
  }
  return [...value] as Genome;
}

export function cloneGenome(genome: Genome): Genome { return validateGenome(genome); }

export function randomGenome(random: Random): Genome {
  return GENE_DEFINITIONS.map(() => random.next()) as Genome;
}

/** Uniform crossover. Parents and their storage are never mutated. */
export function crossover(first: Genome, second: Genome, random: Random): Genome {
  const a = validateGenome(first), b = validateGenome(second);
  return a.map((gene, index) => random.next() < 0.5 ? gene : b[index]) as Genome;
}

function probability(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error(`${name} must be a finite number from 0 to 1.`);
}

/** Marsaglia polar transform: no cached draw can leak across optimization runs. */
function gaussian(random: Random): number {
  let x: number, y: number, radius: number;
  do {
    x = random.next() * 2 - 1;
    y = random.next() * 2 - 1;
    radius = x * x + y * y;
  } while (radius === 0 || radius >= 1);
  return x * Math.sqrt(-2 * Math.log(radius) / radius);
}

export function mutateGenome(genome: Genome, random: Random, rate: number, magnitude: number): Genome {
  probability(rate, 'Mutation rate');
  probability(magnitude, 'Mutation magnitude');
  const child = validateGenome(genome);
  if (magnitude === 0 || rate === 0) return child;
  for (let index = 0; index < child.length; index++) {
    if (random.next() < rate) child[index] = Math.max(0, Math.min(1, child[index] + gaussian(random) * magnitude));
  }
  return child;
}

export function genomeToParameters(genome: Genome): EvolvedParameters {
  const clean = validateGenome(genome);
  return Object.fromEntries(GENE_DEFINITIONS.map((gene, index) => [gene.name, gene.min + clean[index] * (gene.max - gene.min)])) as EvolvedParameters;
}

export function validateEvolvedParameters(value: unknown): EvolvedParameters {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('evolved-forager parameters must be an object containing all eight genes.');
  const parameters = value as Record<string, unknown>;
  if (Object.keys(parameters).length !== GENE_DEFINITIONS.length || Object.keys(parameters).some(name => !GENE_DEFINITIONS.some(gene => gene.name === name))) {
    throw new Error(`evolved-forager parameters must contain exactly: ${GENE_DEFINITIONS.map(gene => gene.name).join(', ')}.`);
  }
  const clean = {} as EvolvedParameters;
  for (const gene of GENE_DEFINITIONS) {
    const number = parameters[gene.name];
    if (typeof number !== 'number' || !Number.isFinite(number) || number < gene.min || number > gene.max) {
      throw new Error(`evolved-forager parameter ${gene.name} must be a finite number from ${gene.min} to ${gene.max}.`);
    }
    clean[gene.name] = number;
  }
  return clean;
}

export function serializeGenome(genome: Genome): string {
  return JSON.stringify({ format: 'traittide-genome', version: 1, genes: validateGenome(genome) });
}

export function deserializeGenome(serialized: string): Genome {
  let value: unknown;
  try { value = JSON.parse(serialized); } catch { throw new Error('Genome import is not valid JSON.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Genome import must be a versioned traittide-genome object.');
  const record = value as Record<string, unknown>;
  if (record.format !== 'traittide-genome' || record.version !== 1 || Object.keys(record).some(key => !['format', 'version', 'genes'].includes(key))) {
    throw new Error('Unsupported genome format or version. Expected traittide-genome version 1.');
  }
  return validateGenome(record.genes);
}
