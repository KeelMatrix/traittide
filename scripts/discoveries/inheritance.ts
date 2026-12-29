import { strict as assert } from 'node:assert';
import { isDeepStrictEqual } from 'node:util';
import { heritableForager } from '../../src/agents/HeritableForager';
import { Random } from '../../src/engine/Random';
import { Simulation } from '../../src/engine/Simulation';
import { GENE_DEFINITIONS } from '../../src/evolution/Genome';
import { DEFAULT_GENETICS_PARAMETERS } from '../../src/evolution/HereditaryGenetics';
import { presetConfig } from '../../src/experiments/config';
import { naturalConfigurations, prepareNaturalCondition } from '../../src/experiments/NaturalSelection';

const genes = GENE_DEFINITIONS.map(g => g.name);
const avoidance = genes.indexOf('threatAvoidance'), distance = genes.indexOf('threatDistance');

function recipe(seed: number) {
  const config = presetConfig('balanced', seed);
  config.world = { width: 480, height: 300, obstacles: 3 };
  Object.assign(config.agents, { population: 16, hunterRatio: 0, randomRatio: 0, cooperativeRatio: 0,
    reproductionThreshold: 100, metabolism: 2.2 });
  config.resources = { count: 18, regeneration: 1, capacity: 60 };
  Object.assign(config.simulation, { fixedDeltaTime: .1, maxPopulation: 80, sampleInterval: 100 });
  config.controllers.forager = { id: 'heritable-forager', parameters: { ...DEFAULT_GENETICS_PARAMETERS } };
  return config;
}

// Ask the real controller twice per gene about each detached opening observation.
// Only one gene varies. Neither hypothetical action nor its RNG enters the run.
function probe(sim: Simulation) {
  let observations = 0, withThreat = 0, avoidanceChanges = 0, distanceChanges = 0;
  for (const agent of sim.agents) {
    if (agent.species !== 'forager') continue;
    observations++;
    const observation = sim.observe(agent);
    if (observation.threats.length) withThreat++;
    function action(index: number, value: number) {
      const genome = [...agent.traits.genome!];
      genome[index] = value;
      const self = { ...observation.self, traits: { ...observation.self.traits, genome } };
      const random = new Random(sim.random.state);
      const decision = heritableForager.decide({ ...observation, self }, { random: random.next, parameters: {} });
      return { decision, state: random.state };
    }
    if (!isDeepStrictEqual(action(avoidance, 0), action(avoidance, 1))) avoidanceChanges++;
    if (!isDeepStrictEqual(action(distance, 0), action(distance, 1))) distanceChanges++;
  }
  return { observations, withThreat, avoidanceChanges, distanceChanges };
}

function census(sim: Simulation, clonal: boolean) {
  sim.step(600);
  const { initial, final, founders, lineages } = sim.geneticsState()!;
  const { population, livingLineages, heritableBirths: births, mutatedOffspring } = final;
  const counts = { population, livingLineages, births, mutatedOffspring };
  if (!population) return { ...counts, change: null, largest: null };
  const families = founders.map(f => ({
    genome: f.genome, living: lineages.find(l => l.lineageId === f.lineageId)!.living,
  }));
  if (clonal) {
    // Independent reconstruction using only the original genomes and family sizes.
    for (const i of genes.keys()) {
      const total = families.reduce((sum, f) => sum + f.genome[i] * f.living, 0);
      assert(Math.abs(total / population - final.meanGenes[i]) < 1e-12);
    }
  }
  const change = final.meanGenes.map((mean, i) => mean - initial.meanGenes[i]);
  const maximum = Math.max(...change.map(Math.abs));
  const leaders = genes.filter((_, i) => Math.abs(change[i]) === maximum);
  // Worked example for the first threat-gene leader in the replication panel.
  const example = clonal && sim.config.seed === 42
    ? families.map(f => ({ threatDistance: f.genome[distance], living: f.living })) : undefined;
  return { ...counts, change, largest: leaders.length === 1 ? leaders[0] : null, example };
}

function pair(seed: number) {
  const config = recipe(seed);
  const [on, off] = naturalConfigurations(config, true);
  const mutation = prepareNaturalCondition(on);
  const clonal = prepareNaturalCondition(off, mutation.initial);
  const withoutHunters = probe(clonal.simulation);
  config.agents.hunterRatio = .125;
  const withHunters = probe(new Simulation(config));
  return { seed, withoutHunters, withHunters, clonal: census(clonal.simulation, true),
    mutation: census(mutation.simulation, false) };
}

type Row = ReturnType<typeof pair>;
function summarize(rows: Row[], arm: 'clonal' | 'mutation') {
  const living = rows.map(r => r[arm]).filter(r => r.change !== null);
  const leaders = genes.map(gene => living.filter(r => r.largest === gene).length);
  return { runs: rows.length, extinct: rows.length - living.length,
    ties: living.filter(r => !r.largest).length, leaders,
    threatLeads: leaders[avoidance] + leaders[distance] };
}

export function inheritance() {
  const rows = Array.from({ length: 96 }, (_, i) => pair(i + 1));
  const panel = (sample: Row[]) => ({ clonal: summarize(sample, 'clonal'), mutation: summarize(sample, 'mutation') });
  const probes = (key: 'withoutHunters' | 'withHunters') => rows.reduce((sum, row) => {
    const counts = row[key];
    for (const k of Object.keys(counts) as (keyof typeof counts)[]) sum[k] += counts[k];
    return sum;
  }, { observations: 0, withThreat: 0, avoidanceChanges: 0, distanceChanges: 0 });
  return { genes, pilot: panel(rows.slice(0, 32)), replication: panel(rows.slice(32)),
    withoutHunters: probes('withoutHunters'), withHunters: probes('withHunters'), rows };
}
