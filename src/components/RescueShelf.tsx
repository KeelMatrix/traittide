import { BookOpen, Download, FileInput, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { ChallengeDefinition, ChallengeEvidence, ChallengeProgress } from '../challenges/Challenge';
import { METRIC_LABELS } from '../challenges/Challenge';
import type { ShelfCard, ShelfFile } from '../challenges/library';
import { OutcomeFacts, numberText } from './RescueAttempt';
import { toolNames } from './RescueHabitat';

export function RescueShelf({ cards,busy,open,exportFile,remove,refresh,importFile }: {
  cards: ShelfCard[];busy:boolean;open(card:ShelfCard):void;exportFile(card:ShelfCard):void;remove(card:ShelfCard):void;refresh():void;importFile(file:File):void;
}) {
  return <section className="rescue-panel rescue-shelf" aria-labelledby="shelf-heading">
    <div className="rescue-section-head"><h2 id="shelf-heading">Challenge shelf</h2>
      <button className="lw-secondary" onClick={refresh} disabled={busy}>Refresh shelf</button></div>
    <p>Keep definitions, unfinished attempts and results in this browser. The shelf holds 12 entries and 48 MiB. Export a file to take it elsewhere.</p>
    <label className="rescue-file"><FileInput size={16}/> Import challenge file<input type="file" aria-label="Import challenge file" accept=".json,application/json" onChange={event=>{
      const f=event.currentTarget.files?.[0];event.currentTarget.value='';if(f) importFile(f);
    }}/></label>
    {cards.length === 0 ? <p>No saved challenges or attempts yet.</p> : <ul className="rescue-shelf-list">{cards.map(c => <li key={c.id}><article aria-label={c.title}>
      <div><span className="lw-overline">{c.kind} · {c.status}</span><h3>{c.title}</h3>
        <small>{c.kind === 'Definition' ? 'Frozen starting habitat' : 'Elapsed '+c.elapsed+' ticks'} · revision {c.revision}</small>
        {c.issue && <p>{c.issue}</p>}</div><div className="rescue-actions">
        {!c.issue && <><button className="lw-secondary" disabled={busy} onClick={()=>open(c)}><BookOpen size={14}/>{c.kind === 'Attempt' ? 'Continue attempt' : c.kind === 'Result' ? 'Review result' : 'Open definition'}</button>
          <button className="lw-secondary" aria-label={'Export '+c.title} disabled={busy} onClick={()=>exportFile(c)}><Download size={14}/></button></>}
        <button className="lw-secondary" aria-label={'Delete '+c.title} disabled={busy} onClick={()=>remove(c)}><Trash2 size={14}/></button>
      </div></article></li>)}</ul>}
  </section>;
}

export interface ReplayCheck { matched:boolean; mismatch:string|null; original:ChallengeEvidence; recomputed:ChallengeEvidence }
type ReviewProps = {file:ShelfFile;busy:boolean;verified:ReplayCheck|null;cards:ShelfCard[];comparison:{ title:string;progress:ChallengeProgress }|null;
  onVerify():void;onCompare(id:string):void;onStart(def:ChallengeDefinition):void;onContinue(e:ChallengeEvidence):void;onSave(file:ShelfFile):void;onExport(file:ShelfFile):void;onClose():void;};
export function RescueReview({file,busy,verified,cards,comparison,onVerify,onCompare,onStart,onContinue,onSave,onExport,onClose}:ReviewProps) {
  const [other,setOther] = useState('');
  const def=file.format === 'traittide-challenge' ? file : file.definition;
  return <section className="rescue-panel rescue-review" aria-labelledby="review-heading"><div className="rescue-section-head">
    <h2 id="review-heading">{file.format === 'traittide-challenge' ? 'Challenge definition' : 'Attempt evidence'}</h2><button className="lw-secondary" onClick={onClose} disabled={busy}>Close review</button></div>
    <h3>{def.title}</h3><p>{def.description}</p>
    {file.format === 'traittide-challenge' ? <><p>Structurally checked · solvability unverified. Start at world tick {def.start.tick} with {def.budget} credits and {def.duration} ticks.</p>
      <ul>{def.objectives.map(o=><li key={o.metric}>{METRIC_LABELS[o.metric]} ≥ {o.min} · hold {o.holdTicks} ticks</li>)}</ul>
      <p>{(Object.keys(def.costs) as (keyof typeof toolNames)[]).map(t=>toolNames[t]+' '+def.costs[t]+' cr').join(' · ') || 'Observation only'}</p>
      <div className="rescue-actions"><button className="lw-primary" disabled={busy} onClick={()=>onStart(def)}>Start challenge</button><button className="lw-secondary" disabled={busy} onClick={()=>onSave(file)}>Save definition</button></div>
    </> : <>
      <h4>Recorded claim · {file.progress.status}</h4><OutcomeFacts progress={file.progress}/>
      <p>Replay recomputes the objectives, budget, command order and ecosystem from the frozen starting state.</p>
      <div className="rescue-actions"><button className="lw-primary" disabled={busy} onClick={onVerify}><RotateCcw size={14}/>Verify replay</button>
        <button className="lw-secondary" disabled={busy} onClick={()=>onStart(def)}>Retry</button></div>
      {verified && <><div className={'rescue-verdict '+(verified.matched ? '' : 'mismatch')} role="status">{verified.matched ? 'Replay matched the recorded evidence.' : 'Replay mismatch · '+verified.mismatch}</div>
        <h4>Recomputed outcome · {verified.recomputed.progress.status}</h4><OutcomeFacts progress={verified.recomputed.progress}/>
        <div className="rescue-actions"><button className="lw-secondary" disabled={busy} onClick={()=>onExport(verified.recomputed)}>Export recomputed evidence</button>
          {verified.matched && <><button className="lw-secondary" disabled={busy} onClick={()=>onSave(file)}>Save to shelf</button>
            {file.progress.status === 'active' && <button className="lw-primary" disabled={busy} onClick={()=>onContinue(file)}>Continue attempt</button>}</>}</div>
        {verified.matched && <div className="rescue-compare"><h4>Compare attempts</h4>
          <label>Comparison attempt<select value={other} onChange={e=>setOther(e.target.value)}><option value="">Select from the shelf</option>
            {cards.filter(c=>c.kind !== 'Definition' && !c.issue && c.id !== 'attempt/'+file.attemptId).map(c=><option key={c.id} value={c.id}>{c.title} · {c.status} · {c.elapsed} ticks · {c.id.slice(-6)}</option>)}</select></label>
          <button className="lw-secondary" disabled={!other || busy} onClick={()=>onCompare(other)}>Compare</button>
          {comparison && <div><h4>{comparison.title} · {comparison.progress.status}</h4><OutcomeFacts progress={comparison.progress}/><p>Same frozen start and rules. Food energy difference (this attempt minus comparison): {numberText(verified.recomputed.progress.measurements.foodEnergy-comparison.progress.measurements.foodEnergy)}.</p></div>}
        </div>}
      </>}
    </>}
    <button className="lw-secondary" disabled={busy} onClick={()=>onExport(file)}><Download size={14}/>Export original file</button>
  </section>;
}
