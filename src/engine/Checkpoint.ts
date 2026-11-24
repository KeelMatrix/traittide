import type { ChronicleState } from '../analytics/Chronicle';
import { validateChronicle } from '../analytics/chronicleValidation';
import { validateEnvironmentState, type EnvironmentState } from './Environment';
import { BUILTIN_CONTROLLERS } from '../agents/controllers';
import type { GeneticsState } from '../analytics/Genetics';
import { collectMetrics } from '../analytics/Metrics';
import { validateCommands, validateMetrics } from '../experiments/resultValidation';
import { cloneConfig, validateConfig } from '../experiments/config';
import { validateGeneticsState, validateIntroductionEvidence } from '../experiments/geneticsPersistence';
import { validateGenome } from '../evolution/Genome';
import { GENETICS_VERSION } from '../evolution/HereditaryGenetics';
import { SpatialIndex } from './SpatialIndex';
import { waterContact, type GeneratedTerrain } from './Terrain';
import { World } from './World';
import { Random } from './Random';
import { prepareHabitatEdit } from './HabitatEdit';
import { hypot } from './math';
import { ENGINE_VERSION, SPECIES, type Agent, type AgentAction, type AgentController, type Counters, type ExperimentConfig,
  type ExternalCommand, type Food, type Metrics, type Obstacle, type Vec2, type WorldEvent } from './types';

export const MAX_CHECKPOINT_BYTES = 16 * 1024 * 1024;
export const MAX_WORLD_TICKS = 10_000_000;
/** Library keys, save revisions, names and camera state belong to the browser library. */
export interface WorldCheckpoint {
  chronicle: ChronicleState | null;
  environment: EnvironmentState;
  format: 'traittide-world'; version: 2; engineVersion: string; geneticsVersion: string;
  controllerVersions: Record<string, string>; worldId: string;
  initialConfig: ExperimentConfig; config: ExperimentConfig; terrain: GeneratedTerrain | null;
  tick: number; nextAgentId: number; nextFoodId: number; nextObstacleId: number; randomState: number;
  agents: Agent[]; food: Food[]; obstacles: Obstacle[]; actions: [number, AgentAction][];
  counters: Counters; history: Metrics[]; genetics: GeneticsState | null; events: WorldEvent[]; commands: ExternalCommand[];
}

const fields = (names: string) => names ? names.split(' ') : [];
const behavior = fields('searching foraging fleeing hunting resting sharing');
function check(ok: unknown, field: string): asserts ok {
  if (!ok) throw new Error(`Invalid world checkpoint: ${field}.`);
}
function shape(input: unknown, names: string, optional = ''): void {
  check(input && typeof input === 'object' && !Array.isArray(input), 'object required');
  const required = fields(names), allowed = new Set([...required, ...fields(optional)]);
  check(required.every(key => Object.hasOwn(input, key)) && Object.keys(input).every(key => allowed.has(key)), `fields for ${required[0]}`);
}
function array(input: unknown, limit: number, label: string): asserts input is unknown[] {
  check(Array.isArray(input) && input.length <= limit, label);
}
function number(n: unknown, low: number, high: number, label: string, integer = false): asserts n is number {
  check(typeof n === 'number' && Number.isFinite(n) && n >= low && n <= high && (!integer || Number.isSafeInteger(n)), label);
}
const count = (n: unknown, maximum: number, label: string, min = 0) => number(n, min, maximum, label, true);
function point(p: Vec2, width: number, height: number, inset = 0): void {
  number(p.x, inset, width - inset, 'x coordinate');
  number(p.y, inset, height - inset, 'y coordinate');
}
function ids(items: readonly { id: number }[], next: number, min: number, label: string): void {
  let previous = min - 1;
  for (const item of items) {
    count(item.id, next - 1, label, previous + 1);
    previous = item.id;
  }
}
function validateResourceMemory(memory: Agent['memory']['food'], cp: WorldCheckpoint): void {
  if (memory === null) return;
  shape(memory, 'id x y seenTick');
  point(memory, cp.config.world.width, cp.config.world.height);
  count(memory.seenTick, cp.tick, 'memory timestamp');
  // Remembered food may have since been removed. Its allocated identity remains valid.
  count(memory.id, cp.nextFoodId - 1, 'remembered resource', cp.terrain ? 1 : 0);
}
function validateAgent(a: Agent, cp: WorldCheckpoint): void {
  shape(a, 'id x y parentId generation species controller vx vy angle energy health age traits behavior targetId memory cooldown reproductionCooldown distance perceived recentActions', 'lineageId');
  check(SPECIES.includes(a.species) && a.controller === cp.config.controllers[a.species].id, 'agent species/controller');
  const settings = cp.config.agents;
  count(a.generation, a.id - 1, 'generation');
  if (a.generation === 0) check(a.parentId === null, 'generation-zero parent');
  else count(a.parentId, a.id - 1, 'parent ID', 1);
  if (a.id <= settings.population) {
    const random = Math.floor(settings.population * settings.randomRatio);
    const hunters = Math.floor(settings.population * settings.hunterRatio);
    const cooperators = Math.floor(settings.population * settings.cooperativeRatio);
    const original = a.id > settings.population - random ? 'random'
      : a.id > settings.population - random - hunters ? 'hunter'
      : a.id > settings.population - random - hunters - cooperators ? 'cooperator' : 'forager';
    check(a.generation === 0 && a.species === original, 'original cohort identity');
  }
  shape(a.traits, 'speed perception maxEnergy maxAge', 'genome');
  const baseSpeed = settings.speed * (a.species === 'hunter' ? 1.22 : 1);
  number(a.traits.speed, baseSpeed * .9, baseSpeed * 1.1, 'speed');
  check(a.traits.perception === settings.perception * (a.species === 'hunter' ? 1.12 : 1), 'perception');
  number(a.traits.maxAge, settings.maxAge * .85, settings.maxAge * 1.15, 'maximum age');
  check(a.traits.maxEnergy === (a.species === 'hunter' ? 165 : 140), 'energy capacity');
  if (a.controller === 'heritable-forager') {
    validateGenome(a.traits.genome);
    count(a.lineageId, a.id, 'lineage ID', 1);
  } else check(a.traits.genome === undefined && a.lineageId === undefined, 'unexpected hereditary identity');
  point(a, cp.config.world.width, cp.config.world.height, 4);
  number(a.age, 0, a.traits.maxAge, 'age');
  number(a.energy, 0, a.traits.maxEnergy, 'energy');
  number(a.health, 0, 60, 'health');
  check(a.energy > 0 && a.health > 0 && a.age < a.traits.maxAge, 'dead creature in living population');
  number(a.vx, -205, 205, 'velocity'); number(a.vy, -205, 205, 'velocity');
  number(a.distance, 0, 1e12, 'distance');
  number(a.cooldown, 0, 1, 'interaction cooldown'); number(a.reproductionCooldown, 0, 20, 'reproduction cooldown');
  number(a.angle, -1e6, 1e6, 'angle');
  check(behavior.includes(a.behavior), 'behavior');
  if (a.targetId !== null) count(a.targetId, Math.max(cp.nextFoodId, cp.nextAgentId) - 1, 'target ID');
  shape(a.memory, 'food heading');
  number(a.memory.heading, -1e6, 1e6, 'remembered heading');
  validateResourceMemory(a.memory.food, cp);
  shape(a.perceived, 'food allies threats');
  for (const n of Object.values(a.perceived)) count(n, 24, 'perception count');
  array(a.recentActions, 6, 'recent actions');
  check(a.recentActions.every(item => typeof item === 'string' && item.length <= 100), 'recent action label');
}
function validateAction(action: AgentAction, cp: WorldCheckpoint): void {
  shape(action, 'steering throttle behavior', 'targetId eat attack share reproduce remember heading');
  shape(action.steering, 'x y');
  number(action.steering.x, -1e6, 1e6, 'steering'); number(action.steering.y, -1e6, 1e6, 'steering');
  number(action.throttle, 0, 1, 'throttle');
  check(behavior.includes(action.behavior), 'cached behavior');
  if (action.heading !== undefined) number(action.heading, -1e6, 1e6, 'cached heading');
  if (action.reproduce !== undefined) check(typeof action.reproduce === 'boolean', 'reproduction decision');
  if (action.remember !== undefined) validateResourceMemory(action.remember, cp);
  if (action.eat !== undefined) count(action.eat, cp.nextFoodId - 1, 'food target', cp.terrain ? 1 : 0);
  for (const id of [action.attack, action.share]) if (id !== undefined) count(id, cp.nextAgentId - 1, 'creature target', 1);
  if (action.targetId != null) count(action.targetId, Math.max(cp.nextAgentId, cp.nextFoodId) - 1, 'decision target');
}
// Fixed geometry is reproducible without running a single ecology tick. Reuse the
// generator and command validator so a file cannot omit a rock or invent a plant.
function validateLayout(cp: WorldCheckpoint, commands: ExternalCommand[]): void {
  const initial = cp.initialConfig;
  const layout = new World(initial.world.width, initial.world.height);
  layout.initialize(initial, new Random(initial.world.habitat ? initial.seed ^ 0xe0010279 : initial.seed));
  let introductions = 0;
  for (const command of commands) {
    if (command.type !== 'habitat') continue;
    const change = prepareHabitatEdit(layout, initial, introductions, command.values, () => { introductions++; });
    change.apply();
  }
  const expected = layout.terrain;
  const saved = cp.terrain;
  if (expected) {
    check(saved !== null, 'missing generated terrain');
    shape(saved, 'version biome seed id width height cols rows cells', 'revision sanctuary');
    for (const key of ['version','biome','seed','id','width','height','cols','rows','revision'] as const)
      check(saved[key] === expected[key], `terrain ${key}`);
    check(cp.worldId === expected.id, 'world identity');
    check(Array.isArray(saved.cells) && saved.cells.length === expected.cells.length
      && saved.cells.every((cell, i) => cell === expected.cells[i]), 'terrain and intervention record disagree');
    if (expected.sanctuary) {
      check(Array.isArray(saved.sanctuary) && saved.sanctuary.length === expected.sanctuary.length
        && saved.sanctuary.every((cell, i) => cell === expected.sanctuary![i]), 'sanctuary cells');
    } else check(saved.sanctuary === undefined, 'unexpected sanctuary');
  } else check(saved === null && cp.worldId === `classic-${initial.seed}`, 'classic world identity');
  check(cp.nextFoodId === layout.nextFoodId && cp.nextObstacleId === layout.nextObstacleId, 'geometry allocators');
  check(cp.food.length === layout.food.length && cp.food.every((f,i) => {
    const site = layout.food[i];
    return f.id === site.id && f.x === site.x && f.y === site.y && f.capacity === site.capacity;
  }), 'food geometry and intervention record disagree');
  check(cp.obstacles.length === layout.obstacles.length && cp.obstacles.every((rock,i) => {
    const expectedRock = layout.obstacles[i];
    return rock.id === expectedRock.id && rock.x === expectedRock.x && rock.y === expectedRock.y && rock.radius === expectedRock.radius;
  }), 'rocks and intervention record disagree');
}
function validateEntities(cp: WorldCheckpoint): void {
  const { width, height } = cp.config.world;
  array(cp.agents, cp.config.simulation.maxPopulation, 'population limit');
  ids(cp.food, cp.nextFoodId, cp.terrain ? 1 : 0, 'food ID');
  ids(cp.obstacles, cp.nextObstacleId, 0, 'rock ID');
  ids(cp.agents, cp.nextAgentId, 1, 'agent ID');
  const rocks = new SpatialIndex<Obstacle>(80);
  for (const rock of cp.obstacles) {
    shape(rock, 'id x y radius'); number(rock.radius, 0.01, 36, 'rock radius');
    point(rock, width, height, rock.radius);
  }
  rocks.rebuild(cp.obstacles);
  for (const rock of cp.obstacles) {
    for (const other of rocks.query(rock.x, rock.y, rock.radius + 36)) {
      if (other.id > rock.id) check(hypot(rock.x - other.x, rock.y - other.y) >= rock.radius + other.radius, 'overlapping rocks');
    }
  }
  function clear(p: Vec2, radius: number): void {
    check(!cp.terrain || waterContact(cp.terrain, p, 0, 0, radius) === 1, 'occupied deep water');
    for (const rock of rocks.query(p.x,p.y,36 + radius)) {
      check(hypot(rock.x - p.x, rock.y - p.y) >= rock.radius + radius, 'occupied rock');
    }
  }
  for (const f of cp.food) {
    shape(f, 'id x y amount capacity');
    point(f, width, height, 5); clear(f, 5);
    check(f.capacity === cp.config.resources.capacity, 'resource capacity');
    number(f.amount, 0, f.capacity, 'resource amount');
  }
  const byId = new Map<number,Agent>();
  for (const a of cp.agents) {
    validateAgent(a, cp); clear(a, 4);
    byId.set(a.id, a);
  }
  for (const a of cp.agents) {
    const parent = a.parentId === null ? undefined : byId.get(a.parentId);
    if (parent) {
      check(parent.species === a.species && parent.generation + 1 === a.generation && parent.lineageId === a.lineageId, 'living parentage');
      check(parent.traits.speed === a.traits.speed && parent.traits.maxAge === a.traits.maxAge, 'inherited traits');
    }
  }
  array(cp.actions, cp.agents.length, 'cached action count');
  const owners = new Set<number>();
  for (const pair of cp.actions) {
    check(Array.isArray(pair) && pair.length === 2 && byId.has(pair[0]) && !owners.has(pair[0]), 'cached action owner');
    owners.add(pair[0]); validateAction(pair[1], cp);
  }
  for (const a of cp.agents) check(owners.has(a.id) === (a.age > 0), 'cached action lifecycle');
}

/** Validate and detach data from a worker, disk, or file before publishing a replacement world. */
export function validateCheckpoint(input: unknown, controllers: readonly AgentController[] = BUILTIN_CONTROLLERS): WorldCheckpoint {
  const cp = input as WorldCheckpoint;
  check(cp && cp.format === 'traittide-world' && cp.version === 2 && cp.engineVersion === ENGINE_VERSION && cp.geneticsVersion === GENETICS_VERSION, 'unsupported checkpoint or engine version');
  shape(input, 'format version engineVersion geneticsVersion controllerVersions worldId initialConfig config terrain chronicle tick environment nextAgentId nextFoodId nextObstacleId randomState agents food obstacles actions counters history genetics events commands');
  const initialConfig = validateConfig(cp.initialConfig), config = validateConfig(cp.config);
  count(cp.tick, MAX_WORLD_TICKS, 'tick'); count(cp.randomState, 0xffff_ffff, 'ecology random state');
  const environment = validateEnvironmentState(cp.environment, config, cp.tick);
  count(cp.nextAgentId, Number.MAX_SAFE_INTEGER, 'creature allocator', 1);
  count(cp.nextFoodId, Number.MAX_SAFE_INTEGER, 'resource allocator');
  count(cp.nextObstacleId, Number.MAX_SAFE_INTEGER, 'rock allocator');
  check(cp.controllerVersions && typeof cp.controllerVersions === 'object' && !Array.isArray(cp.controllerVersions) && Object.keys(cp.controllerVersions).length <= 100, 'controller versions');
  for (const entry of Object.values(config.controllers)) {
    const controller = controllers.find(c => c.id === entry.id);
    check(controller && cp.controllerVersions[entry.id] === controller.version, `controller version for ${entry.id}`);
  }
  for (const [id,version] of Object.entries(cp.controllerVersions)) check(id.length <= 80 && typeof version === 'string' && version.length <= 80,'controller registry entry');
  const commands = validateCommands(cp.commands, cp.tick);
  const active = cloneConfig(initialConfig);
  let introduced = 0;
  for (const command of commands) {
    if (command.type === 'habitat') {
      check(active.world.habitat, 'habitat edit in a classic world');
      if (command.values.tool === 'introduce') introduced += command.values.cells.length;
    } else {
      const { regeneration, metabolism, predatorEfficiency } = command.values;
      if (regeneration !== undefined) active.resources.regeneration = regeneration;
      if (metabolism !== undefined) active.agents.metabolism = metabolism;
      if (predatorEfficiency !== undefined) active.agents.predatorEfficiency = predatorEfficiency;
    }
  }
  check(JSON.stringify(active) === JSON.stringify(config), 'active configuration differs from recorded commands');
  array(cp.food, config.world.habitat ? 1000 : 5000, 'food site limit');
  array(cp.obstacles, config.world.habitat ? 80 : 200, 'rock limit');
  validateLayout(cp, commands);
  validateEntities(cp);
  const c = cp.counters;
  shape(c, 'births deaths starvation predation oldAge feedingEvents huntingEvents sharingEvents energyShared foodConsumed survivalTotal distanceTotal behaviorSeconds', 'introductions');
  shape(c.behaviorSeconds, behavior.join(' '));
  for (const [key, value] of Object.entries(c)) if (key !== 'behaviorSeconds') number(value,0,Number.MAX_SAFE_INTEGER,key);
  for (const n of Object.values(c.behaviorSeconds)) number(n,0,Number.MAX_SAFE_INTEGER,'behavior duration');
  check(c.births <= cp.tick * config.simulation.maxPopulation && c.deaths <= cp.tick * config.simulation.maxPopulation, 'impossible event counts');
  check((c.introductions ?? 0) === introduced && cp.nextAgentId === 1 + config.agents.population + c.births + introduced && cp.agents.length === cp.nextAgentId - 1 - c.deaths, 'creature population accounting');
  const liveMetrics = collectMetrics(cp.tick, config.simulation.fixedDeltaTime, cp.agents, cp.food, c, initialConfig.agents.population);
  const current = validateMetrics(liveMetrics, cp.tick, config);
  array(cp.history, config.simulation.historyLimit, 'metric history');
  const lastSample = Math.floor(cp.tick / config.simulation.sampleInterval);
  check(cp.history.length === Math.min(lastSample + 1,config.simulation.historyLimit), 'metric history length');
  const history = cp.history.map((row,index) => {
    const sample = validateMetrics(row, cp.tick, config);
    check(row.tick === (lastSample - cp.history.length + 1 + index) * config.simulation.sampleInterval, 'sample timing');
    check(sample.births <= c.births && sample.deaths <= c.deaths && sample.foodConsumed <= c.foodConsumed
      && sample.population === config.agents.population + (sample.counters.introductions ?? 0) + sample.births - sample.deaths, 'sample population accounting');
    if (row.tick === cp.tick && !commands.some(command => command.type === 'habitat' && command.tick === cp.tick))
      check(JSON.stringify(sample) === JSON.stringify(current), 'sampled current measurements');
    return sample;
  });
  array(cp.events, 96, 'recent events');
  let lastEvent = 0;
  for (const event of cp.events) {
    shape(event,'tick kind agentId x y'); point(event,config.world.width,config.world.height);
    count(event.tick,cp.tick,'event tick',Math.max(1,cp.tick - 47,lastEvent));
    count(event.agentId,cp.nextAgentId-1,'event agent',1);
    check(['birth','death','feeding','hunting','sharing'].includes(event.kind),'event kind');
    lastEvent = event.tick;
  }
  const genetics = config.controllers.forager.id === 'heritable-forager'
    ? validateGeneticsState(cp.genetics,config,cp.tick,liveMetrics) : null;
  validateIntroductionEvidence(genetics ?? undefined, commands);
  if (genetics) {
    const living = cp.agents.filter(a => a.controller === 'heritable-forager');
    check(living.length === genetics.livingAgents.length && living.every((a,i) => {
      const row = genetics.livingAgents[i];
      return row.agentId === a.id && row.parentId === a.parentId && row.lineageId === a.lineageId
        && row.generation === a.generation && row.genome.every((gene,j) => a.traits.genome![j] === gene);
    }), 'genetic records disagree with living creatures');
  } else check(cp.genetics === null, 'unexpected genetics');
  // Preserve deterministic insertion order and never retain caller-owned entity arrays.
  if (config.world.habitat) validateChronicle(cp.chronicle, { tick: cp.tick, config, commands, counters: c, genetics }, cp.agents);
  else check(cp.chronicle === null, 'unexpected chronicle outside a generated habitat');
  const clean = { ...cp, config, initialConfig, environment, commands, genetics, history };
  checkSize(JSON.stringify(clean));
  return structuredClone(clean);
}

function checkSize(text: string): void {
  if (text.length > MAX_CHECKPOINT_BYTES || new TextEncoder().encode(text).byteLength > MAX_CHECKPOINT_BYTES)
    throw new Error('World checkpoint exceeds the 16 MiB import limit.');
}

export function parseCheckpoint(text: string, controllers: readonly AgentController[] = BUILTIN_CONTROLLERS): WorldCheckpoint {
  checkSize(text);
  let value: unknown;
  try { value = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { throw new Error('World checkpoint is not valid JSON.'); }
  return validateCheckpoint(value, controllers);
}
