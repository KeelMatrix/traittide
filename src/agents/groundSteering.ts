import type { AgentObservation, Vec2 } from '../engine/types';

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
