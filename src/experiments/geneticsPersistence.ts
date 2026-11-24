import type { GeneticsMetrics, GeneticsState, LineageRecord } from '../analytics/Genetics';
import { Random } from '../engine/Random';
import type { ExperimentConfig, ExternalCommand, Metrics } from '../engine/types';
import { validateGenome, type Genome } from '../evolution/Genome';
import { founderGenome, geneticsSeed, validateGeneticsParameters } from '../evolution/HereditaryGenetics';
import { MAX_INTRODUCTIONS } from '../engine/HabitatEdit';

const METRIC_FIELDS = ['tick', 'time', 'population', 'meanGenes', 'geneVariances', 'diversity', 'livingLineages', 'extinctLineages', 'maxGeneration', 'meanGeneration', 'heritableBirths', 'mutatedOffspring', 'heritableDeaths'];
function fail(message: string): never { throw new Error(`Invalid genetics state: ${message}`); }
function record(input: unknown, fields: readonly string[], label: string): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(`${label} must be an object.`);
  const value = input as Record<string, unknown>;
  if (Object.keys(value).length !== fields.length || Object.keys(value).some(key => !fields.includes(key))) fail(`${label} fields are invalid.`);
  return value;
}
function number(value: unknown, label: string, max = Number.MAX_SAFE_INTEGER, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max || (integer && !Number.isSafeInteger(value))) fail(`${label} must be a finite ${integer ? 'integer' : 'number'} from 0 to ${max}.`);
  return value;
}
function count(value: unknown, label: string, max = Number.MAX_SAFE_INTEGER): number { return number(value, label, max, true); }
function id(value: unknown, label: string, max: number): number {
  const clean = count(value, label, max);
  if (clean === 0) fail(`${label} must be positive.`);
  return clean;
}
function array(value: unknown, label: string, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) fail(`${label} must be an array with at most ${max} entries.`);
  return value;
}
function equal(a: number, b: number, label: string): void {
  if (Math.abs(a - b) > 1e-11 * Math.max(1, Math.abs(a), Math.abs(b))) fail(`${label} is inconsistent.`);
}
function metrics(input: unknown, config: ExperimentConfig, endTick: number, founderCount: number): GeneticsMetrics {
  const value = record(input, METRIC_FIELDS, 'metrics');
  const result: GeneticsMetrics = {
    tick: count(value.tick, 'tick', endTick), time: number(value.time, 'time'),
    population: count(value.population, 'population', config.simulation.maxPopulation),
    meanGenes: validateGenome(value.meanGenes), geneVariances: validateGenome(value.geneVariances),
    diversity: number(value.diversity, 'diversity', 0.25 + 1e-12),
    livingLineages: count(value.livingLineages, 'living lineages', founderCount), extinctLineages: count(value.extinctLineages, 'extinct lineages', founderCount),
    maxGeneration: count(value.maxGeneration, 'maximum generation'), meanGeneration: number(value.meanGeneration, 'mean generation'),
    heritableBirths: count(value.heritableBirths, 'births'), mutatedOffspring: count(value.mutatedOffspring, 'mutated offspring'), heritableDeaths: count(value.heritableDeaths, 'deaths'),
  };
  equal(result.time, result.tick * config.simulation.fixedDeltaTime, 'metric time');
  if (result.geneVariances.some(variance => variance > 0.25 + 1e-12)) fail('gene variance exceeds the normalized population bound.');
  equal(result.diversity, result.geneVariances.reduce((sum, variance) => sum + variance, 0) / 8, 'diversity');
  if (result.livingLineages + result.extinctLineages !== founderCount || result.livingLineages > result.population || (result.population > 0 && result.livingLineages === 0)) fail('lineage counts are inconsistent.');
  if (founderCount + result.heritableBirths - result.heritableDeaths !== result.population) fail('population conservation is inconsistent.');
  if (result.mutatedOffspring > result.heritableBirths || result.maxGeneration > result.heritableBirths || result.meanGeneration > result.maxGeneration || (result.heritableBirths > 0 && result.maxGeneration === 0)) fail('generation or mutation totals are inconsistent.');
  if (result.population === 0 && (result.meanGeneration !== 0 || result.meanGenes.some(gene => gene !== 0) || result.geneVariances.some(variance => variance !== 0))) fail('empty populations must have zero gene and mean generation metrics.');
  return result;
}

/** Validate exported measurements without replaying the ecosystem or retaining dead-agent graphs. */
export function validateGeneticsState(input: unknown, config: ExperimentConfig, endTick: number, summary: Metrics): GeneticsState {
  const value = record(input, ['version', 'parameters', 'seed', 'initialRandomState', 'postFounderRandomState', 'randomState', 'initial', 'final', 'history', 'lineages', 'founders', 'livingAgents'], 'state');
  if (value.version !== 1) fail('unsupported version; expected 1.');
  const parameters = validateGeneticsParameters(value.parameters), expectedParameters = validateGeneticsParameters(config.controllers.forager.parameters);
  for (const key of ['founderSpread', 'mutationRate', 'mutationMagnitude'] as const) if (parameters[key] !== expectedParameters[key]) fail(`parameter ${key} differs from configuration.`);
  const seed = count(value.seed, 'seed', 0xffffffff), initialRandomState = count(value.initialRandomState, 'initial RNG state', 0xffffffff);
  const postFounderRandomState = count(value.postFounderRandomState, 'post-founder RNG state', 0xffffffff), randomState = count(value.randomState, 'RNG state', 0xffffffff);
  if (seed !== geneticsSeed(config.seed) || initialRandomState !== seed) fail('genetics seed or initial RNG state is inconsistent.');
  const settings = config.agents;
  const founderCount = settings.population - Math.floor(settings.population * settings.hunterRatio) - Math.floor(settings.population * settings.cooperativeRatio) - Math.floor(settings.population * settings.randomRatio);
  const introductions = count(summary.counters.introductions ?? 0, 'introductions', MAX_INTRODUCTIONS);
  const maxId = settings.population + summary.births + introductions;
  const lineagesInput = array(value.lineages, 'lineages', founderCount + introductions);
  const introducedTicks = lineagesInput.slice(founderCount).map(entry => {
    if (!entry || typeof entry !== 'object' || !('introduced' in entry)) fail('additional roots need an introduction record.');
    return count(record(entry.introduced, ['tick', 'genome'], 'introduction').tick, 'introduction tick', endTick);
  });
  if (introducedTicks.some((tick, index) => index > 0 && tick < introducedTicks[index - 1])) fail('introduction ticks must be ordered.');
  const rootCount = founderCount + introducedTicks.length;
  if (lineagesInput.length !== rootCount) fail('lineages must include all initial founders.');
  const initial = metrics(value.initial, config, endTick, founderCount), final = metrics(value.final, config, endTick, rootCount);
  if (initial.tick !== 0 || initial.population !== founderCount || initial.livingLineages !== founderCount || initial.extinctLineages !== 0 || initial.heritableBirths !== 0 || initial.heritableDeaths !== 0 || initial.maxGeneration !== 0 || initial.mutatedOffspring !== 0 || initial.meanGeneration !== 0) fail('initial metrics must describe founders at tick zero.');
  if (final.tick !== endTick || final.population !== summary.species.forager || final.heritableBirths > summary.births || final.heritableDeaths > summary.deaths) fail('final metrics disagree with the ecological summary.');
  const historyInput = array(value.history, 'history', config.simulation.historyLimit);
  const expectedSamples = Math.min(Math.floor(endTick / config.simulation.sampleInterval) + 1, config.simulation.historyLimit);
  if (historyInput.length !== expectedSamples) fail('history sample count is inconsistent.');
  let previous = initial;
  let sampledIntroductions = 0;
  const history = historyInput.map((entry, index) => {
    const expectedTick = (Math.floor(endTick / config.simulation.sampleInterval) - expectedSamples + 1 + index) * config.simulation.sampleInterval;
    // Sampling ends a tick. An external edit stamped with that tick occurs afterwards.
    while (sampledIntroductions < introducedTicks.length && introducedTicks[sampledIntroductions] < expectedTick) sampledIntroductions++;
    const item = metrics(entry, config, endTick, founderCount + sampledIntroductions);
    if (item.tick !== expectedTick) fail('history samples must follow the configured sampling interval.');
    for (const key of ['heritableBirths', 'heritableDeaths', 'mutatedOffspring', 'maxGeneration', 'extinctLineages'] as const) {
      if (item[key] < previous[key] || item[key] > final[key]) fail(`history ${key} must be monotone and bounded by final measurements.`);
    }
    previous = item;
    return item;
  });
  const foundersInput = array(value.founders, 'founders', founderCount);
  if (foundersInput.length !== founderCount) fail('founder count differs from initial population allocation.');
  const random = new Random(seed);
  const founders = foundersInput.map((entry, index) => {
    const row = record(entry, ['agentId', 'lineageId', 'genome'], 'founder');
    const agentId = id(row.agentId, 'founder ID', settings.population), lineageId = id(row.lineageId, 'founder lineage', settings.population);
    if (agentId !== index + 1 || lineageId !== agentId) fail('founder identities must follow initial forager spawn order.');
    const genome = validateGenome(row.genome), expected = founderGenome(random, parameters.founderSpread);
    if (genome.some((gene, geneIndex) => gene !== expected[geneIndex])) fail('founder genome does not match the seeded distribution.');
    return { agentId, lineageId, genome };
  });
  if (postFounderRandomState !== random.state) fail('post-founder RNG state does not match founder initialization.');
  const inactiveMutation = parameters.mutationRate === 0 || parameters.mutationMagnitude === 0 || final.heritableBirths === 0;
  if (inactiveMutation && final.mutatedOffspring !== 0) fail('inactive mutation must preserve the mutation counter.');
  const rootGenomes = new Map(founders.map(founder => [founder.lineageId, founder.genome]));
  let previousRoot = 0;
  const lineages: LineageRecord[] = lineagesInput.map((entry, index) => {
    const extra = index >= founderCount;
    const row = record(entry, ['lineageId', 'founderId', 'births', 'deaths', 'living', 'maxGeneration', 'extinctAtTick', ...(extra ? ['introduced'] : [])], 'lineage');
    const lineage: LineageRecord = {
      lineageId: id(row.lineageId, 'lineage ID', maxId), founderId: id(row.founderId, 'lineage founder ID', maxId),
      births: count(row.births, 'lineage births', final.heritableBirths), deaths: count(row.deaths, 'lineage deaths', final.heritableDeaths),
      living: count(row.living, 'lineage living members', final.population), maxGeneration: count(row.maxGeneration, 'lineage maximum generation', final.maxGeneration),
      extinctAtTick: row.extinctAtTick === null ? null : count(row.extinctAtTick, 'extinction tick', endTick),
    };
    if (lineage.lineageId <= previousRoot || lineage.founderId !== lineage.lineageId || (extra ? lineage.lineageId <= settings.population : lineage.lineageId !== index + 1)) fail('lineage identities are duplicated or inconsistent.');
    previousRoot = lineage.lineageId;
    if (extra) {
      const origin = record(row.introduced, ['tick', 'genome'], 'introduction');
      const tick = introducedTicks[index - founderCount], genome = validateGenome(origin.genome);
      if (lineage.extinctAtTick !== null && lineage.extinctAtTick <= tick) fail('lineage extinct before its introduction.');
      if (inactiveMutation) {
        const expected = founderGenome(random, parameters.founderSpread);
        if (genome.some((gene, i) => gene !== expected[i])) fail('introduced genome differs from the genetics stream.');
      }
      lineage.introduced = { tick, genome };
      rootGenomes.set(lineage.lineageId, genome);
    }
    if (1 + lineage.births - lineage.deaths !== lineage.living || lineage.maxGeneration > lineage.births || (lineage.births > 0 && lineage.maxGeneration === 0)) fail('lineage population conservation is inconsistent.');
    if ((lineage.living === 0) !== (lineage.extinctAtTick !== null) || lineage.extinctAtTick === 0) fail('lineage extinction status is inconsistent.');
    return lineage;
  });
  if (inactiveMutation && randomState !== random.state) fail('inactive mutation RNG differs from the founder and introduction stream.');
  const byLineage = new Map(lineages.map(row => [row.lineageId, row]));
  let previousAgentId = 0;
  const livingAgents = array(value.livingAgents, 'living agents', config.simulation.maxPopulation).map(entry => {
    const row = record(entry, ['agentId', 'parentId', 'lineageId', 'generation', 'genome'], 'living agent');
    const agentId = id(row.agentId, 'agent ID', maxId), lineageId = id(row.lineageId, 'agent lineage ID', maxId), generation = count(row.generation, 'generation', final.maxGeneration);
    const parentId = row.parentId === null ? null : id(row.parentId, 'parent ID', maxId), genome = validateGenome(row.genome);
    if (agentId <= previousAgentId) fail('living agent identities must be unique and ordered.');
    previousAgentId = agentId;
    if (generation === 0 ? parentId !== null || agentId !== lineageId : parentId === null || parentId >= agentId || parentId < lineageId || agentId <= settings.population) fail('parent identity or generation is inconsistent.');
    if ((generation === 1 && parentId !== lineageId) || (generation > 1 && parentId! <= settings.population)) fail('parent identity does not match founder generation.');
    const lineage = byLineage.get(lineageId), rootGenome = rootGenomes.get(lineageId);
    if (!lineage || !rootGenome || generation > lineage.maxGeneration || (generation > 0 && byLineage.has(agentId))) fail('agent identity or generation disagrees with its lineage.');
    if ((generation === 0 || parameters.mutationRate === 0 || parameters.mutationMagnitude === 0) && genome.some((gene, index) => gene !== rootGenome[index])) fail('unmutated inherited genome differs from its founder.');
    return { agentId, parentId, lineageId, generation, genome };
  });
  const livingById = new Map(livingAgents.map(agent => [agent.agentId, agent]));
  const lineageCounts = new Map<number, number>();
  for (const agent of livingAgents) {
    lineageCounts.set(agent.lineageId, (lineageCounts.get(agent.lineageId) ?? 0) + 1);
    const parent = agent.parentId === null ? undefined : livingById.get(agent.parentId);
    if (parent && (parent.lineageId !== agent.lineageId || agent.generation !== parent.generation + 1)) fail('living parent-child ancestry is inconsistent.');
  }
  if (livingAgents.length !== final.population || lineageCounts.size !== final.livingLineages) fail('living agent totals disagree with final metrics.');
  for (const lineage of lineages) if ((lineageCounts.get(lineage.lineageId) ?? 0) !== lineage.living) fail('lineage living membership is inconsistent.');
  if (lineages.reduce((sum, lineage) => sum + lineage.births, 0) !== final.heritableBirths || lineages.reduce((sum, lineage) => sum + lineage.deaths, 0) !== final.heritableDeaths || Math.max(0, ...lineages.map(lineage => lineage.maxGeneration)) !== final.maxGeneration) fail('lineage cumulative totals disagree with final metrics.');
  validateDistribution(founders.map(founder => ({ genome: founder.genome, generation: 0 })), initial);
  validateDistribution(livingAgents, final);
  for (const item of history) {
    if (item.tick === 0) compareMetrics(item, initial);
    if (item.tick === endTick && introducedTicks.at(-1) !== endTick) compareMetrics(item, final);
  }
  return { version: 1, parameters, seed, initialRandomState, postFounderRandomState, randomState, initial, final, history, lineages, founders, livingAgents };
}

function validateDistribution(agents: { genome: number[]; generation: number }[], metrics: GeneticsMetrics): void {
  const means = Array(8).fill(0) as Genome, squared = Array(8).fill(0) as Genome;
  let meanGeneration = 0;
  agents.forEach((agent, index) => {
    const count = index + 1;
    meanGeneration += (agent.generation - meanGeneration) / count;
    for (let gene = 0; gene < 8; gene++) {
      const delta = agent.genome[gene] - means[gene];
      means[gene] += delta / count;
      squared[gene] += delta * (agent.genome[gene] - means[gene]);
    }
  });
  for (let gene = 0; gene < 8; gene++) {
    equal(metrics.meanGenes[gene], means[gene], 'gene mean');
    equal(metrics.geneVariances[gene], agents.length ? Math.max(0, squared[gene] / agents.length) : 0, 'gene variance');
  }
  equal(metrics.meanGeneration, meanGeneration, 'mean generation');
}
function compareMetrics(first: GeneticsMetrics, second: GeneticsMetrics): void {
  for (const key of ['tick', 'time', 'population', 'diversity', 'livingLineages', 'extinctLineages', 'maxGeneration', 'meanGeneration', 'heritableBirths', 'mutatedOffspring', 'heritableDeaths'] as const) equal(first[key], second[key], `history ${key}`);
  first.meanGenes.forEach((gene, index) => equal(gene, second.meanGenes[index], 'history gene mean'));
  first.geneVariances.forEach((variance, index) => equal(variance, second.geneVariances[index], 'history gene variance'));
}

export function validateIntroductionEvidence(state: GeneticsState | undefined, commands: readonly ExternalCommand[]): void {
  if (!state) return;
  const roots = state.lineages.filter(record => record.introduced !== undefined);
  let index = 0;
  for (const command of commands) {
    if (command.type !== 'habitat' || command.values.tool !== 'introduce' || command.values.species !== 'forager') continue;
    for (let i = 0; i < command.values.cells.length; i++) {
      if (roots[index++]?.introduced?.tick !== command.tick) fail('introduced lineage differs from logged forager introduction.');
    }
  }
  if (index !== roots.length) fail('introduced lineages lack matching commands.');
}
