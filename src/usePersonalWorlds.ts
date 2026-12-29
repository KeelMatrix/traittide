import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_CHECKPOINT_BYTES, type WorldCheckpoint } from './engine/Checkpoint';
import { cancelWorldRestore, captureWorld, getStore, restoreWorld, send } from './store';
import { deleteWorld, listWorlds, newWorldId, readWorld, writeWorld, type LibraryCard } from './experiments/worldLibrary';
import { emptyWorldView, parsePersonalWorld, personalWorld, trackingIds, worldName, type WorldView } from './experiments/personalWorld';
import { download } from './experiments/storage';

interface Active {
  id: string; name: string; stored: number; savedRevision: number | null; savedView: WorldView; fallback?: WorldCheckpoint;
}
type Notify = (message: string | null) => void;

export function usePersonalWorlds(onOpened: (cp: WorldCheckpoint) => void, notice: Notify, error: Notify) {
  const [active, setActive] = useState<Active | null>(null);
  const owner = useRef(active);
  const [view, setView] = useState<WorldView>(emptyWorldView);
  const observation = useRef(view);
  const replaceView = useCallback((next: WorldView) => {
    observation.current = next;
    setView(next);
  }, []);
  const changeView = useCallback((patch: Partial<WorldView>) => {
    const previous = observation.current, next = { ...previous, ...patch };
    if (next.selectedId === null) next.follow = false;
    if (JSON.stringify(next) === JSON.stringify(previous)) return;
    const tracking = trackingIds(next);
    if (owner.current && getStore().connection === 'ready' && getStore().terrain &&
        JSON.stringify(trackingIds(previous)) !== JSON.stringify(tracking)) {
      send({ type: 'trackStories', ...tracking });
    }
    replaceView(next);
  }, [replaceView]);
  const [draftName, setDraftName] = useState('');
  const currentDraftName = useRef(draftName);
  const changeName = useCallback((value: string) => {
    currentDraftName.current = value;
    setDraftName(value);
  }, []);
  const [cards, setCards] = useState<LibraryCard[]>([]);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0), listing = useRef(0);
  const phase = useRef<'pending' | 'writing' | null>(null);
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
  const invalidate = useCallback((replacingWorld = false) => {
    // Navigation can cancel a read or capture. Once a transaction has started,
    // the same live world still needs its committed revision after a tab switch.
    if (!replacingWorld && phase.current === 'writing') return;
    generation.current++;
    phase.current = null;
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
    invalidate(true);
    const view = emptyWorldView();
    replaceView(view);
    assign(name ? { id: newWorldId(), name, stored: 0, savedRevision: null, savedView: view } : null);
  }, [assign, invalidate, replaceView]);
  const confirmReplacement = useCallback(() => {
    const previous = owner.current;
    if (!previous) return true;
    if (previous.stored && previous.savedRevision === getStore().revision && previous.name === currentDraftName.current.trim() && JSON.stringify(previous.savedView) === JSON.stringify(observation.current) && getStore().status.paused)
      return window.confirm(`Replace the active world “${previous.name}”? Its saved copy will stay in My Worlds.`);
    return window.confirm(`Replace “${previous.name}”? Unsaved changes to this world will be discarded.`);
  }, []);
  async function action(task: (owned: () => boolean) => Promise<void>, replace = false) {
    if (phase.current === 'writing') return;
    if (replace) {
      if (!confirmReplacement()) return;
      invalidate();
    } else if (phase.current) return;
    const request = ++generation.current;
    const owned = () => generation.current === request;
    phase.current = 'pending'; setBusy(true); error(null); notice(null);
    try { await task(owned); }
    catch (e) { if (owned()) { error((e as Error).message); void refresh(); } }
    finally { if (owned()) { phase.current = null; setBusy(false); } }
  }
  async function commit<T>(owned: () => boolean, write: Promise<T>, reconcile: (result: T) => void) {
    phase.current = 'writing';
    const result = await write;
    if (owned()) reconcile(result);
    // Even when a fresh world superseded this one, the library changed.
    await refresh();
  }
  async function openCheckpoint(cp: WorldCheckpoint, identity: Active, owned: () => boolean) {
    if (!owned()) return;
    await restoreWorld(cp, trackingIds(identity.savedView));
    if (!owned()) return;
    replaceView(identity.savedView);
    assign(identity);
    onOpened(cp);
  }
  async function save(name: string) {
    await action(async owned => {
      const previous = owner.current;
      if (!previous) throw new Error('Start a living world before saving.');
      name = worldName(name);
      const capturedView = observation.current;
      const { checkpoint, revision } = await captureWorld();
      if (!owned()) return;
      const pending = { ...previous, name, savedRevision: null, savedView: capturedView, fallback: checkpoint };
      assign(pending);
      await commit(owned, writeWorld(previous.id, name, previous.stored, checkpoint, capturedView), stored => {
        assign({ ...pending, stored, savedRevision: revision });
        notice(`Saved “${name}” in My Worlds.`);
      });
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
      await openCheckpoint(entry.checkpoint, { id, name: entry.name, stored: entry.revision, savedRevision: 0, savedView: entry.view, fallback: entry.checkpoint }, owned);
    }, true);
  }
  async function adopt(checkpoint: WorldCheckpoint, view: WorldView) {
    await action(async owned => {
      const identity = { id: newWorldId(), name: checkpoint.config.name, stored: 0,
        savedRevision: null, savedView: view, fallback: checkpoint };
      await openCheckpoint(checkpoint, identity, owned);
    }, true);
  }
  async function addCopy(checkpoint: WorldCheckpoint, name: string, view: WorldView, owned: () => boolean) {
    const id = newWorldId();
    await openCheckpoint(checkpoint, { id, name, stored: 0, savedRevision: null, savedView: view, fallback: checkpoint }, owned);
    if (!owned()) return;
    await commit(owned, writeWorld(id, name, 0, checkpoint, view), stored => {
      assign({ id, name, stored, savedRevision: 0, savedView: view, fallback: checkpoint });
      notice(`Saved “${name}” in My Worlds.`);
    });
  }
  async function duplicate(id: string) {
    await action(async owned => {
      const entry = await readWorld(id);
      if (owned()) await addCopy(entry.checkpoint, entry.name.slice(0, 75) + ' copy', entry.view, owned);
    }, true);
  }
  async function importWorld(file: File) {
    await action(async owned => {
      if (file.size > MAX_CHECKPOINT_BYTES) throw new Error('World file exceeds 16 MiB.');
      const text = await file.text();
      if (!owned()) return;
      const fileWorld = parsePersonalWorld(text);
      await addCopy(fileWorld.checkpoint, fileWorld.name, fileWorld.view, owned);
    }, true);
  }
  function exportFile(name: string, cp: WorldCheckpoint, view: WorldView) {
    const filename = name.replace(/[^\p{Letter}\p{Number} ._-]/gu, '_');
    const data = JSON.stringify(personalWorld(name, view, cp));
    if (new Blob([data]).size > MAX_CHECKPOINT_BYTES) throw new Error('Personal world exceeds the 16 MiB portable file limit.');
    download(`traittide-world-${filename}.json`, data);
  }
  async function exportWorld(id?: string) {
    await action(async owned => {
      if (id) {
        const entry = await readWorld(id);
        if (owned()) exportFile(entry.name, entry.checkpoint, entry.view);
        return;
      }
      const item = owner.current;
      if (!item) throw new Error('Open a habitat to export it.');
      const failed = getStore().connection === 'failed';
      const view = failed ? item.savedView : observation.current;
      const name = failed ? item.name : currentDraftName.current.trim() || item.name;
      const cp = failed ? item.fallback : (await captureWorld()).checkpoint;
      if (!cp) throw new Error('No captured checkpoint is available.');
      if (owned()) exportFile(name, cp, view);
    });
  }
  async function rename(id: string, name: string) {
    await action(async owned => {
      const card = cardFor(id), entry = await readWorld(id);
      if (!owned()) return;
      name = worldName(name);
      await commit(owned, writeWorld(id, name, card.revision, entry.checkpoint, entry.view), stored => {
        if (owner.current?.id === id && owner.current.stored === card.revision) assign({ ...owner.current, name, stored });
      });
    });
  }
  async function remove(id: string) {
    const card = cardFor(id);
    if (!window.confirm(`Delete “${card.name}” from My Worlds? Export a copy first if you want to keep it.`)) return;
    await action(async owned => {
      await commit(owned, deleteWorld(card), () => {
        if (owner.current?.id === id) assign({ ...owner.current, id: newWorldId(), stored: 0, savedRevision: null });
      });
    });
  }
  // Undo can retire the allocator IDs of a paused introduction. Forget references
  // before a later branch can allocate the same ID to a different creature.
  const live = getStore(), metrics = live.snapshot?.metrics;
  const nextId = live.status.editing && metrics && live.snapshot
    ? live.snapshot.config.agents.population + metrics.births + (metrics.counters.introductions ?? 0) + 1 : null;
  useEffect(() => {
    if (nextId === null) return;
    const previous = observation.current;
    const valid = (id: number | null) => id !== null && id < nextId ? id : null;
    const journal = { creatures: previous.journal.creatures.filter(item => item.id < nextId),
      families: previous.journal.families.filter(item => item.id < nextId) };
    changeView({ journal, selectedId: valid(previous.selectedId), selectedFamilyId: valid(previous.selectedFamilyId) });
  }, [nextId, changeView]);
  const dirty = !!active && (active.savedRevision !== getStore().revision || active.name !== draftName.trim() || JSON.stringify(active.savedView) !== JSON.stringify(view));
  const running = !!active && !getStore().status.paused;
  useEffect(() => {
    if (!dirty && !running) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, running]);
  return { active, cards, busy, dirty, draftName, changeName, view, changeView,
    fresh, confirmReplacement, invalidate, save, open, adopt, rename, duplicate, exportWorld, remove, importWorld };
}
