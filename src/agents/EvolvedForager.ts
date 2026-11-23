import type { AgentAction, AgentController, AgentObservation, Vec2 } from '../engine/types';
import { cos, hypot, sin } from '../engine/math';
import { DEFAULT_GENOME, genomeToParameters, type EvolvedParameters } from '../evolution/Genome';
import { groundSteering } from './groundSteering';

const DEFAULT_PARAMETERS = genomeToParameters(DEFAULT_GENOME);

function direction(from: Vec2, to: Vec2): Vec2 {
  const x = to.x - from.x, y = to.y - from.y, length = hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

function navigate(observation: AgentObservation, action: AgentAction): AgentAction {
  if (action.throttle === 0) return action;
  const self = observation.self;
  let { x, y } = action.steering;
  const margin = 35;
  if (self.x < margin) x += 1.5;
  if (self.x > observation.world.width - margin) x -= 1.5;
  if (self.y < margin) y += 1.5;
  if (self.y > observation.world.height - margin) y -= 1.5;
  for (const obstacle of observation.obstacles) {
    const distance = hypot(self.x - obstacle.x, self.y - obstacle.y);
    if (distance < obstacle.radius + 30) {
      const away = direction(obstacle, self), strength = (obstacle.radius + 30 - distance) / 16;
      x += away.x * strength - away.y * 0.6;
      y += away.y * strength + away.x * 0.6;
    }
  }
  return { ...action, steering: groundSteering(observation, { x, y }) };
}

/** Shared policy depends only on its supplied observation, randomness, and parameters. */
export function decideForager(observation: AgentObservation, random: () => number, parameters: EvolvedParameters): AgentAction {
    const self = observation.self;
    const reproduce = self.energy >= observation.reproductionThreshold * parameters.reproductionPreference;
    const threatRadius = self.traits.perception * parameters.threatDistance;
    const threat = observation.threats.find(candidate => hypot(candidate.x - self.x, candidate.y - self.y) <= threatRadius);
    const food = observation.food.find(candidate => candidate.amount >= 1);
    const foodDistance = food ? hypot(food.x - self.x, food.y - self.y) : Infinity;
    let memory = self.memory.food;
    if (food) memory = { id: food.id, x: food.x, y: food.y, seenTick: observation.tick };
    else if (memory && ((observation.tick - memory.seenTick) * observation.dt >= parameters.memorySeconds || hypot(memory.x - self.x, memory.y - self.y) <= 10)) memory = null;

    // Rest preserves reserves but cannot suspend metabolism, age, or predation.
    if (!threat && foodDistance > 8 && self.energy >= self.traits.maxEnergy * parameters.restEnergy) {
      return { steering: { x: 0, y: 0 }, throttle: 0, behavior: 'resting', remember: memory, reproduce };
    }

    // Bounded angles avoid accumulating large values during long experiments.
    const perturbed = self.memory.heading + (random() - 0.5) * parameters.explorationRandomness;
    const heading = ((perturbed + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    const target = food ?? memory;
    const steering = { x: cos(heading) * (target ? 0.25 : 1), y: sin(heading) * (target ? 0.25 : 1) };
    if (target) {
      const toward = direction(self, target);
      steering.x += toward.x * parameters.foodAttraction;
      steering.y += toward.y * parameters.foodAttraction;
    }
    if (threat) {
      const distance = hypot(threat.x - self.x, threat.y - self.y);
      const away = direction(threat, self);
      const strength = parameters.threatAvoidance * (1.25 - distance / threatRadius);
      steering.x += away.x * strength;
      steering.y += away.y * strength;
    }
    return navigate(observation, {
      steering,
      throttle: threat ? Math.min(1, parameters.movementThrottle + 0.2) : foodDistance <= 8 ? 0 : parameters.movementThrottle,
      behavior: threat ? 'fleeing' : food ? 'foraging' : 'searching',
      targetId: threat?.id ?? target?.id ?? null,
      eat: food?.id, remember: memory, heading, reproduce,
    });
}

/** One population-wide policy; individual heritable genomes use the same decision rule. */
export const evolvedForager: AgentController = {
  id: 'evolved-forager', version: '1.1.0',
  decide(observation, context) {
    // Experiment validation checks complete imported parameters once, before execution.
    // Defaults also make direct interface use useful for controller-level experiments.
    const parameters = { ...DEFAULT_PARAMETERS, ...context.parameters };
    return decideForager(observation, context.random, parameters);
  },
};
