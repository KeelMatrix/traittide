import type { Agent, AgentObservation, AgentView, ExperimentConfig, Food } from './types';
import type { World } from './World';

export function copyAgent(a: Agent): Agent {
  return {
    ...a,
    traits: { ...a.traits, ...(a.traits.genome ? { genome: [...a.traits.genome] } : {}) },
    memory: { ...a.memory, food: a.memory.food ? { ...a.memory.food } : null },
    perceived: { ...a.perceived },
    recentActions: [...a.recentActions],
  };
}

const LIMIT = 24;
interface Neighbor<T> { item: T; distance: number }

// Retain a short sorted prefix. Once full, a more distant candidate costs
// one comparison. Compare rounded distances as before, then break ties by ID.
function retainNearest<T extends { id: number }>(list: Neighbor<T>[], item: T, distanceSquared: number): void {
  const distance = Math.sqrt(distanceSquared);
  let i = list.length;
  while (i > 0) {
    const previous = list[i - 1];
    if (previous.distance < distance || (previous.distance === distance && previous.item.id < item.id)) break;
    if (i < LIMIT) list[i] = previous;
    i--;
  }
  if (i < LIMIT) list[i] = { item, distance };
}

function view({ item: a }: Neighbor<Agent>): AgentView {
  return {
    id: a.id, x: a.x, y: a.y, species: a.species, energy: a.energy, health: a.health,
    foodMemory: a.memory.food ? { ...a.memory.food } : null,
  };
}

/** Only detached, bounded views cross the controller boundary. */
export function observeAgent(world: World, config: ExperimentConfig, tick: number, agent: Agent): AgentObservation {
  const { x, y, traits: { perception } } = agent;
  const hunter = agent.species === 'hunter';
  const allies: Neighbor<Agent>[] = [], others: Neighbor<Agent>[] = [], food: Neighbor<Food>[] = [];
  world.agentIndex.visit(x, y, perception, (other, d2) => {
    if (other.id === agent.id || other.health <= 0 || other.energy <= 0) return;
    if ((other.species === 'hunter') === hunter) retainNearest(allies, other, d2);
    else if (!hunter || !world.protectedFromHunting(other)) retainNearest(others, other, d2);
  });
  world.foodIndex.visit(x, y, perception, (source, d2) => {
    if (source.amount >= 1) retainNearest(food, source, d2);
  });

  return {
    tick, dt: config.simulation.fixedDeltaTime, self: copyAgent(agent),
    food: food.map(({ item }) => ({ ...item })), allies: allies.map(view),
    threats: hunter ? [] : others.map(view), prey: hunter ? others.map(view) : [],
    obstacles: world.obstacleIndex.query(x, y, perception).slice(0, 16).map(o => ({ ...o })),
    ...(world.terrain ? { terrain: world.terrainObservation(agent, perception) } : {}),
    world: { width: world.width, height: world.height },
    reproductionThreshold: config.agents.reproductionThreshold,
  };
}
