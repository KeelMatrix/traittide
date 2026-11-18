import type { GeneticsMetrics, GeneticsState, LineageRecord } from './Genetics';

export interface GeneticsResearchSnapshot {
  initial: GeneticsMetrics;
  history: GeneticsMetrics[];
  retainedSamples: number;
  lineages: LineageRecord[];
  founders: GeneticsState['founders'];
}

/** A bounded display preview. Full retained measurements remain available in exports. */
export function researchHistory(history: readonly GeneticsMetrics[], limit = 160): GeneticsMetrics[] {
  if (!Number.isInteger(limit) || limit < 2 || limit > 5000) throw new Error('Research preview limit must be an integer from 2 to 5,000.');
  if (history.length <= limit) return structuredClone([...history]);
  return Array.from({ length: limit }, (_, index) => structuredClone(history[Math.floor(index * (history.length - 1) / (limit - 1))]));
}
