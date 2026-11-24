import type { Agent } from '../engine/types';
import { validateGenome, type Genome } from '../evolution/Genome';
import type { GeneticsParameters } from '../evolution/HereditaryGenetics';

export interface GeneticsMetrics {
  tick: number;
  time: number;
  population: number;
  meanGenes: Genome;
  geneVariances: Genome;
  diversity: number;
  livingLineages: number;
  extinctLineages: number;
  maxGeneration: number;
  meanGeneration: number;
  heritableBirths: number;
  mutatedOffspring: number;
  heritableDeaths: number;
}

export interface LineageRecord {
  introduced?: { tick: number; genome: number[] };
  lineageId: number;
  founderId: number;
  births: number;
  deaths: number;
  living: number;
  maxGeneration: number;
  extinctAtTick: number | null;
}

export interface GeneticsState {
  version: 1;
  parameters: GeneticsParameters;
  seed: number;
  initialRandomState: number;
  postFounderRandomState: number;
  randomState: number;
  initial: GeneticsMetrics;
  final: GeneticsMetrics;
  history: GeneticsMetrics[];
  lineages: LineageRecord[];
  founders: { agentId: number; lineageId: number; genome: number[] }[];
  livingAgents: { agentId: number; parentId: number | null; lineageId: number; generation: number; genome: number[] }[];
}

const zeros = (): Genome => [0, 0, 0, 0, 0, 0, 0, 0];
const isHeritable = (agent: Agent): boolean => agent.species === 'forager' && agent.controller === 'heritable-forager';

function lineageOf(agent: Agent): number {
  if (!Number.isSafeInteger(agent.lineageId) || agent.lineageId === undefined || agent.lineageId < 1) {
    throw new Error(`Heritable agent ${agent.id} has an invalid lineage identifier.`);
  }
  return agent.lineageId;
}

/** One compact record per founder. No dead-agent records, ancestry trees, or historical genomes are retained. */
export class GeneticsTracker {
  private readonly records = new Map<number, LineageRecord>();
  private births = 0;
  private deaths = 0;
  private mutated = 0;
  private maximumGeneration = 0;

  /** Restore cumulative observations, including records whose entire lineage died. */
  static fromState(state: GeneticsState): GeneticsTracker {
    const tracker = new GeneticsTracker();
    for (const record of state.lineages) tracker.records.set(record.lineageId, structuredClone(record));
    tracker.births = state.final.heritableBirths;
    tracker.deaths = state.final.heritableDeaths;
    tracker.mutated = state.final.mutatedOffspring;
    tracker.maximumGeneration = state.final.maxGeneration;
    return tracker;
  }

  /** Call once for each founder or offspring, before inserting it into the living population. */
  onBirth(agent: Agent, parent?: Agent, introductionTick?: number): void {
    if (!isHeritable(agent)) return;
    const lineageId = lineageOf(agent);
    const genome = validateGenome(agent.traits.genome);
    if (!parent) {
      if (agent.parentId !== null || agent.generation !== 0 || lineageId !== agent.id || this.records.has(lineageId)) {
        throw new Error('Heritable founder must have its own unique lineage, generation zero, and no parent.');
      }
      this.records.set(lineageId, { lineageId, founderId: agent.id, births: 0, deaths: 0, living: 1, maxGeneration: 0, extinctAtTick: null,
        ...(introductionTick === undefined ? {} : { introduced: { tick: introductionTick, genome: [...genome] } }) });
      return;
    }
    if (!isHeritable(parent) || lineageOf(parent) !== lineageId || agent.parentId !== parent.id || agent.generation !== parent.generation + 1) {
      throw new Error('Heritable offspring must preserve its parent identity and lineage and increment generation.');
    }
    const record = this.records.get(lineageId);
    if (!record) throw new Error(`Unknown founder lineage ${lineageId}.`);
    const parentGenome = validateGenome(parent.traits.genome);
    this.births++;
    if (genome.some((gene, index) => gene !== parentGenome[index])) this.mutated++;
    this.maximumGeneration = Math.max(this.maximumGeneration, agent.generation);
    record.births++;
    record.living++;
    record.maxGeneration = Math.max(record.maxGeneration, agent.generation);
    record.extinctAtTick = null;
  }

  hasLineage(id: number): boolean { return this.records.has(id); }

  /** Return true at the death that ends a lineage. Call once when an agent leaves the living population. */
  onDeath(agent: Agent, tick: number): boolean {
    if (!isHeritable(agent)) return false;
    const record = this.records.get(lineageOf(agent));
    if (!record || record.living < 1) throw new Error(`Cannot remove agent ${agent.id} from an empty or unknown lineage.`);
    this.deaths++;
    record.deaths++;
    record.living--;
    if (record.living === 0) record.extinctAtTick = tick;
    return record.living === 0;
  }

  /** Welford population variance (divide by N), in stable living-agent order.
   * Diversity is the arithmetic mean of the eight normalized per-gene variances.
   * It measures marginal spread, not linkage, behavioral distance, or adaptation.
   */
  metrics(agents: readonly Agent[], tick: number, dt: number): GeneticsMetrics {
    const means = zeros(), sumsOfSquares = zeros();
    const living = new Set<number>();
    let population = 0, meanGeneration = 0;
    for (const agent of agents) {
      if (!isHeritable(agent)) continue;
      const genome = validateGenome(agent.traits.genome);
      living.add(lineageOf(agent));
      population++;
      meanGeneration += (agent.generation - meanGeneration) / population;
      for (let index = 0; index < means.length; index++) {
        const delta = genome[index] - means[index];
        means[index] += delta / population;
        sumsOfSquares[index] += delta * (genome[index] - means[index]);
      }
    }
    const variances = sumsOfSquares.map(sum => population ? Math.max(0, sum / population) : 0) as Genome;
    return {
      tick, time: tick * dt, population, meanGenes: means, geneVariances: variances,
      diversity: variances.reduce((sum, variance) => sum + variance, 0) / variances.length,
      livingLineages: living.size, extinctLineages: this.records.size - living.size,
      maxGeneration: this.maximumGeneration, meanGeneration,
      heritableBirths: this.births, mutatedOffspring: this.mutated, heritableDeaths: this.deaths,
    };
  }

  lineages(): LineageRecord[] {
    return [...this.records.values()].sort((a, b) => a.founderId - b.founderId).map(record => ({ ...record,
      ...(record.introduced ? { introduced: { ...record.introduced, genome: [...record.introduced.genome] } } : {}) }));
  }
}
