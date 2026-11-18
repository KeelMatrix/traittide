import { describe, expect, it } from 'vitest';
import { Random } from '../engine/Random';
import { Simulation } from '../engine/Simulation';
import { parseExperiment } from '../experiments/ExperimentRunner';
import { validateConfig } from '../experiments/config';
import { defaultEvolutionConfig, plannedEvaluations, validateEvolutionConfig } from '../evolution/config';
import { championConfiguration, nextGeneration, rankCandidates, runEvolution, tournamentSelect, type EvaluatedCandidate } from '../evolution/Evolution';
import { evaluateStrategy } from '../evolution/Evaluation';
import { cloneGenome, DEFAULT_GENOME } from '../evolution/Genome';

function smallConfig() {
  const config = defaultEvolutionConfig();
  Object.assign(config, { population: 4, generations: 3, ticks: 90, elitism: 1, trainingSeeds: [11, 22], validationSeeds: [33, 44] });
  Object.assign(config.experiment.agents, { population: 12 });
  config.experiment.resources.count = 30;
  config.experiment.world.obstacles = 2;
  return config;
}
function candidate(id: number, fitness: number): EvaluatedCandidate {
  return { id, genome: cloneGenome(DEFAULT_GENOME), parents: [], bornGeneration: 1, fitness, seedResults: [] };
}

describe('genetic operators and selection', () => {
  it('ranks by descending finite fitness and stable ID without mutating order', () => {
    const inputs = [candidate(3, -2), candidate(2, 7), candidate(1, 7), candidate(4, 0)];
    expect(rankCandidates(inputs).map(c => c.id)).toEqual([1, 2, 4, 3]);
    expect(inputs.map(c => c.id)).toEqual([3, 2, 1, 4]);
    expect(() => rankCandidates([candidate(1, NaN)])).toThrow('finite');
  });

  it('selects the best drawn tournament entrant, with deterministic ties', () => {
    const random = new Random(1), samples = [0.01, 0.5, 0.9];
    random.next = () => samples.shift()!;
    expect(tournamentSelect([candidate(8, 1), candidate(4, 10), candidate(2, 10)], 3, random).id).toBe(2);
    expect(() => tournamentSelect([candidate(0, 1)], 2, new Random(1))).toThrow();
  });

  it('keeps population constant and elites unchanged while mutating independent offspring', () => {
    const config = smallConfig(); config.elitism = 2; config.mutationRate = 1; config.mutationMagnitude = 0.4;
    const evaluated = [candidate(0, 1), candidate(1, 4), candidate(2, 3), candidate(3, 2)];
    const before = structuredClone(evaluated);
    const next = nextGeneration(evaluated, config, new Random(7), 4, 2);
    expect(next.candidates).toHaveLength(4);
    expect(next.candidates.slice(0, 2).map(c => c.id)).toEqual([1, 2]);
    expect(next.candidates[0].genome).toEqual(evaluated[1].genome);
    expect(next.candidates[0].genome).not.toBe(evaluated[1].genome);
    expect(next.candidates[2].genome).not.toEqual(DEFAULT_GENOME);
    expect(next.candidates[2].parents.length).toBeGreaterThan(0);
    expect(next.candidates[2].bornGeneration).toBe(2);
    expect(next.nextId).toBe(6);
    expect(evaluated).toEqual(before);
    expect(Object.keys(next.candidates[0]).sort()).toEqual(['bornGeneration', 'genome', 'id', 'parents']);
  });
});

describe('optimization configuration bounds', () => {
  it('accounts for all training, champion validation, and baseline simulations', () => {
    const config = smallConfig();
    expect(plannedEvaluations(config)).toBe(3 * 4 * 2 + 2 + 2 * 2);
    config.maxWork = plannedEvaluations(config) * config.ticks - 1;
    expect(() => validateEvolutionConfig(config)).toThrow('Planned work');
  });

  it.each([
    { trainingSeeds: [1, 1] }, { validationSeeds: [11, 33] }, { trainingSeeds: [1] },
    { population: 1 }, { generations: 0 }, { ticks: 18001 }, { tournamentSize: 5 },
    { elitism: 4 }, { mutationRate: NaN }, { mutationMagnitude: Infinity },
    { crossoverRate: -0.1 }, { seed: -1 }, { maxWork: 20000001 },
  ])('rejects invalid optimization settings %j', patch => {
    expect(() => validateEvolutionConfig({ ...smallConfig(), ...patch })).toThrow();
  });

  it('rejects evaluation scenarios without foragers and excessive population', () => {
    const config = smallConfig(); config.experiment.agents.hunterRatio = 1;
    config.experiment.agents.cooperativeRatio = config.experiment.agents.randomRatio = 0;
    expect(() => validateEvolutionConfig(config)).toThrow('forager');
    config.experiment.agents.hunterRatio = 0; config.experiment.agents.population = 501;
    expect(() => validateEvolutionConfig(config)).toThrow('1–500');
  });
});

describe('real multi-generation integration', () => {
  it('reproduces numerical training, ranking, champion and validation evidence', () => {
    const config = smallConfig(), original = structuredClone(config);
    const first = runEvolution(config), second = runEvolution(config);
    expect({ ...first, createdAt: '' }).toEqual({ ...second, createdAt: '' });
    expect(config).toEqual(original);
    expect(first.generations).toHaveLength(3);
    expect(new Set(first.initialPopulation.map(c => JSON.stringify(c.genome))).size).toBe(4);
    expect(first.completedEvaluations).toBe(plannedEvaluations(config));
    expect(first.totalSimulationTicks).toBe(first.completedEvaluations * config.ticks);
    for (const generation of first.generations) expect(generation.rankings).toHaveLength(config.population);
    const initialBest = first.generations[0].rankings[0];
    expect(first.generations[1].rankings.find(c => c.id === initialBest.id)?.genome).toEqual(initialBest.genome);
    expect(first.champion.validation.seeds.map(r => r.seed)).toEqual(config.validationSeeds);
    expect(first.baseline.training.seeds.map(r => r.seed)).toEqual(config.trainingSeeds);
    expect(first.baseline.validation.seeds.map(r => r.seed)).toEqual(config.validationSeeds);

    const manual = championConfiguration(config.experiment, first.initialPopulation[1].genome);
    const seedScores = config.trainingSeeds.map(seed => { manual.seed = seed; return evaluateStrategy(manual, config.ticks).score; });
    expect(first.generations[0].rankings.find(c => c.id === 1)?.fitness).toBe((seedScores[0] + seedScores[1]) / 2);
    expect(first.comparison.championOutperformedBaseline).toBe(first.champion.validation.mean > first.baseline.validation.mean);
  });

  it('exports a valid champion which imports, runs, and exports through existing result format', () => {
    const report = runEvolution({ ...smallConfig(), generations: 1 });
    const config = parseExperiment(JSON.stringify(report.champion.configuration)).config;
    expect(validateConfig(config)).toEqual(config);
    expect(config.controllers.forager.id).toBe('evolved-forager');
    const sim = new Simulation(config); sim.step(90);
    expect(sim.agents.filter(a => a.species === 'forager').every(a => a.controller === 'evolved-forager')).toBe(true);
    const result = parseExperiment(JSON.stringify(sim.result())).result!;
    const reproduction = new Simulation(result.config); reproduction.step(result.ticks);
    expect(reproduction.stateHash()).toBe(result.stateHash);
    expect(result.stateHash).toBe(report.champion.validation.seeds[0].stateHash);
  });

  it('protects genetic state and history from progress callback mutation', () => {
    const config = { ...smallConfig(), generations: 2 };
    const clean = runEvolution(config);
    const tampered = runEvolution(config, progress => { progress.rankings[0].genome[0] = 999; progress.best = NaN; });
    expect(tampered.generations).toEqual(clean.generations);
    expect(tampered.champion).toEqual(clean.champion);
  });

  it('changing held-out seeds cannot affect the selected champion or training', () => {
    const config = { ...smallConfig(), generations: 2 };
    const first = runEvolution(config), second = runEvolution({ ...config, validationSeeds: [77, 88] });
    expect(first.champion.genome).toEqual(second.champion.genome);
    expect(first.generations).toEqual(second.generations);
    expect(first.champion.training).toEqual(second.champion.training);
  });
});
