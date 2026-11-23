import { useSyncExternalStore } from 'react';
import type { ExperimentConfig, ExperimentResult, SimulationSnapshot } from './engine/types';
import type { GeneratedTerrain } from './engine/Terrain';
import { DEFAULT_CONFIG } from './experiments/config';
import type { WorkerCommand, WorkerResponse, WorkerStatus } from './workers/protocol';

const IDLE: WorkerStatus = { paused: true, speed: 1, tps: 0, tickMs: 0, batchRemaining: 0, batchTarget: 0 };
const REQUEST_TIMEOUT = 10_000;
interface Store {
  snapshot: SimulationSnapshot | null;
  terrain: GeneratedTerrain | null;
  status: WorkerStatus;
  epoch: number;
  error: string | null;
  connection: 'stopped' | 'starting' | 'ready' | 'failed';
}
interface Session {
  worker: Worker;
  job: number;
  startup?: ReturnType<typeof setTimeout>;
  pending: Map<number, { finish(error: Error | null, result?: ExperimentResult): void }>;
}
let state: Store = { snapshot: null, terrain: null, status: IDLE, epoch: 0, error: null, connection: 'stopped' };
let current: Session | null = null, jobId = 0, requestId = 0;
const listeners = new Set<() => void>();
const completed = new Set<(r: ExperimentResult) => void>();
function update(patch: Partial<Store>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}
function rejectPending(session: Session, message: string) {
  for (const request of session.pending.values()) request.finish(new Error(message));
}
function dispose(session: Session, failure?: string) {
  if (current !== session) return;
  current = null;
  clearTimeout(session.startup);
  session.worker.onmessage = session.worker.onerror = session.worker.onmessageerror = null;
  session.worker.terminate();
  rejectPending(session, failure ?? 'Simulation worker closed.');
  update({ connection: failure ? 'failed' : 'stopped', error: failure ?? null, status: IDLE });
}
export function stopWorker(): void { if (current) dispose(current); }
export function startWorker(config: ExperimentConfig = DEFAULT_CONFIG, paused = false): () => void {
  if (current) return () => {};
  let worker: Worker;
  try { worker = new Worker(new URL('./workers/SimulationWorker.ts', import.meta.url), { type: 'module' }); }
  catch { update({ connection: 'failed', error: 'Unable to start simulation worker.', status: IDLE }); return () => {}; }
  const session: Session = { worker, job: ++jobId, pending: new Map() };
  current = session;
  update({ connection: 'starting', error: null, status: IDLE });
  const fail = (message: string) => dispose(session, `Simulation worker stopped. ${message}`);
  session.startup = setTimeout(() => fail('Startup timed out.'), REQUEST_TIMEOUT);
  worker.onerror = event => fail(event.message || 'Unable to load worker.');
  worker.onmessageerror = () => fail('Invalid worker message.');
  worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
    if (current !== session || data.job !== session.job) return;
    if (data.type === 'state') {
      clearTimeout(session.startup);
      const terrain = data.terrain ?? (state.epoch === session.job ? state.terrain : null);
      if (data.snapshot.terrainId !== terrain?.id) { fail('Terrain and snapshot identities disagree. Restart this world.'); return; }
      update({ snapshot: data.snapshot, terrain, status: data.status, epoch: session.job, connection: 'ready' });
    } else if (data.type === 'error') {
      if (data.fatal || state.connection === 'starting') fail(data.message);
      else if (data.requestId !== undefined) session.pending.get(data.requestId)?.finish(new Error(data.message));
      else update({ error: data.message });
    } else if (data.type === 'result') {
      session.pending.get(data.requestId)?.finish(null, data.result);
    } else if (data.type === 'complete') {
      for (const callback of completed) callback(data.result);
    }
  };
  try { worker.postMessage({ type: paused ? 'reset' : 'init', config, job: session.job } satisfies WorkerCommand); }
  catch { fail('Unable to send initial configuration.'); }
  return () => dispose(session);
}
export function send(command: WorkerCommand): boolean {
  const session = current;
  if (!session || state.connection !== 'ready') {
    update({ error: 'Simulation worker unavailable. Restart the worker to continue.' });
    return false;
  }
  if (command.type === 'reset' || command.type === 'batch' || command.type === 'init') {
    rejectPending(session, 'Experiment changed before the export completed.');
    session.job = ++jobId;
    session.startup = setTimeout(() => dispose(session, 'World generation timed out. Restart the worker.'), REQUEST_TIMEOUT);
    update({ connection: 'starting', error: null });
  }
  try { session.worker.postMessage({ ...command, job: session.job }); return true; }
  catch { dispose(session, 'Unable to send command to simulation worker.'); return false; }
}
export function getStore(): Store { return state; }
export function subscribeSimulation(callback: () => void): () => void {
  listeners.add(callback);
  return () => { listeners.delete(callback); };
}
export function useSimulation(): Store { return useSyncExternalStore(subscribeSimulation, getStore); }
export function clearError(): void { update({ error: null }); }
export function exportResult(): Promise<ExperimentResult> {
  const session = current;
  if (!session || state.connection !== 'ready') return Promise.reject(new Error('Simulation worker unavailable.'));
  if (session.pending.size >= 4) return Promise.reject(new Error('Too many pending exports.'));
  return new Promise((resolve, reject) => {
    const id = ++requestId;
    const timeout = setTimeout(() => finish(new Error('Simulation export timed out.')), REQUEST_TIMEOUT);
    function finish(error: Error | null, result?: ExperimentResult) {
      clearTimeout(timeout);
      session!.pending.delete(id);
      if (error) reject(error);
      else resolve(result!);
    }
    session.pending.set(id, { finish });
    send({ type: 'export', requestId: id });
  });
}
export function onBatchComplete(callback: (r: ExperimentResult) => void): () => void {
  completed.add(callback);
  return () => { completed.delete(callback); };
}
