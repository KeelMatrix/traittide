import { describe, expect, it } from 'vitest';
import { evolvedForager } from '../agents/EvolvedForager';
import { Random } from '../engine/Random';
import { Simulation } from '../engine/Simulation';
import type { AgentAction, AgentObservation, AgentView } from '../engine/types';
import { cloneConfig, DEFAULT_CONFIG, validateConfig } from '../experiments/config';
import { cloneGenome, DEFAULT_GENOME, GENE_DEFINITIONS, genomeToParameters, randomGenome, type Genome } from '../evolution/Genome';

function observation(changes: Partial<AgentObservation> = {}): AgentObservation {
  const config = cloneConfig(DEFAULT_CONFIG);
  config.agents.population = 1;
  config.agents.hunterRatio = config.agents.cooperativeRatio = config.agents.randomRatio = 0;
  config.world = { width: 500, height: 500, obstacles: 0 };
  config.resources.count = 0;
  const simulation = new Simulation(config), agent = simulation.agents[0];
  Object.assign(agent, { x: 250, y: 250, energy: 50, angle: Math.PI / 2 });
  agent.memory.heading = Math.PI / 2;
  return { ...simulation.observe(agent), ...changes };
}

const threat = (x = 280, y = 250): AgentView => ({ id: 99, x, y, species: 'hunter', energy: 80, health: 60, foodMemory: null });
const food = (x = 290, y = 250) => ({ id: 4, x, y, amount: 20, capacity: 28 });
const decide = (input: AgentObservation, genome: Genome = DEFAULT_GENOME, draw = 0.5) => evolvedForager.decide(input, { random: () => draw, parameters: genomeToParameters(genome) });
const normalizedX = (action: AgentAction) => action.steering.x / (Math.sqrt(action.steering.x ** 2 + action.steering.y ** 2) || 1);

function changedGene(index: number, value: number): Genome {
  const genome = cloneGenome(DEFAULT_GENOME);
  genome[index] = value;
  return genome;
}

function assertFiniteAction(action: AgentAction): void {
  expect(Number.isFinite(action.steering.x)).toBe(true);
  expect(Number.isFinite(action.steering.y)).toBe(true);
  expect(Number.isFinite(action.throttle)).toBe(true);
  expect(action.throttle).toBeGreaterThanOrEqual(0);
  expect(action.throttle).toBeLessThanOrEqual(1);
  if (action.heading !== undefined) expect(Number.isFinite(action.heading)).toBe(true);
}

describe('each genome dimension changes a behavioral decision', () => {
  it('food attraction changes actual steering direction after engine normalization', () => {
    const input = observation({ food: [food()] });
    expect(normalizedX(decide(input, changedGene(0, 1)))).toBeGreaterThan(normalizedX(decide(input, changedGene(0, 0))));
  });

  it('threat avoidance changes actual escape direction', () => {
    const input = observation({ threats: [threat()] });
    expect(normalizedX(decide(input, changedGene(1, 1)))).toBeLessThan(normalizedX(decide(input, changedGene(1, 0))));
  });

  it('threat distance controls activation within legitimate perception', () => {
    const input = observation({ threats: [threat(310)] });
    expect(decide(input, changedGene(2, 0)).behavior).toBe('searching');
    expect(decide(input, changedGene(2, 1)).behavior).toBe('fleeing');
  });

  it('exploration randomness changes heading for the same random draw', () => {
    const input = observation();
    const gentle = decide(input, changedGene(3, 0), 0.75), strong = decide(input, changedGene(3, 1), 0.75);
    expect(strong.heading).not.toBe(gentle.heading);
    expect(normalizedX(strong)).not.toBe(normalizedX(gentle));
  });

  it('movement throttle changes requested speed', () => {
    const input = observation({ food: [food()] });
    expect(decide(input, changedGene(4, 0)).throttle).toBe(0.25);
    expect(decide(input, changedGene(4, 1)).throttle).toBe(1);
  });

  it('rest threshold controls reserve management', () => {
    const input = observation();
    const wellFed = { ...input, self: { ...input.self, energy: 100 } };
    expect(decide(wellFed, changedGene(5, 0)).behavior).toBe('resting');
    expect(decide(wellFed, changedGene(5, 1)).throttle).toBeGreaterThan(0);
  });

  it('memory retention changes whether old observed food is pursued', () => {
    const input = observation({ tick: 300 });
    input.self.memory.food = { id: 4, x: 290, y: 250, seenTick: 150 };
    expect(decide(input, changedGene(6, 0)).remember).toBeNull();
    expect(decide(input, changedGene(6, 1)).targetId).toBe(4);
  });

  it('reproduction preference delays birth requests above the engine minimum', () => {
    const input = observation();
    const fertile = { ...input, self: { ...input.self, energy: 125 } };
    expect(decide(fertile, changedGene(7, 0)).reproduce).toBe(true);
    expect(decide(fertile, changedGene(7, 1)).reproduce).toBe(false);
    expect(GENE_DEFINITIONS).toHaveLength(8);
  });
});

describe('evolved forager contracts', () => {
  it('seeks observed food, records its location, and stops in eating range', () => {
    const approach = decide(observation({ tick: 50, food: [food()] }));
    expect(approach.behavior).toBe('foraging');
    expect(approach.steering.x).toBeGreaterThan(0);
    expect(approach.remember).toEqual({ id: 4, x: 290, y: 250, seenTick: 50 });
    expect(decide(observation({ food: [food(255)] }))).toMatchObject({ eat: 4, throttle: 0 });
  });

  it('default policy flees a nearby threat even when food lies beyond it', () => {
    const action = decide(observation({ threats: [threat(270)], food: [food()] }));
    expect(action.behavior).toBe('fleeing');
    expect(action.steering.x).toBeLessThan(0);
    expect(action.targetId).toBe(99);
  });

  it('does not mutate observations, memories, or controller parameters', () => {
    const input = observation({ tick: 200, threats: [threat()], food: [food()] });
    input.self.memory.food = { id: 3, x: 220, y: 220, seenTick: 100 };
    const parameters = genomeToParameters(DEFAULT_GENOME);
    const original = JSON.stringify({ input, parameters });
    const action = evolvedForager.decide(input, { random: () => 0.7, parameters });
    expect(JSON.stringify({ input, parameters })).toBe(original);
    expect(action.remember).not.toBe(input.self.memory.food);
    assertFiniteAction(action);
  });

  it('all sampled genomes produce finite actions at empty and overlapping geometry', () => {
    const random = new Random(73);
    const inputs = [
      observation(),
      observation({ food: [food(250, 250)] }),
      observation({ threats: [threat(250, 250)], obstacles: [{ id: 2, x: 250, y: 250, radius: 20 }], food: [food(250, 250)] }),
    ];
    for (let index = 0; index < 100; index++) {
      const genome = randomGenome(random);
      for (const input of inputs) assertFiniteAction(decide(input, genome, random.next()));
    }
  });

  it('valid exported parameters execute through simulation action validation across random genomes', () => {
    const random = new Random(42);
    for (let index = 0; index < 20; index++) {
      const config = cloneConfig(DEFAULT_CONFIG);
      config.seed = index;
      config.agents.population = 8;
      config.agents.hunterRatio = 0.25;
      config.agents.cooperativeRatio = config.agents.randomRatio = 0;
      config.resources.count = 12;
      config.world = { width: 500, height: 500, obstacles: 2 };
      config.controllers.forager = { id: evolvedForager.id, parameters: genomeToParameters(randomGenome(random)) };
      const imported = validateConfig(JSON.parse(JSON.stringify(config)));
      const simulation = new Simulation(imported);
      simulation.step(120);
      expect(simulation.tick).toBe(120);
      expect(simulation.agents.some(agent => agent.controller === evolvedForager.id)).toBe(true);
      for (const agent of simulation.agents) {
        expect(Number.isFinite(agent.x)).toBe(true);
        expect(Number.isFinite(agent.y)).toBe(true);
        expect(Number.isFinite(agent.energy)).toBe(true);
      }
    }
  });
});
