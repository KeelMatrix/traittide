import { environmentAtTick, environmentTransition } from '../engine/Environment';
import { SPECIES, type Agent, type Counters, type ExperimentConfig, type ExternalCommand } from '../engine/types';
import type { GeneticsState } from './Genetics';
import { CENSUS_INTERVAL, MAX_CREATURE_TRACKS, MAX_FAMILY_TRACKS, STORY_KINDS, STORY_REGIONS, TRACK_FACT_LIMIT, WORLD_FACT_LIMIT,
  belongs, familySizes, isLifeMilestone, qualifiesRedistribution, regionalCounts, type ChronicleState, type StoryFact } from './Chronicle';

interface Context {
  tick: number; config: ExperimentConfig; commands: ExternalCommand[]; counters: Counters; genetics?: GeneticsState | null;
}
function check(condition: unknown, label: string): asserts condition {
  if (!condition) throw new Error('Invalid world chronicle: ' + label + '.');
}
function fields(value: unknown, keys: string) {
  const names = keys.split(' ');
  check(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === names.length && names.every(k => Object.hasOwn(value, k)), 'unexpected or missing fields');
}
function integer(value: unknown, min: number, max: number): asserts value is number {
  check(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max, 'integer outside its range');
}
function boundedArray(value: unknown, max: number) {
  check(Array.isArray(value) && value.length <= max, 'array outside retention limit');
}

/** Bound every displayed and restored fact. Where independent state exists, cross-check
 * lineage, lifetime counts, interventions and exogenous schedules against that state.
 * Scientific verification of old measurements still requires an independent rerun. */
export function validateChronicle(input: unknown, ctx: Context, agents?: readonly Agent[]): void {
  const { tick, config, counters, commands } = ctx;
  const roots = new Map(ctx.genetics?.lineages.map(r => [r.lineageId, r]));
  const introduced = counters.introductions ?? 0;
  const maxId = config.agents.population + counters.births + introduced, cap = config.simulation.maxPopulation;
  const available = agents ? new Map(agents.map(a => [a.id, a])) : undefined;
  const state = input as ChronicleState;
  const seen = new Map<number, StoryFact>();
  const deaths = new Set<number>();
  const origins = new Set<number>();
  const identities = new Map<number, Extract<StoryFact, { agentId: number }>>();
  let retainedMutations = 0;
  const causes = { starvation: 0, predation: 0, 'old age': 0 };
  fields(input, agents ? 'nextId counts recent tracks living census scarcity' : 'nextId counts recent');
  fields(state.counts, STORY_KINDS.join(' '));
  for (const count of Object.values(state.counts)) integer(count, 0, Number.MAX_SAFE_INTEGER);
  integer(state.nextId, 1, Number.MAX_SAFE_INTEGER);
  check(state.nextId === 1 + Object.values(state.counts).reduce((sum, n) => sum + n, 0), 'fact sequence total');
  check(state.counts.founder === config.agents.population && state.counts.introduced === introduced &&
    state.counts.birth === counters.births && state.counts.death === counters.deaths &&
    state.counts.extinction === (ctx.genetics?.final.extinctLineages ?? 0) &&
    state.counts.intervention === commands.length && state.counts.feeding <= counters.feedingEvents &&
    state.counts.sharing <= counters.sharingEvents, 'aggregate counts disagree');
  const environment = environmentAtTick(config, tick);
  check(state.counts.redistribution <= 4 * Math.floor(tick / CENSUS_INTERVAL) &&
    state.counts.survival <= Math.floor(tick / CENSUS_INTERVAL) * cap &&
    state.counts.feeding <= tick * cap && state.counts.sharing <= tick * cap, 'impossible observation totals');
  const starts = environment.spellsStarted;
  const completedStages = environment.dryStage === 'onset' ? 1 : environment.dryStage === 'peak' ? 2 : environment.dryStage === 'recovery' ? 3 : 4;
  check(state.counts.phase === (environment.mode === 'seasonal' ? Math.floor(tick / CENSUS_INTERVAL) + 1 : 0) &&
    state.counts['dry-spell'] === starts * 4 - (4 - completedStages), 'environment boundary totals');
  const base = 'id tick kind', who = base + ' agentId species parentId lineageId generation x y';
  function fact(f: StoryFact) {
    check(f && typeof f === 'object' && STORY_KINDS.includes(f.kind), 'unknown fact');
    integer(f.id, 1, state.nextId - 1); integer(f.tick, 0, tick);
    const prior = seen.get(f.id);
    if (prior) {
      const left = f as unknown as Record<string, unknown>, right = prior as unknown as Record<string, unknown>;
      check(Object.keys(left).length === Object.keys(right).length && Object.keys(left).every(k => Object.hasOwn(right,k) && left[k] === right[k]), 'conflicting records for one fact');
      return;
    }
    seen.set(f.id, f);
    if ('agentId' in f) {
      integer(f.agentId, 1, maxId);
      check(SPECIES.includes(f.species) && Number.isFinite(f.x) && f.x >= 0 && f.x <= config.world.width &&
        Number.isFinite(f.y) && f.y >= 0 && f.y <= config.world.height, 'subject or location');
      integer(f.generation, 0, f.agentId - 1);
      if (f.parentId !== null) integer(f.parentId, 1, f.agentId - 1);
      check((f.generation === 0) === (f.parentId === null), 'parent generation');
      if (f.lineageId !== null) check(f.species === 'forager' && roots.has(f.lineageId) && f.lineageId <= f.agentId &&
        (f.generation !== 0 || f.lineageId === f.agentId), 'creature family');
      else check(f.species !== 'forager' || !ctx.genetics, 'missing hereditary family');
      const a = available?.get(f.agentId);
      if (a) check(f.species === a.species && f.lineageId === (a.lineageId ?? null) && f.generation === a.generation && f.parentId === a.parentId, 'identity differs from living subject');
      const known = identities.get(f.agentId);
      if (known) check(f.species === known.species && f.lineageId === known.lineageId && f.generation === known.generation && f.parentId === known.parentId, 'conflicting identity for a creature');
      else identities.set(f.agentId, f);
    }
    switch (f.kind) {
      case 'founder': case 'introduced': case 'birth':
        fields(f, f.kind === 'birth' ? who + ' changedGenes' : who);
        check(!origins.has(f.agentId), 'multiple origins for one creature');
        origins.add(f.agentId);
        if (f.kind === 'birth') {
          if (f.lineageId !== null) {
            integer(f.changedGenes, 0, 8);
            if (f.changedGenes > 0) retainedMutations++;
          } else check(f.changedGenes === null, 'unexpected genome comparison');
        }
        check(f.kind === 'founder' ? f.tick === 0 && f.agentId <= config.agents.population && f.generation === 0 :
          f.agentId > config.agents.population && (f.kind === 'birth' ? f.generation > 0 && f.tick > 0 : f.generation === 0), 'origin disagrees with initial cohort');
        break;
      case 'death':
        fields(f, who + ' cause');
        check(f.tick > 0 && Object.hasOwn(causes, f.cause) && !available?.has(f.agentId) && !deaths.has(f.agentId), 'death evidence');
        causes[f.cause]++;
        deaths.add(f.agentId);
        break;
      case 'feeding': case 'sharing':
        fields(f, who + ' count');
        integer(f.count, 1, f.tick);
        check(isLifeMilestone(f.count) && (f.kind === 'sharing' ? f.species === 'cooperator' : f.species !== 'hunter'), 'interaction milestone');
        break;
      case 'extinction':
        fields(f, base + ' lineageId');
        check(roots.get(f.lineageId)?.extinctAtTick === f.tick, 'extinction tick');
        break;
      case 'survival':
        fields(f, base + ' lineageId startTick before after');
        check(roots.has(f.lineageId) && f.startTick >= 0 && f.startTick + CENSUS_INTERVAL === f.tick &&
          environmentTransition(environmentAtTick(config, f.tick), f.tick) === 'recovery', 'family census interval');
        integer(f.before, 1, cap); integer(f.after, 1, cap);
        break;
      case 'phase': {
        fields(f, base + ' phase');
        const at = environmentAtTick(config, f.tick);
        check(at.mode === 'seasonal' && at.phase === f.phase && f.tick === at.phaseStartTick, 'phase boundary');
        break;
      }
      case 'dry-spell': {
        fields(f, base + ' stage region');
        const at = environmentAtTick(config, f.tick), boundary = environmentTransition(at, f.tick);
        const stage = boundary === 'dry-onset' ? 'onset' : boundary === 'dry-peak' ? 'peak' : boundary === 'dry-end' ? 'end' : boundary === 'recovery' ? 'recovery' : null;
        check(stage !== null && stage === f.stage && f.region === at.lastRegion, 'dry spell boundary or region');
        break;
      }
      case 'redistribution':
        fields(f, base + ' region startTick before totalBefore after totalAfter');
        integer(f.totalBefore, 1, cap); integer(f.totalAfter, 1, cap);
        integer(f.before, 0, f.totalBefore); integer(f.after, 0, f.totalAfter);
        check(STORY_REGIONS.includes(f.region) && f.startTick >= 0 && f.tick % CENSUS_INTERVAL === 0 && f.tick - f.startTick === CENSUS_INTERVAL &&
          qualifiesRedistribution(f.before, f.totalBefore, f.after, f.totalAfter), 'regional census measurement');
        break;
      case 'intervention': {
        fields(f, base + ' commandIndex tool cells');
        integer(f.commandIndex, 0, commands.length - 1);
        const c = commands[f.commandIndex];
        check(c.tick === f.tick && (c.type === 'habitat' ? f.tool === c.values.tool && f.cells === c.values.cells.length :
          f.tool === 'environment' && f.cells === 0), 'intervention differs from command');
        break;
      }
    }
  }
  function timeline(facts: StoryFact[], limit: number) {
    boundedArray(facts, limit);
    let id = 0, lastTick = 0;
    for (const f of facts) {
      fact(f);
      check(f.id > id && f.tick >= lastTick, 'fact timeline order');
      id = f.id; lastTick = f.tick;
    }
  }
  timeline(state.recent, WORLD_FACT_LIMIT);
  const expectedLength = Math.min(state.nextId - 1, WORLD_FACT_LIMIT);
  check(state.recent.length === expectedLength && state.recent.every((f,i) => f.id === state.nextId - expectedLength + i), 'world history suffix');
  if (agents) {
    boundedArray(state.living, cap);
    let feedings = 0, shares = 0;
    check(state.living.length === agents.length, 'living history count');
    for (const [i,life] of state.living.entries()) {
      fields(life, 'origin feedings shares');
      fact(life.origin);
      check(['founder','introduced','birth'].includes(life.origin.kind) && life.origin.agentId === agents[i].id, 'living history identity');
      integer(life.feedings, 0, tick - life.origin.tick); integer(life.shares, 0, tick - life.origin.tick);
      feedings += life.feedings; shares += life.shares;
    }
    check(feedings <= counters.feedingEvents && shares <= counters.sharingEvents, 'living interaction totals');
    boundedArray(state.tracks, MAX_CREATURE_TRACKS + MAX_FAMILY_TRACKS);
    const tracked = new Set<string>();
    let creatures = 0, families = 0;
    for (const t of state.tracks) {
      fields(t, 'kind id sinceTick pruned facts');
      integer(t.id, 1, maxId); integer(t.sinceTick, 0, tick); integer(t.pruned, 0, state.nextId - 1);
      check(!tracked.has(t.kind + t.id), 'duplicate track');
      tracked.add(t.kind + t.id);
      if (t.kind === 'creature') creatures++;
      else { check(t.kind === 'family' && roots.has(t.id), 'unknown family track'); families++; }
      timeline(t.facts, TRACK_FACT_LIMIT);
      check(t.facts.every(f => belongs(f, t.kind, t.id)), 'unrelated tracked fact');
      const expected = state.recent.filter(f => f.tick > t.sinceTick && belongs(f, t.kind, t.id)).slice(-TRACK_FACT_LIMIT);
      const suffix = t.facts.slice(t.facts.length - expected.length);
      check(expected.length <= t.facts.length && expected.every((f,i) => f.id === suffix[i].id), 'track omits a subscribed fact');
    }
    check(creatures <= MAX_CREATURE_TRACKS && families <= MAX_FAMILY_TRACKS, 'track limit');
    fields(state.census, 'tick counts');
    check(state.census.tick === tick - tick % CENSUS_INTERVAL && Array.isArray(state.census.counts) && state.census.counts.length === 4, 'regional census');
    for (const n of state.census.counts) integer(n, 0, cap);
    check(state.census.counts.reduce((sum,n) => sum + n, 0) <= cap, 'census population');
    if (environment.phase === 'scarcity') {
      check(state.scarcity !== null, 'missing scarcity census');
      fields(state.scarcity, 'tick families');
      check(state.scarcity.tick === environment.phaseStartTick, 'scarcity census tick');
      boundedArray(state.scarcity.families, Math.min(cap, roots.size));
      const ids = new Set<number>();
      let population = 0;
      for (const pair of state.scarcity.families) {
        check(Array.isArray(pair) && pair.length === 2 && roots.has(pair[0]) && !ids.has(pair[0]), 'scarcity census lineage');
        integer(pair[1], 1, cap); ids.add(pair[0]); population += pair[1];
      }
      check(population <= cap, 'scarcity census population');
    } else check(state.scarcity === null, 'unseasonal scarcity census');
    if (state.census.tick === tick) {
      // The tick-end census precedes any editor introductions on the paused boundary.
      const atCensus = agents.filter((_, i) => {
        const origin = state.living[i].origin;
        return origin.kind !== 'introduced' || origin.tick < tick;
      });
      const counts = regionalCounts(atCensus, config.world.width, config.world.height);
      check(counts.every((n,i) => n === state.census.counts[i]), 'census disagrees with observed positions');
      if (state.scarcity?.tick === tick) {
        const families = [...familySizes(atCensus)];
        check(families.length === state.scarcity.families.length && families.every(([id,n],i) =>
          state.scarcity!.families[i][0] === id && state.scarcity!.families[i][1] === n), 'starting family census disagrees with observed members');
      }
    }
  }
  const retained = new Map<string, number>();
  for (const f of seen.values()) retained.set(f.kind, (retained.get(f.kind) ?? 0) + 1);
  for (const kind of STORY_KINDS) check((retained.get(kind) ?? 0) <= state.counts[kind], 'retained count exceeds total');
  check(retainedMutations <= (ctx.genetics?.final.mutatedOffspring ?? 0), 'retained mutations exceed measured total');
  check(causes.starvation <= counters.starvation && causes.predation <= counters.predation && causes['old age'] <= counters.oldAge, 'retained cause totals');
}
