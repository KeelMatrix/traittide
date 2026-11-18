import { useSyncExternalStore } from 'react';
import type { ExperimentConfig, ExperimentResult, SimulationSnapshot } from './engine/types';
import { DEFAULT_CONFIG } from './experiments/config';
import type { WorkerCommand, WorkerResponse, WorkerStatus } from './workers/protocol';

interface Store { snapshot: SimulationSnapshot | null; status: WorkerStatus; epoch: number; error: string | null }
let state: Store = { snapshot: null, status: { paused: false, speed: 1, tps: 0, tickMs: 0, batchRemaining: 0, batchTarget: 0 }, epoch: 0, error: null };
const listeners = new Set<() => void>();
const completed = new Set<(r: ExperimentResult) => void>();
let worker: Worker | null = null, requestId = 0;
const pending = new Map<number, { resolve: (r: ExperimentResult) => void; reject: (e: Error) => void }>();
function emit() { for (const l of listeners) l(); }
export function startWorker(config: ExperimentConfig = DEFAULT_CONFIG): () => void {
  if (worker) return () => {};
  worker = new Worker(new URL('./workers/SimulationWorker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
    if (data.type === 'state') { state = { ...state, snapshot: data.snapshot, status: data.status, epoch: data.epoch }; emit(); }
    else if (data.type === 'error') { state = { ...state, error: data.message }; for (const p of pending.values()) p.reject(new Error(data.message)); pending.clear(); emit(); }
    else if (data.type === 'result') { pending.get(data.requestId)?.resolve(data.result); pending.delete(data.requestId); }
    else if (data.type === 'complete') for (const callback of completed) callback(data.result);
  };
  worker.onerror = event => { state = { ...state, error: `Simulation worker stopped: ${event.message || 'Unable to load worker.'}` }; for (const p of pending.values()) p.reject(new Error(state.error!)); pending.clear(); emit(); };
  worker.postMessage({ type: 'init', config } satisfies WorkerCommand);
  return () => { worker?.terminate(); worker = null; for (const p of pending.values()) p.reject(new Error('Worker closed.')); pending.clear(); };
}
export function send(command: WorkerCommand): void { worker?.postMessage(command); }
export function getStore(): Store { return state; }
export function useSimulation(): Store { return useSyncExternalStore(callback => { listeners.add(callback); return () => { listeners.delete(callback); }; }, () => state); }
export function clearError(): void { state = { ...state, error: null }; emit(); }
export function exportResult(): Promise<ExperimentResult> {
  return new Promise((resolve, reject) => { if (!worker) return reject(new Error('Simulation is still starting.')); const id = ++requestId; pending.set(id, { resolve, reject }); send({ type: 'export', requestId: id }); });
}
export function onBatchComplete(callback: (r: ExperimentResult) => void): () => void { completed.add(callback); return () => { completed.delete(callback); }; }
