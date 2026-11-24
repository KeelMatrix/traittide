import { EnvironmentDynamics, pressureFactor } from './Environment';
import { Chronicle, type DeathCause } from '../analytics/Chronicle';
import { BUILTIN_CONTROLLERS } from '../agents/controllers';
import { collectMetrics, newCounters } from '../analytics/Metrics';
import { cloneConfig, validateConfig, validateLive } from '../experiments/config';
import { Random } from './Random';
import { MAX_WORLD_TICKS, parseCheckpoint, validateCheckpoint, type WorldCheckpoint } from './Checkpoint';
import { World } from './World';
import type { WorldEvent } from './types';
import { hypot, atan2 } from './math';
import { founderGenome, geneticsSeed, inheritGenome, validateGeneticsParameters, GENETICS_VERSION, type GeneticsParameters } from '../evolution/HereditaryGenetics';
import { GeneticsTracker, type GeneticsMetrics, type GeneticsState } from '../analytics/Genetics';
import { researchHistory } from '../analytics/ResearchSnapshot';
import { prepareHabitatEdit, type HabitatEdit } from './HabitatEdit';
import type { Vec2 } from './types';
import { ENGINE_VERSION, SPECIES, type Agent, type AgentAction, type AgentController, type AgentObservation, type AgentView, type ExperimentConfig, type ExperimentResult, type ExternalCommand, type LiveParameters, type Metrics, type SimulationSnapshot, type Species } from './types';

export { ENGINE_VERSION } from './types';
const RESTORE = Symbol('validated checkpoint');
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => hypot(a.x - b.x, a.y - b.y);
const copyMemory = (a: Agent) => ({ ...a.memory, food: a.memory.food ? { ...a.memory.food } : null });
function copyAgent(a: Agent): Agent { return { ...a, traits: { ...a.traits, ...(a.traits.genome ? { genome: [...a.traits.genome] } : {}) }, memory: copyMemory(a), perceived: { ...a.perceived }, recentActions: [...a.recentActions] }; }

export class Simulation {
  readonly initialConfig: ExperimentConfig;
  readonly config: ExperimentConfig;
  readonly random: Random;
  readonly world: World;
  readonly controllers = new Map<string, AgentController>();
  readonly commands: ExternalCommand[] = [];
  readonly counters = newCounters();
  readonly environment: EnvironmentDynamics;
  readonly geneticsRandom: Random | null;
  private readonly geneticsTracker: GeneticsTracker | null;
  private readonly geneticsParameters: GeneticsParameters | null;
  private readonly founderGenomes: GeneticsState['founders'] = [];
  private initialGenetics: GeneticsMetrics | null = null;
  private postFounderRandomState = 0;
  geneticsHistory: GeneticsMetrics[] = [];
  history: Metrics[] = [];
  tick = 0;
  private nextId = 1;
  private actions = new Map<number, AgentAction>();
  private byId = new Map<number, Agent>();
  private readonly stories: Chronicle | null;
  private readonly recentEvents: WorldEvent[] = [];

  private recordEvent(kind: WorldEvent['kind'], agent: Agent): void {
    if (!this.config.world.habitat) return;
    // Feeding can occur on every tick. Retain at most one visual pulse per
    // feeder per decision window so meals do not crowd out rarer interactions.
    if (kind === 'feeding' && this.recentEvents.some(event =>
      event.kind === kind && event.agentId === agent.id && this.tick + 1 - event.tick < 15)) return;
    if (this.recentEvents.length >= 96) this.recentEvents.shift();
    this.recentEvents.push({ tick: this.tick + 1, kind, agentId: agent.id, x: agent.x, y: agent.y });
  }

  constructor(config: ExperimentConfig, controllers: readonly AgentController[] = BUILTIN_CONTROLLERS,
    restoration?: { token: typeof RESTORE; state: WorldCheckpoint }) {
    const saved = restoration?.token === RESTORE ? restoration.state : undefined;
    this.config = validateConfig(config); this.initialConfig = saved?.initialConfig ?? cloneConfig(this.config);
    for (const controller of controllers) this.controllers.set(controller.id, controller);
    for (const s of SPECIES) if (!this.controllers.has(this.config.controllers[s].id)) throw new Error(`Unknown controller: ${this.config.controllers[s].id}`);
    this.random = new Random(this.config.world.habitat ? this.config.seed ^ 0xe0010279 : this.config.seed);
    this.environment = new EnvironmentDynamics(this.config.environment ?? 'constant', this.config.seed, saved?.environment);
    this.geneticsParameters = this.config.controllers.forager.id === 'heritable-forager' ? validateGeneticsParameters(this.config.controllers.forager.parameters) : null;
    this.geneticsRandom = this.geneticsParameters ? new Random(geneticsSeed(this.config.seed)) : null;
    this.geneticsTracker = saved?.genetics ? GeneticsTracker.fromState(saved.genetics) : this.geneticsParameters ? new GeneticsTracker() : null;
    this.world = new World(this.config.world.width, this.config.world.height);
    this.stories = this.config.world.habitat ? new Chronicle(this.world.width, this.world.height, saved?.chronicle ?? undefined) : null;
    if (saved) {
      this.tick = saved.tick;
      this.nextId = saved.nextAgentId;
      this.random.state = saved.randomState;
      this.world.restoreTerrain(saved.terrain ?? undefined, this.config.agents.perception);
      this.world.obstacles = saved.obstacles;
      this.world.obstacleIndex.rebuild(saved.obstacles);
      this.world.food = saved.food;
      this.world.nextFoodId = saved.nextFoodId;
      this.world.nextObstacleId = saved.nextObstacleId;
      this.world.agents = saved.agents;
      this.reindex();
      this.actions = new Map(saved.actions);
      this.history = saved.history;
      Object.assign(this.counters, saved.counters);
      this.commands.push(...saved.commands);
      this.recentEvents.push(...saved.events);
      if (saved.genetics && this.geneticsRandom) {
        this.geneticsRandom.state = saved.genetics.randomState;
        this.founderGenomes.push(...saved.genetics.founders);
        this.initialGenetics = saved.genetics.initial;
        this.postFounderRandomState = saved.genetics.postFounderRandomState;
        this.geneticsHistory = saved.genetics.history;
      }
      return;
    }
    this.world.initialize(this.config, this.random);
    const total = this.config.agents.population, settings = this.config.agents;
    const counts: Record<Species, number> = { hunter: Math.floor(total * settings.hunterRatio), cooperator: Math.floor(total * settings.cooperativeRatio), random: Math.floor(total * settings.randomRatio), forager: 0 };
    counts.forager = total - counts.hunter - counts.cooperator - counts.random;
    for (const species of SPECIES) for (let i = 0; i < counts[species]; i++) this.world.agents.push(this.spawn(species));
    this.reindex(); this.history.push(this.metrics());
    this.stories?.boundary(0, this.agents, this.environment.reading, this.environment.lastRegion);
    if (this.geneticsTracker && this.geneticsRandom) {
      for (const agent of this.agents) if (agent.controller === 'heritable-forager') this.founderGenomes.push({ agentId: agent.id, lineageId: agent.lineageId!, genome: [...agent.traits.genome!] });
      this.initialGenetics = this.geneticsTracker.metrics(this.agents, 0, this.config.simulation.fixedDeltaTime);
      this.geneticsHistory.push(this.initialGenetics);
      this.postFounderRandomState = this.geneticsRandom.state;
    }
  }
  get agents(): Agent[] { return this.world.agents; }
  /** Detached tick-boundary state. Derived indexes are rebuilt during restoration. */
  checkpoint(): WorldCheckpoint {
    return structuredClone({
      format: 'traittide-world', version: 2, engineVersion: ENGINE_VERSION, geneticsVersion: GENETICS_VERSION,
      controllerVersions: Object.fromEntries([...this.controllers].map(([id, controller]) => [id, controller.version])),
      initialConfig: this.initialConfig, config: this.config, worldId: this.world.terrain?.id ?? `classic-${this.config.seed}`,
      terrain: this.world.terrain ?? null, tick: this.tick, randomState: this.random.state,
      chronicle: this.stories?.state() ?? null, environment: this.environment.checkpoint(),
      nextAgentId: this.nextId, nextFoodId: this.world.nextFoodId, nextObstacleId: this.world.nextObstacleId,
      agents: this.agents, food: [...this.world.food], obstacles: this.world.obstacles, actions: [...this.actions],
      counters: this.counters, commands: this.commands, history: this.history, events: this.recentEvents,
      genetics: this.geneticsState() ?? null,
    });
  }
  static restore(input: unknown, controllers: readonly AgentController[] = BUILTIN_CONTROLLERS): Simulation {
    const state = typeof input === 'string' ? parseCheckpoint(input, controllers) : validateCheckpoint(input, controllers);
    return new Simulation(state.config, controllers, { token: RESTORE, state });
  }
  trackStories(creatureIds: number[], familyIds: number[]): void {
    this.stories?.track(this.tick, creatureIds, familyIds, this.nextId - 1, id => this.geneticsTracker?.hasLineage(id) ?? false);
  }
  get time(): number { return this.tick * this.config.simulation.fixedDeltaTime; }
  private spawn(species: Species, parent?: Agent, energy?: number, placement?: Vec2): Agent {
    const a = this.config.agents, angle = this.random.range(0, Math.PI * 2), traits = parent ? { ...parent.traits, ...(parent.traits.genome ? { genome: [...parent.traits.genome] } : {}) } : {
      speed: a.speed * (species === 'hunter' ? 1.22 : 1) * this.random.range(0.9, 1.1),
      perception: a.perception * (species === 'hunter' ? 1.12 : 1), maxEnergy: species === 'hunter' ? 165 : 140,
      maxAge: a.maxAge * this.random.range(0.85, 1.15),
    };
    const agent: Agent = { ...(placement ?? this.world.freePosition(this.random, parent)), id: this.nextId++, parentId: parent?.id ?? null, generation: parent ? parent.generation + 1 : 0,
      species, controller: parent?.controller ?? this.config.controllers[species].id, vx: 0, vy: 0, angle,
      energy: energy ?? this.random.range(65, 105), health: 60, age: 0, traits,
      behavior: 'searching', targetId: null, memory: { food: null, heading: angle }, cooldown: 0,
      reproductionCooldown: parent ? 20 : this.random.range(8, 18), distance: 0,
      perceived: { food: 0, allies: 0, threats: 0 }, recentActions: ['Spawned'],
    };
    if (species === 'forager' && agent.controller === 'heritable-forager' && this.geneticsParameters && this.geneticsRandom && this.geneticsTracker) {
      const parameters = this.geneticsParameters;
      agent.traits.genome = parent
        ? inheritGenome(parent.traits.genome!, this.geneticsRandom, parameters.mutationRate, parameters.mutationMagnitude)
        : founderGenome(this.geneticsRandom, parameters.founderSpread);
      agent.lineageId = parent ? parent.lineageId : agent.id;
      this.geneticsTracker.onBirth(agent, parent, placement ? this.tick : undefined);
    }
    this.stories?.origin(parent ? this.tick + 1 : this.tick, parent ? 'birth' : placement ? 'introduced' : 'founder', agent, parent);
    return agent;
  }
  private reindex(): void { this.world.agentIndex.rebuild(this.agents); this.byId = new Map(this.agents.map(a => [a.id, a])); }
  /** Observations are detached copies, never references to mutable world entities. */
  observe(agent: Agent): AgentObservation {
    const nearby = this.world.agentIndex.query(agent.x, agent.y, agent.traits.perception)
      .filter(a => a.id !== agent.id && a.health > 0 && a.energy > 0).sort((a, b) => distance(agent, a) - distance(agent, b) || a.id - b.id);
    const view = (a: Agent): AgentView => ({ id: a.id, x: a.x, y: a.y, species: a.species, energy: a.energy, health: a.health, foodMemory: a.memory.food ? { ...a.memory.food } : null });
    const isHunter = agent.species === 'hunter';
    const food = this.world.foodIndex.query(agent.x, agent.y, agent.traits.perception).filter(f => f.amount >= 1).sort((a, b) => distance(agent, a) - distance(agent, b) || a.id - b.id).slice(0, 24).map(f => ({ ...f }));
    const allies = nearby.filter(a => isHunter ? a.species === 'hunter' : a.species !== 'hunter').slice(0, 24).map(view);
    const threats = isHunter ? [] : nearby.filter(a => a.species === 'hunter').slice(0, 24).map(view);
    const prey = isHunter ? nearby.filter(a => a.species !== 'hunter' && !this.world.protectedFromHunting(a)).slice(0, 24).map(view) : [];
    return { tick: this.tick, dt: this.config.simulation.fixedDeltaTime, self: copyAgent(agent), food, allies, threats, prey,
      obstacles: this.world.obstacleIndex.query(agent.x, agent.y, agent.traits.perception).slice(0, 16).map(o => ({ ...o })),
      ...(this.world.terrain ? { terrain: this.world.terrainObservation(agent, agent.traits.perception) } : {}),
      world: { width: this.world.width, height: this.world.height }, reproductionThreshold: this.config.agents.reproductionThreshold };
  }
  applyEnvironment(values: LiveParameters): void {
    const clean = validateLive(values);
    if (this.commands.length >= 10000) throw new Error('Live command limit reached (10,000). Export this run and start another.');
    if (clean.regeneration !== undefined) this.config.resources.regeneration = clean.regeneration;
    if (clean.metabolism !== undefined) this.config.agents.metabolism = clean.metabolism;
    if (clean.predatorEfficiency !== undefined) this.config.agents.predatorEfficiency = clean.predatorEfficiency;
    this.commands.push({ tick: this.tick, type: 'environment', values: clean });
    this.stories?.intervention(this.commands[this.commands.length - 1], this.commands.length - 1);
  }
  applyHabitat(values: HabitatEdit): void {
    if (this.commands.length >= 10000) throw new Error('Live command limit reached (10,000).');
    const transaction = prepareHabitatEdit(this.world, this.config, this.counters.introductions ?? 0, values, (species, point) => {
      this.world.agents.push(this.spawn(species, undefined, undefined, point));
      this.counters.introductions = (this.counters.introductions ?? 0) + 1;
    });
    transaction.apply();
    if (transaction.edit.tool === 'introduce') this.reindex();
    this.commands.push({ tick: this.tick, type: 'habitat', values: transaction.edit });
    this.stories?.intervention(this.commands[this.commands.length - 1], this.commands.length - 1);
  }
  step(count = 1): void {
    if (!Number.isInteger(count) || count < 0 || count > MAX_WORLD_TICKS) throw new Error('Tick count must be an integer from 0 to 10,000,000.');
    if (this.tick + count > MAX_WORLD_TICKS) throw new Error('This world has a limit of 10,000,000 ticks. Save or export the current world.');
    for (let n = 0; n < count; n++) this.stepOne();
  }
  private stepOne(): void {
    const dt = this.config.simulation.fixedDeltaTime;
    for (const food of this.world.food) {
      const growth = this.config.resources.regeneration * dt * this.world.regenerationFactor(food);
      const pressure = pressureFactor(this.config, this.environment.reading, this.world.terrain, food);
      food.amount = Math.min(food.capacity, food.amount + growth * pressure);
    }
    this.reindex();
    // All decisions see positions at the start of the tick; effects apply in ascending identity order.
    for (const a of this.agents) {
      if (!this.actions.has(a.id) || (this.tick + a.id) % this.config.simulation.decisionInterval === 0) {
        const observation = this.observe(a);
        const controller = this.controllers.get(a.controller)!;
        const action = controller.decide(observation, { random: this.random.next, parameters: Object.freeze({ ...this.config.controllers[a.species].parameters }) });
        this.actions.set(a.id, this.validateAction(action));
        a.perceived = { food: observation.food.length, allies: observation.allies.length, threats: observation.threats.length };
      }
    }
    for (const a of this.agents) {
      if (a.energy <= 0 || a.health <= 0) continue;
      const action = this.actions.get(a.id)!;
      if (a.behavior !== action.behavior) { a.recentActions.push(`${this.time.toFixed(1)}s · ${action.behavior}`); if (a.recentActions.length > 6) a.recentActions.shift(); }
      a.behavior = action.behavior; a.targetId = action.targetId ?? null;
      if (action.remember !== undefined) a.memory.food = action.remember ? { ...action.remember } : null;
      if (action.heading !== undefined) a.memory.heading = action.heading;
      const magnitude = hypot(action.steering.x, action.steering.y) || 1;
      const vx = action.steering.x / magnitude * a.traits.speed * action.throttle, vy = action.steering.y / magnitude * a.traits.speed * action.throttle;
      const next = this.world.move(a, { x: vx * dt, y: vy * dt });
      const moved = distance(a, next); a.vx = (next.x - a.x) / dt; a.vy = (next.y - a.y) / dt;
      a.x = next.x; a.y = next.y; if (moved > 0.001) a.angle = atan2(a.vy, a.vx);
      a.distance += moved; this.counters.distanceTotal += moved;
      a.energy -= this.config.agents.metabolism * dt + moved * 0.015;
      a.age += dt; a.cooldown = Math.max(0, a.cooldown - dt); a.reproductionCooldown = Math.max(0, a.reproductionCooldown - dt);
      this.counters.behaviorSeconds[a.behavior] += dt;
    }
    const children: Agent[] = [];
    for (const a of this.agents) {
      if (a.energy <= 0 || a.health <= 0 || a.age >= a.traits.maxAge) continue;
      const action = this.actions.get(a.id)!;
      if (action.eat !== undefined && a.species !== 'hunter') {
        const food = this.world.foodWithId(action.eat);
        if (food && distance(a, food) <= 10 && food.amount > 0 && a.energy < a.traits.maxEnergy) {
          const amount = Math.min(food.amount, 24 * dt, a.traits.maxEnergy - a.energy);
          food.amount -= amount; a.energy += amount; this.counters.foodConsumed += amount; this.counters.feedingEvents++;
          this.recordEvent('feeding', a);
          this.stories?.interaction(this.tick + 1, 'feeding', a);
        }
      }
      if (action.attack !== undefined && a.species === 'hunter' && a.cooldown <= 0) {
        const prey = this.byId.get(action.attack);
        if (prey && prey.species !== 'hunter' && !this.world.protectedFromHunting(prey) && prey.energy > 0 && prey.health > 0 && distance(a, prey) <= 13) {
          prey.health -= 32; a.energy -= 1; a.cooldown = 0.65;
          this.recordEvent('hunting', a);
          if (prey.health <= 0) { a.energy = Math.min(a.traits.maxEnergy, a.energy + Math.max(0, prey.energy) * this.config.agents.predatorEfficiency); this.counters.huntingEvents++; }
        }
      }
      if (action.share !== undefined && a.species === 'cooperator' && a.cooldown <= 0) {
        const ally = this.byId.get(action.share);
        if (ally && ally.id !== a.id && ally.species !== 'hunter' && ally.energy > 0 && ally.health > 0 && distance(a, ally) <= 18 && a.energy > 60) {
          const amount = Math.min(12, a.energy - 60, ally.traits.maxEnergy - ally.energy);
          if (amount > 0) { a.energy -= amount; ally.energy += amount; a.cooldown = 1; this.counters.sharingEvents++; this.counters.energyShared += amount; this.recordEvent('sharing', a); this.stories?.interaction(this.tick + 1, 'sharing', a); }
        }
      }
      const threshold = this.config.agents.reproductionThreshold * (a.species === 'hunter' ? 1.1 : 1);
      if (action.reproduce && a.energy >= threshold && a.reproductionCooldown <= 0 && this.agents.length + children.length < this.config.simulation.maxPopulation) {
        // Eight units dissipate; remaining energy is partitioned, never created.
        const remaining = a.energy - 8, childEnergy = remaining * 0.45;
        a.energy = remaining - childEnergy; a.reproductionCooldown = 20;
        const child = this.spawn(a.species, a, childEnergy);
        children.push(child); this.counters.births++; this.recordEvent('birth', child);
      }
    }
    const alive: Agent[] = [];
    for (const a of this.agents) {
      if (a.health <= 0 || a.energy <= 0 || a.age >= a.traits.maxAge) {
        this.counters.deaths++; this.counters.survivalTotal += a.age;
        this.recordEvent('death', a);
        const cause: DeathCause = a.health <= 0 ? 'predation' : a.energy <= 0 ? 'starvation' : 'old age';
        this.counters[cause === 'old age' ? 'oldAge' : cause]++;
        this.actions.delete(a.id);
        const extinct = this.geneticsTracker?.onDeath(a, this.tick + 1) ?? false;
        this.stories?.death(this.tick + 1, a, cause, extinct);
      } else alive.push(a);
    }
    this.world.agents = alive.concat(children); this.tick++;
    this.environment.advance(this.tick);
    this.stories?.boundary(this.tick, this.agents, this.environment.reading, this.environment.lastRegion);
    while (this.recentEvents.length && this.tick - this.recentEvents[0].tick >= 48) this.recentEvents.shift();
    if (this.tick % this.config.simulation.sampleInterval === 0) { this.history.push(this.metrics()); if (this.history.length > this.config.simulation.historyLimit) this.history.shift(); }
    if (this.geneticsTracker && this.tick % this.config.simulation.sampleInterval === 0) {
      this.geneticsHistory.push(this.geneticsTracker.metrics(this.agents, this.tick, dt));
      if (this.geneticsHistory.length > this.config.simulation.historyLimit) this.geneticsHistory.shift();
    }
  }
  private validateAction(action: AgentAction): AgentAction {
    if (!action || !action.steering || !Number.isFinite(action.steering.x) || !Number.isFinite(action.steering.y) || !Number.isFinite(action.throttle)) throw new Error('Controller produced an invalid movement action.');
    if (!['searching', 'foraging', 'fleeing', 'hunting', 'resting', 'sharing'].includes(action.behavior)) throw new Error('Controller produced an invalid behavior.');
    for (const id of [action.eat, action.attack, action.share, action.targetId]) if (id !== undefined && id !== null && (!Number.isInteger(id) || id < 0)) throw new Error('Controller produced an invalid target.');
    if (action.heading !== undefined && (!Number.isFinite(action.heading) || Math.abs(action.heading) > 1e6)) throw new Error('Controller produced an invalid heading. Expected a finite angle within ±1,000,000 radians.');
    const memory = action.remember;
    if (memory !== undefined && memory !== null && (
      typeof memory !== 'object' || !Number.isFinite(memory.x) || !Number.isFinite(memory.y)
      || memory.x < 0 || memory.x > this.world.width || memory.y < 0 || memory.y > this.world.height
      || !Number.isInteger(memory.id) || memory.id < 0 || !Number.isInteger(memory.seenTick) || memory.seenTick < 0
    )) throw new Error('Controller produced invalid memory.');
    return { ...action,
      steering: { x: clamp(action.steering.x, -1e6, 1e6), y: clamp(action.steering.y, -1e6, 1e6) },
      throttle: clamp(action.throttle, 0, 1),
      remember: memory ? { id: memory.id, x: memory.x, y: memory.y, seenTick: memory.seenTick } : memory,
    };
  }
  metrics(): Metrics { return collectMetrics(this.tick, this.config.simulation.fixedDeltaTime, this.agents, this.world.food, this.counters, this.initialConfig.agents.population); }
  snapshot(): SimulationSnapshot { return { environment: { ...this.environment.reading }, tick: this.tick, time: this.time, config: cloneConfig(this.config), agents: this.agents.map(copyAgent), food: this.world.food.map(f => ({ ...f })), obstacles: this.world.obstacles.map(o => ({ ...o })), metrics: this.metrics(), history: this.history,
    ...(this.stories ? { chronicle: this.stories.view(), events: this.recentEvents.map(event => ({ ...event })) } : {}),
    ...(this.world.terrain ? { terrainId: this.world.terrain.id, terrainRevision: this.world.terrain.revision ?? 0 } : {}),
    ...(this.geneticsTracker && this.initialGenetics ? {
      genetics: this.geneticsTracker.metrics(this.agents, this.tick, this.config.simulation.fixedDeltaTime),
      geneticsResearch: { initial: structuredClone(this.initialGenetics), history: researchHistory(this.geneticsHistory), retainedSamples: this.geneticsHistory.length,
        lineages: this.geneticsTracker.lineages(), founders: structuredClone(this.founderGenomes) },
    } : {}) }; }
  geneticsState(): GeneticsState | undefined {
    if (!this.geneticsTracker || !this.geneticsRandom || !this.geneticsParameters || !this.initialGenetics) return undefined;
    return {
      version: 1, parameters: { ...this.geneticsParameters }, seed: geneticsSeed(this.config.seed), initialRandomState: geneticsSeed(this.config.seed), postFounderRandomState: this.postFounderRandomState, randomState: this.geneticsRandom.state,
      initial: structuredClone(this.initialGenetics), final: this.geneticsTracker.metrics(this.agents, this.tick, this.config.simulation.fixedDeltaTime),
      history: structuredClone(this.geneticsHistory), lineages: this.geneticsTracker.lineages(), founders: structuredClone(this.founderGenomes),
      livingAgents: this.agents.filter(a => a.controller === 'heritable-forager').map(a => ({ agentId: a.id, parentId: a.parentId, lineageId: a.lineageId!, generation: a.generation, genome: [...a.traits.genome!] })),
    };
  }
  stateHash(): string {
    // FNV-1a is a compact regression fingerprint, not a cryptographic checksum.
    const text = JSON.stringify({ tick: this.tick, random: this.random.state, nextId: this.nextId, config: this.config, agents: this.agents, food: this.world.food, counters: this.counters, actions: [...this.actions],
      ...(this.environment.mode === 'seasonal' ? { environment: this.environment.checkpoint() } : {}),
      ...(this.world.terrain ? { terrain: this.world.terrain, obstacles: this.world.obstacles } : {}),
      ...(this.geneticsRandom && this.geneticsTracker ? { genetics: { random: this.geneticsRandom.state, lineages: this.geneticsTracker.lineages(), metrics: this.geneticsTracker.metrics(this.agents, this.tick, this.config.simulation.fixedDeltaTime) } } : {}) });
    let hash = 2166136261; for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619); }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }
  result(createdAt = new Date().toISOString()): ExperimentResult {
    return { format: 'traittide-result', version: 2, environment: this.environment.evidence(), engineVersion: ENGINE_VERSION, controllerVersions: Object.fromEntries([...this.controllers].map(([id, c]) => [id, c.version])), name: this.initialConfig.name, createdAt,
      config: cloneConfig(this.initialConfig), commands: structuredClone(this.commands), ticks: this.tick, summary: this.metrics(), series: [...this.history], stateHash: this.stateHash(),
      ...(this.world.terrain && this.stories ? { worldId: this.world.terrain.id, chronicle: this.stories.evidence() } : {}),
      ...(this.geneticsTracker ? { genetics: this.geneticsState()! } : {}) };
  }
}
