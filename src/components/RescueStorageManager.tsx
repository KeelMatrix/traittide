import { useEffect,useRef,type ReactNode } from 'react';
import { metricNames } from '../challenges/labels';
import type { ShelfFile } from '../challenges/library';

interface Props {
  title:string; terminal:boolean; busy:boolean; failed:boolean; inspected:ShelfFile|null; error:string; notice:string;
  children:ReactNode; close():void; retry():void;
}
/** This dialog never opens a worker. The running session stays paused behind it. */
export function RescueStorageManager({title,terminal,busy,failed,inspected,error,notice,children,close,retry}:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  const details=useRef<HTMLHeadingElement>(null);
  const save=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const el=dialog.current;el?.showModal();
    return ()=>{el?.close();};
  },[]);
  useEffect(()=>{if(inspected)details.current?.focus();},[inspected]);
  useEffect(()=>{if(!busy && notice.startsWith('Deleted '))save.current?.focus();},[busy,notice]);
  const def=inspected && (inspected.format==='traittide-challenge' ? inspected : inspected.definition);
  return <dialog ref={dialog} className="rescue-manager" aria-labelledby="manage-title" onCancel={event=>{event.preventDefault();if(!busy)close();}}>
    <header><div><h2 id="manage-title">Manage saved records</h2><p><strong>{title}</strong> {terminal ? 'has ended. Your result stays open.' : 'is paused.'} Inspect or export an old record, then choose which one to delete.</p></div>
      <button className="lw-secondary" disabled={busy} onClick={close}>Back to {terminal ? 'result' : 'attempt'}</button></header>
    {error && <p role="alert" className="rescue-error">{error}</p>}
    {notice && <p role="status" className="rescue-notice">{notice}</p>}
    {inspected && def && <section className="rescue-record-preview" aria-labelledby="inspected-title">
      <h3 id="inspected-title" tabIndex={-1} ref={details}>{def.title}</h3>
      <p>{inspected.format==='traittide-challenge' ? 'Starting world' : 'Recorded '+inspected.progress.status} · {def.start.terrain?.biome} · {inspected.format==='traittide-challenge' ? def.start.agents.length : inspected.progress.measurements.population} creatures</p>
      <ul>{def.objectives.map(o=><li key={o.metric}>{metricNames[o.metric]} · at least {o.min}</li>)}</ul>
      {inspected.format!=='traittide-challenge' && <p>{inspected.progress.spent} credits spent · {inspected.progress.remaining} left</p>}
    </section>}
    {children}
    <footer><button ref={save} className="lw-primary" disabled={busy || failed} onClick={retry}>Retry saving this {terminal ? 'result' : 'attempt'}</button></footer>
  </dialog>;
}
