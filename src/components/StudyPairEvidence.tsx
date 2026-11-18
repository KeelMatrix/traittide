import { useEffect, useMemo, useRef, useState } from 'react';
import type { GeneticsMetrics } from '../analytics/Genetics';
import { GENE_DEFINITIONS } from '../evolution/Genome';
import { completedStudyPairs, type StudyReport } from '../experiments/Study';
import { hereditaryObservations, retainedEvidence } from '../experiments/StudyEvidence';

export const CONDITION_LABELS = {
  'mutation-enabled': 'Mutation enabled',
  'mutation-disabled': 'Mutation disabled',
  isogenic: 'Isogenic (zero founder diversity)',
} as const;
const styles = [
  { color: '#b2ed81', symbol: '●' },
  { color: '#69c7bc', symbol: '■' },
  { color: '#d4d1e4', symbol: '▲' },
];
function measurement(value: number | null | undefined) {
  return value == null ? '—' : Number(value.toPrecision(5)).toString();
}
function diversity(sample: GeneticsMetrics) { return sample.population ? sample.diversity : null; }

type Trace = { label: string; samples: GeneticsMetrics[] };
const measures = { population: (sample: GeneticsMetrics) => sample.population, diversity };
function EvidencePlot({ traces, ticks, metric, title }: { traces: Trace[]; ticks: number; metric: keyof typeof measures; title: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const value = measures[metric];
  const max = Math.max(metric === 'population' ? 1 : 0.001, ...traces.flatMap(trace => trace.samples.map(sample => value(sample) ?? 0)));
  useEffect(() => {
    const view = canvas.current;
    const ctx = view?.getContext('2d');
    if (!ctx || !view) return;
    const left = 8, top = 8, width = view.width - 16, height = view.height - 16;
    ctx.clearRect(0, 0, view.width, view.height);
    ctx.strokeStyle = '#526255';
    for (const level of [0, 0.5, 1]) {
      ctx.beginPath();
      ctx.moveTo(left, top + level * height);
      ctx.lineTo(left + width, top + level * height);
      ctx.stroke();
    }
    traces.forEach((trace, index) => {
      ctx.fillStyle = styles[index].color;
      for (const sample of trace.samples) {
        const observed = value(sample);
        if (observed === null) continue;
        const x = left + sample.tick / ticks * width, y = top + (1 - observed / max) * height;
        if (index === 1) ctx.fillRect(x - 2.5, y - 2.5, 5, 5);
        else {
          ctx.beginPath();
          if (index === 0) ctx.arc(x, y, 3.8, 0, Math.PI * 2);
          else { ctx.moveTo(x, y - 3); ctx.lineTo(x + 3, y + 3); ctx.lineTo(x - 3, y + 3); }
          ctx.fill();
        }
      }
    });
  }, [traces, ticks, max, value]);
  return <div className="study-evidence-plot">
    <h5>{title}</h5>
    <div className="study-axis"><span>Y scale 0–{measurement(max)}</span><span>Shared across conditions</span></div>
    <canvas ref={canvas} width={640} height={140} role="img" aria-label={`${title} from tick 0 to ${ticks}. Exact samples are in the table below.`}/>
    <div className="study-axis"><span>Tick 0</span><span>Tick {ticks.toLocaleString()}</span></div>
  </div>;
}

export function StudyPairEvidence({ report }: { report: StudyReport }) {
  const pairs = useMemo(() => completedStudyPairs(report), [report]);
  const [selection, setSelection] = useState<number>();
  const pair = pairs.find(candidate => candidate.seed === selection) ?? pairs[0];
  return <section className="study-evidence" aria-label="Selected pair evidence">
    <h4>Inspect a matched seed pair</h4>
    {pair ? <>
      <label>Completed seed pair<select value={pair.seed} onChange={event => setSelection(Number(event.target.value))}>
        {pairs.map(item => <option key={item.seed} value={item.seed}>Seed {item.seed}</option>)}
      </select></label>
      <PairDetails key={pair.seed} pair={pair} />
    </> : <p>Evidence becomes available once both conditions for a seed have completed.</p>}
  </section>;
}

function PairDetails({ pair }: { pair: ReturnType<typeof completedStudyPairs>[number] }) {
  const conditions = useMemo(() => [pair.enabled, pair.disabled, ...(pair.reference ? [pair.reference] : [])].map(run => {
    const genetics = run.result.genetics!;
    return { label: CONDITION_LABELS[run.name as keyof typeof CONDITION_LABELS], genetics, samples: retainedEvidence(genetics) };
  }), [pair]);
  const sampleTicks = useMemo(() => [...new Set(conditions.flatMap(condition => condition.samples.map(sample => sample.tick)))].sort((a, b) => a - b), [conditions]);
  const [lineageCondition, setLineageCondition] = useState(0);
  const [page, setPage] = useState(0);
  const lineages = conditions[lineageCondition]?.genetics.lineages ?? conditions[0].genetics.lineages;
  const truncated = conditions.some(condition => (condition.genetics.history[0]?.tick ?? 0) > 0);
  const ticks = pair.enabled.result.ticks;
  return <>
    <ul className="study-plot-legend">{conditions.map(({ label }, index) => <li key={label}><span style={{ color: styles[index].color }}>{styles[index].symbol}</span> {label}</li>)}</ul>
    {pair.reference && <p>The isogenic reference starts with identical founder genomes and disables mutation.</p>}
    <div className="study-evidence-plots">
      <EvidencePlot traces={conditions} ticks={ticks} metric="population" title="Heritable forager population over time"/>
      <EvidencePlot traces={conditions} ticks={ticks} metric="diversity" title="Genome diversity over time"/>
    </div>
    <p>Dots are saved samples, including the recorded endpoints. No values are inferred between them. {truncated ? 'Earlier history samples were dropped by the storage limit. The initial measurement is still shown.' : 'The retained history starts at initialization.'} A dash marks missing or undefined measurements.</p>
    <details><summary>Sample values</summary>
      <div className="study-table-scroll" tabIndex={0} role="region" aria-label="Pair sample table"><table>
        <caption>Recorded samples for seed {pair.seed}</caption><thead><tr><th scope="col">Tick</th><th scope="col">Seconds</th>{conditions.map(condition => <th scope="col" key={condition.label}>{condition.label}<br/>Foragers / diversity</th>)}</tr></thead>
        <tbody>{sampleTicks.map(tick => {
          const samples = conditions.map(condition => condition.samples.find(sample => sample.tick === tick));
          return <tr key={tick}><th scope="row">{tick}</th><td>{measurement(samples.find(sample => sample)?.time)}</td>{samples.map((sample, i) =>
            <td key={conditions[i].label}>{measurement(sample?.population)} / {sample ? measurement(diversity(sample)) : '—'}</td>)}</tr>;
        })}</tbody>
      </table></div>
    </details>
    <div className="study-table-scroll" tabIndex={0} role="region" aria-label="Hereditary outcomes"><table>
      <caption>Hereditary outcomes for seed {pair.seed}</caption>
      <thead><tr><th scope="col">Condition</th><th scope="col">Founders</th><th scope="col">Heritable births</th><th scope="col">Changed offspring</th><th scope="col">Maximum generation</th><th scope="col">Living lineages</th><th scope="col">Extinct lineages</th></tr></thead>
      <tbody>{conditions.map(({ label, genetics: { initial, final } }) => <tr key={label}>
        <th scope="row">{label}</th><td>{initial.population}</td><td>{final.heritableBirths}</td><td>{final.mutatedOffspring}</td>
        <td>{final.maxGeneration}</td><td>{final.livingLineages}</td><td>{final.extinctLineages}</td>
      </tr>)}</tbody>
    </table></div>
    {conditions.flatMap(({ label, genetics }) => {
      const notes = hereditaryObservations(genetics);
      return notes.length ? [<p key={label}><strong>{label}.</strong> {notes.join(' ')}</p>] : [];
    })}
    <details><summary>Initial and final genes</summary>
      <div className="study-table-scroll" tabIndex={0} role="region" aria-label="Gene summary table"><table>
        <caption>Normalized gene means and population variances (in parentheses)</caption>
        <thead><tr><th scope="col">Gene</th>{conditions.map(({ label }) => <th scope="col" key={label}>{label}<br/>Initial → Final</th>)}</tr></thead>
        <tbody>{GENE_DEFINITIONS.map(({ name }, index) => <tr key={name}><th scope="row">{name}</th>{conditions.map(({ label, genetics }) => {
          const gene = (sample: GeneticsMetrics) => sample.population ? `${measurement(sample.meanGenes[index])} (${measurement(sample.geneVariances[index])})` : '—';
          return <td key={label}>{gene(genetics.initial)} → {gene(genetics.final)}</td>;
        })}</tr>)}</tbody>
      </table></div>
    </details>
    <details><summary>Recorded founder lineages</summary>
      <label>Lineage condition<select value={lineageCondition < conditions.length ? lineageCondition : 0} onChange={event => { setLineageCondition(Number(event.target.value)); setPage(0); }}>
        {conditions.map(({ label }, i) => <option key={label} value={i}>{label}</option>)}
      </select></label>
      {lineages.length ? <>
        <div className="study-table-scroll" tabIndex={0} role="region" aria-label="Founder lineage records"><table>
          <caption>Founder records · {lineages.length} lineages</caption>
          <thead><tr><th scope="col">Founder</th><th scope="col">Living members</th><th scope="col">Births</th><th scope="col">Deaths</th><th scope="col">Maximum generation</th><th scope="col">Extinction tick</th></tr></thead>
          <tbody>{lineages.slice(page * 12, page * 12 + 12).map(lineage => <tr key={lineage.lineageId}>
            <th scope="row">{lineage.founderId}</th><td>{lineage.living}</td><td>{lineage.births}</td>
            <td>{lineage.deaths}</td><td>{lineage.maxGeneration}</td><td>{lineage.extinctAtTick ?? '—'}</td>
          </tr>)}</tbody>
        </table></div>
        <div className="study-actions"><button className="secondary small" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous lineages</button>
          <button className="secondary small" disabled={(page + 1) * 12 >= lineages.length} onClick={() => setPage(page + 1)}>Next lineages</button></div>
      </> : <p>No founder lineages were recorded.</p>}
    </details>
  </>;
}
