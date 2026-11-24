import { metricNames } from '../challenges/labels';
import { useState } from 'react';
import { Plus, Save, Download, Play } from 'lucide-react';
import type { WorldCheckpoint } from '../engine/Checkpoint';
import { CHALLENGE_METRICS, CHALLENGE_TOOLS, createChallenge, type ChallengeDefinition, type ChallengeMetric, type ChallengeSpec } from '../challenges/Challenge';
import { toolNames } from './RescueHabitat';
import { secondsText } from '../challenges/duration';

type Props = { start: WorldCheckpoint; initial: ChallengeDefinition | null; copying:boolean; busy: boolean; onTest(def: ChallengeDefinition): void; onSave(def: ChallengeDefinition): void;
  onExport(def: ChallengeDefinition): void; onChange(): void; onClose():void };

function TimeField({label,ticks,step,max,onChange}: {label:string;ticks:number;step:number;max:number;onChange(ticks:number):void}) {
  const [editing,setEditing]=useState<string|null>(null);
  const formatted=Number.isFinite(ticks) ? secondsText(ticks,step) : '';
  return <label>{label}<input type="number" min={0} max={max*step} step="any" value={editing ?? formatted}
    onFocus={()=>setEditing(formatted)} onBlur={()=>setEditing(null)} onChange={e=>{
      const value=e.target.value;setEditing(value);
      onChange(value==='' ? NaN : Math.round(Number(value)/step));
    }}/></label>;
}
export function RescueAuthor({ start, initial, copying, busy, onTest, onSave, onExport, onChange, onClose }: Props) {
  const [spec, setSpec] = useState<ChallengeSpec>(() => initial ? { title:initial.title,description:initial.description,budget:initial.budget,duration:initial.duration,completion:initial.completion,requiredPhase:initial.requiredPhase,objectives:initial.objectives,costs:initial.costs } : ({ title: 'Habitat rescue', description: 'Plant food to replenish the habitat.',
    budget: 6, duration: 120, completion: 'deadline', requiredPhase: 'any',
    objectives: [{ metric: 'foodSites', min: Math.min(1000,start.food.length+1), holdTicks: 0 }], costs: { plant: 2 } }));
  const [error,setError] = useState('');
  const update = (patch: Partial<ChallengeSpec>) => { setSpec(previous => ({ ...previous,...patch })); setError(''); onChange(); };
  function objective(index: number, patch: Partial<ChallengeSpec['objectives'][number]>) {
    update({ objectives: spec.objectives.map((o,i) => i === index ? { ...o,...patch } : o) });
  }
  function make(action: (def: ChallengeDefinition) => void) {
    try { const def = createChallenge(start,spec); setError(''); action(def); }
    catch (e) { setError(e instanceof Error ? e.message : 'Invalid challenge definition.'); }
  }
  const numeric = (s: string) => s === '' ? NaN : Number(s);
  const step=start.config.simulation.fixedDeltaTime;
  return <section className="rescue-author rescue-panel" aria-labelledby="author-heading">
    <h2 id="author-heading">{copying ? 'Edit a copy' : 'Create challenge from this world'}</h2>
    <p>{copying ? 'Change a goal, time limit, budget or tool to create a separate challenge. The original challenge and its results stay saved.' : 'Your personal world stays paused while you design and test this rescue.'}</p>
    <p>Starting world · {start.terrain?.biome} · {start.agents.length} living creatures · {start.food.length} food sites</p>
    <fieldset className="rescue-form-controls" aria-label="Challenge settings" disabled={busy}>
    <div className="rescue-draft-fields">
      <label>Challenge title<input value={spec.title} maxLength={80} onChange={e => update({ title: e.target.value })}/></label>
      <label>Briefing<textarea rows={2} value={spec.description} maxLength={480} onChange={e => update({ description: e.target.value })}/></label>
      <div className="rescue-fields"><TimeField label="Time limit (simulated seconds)" ticks={spec.duration} step={step} max={3600} onChange={duration=>update({duration})}/>
        <label>Budget<input type="number" min={0} max={1000} value={Number.isFinite(spec.budget) ? spec.budget : ''} onChange={e => update({ budget: numeric(e.target.value) })}/></label></div>
      <div className="rescue-fields"><label>Completion<select value={spec.completion} onChange={e => update({ completion: e.target.value as ChallengeSpec['completion'] })}>
        <option value="deadline">At the deadline</option><option value="immediate">As soon as all objectives hold</option></select></label>
        <label>Season needed to finish<select value={spec.requiredPhase} onChange={e => update({ requiredPhase:e.target.value as ChallengeSpec['requiredPhase'] })}>
          {['any','growth','scarcity','recovery','constant'].map(p => <option value={p} key={p}>{p}</option>)}</select></label></div>
    </div>
    <fieldset className="rescue-fieldset"><legend>Objectives</legend>
      {spec.objectives.map((o,i) => <div key={i} className="rescue-objective-form">
        <label>Objective {i+1}<select value={o.metric} onChange={e => objective(i,{ metric:e.target.value as ChallengeMetric })}>
          {CHALLENGE_METRICS.map(m => <option key={m} value={m} disabled={spec.objectives.some((x,j) => j !== i && x.metric === m)}>{metricNames[m]}</option>)}</select></label>
        <label>Minimum {i+1}<input type="number" min={0} step="any" value={Number.isFinite(o.min) ? o.min : ''} onChange={e => objective(i,{ min:numeric(e.target.value) })}/></label>
        <TimeField label={'Keep level '+(i+1)+' for (seconds)'} ticks={o.holdTicks} step={step} max={spec.duration} onChange={holdTicks=>objective(i,{holdTicks})}/>
        {spec.objectives.length > 1 && <button className="lw-secondary" onClick={() => update({ objectives:spec.objectives.filter((_,j) => i !== j) })}>Remove objective {i+1}</button>}
      </div>)}
      <p>Choose how long the goal must stay at or above its minimum. Zero checks the current value.</p>
      {spec.objectives.length < 4 && <button className="lw-secondary" onClick={() => update({ objectives:[...spec.objectives,{ metric:CHALLENGE_METRICS.find(m => !spec.objectives.some(o => o.metric === m))!,min:1,holdTicks:0 }] })}><Plus size={14}/>Add objective</button>}
    </fieldset>
    <fieldset className="rescue-fieldset"><legend>Permitted interventions and costs</legend>
      <p>Choose tools for players. Each selected tool needs a cost in credits.</p>
      <div className="rescue-tool-rules">{CHALLENGE_TOOLS.map(t => <div key={t}><label className="rescue-check"><input type="checkbox" checked={spec.costs[t] !== undefined} onChange={e => {
        const costs = { ...spec.costs }; if (e.target.checked) costs[t] = 1; else delete costs[t]; update({ costs });
      }}/>{toolNames[t]}</label>{spec.costs[t] !== undefined && <label className="rescue-price">Credits<input type="number" min={1} max={100} aria-label={toolNames[t]+' cost'}
        value={Number.isFinite(spec.costs[t]) ? spec.costs[t] : ''} onChange={e => update({ costs:{ ...spec.costs,[t]:numeric(e.target.value) } })}/></label>}</div>)}</div>
    </fieldset>
    <details className="rescue-details"><summary>Exact timing</summary>
      <p>Starting world tick {start.tick}. One step lasts {step} simulated seconds. Time fields round to the nearest whole step.</p>
      <div className="rescue-fields"><label>Duration in ticks<input type="number" min={1} max={3600} value={Number.isFinite(spec.duration) ? spec.duration : ''} onChange={e=>update({duration:numeric(e.target.value)})}/></label>
        {spec.objectives.map((o,i)=><label key={i}>Hold ticks {i+1}<input type="number" min={0} max={spec.duration} value={Number.isFinite(o.holdTicks) ? o.holdTicks : ''} onChange={e=>objective(i,{holdTicks:numeric(e.target.value)})}/></label>)}</div>
    </details>
    </fieldset>
    <p>Sharing includes your title, briefing, starting ecosystem and rules. Private names and bookmarks stay in My Worlds.</p>
    {error && <p role="alert" className="rescue-error">{error}</p>}
    <div className="rescue-actions"><button className="lw-primary" disabled={busy} onClick={() => make(onTest)}><Play size={15}/>Test challenge</button>
      <button className="lw-secondary" disabled={busy} onClick={() => make(onSave)}><Save size={15}/>Save challenge</button>
      <button className="lw-secondary" disabled={busy} onClick={() => make(onExport)}><Download size={15}/>Export challenge</button>
      <button className="lw-secondary" disabled={busy} onClick={onClose}>Back to saved challenges</button></div>
  </section>;
}
