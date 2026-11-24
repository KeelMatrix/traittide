import { useState } from 'react';
import { Droplets, Sprout } from 'lucide-react';
import { localRegeneration, regionAt, REGIONS, type Region } from '../engine/Environment';
import type { GeneratedTerrain } from '../engine/Terrain';
import type { Agent, SimulationSnapshot } from '../engine/types';

const title = (s: string) => s[0].toUpperCase() + s.slice(1);

export function SeasonalConditions({ snapshot, terrain, creature }: { snapshot: SimulationSnapshot; terrain: GeneratedTerrain; creature?: Agent }) {
  const [area, setArea] = useState<Region | 'local'>('local');
  const reading = snapshot.environment;
  const { width, height } = terrain;
  const point = area === 'local' && creature ? creature : {
    x: width * ((area === 'local' ? reading.dryRegion ?? 'northwest' : area).endsWith('east') ? .75 : .25),
    y: height * ((area === 'local' ? reading.dryRegion ?? 'northwest' : area).startsWith('north') ? .25 : .75),
  };
  const region = regionAt(point, width, height);
  let nearest: SimulationSnapshot['food'][number] | undefined, nearestDistance = Infinity, count = 0, reserve = 0;
  for (const food of snapshot.food) {
    if (regionAt(food, width, height) !== region) continue;
    count++; reserve += food.amount;
    const distance = (food.x - point.x) ** 2 + (food.y - point.y) ** 2;
    if (distance < nearestDistance) { nearest = food; nearestDistance = distance; }
  }
  const rate = nearest && localRegeneration(snapshot.config, terrain, reading, nearest);
  const remaining = reading.nextPhaseTick === null ? null : reading.nextPhaseTick - snapshot.tick;
  return <section className="lw-conditions" aria-label="Seasonal conditions" data-phase={reading.phase}>
    <div className="lw-season-heading"><Sprout size={20} aria-hidden="true"/><div><h2>{reading.mode === 'constant' ? 'Constant conditions' : title(reading.phase)}</h2>
      {remaining !== null && <small>Cycle {reading.cycle} · {remaining} ticks until {reading.phase === 'growth' ? 'scarcity' : reading.phase === 'scarcity' ? 'recovery' : 'growth'}</small>}
    </div>
    {reading.nextPhaseTick !== null && <progress aria-label="Season progress" value={snapshot.tick - reading.phaseStartTick} max={reading.nextPhaseTick - reading.phaseStartTick}/>}
    </div>
    {reading.dryRegion && reading.dryStage !== 'none' && <p className="lw-weather-note"><Droplets size={14}/> {title(reading.dryRegion)} dry spell · {reading.dryStage}. The shaded quarter marks its extent.</p>}
    <details className="lw-weather-detail"><summary>Inspect local conditions</summary>
      <label>Observation region<select value={area} onChange={e => setArea(e.target.value as typeof area)}>
        <option value="local">{creature ? 'Around selected creature' : reading.dryRegion ? 'Current dry-spell region' : 'Northwest (default)'}</option>
        {REGIONS.map(r => <option key={r} value={r}>{title(r)}</option>)}
      </select></label>
      <p>{title(region)} · {count} food {count === 1 ? 'site' : 'sites'} · {reserve.toFixed(1)} energy in reserve.</p>
      {rate && nearest ? <>
        <p><b>Food site #{nearest.id}</b> · {nearest.amount.toFixed(1)} of {nearest.capacity} energy</p>
        <dl className="lw-rate"><div><dt>Configured base</dt><dd>{rate.base} /s</dd></div><div><dt>Biome and ground</dt><dd>×{rate.biomeFactor.toFixed(2)}</dd></div>
          <div><dt>Season</dt><dd>×{rate.seasonalFactor.toFixed(2)}</dd></div><div><dt>Local event</dt><dd>×{rate.eventFactor.toFixed(2)}</dd></div></dl>
        <p>Effective regrowth <strong>{rate.effective.toFixed(2)} energy/s</strong> until the plant fills. Feeding draws from its reserve.</p>
      </> : <p>No food plants in this region. Plant a food site in Edit habitat to observe its regrowth.</p>}
      <p>Food regrowth in the editor changes the configured base. The current ground, season and local event still apply.</p>
    </details>
  </section>;
}
