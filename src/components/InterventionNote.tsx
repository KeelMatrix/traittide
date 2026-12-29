import { useEffect, useState } from 'react';
import { Sprout } from 'lucide-react';
import type { SimulationSnapshot } from '../engine/types';

/** Capture counters only at a witnessed edit boundary. Never estimate the
 * starting values from a later snapshot or attribute all changes to an edit. */
export function InterventionNote({ snapshot }: { snapshot: SimulationSnapshot }) {
  const last = snapshot.chronicle?.recent.filter(f => f.kind === 'intervention').at(-1);
  const [start, setStart] = useState<{ id: number; tick: number; deaths: number; births: number; food: number } | null>(null);
  const { tick, metrics } = snapshot;
  useEffect(() => {
    if (last && last.tick === tick) {
      setStart({ id: last.id, tick, deaths: metrics.deaths, births: metrics.births, food: metrics.foodConsumed });
    } else if (start && (last?.id !== start.id || start.tick >= tick)) {
      setStart(null);
    }
  }, [last?.id, last?.tick, tick, metrics.deaths, metrics.births, metrics.foodConsumed, start?.id, start?.tick]);
  if (!start || !last || last.id !== start.id || last.kind !== 'intervention') return null;
  return <section className="lw-change" aria-label="Since your edit">
    <strong><Sprout size={14}/>Since the {last.tool.replaceAll('-', ' ')} edit · Tick {start.tick}</strong>
    {tick === start.tick ? <p>Resume to see how much food is eaten and how the population changes.</p> :
      <p>Across the whole world, {Math.round(metrics.foodConsumed - start.food)} food eaten · {metrics.births - start.births} births · {metrics.deaths - start.deaths} deaths.</p>}
  </section>;
}
