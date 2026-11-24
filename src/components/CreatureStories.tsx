import { useState } from 'react';
import { Bookmark, Users } from 'lucide-react';
import { storyForFamily, type StoryFact } from '../analytics/Chronicle';
import type { Agent, SimulationSnapshot } from '../engine/types';
import type { WorldJournal } from '../experiments/personalWorld';

export interface JournalProps {
  journal: WorldJournal;
  onJournalChange(next: WorldJournal): void;
}

export function BookmarkControl({ subject, id, journal, onJournalChange }: JournalProps & { subject: 'creature' | 'family'; id: number }) {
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
    <label>{label}<input name="name" maxLength={40} defaultValue={existing?.name ?? ''} placeholder="Optional name" disabled={full}
      onInput={e => e.currentTarget.setCustomValidity(/[\u0000-\u001f\u007f]/u.test(e.currentTarget.value) ? 'Choose a printable name.' : '')}/></label>
    <div><button className="lw-secondary" disabled={full}><Bookmark size={13} aria-hidden="true"/>{existing ? 'Save ' + subject + ' name' : 'Bookmark ' + subject}</button>
      {existing && <button type="button" className="lw-link" onClick={() => onJournalChange({ ...journal, [collection]: rows.filter(row => row.id !== id) })}>Remove bookmark</button>}</div>
    {full && <small>All {maximum} {subject} bookmarks are in use. Remove one to bookmark another.</small>}
  </form>;
}

export function Bookmarks({ journal, onSelect, onSelectFamily }: {
  journal: WorldJournal; onSelect(id: number): void; onSelectFamily(id: number): void;
}) {
  if (!journal.creatures.length && !journal.families.length) return null;
  return <nav className="lw-bookmarks" aria-label="Your bookmarks"><b><Bookmark size={13}/> Bookmarks</b>
    {journal.creatures.map(row => <button className="lw-link" key={'c' + row.id} onClick={() => onSelect(row.id)}>{row.name || 'Creature'} #{row.id}</button>)}
    {journal.families.map(row => <button className="lw-link" key={'f' + row.id} onClick={() => onSelectFamily(row.id)}>{row.name || 'Family'} · family #{row.id}</button>)}
  </nav>;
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
    {ancestry ? <p className="lw-ancestry">Known ancestry, child to parent<br/><strong>{ancestry.ids.map(i => '#' + i).join(' ← ')}</strong>
      <small>{ancestry.missing ? 'Earlier parental detail is unavailable.' : ancestry.longer ? 'Showing the nearest eight parents.' : 'Earliest known member has no recorded parent.'}</small></p>
      : <p>Individual ancestry details are unavailable.</p>}
    <BookmarkControl subject="family" id={id} journal={journal} onJournalChange={onJournalChange}/>
    <button className="lw-link" onClick={onClose}>Close family record</button>
  </section>;
}
