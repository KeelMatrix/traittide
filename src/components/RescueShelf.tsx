import { BookOpen, Download, FileInput, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { ChallengeDefinition, ChallengeEvidence } from '../challenges/Challenge';
import { metricNames } from '../challenges/labels';
import type { ShelfCard, ShelfFile } from '../challenges/library';
import { secondsText } from '../challenges/duration';
import { OutcomeComparison, OutcomeFacts } from './RescueOutcome';
import { toolNames } from './RescueHabitat';

const groupTitles = { Attempt: 'Unfinished rescues', Result: 'Completed results', Definition: 'Saved challenges', Issue: 'Unreadable records' };
const statusLabels: Record<string,string> = { active:'Paused attempt', succeeded:'Succeeded', failed:'Deadline missed', abandoned:'Abandoned' };
type ShelfProps = {
  cards:ShelfCard[]; busy:boolean; listStatus:'loading'|'ready'|'error'; managing?:boolean; protectedId?:string;
  open(card:ShelfCard):void; exportFile(card:ShelfCard):void; remove(card:ShelfCard):void;
  refresh():void; importFile?(file:File):void;
};
export function RescueShelf({cards,busy,listStatus,managing,protectedId,open,exportFile,remove,refresh,importFile}: ShelfProps) {
  return <section className="rescue-panel rescue-shelf" aria-labelledby="shelf-heading">
    <div className="rescue-section-head"><h2 id="shelf-heading">{managing ? 'Saved records' : 'Challenge shelf'}</h2>
      <button className="lw-secondary" onClick={refresh} disabled={busy}>Refresh shelf</button></div>
    <p>{listStatus==='ready' ? cards.length+' of 12 places used' : '12 places'} in this browser · 48 MiB total. Export a copy to keep it elsewhere.</p>
    {importFile && <label className="rescue-file"><FileInput size={16}/> Import challenge file<input type="file" aria-label="Import challenge file" accept=".json,application/json" onChange={event=>{
      const f=event.currentTarget.files?.[0];event.currentTarget.value='';if(f) importFile(f);
    }}/></label>}
    {listStatus==='loading' && <p role="status">Loading saved records…</p>}
    {listStatus==='ready' && cards.length === 0 && <p>No saved challenges or attempts yet.</p>}
    {listStatus==='ready' && (Object.keys(groupTitles) as (keyof typeof groupTitles)[]).map(group=>{
      const items=cards.filter(c=>(c.issue ? 'Issue' : c.kind)===group);
      if (!items.length) return null;
      return <section key={group} className="rescue-shelf-group" aria-label={groupTitles[group]}>
        <h3>{groupTitles[group]} <small>({items.length})</small></h3>
        <ul className="rescue-shelf-list">{items.map(c=><li key={c.id}><article aria-label={c.title}>
          <div><h4>{c.title}</h4>
            {c.issue ? <p>{c.issue}</p> : <small>{c.kind==='Definition' ? 'Starting world' : statusLabels[c.status]} · {c.objective}
              {c.kind==='Attempt' && ' · '+c.remaining+' credits left'}</small>}</div>
          <div className="rescue-actions">
            {!c.issue && <button className="lw-secondary" disabled={busy} onClick={()=>open(c)}><BookOpen size={14}/>{managing ? 'Inspect record' : c.kind === 'Attempt' ? 'Continue attempt' : c.kind === 'Result' ? 'Review result' : 'Open saved challenge'}</button>}
            <button className="lw-secondary" aria-label={'Export '+c.title} disabled={busy} onClick={()=>exportFile(c)}><Download size={14}/></button>
            {c.id===protectedId ? <small>Current attempt</small> : <button className="lw-secondary" aria-label={'Delete '+c.title} disabled={busy} onClick={()=>remove(c)}><Trash2 size={14}/></button>}
          </div></article></li>)}</ul>
      </section>;
    })}
  </section>;
}

export interface ReplayCheck { matched:boolean; mismatch:string|null; original:ChallengeEvidence; recomputed:ChallengeEvidence }
type ReviewProps = {file:ShelfFile; saved:boolean; busy:boolean; verified:ReplayCheck|null; cards:ShelfCard[]; comparison:ChallengeEvidence|null;
  onVerify():void;onCompare(id:string):void;onStart(def:ChallengeDefinition):void;onEdit(def:ChallengeDefinition):void;onContinue(e:ChallengeEvidence):void;onSave(file:ShelfFile):void;onExport(file:ShelfFile):void;onClose():void;};
export function RescueReview({file,saved,busy,verified,cards,comparison,onVerify,onCompare,onStart,onEdit,onContinue,onSave,onExport,onClose}:ReviewProps) {
  const [other,setOther] = useState('');
  const def=file.format === 'traittide-challenge' ? file : file.definition;
  const step=def.start.config.simulation.fixedDeltaTime;
  const kind=file.format === 'traittide-challenge' ? 'challenge' : file.format === 'traittide-attempt' ? 'attempt' : 'result';
  return <section className="rescue-panel rescue-review" aria-labelledby="review-heading"><div className="rescue-section-head">
    <div><span className="lw-overline">{saved ? 'Saved' : 'Shared'} {kind}{!verified && kind!=='challenge' && ' · not checked yet'}</span><h2 id="review-heading">{def.title}</h2></div>
    <button className="lw-secondary" onClick={onClose} disabled={busy}>Close review</button></div>
    {file.format === 'traittide-challenge' ? <><p>{def.description}</p><p>{def.budget} credits · {secondsText(def.duration,step)} simulated seconds · {def.start.agents.length} creatures at the start</p>
      <ul>{def.objectives.map(o=><li key={o.metric}>{metricNames[o.metric]} · at least {o.min}{o.holdTicks>0 && ', kept for '+secondsText(o.holdTicks,step)+' s'}</li>)}</ul>
      <p>{(Object.keys(def.costs) as (keyof typeof toolNames)[]).map(t=>toolNames[t]+' '+def.costs[t]+' credits').join(' · ') || 'Observation only'}</p>
      <p>The starting world and rules passed validation. A solution still needs a successful attempt.</p>
      <div className="rescue-actions"><button className="lw-primary" disabled={busy} onClick={()=>onStart(def)}>Start challenge</button>
        <button className="lw-secondary" disabled={busy} onClick={()=>onEdit(def)}>Edit a copy</button>
        {!saved && <button className="lw-secondary" disabled={busy} onClick={()=>onSave(file)}>Save challenge</button>}</div>
    </> : <>
      <h3>{statusLabels[file.progress.status]}</h3>
      <OutcomeFacts definition={def} progress={file.progress} phase={file.checkpoint.environment.phase} commands={file.commands} counters={file.checkpoint.counters}/>
      <div className="rescue-actions"><button className="lw-primary" disabled={busy} onClick={onVerify}><RotateCcw size={14}/>Check saved result</button>
        <button className="lw-secondary" disabled={busy} onClick={()=>onStart(def)}>Retry</button></div>
      {verified && <><div className={'rescue-verdict '+(verified.matched ? '' : 'mismatch')} role="status">{verified.matched ? 'Saved result matches the new check.' : 'The new check found a difference. See check details.'}</div>
        <details className="rescue-details"><summary>Check details</summary>
          {verified.mismatch && <p>{verified.mismatch}</p>}
          <h4>Recomputed outcome · {statusLabels[verified.recomputed.progress.status]}</h4>
          <OutcomeFacts definition={def} progress={verified.recomputed.progress} phase={verified.recomputed.checkpoint.environment.phase} commands={verified.recomputed.commands} counters={verified.recomputed.checkpoint.counters}/>
          <button className="lw-secondary" disabled={busy} onClick={()=>onExport(verified.recomputed)}>Export recomputed result</button></details>
        {verified.matched && <div className="rescue-actions">
          {!saved && <button className="lw-secondary" disabled={busy} onClick={()=>onSave(file)}>Save to this browser</button>}
          {file.progress.status === 'active' && <button className="lw-primary" disabled={busy} onClick={()=>onContinue(file)}>Continue attempt</button>}
        </div>}
        {verified.matched && <div className="rescue-compare"><h3>Compare attempts</h3>
          <label>Comparison attempt<select disabled={busy} value={other} onChange={e=>{setOther(e.target.value);onCompare('');}}><option value="">Choose a saved attempt or result</option>
            {cards.filter(c=>c.kind !== 'Definition' && !c.issue && c.id !== 'attempt/'+file.attemptId).map(c=><option key={c.id} value={c.id}>{c.title} · {statusLabels[c.status]} · {c.remaining} credits left · {c.id.slice(-6)}</option>)}</select></label>
          <button className="lw-secondary" disabled={!other || busy} onClick={()=>onCompare(other)}>Compare</button>
          {comparison && <OutcomeComparison definition={def} first={verified.recomputed} second={comparison}/>}
        </div>}
      </>}
    </>}
    <details className="rescue-details"><summary>File details</summary><p>Seed {def.start.config.seed} · starting tick {def.start.tick} · duration {def.duration} ticks · engine {def.engineVersion} · rules {def.rulesVersion} · format {file.version}</p><p>Challenge ID {def.id}{file.format!=='traittide-challenge' && ' · attempt ID '+file.attemptId+' · ending tick '+file.progress.tick}</p></details>
    <button className="lw-secondary" disabled={busy} onClick={()=>onExport(file)}><Download size={14}/>Export original file</button>
  </section>;
}
