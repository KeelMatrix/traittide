import { validateCheckpoint, type WorldCheckpoint } from '../engine/Checkpoint';
import { Simulation } from '../engine/Simulation';
import { validateHabitatEdit, type HabitatEdit } from '../engine/HabitatEdit';
import type { World } from '../engine/World';
import { cellAt, type GeneratedTerrain } from '../engine/Terrain';
import {
  CHALLENGE_METRICS, MAX_CHALLENGE_BYTES, MAX_CHALLENGE_COMMANDS, canonical, checkBytes, countCrossings,
  familyIds, integer, measure, requireValue, shape, validateChallenge,
  type ChallengeDefinition, type ChallengeMeasurements, type ChallengeObjective,
} from './ChallengeDefinition';
export {
  CHALLENGE_METRICS, CHALLENGE_TOOLS, METRIC_LABELS, MAX_CHALLENGE_BYTES, MAX_CHALLENGE_COMMANDS,
  createChallenge, validateChallenge, comparableChallenges,
  type ChallengeDefinition, type ChallengeSpec, type ChallengeTool, type ChallengeMetric, type ChallengeObjective, type ChallengeMeasurements,
} from './ChallengeDefinition';

export type ChallengeAction = HabitatEdit | { tool: 'regeneration'; value: number };
export interface ChallengeCommand {
  sequence: number; tick: number; elapsed: number; action: ChallengeAction; cost: number;
}
export type ChallengeStatus = 'active' | 'succeeded' | 'failed' | 'abandoned';
export interface ObjectiveProgress extends ChallengeObjective { value: number; streak: number; satisfied: boolean }
export interface ChallengeProgress {
  status: ChallengeStatus; tick: number; elapsed: number; spent: number; remaining: number;
  measurements: ChallengeMeasurements; objectives: ObjectiveProgress[];
}
export interface ChallengeEvidence {
  format: 'traittide-attempt' | 'traittide-challenge-result'; version: 1; attemptId: string;
  definition: ChallengeDefinition; checkpoint: WorldCheckpoint; commands: ChallengeCommand[];
  abandonedAt: number | null; progress: ChallengeProgress;
}
function validateAttemptId(id: unknown): asserts id is string {
  requireValue(typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id),'Invalid attempt identity.');
}
function validateAction(input: unknown, cells: number): ChallengeAction {
  if (!input || typeof input !== 'object' || !('tool' in input) || input.tool !== 'regeneration')
    return validateHabitatEdit(input,cells);
  shape(input,'tool value','regrowth change');
  requireValue('value' in input && typeof input.value === 'number' && Number.isFinite(input.value) && input.value >= 0 && input.value <= 10,
    'Regrowth must be between 0 and 10 units per second.');
  return { tool:'regeneration',value:input.value };
}
// A measured brush accepts only cells changed by that operation. The engine
// validates the full geometry and capacity after the budget/no-op preflight.
export function checkChallengeBrush(world: Pick<World, 'terrain' | 'food' | 'obstacles'>, edit: HabitatEdit) {
  const terrain = world.terrain!;
  const {tool,cells} = edit;
  let unchanged = false;
  if (tool === 'ground' || tool === 'water' || tool === 'crossing') {
    const kind = tool === 'ground' ? 'grass' : tool === 'water' ? 'water' : 'shallow';
    unchanged = cells.some(i => terrain.cells[i] === kind);
  } else if (tool === 'sanctuary' || tool === 'erase-sanctuary') {
    const marked = new Set(terrain.sanctuary);
    unchanged = cells.some(i => marked.has(i) === (tool === 'sanctuary'));
  } else if (tool === 'remove-plant' || tool === 'remove-rock') {
    const objects = tool === 'remove-plant' ? world.food : world.obstacles;
    const occupied = new Set(objects.map(p => cellAt(terrain,p.x,p.y)));
    unchanged = cells.some(i => !occupied.has(i));
  }
  requireValue(!unchanged,'Every selected cell must change. Choose a smaller brush or different cells.');
}
export function interventionCost(unit: number, action: ChallengeAction) {
  return unit * (action.tool === 'regeneration' ? 1 : action.cells.length);
}
export class ChallengeSession {
  readonly definition: ChallengeDefinition;
  readonly #simulation: Simulation;
  readonly attemptId: string;
  private readonly originals: Set<number>;
  private readonly log: ChallengeCommand[] = [];
  private spent = 0;
  private abandonedAt: number | null = null;
  private status: ChallengeStatus = 'active';
  private totals: ChallengeMeasurements;
  private objectives: ObjectiveProgress[] = [];
  private lastTerrain?: GeneratedTerrain;
  private crossings = 0;
  private restoredCrossings = 0;

  constructor(definition: ChallengeDefinition, attemptId: string) {
    validateAttemptId(attemptId);
    this.attemptId = attemptId;
    this.definition = validateChallenge(definition);
    this.#simulation = Simulation.restore(this.definition.start);
    this.originals = familyIds(this.#simulation.agents);
    this.totals = this.definition.baseline;
    this.observe(false);
  }
  get tick() { return this.#simulation.tick; }
  get terrain(): GeneratedTerrain { return this.#simulation.world.terrain!; }
  snapshot() {
    const view = this.#simulation.snapshot();
    view.history = structuredClone(view.history);
    return view;
  }
  private get elapsed() { return this.#simulation.tick - this.definition.start.tick; }
  private observe(advanced: boolean) {
    const s = this.#simulation, terrain = s.world.terrain!, d = this.definition;
    if (terrain !== this.lastTerrain) {
      // Engine terrain is replaced atomically. Expose that identity for render caching
      // while preventing consumers from painting through the read-only view.
      Object.freeze(terrain.cells);
      if (terrain.sanctuary) Object.freeze(terrain.sanctuary);
      Object.freeze(terrain);
      this.crossings = countCrossings(terrain);
      this.restoredCrossings = terrain.cells.reduce((n,c,i) => n + Number(c === 'shallow' && d.start.terrain!.cells[i] === 'water'),0);
      this.lastTerrain = terrain;
    }
    this.totals = measure(s.agents,s.world.food,terrain,this.crossings,this.restoredCrossings,s.counters.births-d.start.counters.births,this.originals);
    this.objectives = d.objectives.map((o,i) => {
      const value = this.totals[o.metric], prior = this.objectives[i];
      // Only a completed interval with both endpoints qualifying earns one tick.
      const meets = value >= o.min;
      const streak = meets && prior && prior.value >= o.min ? prior.streak + Number(advanced) : 0;
      return {...o,value,streak,satisfied:meets && streak >= o.holdTicks};
    });
    const deadline = this.elapsed === d.duration;
    const phaseMatches = d.requiredPhase === 'any' || d.requiredPhase === s.environment.reading.phase;
    if ((d.completion === 'immediate' || deadline) && phaseMatches && this.objectives.every(o => o.satisfied)) this.status = 'succeeded';
    else if (deadline) this.status = 'failed';
  }
  progress(): ChallengeProgress {
    return { status:this.status,tick:this.#simulation.tick,elapsed:this.elapsed,spent:this.spent,remaining:this.definition.budget-this.spent,
      measurements:{...this.totals},objectives:this.objectives.map(o => ({...o})) };
  }
  step(count = 1) {
    integer(count,0,3600,'Attempt step');
    for (let i=0; i<count && this.status === 'active'; i++) {
      this.#simulation.step();
      this.observe(true);
    }
  }
  intervene(input: ChallengeAction) {
    requireValue(this.status === 'active','This attempt has ended. Retry to start another.');
    requireValue(this.log.length < MAX_CHALLENGE_COMMANDS,'Attempt intervention limit reached (256).');
    const sim = this.#simulation;
    const action = validateAction(input,sim.world.terrain!.cells.length);
    const unit = this.definition.costs[action.tool];
    requireValue(unit !== undefined,'This tool is unavailable under this challenge’s rules.');
    const cost = interventionCost(unit, action);
    requireValue(this.spent + cost <= this.definition.budget,'Insufficient intervention budget.');
    if (action.tool === 'regeneration') {
      requireValue(action.value !== sim.config.resources.regeneration,'Regrowth already has that value.');
      sim.applyEnvironment({ regeneration:action.value });
    } else {
      checkChallengeBrush(sim.world,action);
      sim.applyHabitat(action);
    }
    this.spent += cost;
    this.log.push({ sequence:this.log.length+1,tick:sim.tick,elapsed:this.elapsed,action,cost });
    this.observe(false);
  }
  abandon() {
    requireValue(this.status === 'active','This attempt has already ended.');
    this.abandonedAt = this.elapsed;
    this.status = 'abandoned';
  }
  evidence(): ChallengeEvidence {
    return { format:this.status === 'active' ? 'traittide-attempt' : 'traittide-challenge-result',version:1,attemptId:this.attemptId,
      definition:this.definition,checkpoint:this.#simulation.checkpoint(),commands:structuredClone(this.log),abandonedAt:this.abandonedAt,progress:this.progress() };
  }
  static resume(input: unknown): ChallengeSession {
    const {session,mismatch} = replay(input);
    if (mismatch) throw new Error('Attempt replay mismatch: ' + mismatch);
    return session;
  }
}
function validateMeasures(input: ChallengeMeasurements) {
  shape(input,CHALLENGE_METRICS.join(' '),'challenge measurements');
  for (const metric of CHALLENGE_METRICS)
    requireValue(typeof input[metric] === 'number' && Number.isFinite(input[metric]) && input[metric] >= 0,'Invalid measurement for ' + metric + '.');
}
/** Structural and work limits only. The claimed costs, status and measurements remain available for comparison. */
export function validateChallengeEvidence(input: unknown): ChallengeEvidence {
  const e = input as ChallengeEvidence;
  requireValue(e && (e.format === 'traittide-attempt' || e.format === 'traittide-challenge-result') && e.version === 1,'Unsupported challenge attempt or result version.');
  shape(e,'format version attemptId definition checkpoint commands abandonedAt progress','challenge evidence');
  checkBytes(e,MAX_CHALLENGE_BYTES,'Challenge evidence');
  const definition = validateChallenge(e.definition), d = definition;
  validateAttemptId(e.attemptId);
  if (e.abandonedAt !== null) integer(e.abandonedAt,0,d.duration,'Abandonment tick');
  const p = e.progress;
  shape(p,'status tick elapsed spent remaining measurements objectives','attempt progress');
  requireValue(['active','succeeded','failed','abandoned'].includes(p.status),'Unknown attempt status.');
  integer(p.tick,d.start.tick,d.start.tick+d.duration,'Absolute attempt tick');
  integer(p.elapsed,0,d.duration,'Attempt elapsed ticks');
  integer(p.spent,0,1000,'Claimed expenditure'); integer(p.remaining,0,1000,'Claimed remaining budget');
  validateMeasures(p.measurements);
  requireValue(Array.isArray(p.objectives) && p.objectives.length > 0 && p.objectives.length <= 4,'Invalid objective progress list.');
  for (const o of p.objectives) {
    shape(o,'metric min holdTicks value streak satisfied','objective progress');
    requireValue(CHALLENGE_METRICS.includes(o.metric) && typeof o.min === 'number' && Number.isFinite(o.min) &&
      typeof o.value === 'number' && Number.isFinite(o.value) && typeof o.satisfied === 'boolean','Invalid objective measurement.');
    integer(o.holdTicks,0,d.duration,'Objective hold'); integer(o.streak,0,d.duration,'Objective qualifying interval');
  }
  requireValue(Array.isArray(e.commands) && e.commands.length <= MAX_CHALLENGE_COMMANDS,'Too many attempt interventions.');
  for (const c of e.commands) {
    shape(c,'sequence tick elapsed action cost','recorded intervention');
    integer(c.tick,d.start.tick,d.start.tick+d.duration,'Intervention absolute tick');
    integer(c.elapsed,0,d.duration,'Intervention elapsed tick');
    integer(c.sequence,1,MAX_CHALLENGE_COMMANDS,'Intervention sequence'); integer(c.cost,0,6400,'Claimed intervention cost');
    validateAction(c.action,d.start.terrain!.cells.length);
  }
  integer(e.checkpoint?.tick,d.start.tick,d.start.tick+d.duration,'Evidence checkpoint tick');
  requireValue(Array.isArray(e.checkpoint?.commands) && e.checkpoint.commands.length <= 512+MAX_CHALLENGE_COMMANDS,'Evidence checkpoint intervention limit exceeded.');
  requireValue(e.checkpoint.config?.simulation?.maxPopulation <= 512 && Array.isArray(e.checkpoint.agents) &&
    e.checkpoint.agents.length <= 512 && Array.isArray(e.checkpoint.history) && e.checkpoint.history.length <= 700 &&
    (e.checkpoint.genetics?.history?.length ?? 0) <= 700,'Evidence checkpoint exceeds challenge population or retained-sample limits.');
  const checkpoint = validateCheckpoint(e.checkpoint);
  requireValue(canonical(checkpoint) === canonical(e.checkpoint),'Evidence checkpoint contains unsupported or inconsistent fields.');
  return { ...e,definition,checkpoint,commands:structuredClone(e.commands),progress:structuredClone(e.progress) };
}
export function parseChallengeFile(text: string): ChallengeDefinition | ChallengeEvidence {
  checkBytes(text,MAX_CHALLENGE_BYTES,'Challenge file');
  let input;
  try { input = JSON.parse(text.replace(/^\uFEFF/,'')); } catch { throw new Error('Invalid challenge JSON file.'); }
  return input?.format === 'traittide-challenge' ? validateChallenge(input) : validateChallengeEvidence(input);
}
// JSON transport omits optional undefined object fields and preserves array order.
// Return the first concrete differing field, independent of JSON object key order.
function firstDifference(a: unknown,b: unknown,path: string): string | null {
  if (a === b) return null;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return path+'.length';
    for (let i=0; i<a.length; i++) {
      const diff = firstDifference(a[i],b[i],path+'['+i+']');
      if (diff) return diff;
    }
    return null;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const x = a as Record<string,unknown>, y = b as Record<string,unknown>;
    for (const key of new Set([...Object.keys(x),...Object.keys(y)])) {
      const diff = firstDifference(x[key],y[key],path+'.'+key);
      if (diff) return diff;
    }
    return null;
  }
  return path + ' (claimed ' + String(a).slice(0,48) + ', recomputed ' + String(b).slice(0,48) + ')';
}
function replay(input: unknown) {
  const original = validateChallengeEvidence(input);
  const session = new ChallengeSession(original.definition,original.attemptId);
  let mismatch: string | null = null;
  for (const [index,c] of original.commands.entries()) {
    const elapsed = session.tick-original.definition.start.tick;
    if (c.elapsed < elapsed || c.elapsed > original.checkpoint.tick-original.definition.start.tick) {
      mismatch = 'commands['+index+'].elapsed is outside the ordered replay.';
      break;
    }
    session.step(c.elapsed-elapsed);
    try { session.intervene(c.action); }
    catch (e) { mismatch = 'commands['+index+']: '+(e as Error).message; break; }
  }
  if (!mismatch) {
    const end = original.abandonedAt === null ? original.checkpoint.tick : original.definition.start.tick + original.abandonedAt;
    if (end < session.tick) mismatch = 'The claimed stop precedes an accepted command.';
    else {
      session.step(end-session.tick);
      if (original.abandonedAt !== null) {
        try { session.abandon(); } catch { mismatch = 'Abandonment was recorded after a terminal outcome.'; }
      }
    }
  }
  const recomputed = session.evidence();
  for (const field of ['commands','progress','abandonedAt','format','checkpoint'] as const) {
    mismatch ??= firstDifference(original[field],recomputed[field],field);
    if (mismatch) break;
  }
  return {original,recomputed,matched:mismatch === null,mismatch,session};
}
export function verifyChallenge(input: unknown) {
  const {matched,mismatch,original,recomputed} = replay(input);
  return {matched,mismatch,original,recomputed};
}
