import { ENVIRONMENT_COLUMNS, sampleEnvironmentCSV } from './environmentCSV';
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
  format: 'traittide-natural-selection'; version: 2; createdAt: string;
  engineVersion: string; geneticsVersion: string; seed: number; ticks: number;
  conditions: NaturalSelectionCondition[];
  comparisons: {
    mutationControlComparable: boolean | null;
    differences: string[];
    interpretation: string;
  };
  reproducibility: { environment: string; geneticsRandom: string; mutation: string; processingOrder: string; totalSimulationTicks: number };
}

/** Compact non-cryptographic audit token, using the simulation's FNV-1a convention. */
function fingerprint(value: unknown): string {
  const text = JSON.stringify(value); let hash = 2166136261;
  for (let index = 0; index < text.length; index++) { hash ^= text.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

interface NaturalConfiguration { name: NaturalSelectionCondition['name']; config: ExperimentConfig }
interface InitialState { environment: string; founders: string }

export function naturalConfigurations(input: ExperimentConfig, compare = false, isogenic = false): NaturalConfiguration[] {
  const config = validateConfig(input);
  if (config.controllers.forager.id !== 'heritable-forager') throw new Error('Natural-selection experiments require heritable-forager.');
  if (isogenic && !compare) throw new Error('The isogenic control requires --compare.');
  if (config.agents.population > 500 || config.simulation.maxPopulation > 2000) throw new Error('Natural-selection runs support at most 500 initial agents and a population cap of 2,000.');
  const parameters = validateGeneticsParameters(config.controllers.forager.parameters);
  if (compare && parameters.mutationRate === 0) throw new Error('--compare requires a positive mutation rate for the enabled condition.');
  if (compare && parameters.mutationMagnitude === 0) throw new Error('--compare requires a positive mutation magnitude for the enabled condition.');
  const configurations: NaturalConfiguration[] = [{ name: compare ? 'mutation-enabled' : 'configured', config }];
  if (compare) {
    const control = cloneConfig(config); control.controllers.forager.parameters.mutationRate = 0;
    configurations.push({ name: 'mutation-disabled', config: control });
    if (isogenic) {
      const identicalFounders = cloneConfig(control); identicalFounders.controllers.forager.parameters.founderSpread = 0;
      configurations.push({ name: 'isogenic', config: identicalFounders });
    }
  }
  return configurations;
}

export function prepareNaturalCondition(condition: NaturalConfiguration, reference?: InitialState) {
    const simulation = new Simulation(condition.config), genetics = simulation.geneticsState()!;
    // Compare actual state, not only hashes, before running the experimental pair.
    const environment = { climate: simulation.environment.checkpoint(), food: simulation.world.food, obstacles: simulation.world.obstacles, random: simulation.random.state,
      ...(simulation.world.terrain ? { terrain: simulation.world.terrain } : {}),
      agents: simulation.agents.map(agent => ({ ...agent, traits: { ...agent.traits, genome: undefined } })) };
    const initial = { environment: JSON.stringify(environment), founders: JSON.stringify(genetics.founders) };
    if (reference && (initial.environment !== reference.environment ||
        (condition.name === 'mutation-disabled' && initial.founders !== reference.founders))) {
      throw new Error('Control does not match the required initial environment or founder genomes.');
    }
    const initialEnvironmentHash = fingerprint(environment), founderGenomeHash = fingerprint(genetics.founders);
    return { simulation, initial, initialEnvironmentHash, founderGenomeHash,
      finish: (createdAt: string): NaturalSelectionCondition => ({
        name: condition.name, result: simulation.result(createdAt), initialEnvironmentHash, founderGenomeHash,
      }) };
}

export function runNaturalSelection(
  config: ExperimentConfig, ticks: number, options: { compare?: boolean; isogenic?: boolean } = {},
): NaturalSelectionReport {
  if (!Number.isInteger(ticks) || ticks < 1 || ticks > 180000) throw new Error('Natural-selection ticks must be an integer from 1 to 180,000.');
  const configurations = naturalConfigurations(config, options.compare, options.isogenic);
  const createdAt = new Date().toISOString();
  let reference: InitialState | undefined;
  const conditions = configurations.map((condition, index) => {
    const prepared = prepareNaturalCondition(condition, reference);
    if (index === 0) reference = prepared.initial;
    prepared.simulation.step(ticks);
    return prepared.finish(createdAt);
  });
  return {
    format: 'traittide-natural-selection', version: 2, createdAt, engineVersion: ENGINE_VERSION, geneticsVersion: GENETICS_VERSION,
    seed: config.seed, ticks, conditions,
    comparisons: {
      mutationControlComparable: options.compare ? true : null,
      differences: options.compare ? ['mutation-disabled differs only in mutationRate=0.', ...(options.isogenic ? ['isogenic also sets founderSpread=0.'] : [])] : [],
      interpretation: 'Gene distributions can change through differential reproduction, mortality, mutation, or drift. These runs do not establish beneficial adaptation or distinguish selection from drift.',
    },
    reproducibility: {
      environment: config.environment === 'seasonal'
        ? 'Matched seeds receive the same exogenous dry spells. Each condition records the ordered regional schedule. Ecological draws can diverge after different interactions.'
        : 'Constant conditions. Only the configured base and site factors affect passive regeneration.',
      geneticsRandom: 'Mulberry32 seeded by (experiment seed XOR 0x9e3779b9) >>> 0; independent of ecological RNG.',
      mutation: 'Per-gene Bernoulli selection followed by uniform [-magnitude,+magnitude] perturbation and clamping to [0,1].',
      processingOrder: 'Stable founder and birth order; existing ecology controls reproductive eligibility.', totalSimulationTicks: ticks * conditions.length },
  };
}

export function naturalSelectionCSV(report: Pick<NaturalSelectionReport, 'conditions'>): string {
  const header = ['condition', 'seed', 'tick', 'time', 'population', 'diversity', 'living_lineages', 'extinct_lineages', 'max_generation', 'mean_generation', 'heritable_births', 'heritable_deaths', 'mutated_offspring',
    ...GENE_DEFINITIONS.map(gene => `mean_${gene.name}`), ...GENE_DEFINITIONS.map(gene => `variance_${gene.name}`), ...ENVIRONMENT_COLUMNS];
  const rows: (string | number)[][] = [];
  for (const condition of report.conditions) {
    const genetics = condition.result.genetics!;
    const environmental = sampleEnvironmentCSV(condition.result);
    const samples = genetics.history.slice();
    if (samples.at(-1)?.tick !== genetics.final.tick) samples.push(genetics.final);
    for (const sample of samples) rows.push([condition.name, condition.result.config.seed, sample.tick, sample.time, sample.population, sample.diversity,
      sample.livingLineages, sample.extinctLineages, sample.maxGeneration, sample.meanGeneration, sample.heritableBirths, sample.heritableDeaths, sample.mutatedOffspring,
      ...sample.meanGenes, ...sample.geneVariances, ...environmental(sample.tick)]);
  }
  return [header.join(','), ...rows.map(row => row.join(','))].join('\r\n');
}
