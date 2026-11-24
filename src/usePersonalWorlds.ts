import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_CHECKPOINT_BYTES, parseCheckpoint, type WorldCheckpoint } from './engine/Checkpoint';
import { cancelWorldRestore, captureWorld, getStore, restoreWorld } from './store';
import { deleteWorld, listWorlds, newWorldId, readWorld, worldName, writeWorld, type LibraryCard } from './experiments/worldLibrary';
import { download } from './experiments/storage';

interface Active {
  id: string; name: string; stored: number; savedRevision: number | null; fallback?: WorldCheckpoint;
}
type Notify = (message: string | null) => void;

export function usePersonalWorlds(onOpened: (cp: WorldCheckpoint) => void, notice: Notify, error: Notify) {
  const [active, setActive] = useState<Active | null>(null);
  const owner = useRef(active);
  const [draftName, setDraftName] = useState('');
  const currentDraftName = useRef(draftName);
  const changeName = useCallback((value: string) => {
    currentDraftName.current = value;
    setDraftName(value);
  }, []);
  const [cards, setCards] = useState<LibraryCard[]>([]);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0), listing = useRef(0), working = useRef(false);
  const assign = useCallback((value: Active | null) => {
    owner.current = value;
    setActive(value);
    changeName(value?.name ?? '');
  }, [changeName]);
  const refresh = useCallback(async () => {
    const request = ++listing.current;
    try { const next = await listWorlds(); if (request === listing.current) setCards(next); }
    catch (e) { if (request === listing.current) error((e as Error).message); }
  }, [error]);
  const invalidate = useCallback(() => {
    generation.current++;
    working.current = false;
    cancelWorldRestore();
    setBusy(false);
  }, []);
  useEffect(() => {
    void refresh();
    const onFocus = () => { void refresh(); };
    window.addEventListener('focus', onFocus);
    return () => {
      listing.current++; generation.current++; cancelWorldRestore();
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh]);
  const fresh = useCallback((name?: string) => {
    invalidate();
    assign(name ? { id: newWorldId(), name, stored: 0, savedRevision: null } : null);
  }, [assign, invalidate]);
  const confirmReplacement = useCallback(() => {
    const previous = owner.current;
    if (!previous) return true;
    if (previous.stored && previous.savedRevision === getStore().revision && previous.name === currentDraftName.current.trim() && getStore().status.paused)
      return window.confirm(`Replace the active world “${previous.name}”? Its saved copy will stay in My Worlds.`);
    return window.confirm(`Replace “${previous.name}”? Unsaved changes to this world will be discarded.`);
  }, []);
  async function action(task: (owned: () => boolean) => Promise<void>, replace = false) {
    if (replace) {
      if (!confirmReplacement()) return;
      invalidate();
    } else if (working.current) return;
    const request = ++generation.current;
    const owned = () => generation.current === request;
    working.current = true; setBusy(true); error(null); notice(null);
    try { await task(owned); }
    catch (e) { if (owned()) { error((e as Error).message); void refresh(); } }
    finally { if (owned()) { working.current = false; setBusy(false); } }
  }
  async function openCheckpoint(cp: WorldCheckpoint, identity: Active, owned: () => boolean) {
    if (!owned()) return;
    await restoreWorld(cp);
    if (!owned()) return;
    assign(identity);
    onOpened(cp);
  }
  async function save(name: string) {
    await action(async owned => {
      const previous = owner.current;
      if (!previous) throw new Error('Start a living world before saving.');
      name = worldName(name);
      const { checkpoint, revision } = await captureWorld();
      if (!owned()) return;
      const pending = { ...previous, name, savedRevision: null, fallback: checkpoint };
      assign(pending);
      const stored = await writeWorld(previous.id, name, previous.stored, checkpoint);
      if (!owned()) return;
      assign({ ...pending, stored, savedRevision: revision });
      notice(`Saved “${name}” · tick ${checkpoint.tick} · library revision ${stored}.`);
      await refresh();
    });
  }
  const cardFor = (id: string) => {
    const card = cards.find(item => item.id === id);
    if (!card) throw new Error('World no longer listed. Reopen My Worlds.');
    return card;
  };
  async function open(id: string) {
    await action(async owned => {
      const entry = await readWorld(id);
      await openCheckpoint(entry.checkpoint, { id, name: entry.name, stored: entry.revision, savedRevision: 0, fallback: entry.checkpoint }, owned);
    }, true);
  }
  async function addCopy(checkpoint: WorldCheckpoint, name: string, owned: () => boolean) {
    const id = newWorldId();
    await openCheckpoint(checkpoint, { id, name, stored: 0, savedRevision: null, fallback: checkpoint }, owned);
    if (!owned()) return;
    const stored = await writeWorld(id, name, 0, checkpoint);
    if (!owned()) return;
    assign({ id, name, stored, savedRevision: 0, fallback: checkpoint });
    notice(`Saved “${name}” · tick ${checkpoint.tick} · library revision ${stored}.`);
    await refresh();
  }
  async function duplicate(id: string) {
    await action(async owned => {
      const entry = await readWorld(id);
      if (owned()) await addCopy(entry.checkpoint, entry.name.slice(0, 75) + ' copy', owned);
    }, true);
  }
  async function importWorld(file: File) {
    await action(async owned => {
      if (file.size > MAX_CHECKPOINT_BYTES) throw new Error('World file exceeds 16 MiB.');
      const text = await file.text();
      if (!owned()) return;
      const cp = parseCheckpoint(text);
      if (!cp.terrain) throw new Error('Choose a Living Worlds habitat checkpoint.');
      const name = file.name.replace(/\.json$/i, '').replace(/^traittide-world-/, '').slice(0, 80).trim() || 'Imported world';
      await addCopy(cp, name, owned);
    }, true);
  }
  function exportFile(name: string, cp: WorldCheckpoint) {
    const filename = name.replace(/[^\p{Letter}\p{Number} ._-]/gu, '_');
    download(`traittide-world-${filename}.json`, JSON.stringify(cp));
  }
  async function exportWorld(id?: string) {
    await action(async owned => {
      if (id) {
        const entry = await readWorld(id);
        if (owned()) exportFile(entry.name, entry.checkpoint);
        return;
      }
      const item = owner.current;
      if (!item) throw new Error('Open a habitat to export it.');
      const cp = getStore().connection === 'failed' ? item.fallback : (await captureWorld()).checkpoint;
      if (!cp) throw new Error('No captured checkpoint is available.');
      if (owned()) exportFile(item.name, cp);
    });
  }
  async function rename(id: string, name: string) {
    await action(async owned => {
      const card = cardFor(id), entry = await readWorld(id);
      if (!owned()) return;
      name = worldName(name);
      const stored = await writeWorld(id, name, card.revision, entry.checkpoint);
      if (!owned()) return;
      if (owner.current?.id === id && owner.current.stored === card.revision) assign({ ...owner.current, name, stored });
      await refresh();
    });
  }
  async function remove(id: string) {
    const card = cardFor(id);
    if (!window.confirm(`Delete “${card.name}” from My Worlds? Export a copy first if you want to keep it.`)) return;
    await action(async owned => {
      await deleteWorld(card);
      if (!owned()) return;
      if (owner.current?.id === id) assign({ ...owner.current, id: newWorldId(), stored: 0, savedRevision: null });
      await refresh();
    });
  }
  const dirty = !!active && (active.savedRevision !== getStore().revision || active.name !== draftName.trim());
  const running = !!active && !getStore().status.paused;
  useEffect(() => {
    if (!dirty && !running) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, running]);
  return { active, cards, busy, dirty, draftName, changeName,
    fresh, confirmReplacement, invalidate, save, open, rename, duplicate, exportWorld, remove, importWorld };
}

