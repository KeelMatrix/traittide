import { useLayoutEffect, useMemo, useState } from 'react';
import { environmentMode, type EnvironmentMode } from '../engine/Environment';
import type { ExperimentConfig } from '../engine/types';
import { DEFAULT_GENETICS_PARAMETERS } from '../evolution/HereditaryGenetics';
import { cloneConfig, PRESETS, presetConfig } from '../experiments/config';
import { serializeExperiment } from '../experiments/experimentFile';
import { aggregateStudy, parseStudySeeds, serializeStudy, STUDY_LIMITS, STUDY_METRICS, studyCSV, studyValues, studyWork, validateStudySetup, type StudyReport, type StudySetup } from '../experiments/Study';
import { download } from '../experiments/storage';
import type { useStudy } from '../useStudy';
import { CONDITION_LABELS as conditions, StudyPairEvidence } from './StudyPairEvidence';
import './StudyWorkbench.css';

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
  const [climate, setClimate] = useState<EnvironmentMode | 'source'>('source');
  const [sampleInterval, setSampleInterval] = useState(300);
  const { report, running, verification } = study;
  const { invalidateImport } = study;
  useLayoutEffect(() => invalidateImport, [invalidateImport]);
  const aggregate = useMemo(() => report && aggregateStudy(report), [report]);
  const [configError, setConfigError] = useState('');
  const [exportWarning, setExportWarning] = useState<string>();
  const [plotMetric, setPlotMetric] = useState<'population' | 'foragers' | 'diversity'>('population');
  function downloadStudy(name: string, evidence: StudyReport) {
    const { json, warning } = serializeStudy(evidence);
    download(name, json);
    setExportWarning(warning);
  }
  function load(setup: StudySetup) {
    setSource('report');
    setClimate('source');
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
      base.simulation.sampleInterval = sampleInterval;
    }
    if (climate !== 'source') base.environment = climate;
    base.agents.population = population;
    base.simulation.historyLimit = Math.min(STUDY_LIMITS.history, base.simulation.historyLimit);
    base.controllers.forager = { id: 'heritable-forager', parameters: { ...params } };
    return validateStudySetup({ config: base, seeds: parseStudySeeds(seeds), ticks, isogenic });
  }
  function start() {
    try { const setup = buildSetup(); setConfigError(''); study.start(setup); }
    catch (error) { setConfigError(error instanceof Error ? error.message : String(error)); }
  }
  function preset(longer: boolean) {
    setSource('cooperation');
    setClimate('source');
    setSeeds(longer ? '42' : '42, 43, 44');
    setTicks(longer ? 900 : 600);
    setPopulation(longer ? 30 : 60);
    setSampleInterval(longer ? 60 : 300);
    setParams({ ...DEFAULT_GENETICS_PARAMETERS });
    setIsogenic(false);
    setConfigError('');
  }
  let planned: StudySetup | undefined;
  try { planned = buildSetup(); } catch { /* Show validation details on submission. */ }
  const conditionIds: Condition[] = report?.setup.isogenic ? ['mutation-enabled', 'mutation-disabled', 'isogenic'] : ['mutation-enabled', 'mutation-disabled'];
  const axisMax = Math.max(plotMetric === 'diversity' ? 0.001 : 1, ...(report?.runs.map(run => studyValues(run)[plotMetric] ?? 0) ?? []));
  return <section className="study-workbench" aria-labelledby="paired-study-title">
    <h3 id="paired-study-title">Paired mutation study</h3>
    <p>How does enabling mutation change outcomes across matched starting conditions?</p>
    <p>What changes if offspring inherit exact copies of their parents’ genes? Run each seed twice with the same founders. Try the 30-second mutation example to see how many offspring changed, or use quick start for three shorter pairs. Your live simulation and draft stay separate.</p>
    <form onSubmit={event => { event.preventDefault(); start(); }}>
      <fieldset disabled={running}>
        <legend>Study configuration</legend>
        <div className="study-actions">
          <button className="secondary small" type="button" onClick={() => preset(false)}>Use quick start</button>
          <button className="secondary small" type="button" onClick={() => preset(true)}>Use mutation example</button>
        </div>
        <div className="study-fields">
          <label>Scenario or configuration<select value={source} onChange={event => setSource(event.target.value)}>
            {PRESETS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            <option value="draft">Copy experiment draft on start</option>
            {reportConfig && <option value="report">Loaded study configuration</option>}
          </select></label>
          <label>Study environment<select value={climate} onChange={event => setClimate(event.target.value === 'source' ? 'source' : environmentMode(event.target.value))}>
            <option value="source">Use source settings</option><option value="constant">Constant conditions</option><option value="seasonal">Shared seasonal schedule</option>
          </select></label>
          <label>Study seeds<input required maxLength={160} value={seeds} onChange={event => setSeeds(event.target.value)} /></label>
          <label>Ticks per condition<input required type="number" min="1" max={STUDY_LIMITS.ticks} value={ticks} onChange={event => setTicks(event.target.valueAsNumber || 0)} /></label>
          <label>Starting population<input required type="number" min="1" max={STUDY_LIMITS.population} value={population} onChange={event => setPopulation(event.target.valueAsNumber || 0)} /></label>
          {parameterFields.map(([key, label, max]) => <label key={key}>{label}<input required type="number" min="0" max={max} step="any" value={Number.isFinite(params[key]) ? params[key] : ''} onChange={event => setParams(old => ({ ...old, [key]: event.target.valueAsNumber }))}/></label>)}
        </div>
        <label className="study-checkbox"><input type="checkbox" checked={isogenic} onChange={event => setIsogenic(event.target.checked)}/> Include isogenic reference (zero mutation and zero founder diversity)</label>
        <p>{planned ? `${planned.config.agents.population} starting agents · ${(ticks * planned.config.simulation.fixedDeltaTime).toFixed(1)} simulated seconds per condition · ${studyWork(planned).toLocaleString()} total ticks · sample every ${planned.config.simulation.sampleInterval} ticks` : 'Enter valid settings to calculate total work.'}</p>
        <button type="submit" className="primary">{report ? 'Start new study' : 'Start study'}</button>
      </fieldset>
    </form>
    {configError && <p role="alert">{configError}</p>}
    {study.error && <p role="alert">{study.error}</p>}
    {study.notice && <p role="status">{study.notice}</p>}
    <div className="study-actions">
      <label>Import study JSON<input type="file" accept=".json,application/json" disabled={running} onChange={event => {
        const input = event.currentTarget, file = input.files?.[0];
        input.value = '';
        if (file) void study.importFile(file, load);
      }}/></label>
      {study.importing && <span role="status">Reading study file…</span>}
      {running && <button className="secondary" disabled={study.cancelling} onClick={study.cancel}>{study.cancelling ? 'Cancelling…' : verification ? 'Cancel verification' : 'Cancel study'}</button>}
      {report && <>
        <button className="secondary small" onClick={() => downloadStudy('traittide-study.json', report)}>Export study JSON</button>
        <button className="secondary small" onClick={() => download('traittide-study.csv', studyCSV(report), 'text/csv')}>Export study CSV</button>
        <button className="secondary small" disabled={running || !report.runs.length} onClick={() => study.start(report.setup, report)}>Verify saved measurements</button>
      </>}
    </div>
    {exportWarning && <p role="alert">{exportWarning}</p>}
    {report && <p>{study.origin === 'imported' ? 'Imported evidence' : study.origin === 'stored' ? 'Evidence loaded from browser storage' : 'Freshly computed evidence'}.</p>}
    {report && verification && <section className="study-evidence" aria-label="Measurement verification">
      <h4>Measurement verification</h4>
      {running && <><p role="status">Verifying {report.runs.length} saved conditions. {verification.recomputed.runs.length} recomputed.</p>
        <progress aria-label="Verification tick progress" value={verification.ticks} max={report.runs.length * report.setup.ticks}/></>}
      {verification.comparison && <div role="status">
        <p><strong>{verification.comparison.outcome === 'matched' ? 'Full measurement match.' : verification.comparison.outcome === 'mismatch' ? 'Measurement mismatch.' : 'Verification incomplete.'}</strong>
          {' '}{verification.comparison.checked} of {verification.comparison.saved} saved conditions checked. {verification.comparison.planned - verification.comparison.saved} planned conditions have no saved evidence.</p>
        <p>{verification.comparison.fingerprintsMatched} of {verification.comparison.checked} recomputed fingerprints matched. A fingerprint match alone only checks that field.</p>
        {verification.comparison.differences.length > 0 && <ul className="study-differences">
          {verification.comparison.differences.map(diff => <li key={diff.field}><code>{diff.field}</code> · saved {diff.saved} · recomputed {diff.recomputed}</li>)}
        </ul>}
      </div>}
      {verification.recomputed.runs.length > 0 && <button className="secondary small" onClick={() => downloadStudy('traittide-study-recomputed.json', verification.recomputed)}>Export recomputed evidence</button>}
      <p>The original report remains below. Verification replays saved conditions only. Start a new study to run the full plan.</p>
    </section>}
    {report ? <>
      <div className="study-progress">
        <strong role="status">{running && !verification ? 'Running study' : statuses[report.status]} · {report.runs.length} of {report.setup.seeds.length * conditionIds.length} conditions complete</strong>
        <progress aria-label="Study tick progress" max={studyWork(report.setup)} value={study.ticks}/>
        <p>{study.ticks.toLocaleString()} / {studyWork(report.setup).toLocaleString()} ticks processed. Cancelling keeps completed conditions and discards the unfinished condition.</p>
      </div>
      <StudyPairEvidence report={report}/>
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
              <td>{display(values?.population)}</td><td>{display(values?.foragers)}</td><td>{values?.extinction == null ? '—' : values.extinction ? 'Yes' : 'No'}</td>
              <td>{display(values?.births)}</td><td>{display(values?.deaths)}</td><td>{display(values?.lineages)}</td><td>{display(values?.diversity)}</td>
              <td>{run ? <button className="text-button" aria-label={`Export result for seed ${seed}, ${conditions[condition]}`} onClick={() => download(`traittide-${seed}-${condition}.json`, serializeExperiment(run.result))}>{run.result.stateHash}</button> : '—'}</td>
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
        <p>A dash marks unavailable measurements. Extinction requires at least one founder. Diversity requires living foragers. Sample SD requires at least two paired observations.</p></>}
    </> : <p>Start a study or import a report to see measured outcomes.</p>}
    <p>Enabled and disabled runs share their initial environment, scheduled dry spells and founder genomes. Ecological random draws can differ after trajectories diverge. Mutation, selection, mortality and drift can all affect these outcomes.</p>
  </section>;
}
