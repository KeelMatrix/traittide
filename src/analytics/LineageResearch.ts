import type { Agent, ExperimentConfig } from '../engine/types';
import { genomeToParameters, validateGenome, type Genome } from '../evolution/Genome';
import { validateConfig } from '../experiments/config';
import type { LineageRecord } from './Genetics';

export interface LineageSummary extends LineageRecord {
  founderGenome: Genome;
  meanGenome: Genome | null;
  representativeAgentId: number | null;
  meanEnergy: number | null;
  meanGeneration: number | null;
  /** Mean absolute normalized gene difference from the founder, not a fitness score. */
  genomeShift: number | null;
  share: number;
}

interface Founder { agentId: number; lineageId: number; genome: number[] }
const isHeritable = (agent: Agent) => agent.species === 'forager' && agent.controller === 'heritable-forager';
const validId = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const validCount = (value: number) => Number.isSafeInteger(value) && value >= 0;

/** Summarize compact lineage records against the current living population.
 * Extinct lineages have no living mean; null avoids presenting extinction as an all-zero genome.
 * Accumulate in agent-ID order so caller ordering cannot change floating-point summaries.
 */
export function buildLineageSummaries(agents: readonly Agent[], records: readonly LineageRecord[], founders: readonly Founder[]): LineageSummary[] {
  const foundersByLineage = new Map<number, Founder>();
  for (const founder of founders) {
    if (!validId(founder.lineageId) || founder.agentId !== founder.lineageId || foundersByLineage.has(founder.lineageId)) throw new Error('Invalid or duplicate lineage founder.');
    validateGenome(founder.genome);
    foundersByLineage.set(founder.lineageId, founder);
  }
  const summaries = new Map<number, LineageSummary>();
  const counts = new Map<number, number>();
  for (const record of records) {
    if (record.introduced) {
      if (foundersByLineage.has(record.lineageId)) throw new Error('Introduced family duplicates an initial founder.');
      foundersByLineage.set(record.lineageId, { agentId: record.founderId, lineageId: record.lineageId, genome: validateGenome(record.introduced.genome) });
    }
    const founder = foundersByLineage.get(record.lineageId);
    if (!founder || record.founderId !== founder.agentId || summaries.has(record.lineageId)) throw new Error('Lineage record must identify a unique known founder.');
    if (![record.births, record.deaths, record.living, record.maxGeneration].every(validCount) || record.living !== 1 + record.births - record.deaths) throw new Error('Lineage counters are inconsistent.');
    if ((record.living === 0 && (record.extinctAtTick === null || !validCount(record.extinctAtTick))) || (record.living > 0 && record.extinctAtTick !== null)) throw new Error('Lineage extinction state is inconsistent.');
    summaries.set(record.lineageId, {
      ...record, founderGenome: validateGenome(founder.genome), meanGenome: null,
      representativeAgentId: null, meanEnergy: null, meanGeneration: null, genomeShift: null, share: 0,
    });
    counts.set(record.lineageId, 0);
  }
  if (summaries.size !== foundersByLineage.size) throw new Error('Each founder must have a lineage record.');
  const living = agents.filter(isHeritable).sort((a, b) => a.id - b.id);
  let previousId = 0;
  for (const agent of living) {
    if (!validId(agent.id) || agent.id === previousId || !validId(agent.lineageId)) throw new Error('Living heritable agents need unique IDs and a valid lineage.');
    previousId = agent.id;
    const summary = summaries.get(agent.lineageId);
    if (!summary) throw new Error(`Unknown lineage for heritable agent ${agent.id}.`);
    if (!Number.isFinite(agent.energy) || agent.energy < 0 || !validCount(agent.generation) || agent.generation > summary.maxGeneration) throw new Error('Living agent energy or generation is invalid.');
    const genome = validateGenome(agent.traits.genome), count = counts.get(agent.lineageId)! + 1;
    counts.set(agent.lineageId, count);
    if (summary.meanGenome === null) {
      summary.meanGenome = genome;
      summary.meanEnergy = agent.energy;
      summary.meanGeneration = agent.generation;
      summary.representativeAgentId = agent.id;
    } else {
      for (let index = 0; index < genome.length; index++) summary.meanGenome[index] += (genome[index] - summary.meanGenome[index]) / count;
      summary.meanEnergy! += (agent.energy - summary.meanEnergy!) / count;
      summary.meanGeneration! += (agent.generation - summary.meanGeneration!) / count;
    }
  }
  for (const summary of summaries.values()) {
    if (counts.get(summary.lineageId) !== summary.living) throw new Error('Lineage living count does not match the supplied population.');
    summary.share = living.length ? summary.living / living.length : 0;
    summary.genomeShift = summary.meanGenome === null ? null : summary.meanGenome.reduce((sum, gene, index) => sum + Math.abs(gene - summary.founderGenome[index]), 0) / summary.meanGenome.length;
  }
  return [...summaries.values()].sort((a, b) => b.living - a.living || b.births - a.births || a.lineageId - b.lineageId);
}

/** Export one living individual's policy as a fixed population-wide strategy.
 * This preserves the scenario and seed, not the running world or the individual's other traits.
 */
export function freezeAgentStrategy(config: ExperimentConfig, agent: Agent): ExperimentConfig {
  if (!isHeritable(agent) || !validId(agent.id) || !validId(agent.lineageId)) throw new Error('Only a heritable forager with an individual genome and lineage can be frozen.');
  const genome = validateGenome(agent.traits.genome), frozen = validateConfig(config);
  const suffix = ` · Agent ${agent.id}, lineage ${agent.lineageId}`;
  frozen.name = `${frozen.name.slice(0, 120 - suffix.length).trimEnd()}${suffix}`;
  frozen.controllers.forager = { id: 'evolved-forager', parameters: genomeToParameters(genome) };
  return validateConfig(frozen);
}
