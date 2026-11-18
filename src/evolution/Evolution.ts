import { BUILTIN_CONTROLLERS } from '../agents/controllers';
import { ENGINE_VERSION } from '../engine/Simulation';
import { Random } from '../engine/Random';
import type { ExperimentConfig } from '../engine/types';
import { cloneConfig, validateConfig } from '../experiments/config';
import { cloneGenome, crossover, DEFAULT_GENOME, genomeToParameters, mutateGenome, randomGenome, type Genome } from './Genome';
import { evaluateStrategy, sustainableForagerFitness, type SeedEvaluation } from './Evaluation';
import { plannedEvaluations, validateEvolutionConfig, type EvolutionConfig } from './config';

export const OPTIMIZER_VERSION = '1.0.0';
export interface Candidate { id: number; genome: Genome; parents: number[]; bornGeneration: number }
export interface EvaluatedCandidate extends Candidate { fitness: number; seedResults: SeedEvaluation[] }
export interface Ranking {
  rank: number; id: number; genome: Genome; parents: number[]; bornGeneration: number;
  fitness: number; seedFitness: { seed: number; score: number }[];
}
export interface GenerationStatistics {
  generation: number; best: number; mean: number; median: number; bestSoFar: number;
  completedEvaluations: number; rankings: Ranking[];
}
export interface EvaluationSummary { mean: number; seeds: SeedEvaluation[] }
export interface EvolutionReport {
  format: 'traittide-evolution'; version: 1; optimizerVersion: string; engineVersion: string;
  controllerVersions: Record<string, string>; fitnessVersion: string; createdAt: string;
  config: EvolutionConfig; initialPopulation: Candidate[]; generations: GenerationStatistics[];
  champion: { id: number; genome: Genome; parameters: Record<string, number>; configuration: ExperimentConfig; training: EvaluationSummary; validation: EvaluationSummary };
  baseline: { controller: 'forager'; training: EvaluationSummary; validation: EvaluationSummary };
  comparison: { trainingDelta: number; validationDelta: number; validationWins: number; validationTies: number; validationLosses: number; championOutperformedBaseline: boolean };
  completedEvaluations: number; totalSimulationTicks: number;
  reproducibility: { evolutionRandom: string; simulationRandom: string; initialRandomState: number; finalRandomState: number; tieBreaking: string; protocol: string; runtime?: { node: string; platform: string; architecture: string } };
}

function copyCandidate(candidate: Candidate): Candidate {
  return { id: candidate.id, genome: cloneGenome(candidate.genome), parents: [...candidate.parents], bornGeneration: candidate.bornGeneration };
}

export function rankCandidates(candidates: readonly EvaluatedCandidate[]): EvaluatedCandidate[] {
  if (!candidates.length || candidates.some(candidate => !Number.isFinite(candidate.fitness))) throw new Error('Ranking requires candidates with finite fitness.');
  return [...candidates].sort((a, b) => b.fitness - a.fitness || a.id - b.id);
}

/** Uniform draws with replacement; fitness ties use stable candidate IDs. */
export function tournamentSelect(candidates: readonly EvaluatedCandidate[], size: number, random: Random): EvaluatedCandidate {
  if (!candidates.length || !Number.isInteger(size) || size < 2 || size > candidates.length) throw new Error('Invalid tournament size.');
  let winner = candidates[Math.floor(random.next() * candidates.length)];
  for (let draw = 1; draw < size; draw++) {
    const contender = candidates[Math.floor(random.next() * candidates.length)];
    if (contender.fitness > winner.fitness || (contender.fitness === winner.fitness && contender.id < winner.id)) winner = contender;
  }
  return winner;
}

export function nextGeneration(
  evaluated: readonly EvaluatedCandidate[], config: EvolutionConfig, random: Random, nextId: number, generation: number,
): { candidates: Candidate[]; nextId: number } {
  const ranked = rankCandidates(evaluated);
  if (ranked.length !== config.population || config.elitism < 1 || config.elitism >= ranked.length) throw new Error('Invalid population or elite count.');
  const candidates = ranked.slice(0, config.elitism).map(copyCandidate);
  while (candidates.length < config.population) {
    const first = tournamentSelect(ranked, config.tournamentSize, random);
    const second = tournamentSelect(ranked, config.tournamentSize, random);
    const crossed = random.next() < config.crossoverRate;
    const child = crossed ? crossover(first.genome, second.genome, random) : cloneGenome(first.genome);
    candidates.push({ id: nextId++, genome: mutateGenome(child, random, config.mutationRate, config.mutationMagnitude), parents: crossed ? [first.id, second.id] : [first.id], bornGeneration: generation });
  }
  return { candidates, nextId };
}

export function championConfiguration(base: ExperimentConfig, genome: Genome): ExperimentConfig {
  const config = cloneConfig(base);
  config.controllers.forager = { id: 'evolved-forager', parameters: genomeToParameters(genome) };
  return validateConfig(config);
}

function mean(values: readonly number[]): number { return values.reduce((sum, value) => sum + value, 0) / values.length; }
function evaluateSeeds(config: ExperimentConfig, seeds: readonly number[], ticks: number): EvaluationSummary {
  const results = seeds.map(seed => {
    const seeded = cloneConfig(config); seeded.seed = seed;
    return evaluateStrategy(seeded, ticks);
  });
  return { mean: mean(results.map(result => result.score)), seeds: results };
}

/** Sequential evaluations; a fresh Simulation owns its own RNG for every seed. */
export function runEvolution(input: EvolutionConfig, onGeneration?: (statistics: GenerationStatistics) => void): EvolutionReport {
  const config = validateEvolutionConfig(input);
  const random = new Random(config.seed), initialRandomState = random.state;
  // Include one documented default strategy, then independently seeded random candidates.
  let population: Candidate[] = Array.from({ length: config.population }, (_, id) => ({
    id, genome: id === 0 ? cloneGenome(DEFAULT_GENOME) : randomGenome(random), parents: [], bornGeneration: 1,
  }));
  const initialPopulation = population.map(copyCandidate), generations: GenerationStatistics[] = [];
  let nextId = config.population, completedEvaluations = 0, champion: EvaluatedCandidate | undefined;
  for (let generation = 1; generation <= config.generations; generation++) {
    const evaluated = population.map(candidate => {
      const training = evaluateSeeds(championConfiguration(config.experiment, candidate.genome), config.trainingSeeds, config.ticks);
      completedEvaluations += training.seeds.length;
      return { ...copyCandidate(candidate), fitness: training.mean, seedResults: training.seeds };
    });
    const ranked = rankCandidates(evaluated), best = ranked[0];
    if (!champion || best.fitness > champion.fitness || (best.fitness === champion.fitness && best.id < champion.id)) champion = best;
    const values = ranked.map(candidate => candidate.fitness), middle = Math.floor(values.length / 2);
    const statistics: GenerationStatistics = {
      generation, best: best.fitness, mean: mean(values), median: values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2,
      bestSoFar: champion.fitness, completedEvaluations,
      rankings: ranked.map((candidate, index) => ({
        ...copyCandidate(candidate), rank: index + 1, fitness: candidate.fitness,
        seedFitness: candidate.seedResults.map(result => ({ seed: result.seed, score: result.score })),
      })),
    };
    generations.push(statistics);
    // A progress consumer cannot alter selection, stored evidence, or RNG state.
    onGeneration?.(structuredClone(statistics));
    if (generation < config.generations) {
      const next = nextGeneration(ranked, config, random, nextId, generation + 1);
      population = next.candidates; nextId = next.nextId;
    }
  }
  if (!champion) throw new Error('Optimization produced no champion.');
  const configuration = championConfiguration(config.experiment, champion.genome);
  configuration.seed = config.validationSeeds[0];
  // Champion is frozen before any validation seed is evaluated.
  const validation = evaluateSeeds(configuration, config.validationSeeds, config.ticks);
  const baselineConfig = cloneConfig(config.experiment);
  baselineConfig.controllers.forager = { id: 'forager', parameters: {} };
  const baselineTraining = evaluateSeeds(baselineConfig, config.trainingSeeds, config.ticks);
  const baselineValidation = evaluateSeeds(baselineConfig, config.validationSeeds, config.ticks);
  completedEvaluations += validation.seeds.length + baselineTraining.seeds.length + baselineValidation.seeds.length;
  const deltas = validation.seeds.map((result, index) => result.score - baselineValidation.seeds[index].score);
  const validationDelta = validation.mean - baselineValidation.mean;
  if (completedEvaluations !== plannedEvaluations(config)) throw new Error('Evaluation accounting mismatch.');
  return {
    format: 'traittide-evolution', version: 1, optimizerVersion: OPTIMIZER_VERSION, engineVersion: ENGINE_VERSION,
    controllerVersions: Object.fromEntries(BUILTIN_CONTROLLERS.map(controller => [controller.id, controller.version])),
    fitnessVersion: sustainableForagerFitness.name, createdAt: new Date().toISOString(), config, initialPopulation, generations,
    champion: { id: champion.id, genome: cloneGenome(champion.genome), parameters: genomeToParameters(champion.genome), configuration, training: { mean: champion.fitness, seeds: champion.seedResults }, validation },
    baseline: { controller: 'forager', training: baselineTraining, validation: baselineValidation },
    comparison: { trainingDelta: champion.fitness - baselineTraining.mean, validationDelta, validationWins: deltas.filter(delta => delta > 0).length, validationTies: deltas.filter(delta => delta === 0).length, validationLosses: deltas.filter(delta => delta < 0).length, championOutperformedBaseline: validationDelta > 0 },
    completedEvaluations, totalSimulationTicks: completedEvaluations * config.ticks,
    reproducibility: { evolutionRandom: 'Mulberry32 / Marsaglia polar Gaussian', simulationRandom: 'Mulberry32', initialRandomState, finalRandomState: random.state,
      tieBreaking: 'Descending fitness, then ascending persistent candidate ID.',
      protocol: 'Fixed common training seeds in every generation; fresh simulation per seed. Champion selected only by training mean. Independent validation and original forager baseline use matched settings. Pin JS runtime for Gaussian Math.log reproducibility.' },
  };
}
