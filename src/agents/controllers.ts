import type { AgentAction, AgentController, AgentObservation, ControllerContext, Vec2 } from '../engine/types';
import { hypot, sin, cos } from '../engine/math';
import { evolvedForager } from './EvolvedForager';
import { heritableForager } from './HeritableForager';
import { groundSteering } from './groundSteering';

const direction = (from: Vec2, to: Vec2): Vec2 => {
  const dx = to.x - from.x, dy = to.y - from.y, length = hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
};
function wander(o: AgentObservation, c: ControllerContext): AgentAction {
  const heading = o.self.memory.heading + (c.random() - 0.5) * 0.85;
  let x = cos(heading), y = sin(heading);
  const margin = 35;
  if (o.self.x < margin) x += 1.5;
  if (o.self.x > o.world.width - margin) x -= 1.5;
  if (o.self.y < margin) y += 1.5;
  if (o.self.y > o.world.height - margin) y -= 1.5;
  return { steering: { x, y }, throttle: 0.65, behavior: 'searching', heading };
}
function avoidObstacles(o: AgentObservation, action: AgentAction): AgentAction {
  if (action.throttle <= 0) return action;
  let { x, y } = action.steering;
  for (const obstacle of o.obstacles) {
    const d = hypot(o.self.x - obstacle.x, o.self.y - obstacle.y);
    if (d < obstacle.radius + 30) {
      const away = direction(obstacle, o.self), strength = (obstacle.radius + 30 - d) / 16;
      // Tangential component prevents policies becoming stuck against a circular wall.
      x += away.x * strength - away.y * 0.6; y += away.y * strength + away.x * 0.6;
    }
  }
  return { ...action, steering: groundSteering(o, { x, y }) };
}
function forage(o: AgentObservation, c: ControllerContext, cooperative: boolean): AgentAction {
  const self = o.self;
  const threat = o.threats[0];
  if (threat) return avoidObstacles(o, { steering: direction(threat, self), throttle: 1, behavior: 'fleeing', targetId: threat.id });
  const reproduce = self.energy >= o.reproductionThreshold;
  if (cooperative && self.energy > (c.parameters.shareThreshold ?? 100)) {
    const needy = o.allies.find(a => a.species !== 'hunter' && a.energy < 45 && hypot(a.x - self.x, a.y - self.y) <= 18);
    if (needy) return { steering: { x: 0, y: 0 }, throttle: 0, behavior: 'sharing', targetId: needy.id, share: needy.id, reproduce };
  }
  const target = o.food.find(f => f.amount >= 1);
  if (target) {
    const distance = hypot(target.x - self.x, target.y - self.y);
    return avoidObstacles(o, { steering: direction(self, target), throttle: distance <= 8 ? 0 : 0.85, behavior: 'foraging', targetId: target.id, eat: target.id, remember: { id: target.id, x: target.x, y: target.y, seenTick: o.tick }, reproduce });
  }
  let memory = self.memory.food;
  if (cooperative && !memory) {
    const informed = o.allies.find(a => a.foodMemory && o.tick - a.foodMemory.seenTick < 180);
    if (informed?.foodMemory) memory = informed.foodMemory;
  }
  if (memory && o.tick - memory.seenTick < 240 && hypot(memory.x - self.x, memory.y - self.y) > 10) {
    return avoidObstacles(o, { steering: direction(self, memory), throttle: 0.7, behavior: 'searching', targetId: memory.id, remember: { ...memory }, reproduce });
  }
  if (self.energy > self.traits.maxEnergy * 0.88) return { steering: { x: 0, y: 0 }, throttle: 0, behavior: 'resting', reproduce };
  return avoidObstacles(o, { ...wander(o, c), remember: null, reproduce });
}
export const RandomController: AgentController = {
  id: 'random', version: '1.1.0',
  decide(o, c) {
    const nearby = o.food.find(f => hypot(f.x - o.self.x, f.y - o.self.y) <= 10 && f.amount > 0);
    return avoidObstacles(o, { ...wander(o, c), eat: nearby?.id, reproduce: o.self.energy >= o.reproductionThreshold });
  },
};
export const ForagerController: AgentController = { id: 'forager', version: '1.1.0', decide: (o, c) => forage(o, c, false) };
export const CooperativeController: AgentController = { id: 'cooperative', version: '1.1.0', decide: (o, c) => forage(o, c, true) };
export const HunterController: AgentController = {
  id: 'hunter', version: '1.1.0',
  decide(o, c) {
    const reproduce = o.self.energy >= o.reproductionThreshold * 1.1;
    if (o.self.energy > o.self.traits.maxEnergy * 0.85) return { steering: { x: 0, y: 0 }, throttle: 0, behavior: 'resting', reproduce };
    const prey = o.prey[0];
    if (prey) return avoidObstacles(o, { steering: direction(o.self, prey), throttle: 1, behavior: 'hunting', targetId: prey.id, attack: prey.id, reproduce });
    return avoidObstacles(o, { ...wander(o, c), throttle: 0.45, reproduce });
  },
};
export const BUILTIN_CONTROLLERS: readonly AgentController[] = [RandomController, ForagerController, CooperativeController, HunterController, evolvedForager, heritableForager];
