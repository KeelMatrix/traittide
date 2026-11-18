import { ENGINE_VERSION, Simulation } from '../engine/Simulation';
import type { ExperimentConfig, ExperimentResult } from '../engine/types';
import { cloneConfig, validateConfig } from './config';
import { GENE_DEFINITIONS } from '../evolution/Genome';
import { GENETICS_VERSION, validateGeneticsParameters } from '../evolution/HereditaryGenetics';

export interface NaturalSelectionCondition {
  name: 'configured' | 'mutation-enabled' | 'mutation-disabled' | 'isogenic';
  result: ExperimentResult;
  initialEnvironmentHash: string;
  founderGenomeHash: string;
}
export interface NaturalSelectionReport {
  format: 'traittide-natural-selection'; version: 1; createdAt: string;
  engineVersion: string; geneticsVersion: string; seed: number; ticks: number;
  conditions: NaturalSelectionCondition[];
  comparisons: {
    mutationControlComparable: boolean | null;
    differences: string[];
    interpretation: string;
  };
  reproducibility: { geneticsRandom: string; mutation: string; processingOrder: string; totalSimulationTicks: number };
}

/** Compact non-cryptographic audit token, using the simulation's FNV-1a convention. */
function fingerprint(value: unknown): string {
  const text = JSON.stringify(value); let hash = 2166136261;
  for (let index = 0; index < text.length; index++) { hash ^= text.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function runNaturalSelection(
  input: ExperimentConfig, ticks: number, options: { compare?: boolean; isogenic?: boolean } = {},
): NaturalSelectionReport {
  const config = validateConfig(input);
  if (config.controllers.forager.id !== 'heritable-forager') throw new Error('Natural-selection experiments require heritable-forager.');
  if (!Number.isInteger(ticks) || ticks < 1 || ticks > 180000) throw new Error('Natural-selection ticks must be an integer from 1 to 180,000.');
  if (options.isogenic && !options.compare) throw new Error('The isogenic control requires --compare.');
  if (config.agents.population > 500 || config.simulation.maxPopulation > 2000) throw new Error('Natural-selection runs support at most 500 initial agents and a population cap of 2,000.');
  const parameters = validateGeneticsParameters(config.controllers.forager.parameters);
  if (options.compare && parameters.mutationRate === 0) throw new Error('--compare requires a positive mutation rate for the enabled condition.');
  if (options.compare && parameters.mutationMagnitude === 0) throw new Error('--compare requires a positive mutation magnitude for the enabled condition.');
  const configurations: { name: NaturalSelectionCondition['name']; config: ExperimentConfig }[] = [{ name: options.compare ? 'mutation-enabled' : 'configured', config }];
  if (options.compare) {
    const control = cloneConfig(config); control.controllers.forager.parameters.mutationRate = 0;
    configurations.push({ name: 'mutation-disabled', config: control });
    if (options.isogenic) {
      const isogenic = cloneConfig(control); isogenic.controllers.forager.parameters.founderSpread = 0;
      configurations.push({ name: 'isogenic', config: isogenic });
    }
  }
  const createdAt = new Date().toISOString();
  let referenceEnvironment: string | undefined, referenceFounders: string | undefined;
  const conditions = configurations.map((condition, index): NaturalSelectionCondition => {
    const simulation = new Simulation(condition.config), initial = simulation.geneticsState()!;
    // Compare actual state, not only hashes, before running the experimental pair.
    const environment = JSON.stringify({ food: simulation.world.food, obstacles: simulation.world.obstacles, random: simulation.random.state,
      agents: simulation.agents.map(agent => ({ ...agent, traits: { ...agent.traits, genome: undefined } })) });
    const founders = JSON.stringify(initial.founders);
    if (index === 0) { referenceEnvironment = environment; referenceFounders = founders; }
    if (index === 1 && (environment !== referenceEnvironment || founders !== referenceFounders)) throw new Error('Mutation control does not share the exact initial environment and founder genomes.');
    if (index === 2 && environment !== referenceEnvironment) throw new Error('Isogenic control does not share the exact initial environment.');
    simulation.step(ticks);
    return { name: condition.name, result: simulation.result(createdAt), initialEnvironmentHash: fingerprint(JSON.parse(environment)), founderGenomeHash: fingerprint(initial.founders) };
  });
  return {
    format: 'traittide-natural-selection', version: 1, createdAt, engineVersion: ENGINE_VERSION, geneticsVersion: GENETICS_VERSION,
    seed: config.seed, ticks, conditions,
    comparisons: {
      mutationControlComparable: options.compare ? true : null,
      differences: options.compare ? ['mutation-disabled differs only in mutationRate=0.', ...(options.isogenic ? ['isogenic also sets founderSpread=0.'] : [])] : [],
      interpretation: 'Gene distributions can change through differential reproduction, mortality, mutation, or drift. These runs do not establish beneficial adaptation or distinguish selection from drift.',
    },
    reproducibility: { geneticsRandom: 'Mulberry32 seeded by (experiment seed XOR 0x9e3779b9) >>> 0; independent of ecological RNG.',
      mutation: 'Per-gene Bernoulli selection followed by uniform [-magnitude,+magnitude] perturbation and clamping to [0,1].',
      processingOrder: 'Stable founder and birth order; existing ecology controls reproductive eligibility.', totalSimulationTicks: ticks * conditions.length },
  };
}

export function naturalSelectionCSV(report: NaturalSelectionReport): string {
  const header = ['condition', 'seed', 'tick', 'time', 'population', 'diversity', 'living_lineages', 'extinct_lineages', 'max_generation', 'mean_generation', 'heritable_births', 'heritable_deaths', 'mutated_offspring',
    ...GENE_DEFINITIONS.map(gene => `mean_${gene.name}`), ...GENE_DEFINITIONS.map(gene => `variance_${gene.name}`)];
  const rows: (string | number)[][] = [];
  for (const condition of report.conditions) {
    const genetics = condition.result.genetics!;
    const samples = genetics.history.slice();
    if (samples.at(-1)?.tick !== genetics.final.tick) samples.push(genetics.final);
    for (const sample of samples) rows.push([condition.name, condition.result.config.seed, sample.tick, sample.time, sample.population, sample.diversity,
      sample.livingLineages, sample.extinctLineages, sample.maxGeneration, sample.meanGeneration, sample.heritableBirths, sample.heritableDeaths, sample.mutatedOffspring,
      ...sample.meanGenes, ...sample.geneVariances]);
  }
  return [header.join(','), ...rows.map(row => row.join(','))].join('\r\n');
}
