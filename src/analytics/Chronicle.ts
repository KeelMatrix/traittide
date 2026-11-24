import { REGIONS, environmentTransition, regionAt, type EnvironmentReading, type Region } from '../engine/Environment';
import type { HabitatTool } from '../engine/HabitatEdit';
import type { Agent, ExternalCommand, Species, Vec2 } from '../engine/types';

export const WORLD_FACT_LIMIT = 128;
export const TRACK_FACT_LIMIT = 32;
export const MAX_CREATURE_TRACKS = 9;
export const MAX_FAMILY_TRACKS = 5;
export const CENSUS_INTERVAL = 120;
export const STORY_REGIONS = REGIONS;
export const STORY_KINDS = ['founder', 'introduced', 'birth', 'feeding', 'sharing', 'death', 'extinction', 'survival',
  'phase', 'dry-spell', 'redistribution', 'intervention'] as const;
export type StoryKind = typeof STORY_KINDS[number];
export type DeathCause = 'starvation' | 'predation' | 'old age';

interface Stamped { id: number; tick: number }
interface Participant extends Vec2 {
  agentId: number; species: Species; parentId: number | null; lineageId: number | null; generation: number;
}
type Origin = Stamped & Participant & ({ kind: 'founder' | 'introduced' } | { kind: 'birth'; changedGenes: number | null });
export type StoryFact = Origin | Stamped & (
  | Participant & { kind: 'death'; cause: DeathCause }
  | Participant & { kind: 'feeding' | 'sharing'; count: number }
  | { kind: 'extinction'; lineageId: number }
  | { kind: 'survival'; lineageId: number; startTick: number; before: number; after: number }
  | { kind: 'phase'; phase: 'growth' | 'scarcity' | 'recovery' }
  | { kind: 'dry-spell'; stage: 'onset' | 'peak' | 'recovery' | 'end'; region: Region }
  | { kind: 'redistribution'; region: Region; startTick: number; before: number; totalBefore: number; after: number; totalAfter: number }
  | { kind: 'intervention'; commandIndex: number; tool: HabitatTool | 'environment'; cells: number }
);
type Unstamped<T> = T extends Stamped ? Omit<T, keyof Stamped> : never;
export interface StoryTrack {
  kind: 'creature' | 'family'; id: number; sinceTick: number; pruned: number; facts: StoryFact[];
}
export interface ChronicleEvidence {
  nextId: number; counts: Record<StoryKind, number>; recent: StoryFact[];
}
export interface ChronicleView extends ChronicleEvidence { tracks: StoryTrack[] }
interface LivingStory { origin: Origin; feedings: number; shares: number }
export interface ChronicleState extends ChronicleView {
  living: LivingStory[];
  census: { tick: number; counts: number[] };
  scarcity: { tick: number; families: [number, number][] } | null;
}

function participant(a: Agent): Participant {
  return { agentId: a.id, species: a.species, parentId: a.parentId, lineageId: a.lineageId ?? null,
    generation: a.generation, x: a.x, y: a.y };
}
export function belongs(f: StoryFact, kind: StoryTrack['kind'], id: number) {
  if (kind === 'family') return 'lineageId' in f && f.lineageId === id;
  return 'agentId' in f && (f.agentId === id || (f.kind === 'birth' && f.parentId === id));
}
function selectedFacts(view: ChronicleView, kind: StoryTrack['kind'], id: number) {
  const union = new Map<number, StoryFact>();
  for (const f of view.recent) if (belongs(f, kind, id)) union.set(f.id, f);
  for (const track of view.tracks) for (const f of track.facts) if (belongs(f, kind, id)) union.set(f.id, f);
  return [...union.values()].sort((a,b) => a.id - b.id);
}
export const storyForCreature = (view: ChronicleView, id: number) => selectedFacts(view, 'creature', id);
export const storyForFamily = (view: ChronicleView, id: number) => selectedFacts(view, 'family', id);

export function narrateFact(fact: StoryFact): string {
  switch (fact.kind) {
    case 'founder': return `Creature #${fact.agentId} was present when the world began.`;
    case 'introduced': return `Creature #${fact.agentId} entered through a habitat introduction.`;
    case 'birth': {
      const birth = `Creature #${fact.agentId} was born in generation ${fact.generation} to parent #${fact.parentId}.`;
      return fact.changedGenes === null ? birth : birth + ` Its genome differed from its parent's in ${fact.changedGenes} of eight parameters.`;
    }
    case 'feeding': return `Creature #${fact.agentId} reached ${fact.count} recorded feeding interaction${fact.count === 1 ? '' : 's'}.`;
    case 'sharing': return `Creature #${fact.agentId} reached ${fact.count} recorded energy transfer${fact.count === 1 ? '' : 's'} to nearby allies.`;
    case 'death': return `Creature #${fact.agentId} died of ${fact.cause}.`;
    case 'extinction': return `Family #${fact.lineageId} lost its last living member.`;
    case 'survival': return `Family #${fact.lineageId} had ${fact.before} living at the start of scarcity (tick ${fact.startTick}) and ${fact.after} at recovery.`;
    case 'phase': return `The ${fact.phase} phase began.`;
    case 'dry-spell': return ({ onset: 'A local dry spell began', peak: 'Dry pressure reached its peak', recovery: 'Resource regeneration began recovering', end: 'The dry spell ended' })[fact.stage] + ' in the ' + fact.region + '.';
    case 'redistribution': return `The ${fact.region} held ${fact.before} of ${fact.totalBefore} living creatures at tick ${fact.startTick} and ${fact.after} of ${fact.totalAfter} at tick ${fact.tick}.`;
    case 'intervention': return fact.tool === 'environment' ? 'The user changed base environmental settings.' :
      `The user applied the ${fact.tool.replaceAll('-', ' ')} tool to ${fact.cells} ${fact.cells === 1 ? 'cell' : 'cells'}.`;
  }
}

export function regionalCounts(agents: readonly Agent[], width: number, height: number) {
  const counts = [0, 0, 0, 0];
  for (const a of agents) counts[STORY_REGIONS.indexOf(regionAt(a, width, height))]++;
  return counts;
}
export function familySizes(agents: readonly Agent[]): Map<number, number> {
  const sizes = new Map<number, number>();
  for (const a of agents) if (a.lineageId !== undefined) sizes.set(a.lineageId, (sizes.get(a.lineageId) ?? 0) + 1);
  return sizes;
}
export function qualifiesRedistribution(before: number, totalBefore: number, after: number, totalAfter: number) {
  // Compare the two population shares exactly, including gains of precisely 15 points.
  return totalBefore > 0 && totalAfter > 0 && after >= before + 3 &&
    100 * (after * totalBefore - before * totalAfter) >= 15 * totalBefore * totalAfter;
}
export function isLifeMilestone(n: number): boolean {
  return n === 1 || n === 100 || (n > 0 && n % 1000 === 0);
}

/** Captures facts at the transaction that observes them. Personal tracking only subscribes
 * to emitted facts and never creates a fact, advances a counter, or draws randomness. */
export class Chronicle {
  private nextId = 1;
  private counts = Object.fromEntries(STORY_KINDS.map(k => [k, 0])) as ChronicleEvidence['counts'];
  private recent: StoryFact[] = [];
  private tracks: StoryTrack[] = [];
  private living = new Map<number, LivingStory>();
  private census: ChronicleState['census'] = { tick: 0, counts: [0, 0, 0, 0] };
  private scarcity: ChronicleState['scarcity'] = null;

  constructor(private width: number, private height: number, saved?: ChronicleState) {
    if (!saved) return;
    this.nextId = saved.nextId;
    this.counts = saved.counts;
    this.recent = saved.recent;
    this.tracks = saved.tracks;
    this.living = new Map(saved.living.map(life => [life.origin.agentId, life]));
    this.census = saved.census;
    this.scarcity = saved.scarcity;
  }
  evidence(): ChronicleEvidence { return structuredClone({ nextId: this.nextId, counts: this.counts, recent: this.recent }); }
  view(): ChronicleView { return { ...this.evidence(), tracks: structuredClone(this.tracks) }; }
  state(): ChronicleState { return { ...this.view(), ...structuredClone({ living: [...this.living.values()], census: this.census, scarcity: this.scarcity }) }; }
  private emit(tick: number, details: Unstamped<StoryFact>): StoryFact {
    const fact = { id: this.nextId++, tick, ...details } as StoryFact;
    this.counts[fact.kind]++;
    this.recent.push(fact);
    if (this.recent.length > WORLD_FACT_LIMIT) this.recent.shift();
    for (const track of this.tracks) {
      if (!belongs(fact, track.kind, track.id)) continue;
      track.facts.push(fact);
      if (track.facts.length > TRACK_FACT_LIMIT) { track.facts.shift(); track.pruned++; }
    }
    return fact;
  }
  origin(tick: number, kind: Origin['kind'], a: Agent, parent?: Agent) {
    const who = participant(a);
    const genome = a.traits.genome, inherited = parent?.traits.genome;
    const detail = kind === 'birth' ? { ...who, kind, changedGenes: genome && inherited
      ? genome.filter((value, i) => value !== inherited[i]).length : null } : { ...who, kind };
    const fact = this.emit(tick, detail) as Origin;
    this.living.set(a.id, { origin: fact, feedings: 0, shares: 0 });
  }
  interaction(tick: number, kind: 'feeding' | 'sharing', a: Agent) {
    const life = this.living.get(a.id);
    if (!life) return;
    const count = kind === 'feeding' ? ++life.feedings : ++life.shares;
    if (isLifeMilestone(count)) this.emit(tick, { kind, ...participant(a), count });
  }
  death(tick: number, a: Agent, cause: DeathCause, extinct: boolean) {
    this.emit(tick, { kind: 'death', ...participant(a), cause });
    this.living.delete(a.id);
    if (extinct) this.emit(tick, { kind: 'extinction', lineageId: a.lineageId! });
  }
  intervention(command: ExternalCommand, commandIndex: number) {
    this.emit(command.tick, { kind: 'intervention', commandIndex,
      tool: command.type === 'habitat' ? command.values.tool : 'environment',
      cells: command.type === 'habitat' ? command.values.cells.length : 0 });
  }
  boundary(tick: number, agents: readonly Agent[], reading: EnvironmentReading, lastRegion: Region | null) {
    const transition = environmentTransition(reading, tick);
    if (transition === 'growth' || transition === 'dry-onset' || transition === 'recovery') {
      this.emit(tick, { kind: 'phase', phase: transition === 'dry-onset' ? 'scarcity' : transition });
    }
    if (transition === 'dry-onset' || transition === 'dry-peak' || transition === 'recovery' || transition === 'dry-end') {
      const region = transition === 'dry-end' ? lastRegion : reading.dryRegion;
      if (region) this.emit(tick, { kind: 'dry-spell', region, stage: ({ 'dry-onset': 'onset', 'dry-peak': 'peak', recovery: 'recovery', 'dry-end': 'end' } as const)[transition] });
    }
    if (transition === 'dry-onset') this.scarcity = { tick, families: [...familySizes(agents)] };
    if (transition === 'recovery' && this.scarcity) {
      const end = familySizes(agents);
      for (const [lineageId, before] of this.scarcity.families) {
        const after = end.get(lineageId);
        if (after) this.emit(tick, { kind: 'survival', lineageId, startTick: this.scarcity.tick, before, after });
      }
      this.scarcity = null;
    }
    if (tick % CENSUS_INTERVAL !== 0) return;
    const counts = regionalCounts(agents, this.width, this.height), previous = this.census;
    const totalBefore = previous.counts.reduce((sum,n) => sum + n, 0);
    for (const [index, after] of counts.entries()) {
      const before = previous.counts[index];
      if (qualifiesRedistribution(before, totalBefore, after, agents.length)) {
        this.emit(tick, { kind: 'redistribution', region: STORY_REGIONS[index], startTick: previous.tick, before, totalBefore, after, totalAfter: agents.length });
      }
    }
    this.census = { tick, counts };
  }
  track(tick: number, creatures: number[], families: number[], maxId: number, validFamily: (id: number) => boolean) {
    const valid = (ids: number[], limit: number) => Array.isArray(ids) && ids.length <= limit && ids.every(id => Number.isSafeInteger(id) && id >= 1 && id <= maxId) && new Set(ids).size === ids.length;
    if (!valid(creatures, MAX_CREATURE_TRACKS) || !valid(families, MAX_FAMILY_TRACKS) || !families.every(validFamily))
      throw new Error('Invalid creature or family observation list.');
    const view = { nextId: this.nextId, counts: this.counts, recent: this.recent, tracks: this.tracks };
    const make = (kind: StoryTrack['kind'], id: number): StoryTrack => {
      const existing = this.tracks.find(t => t.kind === kind && t.id === id);
      if (existing) return existing;
      const facts = selectedFacts(view, kind, id);
      // A living subject remembers its origin even if the recent window has moved on.
      const origin = this.living.get(id)?.origin;
      if (origin && belongs(origin, kind, id) && !facts.some(f => f.id === origin.id)) facts.unshift(origin);
      facts.sort((a,b) => a.id - b.id);
      return { kind, id, sinceTick: tick, pruned: Math.max(0, facts.length - TRACK_FACT_LIMIT), facts: facts.slice(-TRACK_FACT_LIMIT) };
    };
    this.tracks = [...creatures.map(id => make('creature', id)), ...families.map(id => make('family', id))];
  }
}
