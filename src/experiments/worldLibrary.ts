import type { Biome } from '../engine/Terrain';
import { MAX_CHECKPOINT_BYTES, type WorldCheckpoint } from '../engine/Checkpoint';

import { parsePersonalWorld, personalWorld, worldName, type WorldView } from './personalWorld';

export const WORLD_LIMIT = 8;
export const LIBRARY_BYTES = 48 * 1024 * 1024;
const DB = 'traittide-personal-worlds-v1';
const STORE = 'worlds';
export const newWorldId = () => crypto.randomUUID();
interface Entry { id: string; name: string; revision: number; json: string }
export interface LibraryEntry { id: string; name: string; revision: number; checkpoint: WorldCheckpoint; view: WorldView }
export interface LibraryCard {
  id: string; name: string; revision: number; biome: Biome | null; tick: number; population: number; corrupt?: boolean; issue?: string;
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
function storageError(reason: unknown) {
  if (reason instanceof Error && reason.name === 'Error') return reason;
  const quota = reason instanceof DOMException && reason.name === 'QuotaExceededError';
  return new Error(quota ? 'Browser quota exceeded. Export your world or free space and save again.'
    : 'World storage unavailable. Export your world to keep a copy.');
}
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let abandoned = false;
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onerror = () => reject(storageError(request.error));
    request.onblocked = () => {
      abandoned = true;
      reject(new Error('Close other TraitTide tabs, then try opening My Worlds again.'));
    };
    request.onsuccess = () => {
      if (abandoned) request.result.close();
      else resolve(request.result);
    };
  });
}

// The compare, size check and write share one readwrite transaction across tabs.
// Resolving on complete also catches quota errors raised after put succeeds.
async function transact<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore, done: (value: T) => void, fail: (err: unknown) => void) => void): Promise<T> {
  let db: IDBDatabase;
  try { db = await database(); } catch (error) { throw storageError(error); }
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      let result: T, failure: unknown;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(storageError(failure ?? tx.error));
      const fail = (err: unknown) => { failure = err; tx.abort(); };
      try { work(tx.objectStore(STORE), value => { result = value; }, fail); }
      catch (err) { fail(err); }
    });
  } finally { db.close(); }
}
export function listWorlds(): Promise<LibraryCard[]> {
  return transact('readonly', (store, done, fail) => {
    const request = store.openCursor(), cards: LibraryCard[] = [];
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) { done(cards); return; }
      if (cards.length >= WORLD_LIMIT) { fail(new Error('World count exceeds the library limit.')); return; }
      const row = cursor.value;
      try {
        const { id, name, revision, checkpoint } = decode(row);
        cards.push({ id, name, revision, biome: checkpoint.terrain!.biome, tick: checkpoint.tick, population: checkpoint.agents.length });
      } catch (err) {
        cards.push({ id: String(cursor.primaryKey), name: typeof row?.name === 'string' ? row.name.slice(0, 80) : 'Damaged world',
          revision: Number.isSafeInteger(row?.revision) ? row.revision : -1, biome: null, tick: 0, population: 0, corrupt: true, issue: err instanceof Error ? err.message : 'Unreadable world.' });
      }
      cursor.continue();
    };
  });
}
export function readWorld(id: string): Promise<LibraryEntry> {
  return transact('readonly', (store, done, fail) => {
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
  return transact('readwrite', (store, done, fail) => {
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
  return transact('readwrite', (store, done, fail) => {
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
