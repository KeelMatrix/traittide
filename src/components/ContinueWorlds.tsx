import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, Flag, Sprout } from 'lucide-react';
import { listUnfinishedRescues, type ReturningRescue } from '../challenges/returning';
import type { LibraryCard } from '../experiments/worldLibrary';
import { BIOME_NAMES } from '../experiments/livingWorld';

function ReturnGroup({ heading, choices }: { heading: string; choices: ReactNode[] }) {
  if (!choices.length) return null;
  return <div className="lw-return-group"><h3>{heading}</h3>{choices[0]}
    {choices.length > 1 && <details><summary>{choices.length - 1} more</summary>{choices.slice(1)}</details>}
  </div>;
}

export function ContinueWorlds({ worlds, onWorld, onRescue, busy, focusRescue, afterFocus }: {
  worlds: LibraryCard[]; onWorld(id: string): void; onRescue?: (id: string) => void; busy: boolean;
  focusRescue: string | null; afterFocus(): void;
}) {
  const [rescues, setRescues] = useState<ReturningRescue[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let request = 0;
    async function refresh() {
      const id = ++request;
      try {
        const next = await listUnfinishedRescues();
        if (id === request) { setRescues(next); setError(false); }
      } catch {
        if (id === request) { setRescues([]); setError(true); }
      }
    }
    void refresh();
    window.addEventListener('focus', refresh);
    return () => { ++request; window.removeEventListener('focus', refresh); };
  }, []);
  useEffect(() => {
    if (!focusRescue || !rescues) return;
    if (document.activeElement === document.body || document.activeElement?.tagName === 'H1') {
      const target = document.getElementById('resume-' + focusRescue);
      const group = target?.closest('details');
      if (group) group.open = true;
      (target ?? document.getElementById('lw-try-challenge'))?.focus();
    }
    afterFocus();
  }, [rescues, focusRescue, afterFocus]);
  const readable = worlds.filter(w => !w.corrupt);
  if (!readable.length && !rescues?.length && !error) return null;
  return <section className="lw-returning" aria-label="Continue where you left off">
    <ReturnGroup heading="Continue your world" choices={readable.map(w =>
      <button key={w.id} disabled={busy} onClick={() => onWorld(w.id)}>
        <Sprout size={20}/><span><strong>{w.name}</strong><small>{w.biome && BIOME_NAMES[w.biome]} · {w.population} creatures · {w.phase === 'constant' ? 'steady conditions' : w.phase}
          </small><small className="lw-memory">{w.memory}</small></span><ArrowRight size={16}/>
      </button>)}/>
    <ReturnGroup heading="Continue your rescue" choices={(rescues ?? []).map(r =>
      <button key={r.id} id={'resume-' + r.id} disabled={!onRescue || busy} data-challenge-entry onClick={() => onRescue?.(r.id)}>
        <Flag size={19}/><span><strong>{r.title}</strong><small>{r.objective} · {r.remaining} credits left</small></span><ArrowRight size={16}/>
      </button>)}/>
    {error && <p>Saved rescues couldn't be listed. Open Challenges to check storage or import a copy.</p>}
  </section>;
}
