import { useState } from 'react';
import { Plus, Save, Download, Play } from 'lucide-react';
import type { WorldCheckpoint } from '../engine/Checkpoint';
import { CHALLENGE_METRICS, CHALLENGE_TOOLS, METRIC_LABELS, createChallenge, type ChallengeDefinition, type ChallengeMetric, type ChallengeSpec } from '../challenges/Challenge';
import { toolNames } from './RescueHabitat';

type Props = { start: WorldCheckpoint; initial: ChallengeDefinition | null; busy: boolean; onTest(def: ChallengeDefinition): void; onSave(def: ChallengeDefinition): void;
  onExport(def: ChallengeDefinition): void; onChange(): void };
export function RescueAuthor({ start, initial, busy, onTest, onSave, onExport, onChange }: Props) {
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
  return <section className="rescue-author rescue-panel" aria-labelledby="author-heading">
    <h2 id="author-heading">Create challenge from this world</h2>
    <p>The draft starts from an independent copy at world tick {start.tick}. It contains {start.agents.length} living creatures and {start.food.length} food sites in {start.terrain?.biome}.</p>
    <div className="rescue-draft-fields">
      <label>Challenge title<input value={spec.title} maxLength={80} onChange={e => update({ title: e.target.value })}/></label>
      <label>Briefing<textarea rows={2} value={spec.description} maxLength={480} onChange={e => update({ description: e.target.value })}/></label>
      <div className="rescue-fields"><label>Duration in ticks<input type="number" min={1} max={3600} value={Number.isFinite(spec.duration) ? spec.duration : ''} onChange={e => update({ duration: numeric(e.target.value) })}/></label>
        <label>Budget<input type="number" min={0} max={1000} value={Number.isFinite(spec.budget) ? spec.budget : ''} onChange={e => update({ budget: numeric(e.target.value) })}/></label></div>
      <div className="rescue-fields"><label>Completion<select value={spec.completion} onChange={e => update({ completion: e.target.value as ChallengeSpec['completion'] })}>
        <option value="deadline">At the deadline</option><option value="immediate">As soon as all objectives hold</option></select></label>
        <label>Required evaluation phase<select value={spec.requiredPhase} onChange={e => update({ requiredPhase:e.target.value as ChallengeSpec['requiredPhase'] })}>
          {['any','growth','scarcity','recovery','constant'].map(p => <option value={p} key={p}>{p}</option>)}</select></label></div>
    </div>
    <fieldset className="rescue-fieldset"><legend>Objectives</legend>
      {spec.objectives.map((o,i) => <div key={i} className="rescue-objective-form">
        <label>Objective {i+1}<select value={o.metric} onChange={e => objective(i,{ metric:e.target.value as ChallengeMetric })}>
          {CHALLENGE_METRICS.map(m => <option key={m} value={m} disabled={spec.objectives.some((x,j) => j !== i && x.metric === m)}>{METRIC_LABELS[m]}</option>)}</select></label>
        <label>Minimum {i+1}<input type="number" min={0} step="any" value={Number.isFinite(o.min) ? o.min : ''} onChange={e => objective(i,{ min:numeric(e.target.value) })}/></label>
        <label>Hold ticks {i+1}<input type="number" min={0} max={spec.duration} value={Number.isFinite(o.holdTicks) ? o.holdTicks : ''} onChange={e => objective(i,{ holdTicks:numeric(e.target.value) })}/></label>
        {spec.objectives.length > 1 && <button className="lw-secondary" onClick={() => update({ objectives:spec.objectives.filter((_,j) => i !== j) })}>Remove objective {i+1}</button>}
      </div>)}
      <p>Hold ticks require consecutive simulated ticks above or at the minimum. Zero checks the current measurement.</p>
      {spec.objectives.length < 4 && <button className="lw-secondary" onClick={() => update({ objectives:[...spec.objectives,{ metric:CHALLENGE_METRICS.find(m => !spec.objectives.some(o => o.metric === m))!,min:1,holdTicks:0 }] })}><Plus size={14}/>Add objective</button>}
    </fieldset>
    <fieldset className="rescue-fieldset"><legend>Permitted interventions and costs</legend>
      <p>Choose tools for players. Each selected tool needs a cost in credits.</p>
      <div className="rescue-tool-rules">{CHALLENGE_TOOLS.map(t => <div key={t}><label className="rescue-check"><input type="checkbox" checked={spec.costs[t] !== undefined} onChange={e => {
        const costs = { ...spec.costs }; if (e.target.checked) costs[t] = 1; else delete costs[t]; update({ costs });
      }}/>{toolNames[t]}</label>{spec.costs[t] !== undefined && <label className="rescue-price">Credits<input type="number" min={1} max={100} aria-label={toolNames[t]+' cost'}
        value={Number.isFinite(spec.costs[t]) ? spec.costs[t] : ''} onChange={e => update({ costs:{ ...spec.costs,[t]:numeric(e.target.value) } })}/></label>}</div>)}</div>
    </fieldset>
    <p>Sharing includes this title, briefing, frozen ecosystem and rules. Personal world names, creature nicknames and bookmarks stay in My Worlds. Test the rules to see whether a solution is possible.</p>
    {error && <p role="alert" className="rescue-error">{error}</p>}
    <div className="rescue-actions"><button className="lw-primary" disabled={busy} onClick={() => make(onTest)}><Play size={15}/>Test challenge</button>
      <button className="lw-secondary" disabled={busy} onClick={() => make(onSave)}><Save size={15}/>Save definition</button>
      <button className="lw-secondary" disabled={busy} onClick={() => make(onExport)}><Download size={15}/>Export definition</button></div>
  </section>;
}
