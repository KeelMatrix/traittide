import { hypot } from '../engine/math';
import type { AgentAction, AgentObservation, Vec2 } from '../engine/types';

export function direction(from: Vec2, to: Vec2): Vec2 {
  const x = to.x - from.x, y = to.y - from.y, length = hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

/** Fixed policies steer away from boundaries only while wandering.
 * Evolved policies do so whenever moving, including during pursuit. */
export function avoidWalls(o: AgentObservation, { x, y }: Vec2): Vec2 {
  const margin = 35;
  if (o.self.x < margin) x += 1.5;
  if (o.self.x > o.world.width - margin) x -= 1.5;
  if (o.self.y < margin) y += 1.5;
  if (o.self.y > o.world.height - margin) y -= 1.5;
  return { x, y };
}

export function avoidObstacles(o: AgentObservation, action: AgentAction): AgentAction {
  if (action.throttle <= 0) return action;
  let { x, y } = action.steering;
  for (const obstacle of o.obstacles) {
    const d = hypot(o.self.x - obstacle.x, o.self.y - obstacle.y);
    if (d < obstacle.radius + 30) {
      const away = direction(obstacle, o.self), strength = (obstacle.radius + 30 - d) / 16;
      // Add a tangential component to help steer around circular walls.
      x += away.x * strength - away.y * 0.6;
      y += away.y * strength + away.x * 0.6;
    }
  }
  return { ...action, steering: groundSteering(o, { x, y }) };
}

/** Eight short terrain probes are part of the creature's local observation.
 * Keep continuous steering in open ground. At a bank choose the clear probe
 * closest to the intended direction, in fixed compass order for ties. */
export function groundSteering(o: AgentObservation, steering: Vec2): Vec2 {
  if (!o.terrain || (!steering.x && !steering.y)) return steering;
  let best = -Infinity, clear = -Infinity, intendedClear = false, direction: Vec2 = { x: 0, y: 0 };
  for (const probe of o.terrain.probes) {
    const alignment = probe.x * steering.x + probe.y * steering.y;
    if (alignment > best) { best = alignment; intendedClear = probe.available; }
    if (probe.available && alignment > clear) { clear = alignment; direction = { x: probe.x, y: probe.y }; }
  }
  return intendedClear ? steering : direction;
}
