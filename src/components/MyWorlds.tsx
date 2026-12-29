import { useRef, useState } from 'react';
import { ChevronDown, FolderOpen, Upload } from 'lucide-react';
import type { LibraryCard as WorldCard } from '../experiments/worldLibrary';
import { BIOME_NAMES } from '../experiments/livingWorld';

export interface MyWorldsProps {
  worlds: WorldCard[];
  activeId: string | null;
  dirty: boolean;
  busy: boolean;
  onOpen(id: string): void;
  onRename(id: string, name: string): void;
  onDuplicate(id: string): void;
  onExport(id: string): void;
  onDelete(id: string): void;
  onImport(file: File): void;
}

function LibraryCard({ card, library }: { card: WorldCard; library: MyWorldsProps }) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(card.name);
  const active = library.activeId === card.id;
  return <section className="lw-library-card" aria-label={card.name}>
    <div className="lw-card-heading"><h3>{card.name}</h3><small>{card.corrupt ? 'Unreadable' : active && library.dirty ? 'Active · unsaved changes' : active ? 'Active · saved' : 'Saved'}</small></div>
    {card.corrupt ? <p>{card.issue ?? 'This entry could not be validated.'} You can delete it to reclaim its space.</p> :
      <p>{card.biome ? BIOME_NAMES[card.biome] : 'Lab ecosystem'} · {card.population.toLocaleString()} creatures · {card.phase === 'constant' ? 'steady conditions' : card.phase}</p>}
    {card.memory && <p className="lw-memory">{card.memory}</p>}
    {!card.corrupt && <details className="lw-world-details"><summary>Save details</summary>Saved tick {card.tick.toLocaleString()} · revision {card.revision}</details>}
    {renaming ? <form className="lw-card-confirm" onSubmit={event => {
      event.preventDefault();
      if (name.trim()) { setRenaming(false); library.onRename(card.id, name.trim()); }
    }}>
      <label>New world name<input autoFocus maxLength={80} required value={name} onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setRenaming(false); } }}/></label>
      <button className="lw-secondary" disabled={library.busy || !name.trim()}>Save name</button>
      <button type="button" className="lw-link" onClick={() => setRenaming(false)}>Cancel</button>
    </form> : <div className="lw-card-actions">
      {!card.corrupt && <>
        <button className="lw-secondary" disabled={library.busy} onClick={() => library.onOpen(card.id)}>Continue</button>
        <button className="lw-link" disabled={library.busy} onClick={() => library.onDuplicate(card.id)}>Duplicate</button>
        <button className="lw-link" disabled={library.busy} onClick={() => library.onExport(card.id)}>Export</button>
        <button className="lw-link" disabled={library.busy} onClick={() => { setName(card.name); setRenaming(true); }}>Rename</button>
      </>}
      <button className="lw-link" disabled={library.busy} onClick={() => library.onDelete(card.id)}>Delete</button>
    </div>}
  </section>;
}

export function MyWorlds(props: MyWorldsProps) {
  const input = useRef<HTMLInputElement>(null);
  return <details className="lw-library">
    <summary><FolderOpen size={18}/> My Worlds <ChevronDown size={15}/></summary>
    <div className="lw-library-inner">
      <div className="lw-library-heading"><p>Worlds reopen paused. Save up to 8 here in this browser. Export a world to keep a separate copy.</p>
        <button className="lw-secondary" disabled={props.busy} onClick={() => input.current?.click()}><Upload size={14}/> Import world</button>
        <input ref={input} hidden type="file" accept=".json,application/json" aria-label="Import world checkpoint" onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) props.onImport(file);
        }}/></div>
      {props.worlds.length ? <div className="lw-library-grid">{props.worlds.map(card => <LibraryCard key={card.id} card={card} library={props}/>)}</div> :
        <p className="lw-rule">No saved worlds yet. Open a habitat, give it a name and choose Save world.</p>}
    </div>
  </details>;
}
