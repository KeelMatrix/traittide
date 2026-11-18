import { describe, expect, it } from 'vitest';
import { evolvedForager } from '../agents/EvolvedForager';
import { heritableForager } from '../agents/HeritableForager';
import { Random } from '../engine/Random';
import { Simulation } from '../engine/Simulation';
import type { AgentAction, AgentObservation } from '../engine/types';
import { cloneConfig, DEFAULT_CONFIG } from '../experiments/config';
import { cloneGenome, DEFAULT_GENOME, genomeToParameters, randomGenome, type Genome } from '../evolution/Genome';

function observation(genome: Genome = DEFAULT_GENOME, changes: Partial<AgentObservation> = {}): AgentObservation {
  const config = cloneConfig(DEFAULT_CONFIG);
  config.agents.population = 1;
  config.agents.hunterRatio = config.agents.cooperativeRatio = config.agents.randomRatio = 0;
  config.world = { width: 500, height: 500, obstacles: 0 };
  config.resources.count = 0;
  const simulation = new Simulation(config), agent = simulation.agents[0];
  Object.assign(agent, { x: 250, y: 250, energy: 50, angle: Math.PI / 2 });
  agent.memory.heading = Math.PI / 2;
  agent.traits.genome = cloneGenome(genome);
  return { ...simulation.observe(agent), ...changes };
}

const food = { id: 7, x: 290, y: 250, amount: 20, capacity: 28 };
const threat = { id: 99, x: 270, y: 250, species: 'hunter' as const, energy: 80, health: 60, foodMemory: null };
const decide = (input: AgentObservation, random = () => 0.75) => heritableForager.decide(input, { random, parameters: {} });

function finiteAction(action: AgentAction): void {
  expect(Number.isFinite(action.steering.x)).toBe(true);
  expect(Number.isFinite(action.steering.y)).toBe(true);
  expect(Number.isFinite(action.throttle)).toBe(true);
  expect(action.throttle).toBeGreaterThanOrEqual(0);
  expect(action.throttle).toBeLessThanOrEqual(1);
  if (action.heading !== undefined) expect(Number.isFinite(action.heading)).toBe(true);
  if (action.remember) {
    expect(Number.isFinite(action.remember.x)).toBe(true);
    expect(Number.isFinite(action.remember.y)).toBe(true);
  }
}

describe('heritable individual policy', () => {
  it('matches the original evolved policy and consumes the same random draws for the same genome', () => {
    const random = new Random(91);
    for (let index = 0; index < 32; index++) {
      const genome = randomGenome(random);
      const inputs = [
        observation(genome),
        observation(genome, { food: [food] }),
        observation(genome, { food: [food], threats: [threat] }),
      ];
      for (const input of inputs) {
        const individualRandom = new Random(index), fixedRandom = new Random(index);
        const expected = evolvedForager.decide(input, { random: fixedRandom.next, parameters: genomeToParameters(genome) });
        expect(decide(input, individualRandom.next)).toEqual(expected);
        expect(individualRandom.state).toBe(fixedRandom.state);
      }
    }
  });

  it('expresses individual movement genes instead of a shared configuration policy', () => {
    const slowGenome = cloneGenome(DEFAULT_GENOME), fastGenome = cloneGenome(DEFAULT_GENOME);
    slowGenome[4] = 0;
    fastGenome[4] = 1;
    const slow = observation(slowGenome, { food: [food] });
    const fast = observation(fastGenome, { food: [food] });
    expect(decide(slow).throttle).toBe(0.25);
    expect(decide(fast).throttle).toBe(1);
    expect(heritableForager.decide(slow, { random: () => 0.75, parameters: genomeToParameters(fastGenome) })).toEqual(decide(slow));
  });

  it('seeks observed food and flees an observed nearby threat', () => {
    const seeking = decide(observation(DEFAULT_GENOME, { food: [food] }));
    expect(seeking.behavior).toBe('foraging');
    expect(seeking.steering.x).toBeGreaterThan(0);
    expect(seeking.eat).toBe(food.id);
    const escaping = decide(observation(DEFAULT_GENOME, { food: [food], threats: [threat] }));
    expect(escaping.behavior).toBe('fleeing');
    expect(escaping.steering.x).toBeLessThan(0);
    expect(escaping.targetId).toBe(threat.id);
  });

  it.each([
    ['missing', undefined], ['empty', []], ['short', [0, 0, 0]],
    ['NaN', [NaN, 0, 0, 0, 0, 0, 0, 0]], ['infinite', [Infinity, 0, 0, 0, 0, 0, 0, 0]],
    ['negative', [-0.01, 0, 0, 0, 0, 0, 0, 0]], ['above one', [1.01, 0, 0, 0, 0, 0, 0, 0]],
  ] as const)('rejects a %s individual genome', (_name, invalid) => {
    const input = observation();
    input.self.traits.genome = invalid === undefined ? undefined : [...invalid];
    expect(() => decide(input)).toThrow(/Genome/);
  });

  it('keeps observations and genomes immutable with finite actions at gene boundaries and overlapping geometry', () => {
    const random = new Random(237);
    const genomes: Genome[] = [Array(8).fill(0) as Genome, Array(8).fill(1) as Genome, DEFAULT_GENOME];
    for (let index = 0; index < 64; index++) genomes.push(randomGenome(random));
    for (const genome of genomes) {
      const inputs = [
        observation(genome),
        observation(genome, { food: [food], threats: [threat] }),
        observation(genome, { food: [{ ...food, x: 250 }], threats: [{ ...threat, x: 250 }], obstacles: [{ id: 2, x: 250, y: 250, radius: 20 }] }),
      ];
      for (const input of inputs) {
        const before = JSON.stringify(input);
        finiteAction(decide(input, random.next));
        expect(JSON.stringify(input)).toBe(before);
      }
    }
  });
});
