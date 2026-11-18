import { useMemo, useState } from 'react';
import type { ExperimentConfig } from '../engine/types';
import { DEFAULT_GENETICS_PARAMETERS } from '../evolution/HereditaryGenetics';
import { cloneConfig, PRESETS, presetConfig } from '../experiments/config';
import { aggregateStudy, parseStudySeeds, STUDY_LIMITS, STUDY_METRICS, studyCSV, studyValues, studyWork, validateStudySetup, type StudySetup } from '../experiments/Study';
import { download } from '../experiments/storage';
import type { useStudy } from '../useStudy';
import './StudyWorkbench.css';

const conditions = {
  'mutation-enabled': 'Mutation enabled',
  'mutation-disabled': 'Mutation disabled',
  isogenic: 'Isogenic (identical founders)',
} as const;
type Condition = keyof typeof conditions;
const parameterFields = [
  ['founderSpread', 'Founder spread', 0.5], ['mutationRate', 'Mutation probability', 1], ['mutationMagnitude', 'Mutation magnitude', 0.5],
] as const;
function display(value: number | null | undefined) {
  return value === null || value === undefined ? '—' : Number.isInteger(value) ? String(value) : Number(value.toPrecision(4)).toString();
}
const statuses = { incomplete: 'Incomplete', completed: 'Completed', cancelled: 'Cancelled', error: 'Stopped by error' };

export function StudyWorkbench({ draft, study }: { draft: ExperimentConfig; study: ReturnType<typeof useStudy> }) {
  const [source, setSource] = useState(study.report ? 'report' : 'cooperation');
  const [reportConfig, setReportConfig] = useState(study.report?.setup.config);
  const [seeds, setSeeds] = useState(study.report?.setup.seeds.join(', ') ?? '42, 43, 44');
  const [ticks, setTicks] = useState(study.report?.setup.ticks ?? 600);
  const [population, setPopulation] = useState(study.report?.setup.config.agents.population ?? 60);
  const [params, setParams] = useState<Record<string, number>>(study.report?.setup.config.controllers.forager.parameters ?? { ...DEFAULT_GENETICS_PARAMETERS });
  const [isogenic, setIsogenic] = useState(study.report?.setup.isogenic ?? false);
  const { report, running } = study;
  const aggregate = useMemo(() => report && aggregateStudy(report), [report]);
  const [configError, setConfigError] = useState('');
  const [plotMetric, setPlotMetric] = useState<'population' | 'foragers' | 'diversity'>('population');
  function load(setup: StudySetup) {
    setSource('report');
    setReportConfig(setup.config);
    setSeeds(setup.seeds.join(', '));
    setTicks(setup.ticks);
    setPopulation(setup.config.agents.population);
    setParams(setup.config.controllers.forager.parameters);
    setIsogenic(setup.isogenic);
    setConfigError('');
  }
  function buildSetup() {
    const base = source === 'draft' ? cloneConfig(draft) : source === 'report' && reportConfig ? cloneConfig(reportConfig) : presetConfig(source);
    if (source !== 'draft' && source !== 'report') {
      base.name += ': hereditary ecology';
      base.simulation.sampleInterval = 300;
    }
    base.agents.population = population;
    base.simulation.historyLimit = Math.min(STUDY_LIMITS.history, base.simulation.historyLimit);
    base.controllers.forager = { id: 'heritable-forager', parameters: { ...params } };
    return validateStudySetup({ config: base, seeds: parseStudySeeds(seeds), ticks, isogenic });
  }
  function start() {
    try { const setup = buildSetup(); setConfigError(''); study.start(setup); }
    catch (error) { setConfigError(error instanceof Error ? error.message : String(error)); }
  }
  let planned: StudySetup | undefined;
  try { planned = buildSetup(); } catch { /* Show validation details on submission. */ }
  const conditionIds: Condition[] = report?.setup.isogenic ? ['mutation-enabled', 'mutation-disabled', 'isogenic'] : ['mutation-enabled', 'mutation-disabled'];
  const axisMax = Math.max(plotMetric === 'diversity' ? 0.001 : 1, ...(report?.runs.map(run => studyValues(run)[plotMetric] ?? 0) ?? []));
  return <section className="study-workbench" aria-labelledby="paired-study-title">
    <h3 id="paired-study-title">Paired mutation study</h3>
    <p>How does enabling mutation change outcomes across matched starting conditions?</p>
    <p>Start with three seeds, 60 agents and 600 ticks per condition. Run the study, then compare enabled and disabled rows for each seed. Your live simulation and draft stay separate from the study.</p>
    <form onSubmit={event => { event.preventDefault(); start(); }}>
      <fieldset disabled={running}>
        <legend>Study configuration</legend>
        <button className="secondary small" type="button" onClick={() => {
          setSource('cooperation'); setSeeds('42, 43, 44'); setTicks(600); setPopulation(60); setParams({ ...DEFAULT_GENETICS_PARAMETERS }); setIsogenic(false); setConfigError('');
        }}>Use quick start</button>
        <div className="study-fields">
          <label>Scenario or configuration<select value={source} onChange={event => setSource(event.target.value)}>
            {PRESETS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            <option value="draft">Copy experiment draft on start</option>
            {reportConfig && <option value="report">Loaded study configuration</option>}
          </select></label>
          <label>Study seeds<input required maxLength={160} value={seeds} onChange={event => setSeeds(event.target.value)} /></label>
          <label>Ticks per condition<input required type="number" min="1" max={STUDY_LIMITS.ticks} value={ticks} onChange={event => setTicks(event.target.valueAsNumber || 0)} /></label>
          <label>Starting population<input required type="number" min="1" max={STUDY_LIMITS.population} value={population} onChange={event => setPopulation(event.target.valueAsNumber || 0)} /></label>
          {parameterFields.map(([key, label, max]) => <label key={key}>{label}<input required type="number" min="0" max={max} step="any" value={Number.isFinite(params[key]) ? params[key] : ''} onChange={event => setParams(old => ({ ...old, [key]: event.target.valueAsNumber }))}/></label>)}
        </div>
        <label className="study-checkbox"><input type="checkbox" checked={isogenic} onChange={event => setIsogenic(event.target.checked)}/> Include isogenic reference (zero mutation and zero founder diversity)</label>
        <p>{planned ? `${planned.config.agents.population} starting agents · ${(ticks * planned.config.simulation.fixedDeltaTime).toFixed(1)} simulated seconds per condition · ${studyWork(planned).toLocaleString()} total ticks` : 'Enter valid settings to calculate total work.'}</p>
        <button type="submit" className="primary">{report ? 'Start new study' : 'Start study'}</button>
      </fieldset>
    </form>
    {configError && <p role="alert">{configError}</p>}
    {study.error && <p role="alert">{study.error}</p>}
    {study.notice && <p role="status">{study.notice}</p>}
    <div className="study-actions">
      <label>Import study JSON<input type="file" accept=".json,application/json" disabled={running} onChange={async event => {
        const input = event.currentTarget, file = input.files?.[0];
        input.value = '';
        if (!file) return;
        try {
          if (file.size > STUDY_LIMITS.bytes) throw new Error('Study exceeds the 20 MB import limit.');
          const imported = study.importReport((await file.text()).replace(/^\uFEFF/, ''));
          if (imported) load(imported.setup);
        } catch (error) { setConfigError(error instanceof Error ? error.message : String(error)); }
      }}/></label>
      {running && <button className="secondary" disabled={study.cancelling} onClick={study.cancel}>{study.cancelling ? 'Cancelling…' : 'Cancel study'}</button>}
      {report && <>
        <button className="secondary small" onClick={() => download('traittide-study.json', JSON.stringify(report, null, 2))}>Export study JSON</button>
        <button className="secondary small" onClick={() => download('traittide-study.csv', studyCSV(report), 'text/csv')}>Export study CSV</button>
        <button className="secondary small" disabled={running || !report.runs.length} onClick={() => { load(report.setup); study.start(report.setup, report); }}>Reproduce study</button>
      </>}
    </div>
    {report ? <>
      <div className="study-progress">
        <strong role="status">{running ? 'Running study' : statuses[report.status]} · {report.runs.length} of {report.setup.seeds.length * conditionIds.length} conditions complete</strong>
        <progress aria-label="Study tick progress" max={studyWork(report.setup)} value={study.ticks}/>
        <p>{study.ticks.toLocaleString()} / {studyWork(report.setup).toLocaleString()} ticks processed. Cancelling keeps completed conditions and discards the unfinished condition.</p>
      </div>
      <h4>Outcomes by seed</h4>
      {report.runs.length ? <div className="study-plot" aria-label={`${STUDY_METRICS[plotMetric]} plot`}>
        <label>Plot measurement<select value={plotMetric} onChange={event => setPlotMetric(event.target.value as typeof plotMetric)}>
          <option value="population">Total population</option><option value="foragers">Heritable foragers</option><option value="diversity">Genome diversity</option>
        </select></label>
        <div className="study-axis"><span>0</span><span>{display(axisMax)} · shared scale</span></div>
        {report.runs.map(run => {
          const value = studyValues(run)[plotMetric];
          return <div className="study-bar-row" key={`${run.result.config.seed}-${run.name}`}>
            <span>{run.result.config.seed} · {conditions[run.name as Condition]}</span>
            <div className="study-bar-track" aria-hidden="true">{value !== null && <i data-condition={run.name} style={{ width: `${100 * value / axisMax}%` }}/>}</div>
            <strong>{display(value)}</strong>
          </div>;
        })}
      </div> : <p>Completed conditions will appear here.</p>}
      <div className="study-table-scroll" tabIndex={0} role="region" aria-label="Study outcome table">
        <table><caption>Measured outcomes per condition</caption><thead><tr><th scope="col">Seed</th><th scope="col">Condition</th><th scope="col">Status</th><th scope="col">Population</th><th scope="col">Foragers</th><th scope="col">Forager extinction</th><th scope="col">Births</th><th scope="col">Deaths</th><th scope="col">Lineages</th><th scope="col">Diversity</th><th scope="col">Result</th></tr></thead>
          <tbody>{report.setup.seeds.flatMap(seed => conditionIds.map(condition => {
            const run = report.runs.find(item => item.result.config.seed === seed && item.name === condition), values = run && studyValues(run);
            return <tr key={`${seed}-${condition}`}><th scope="row">{seed}</th><td>{conditions[condition]}</td><td>{run ? 'Completed' : running ? 'Pending' : 'Unfinished'}</td>
              <td>{display(values?.population)}</td><td>{display(values?.foragers)}</td><td>{values ? values.extinction ? 'Yes' : 'No' : '—'}</td>
              <td>{display(values?.births)}</td><td>{display(values?.deaths)}</td><td>{display(values?.lineages)}</td><td>{display(values?.diversity)}</td>
              <td>{run ? <button className="text-button" aria-label={`Export result for seed ${seed}, ${conditions[condition]}`} onClick={() => download(`traittide-${seed}-${condition}.json`, JSON.stringify(run.result, null, 2))}>{run.result.stateHash}</button> : '—'}</td>
            </tr>;
          }))}</tbody>
        </table>
      </div>
      {aggregate && <><h4>Paired differences (enabled minus disabled)</h4>
        <p>{aggregate.matched} matched seed pairs. {aggregate.excluded} excluded for missing or unmatched runs. Undefined values are excluded per measurement.</p>
        <div className="study-table-scroll" tabIndex={0} role="region" aria-label="Paired difference table"><table><caption>Differences by seed and sample summaries</caption>
          <thead><tr><th scope="col">Measurement</th>{report.setup.seeds.map(seed => <th scope="col" key={seed}>{seed}</th>)}<th scope="col">N</th><th scope="col">Excluded</th><th scope="col">Mean</th><th scope="col">Sample SD</th></tr></thead>
          <tbody>{aggregate.metrics.map(metric => <tr key={metric.key}><th scope="row">{STUDY_METRICS[metric.key]}</th>
            {report.setup.seeds.map(seed => <td key={seed}>{display(metric.differences.find(row => row.seed === seed)?.value)}</td>)}
            <td>{metric.count}</td><td>{metric.excluded}</td><td>{display(metric.mean)}</td><td>{display(metric.sd)}</td>
          </tr>)}</tbody></table></div>
        <p>A dash marks unavailable measurements. Diversity is undefined for an empty forager population. Sample SD requires at least two paired observations.</p></>}
    </> : <p>Start a study or import a report to see measured outcomes.</p>}
    <p>Enabled and disabled runs share their initial environment and founder genomes. Ecological random draws can differ after trajectories diverge. Mutation, selection, mortality and drift can all affect these outcomes.</p>
  </section>;
}
