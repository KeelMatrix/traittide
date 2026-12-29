import { recordTransaction } from './browserRecords';
import type { Biome } from '../engine/Terrain';
import { MAX_CHECKPOINT_BYTES, type WorldCheckpoint } from '../engine/Checkpoint';

import { parsePersonalWorld, personalWorld, worldName, type WorldView } from './personalWorld';
import { storyForCreature } from '../analytics/Chronicle';

export const WORLD_LIMIT = 8;
export const LIBRARY_BYTES = 48 * 1024 * 1024;
const DB = 'traittide-personal-worlds-v1';
const STORE = 'worlds';
export const newWorldId = () => crypto.randomUUID();
interface Entry { id: string; name: string; revision: number; json: string }
export interface LibraryEntry { id: string; name: string; revision: number; checkpoint: WorldCheckpoint; view: WorldView }
export interface LibraryCard {
  id: string; name: string; revision: number; biome: Biome | null; tick: number; population: number; corrupt?: boolean; issue?: string;
  phase?: string; memory?: string;
}
/** A note about the suspended checkpoint. No elapsed time or new events are implied. */
export function returnNote({ agents, chronicle, environment, tick }: WorldCheckpoint, view: WorldView) {
  const creature = view.journal.creatures.find(c => c.id === view.selectedId);
  const family = view.journal.families.find(f => f.id === view.selectedFamilyId);
  const remembered = creature ?? (!family ? view.journal.creatures[0] : undefined);
  const row = family ?? view.journal.families[0];
  const next = environment.phase === 'growth' ? 'scarcity' : environment.phase === 'scarcity' ? 'recovery' : 'growth';
  const coming = environment.nextPhaseTick === null ? '' : ' · ' + (environment.nextPhaseTick - tick) + ' ticks to ' + next;
  if (remembered) {
    const label = remembered.name || 'Creature #' + remembered.id;
    const alive = agents.find(a => a.id === remembered.id);
    if (alive) return label + ' · ' + Math.ceil(alive.energy) + ' energy' + coming;
    const death = chronicle && storyForCreature(chronicle, remembered.id).find(f => f.kind === 'death' && f.agentId === remembered.id);
    if (death?.kind === 'death') {
      const living = death.lineageId === null ? 0 : agents.filter(a => a.lineageId === death.lineageId).length;
      return label + ' died of ' + death.cause + (living ? ' · ' + living + ' still in the family' : '');
    }
    return label + ' is no longer living';
  }
  if (row) return (row.name ? row.name + ' family' : 'Family #' + row.id) + ' · ' +
    agents.filter(a => a.lineageId === row.id).length + ' living' + coming;
  return 'Paused at tick ' + tick + coming;
}
const byteSize = (value: string) => new TextEncoder().encode(value).byteLength;
function decode(entry: Entry): LibraryEntry {
  if (!entry || typeof entry.id !== 'string' || typeof entry.name !== 'string' || entry.name !== worldName(entry.name) ||
      !Number.isSafeInteger(entry.revision) || entry.revision < 1 || typeof entry.json !== 'string' || entry.json.length > MAX_CHECKPOINT_BYTES) {
    throw new Error('Damaged world record. Export your other worlds before deleting this entry.');
  }
  const { checkpoint, view, name } = parsePersonalWorld(entry.json);
  if (name !== entry.name) throw new Error('Damaged world record: name differs from the portable copy.');
  return { id: entry.id, revision: entry.revision, name: entry.name, checkpoint, view };
}
export function listWorlds(): Promise<LibraryCard[]> {
  return recordTransaction(DB, STORE, 'world', 'readonly', (store, done, fail) => {
    const request = store.openCursor(), cards: LibraryCard[] = [];
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) { done(cards); return; }
      if (cards.length >= WORLD_LIMIT) { fail(new Error('World count exceeds the library limit.')); return; }
      const row = cursor.value;
      try {
        const { id, name, revision, checkpoint, view } = decode(row);
        cards.push({ id, name, revision, biome: checkpoint.terrain!.biome, tick: checkpoint.tick,
          population: checkpoint.agents.length, phase: checkpoint.environment.phase, memory: returnNote(checkpoint, view) });
      } catch (err) {
        cards.push({ id: String(cursor.primaryKey), name: typeof row?.name === 'string' ? row.name.slice(0, 80) : 'Damaged world',
          revision: Number.isSafeInteger(row?.revision) ? row.revision : -1, biome: null, tick: 0, population: 0, corrupt: true, issue: err instanceof Error ? err.message : 'Unreadable world.' });
      }
      cursor.continue();
    };
  });
}
export function readWorld(id: string): Promise<LibraryEntry> {
  return recordTransaction(DB, STORE, 'world', 'readonly', (store, done, fail) => {
    const request = store.get(id);
    request.onsuccess = () => {
      try {
        if (!request.result) throw new Error('World was deleted in another tab.');
        done(decode(request.result));
      } catch (err) { fail(err); }
    };
  });
}
function conflict(): never { throw new Error('World changed in another tab. Open its latest revision or export your unsaved copy.'); }
export function writeWorld(id: string, name: string, expected: number, checkpoint: WorldCheckpoint, view: WorldView): Promise<number> {
  const json = JSON.stringify(personalWorld(name, view, checkpoint));
  name = worldName(name);
  if (byteSize(json) > MAX_CHECKPOINT_BYTES) throw new Error('World exceeds the checkpoint size limit.');
  if (!checkpoint.terrain) throw new Error('My Worlds requires a generated habitat.');
  // Only commit checkpoint bytes that the next session can open.
  parsePersonalWorld(json);
  return recordTransaction(DB, STORE, 'world', 'readwrite', (store, done, fail) => {
    const request = store.openCursor();
    let bytes = byteSize(json), count = 1, found = false;
    request.onsuccess = () => {
      try {
        const cursor = request.result;
        if (cursor) {
          if (cursor.primaryKey === id) {
            const old = decode(cursor.value);
            if (old.revision !== expected) conflict();
            found = true;
          } else {
            const other: Entry = cursor.value;
            bytes += typeof other.json === 'string' ? byteSize(other.json) : MAX_CHECKPOINT_BYTES;
            count++;
          }
          if (count > WORLD_LIMIT) throw new Error('My Worlds holds 8 worlds. Export and delete one before saving another.');
          if (bytes > LIBRARY_BYTES) throw new Error('My Worlds has reached 48 MiB. Export and delete a world to free space.');
          cursor.continue();
        } else {
          if (!found && expected !== 0) conflict();
          const revision = expected + 1;
          store.put({ id, name, revision, json } satisfies Entry);
          done(revision);
        }
      } catch (err) { fail(err); }
    };
  });
}
export function deleteWorld(card: LibraryCard): Promise<void> {
  return recordTransaction(DB, STORE, 'world', 'readwrite', (store, done, fail) => {
    const request = store.get(card.id);
    request.onsuccess = () => {
      try {
        const row = request.result;
        if (!row || (Number.isSafeInteger(row.revision) ? row.revision : -1) !== card.revision) conflict();
        store.delete(card.id);
        done();
      } catch (err) { fail(err); }
    };
  });
}
