import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Download, Flag, Pause, Play, RotateCcw, Save, SkipForward, Sprout } from 'lucide-react';
import type { useChallengeWorker } from '../useChallengeWorker';
import { CHALLENGE_TOOLS, METRIC_LABELS, type ChallengeAction, type ChallengeDefinition, type ChallengeProgress } from '../challenges/Challenge';
import { SPECIES, type Species } from '../engine/types';
import type { HabitatMapTools } from './habitatMapInput';
import { RescueHabitat, suggestedCell, toolNames, toolNotes } from './RescueHabitat';

export const numberText = (value: number) => Number.isInteger(value) ? String(value) : value.toLocaleString('en',{ maximumFractionDigits:2 });
export function OutcomeFacts({ progress }: { progress: ChallengeProgress }) {
  return <dl className="rescue-outcomes">{[
    ['Objectives met',progress.objectives.filter(o=>o.satisfied).length+' / '+progress.objectives.length],
    ['Credits spent',progress.spent], ['Elapsed ticks',progress.elapsed], ['Living creatures',progress.measurements.population],
    ['Original families',progress.measurements.originalFamilies],['Food energy',numberText(progress.measurements.foodEnergy)]
  ].map(([name,value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}
type Worker = ReturnType<typeof useChallengeWorker>;
interface Props {
  def: ChallengeDefinition; returnLabel:string; worker: Worker; busy: boolean; saved: boolean; operated(action: () => Promise<unknown>, note?: string): void;
  save(): void; exportFile(): void; retry(): void; exit(): void; shelf(): void; variant?(): void; author?(): void;
}
export function RescueAttempt({ def,returnLabel,worker,busy,saved,operated,save,exportFile,retry,exit,shelf,variant,author }: Props) {
  const { snapshot,terrain,progress,paused,failed } = worker;
  const allowed = Object.keys(def.costs) as (keyof typeof toolNames)[];
  const [tool,setTool] = useState<keyof typeof toolNames>(allowed[0] ?? 'plant');
  const [col,setCol] = useState('1'), [row,setRow] = useState('1'), [rate,setRate] = useState(String(def.start.config.resources.regeneration));
  const [species,setSpecies] = useState<Species>('forager');
  const [mode,setMode] = useState<HabitatMapTools['mode']>(allowed.length ? 'brush':'inspect');
  const [feedback,setFeedback] = useState(''), [pick,setPick] = useState<number|null>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null), toolInput = useRef<HTMLSelectElement>(null);
  const terminal = !!progress && progress.status !== 'active';
  useEffect(() => { if (terminal) resultHeading.current?.focus({ preventScroll:true }); }, [terminal]);
  function point(cell: number | null) {
    if (terrain && cell !== null) { setCol(String(cell % terrain.cols + 1)); setRow(String(Math.floor(cell/terrain.cols)+1)); }
  }
  function find() {
    if (!terrain || !snapshot || tool === 'regeneration') return;
    const cell = suggestedCell(snapshot,terrain,tool);
    if (cell < 0) setFeedback('No suggested cell found. Inspect the map or choose a different tool.');
    else { point(cell); setFeedback('Selected a candidate at column '+(cell%terrain.cols+1)+', row '+(Math.floor(cell/terrain.cols)+1)+'.'); }
  }
  useEffect(() => {
    if (terrain && snapshot && tool !== 'regeneration') { const cell = suggestedCell(snapshot,terrain,tool); if (cell >= 0) point(cell); }
  }, [tool,terrain?.id]);
  if (!snapshot || !terrain || !progress) return <p role="status">Opening the habitat…</p>;
  const column = Number(col), line = Number(row);
  const cell = Number.isInteger(column) && column >= 1 && column <= terrain.cols && Number.isInteger(line) && line >= 1 && line <= terrain.rows ? (line-1)*terrain.cols+column-1 : null;
  const cost = def.costs[tool];
  const blocked = busy || terminal || failed || !paused || cost === undefined || cost > progress.remaining;
  const edit = (cells: number[]) => {
    if (blocked || tool === 'regeneration') return;
    const action: ChallengeAction = tool === 'introduce' ? { tool,species,cells } : { tool,cells };
    operated(() => worker.intervene(action),toolNames[tool]+' accepted. See the updated budget and objectives.');
  };
  const mapTools: HabitatMapTools = { mode: terminal || !paused || tool === 'regeneration' ? 'inspect' : mode, busy: busy || (mode === 'brush' && blocked && !terminal && paused && tool !== 'regeneration'),
    size:1, onApply:edit,onReject:setFeedback,onCursor:point,onExit:()=>setMode('inspect') };
  const debrief = progress.status === 'succeeded' ? 'Rescue succeeded' : progress.status === 'failed' ? 'Deadline reached' : 'Attempt abandoned';
  const state = terminal ? progress.status : paused ? progress.elapsed === 0 && !progress.spent ? 'Ready' : 'Paused' : 'Running';
  const selected = snapshot.agents.find(a => a.id === pick);
  return <>
    <header className="rescue-title"><div><span className="lw-overline">{terrain.biome} · seed {snapshot.config.seed}</span><h1>{def.title}</h1><p>{def.description}</p></div>
      <button className="lw-secondary" onClick={exit} disabled={busy}>{returnLabel} <ArrowRight size={14}/></button></header>
    <div className={terminal ? 'rescue-playing is-terminal' : 'rescue-playing'}>
      <section className="rescue-habitat-card" aria-label="Challenge habitat">
        <div className="rescue-map-head"><span><i aria-hidden="true"/> {state}</span><span>{snapshot.environment.phase} · world tick {progress.tick}</span>{!terminal && cost !== undefined && <button className="rescue-tool-link" onClick={()=>{toolInput.current?.focus();toolInput.current?.scrollIntoView({block:'center'});}} aria-label="Choose intervention">{toolNames[tool]} · {cost} cr/{tool === 'regeneration' ? 'change' : 'cell'} <ArrowRight size={13}/></button>}</div>
        <RescueHabitat snapshot={snapshot} terrain={terrain} paused={paused} tools={mapTools} activeCell={cell} onSelect={setPick}/>
        <div className="rescue-transport">{!terminal ? <>
          <button className="lw-primary" disabled={busy || failed} onClick={() => operated(paused ? worker.play : worker.pause)}>{paused ? <Play size={15}/> : <Pause size={15}/>} {paused ? 'Run' : 'Pause'}</button>
          <button className="lw-secondary" disabled={busy || !paused || failed} onClick={() => operated(() => worker.step(1))}><SkipForward size={14}/>Step</button>
          <label>Playback speed<select disabled={busy || failed} value={worker.speed} onChange={e => operated(() => worker.setSpeed(Number(e.target.value)))}>
            {[1,2,5,10].map(n => <option value={n} key={n}>{n}×</option>)}</select></label>
        </> : <b>{debrief}</b>}<span>Elapsed <strong data-testid="rescue-elapsed">{progress.elapsed}</strong> / {def.duration} ticks</span></div>
        {!terminal && <details className="rescue-details"><summary>Advance or abandon attempt</summary><div className="rescue-actions">
          <button className="lw-secondary" disabled={busy || !paused || failed} onClick={() => operated(() => worker.step(def.duration-progress.elapsed))}>Advance to deadline</button>
          <button className="lw-secondary" disabled={busy || failed} onClick={() => { if (window.confirm('End this attempt as abandoned?')) operated(worker.abandon); }}>Abandon attempt</button><button className="lw-secondary" disabled={busy || failed} onClick={retry}>Restart attempt</button></div></details>}
        <p id="rescue-map-help" className="rescue-map-help">{mapTools.mode === 'brush' ? 'Drag across cells for one intervention, or focus the map and use arrow keys and Enter. The cell controls below also place a single intervention.' : 'Inspect a creature by selecting it on the map. Use the map controls to zoom or refit the habitat.'}</p>
        {selected && <p className="rescue-map-help">{selected.species} #{selected.id} · energy {numberText(selected.energy)} · {selected.behavior}</p>}
      </section>
      <aside className="rescue-brief rescue-panel">
        <div className="rescue-budget"><span><Sprout size={17}/> Intervention budget</span><strong data-testid="rescue-budget">{progress.remaining} <small>/ {def.budget} credits</small></strong></div>
        <h2>Objectives</h2>
        <ul className="rescue-objectives">{progress.objectives.map(o => <li key={o.metric}><div><b>{METRIC_LABELS[o.metric]}</b><span>{o.satisfied && <Check size={14} aria-label="Met"/>}{numberText(o.value)} / {o.min}</span></div>
          <progress aria-label={METRIC_LABELS[o.metric]+' progress'} max={Math.max(1,o.min)} value={Math.min(o.value,o.min)}/>
          <small>Start {numberText(def.baseline[o.metric])} · {o.holdTicks ? 'Hold '+o.streak+' / '+o.holdTicks+' consecutive ticks' : 'At least '+o.min+' required'}</small></li>)}</ul>
        <p>{def.completion === 'immediate' ? 'Success when all objectives hold.' : 'All objectives must hold at the deadline.'}
          {def.requiredPhase !== 'any' && ' Required phase: '+def.requiredPhase+'.'}</p>
        <div className="rescue-save-state">{saved ? 'Saved in this browser' : 'Unsaved '+(terminal ? 'result':'attempt')}</div>
        <div className="rescue-actions"><button className="lw-secondary" disabled={busy || failed} onClick={save}><Save size={14}/>{terminal ? 'Save result' : 'Save attempt'}</button>
          <button className="lw-secondary" disabled={busy} onClick={exportFile}><Download size={14}/>{terminal ? 'Export result' : 'Export attempt'}</button>{!terminal && <button className="lw-secondary" disabled={busy} onClick={shelf}>Challenge shelf</button>}</div>
      </aside>
    {terminal ? <section className="rescue-panel rescue-debrief" aria-labelledby="debrief-title"><span className="lw-overline"><Flag size={13}/> Debrief</span>
      <h2 id="debrief-title" ref={resultHeading} tabIndex={-1}>{debrief}</h2><OutcomeFacts progress={progress}/>
      <p>{progress.status === 'failed' ? 'At the deadline, one or more objectives or their required environmental phase were unmet.' : progress.status === 'abandoned' ? 'The attempt ended by request at the recorded tick.' : 'The measured objectives and environmental requirement were satisfied.'}</p>
      <div className="rescue-actions"><button className="lw-primary" disabled={busy} onClick={retry}><RotateCcw size={14}/>Retry</button>
        <button className="lw-secondary" disabled={busy} onClick={shelf}>Challenge shelf</button>{variant && <button className="lw-secondary" disabled={busy} onClick={variant}>Try a variant</button>}
        {author && <button className="lw-secondary" disabled={busy} onClick={author}>Edit challenge rules</button>}</div></section> :
    <section className="rescue-panel rescue-interventions" aria-labelledby="intervention-heading"><div><h2 id="intervention-heading">Intervene</h2>
      <p>{!paused ? 'Pause the attempt to choose a site and intervene.' : 'Only the tools permitted by this briefing can change the habitat. Inspection is free.'}</p></div>
      {allowed.length > 0 && <><div className="rescue-fields"><label>Intervention<select ref={toolInput} value={tool} onChange={e => { setTool(e.target.value as typeof tool); setMode('brush'); setFeedback(''); }}>
        {CHALLENGE_TOOLS.map(t => <option key={t} value={t} disabled={def.costs[t] === undefined}>{toolNames[t]} · {def.costs[t] === undefined ? 'unavailable in this challenge' : def.costs[t]+' credits'+(t === 'regeneration' ? ' per change' : ' per cell')}</option>)}</select></label>
        {tool === 'introduce' && <label>Creature species<select value={species} onChange={e => setSpecies(e.target.value as Species)}>{SPECIES.map(s=><option key={s}>{s}</option>)}</select></label>}
        {tool !== 'regeneration' && <label>Map mode<select value={mode} onChange={e => setMode(e.target.value as typeof mode)}><option value="brush">Apply intervention</option><option value="inspect">Inspect</option><option value="pan">Pan</option></select></label>}</div>
        <p>{toolNotes[tool]}</p>
        {tool === 'regeneration' ? <div className="rescue-actions"><label>Food regeneration<input type="number" min="0" max="10" step="any" value={rate} onChange={e => setRate(e.target.value)}/></label>
          <button className="lw-primary" disabled={blocked || rate.trim() === ''} onClick={() => operated(() => worker.intervene({ tool:'regeneration',value:Number(rate) }),'Base food regrowth changed.')}>Apply regrowth</button></div> :
          <div className="rescue-actions rescue-placement"><label>Column<input type="number" min={1} max={terrain.cols} value={col} onChange={e=>setCol(e.target.value)}/></label>
            <label>Row<input type="number" min={1} max={terrain.rows} value={row} onChange={e=>setRow(e.target.value)}/></label>
            <button className="lw-primary" disabled={blocked || cell === null} onClick={() => { if(cell !== null) edit([cell]); }}>Apply to cell</button>
            <button className="lw-secondary" disabled={!paused || busy} onClick={find}>Find a suitable cell</button></div>}
        {cost !== undefined && cost > progress.remaining && <p>Insufficient credits for this intervention.</p>}</>}
      {!allowed.length && <p>This challenge permits observation only.</p>}
      {feedback && <p role="status">{feedback}</p>}
    </section>}</div>
  </>;
}
