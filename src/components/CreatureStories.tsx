import { useRef, useState } from 'react';
import { Bookmark, Dices, GitFork, Users } from 'lucide-react';
import { storyForFamily, type StoryFact } from '../analytics/Chronicle';
import type { Agent, SimulationSnapshot } from '../engine/types';
import type { WorldJournal } from '../experiments/personalWorld';
import { creatureName, storyLine, suggestName } from './storyText';

export interface JournalProps {
  journal: WorldJournal;
  onJournalChange(next: WorldJournal): void;
}

export function BookmarkControl({ subject, id, seed, journal, onJournalChange }: JournalProps & { subject: 'creature' | 'family'; id: number; seed?: number }) {
  const nameInput = useRef<HTMLInputElement>(null);
  const collection = subject === 'family' ? 'families' : 'creatures';
  const rows = journal[collection];
  const existing = rows.find(row => row.id === id);
  const maximum = subject === 'family' ? 4 : 8;
  const full = !existing && rows.length >= maximum;
  const label = subject === 'family' ? 'Family name' : 'Creature name';
  return <form key={id + '/' + (existing?.name ?? '')} className="lw-bookmark" onSubmit={event => {
    event.preventDefault();
    if (full) return;
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim();
    const entry = { id, name };
    onJournalChange({ ...journal, [collection]: existing ? rows.map(row => row.id === id ? entry : row) : [...rows, entry] });
  }}>
    <label>{label}<input ref={nameInput} name="name" maxLength={40} defaultValue={existing?.name ?? ''} placeholder="Optional name" disabled={full}
      onInput={e => e.currentTarget.setCustomValidity(/[\u0000-\u001f\u007f]/u.test(e.currentTarget.value) ? 'Choose a printable name.' : '')}/></label>
    <div><button className="lw-secondary" disabled={full}><Bookmark size={13} aria-hidden="true"/>{existing ? 'Save ' + subject + ' name' : 'Bookmark ' + subject}</button>
      {subject === 'creature' && seed !== undefined && !full && <button type="button" className="lw-link" onClick={() => {
        const input = nameInput.current!;
        input.value = suggestName(id, seed, input.value, journal);
        input.setCustomValidity('');
        input.focus();
      }}><Dices size={14}/>Suggest a name</button>}
      {existing && <button type="button" className="lw-link" onClick={() => onJournalChange({ ...journal, [collection]: rows.filter(row => row.id !== id) })}>Remove bookmark</button>}</div>
    {full && <small>All {maximum} {subject} bookmarks are in use. Remove one to bookmark another.</small>}
  </form>;
}

export function Bookmarks({ journal, agents, selectedId, onSelect, onSelectFamily }: {
  journal: WorldJournal; agents: Agent[]; selectedId: number | null; onSelect(id: number): void; onSelectFamily(id: number): void;
}) {
  if (!journal.creatures.length && !journal.families.length) return null;
  return <nav className="lw-bookmarks" aria-label="Your bookmarks"><b><Bookmark size={13}/> Bookmarks</b>
    {journal.creatures.map(row => {
      const living = agents.some(a => a.id === row.id);
      return <button className="lw-link" key={'c' + row.id} aria-pressed={row.id === selectedId}
        aria-description={living ? 'Living' : 'Died. Read its history.'} onClick={() => onSelect(row.id)}>
        {row.name || 'Creature'} #{row.id}{!living && <small aria-hidden="true">died</small>}</button>;
    })}
    {journal.families.map(row => <button className="lw-link" key={'f' + row.id} onClick={() => onSelectFamily(row.id)}>{row.name || 'Family'} · family #{row.id}</button>)}
  </nav>;
}

export function LifeStory({ id, facts, snapshot, journal, onInspect }: {
  id: number; facts: StoryFact[]; snapshot: SimulationSnapshot; journal: WorldJournal; onInspect(id: number): void;
}) {
  const living = snapshot.agents.find(a => a.id === id);
  const own = facts.find(f => 'agentId' in f && f.agentId === id);
  const parent = living?.parentId ?? (own && 'parentId' in own ? own.parentId : null);
  const lineage = living?.lineageId ?? (own && 'lineageId' in own ? own.lineageId : null);
  const children = new Set(snapshot.agents.filter(a => a.parentId === id).map(a => a.id));
  for (const f of facts) if (f.kind === 'birth' && f.parentId === id) children.add(f.agentId);
  const history = facts.filter(f => (f.kind !== 'sharing' && f.kind !== 'feeding') || f.count === 1);
  if (lineage != null && snapshot.chronicle) {
    const milestones = storyForFamily(snapshot.chronicle, lineage).filter(f => f.kind === 'survival' || f.kind === 'extinction');
    history.push(...milestones);
    history.sort((a, b) => a.id - b.id);
  }
  function relative(ref: number, relationship: string) {
    const alive = snapshot.agents.some(a => a.id === ref);
    return <button type="button" className="lw-link" key={ref} onClick={() => onInspect(ref)}>
      {relationship} · {creatureName(journal, ref)}{!alive && ' (died)'}</button>;
  }
  return <div className="lw-life">
    {(parent !== null || children.size > 0) && <nav className="lw-kin" aria-label="Close relatives">
      <span className="lw-overline"><GitFork size={13}/>Family ties</span>
      {parent !== null && relative(parent, 'Parent')}
      <strong>{creatureName(journal, id)}</strong>
      {Array.from(children).slice(0, 3).map(child => relative(child, 'Child'))}
      {children.size > 3 && <details><summary>{children.size - 3} more children</summary>
        {Array.from(children).slice(3).map(child => relative(child, 'Child'))}</details>}
    </nav>}
    {history.length > 0 && <ol aria-label="Life highlights">{history.slice(-3).reverse().map(f =>
      <li key={f.id} data-kind={f.kind}><small>Tick {f.tick}</small> {storyLine(f, journal)}</li>)}</ol>}
  </div>;
}

type ParentLink = { id: number; parentId: number | null };

/** Only follow recorded single-parent links. Each living agent also carries its own immediate parent ID. */
export function knownAncestry(member: ParentLink, members: readonly Agent[], facts: readonly StoryFact[]) {
  const parents = new Map<number, number | null>();
  for (const f of facts) if ('agentId' in f) parents.set(f.agentId, f.parentId);
  for (const a of members) parents.set(a.id, a.parentId);
  const ids = [member.id];
  let next: number | null | undefined = member.parentId;
  while (typeof next === 'number' && ids.length < 9 && !ids.includes(next)) {
    ids.push(next);
    next = parents.get(next);
  }
  return { ids, missing: next === undefined, longer: typeof next === 'number' };
}

export function FamilyRecord({ id, snapshot, selectedId, journal, onJournalChange, onInspect, onClose }: JournalProps & {
  id: number; snapshot: SimulationSnapshot; selectedId: number | null; onInspect(id: number): void; onClose(): void;
}) {
  const [chosen, setChosen] = useState<number | null>(null);
  const record = snapshot.geneticsResearch?.lineages.find(r => r.lineageId === id);
  const living = snapshot.agents.filter(a => a.lineageId === id);
  const member = living.find(a => a.id === chosen) ?? living.find(a => a.id === selectedId) ?? living.at(0);
  const pageSize = 8;
  const page = member ? Math.floor(living.indexOf(member) / pageSize) : 0;
  const shown = living.slice(page * pageSize, (page + 1) * pageSize);
  const facts = snapshot.chronicle ? storyForFamily(snapshot.chronicle, id) : [];
  const participant = !member && facts.find(f => 'agentId' in f);
  const subject = member ?? (participant ? { id: participant.agentId, parentId: participant.parentId } : undefined);
  const ancestry = subject && knownAncestry(subject, living, facts);
  const name = journal.families.find(f => f.id === id)?.name;
  return <section className="lw-family" aria-label="Selected family">
    <span className="lw-overline"><Users size={14}/> Family record</span>
    <h2>{name || 'Family'} #{id}</h2>
    {record && <p>{record.introduced ? 'Introduced at tick ' + record.introduced.tick : 'Present at the beginning'} · root creature #{record.founderId}.
      {' '}{record.births} natural births · {record.deaths} deaths · highest generation {record.maxGeneration}.</p>}
    <p>{living.length} living {living.length === 1 ? 'member' : 'members'}, including {living.filter(a => a.parentId !== null).length} descendants.
      {record?.extinctAtTick != null && ' Last member died at tick ' + record.extinctAtTick + '.'}</p>
    {member && <><label>Living family member<select value={member.id} onChange={e => setChosen(Number(e.target.value))}>
      {shown.map(a => <option key={a.id} value={a.id}>{journal.creatures.find(b => b.id === a.id)?.name || 'Creature'} #{a.id} · generation {a.generation}</option>)}
    </select></label>
      {living.length > pageSize && <div className="lw-pages">
        <button className="lw-link" disabled={page === 0} onClick={() => setChosen(living[(page - 1) * pageSize].id)}>Previous members</button>
        <span>{page + 1} / {Math.ceil(living.length / pageSize)}</span>
        <button className="lw-link" disabled={(page + 1) * pageSize >= living.length} onClick={() => setChosen(living[(page + 1) * pageSize].id)}>More members</button>
      </div>}
      <button className="lw-secondary" onClick={() => onInspect(member.id)}>Inspect family member</button>
    </>}
    {!member && <p>No living family members to follow. Retained family facts remain in the chronicle.</p>}
    {ancestry ? <p className="lw-ancestry">Known ancestry, child to parent<br/><strong>{ancestry.ids.map(i => creatureName(journal, i)).join(' ← ')}</strong>
      <small>{ancestry.missing ? 'Earlier parental detail is unavailable.' : ancestry.longer ? 'Showing the nearest eight parents.' : 'Earliest known member has no recorded parent.'}</small></p>
      : <p>Individual ancestry details are unavailable.</p>}
    <BookmarkControl subject="family" id={id} journal={journal} onJournalChange={onJournalChange}/>
    <button className="lw-link" onClick={onClose}>Close family record</button>
  </section>;
}
