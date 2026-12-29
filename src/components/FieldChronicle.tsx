import { useState } from 'react';
import { BookOpen, MapPin } from 'lucide-react';
import { narrateFact, storyForCreature, storyForFamily, TRACK_FACT_LIMIT, WORLD_FACT_LIMIT, type StoryFact } from '../analytics/Chronicle';
import type { SimulationSnapshot, Vec2 } from '../engine/types';
import type { WorldJournal } from '../experiments/personalWorld';
import { creatureName, familyName, storyLine } from './storyText';

export interface RecordedPlace extends Vec2 { tick: number; factId: number }

export function ObservationGuide() {
  return <details className="lw-observation-guide"><summary><BookOpen size={15}/> Field guide to observation</summary>
    <ol><li>Inspect a hare. Give it a name and bookmark it, or open its family record.</li>
      <li>Resume and watch the season. Open local conditions to compare plant reserves and regrowth across regions.</li>
      <li>Choose a tick in the world chronicle. Inspect a surviving participant or find the recorded location on the current map.</li>
      <li>To intervene, enter Edit habitat, plant food and resume. Check the plant's reserve as ticks pass.</li>
      <li>Inspect a living family member. Save the world and reopen it from My Worlds to continue following the family.</li></ol>
  </details>;
}

interface Props {
  journal: WorldJournal;
  snapshot: SimulationSnapshot; creatureId: number | null; familyId: number | null;
  onInspect(id: number): void; onFamily(id: number): void; onPlace(place: RecordedPlace): void;
}
const PAGE_SIZE = 5;

export function FieldChronicle({ snapshot, creatureId, familyId, journal, onInspect, onFamily, onPlace }: Props) {
  const [subject, setSubject] = useState<'world' | 'creature' | 'family'>('world');
  const [page, setPage] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const view = snapshot.chronicle;
  if (!view) return null;
  const kind = subject === 'creature' && creatureId === null || subject === 'family' && familyId === null ? 'world' : subject;
  const id = kind === 'creature' ? creatureId : familyId;
  const facts = kind === 'world' ? view.recent : kind === 'creature' ? storyForCreature(view, creatureId!) : storyForFamily(view, familyId!);
  const track = view.tracks.find(t => t.kind === kind && t.id === id);
  const pages = Math.max(1, Math.ceil(facts.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1), end = facts.length - current * PAGE_SIZE;
  const visible = facts.slice(Math.max(0, end - PAGE_SIZE), end).reverse();
  const selected = facts.find(f => f.id === active);
  const clipped = view.nextId - 1 - view.recent.length;
  return <section className="lw-chronicle" aria-label="World chronicle">
    <div className="lw-chronicle-heading"><div><span className="lw-overline"><BookOpen size={13}/> Field journal</span><h2>World chronicle</h2></div>
      <label>Chronicle subject<select value={kind} onChange={e => { setSubject(e.target.value as typeof subject); setPage(0); setActive(null); }}>
        <option value="world">Whole world</option>{creatureId !== null && <option value="creature">{creatureName(journal, creatureId)}</option>}
        {familyId !== null && <option value="family">{familyName(journal, familyId)}</option>}</select></label>
    </div>
    <ol className="lw-facts">{visible.map(f => <li key={f.id} data-kind={f.kind}><button aria-pressed={f.id === active} onClick={() => setActive(f.id)}>
      <span>Tick {f.tick}</span> {storyLine(f, journal)}</button></li>)}</ol>
    {facts.length === 0 && <p>No retained events for this subject.</p>}
    {pages > 1 && <div className="lw-pages"><button className="lw-link" disabled={current === 0} onClick={() => setPage(current - 1)}>Newer</button>
      <span>{current + 1} / {pages}</span><button className="lw-link" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Older</button></div>}
    {selected ? <FactDetail fact={selected} snapshot={snapshot} onInspect={onInspect} onFamily={onFamily} onPlace={onPlace}/> :
      active !== null && <p>The selected entry is outside this subject's retained history.</p>}
    <details className="lw-retention"><summary>What history is kept?</summary>
      <p>{view.nextId - 1} facts recorded in this world. The world chronicle keeps the latest {WORLD_FACT_LIMIT}. {clipped} older entries have left the world list.</p>
      {track && <p>Tracking this {track.kind} since tick {track.sinceTick}. {track.pruned} entries have left its detailed history.</p>}
      <p>Selected and bookmarked subjects keep up to {TRACK_FACT_LIMIT} related facts each. Earlier ancestry or interactions can be unavailable. Births, deaths and family totals still include earlier ticks.</p>
    </details>
  </section>;
}

function FactDetail({ fact, snapshot, onInspect, onFamily, onPlace }: Pick<Props,'snapshot'|'onInspect'|'onFamily'|'onPlace'> & { fact: StoryFact }) {
  const agentId = 'agentId' in fact ? fact.agentId : null;
  const living = agentId !== null && snapshot.agents.some(a => a.id === agentId);
  const family = 'lineageId' in fact ? fact.lineageId : null;
  return <section className="lw-fact-detail" aria-label="Recorded event">
    <b>{fact.kind === 'redistribution' ? 'Regional census comparison' : 'Recorded ' + fact.kind.replace('-', ' ')} · Tick {fact.tick}</b>
    <p>{narrateFact(fact)}</p>
    {fact.kind === 'redistribution' && <p>This compares two population counts. Births, deaths, introductions and movement can all change the share.</p>}
    {fact.kind === 'survival' && <p>These counts describe the family at two boundaries. They do not identify a survival advantage.</p>}
    {'x' in fact && <><p>Recorded position ({fact.x.toFixed(1)}, {fact.y.toFixed(1)}) in world coordinates.</p>
      <button className="lw-link" onClick={() => onPlace({ x: fact.x, y: fact.y, tick: fact.tick, factId: fact.id })}><MapPin size={14}/>Show recorded location</button></>}
    {agentId !== null && (living ? <button className="lw-link" onClick={() => onInspect(agentId)}>Inspect living participant #{agentId}</button> : <p>Creature #{agentId} is no longer living.</p>)}
    {family !== null && <button className="lw-link" onClick={() => onFamily(family)}>Inspect recorded family #{family}</button>}
  </section>;
}
