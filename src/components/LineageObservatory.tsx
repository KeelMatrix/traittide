import { useMemo, useState } from 'react';
import { ArrowDownToLine, ChevronLeft, ChevronRight, Dna, Focus, X } from 'lucide-react';
import type { Agent, SimulationSnapshot } from '../engine/types';
import type { GeneticsMetrics } from '../analytics/Genetics';
import type { Bookmark } from '../experiments/personalWorld';
import { buildLineageSummaries } from '../analytics/LineageResearch';
import { GENE_DEFINITIONS, type Genome } from '../evolution/Genome';
import './LineageObservatory.css';

const geneLabel = (name: string) => name.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
const signed = (value: number) => `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(3)}`;
const PAGE_SIZE = 6;

function HistoryChart({ samples, value, color, label, ceiling }: {
  samples: GeneticsMetrics[]; value(m: GeneticsMetrics): number | null; color: string; label: string; ceiling?: number;
}) {
  const width = 360, height = 96, first = samples[0]?.time ?? 0, last = samples.at(-1)?.time ?? first;
  const maximum = ceiling ?? Math.max(0.001, ...samples.map(sample => value(sample) ?? 0)) * 1.1;
  const point = (sample: GeneticsMetrics, v: number) => `${6 + (sample.time - first) / Math.max(1, last - first) * (width - 12)},${height - 10 - v / maximum * (height - 20)}`;
  const segments: string[][] = []; let segment: string[] = [];
  for (const sample of samples) {
    const v = value(sample);
    if (v === null) { if (segment.length) segments.push(segment); segment = []; }
    else segment.push(point(sample, v));
  }
  if (segment.length) segments.push(segment);
  return <div className="lineage-history-chart">
    <div className="lineage-chart-scale"><span>{maximum < 1 ? maximum.toFixed(3) : maximum.toFixed(0)}</span><span>0</span></div>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} preserveAspectRatio="none">
      {[0, 0.5, 1].map(ratio => <line key={ratio} x1="0" x2={width} y1={10 + ratio * (height - 20)} y2={10 + ratio * (height - 20)} stroke="#29352e" strokeDasharray="3 5"/>)}
      {segments.map((points, index) => <g key={index}><polyline points={points.join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round"/>{points.length === 1 && <circle cx={points[0].split(',')[0]} cy={points[0].split(',')[1]} r="3" fill={color}/>}</g>)}
    </svg><div className="lineage-chart-axis"><span>{first.toFixed(0)}s</span><span>SIMULATED TIME</span><span>{last.toFixed(0)}s</span></div>
  </div>;
}

function GeneComparison({ founder, current, emptyLabel }: { founder: Genome; current: Genome | null; emptyLabel: string }) {
  return <div className="lineage-gene-list"><div className="lineage-gene-legend"><span><i className="founder-marker"/> Founder mean</span><span><i className="current-marker"/> Living mean</span><span>Decoded values · Δ normalized</span></div>
    {GENE_DEFINITIONS.map((gene, index) => {
      const decode = (value: number) => gene.min + value * (gene.max - gene.min);
      return <div className="lineage-gene-row" key={gene.name} title={`${gene.description} Unit: ${gene.unit}.`}>
        <span>{geneLabel(gene.name)}</span><div className="lineage-gene-track" aria-hidden="true">
          <i className="founder-marker" style={{ left: `${founder[index] * 100}%` }}/>
          {current && <><b style={{ left: `${Math.min(founder[index], current[index]) * 100}%`, width: `${Math.abs(current[index] - founder[index]) * 100}%` }}/><i className="current-marker" style={{ left: `${current[index] * 100}%` }}/></>}
        </div><span className="lineage-gene-values">{decode(founder[index]).toFixed(3)} <small>→</small> {current ? decode(current[index]).toFixed(3) : '—'}</span><strong>{current ? signed(current[index] - founder[index]) : '—'}</strong>
      </div>;
    })}
    {!current && <p className="lineage-empty">{emptyLabel}</p>}
  </div>;
}

interface Props {
  snapshot: SimulationSnapshot;
  selectedLineageId: number | null;
  selectedAgentId: number | null;
  familyBookmarks?: Bookmark[];
  onLineage(id: number | null): void;
  onInspect(id: number): void;
  onFreeze(agent: Agent): void;
  onExport(): void;
}

export function LineageObservatory({ snapshot, selectedLineageId, selectedAgentId, onLineage, onInspect, onFreeze, onExport, familyBookmarks = [] }: Props) {
  const [filter, setFilter] = useState<'living' | 'extinct' | 'all'>('living');
  const [page, setPage] = useState(0), [gene, setGene] = useState(4);
  const research = snapshot.geneticsResearch!, metrics = snapshot.genetics!;
  const lineages = useMemo(() => buildLineageSummaries(snapshot.agents, research.lineages, research.founders), [snapshot.agents, research.lineages, research.founders]);
  const filtered = lineages.filter(lineage => filter === 'all' || (filter === 'living' ? lineage.living > 0 : lineage.living === 0));
  const lastPage = Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1), currentPage = Math.min(page, lastPage);
  const shown = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const selected = lineages.find(lineage => lineage.lineageId === selectedLineageId);
  const selectedAgent = snapshot.agents.find(agent => agent.id === selectedAgentId && agent.controller === 'heritable-forager');
  const member = selectedAgent ?? (selected ? snapshot.agents.find(agent => agent.id === selected.representativeAgentId) : undefined);
  const samples = research.history.at(-1)?.tick === metrics.tick ? [...research.history.slice(0, -1), metrics] : [...research.history, metrics];

  return <section className="lineage-observatory panel" aria-labelledby="lineage-title">
    <div className="lineage-heading"><div><span className="eyebrow"><Dna size={14}/> HEREDITARY ECOLOGY</span><h2 id="lineage-title">Lineage observatory</h2><p>Track families and inherited traits through the living population.</p></div><button className="secondary small" onClick={onExport}><ArrowDownToLine size={14}/> Export evidence</button></div>
    <div className="lineage-stat-grid">
      <div><span>Heritable foragers</span><strong data-testid="heritable-population">{metrics.population}</strong><small>{research.initial.population} initial founders{lineages.length > research.initial.population ? ` + ${lineages.length - research.initial.population} introduced` : ''}</small></div>
      <div><span>Genome diversity</span><strong data-testid="genome-diversity">{metrics.diversity.toFixed(5)}</strong><small>initial {research.initial.diversity.toFixed(5)}</small></div>
      <div><span>Living families</span><strong>{metrics.livingLineages}<small> / {lineages.length}</small></strong><small>{metrics.extinctLineages} extinct</small></div>
      <div><span>Generations reached</span><strong>{metrics.maxGeneration}</strong><small>living mean {metrics.meanGeneration.toFixed(2)}</small></div>
      <div><span>Changed offspring</span><strong>{metrics.mutatedOffspring}<small> / {metrics.heritableBirths}</small></strong><small>births since initialization</small></div>
    </div>
    <div className="lineage-charts">
      <div><div className="lineage-chart-heading"><h3>Genetic diversity</h3><span>Mean gene variance</span></div><HistoryChart samples={samples} value={m => m.diversity} color="#b2ed81" label="Genetic diversity over simulated time"/></div>
      <div><div className="lineage-chart-heading"><label htmlFor="lineage-gene">Mean gene</label><select id="lineage-gene" aria-label="Gene history" value={gene} onChange={event => setGene(Number(event.target.value))}>{GENE_DEFINITIONS.map((definition, index) => <option key={definition.name} value={index}>{geneLabel(definition.name)}</option>)}</select></div><HistoryChart samples={samples} value={m => m.population ? m.meanGenes[gene] : null} color="#69c7bc" ceiling={1} label={`${geneLabel(GENE_DEFINITIONS[gene].name)} normalized mean over simulated time`}/></div>
    </div>
    <p className="lineage-method">{research.history.length} displayed / {research.retainedSamples} retained samples{research.retainedSamples > research.history.length ? ' · preview subsampled; full retained history in export' : ''}. Means are normalized from 0 to 1; no mean is plotted after extinction. Diversity measures spread, not adaptation.</p>
    <details className="lineage-population-genes"><summary>Population gene changes <span>Founders → living foragers</span></summary>{research.initial.population ? <GeneComparison founder={research.initial.meanGenes} current={metrics.population ? metrics.meanGenes : null} emptyLabel="No living heritable foragers. Gene means are undefined."/> : <p className="lineage-method">{metrics.population ? 'Introduced families have living gene means. There was no initial founder cohort for comparison.' : 'This configuration has no heritable founders. Founder and living gene means are undefined.'}</p>}</details>
    <div className="lineage-family-header"><div><h3>Families</h3><p>Ordered by living members, then total births.</p></div><select aria-label="Lineage filter" value={filter} onChange={event => { setFilter(event.target.value as typeof filter); setPage(0); }}><option value="living">Living ({metrics.livingLineages})</option><option value="extinct">Extinct ({metrics.extinctLineages})</option><option value="all">All ({lineages.length})</option></select></div>
    <div className="lineage-table-wrap"><table className="lineage-table"><thead><tr><th>Founder</th><th>Living</th><th>Births</th><th>Max gen.</th><th>Mean gene shift</th><th>Inspect</th></tr></thead><tbody>
      {shown.map(lineage => <tr key={lineage.lineageId} className={selectedLineageId === lineage.lineageId ? 'selected' : ''}><td><button aria-label={`Highlight lineage ${lineage.lineageId}`} aria-pressed={selectedLineageId === lineage.lineageId} onClick={() => onLineage(selectedLineageId === lineage.lineageId ? null : lineage.lineageId)}><span className={`lineage-status-dot ${lineage.living ? '' : 'extinct'}`}/>{familyBookmarks.find(b => b.id === lineage.lineageId)?.name} #{lineage.lineageId}</button>{lineage.introduced && <small>Introduced at tick {lineage.introduced.tick}</small>}</td><td>{lineage.living}<small>{(lineage.share * 100).toFixed(1)}%</small></td><td>{lineage.births}</td><td>{lineage.maxGeneration}</td><td>{lineage.genomeShift === null ? '—' : lineage.genomeShift.toFixed(4)}</td><td><button className="icon-button" disabled={lineage.representativeAgentId === null} aria-label={`Inspect member of lineage ${lineage.lineageId}`} onClick={() => { onLineage(lineage.lineageId); onInspect(lineage.representativeAgentId!); }}><Focus size={14}/></button></td></tr>)}
    </tbody></table>{shown.length === 0 && <p className="lineage-empty">No {filter === 'all' ? '' : filter} families in this run.</p>}</div>
    <div className="lineage-pagination"><span>{filtered.length ? currentPage * PAGE_SIZE + 1 : 0}–{Math.min((currentPage + 1) * PAGE_SIZE, filtered.length)} of {filtered.length} families</span><div><button className="icon-button" aria-label="Previous lineage page" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={15}/></button><button className="icon-button" aria-label="Next lineage page" disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)}><ChevronRight size={15}/></button></div></div>
    {selected && <div className="lineage-selected"><div className="lineage-selection-heading"><div><span className="eyebrow">SELECTED FAMILY</span><h3>{familyBookmarks.find(b => b.id === selected.lineageId)?.name || 'Lineage'} #{selected.lineageId} <span>{selected.living ? `${selected.living} living members` : `Extinct at tick ${selected.extinctAtTick}`}</span></h3></div><button className="icon-button" aria-label="Clear lineage highlight" onClick={() => onLineage(null)}><X size={16}/></button></div><GeneComparison founder={selected.founderGenome} current={selected.meanGenome} emptyLabel="This lineage has no living descendants. Its founder genome remains available for comparison."/></div>}
    <div className="lineage-capture"><div><h3>Keep a strategy</h3><p>{member ? `Agent #${member.id} · lineage #${member.lineageId} · generation ${member.generation}. Freeze its exact parameters in a new experiment configuration.` : 'Inspect a living heritable agent or select a family to capture an individual strategy.'}</p><small>The exported policy stays fixed across foragers. It starts a new run using current environmental settings.</small></div><button className="secondary small" disabled={!member} onClick={() => member && onFreeze(member)}><ArrowDownToLine size={14}/> Export agent strategy</button></div>
    <p className="lineage-method">Mean gene shift is the average absolute normalized difference from the founder. Survival, mutation, and drift can all change these measurements.</p>
  </section>;
}
