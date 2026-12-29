import { Download, FlaskConical, Play, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import type { ExperimentConfig, ExperimentResult } from '../engine/types';
import { download, downloadResult } from '../experiments/storage';
import { toCSV } from '../experiments/experimentFile';
import { SparkChart } from './MetricsDashboard';
import { StudyWorkbench } from './StudyWorkbench';
import type { useStudy } from '../useStudy';

function differences(a: ExperimentConfig, b: ExperimentConfig, prefix = ''): string[] {
  const out: string[] = [];
  for (const key of Object.keys(a) as (keyof ExperimentConfig)[]) {
    const av = a[key], bv = b[key], path = prefix ? `${prefix}.${key}` : key;
    if (av && typeof av === 'object' && bv && typeof bv === 'object') out.push(...differences(av as unknown as ExperimentConfig, bv as unknown as ExperimentConfig, path));
    else if (av !== bv) out.push(`${path}: ${String(av)} → ${String(bv)}`);
  }
  return out;
}
export function ExperimentPanel({ initialTab, unsaved, runs, config, busy, imported, onClose, onRun, onRemove, onReplay, study }: { initialTab: 'runs' | 'study'; unsaved?: Set<ExperimentResult>; runs: ExperimentResult[]; config: ExperimentConfig; busy: boolean; imported: ExperimentResult | null; onClose(): void; onRun(ticks: number): void; onRemove(index: number): void; onReplay(result: ExperimentResult): void; study: ReturnType<typeof useStudy> }) {
  const [ticks, setTicks] = useState(3000);
  const [warning, setWarning] = useState<string | null>(null);
  const [tab, setTab] = useState<'runs' | 'study'>(study.running ? 'study' : initialTab);
  return <div className="modal-backdrop" onClick={onClose}><section className="experiment-modal" role="dialog" aria-modal="true" aria-labelledby="experiments-title" onClick={e => e.stopPropagation()}>
    <div className="modal-header"><div><span className="eyebrow">RESEARCH NOTEBOOK</span><h2 id="experiments-title">Experiments & comparisons</h2></div><button className="icon-button" aria-label="Close experiments" onClick={onClose}><X size={20}/></button></div>
    <div className="notebook-tabs" role="group" aria-label="Notebook views">
      <button className="secondary small" aria-pressed={tab === 'runs'} onClick={() => setTab('runs')}>Simulation runs</button>
      <button className="secondary small" aria-pressed={tab === 'study'} onClick={() => setTab('study')}>{study.running ? 'Paired study (running)' : 'Paired study'}</button>
    </div>
    {tab === 'study' ? <StudyWorkbench draft={config} study={study}/> : <>
    <div className="batch-card"><div><FlaskConical size={20}/><h3>Run a controlled experiment</h3><p>Restart with draft configuration and run an exact number of ticks. The result is saved automatically.</p><span className="muted">{config.name} · Seed {config.seed} · {(ticks * config.simulation.fixedDeltaTime).toFixed(1)} simulated seconds</span></div><div className="batch-action"><label htmlFor="batch-ticks">Simulation ticks</label><input id="batch-ticks" type="number" min="1" max="10000000" value={ticks} onChange={e => setTicks(Number(e.target.value))}/><button className="primary" disabled={busy || !Number.isInteger(ticks) || ticks < 1 || ticks > 1e7} onClick={() => onRun(ticks)}><Play size={14}/> Restart & run</button></div></div>
    {imported && <div className="imported-run"><span>Imported result: {imported.name} · {imported.ticks.toLocaleString()} ticks · {imported.commands.length} commands</span><button className="secondary small" disabled={busy} onClick={() => onReplay(imported)}>Reproduce imported run</button></div>}
    <div className="section-heading"><h3>Saved runs <span className="muted">/ {runs.length} of 8</span></h3><span>Stored in this browser · export JSON for portability</span></div>
    {warning && <p role="alert">{warning}</p>}
    {runs.length ? <><div className="comparison-scroll"><table className="comparison-table"><thead><tr><th>EXPERIMENT</th><th>SEED / TICKS</th><th>POPULATION</th><th>BIRTHS / DEATHS</th><th>SURVIVAL¹</th><th>FOOD USED</th><th aria-label="Actions"/></tr></thead><tbody>{runs.map((r, i) => <tr key={`${r.createdAt}-${i}`}><td><strong>{r.name}</strong>{unsaved?.has(r) && <small>Unsaved · export to keep</small>}<small>{new Date(r.createdAt).toLocaleString()}</small></td><td>{r.config.seed}<small>{r.ticks.toLocaleString()} ticks</small></td><td className="lime">{r.summary.population}</td><td>{r.summary.births} / {r.summary.deaths}</td><td>{r.summary.averageSurvival === null ? '—' : `${r.summary.averageSurvival.toFixed(1)}s`}</td><td>{r.summary.foodConsumed.toFixed(0)} u</td><td><div className="row-actions"><button className="icon-button" title="Export result JSON" aria-label={`Export run ${i + 1} JSON`} onClick={() => setWarning(downloadResult(`traittide-run-${r.config.seed}-${r.ticks}.json`, r))}><Download size={15}/></button><button className="text-button" onClick={() => download(`traittide-run-${r.config.seed}.csv`, toCSV(r), 'text/csv')}>CSV</button><button className="icon-button" title="Remove saved run" aria-label={`Remove run ${i + 1}`} onClick={() => onRemove(i)}><Trash2 size={14}/></button></div></td></tr>)}</tbody></table></div><p className="parameter-note">¹ Mean age at death among agents that died; excludes living agents. Compare equal tick counts and matched seeds. Sharing is explicitly programmed.</p>
      {runs.length > 1 && <div className="run-comparison"><div><h3>Last two population trends</h3><div className="compare-chart"><SparkChart label="Previous run population trend" series={runs.at(-2)!.series} fields={[{ get: m => m.population, color: '#69c7bc' }]}/><SparkChart label="Latest run population trend" series={runs.at(-1)!.series} fields={[{ get: m => m.population, color: '#b2ed81' }]}/></div><p className="parameter-note">Previous (teal) / latest (lime); each chart has its own scale.</p></div><div><h3>Configuration differences</h3><ul className="diff-list">{differences(runs.at(-2)!.config, runs.at(-1)!.config).map(d => <li key={d}>{d}</li>)}{!differences(runs.at(-2)!.config, runs.at(-1)!.config).length && <li>Identical starting configurations.</li>}<li>Run length: {runs.at(-2)!.ticks} → {runs.at(-1)!.ticks} ticks</li><li>Live commands: {runs.at(-2)!.commands.length} → {runs.at(-1)!.commands.length}{JSON.stringify(runs.at(-2)!.commands) === JSON.stringify(runs.at(-1)!.commands) ? ' (identical)' : ' (different; inspect exported JSON)'}</li></ul></div></div>}
    </> : <div className="notebook-empty"><FlaskConical size={30}/><h3>Your first discovery starts here.</h3><p>Save the current run or execute a fixed-length experiment to compare real outcomes.</p></div>}
    </>}
  </section></div>;
}
