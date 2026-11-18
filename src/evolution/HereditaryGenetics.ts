import type { Random } from '../engine/Random';
import { DEFAULT_GENOME, validateGenome, type Genome } from './Genome';

export const GENETICS_VERSION = '1.0.0';

export interface GeneticsParameters {
  founderSpread: number;
  mutationRate: number;
  mutationMagnitude: number;
}

export const DEFAULT_GENETICS_PARAMETERS: Readonly<GeneticsParameters> = Object.freeze({
  founderSpread: 0.2,
  mutationRate: 0.1,
  mutationMagnitude: 0.08,
});

const PARAMETER_BOUNDS = { founderSpread: 0.5, mutationRate: 1, mutationMagnitude: 0.5 } as const;

function bounded(value: unknown, maximum: number, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > maximum) {
    throw new Error(`${name} must be a finite number from 0 to ${maximum}.`);
  }
  return value;
}

/** Heredity configuration is data only: all three fields are required and unknown fields are rejected. */
export function validateGeneticsParameters(value: unknown): GeneticsParameters {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('heritable-forager parameters must contain founderSpread, mutationRate, and mutationMagnitude.');
  }
  const record = value as Record<string, unknown>;
  const names = Object.keys(PARAMETER_BOUNDS) as (keyof GeneticsParameters)[];
  if (Object.keys(record).length !== names.length || Object.keys(record).some(name => !names.includes(name as keyof GeneticsParameters))) {
    throw new Error('heritable-forager parameters must contain exactly founderSpread, mutationRate, and mutationMagnitude.');
  }
  return {
    founderSpread: bounded(record.founderSpread, PARAMETER_BOUNDS.founderSpread, 'Founder spread'),
    mutationRate: bounded(record.mutationRate, PARAMETER_BOUNDS.mutationRate, 'Mutation rate'),
    mutationMagnitude: bounded(record.mutationMagnitude, PARAMETER_BOUNDS.mutationMagnitude, 'Mutation magnitude'),
  };
}

/** Dedicated Mulberry32 stream; never consumes or reseeds the ecological simulation stream. */
export function geneticsSeed(seed: number): number {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Genetics seed must be an unsigned 32-bit integer.');
  return (seed ^ 0x9e3779b9) >>> 0;
}

const clampGene = (value: number): number => Math.max(0, Math.min(1, value));

/** Uniform bounded founder variation around the existing default behavioral genome. */
export function founderGenome(random: Random, spread: number): Genome {
  bounded(spread, 0.5, 'Founder spread');
  const genome = validateGenome(DEFAULT_GENOME);
  if (spread === 0) return genome;
  for (let index = 0; index < genome.length; index++) {
    genome[index] = clampGene(genome[index] + (random.next() * 2 - 1) * spread);
  }
  return genome;
}

/** Asexual inheritance: Bernoulli mutation followed by a uniform bounded perturbation.
 * No transcendental functions, hidden cached draws, or shared parent storage are used.
 * Zero rate or magnitude clones exactly without advancing the genetics stream.
 */
export function inheritGenome(parent: readonly number[], random: Random, rate: number, magnitude: number): Genome {
  bounded(rate, 1, 'Mutation rate');
  bounded(magnitude, 0.5, 'Mutation magnitude');
  const child = validateGenome(parent);
  if (rate === 0 || magnitude === 0) return child;
  for (let index = 0; index < child.length; index++) {
    if (random.next() < rate) child[index] = clampGene(child[index] + (random.next() * 2 - 1) * magnitude);
  }
  return child;
}
