import type { ChartSample, Metrics, Species } from '../engine/types';

export const COLORS: Record<Species, string> = { forager: '#b2ed81', cooperator: '#69c7bc', hunter: '#f2927e', random: '#b3a2e3' };
export const LABELS: Record<Species, string> = { forager: 'Foragers', cooperator: 'Cooperators', hunter: 'Hunters', random: 'Random' };
const fmt = (v: number) => v >= 10000 ? `${(v / 1000).toFixed(1)}k` : Math.round(v).toLocaleString();
export function SparkChart({ series, fields, label }: { series: ChartSample[]; fields: { get(m: ChartSample): number; color: string }[]; label: string }) {
  const width = 320, height = 78;
  const max = Math.max(1, ...series.flatMap(m => fields.map(f => f.get(m))));
  const start = series[0]?.time ?? 0, end = series.at(-1)?.time ?? 1;
  const x = (m: ChartSample) => 4 + (m.time - start) / Math.max(1, end - start) * (width - 8);
  const y = (value: number) => height - 7 - value / max * (height - 16);
  return <div className="chart-wrap"><span className="chart-max">{fmt(max)}</span><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} preserveAspectRatio="none">
    {[0.25, 0.5, 0.75].map(v => <line key={v} x1="0" x2={width} y1={height * v} y2={height * v} stroke="#27302e" strokeDasharray="3 5"/>)}
    {fields.map((f, i) => {
      const points = series.map(m => `${x(m)},${y(f.get(m))}`).join(' ');
      return <g key={i}>{fields.length === 1 && series.length > 1 && <polygon points={`4,${height} ${points} ${x(series.at(-1)!)},${height}`} fill={f.color} opacity="0.07"/>}<polyline points={points} fill="none" stroke={f.color} strokeWidth="1.7" strokeLinejoin="round"/>{series.length === 1 && <circle cx="4" cy={y(f.get(series[0]))} r="2" fill={f.color}/>}</g>;
    })}
  </svg><div className="chart-axis"><span>{start.toFixed(0)}s</span><span>SIMULATED TIME</span><span>{end.toFixed(0)}s</span></div></div>;
}
export function MetricsDashboard({ metrics, history }: { metrics: Metrics; history: ChartSample[] }) {
  return <section className="analytics">
    <div className="section-heading"><h2>System dynamics</h2><span><span className="tiny-dot"/> Live sampled data</span></div>
    <div className="charts-grid">
      <div className="chart-card"><div className="chart-heading"><h3>Population</h3><strong>{fmt(metrics.population)} <small>agents</small></strong></div><SparkChart series={history} fields={(['forager', 'cooperator', 'hunter', 'random'] as const).map(s => ({ get: m => m.species[s], color: COLORS[s] }))} label="Population by species over simulated time"/></div>
      <div className="chart-card"><div className="chart-heading"><h3>Available food</h3><strong>{fmt(metrics.availableFood)} <small>sources</small></strong></div><SparkChart series={history} fields={[{ get: m => m.availableFood, color: '#69c7bc' }]} label="Available food sources over simulated time"/></div>
      <div className="chart-card"><div className="chart-heading"><h3>Average energy</h3><strong>{metrics.averageEnergy.toFixed(1)} <small>units</small></strong></div><SparkChart series={history} fields={[{ get: m => m.averageEnergy, color: '#e5ca8e' }]} label="Average agent energy over simulated time"/></div>
    </div>
    <details className="outcomes"><summary>Behavior & outcomes <span>Energy, survival, and interactions</span></summary><div className="outcome-grid"><div><h3>Current behavior</h3>{Object.entries(metrics.behaviors).map(([behavior, count]) => <div className="behavior-row" key={behavior}><span>{behavior}</span><div><i style={{ width: `${metrics.population ? count / metrics.population * 100 : 0}%` }}/></div><strong>{count}</strong></div>)}</div><div><h3>Interactions · cumulative</h3><dl><div><dt>Feeding ticks</dt><dd>{metrics.counters.feedingEvents.toLocaleString()}</dd></div><div><dt>Successful hunts</dt><dd>{metrics.counters.huntingEvents.toLocaleString()}</dd></div><div><dt>Sharing events</dt><dd>{metrics.counters.sharingEvents.toLocaleString()}</dd></div><div><dt>Energy shared</dt><dd>{metrics.counters.energyShared.toFixed(1)} u</dd></div><div><dt>Food consumed</dt><dd>{metrics.foodConsumed.toFixed(0)} u</dd></div></dl></div><div><h3>Survival & movement</h3><dl><div><dt>Starvation / predation / age</dt><dd>{metrics.counters.starvation} / {metrics.counters.predation} / {metrics.counters.oldAge}</dd></div><div><dt>Mean age · living</dt><dd>{metrics.averageAge.toFixed(1)} s</dd></div><div><dt>Mean survival · deceased</dt><dd>{metrics.averageSurvival === null ? '—' : `${metrics.averageSurvival.toFixed(1)} s`}</dd></div><div><dt>Growth / initial / minute</dt><dd>{(metrics.growthRate * 100).toFixed(1)}%</dd></div><div><dt>Mean lifetime distance</dt><dd>{metrics.averageDistance.toFixed(0)} u</dd></div></dl></div></div></details>
  </section>;
}
