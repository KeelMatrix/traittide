import { MAX_CHECKPOINT_BYTES, validateCheckpoint, type WorldCheckpoint } from '../engine/Checkpoint';

export interface Bookmark { id: number; name: string }
export interface WorldJournal { creatures: Bookmark[]; families: Bookmark[] }
export interface WorldView { journal: WorldJournal; selectedId: number | null; selectedFamilyId: number | null; follow: boolean }
export interface PersonalWorld {
  format: 'traittide-personal-world';
  version: 1;
  name: string;
  view: WorldView;
  checkpoint: WorldCheckpoint;
}
export const emptyWorldView = (): WorldView => ({
  journal: { creatures: [], families: [] }, selectedId: null, selectedFamilyId: null, follow: false,
});
export function worldName(value: string): string {
  const name = value.trim();
  if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/u.test(name)) throw new Error('Use a world name between 1 and 80 printable characters.');
  return name;
}
function object(value: unknown, keys: string[], field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) throw new Error(`Invalid personal world ${field}.`);
  return value as Record<string, unknown>;
}
function validateView(input: unknown, checkpoint: WorldCheckpoint): WorldView {
  const view = object(input, ['journal','selectedId','selectedFamilyId','follow'], 'view');
  const journal = object(view.journal, ['creatures','families'], 'journal');
  const families = new Set(checkpoint.genetics?.lineages.map(row => row.lineageId));
  const validId = (id: unknown, family: boolean): id is number => typeof id === 'number' && Number.isSafeInteger(id) &&
    id > 0 && id < checkpoint.nextAgentId && (!family || families.has(id));
  function entries(input: unknown, family: boolean): Bookmark[] {
    if (!Array.isArray(input) || input.length > (family ? 4 : 8)) throw new Error('Personal bookmark limit exceeded.');
    const ids = new Set<number>();
    return input.map(item => {
      const row = object(item, ['id','name'], 'bookmark');
      if (!validId(row.id, family) || ids.has(row.id) || typeof row.name !== 'string' || row.name.length > 40 ||
          row.name !== row.name.trim() || /[\u0000-\u001f\u007f]/u.test(row.name)) throw new Error('Invalid personal bookmark identity or name.');
      ids.add(row.id);
      return { id: row.id, name: row.name };
    });
  }
  if (view.selectedId !== null && !validId(view.selectedId, false) || view.selectedFamilyId !== null && !validId(view.selectedFamilyId, true) ||
      typeof view.follow !== 'boolean' || view.follow && view.selectedId === null) throw new Error('Invalid personal observation selection.');
  return { journal: { creatures: entries(journal.creatures, false), families: entries(journal.families, true) },
    selectedId: view.selectedId, selectedFamilyId: view.selectedFamilyId, follow: view.follow };
}
export function trackingIds(view: WorldView) {
  const ids = (rows: Bookmark[], selected: number | null) => [...new Set([...rows.map(row => row.id), ...(selected === null ? [] : [selected])])];
  return { creatureIds: ids(view.journal.creatures, view.selectedId), familyIds: ids(view.journal.families, view.selectedFamilyId) };
}
export function personalWorld(name: string, view: WorldView, checkpoint: WorldCheckpoint): PersonalWorld {
  if (!checkpoint.terrain) throw new Error('My Worlds requires a generated habitat.');
  return { format: 'traittide-personal-world', version: 1, name: worldName(name), view: validateView(view, checkpoint), checkpoint };
}
export function validatePersonalWorld(value: unknown): PersonalWorld {
  if (!value || typeof value !== 'object' || !('format' in value) || value.format !== 'traittide-personal-world' ||
      !('version' in value) || value.version !== 1) throw new Error('Unsupported personal world format or version. Choose a current personal world export.');
  const file = object(value, ['format','version','name','view','checkpoint'], 'envelope');
  if (typeof file.name !== 'string' || worldName(file.name) !== file.name) throw new Error('Invalid personal world name.');
  return personalWorld(file.name, file.view as WorldView, validateCheckpoint(file.checkpoint));
}
export function parsePersonalWorld(text: string): PersonalWorld {
  if (text.length > MAX_CHECKPOINT_BYTES || new TextEncoder().encode(text).byteLength > MAX_CHECKPOINT_BYTES)
    throw new Error('Personal world exceeds the 16 MiB limit.');
  let value: unknown;
  try { value = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { throw new Error('World file is not valid JSON.'); }
  return validatePersonalWorld(value);
}
