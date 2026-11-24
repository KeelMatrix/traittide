import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Download, Eye, Hand, Pause, Play, RotateCcw, Save, SkipForward } from 'lucide-react';
import type { useChallengeWorker } from '../useChallengeWorker';
import type { ChallengeAction, ChallengeDefinition, ChallengeTool } from '../challenges/Challenge';
import { SPECIES, type Behavior, type Species } from '../engine/types';
import type { HabitatMapTools } from './habitatMapInput';
import { RescueHabitat, toolNotes } from './RescueHabitat';
import { measuredValue, metricNames, numberText, OutcomeFacts, simulatedTime, toolNames } from './RescueOutcome';
import { placementPreview } from './rescuePlacement';
import './rescueAttempt.css';

type Worker = ReturnType<typeof useChallengeWorker>;
type Mode = 'inspect' | 'pan' | ChallengeTool;
const speciesNames: Record<Species,string> = { forager:'Hare', cooperator:'Badger', hunter:'Fox', random:'Beetle' };
const activityNames: Record<Behavior,string> = { foraging:'Seeking food', resting:'Resting', searching:'Exploring',
  fleeing:'Avoiding a hunter', sharing:'Trying to share', hunting:'Pursuing prey' };
interface Props {
  def: ChallengeDefinition; returnLabel:string; worker: Worker; busy: boolean; saved: boolean; operated(action: () => Promise<unknown>, note?: string): void;
  save(): void; exportFile(): void; retry(): void; exit(): void; shelf(): void; variant?(): void; author?(): void;
}
function hints(def: ChallengeDefinition): [string,string] {
  const goals = def.objectives.map(o=>o.metric);
  if (goals.includes('restoredCrossings')) return [
    'Look for deep water at the edge of the bank. Only cells that started as deep water count toward the shallows goal.',
    def.costs.plant ? 'Shallow ground can hold an edible patch. Inspect where creatures forage before choosing a site.' : 'Inspect the habitat after each change and watch the other goals while it runs.',
  ];
  if (goals.includes('originalFamilies')) return [
    'A starting family counts while at least one member is alive. A newly introduced family cannot replace a lost one.',
    def.costs.regeneration && def.costs.plant ? 'Regrowth refills existing patches across the habitat. A planted patch adds food at one site. Check the available credits before choosing.'
      : 'Inspect the plants near surviving family members as the world runs.',
  ];
  if (def.costs.plant) return [
    'The ringed patches are edible. Grass and trees around them are scenery.',
    'Look for creatures close together. Plant food on clear ground within reach, then run the world and watch how much they eat.',
  ];
  return ['Inspect the starting habitat and the goals before spending credits.','You can pause to inspect creatures and review how long each goal has held.'];
}
export function RescueAttempt({ def,returnLabel,worker,busy,saved,operated,save,exportFile,retry,exit,shelf,variant,author }: Props) {
  const { snapshot,terrain,progress,paused,failed } = worker;
  const [mode,setMode] = useState<Mode>('inspect');
  const [col,setCol] = useState('1'), [row,setRow] = useState('1');
  const [stroke,setStroke] = useState<readonly number[]>([]);
  const [rate,setRate] = useState(String(snapshot?.config.resources.regeneration ?? def.start.config.resources.regeneration));
  const [species,setSpecies] = useState<Species>('forager');
  const [feedback,setFeedback] = useState(''), [pick,setPick] = useState<number|null>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const terminal = !!progress && progress.status !== 'active';
  const available = !terminal && paused && !failed;
  const tool = available && mode !== 'inspect' && mode !== 'pan' ? mode : null;
  const quote = useMemo(() => tool && snapshot && terrain && progress
    ? placementPreview(snapshot,terrain,def,progress.remaining,worker.commands.length) : null,
    [tool,snapshot,terrain,def,progress?.remaining,worker.commands.length]);
  useEffect(() => { if (terminal) resultHeading.current?.focus(); }, [terminal]);
  if (!snapshot || !terrain || !progress) return <p role="status">Opening the habitat…</p>;

  const tick = progress.tick, allowed = Object.keys(def.costs) as ChallengeTool[];
  const column = Number(col), line = Number(row);
  const cell = Number.isInteger(column) && column >= 1 && column <= terrain.cols && Number.isInteger(line) && line >= 1 && line <= terrain.rows ? (line-1)*terrain.cols+column-1 : null;
  const target = stroke.length ? [...stroke] : cell === null ? [] : [cell];
  const actionFor = (cells: number[]): ChallengeAction | null => {
    if (!tool) return null;
    if (tool === 'regeneration') return { tool, value: rate.trim() ? Number(rate) : NaN };
    return tool === 'introduce' ? { tool,species,cells } : { tool,cells };
  };
  const pending = actionFor(target);
  const price = pending && quote && (target.length || tool === 'regeneration') ? quote(pending) : null;
  function point(i: number | null) {
    if (i === null || !terrain) return;
    setCol(String(i % terrain.cols + 1)); setRow(String(Math.floor(i/terrain.cols) + 1));
  }
  function choose(next: Mode) {
    setMode(next); setFeedback(''); setStroke([]);
    if (next === 'regeneration') setRate(String(snapshot!.config.resources.regeneration));
    if (next !== 'inspect' && next !== 'pan' && next !== 'regeneration') {
      const a = snapshot!.agents.find(a=>a.id === pick);
      const x = a?.x ?? terrain!.width/2, y = a?.y ?? terrain!.height/2;
      point(Math.min(terrain!.cols-1,Math.floor(x/terrain!.width*terrain!.cols))+
        Math.min(terrain!.rows-1,Math.floor(y/terrain!.height*terrain!.rows))*terrain!.cols);
    }
  }
  function apply(cells: number[]) {
    const action = actionFor(cells);
    if (!action || busy || !quote || !paused || failed || terminal) return;
    if (!cells.length && action.tool !== 'regeneration') { setFeedback('Choose a cell inside the habitat.'); return; }
    const {cost,problem} = quote(action);
    if (problem) { setFeedback(problem); return; }
    setFeedback('');
    operated(() => worker.intervene(action), toolNames[action.tool]+' applied for '+cost+' '+(cost===1?'credit.':'credits.'));
  }
  function find() {
    if (!terrain || !quote || !tool || tool === 'regeneration') return;
    const start = cell ?? 0;
    for (let i=0; i<Math.min(terrain.cells.length,64); i++) {
      const index = (start+i)%terrain.cells.length;
      const action = actionFor([index]);
      if (action && !quote(action).problem) { point(index); setFeedback('Selected column '+(index%terrain.cols+1)+', row '+(Math.floor(index/terrain.cols)+1)+'.'); return; }
    }
    setFeedback('No suitable target among the '+Math.min(64,terrain.cells.length)+' cells checked. Choose another part of the map.');
  }
  const last = worker.commands.at(-1);
  const sameTarget = !!last && !!tool && last.action.tool === tool && last.action.tool !== 'regeneration' &&
    target.length > 0 && target.every(i=>('cells' in last.action) && last.action.cells.includes(i));
  const targetProblem = !price && tool && tool !== 'regeneration' ? 'Choose a column from 1 to '+terrain.cols+' and a row from 1 to '+terrain.rows+'.' : price?.problem;
  const repeatHint = sameTarget && price?.problem && price.cost <= progress.remaining && last.tick === tick && (
    tool === 'plant' ? 'This cell has food. Choose another site to plant again.' : 'This target has changed. Choose another site to use the tool again.');
  const mapTools: HabitatMapTools = {
    mode: tool && tool !== 'regeneration' ? 'brush' : mode === 'pan' ? 'pan' : 'inspect', size:1, busy:busy && !!tool,
    onApply:apply, onReject:setFeedback,onCursor:point,onStroke:setStroke,onExit:()=>choose('inspect'),
  };
  const selected = snapshot.agents.find(a=>a.id===pick);
  const state = terminal ? progress.status : !paused ? 'Running' : !progress.elapsed && !progress.spent ? 'Ready' : 'Paused';
  const debrief = progress.status === 'succeeded' ? 'Rescue succeeded' : progress.status === 'failed' ? 'Deadline reached' : 'Attempt abandoned';
  const saveText = saved ? 'Saved in this browser' : terminal ? 'Unsaved result' : 'Unsaved attempt';
  const [hintOne,hintTwo] = hints(def);
  const inspectNext = () => {
    const index = snapshot.agents.findIndex(a=>a.id === pick);
    choose('inspect');
    setPick(snapshot.agents[(index+1)%snapshot.agents.length]?.id ?? null);
  };
  return <div className="rescue-field" onKeyDown={e=>{
    if (e.key === 'Escape' && mode !== 'inspect' && !e.defaultPrevented) { e.preventDefault(); choose('inspect'); }
  }}>
    <header className="rescue-title rescue-field-title"><div>
      <span className="lw-overline">{terrain.biome} · {state}</span><h1>{def.title}</h1>
      {!terminal && <p>{def.description}</p>}</div>
      <div className="rescue-field-save"><span>{saveText}</span>
        <button className="lw-secondary" disabled={busy || failed} onClick={save}><Save size={14}/>{terminal ? 'Save result' : 'Save attempt'}</button></div>
    </header>
    <div className={'rescue-playing '+(terminal?'is-terminal':'')}>
      {terminal && <section className="rescue-panel rescue-debrief" aria-labelledby="debrief-title">
        <h2 id="debrief-title" ref={resultHeading} tabIndex={-1}>{debrief}</h2>
        <OutcomeFacts definition={def} progress={progress} phase={snapshot.environment.phase} commands={worker.commands} counters={snapshot.metrics.counters}/>
        <div className="rescue-actions"><button className="lw-primary" disabled={busy} onClick={retry}><RotateCcw size={14}/>Retry</button>
          <button className="lw-secondary" disabled={busy} onClick={shelf}>Challenge shelf</button></div>
      </section>}
      <section className="rescue-habitat-card" aria-label="Challenge habitat">
        <div className="rescue-field-bar"><span>{snapshot.environment.phase}</span>
          <strong data-testid="rescue-budget">{progress.remaining} / {def.budget} credits</strong></div>
        {!terminal && <a className="rescue-goal-link" href="#rescue-goals">Goal · {def.objectives.map(o=>numberText(o.min)+' '+metricNames[o.metric].toLowerCase()+(o.holdTicks ? ' for '+simulatedTime(o.holdTicks,def) : '')).join(' · ')} <ArrowRight size={12}/></a>}
        {!terminal && <div className="rescue-mode-bar" role="group" aria-label="Map controls">
          <button aria-pressed={mapTools.mode==='inspect' && tool===null} onClick={()=>choose('inspect')}><Eye size={15}/>Inspect</button>
          <button aria-pressed={mode==='pan'} onClick={()=>choose('pan')}><Hand size={15}/>Pan</button>
          {allowed.map(t=><button key={t} aria-label={toolNames[t]} aria-pressed={tool===t} disabled={!available || busy || progress.remaining < def.costs[t]!}
            title={progress.remaining < def.costs[t]! ? 'Too few credits' : !paused ? 'Pause to intervene' : undefined}
            aria-description={def.costs[t]+' credits per '+(t==='regeneration'?'change':'cell')} onClick={()=>choose(t)}>{toolNames[t]} <small>{def.costs[t]} cr</small></button>)}
        </div>}
        <RescueHabitat activeTool={tool} snapshot={snapshot} terrain={terrain} paused={paused} tools={mapTools} activeCell={cell} selectedId={pick} invalidTarget={!!targetProblem && !repeatHint} onSelect={setPick}/>
        {!terminal && <div className="rescue-target" id="rescue-map-help">
          {tool ? <><strong>{toolNames[tool]} active</strong> · {tool==='regeneration' ? def.costs[tool]+' credits per change' : (price ? price.cost : def.costs[tool])+' credits for '+Math.max(1,target.length)+' '+(target.length>1?'cells':'cell')}
            {last && last.tick===tick && <p className="rescue-receipt"><Check size={13}/> Last change applied · {toolNames[last.action.tool]} · {last.cost} credits spent</p>}
            {repeatHint ? <p>{repeatHint}</p> : targetProblem ? <p className="rescue-invalid">{targetProblem}</p> : <p>{tool==='regeneration'?'Choose a rate below, then apply.':'Click, tap or drag to place. Escape returns to inspection.'}</p>}</>
            : mode==='pan' ? 'Drag or use the arrow keys to move around the map.' : 'Select a creature to inspect it. Inspection is free.'}
          {allowed.length>0 && allowed.every(t=>progress.remaining < def.costs[t]!) && <p>No affordable tools left. You can still inspect and run the world.</p>}
        </div>}
        {tool==='regeneration' && <div className="rescue-inline-setting">
          <label>Food regeneration<input type="number" min="0" max="10" step=".1" value={rate} onChange={e=>setRate(e.target.value)}/></label>
          <button className="lw-primary" disabled={busy || !!price?.problem || !price} onClick={()=>apply([])}>Apply regrowth</button>
        </div>}
        {tool==='introduce' && <label className="rescue-inline-setting">Creature species<select value={species} onChange={e=>setSpecies(e.target.value as Species)}>{SPECIES.map(s=><option value={s} key={s}>{speciesNames[s]}</option>)}</select></label>}
        <div className="rescue-transport">{!terminal && <>
          <button className="lw-primary" disabled={busy || failed} onClick={()=>{choose('inspect'); operated(paused ? worker.play : worker.pause);}}>{paused ? <Play size={15}/> : <Pause size={15}/>} {paused ? 'Run' : 'Pause'}</button>
          <button className="lw-secondary" disabled={busy || !paused || failed} onClick={()=>operated(()=>worker.step(1))}><SkipForward size={14}/>Step</button>
          <label>Playback speed<select value={worker.speed} disabled={busy || failed} onChange={e=>operated(()=>worker.setSpeed(Number(e.target.value)))}>
            {[1,2,5,10].map(n=><option key={n} value={n}>{n}×</option>)}</select></label></>}
          <span>{simulatedTime(progress.elapsed,def)} of {simulatedTime(def.duration,def)} simulated</span></div>
        {mapTools.mode==='inspect' && <div className="rescue-specimen">
          <button className="lw-secondary" disabled={!snapshot.agents.length} onClick={inspectNext}>{selected ? 'Next creature' : 'Inspect a creature'}</button>
          {selected && <span><strong>{speciesNames[selected.species]} #{selected.id}</strong> · {numberText(selected.energy)} energy · {activityNames[selected.behavior]}</span>}
        </div>}
        <p className="rescue-map-help" id={terminal?'rescue-map-help':undefined}>Ringed patches grow edible berries. Other greenery is scenery.</p>
        {tool && tool!=='regeneration' && <details className="rescue-details"><summary>Choose a cell by number</summary>
          <div className="rescue-actions rescue-placement"><label>Column<input type="number" min="1" max={terrain.cols} value={col} onChange={e=>setCol(e.target.value)}/></label>
            <label>Row<input type="number" min="1" max={terrain.rows} value={row} onChange={e=>setRow(e.target.value)}/></label>
            <button className="lw-primary" disabled={busy || cell===null || !!price?.problem} onClick={()=>cell!==null && apply([cell])}>Apply to cell</button>
            <button className="lw-secondary" disabled={busy} onClick={find}>Find a suitable cell</button></div>
          <p>On the map, use the arrow keys to choose a cell and Enter to apply.</p></details>}
        {feedback && <p className="rescue-map-help" role="status">{feedback}</p>}
      </section>
      {!terminal && <aside className="rescue-brief rescue-panel">
        <h2 id="rescue-goals" tabIndex={-1}>Rescue goals</h2>
        <ul className="rescue-objectives">{progress.objectives.map(o=><li key={o.metric}><div><b>{metricNames[o.metric]}</b>
          <span>{o.satisfied && <Check size={14} aria-label="Met"/>}{measuredValue(o)} / {numberText(o.min)}</span></div>
          <progress aria-label={metricNames[o.metric]+' progress'} value={Math.min(o.value,o.min)} max={o.min}/>
          {o.holdTicks>0 && <small>Keep this level for {simulatedTime(o.holdTicks,def)} · held {simulatedTime(o.streak,def)}</small>}</li>)}</ul>
        <p>{def.completion==='deadline'?'Meet all goals at the deadline.':'Finish when all goals hold.'}
          {def.requiredPhase!=='any' && ' The required season is '+def.requiredPhase+'.'}</p>
        <p className="rescue-observation">{numberText(snapshot.metrics.counters.foodConsumed-def.start.counters.foodConsumed)} food eaten since the start · {progress.measurements.population} living creatures</p>
        <details className="rescue-guidance"><summary>Need a hint?</summary><p>{hintOne}</p>
          <details><summary>Another hint</summary><p>{hintTwo}</p></details></details>
      </aside>}
    </div>
    <div className="rescue-utility"><button className="lw-secondary" disabled={busy} onClick={exportFile}><Download size={14}/>{terminal?'Export result':'Export attempt'}</button>
      {!terminal && <button className="lw-secondary" disabled={busy} onClick={shelf}>Challenge shelf</button>}
      <button className="lw-secondary" onClick={exit} disabled={busy}>{returnLabel}<ArrowRight size={14}/></button>
      {terminal && variant && <button className="lw-secondary" disabled={busy} onClick={variant}>Try a variant</button>}
      {terminal && author && <button className="lw-secondary" disabled={busy} onClick={author}>Edit challenge rules</button>}</div>
    {!terminal && <details className="rescue-details rescue-more"><summary>Advance or abandon attempt</summary><div className="rescue-actions">
      <button className="lw-secondary" disabled={busy || !paused || failed} onClick={()=>operated(()=>worker.step(def.duration-progress.elapsed))}>Advance to deadline</button>
      <button className="lw-secondary" disabled={busy || failed} onClick={()=>{if(window.confirm('End this attempt as abandoned?')) operated(worker.abandon);}}>Abandon attempt</button>
      <button className="lw-secondary" disabled={busy || failed} onClick={retry}>Restart attempt</button></div></details>}
    <details className="rescue-details rescue-more"><summary>Challenge details</summary>
      <p>Seed {snapshot.config.seed} · world tick {tick} · elapsed <span data-testid="rescue-elapsed">{progress.elapsed}</span> of {def.duration} ticks · {def.start.config.simulation.fixedDeltaTime} seconds per tick.</p>
      <p>Engine {def.engineVersion} · rules {def.rulesVersion} · file version {def.version} · {def.id}</p>
      <ul id="rescue-tool-costs">{allowed.map(t=><li key={t}>{toolNames[t]} · {def.costs[t]} credits per {t==='regeneration'?'change':'cell'}. {toolNotes[t]}</li>)}</ul>
      <p>{allowed.length ? 'Other tools are unavailable for this challenge.' : 'This challenge allows observation only.'}</p>
      {progress.objectives.map(o=><p key={o.metric}>{metricNames[o.metric]} started at {numberText(def.baseline[o.metric])}, now {o.value}. Minimum {o.min}. Qualifying interval {o.streak} / {o.holdTicks} ticks.</p>)}
    </details>
  </div>;
}
