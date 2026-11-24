import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Compass, Dices, Library, Waves, Sprout, Sun } from 'lucide-react';
import type { WorldCheckpoint } from '../engine/Checkpoint';
import { useChallengeWorker } from '../useChallengeWorker';
import { comparableChallenges, MAX_CHALLENGE_BYTES, parseChallengeFile, type ChallengeDefinition, type ChallengeEvidence } from '../challenges/Challenge';
import { CURATED_SCENARIOS, createScenario, type ScenarioKey } from '../challenges/scenarios';
import { deleteShelf, encodedFile, exportShelfText, fileKey, listShelf, readShelf, saveShelf, type ShelfCard, type ShelfFile } from '../challenges/library';
import { download } from '../experiments/storage';
import { CreaturePortrait } from './WorldPortrait';
import { RescueAuthor } from './RescueAuthor';
import { RescueAttempt } from './RescueAttempt';
import { RescueReview, RescueShelf, type ReplayCheck } from './RescueShelf';
import { RescueStorageManager } from './RescueStorageManager';
import './rescue.css';
import './rescue-shelf.css';

type Owned = () => boolean;
type Source = { file:ShelfFile; revision:number };
type SavedAttempt = { revision:number; evidence:ChallengeEvidence };
const messageOf = (e:unknown) => e instanceof Error ? e.message : 'Challenge operation failed.';
export default function ChallengeWorkspace({source,resumeId,onExit,returnLabel='Return to Living Worlds'}: { source?:WorldCheckpoint; resumeId?:string; onExit():void; returnLabel?:string }) {
  const worker = useChallengeWorker();
  const [screen,setScreen] = useState<'lobby'|'author'|'play'|'review'>(source ? 'author':'lobby');
  const [showShelf,setShowShelf] = useState(false), [cards,setCards] = useState<ShelfCard[]>([]);
  const [listStatus,setListStatus] = useState<'loading'|'ready'|'error'>('loading');
  const [manage,setManage] = useState(false);
  const [inspected,setInspected] = useState<Source|null>(null);
  const [active,setActive] = useState<ChallengeDefinition|null>(null), [origin,setOrigin] = useState<ScenarioKey|null>(null);
  const [saved,setSaved] = useState<SavedAttempt|null>(null);
  const [review,setReview] = useState<Source|null>(null), [verified,setVerified] = useState<ReplayCheck|null>(null);
  const [comparison,setComparison] = useState<ChallengeEvidence|null>(null);
  const [variant,setVariant] = useState<ScenarioKey>('meadow-refuge'), [seed,setSeed] = useState('42');
  const [authorDef,setAuthorDef] = useState<ChallengeDefinition|null>(null), [draftDirty,setDraftDirty] = useState(false);
  const [copyOf,setCopyOf] = useState<ChallengeDefinition|null>(null);
  const [notice,setNotice] = useState(''), [error,setError] = useState(''), [busy,setBusy] = useState(false);
  const [saveFailed,setSaveFailed] = useState('');
  const generation = useRef(0), listing = useRef(0), working = useRef<false|'import'|'action'>(false);
  const shelf = useRef<HTMLDivElement>(null), heading = useRef<HTMLDivElement>(null), variantBox = useRef<HTMLDetailsElement>(null);
  const manageTrigger = useRef<HTMLButtonElement>(null);
  const savedRef = useRef(saved); savedRef.current = saved;
  const terminalHandled = useRef(false), initialFocus = useRef(true);
  const authorRevision = useRef(new Map<string,number>());
  const focusSaveProblem = useRef(false);
  useEffect(()=>{
    if(focusSaveProblem.current && saveFailed && !busy && !manage) {
      focusSaveProblem.current=false;manageTrigger.current?.focus();
    }
  },[saveFailed,manage,busy]);

  async function refresh() {
    const id = ++listing.current;
    setListStatus('loading');
    try { const items = await listShelf(); if (id === listing.current) { setCards(items);setListStatus('ready'); } }
    catch (e) { if(id === listing.current) { setError(messageOf(e));setListStatus('error'); } }
  }
  useEffect(() => () => { generation.current++; listing.current++; working.current=false; },[]);
  useEffect(() => {
    if (initialFocus.current || screen !== 'lobby') heading.current?.focus({preventScroll:true});
    initialFocus.current=false;
  },[screen]);
  async function run(action:(owned:Owned)=>Promise<unknown>,note='',importing=false) {
    if (working.current && (!importing || working.current !== 'import')) return;
    const id=++generation.current, owned=()=>id === generation.current;
    working.current=importing?'import':'action';setBusy(true);setError('');setNotice('');
    try { await action(owned); if(owned() && note) setNotice(note); }
    catch(e) { if(owned()) setError(messageOf(e)); }
    finally { if(owned()) { working.current=false;setBusy(false); } }
  }
  function exportData(file:ShelfFile) {
    const key = file.format === 'traittide-challenge' ? file.id : file.attemptId;
    download(file.format+'-'+key+'.json',encodedFile(file));
  }
  function reviewed(file:ShelfFile,revision=0) {
    setReview({file,revision});setVerified(null);setComparison(null);setScreen('review');
    void refresh();
  }
  async function begin(def:ChallengeDefinition,owned:Owned,key:ScenarioKey|null=null) {
    await worker.start(def);
    if(!owned()) return;
    terminalHandled.current=false;setSaved(null);savedRef.current=null;setActive(def);setOrigin(key);setSaveFailed('');
    setScreen('play');setReview(null);setVerified(null);setComparison(null);
  }
  useEffect(()=>{
    if (!resumeId) return;
    void run(async owned=>{
      const entry=await readShelf(resumeId);if(!owned())return;
      if (entry.file.format==='traittide-attempt') await resume(entry.file,entry.revision,owned);
      else {reviewed(entry.file,entry.revision);setNotice('The saved record has changed. Its current version is shown.');}
    });
  },[resumeId]);
  function startScenario(key:ScenarioKey,variantSeed?:number) {
    void run(async owned=>{ const d=createScenario(key,variantSeed); await begin(d,owned,key); });
  }
  async function resume(entry:ChallengeEvidence,revision:number,owned:Owned,alreadySaved:SavedAttempt|null = revision ? {revision,evidence:entry}:null) {
    await worker.resume(entry);
    if(!owned()) return;
    const prior=alreadySaved;
    terminalHandled.current=false;setSaved(prior);savedRef.current=prior;setActive(entry.definition);setOrigin(null);setSaveFailed('');
    setScreen('play');setReview(null);setVerified(null);setComparison(null);
  }
  const isSaved = !!worker.progress && !!saved && worker.paused && !worker.failed && saved.evidence.progress.tick === worker.progress.tick &&
    saved.evidence.progress.spent === worker.progress.spent && saved.evidence.progress.status === worker.progress.status;
  const dirty = (screen === 'play' && !isSaved) || (screen === 'author' && draftDirty);
  useEffect(()=>{
    if(!dirty) return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',warn);return ()=>window.removeEventListener('beforeunload',warn);
  },[dirty]);

  async function persist(owned:Owned,forceCapture=false) {
    if(isSaved && !forceCapture) return;
    try {
      if(worker.failed) throw new Error('Worker unavailable. Export the last captured state before leaving.');
      if(!worker.paused) await worker.pause();
      const evidence=await worker.capture();if(!owned()) return;
      const previous=savedRef.current, expected=previous?.evidence.attemptId === evidence.attemptId ? previous.revision : 0;
      const revision=await saveShelf(evidence,expected);
      if(!owned()) return;
      const item={revision,evidence};savedRef.current=item;setSaved(item);setSaveFailed('');
      setNotice(evidence.progress.status==='active' ? 'Attempt saved. You can continue from here next time.' : 'Result saved in this browser.');
    } catch(e) { if(owned()) {focusSaveProblem.current=!manage;setSaveFailed(messageOf(e));}throw e; }
  }
  // One commit per terminal boundary. An aborted write remains explicitly unsaved.
  useEffect(()=>{
    if(screen !== 'play' || !worker.progress || worker.progress.status === 'active' || terminalHandled.current || busy || worker.failed) return;
    terminalHandled.current=true;void run(persist);
  },[screen,worker.progress?.status,busy,worker.failed]);
  function discardDraft() { return !draftDirty || window.confirm('Discard unsaved challenge rules? The source world will be kept.'); }
  function lobby(openShelf:boolean) {
    worker.close();setActive(null);setScreen('lobby');setShowShelf(openShelf);setReview(null);setVerified(null);setComparison(null);
    setManage(false);setInspected(null);setCopyOf(null);setAuthorDef(null);setDraftDirty(false);
    if(openShelf) { void refresh(); requestAnimationFrame(()=>shelf.current?.focus()); }
    else requestAnimationFrame(()=>heading.current?.focus());
  }
  function leave(where:'exit'|'shelf'|'variant'|'retry'|'author',force=false) {
    if(screen === 'author' && !discardDraft()) return;
    void run(async owned=>{
      if(screen === 'play' && where === 'retry' && worker.progress?.status === 'active') {
        if(!window.confirm('Record this attempt as abandoned and start a new one?')) return;
        await worker.abandon();if(!owned())return;await persist(owned,true);
      } else if(screen === 'play' && !isSaved && !force) await persist(owned);
      if(!owned()) return;
      if(where === 'exit') {worker.close();onExit();return;}
      if(where === 'retry' && active) {await begin(active,owned,origin);return;}
      if(where === 'author' && (source || copyOf)) {worker.close();setScreen('author');setDraftDirty(false);return;}
      lobby(where === 'shelf');
      if(where === 'variant') {
        if(origin) setVariant(origin);
        requestAnimationFrame(()=>{ if(variantBox.current) {variantBox.current.open=true;variantBox.current.querySelector('select')?.focus();} });
      }
    });
  }
  function openCard(card:ShelfCard) {
    void run(async owned=>{
      const entry=await readShelf(card.id);if(!owned())return;
      if(manage) {
        if (entry.revision !== card.revision) throw new Error('This record changed in another tab. Refresh the list before inspecting it.');
        setInspected(entry);return;
      }
      if(entry.file.format === 'traittide-attempt') {await resume(entry.file,entry.revision,owned);return;}
      reviewed(entry.file,entry.revision);
    });
  }
  function importFile(f:File) {
    void run(async owned=>{
      if(f.size>MAX_CHALLENGE_BYTES) throw new Error('Import exceeds the 12 MiB file limit.');
      const text=await f.text();if(!owned())return;
      const file=parseChallengeFile(text);reviewed(file);
    },'',true);
  }
  function saveDefinitionOrReview(file:ShelfFile) {
    void run(async owned=>{
      if (screen==='author' && copyOf && file.format==='traittide-challenge' && file.id===copyOf.id)
        throw new Error('Change a goal, time limit, budget or tool to save a separate challenge. Its name alone does not change the rules.');
      const expected=screen === 'review' && review?.file === file ? review.revision : authorRevision.current.get(fileKey(file)) ?? 0;
      const revision=await saveShelf(file,expected);
      if(!owned())return;
      if(screen === 'review') setReview({file,revision});
      else {authorRevision.current.set(fileKey(file),revision);setDraftDirty(false);}
      await refresh();if(owned())setNotice('Saved in this browser.');
    });
  }
  function verify() {
    const file=review?.file;
    if(!file || file.format === 'traittide-challenge') return;
    void run(async owned=>{const result=await worker.verify(file);if(owned()){setVerified(result);setComparison(null);}});
  }
  function compare(id:string) {
    setComparison(null);
    if(!id || !verified?.matched) return;
    void run(async owned=>{
      const {file}=await readShelf(id);if(!owned())return;
      if(file.format === 'traittide-challenge' || !comparableChallenges(verified.original.definition,file.definition))
        throw new Error('These attempts have different starting worlds or rules. Choose two attempts from the same challenge.');
      const result=await worker.verify(file);
      if(!owned())return;
      if(!result.matched) throw new Error('Comparison replay mismatch: '+result.mismatch);
      setComparison(result.recomputed);
    });
  }
  const show=()=>{setShowShelf(true); void refresh(); requestAnimationFrame(()=>shelf.current?.focus());};
  function manageRecords() {
    void run(async owned=>{
      if(!worker.paused && !worker.failed) await worker.pause();
      if(!owned())return;
      setInspected(null);setManage(true);await refresh();
    });
  }
  function closeManager() {
    setManage(false);setInspected(null);
    requestAnimationFrame(()=>{(manageTrigger.current ?? heading.current)?.focus({preventScroll:true});});
  }
  function editCopy(def:ChallengeDefinition) {
    setCopyOf(def);setAuthorDef(def);setDraftDirty(false);authorRevision.current.clear();setScreen('author');setNotice('');setError('');
  }
  function removeCard(card:ShelfCard) {
    if(!window.confirm('Delete '+card.title+' from this browser? Export a copy first to keep it.'))return;
    void run(async owned=>{
      await deleteShelf(card);if(!owned())return;
      if(inspected && fileKey(inspected.file)===card.id)setInspected(null);
      await refresh();if(owned())setNotice('Deleted '+card.title+' from this browser.');
    });
  }
  const shelfProps={cards,busy,listStatus,open:openCard,refresh:()=>void refresh(),remove:removeCard,
    exportFile:(card:ShelfCard)=>void run(async owned=>{const raw=await exportShelfText(card);if(owned())download('traittide-'+card.id.replace(/[^a-z0-9_-]/gi,'-')+'.json',raw);})};
  const authorStart=copyOf?.start ?? source;
  return <main className="lw-page rescue-page" ref={heading} tabIndex={-1}>
    {screen !== 'play' && <header className="rescue-title"><div><span className="lw-overline"><Compass size={14}/> Ecosystem rescue</span>
      <h1>{screen === 'lobby' ? 'Choose a challenge' : screen === 'author' ? 'Design a rescue' : 'Challenge review'}</h1>
      {screen === 'lobby' && <p>Take over a living habitat, choose where to spend your credits and see what survives.</p>}</div>
      <button className="lw-secondary" disabled={busy} onClick={()=>leave('exit')}>{returnLabel} <ArrowRight size={14}/></button></header>}
    {screen === 'lobby' && <>
      <div className="rescue-deck">{CURATED_SCENARIOS.map((c,i)=><article className={'rescue-card '+c.biome} aria-label={c.title} key={c.key}>
        <div className="rescue-illustration"><CreaturePortrait species={i===0?'forager':i===1?'cooperator':'hunter'}/>{i===0?<Sprout/>:i===1?<Sun/>:<Waves/>}</div>
        <div className="rescue-card-copy"><span className="lw-overline">{c.biome} · tested rescue</span><h2>{c.title}</h2><p>{c.description}</p>
          <button className="lw-primary" disabled={busy} onClick={()=>startScenario(c.key)}>Start challenge <ArrowRight size={14}/></button></div>
      </article>)}</div>
      <div className="rescue-lobby-actions"><button className="lw-secondary" disabled={busy} onClick={show}><Library size={16}/>Challenge shelf</button>
        {source && <button className="lw-secondary" disabled={busy} onClick={()=>setScreen('author')}>Create challenge from this world</button>}</div>
      <details className="rescue-panel rescue-variants" ref={variantBox}><summary><Dices size={16}/> Try another starting world</summary>
        <p>Choose a seed to generate a different starting habitat. Each new world is checked against the rules. You may find one that cannot be solved.</p>
        <div className="rescue-actions"><label>Scenario<select value={variant} onChange={e=>setVariant(e.target.value as ScenarioKey)}>{CURATED_SCENARIOS.map(c=><option value={c.key} key={c.key}>{c.title}</option>)}</select></label>
          <label>Variant seed<input type="number" min={0} max={4294967295} value={seed} onChange={e=>setSeed(e.target.value)}/></label>
          <button className="lw-secondary" disabled={busy || seed.trim()===''} onClick={()=>startScenario(variant,Number(seed))}>Start variant</button></div></details>
    </>}
    {screen==='author' && authorStart && <RescueAuthor start={authorStart} initial={authorDef} copying={!!copyOf} busy={busy} onTest={d=>{setAuthorDef(d);setDraftDirty(false);void run(owned=>begin(d,owned));}}
      onSave={d=>{setAuthorDef(d);saveDefinitionOrReview(d);}} onExport={d=>void run(async()=>{exportData(d);setAuthorDef(d);setDraftDirty(false);},'Challenge exported.')}
      onClose={()=>{if(discardDraft())lobby(true);}} onChange={()=>setDraftDirty(true)}/>}
    {screen==='play' && saveFailed && !manage && <aside className="rescue-recovery">
      <p id="rescue-save-problem" role="alert"><strong>Save did not finish.</strong> {saveFailed}</p>
      <button ref={manageTrigger} className="lw-secondary" aria-describedby="rescue-save-problem" disabled={busy} onClick={manageRecords}>Manage saved records</button>
    </aside>}
    {screen==='play' && active && <RescueAttempt key={worker.attemptId ?? active.id} def={active} worker={worker} returnLabel={returnLabel} busy={busy} saved={isSaved}
      operated={(action,note)=>void run(action,note)} save={()=>void run(persist)} exportFile={()=>void run(async owned=>{const f=await worker.capture();if(owned()){exportData(f);setNotice('Exported captured world tick '+f.progress.tick+'.');}})}
      retry={()=>leave('retry')} exit={()=>leave('exit')} shelf={()=>leave('shelf')} variant={origin ? ()=>leave('variant'):undefined}
      author={authorStart && authorDef?.id===active.id ? ()=>leave('author'):undefined}/>}
    {screen==='play' && worker.failed && <button className="lw-secondary" disabled={busy} onClick={()=>void run(async owned=>{
      const f=await worker.capture();if(!owned())return;
      // A saved revision can contain an older, unfinished attempt. Recover the
      // captured boundary and compare with the actual committed evidence.
      await resume(f,savedRef.current?.revision ?? 0,owned,savedRef.current);
      if(owned()) setNotice('Recovered captured world tick '+f.progress.tick+'.');
    })}>Recover last capture</button>}
    {screen==='play' && (saveFailed || worker.failed) && <button className="lw-secondary" onClick={()=>{if(window.confirm('Leave without saving the current state? Keep an exported copy first.'))leave('exit',true);}}>Leave without saving</button>}
    {screen==='review' && review && <RescueReview key={fileKey(review.file)} file={review.file} saved={review.revision>0} cards={cards} busy={busy} verified={verified} comparison={comparison}
      onVerify={verify} onCompare={compare} onContinue={f=>void run(owned=>resume(f,review.revision,owned))} onSave={saveDefinitionOrReview} onExport={f=>void run(async()=>exportData(f),'File exported.')}
      onStart={d=>void run(owned=>begin(d,owned))} onEdit={editCopy} onClose={()=>lobby(true)}/>}
    {screen==='lobby' && showShelf && <div ref={shelf} tabIndex={-1}><RescueShelf {...shelfProps} importFile={importFile}/></div>}
    {manage && active && <RescueStorageManager title={active.title} terminal={worker.progress?.status!=='active'} busy={busy} failed={worker.failed} inspected={inspected?.file ?? null}
      error={error || worker.error || ''} notice={notice} close={closeManager}
      retry={()=>void run(async owned=>{await persist(owned);if(owned())closeManager();})}>
      <RescueShelf {...shelfProps} managing protectedId={saved ? fileKey(saved.evidence) : undefined}/>
    </RescueStorageManager>}
    {!manage && (error || worker.error) && !(screen==='play' && saveFailed===(error || worker.error)) && <p role="alert" className="rescue-error">{error || worker.error}</p>}
    {!manage && notice && <p role="status" className="rescue-notice">{notice}</p>}
  </main>;
}
