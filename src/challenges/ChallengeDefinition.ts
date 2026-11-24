import { MAX_WORLD_TICKS, validateCheckpoint, type WorldCheckpoint } from '../engine/Checkpoint';
import { BUILTIN_CONTROLLERS } from '../agents/controllers';
import { environmentAtTick, type EnvironmentReading } from '../engine/Environment';
import { HABITAT_TOOLS, type HabitatTool } from '../engine/HabitatEdit';
import type { GeneratedTerrain } from '../engine/Terrain';
import { ENGINE_VERSION, type Agent, type Food } from '../engine/types';

export const MAX_CHALLENGE_BYTES = 12 * 1024 * 1024;
export const MAX_START_BYTES = 2 * 1024 * 1024;
export const MAX_CHALLENGE_COMMANDS = 256;
export const CHALLENGE_TOOLS = [...HABITAT_TOOLS, 'regeneration'] as const;
export type ChallengeTool = HabitatTool | 'regeneration';
export const METRIC_LABELS = {
  population: 'Living creatures', prey: 'Living non-hunters', speciesDiversity: 'Represented species',
  livingFamilies: 'Living heritable families', originalFamilies: 'Surviving starting families',
  foodEnergy: 'Food energy in plants', foodSites: 'Food plants', crossings: 'Shallow crossing cells',
  restoredCrossings: 'Starting deep-water cells now shallow', sanctuaryCells: 'Sanctuary cells', births: 'Natural births during attempt',
};
export type ChallengeMetric = keyof typeof METRIC_LABELS;
export const CHALLENGE_METRICS = Object.keys(METRIC_LABELS) as ChallengeMetric[];
export type ChallengeMeasurements = Record<ChallengeMetric, number>;
export interface ChallengeObjective { metric: ChallengeMetric; min: number; holdTicks: number }
export interface ChallengeSpec {
  title: string; description: string; duration: number; budget: number;
  completion: 'immediate' | 'deadline'; requiredPhase: 'any' | EnvironmentReading['phase'];
  objectives: ChallengeObjective[]; costs: Partial<Record<ChallengeTool,number>>;
}
export interface ChallengeDefinition extends ChallengeSpec {
  format: 'traittide-challenge'; version: 1; rulesVersion: 1; engineVersion: string;
  id: string; start: WorldCheckpoint; baseline: ChallengeMeasurements;
}
export function requireValue(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
export function shape(input: unknown, keys: string, label: string): asserts input is Record<string,unknown> {
  const list = keys.split(' ');
  requireValue(input && typeof input === 'object' && !Array.isArray(input) && Object.keys(input).length === list.length &&
    list.every(key => Object.hasOwn(input,key)), 'Invalid or unsupported fields in ' + label + '.');
}
export function integer(value: unknown, min: number, max: number, label: string): asserts value is number {
  requireValue(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max,
    label + ' must be a whole number from ' + min + ' to ' + max + '.');
}
export function checkBytes(value: unknown, max: number, label: string) {
  const json = typeof value === 'string' ? value : JSON.stringify(value);
  requireValue(typeof json === 'string' && json.length <= max && new TextEncoder().encode(json).length <= max,
    label + ' exceeds its ' + max / 1024 / 1024 + ' MiB limit.');
}
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_,v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(key => [key,v[key]])) : v);
}
function freeze(value: unknown) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) freeze(v);
  }
}
export function familyIds(agents: readonly Agent[]) {
  return new Set(agents.flatMap(a => a.lineageId === undefined ? [] : [a.lineageId]));
}
export function measure(agents: readonly Agent[], food: readonly Food[], terrain: GeneratedTerrain, crossings: number, restoredCrossings: number,
  births: number, startFamilies: ReadonlySet<number>): ChallengeMeasurements {
  const families = familyIds(agents);
  return { population: agents.length, prey: agents.filter(a => a.species !== 'hunter').length,
    speciesDiversity: new Set(agents.map(a => a.species)).size, livingFamilies: families.size,
    originalFamilies: [...families].filter(id => startFamilies.has(id)).length,
    foodEnergy: food.reduce((sum,p) => sum + p.amount,0), foodSites: food.length,
    crossings, restoredCrossings, sanctuaryCells: terrain.sanctuary?.length ?? 0, births };
}
export const countCrossings = (terrain: GeneratedTerrain) => terrain.cells.reduce((n,cell) => n + Number(cell === 'shallow'),0);

const specKeys = 'title description duration budget completion requiredPhase objectives costs';
const validated = new WeakSet<ChallengeDefinition>();
function rulesOf(d: ChallengeDefinition) {
  return { start:d.start, objectives:d.objectives, costs:d.costs, duration:d.duration, budget:d.budget,
    completion:d.completion, requiredPhase:d.requiredPhase, rulesVersion:d.rulesVersion, engineVersion:d.engineVersion };
}
// A compact index for display/storage. Comparison checks the complete rules and start as well.
function identity(d: ChallengeDefinition) {
  const data = canonical(rulesOf(d));
  let h = 2166136261, g = 5381;
  for (let i=0; i<data.length; i++) {
    const c = data.charCodeAt(i);
    h = Math.imul(h ^ c,16777619);
    g = Math.imul(g,33) ^ c;
  }
  return 'rescue1-' + (h >>> 0).toString(16).padStart(8,'0') + (g >>> 0).toString(16).padStart(8,'0');
}
export function comparableChallenges(a: ChallengeDefinition, b: ChallengeDefinition): boolean {
  return a.id === b.id && canonical(rulesOf(a)) === canonical(rulesOf(b));
}
function canReachPhase(spec: ChallengeSpec, start: WorldCheckpoint) {
  if (spec.requiredPhase === 'any') return true;
  const minHold = Math.max(...spec.objectives.map(o => o.holdTicks));
  const first = spec.completion === 'deadline' ? spec.duration : minHold;
  // The phase repeats every 360 ticks, including when the ecology is empty.
  for (let i=first; i<=Math.min(spec.duration,first+359); i++) {
    if (environmentAtTick(start.config,start.tick+i).phase === spec.requiredPhase) return true;
  }
  return false;
}
function validateSpec(spec: ChallengeSpec, start: WorldCheckpoint, base: ChallengeMeasurements) {
  shape(spec,specKeys,'challenge rules');
  for (const [field,limit] of [['title',80],['description',480]] as const) {
    const s = spec[field];
    requireValue(typeof s === 'string' && (field !== 'title' || s.length > 0) && s.trim() === s && s.length <= limit &&
      !/[\u0000-\u001f\u007f]/u.test(s), 'Use a printable ' + field + ' up to ' + limit + ' characters.');
  }
  integer(spec.budget,0,1000,'Budget');
  const cap = start.config.simulation.maxPopulation;
  requireValue(['immediate','deadline'].includes(spec.completion),'Choose immediate or deadline completion.');
  requireValue(['any','growth','scarcity','recovery','constant'].includes(spec.requiredPhase),'Unsupported required phase.');
  requireValue(spec.costs && typeof spec.costs === 'object' && !Array.isArray(spec.costs),'Provide a permitted-tool cost table.');
  for (const [tool,cost] of Object.entries(spec.costs)) {
    requireValue(CHALLENGE_TOOLS.includes(tool as ChallengeTool),'Unsupported challenge tool: ' + tool);
    integer(cost,1,100,'Unit cost for ' + tool);
  }
  requireValue(Array.isArray(spec.objectives) && spec.objectives.length >= 1 && spec.objectives.length <= 4,'Choose one to four objectives.');
  const seen = new Set<ChallengeMetric>();
  const available = (tool: ChallengeTool) => Math.floor(spec.budget / (spec.costs[tool] ?? Infinity));
  const plants = Math.min(1000,base.foodSites+available('plant')), cells = start.terrain!.cells.length;
  const plantCapacity = start.food.reduce((sum,p) => sum+p.capacity,0);
  const introductions = available('introduce');
  const possiblePop = base.population > 0 || introductions > 0 ? cap : 0;
  const possiblePrey = base.prey > 0 || introductions > 0 ? possiblePop : 0;
  const bounds: ChallengeMeasurements = { population: possiblePop, prey: possiblePrey,
    speciesDiversity: Math.min(4,cap,base.speciesDiversity+introductions),
    livingFamilies: Math.min(cap,base.livingFamilies+(start.config.controllers.forager.id === 'heritable-forager' ? introductions : 0)),
    originalFamilies: base.originalFamilies, foodSites: plants,
    foodEnergy: plantCapacity + (plants-base.foodSites)*start.config.resources.capacity,
    crossings: Math.min(cells,base.crossings+available('crossing')),
    restoredCrossings: Math.min(start.terrain!.cells.filter(c => c === 'water').length,available('crossing')),
    sanctuaryCells:Math.min(cells,base.sanctuaryCells+available('sanctuary')),
    births: possiblePop * spec.duration };
  for (const o of spec.objectives) {
    shape(o,'metric min holdTicks','objective');
    requireValue(CHALLENGE_METRICS.includes(o.metric) && !seen.has(o.metric),'Choose distinct supported objectives.');
    seen.add(o.metric);
    requireValue(typeof o.min === 'number' && Number.isFinite(o.min) && o.min > 0 && o.min <= bounds[o.metric] &&
      (o.metric === 'foodEnergy' || Number.isSafeInteger(o.min)), METRIC_LABELS[o.metric] + ' minimum must be positive and at most ' + bounds[o.metric] + ' for this start and budget.');
    integer(o.holdTicks,0,spec.duration,'Continuous hold');
  }
  const goal = (metric: ChallengeMetric) => spec.objectives.find(o => o.metric === metric)?.min ?? 0;
  const need = (metric: ChallengeMetric) => Math.max(0,goal(metric) - base[metric]);
  const cellsNeeded = Math.max(need('crossings'),need('restoredCrossings'));
  const plantsNeeded = Math.max(need('foodSites'),Math.ceil((goal('foodEnergy')-plantCapacity)/start.config.resources.capacity));
  const requiresLife = base.population === 0 && (goal('population') > 0 || goal('births') > 0);
  const requiresPrey = base.prey === 0 && goal('prey') > 0;
  const introduced = Math.max(need('speciesDiversity'),need('livingFamilies'),Number(requiresLife || requiresPrey));
  const costFloor = need('sanctuaryCells') * (spec.costs.sanctuary ?? 0) + cellsNeeded * (spec.costs.crossing ?? 0)
    + plantsNeeded * (spec.costs.plant ?? 0) + introduced * (spec.costs.introduce ?? 0);
  requireValue(costFloor <= spec.budget,'The minimum combined intervention cost exceeds the budget.');
  requireValue(canReachPhase(spec,start),'The required environmental phase cannot occur at a qualifying boundary.');
}
export function createChallenge(source: WorldCheckpoint, spec: ChallengeSpec): ChallengeDefinition {
  checkBytes(source,MAX_START_BYTES,'Frozen start');
  requireValue(Array.isArray(source?.commands) && source.commands.length <= 512,'Frozen starts support at most 512 prior interventions.');
  integer(spec?.duration,1,3600,'Attempt duration');
  integer(source.tick,0,MAX_WORLD_TICKS,'Frozen start tick');
  requireValue(source.tick + spec.duration <= MAX_WORLD_TICKS,'The deadline exceeds the absolute world tick ceiling.');
  const config = source.config?.simulation;
  requireValue(config && config.maxPopulation <= 512 && config.maxPopulation * spec.duration <= 1_000_000,
    'Challenge work limit is 512 maximum creatures and 1,000,000 population-cap × ticks.');
  // Both copies of the start fit in 4 MiB. Bound growth from metric/genetics samples,
  // the 512 live agent bundles, and 1,000 purchased cells/introductions before play.
  // Fixed geometry, chronicle and command limits cap the remaining evidence fields.
  const sampled = Math.max(source.history?.length ?? 0,source.genetics?.history?.length ?? 0) + Math.ceil(spec.duration/config.sampleInterval);
  requireValue(Math.min(config.historyLimit,sampled) <= 700,
    'This attempt could retain more than 700 metric samples. Shorten its duration or choose another start.');
  const start = validateCheckpoint(source);
  requireValue(start.terrain,'Choose a generated habitat for a challenge.');
  const controllers = Object.fromEntries(BUILTIN_CONTROLLERS.map(c => [c.id,c.version]));
  requireValue(canonical(start.controllerVersions) === canonical(controllers),'Frozen controller registry differs from the supported runtime.');
  requireValue(canonical(source) === canonical(start),'Frozen state contains inconsistent or unsupported fields.');
  const baseline = measure(start.agents,start.food,start.terrain,countCrossings(start.terrain),0,0,familyIds(start.agents));
  validateSpec(spec,start,baseline);
  const d: ChallengeDefinition = { format:'traittide-challenge',version:1,rulesVersion:1,engineVersion:ENGINE_VERSION,
    ...structuredClone(spec), start,baseline,id:'' };
  d.id = identity(d);
  freeze(d);
  validated.add(d);
  return d;
}
export function validateChallenge(input: unknown): ChallengeDefinition {
  if (validated.has(input as ChallengeDefinition)) return input as ChallengeDefinition;
  const d = input as ChallengeDefinition;
  requireValue(d?.format === 'traittide-challenge' && d.version === 1 && d.rulesVersion === 1 && d.engineVersion === ENGINE_VERSION,
    'Unsupported challenge format, rules or engine version.');
  shape(d,'format version rulesVersion engineVersion id start baseline '+specKeys,'definition');
  const {format:_f,version:_v,rulesVersion:_r,engineVersion:_e,id,start,baseline,...spec} = d;
  const rebuilt = createChallenge(start,spec);
  requireValue(id === rebuilt.id,'Challenge identity disagrees with the frozen start or rules.');
  requireValue(canonical(baseline) === canonical(rebuilt.baseline),'Objective baseline differs from the frozen start.');
  return rebuilt;
}
