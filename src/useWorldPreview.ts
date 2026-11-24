import { useCallback, useEffect, useRef, useState } from 'react';
import type { Biome } from './engine/Terrain';
import type { EnvironmentMode } from './engine/Environment';
import { livingWorldConfig, type CommunityPreset } from './experiments/livingWorld';
import type { PreviewResponse } from './workers/WorldPreviewWorker';

export const freshWorldSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
let firstSeed: number | undefined;
interface Selection { biome: Biome; seed: number; mode: EnvironmentMode; community: CommunityPreset; id: number }
type Ready = Exclude<PreviewResponse, { error: string }>;
type Outcome = { kind: 'ready'; data: Ready } | { kind: 'error'; message: string } | { kind: 'cancelled' };

export function useWorldPreview(enabled: boolean) {
  const [selection, setSelection] = useState<Selection>(() => ({
    biome: 'meadow', seed: firstSeed ??= freshWorldSeed(), mode: 'seasonal', community: 'mixed', id: 1,
  }));
  const [result, setResult] = useState<{ id: number; outcome: Outcome } | null>(null);
  const sequence = useRef(1);
  const dispose = useRef<(() => void) | null>(null);
  const select = useCallback((biome: Biome, seed: number, mode?: EnvironmentMode, community?: CommunityPreset) => {
    dispose.current?.();
    const id = ++sequence.current;
    setSelection(previous => ({ biome, seed, mode: mode ?? previous.mode, community: community ?? previous.community, id }));
  }, []);
  const cancel = useCallback(() => {
    dispose.current?.();
    setResult({ id: sequence.current, outcome: { kind: 'cancelled' } });
  }, []);

  useEffect(() => {
    if (!enabled || result?.id === selection.id) return;
    let closed = false;
    let worker: Worker | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function close() {
      closed = true;
      clearTimeout(timer);
      if (worker) {
        worker.onmessage = worker.onerror = worker.onmessageerror = null;
        worker.terminate();
      }
      if (dispose.current === close) dispose.current = null;
    }
    function finish(outcome: Outcome) {
      if (closed || selection.id !== sequence.current) return;
      close();
      setResult({ id: selection.id, outcome });
    }
    dispose.current = close;
    try {
      const config = livingWorldConfig(selection.biome, selection.seed, selection.mode, selection.community);
      worker = new Worker(new URL('./workers/WorldPreviewWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<PreviewResponse>) => {
        if (data.id === selection.id)
          finish('error' in data ? { kind: 'error', message: data.error } : { kind: 'ready', data });
      };
      worker.onerror = event => { event.preventDefault(); finish({ kind: 'error', message: event.message || 'Preview worker stopped.' }); };
      worker.onmessageerror = () => finish({ kind: 'error', message: 'The preview worker returned an unreadable world.' });
      timer = setTimeout(() => finish({ kind: 'error', message: 'The preview timed out. Try this seed again.' }), 12000);
      worker.postMessage({ id: selection.id, config });
    } catch (error) {
      finish({ kind: 'error', message: error instanceof Error ? error.message : 'Unable to start preview.' });
    }
    return close;
  }, [enabled, selection, result?.id]);

  const outcome = result?.id === selection.id ? result.outcome : { kind: 'generating' } as const;
  return { selection, select, cancel, outcome };
}
