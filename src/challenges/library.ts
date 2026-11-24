import { recordTransaction } from '../experiments/browserRecords';
import { MAX_CHALLENGE_BYTES, comparableChallenges, parseChallengeFile, type ChallengeDefinition, type ChallengeEvidence } from './Challenge';
import { metricNames } from './labels';
import { RESCUE_DB as DB, RESCUE_TABLE as TABLE } from './returning';

export type ShelfFile = ChallengeDefinition | ChallengeEvidence;
export const SHELF_LIMIT = 12;
export const SHELF_BYTES = 48 * 1024 * 1024;

export interface ShelfCard {
  id: string; revision: number; title: string; kind: 'Definition' | 'Attempt' | 'Result';
  status: string; elapsed: number; definitionId: string; objective: string; remaining: number; issue?: string;
}
interface Stored { id: string; revision: number; bytes: number; json: string }
export function fileKey(file: ShelfFile): string {
  return file.format === 'traittide-challenge' ? 'definition/' + file.id : 'attempt/' + file.attemptId;
}
export function cardFor(file: ShelfFile, revision: number): ShelfCard {
  const id = fileKey(file);
  const definition = file.format === 'traittide-challenge' ? file : file.definition;
  const goal = definition.objectives[0];
  const objective = metricNames[goal.metric] + ' · goal ' + goal.min;
  if (file.format === 'traittide-challenge') return { id, revision, title: file.title, kind: 'Definition', status: 'ready', elapsed: 0, definitionId: file.id, objective, remaining:file.budget };
  return { id, revision, title: file.definition.title, kind: file.format === 'traittide-attempt' ? 'Attempt' : 'Result',
    status: file.progress.status, elapsed: file.progress.elapsed, definitionId: file.definition.id, objective, remaining:file.progress.remaining };
}
export function encodedFile(file: ShelfFile): string {
  const json = JSON.stringify(file);
  if (new Blob([json]).size > MAX_CHALLENGE_BYTES) throw new Error('File exceeds the 12 MiB limit.');
  return json;
}
function decode(raw: Stored): ShelfFile {
  if (typeof raw?.json !== 'string' || raw.json.length > MAX_CHALLENGE_BYTES || !Number.isSafeInteger(raw.revision) || raw.revision < 1
    || !Number.isSafeInteger(raw.bytes) || raw.bytes !== new Blob([raw.json]).size) throw new Error('Damaged challenge shelf record. Export your other records before deleting this one.');
  const file = parseChallengeFile(raw.json);
  if (fileKey(file) !== raw.id) throw new Error('Damaged challenge shelf identity.');
  return file;
}
const conflict = () => new Error('Challenge shelf changed in another tab. Export this copy, then open the latest saved record.');
export function listShelf(): Promise<ShelfCard[]> {
  return recordTransaction(DB, TABLE, 'attempt', 'readonly', (store, done, fail) => {
    const cursor = store.openCursor(), cards: ShelfCard[] = [];
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (!c) return done(cards);
      if (cards.length >= SHELF_LIMIT) return fail(new Error('Challenge shelf exceeds its record limit.'));
      try { cards.push(cardFor(decode(c.value), c.value.revision)); }
      catch (e) { cards.push({ id: String(c.primaryKey), revision: Number.isSafeInteger(c.value?.revision) ? c.value.revision : -1,
        title: 'Unreadable entry', kind: 'Attempt', elapsed: 0, definitionId: '', objective:'', remaining:0, status: 'incompatible', issue: e instanceof Error ? e.message : 'Invalid record.' }); }
      c.continue();
    };
  });
}
export function readShelf(id: string): Promise<{ file: ShelfFile; revision: number }> {
  return recordTransaction(DB, TABLE, 'attempt', 'readonly', (store, done, fail) => {
    const request = store.get(id);
    request.onsuccess = () => {
      try {
        if (!request.result) throw new Error('This entry was deleted. Refresh the shelf.');
        done({ file: decode(request.result), revision: request.result.revision });
      } catch (e) { fail(e); }
    };
  });
}
export function saveShelf(file: ShelfFile, expected: number): Promise<number> {
  const json = encodedFile(file), bytes = new Blob([json]).size, id = fileKey(file);
  parseChallengeFile(json);
  return recordTransaction(DB, TABLE, 'attempt', 'readwrite', (store, done, fail) => {
    let found = false, total = bytes, count = 1;
    const cursor = store.openCursor();
    cursor.onsuccess = () => {
      try {
        const c = cursor.result;
        if (!c) {
          if (!found && expected !== 0) throw conflict();
          const revision = expected + 1;
          store.put({ id, revision, bytes, json } satisfies Stored);
          done(revision); return;
        }
        if (c.primaryKey === id) {
          const old = decode(c.value);
          if (c.value.revision !== expected) throw conflict();
          const original = old.format === 'traittide-challenge' ? old : old.definition;
          const candidate = file.format === 'traittide-challenge' ? file : file.definition;
          if (!comparableChallenges(original, candidate)) throw new Error('The saved identity has a different frozen start or rules. Export this copy separately.');
          if (old.format === 'traittide-challenge-result' && c.value.json !== json) throw new Error('A completed result is immutable. Retry to start a new attempt.');
          found = true;
        } else {
          const size = typeof c.value?.json === 'string' ? new Blob([c.value.json]).size : MAX_CHALLENGE_BYTES;
          total += size; count++;
          if (count > SHELF_LIMIT || total > SHELF_BYTES) throw new Error('Shelf limit reached (12 entries or 48 MiB). Export and explicitly delete a saved entry to make room.');
        }
        c.continue();
      } catch (e) { fail(e); }
    };
  });
}
export function deleteShelf(card: ShelfCard): Promise<void> {
  return recordTransaction(DB, TABLE, 'attempt', 'readwrite', (store, done, fail) => {
    const request = store.get(card.id);
    request.onsuccess = () => {
      const row = request.result;
      if (!row || (Number.isSafeInteger(row.revision) ? row.revision : -1) !== card.revision) return fail(conflict());
      store.delete(card.id);
      done();
    };
  });
}

/** Preserve the selected revision's actual text, even when its schema is unreadable. */
export function exportShelfText(card: ShelfCard): Promise<string> {
  return recordTransaction(DB,TABLE,'attempt','readonly',(store,done,fail)=>{
    const request = store.get(card.id);
    request.onsuccess = () => {
      const row = request.result;
      if (!row || (Number.isSafeInteger(row.revision) ? row.revision : -1) !== card.revision) return fail(conflict());
      if (typeof row.json !== 'string' || row.json.length > MAX_CHALLENGE_BYTES || new Blob([row.json]).size > MAX_CHALLENGE_BYTES)
        return fail(new Error('This record has no exportable text within the 12 MiB limit.'));
      done(row.json);
    };
  });
}
