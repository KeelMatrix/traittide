import { useSyncExternalStore } from 'react';
import type { ExperimentConfig, ExperimentResult, LiveParameters, SimulationSnapshot } from './engine/types';
import type { WorldCheckpoint } from './engine/Checkpoint';
import type { HabitatEdit } from './engine/HabitatEdit';
import type { GeneratedTerrain } from './engine/Terrain';
import { DEFAULT_CONFIG } from './experiments/config';
import type { EditorCommand, StoryTracking, WorkerCommand, WorkerResponse, WorkerStatus } from './workers/protocol';

const IDLE: WorkerStatus = { paused: true, speed: 1, tps: 0, tickMs: 0, batchRemaining: 0, batchTarget: 0 };
const REQUEST_TIMEOUT = 10_000;
interface Store {
  snapshot: SimulationSnapshot | null;
  terrain: GeneratedTerrain | null;
  status: WorkerStatus;
  epoch: number;
  revision: number;
  error: string | null;
  connection: 'stopped' | 'starting' | 'ready' | 'failed';
}
type Reply = Extract<WorkerResponse, { type: 'ack' | 'result' | 'checkpoint' }>;
interface Session {
  worker: Worker;
  job: number;
  startup?: ReturnType<typeof setTimeout>;
  pending: Map<number, { finish(error: Error | null, result?: Reply): void }>;
}
let state: Store = { snapshot: null, terrain: null, status: IDLE, epoch: 0, revision: 0, error: null, connection: 'stopped' };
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
let challengeOwnsWorkspace = false;
let cancelCandidate: (() => void) | undefined;
export function cancelWorldRestore(): void { cancelCandidate?.(); }
export function stopWorker(): void {
  challengeOwnsWorkspace = false;
  cancelWorldRestore();
  if (current) dispose(current);
}
function makeSession(): Session {
  return { worker: new Worker(new URL('./workers/SimulationWorker.ts', import.meta.url), { type: 'module' }), job: ++jobId, pending: new Map() };
}
function connect(session: Session) {
  const { worker } = session;
  const fail = (message: string) => dispose(session, `Simulation worker stopped. ${message}`);
  session.startup = setTimeout(() => fail('Startup timed out.'), REQUEST_TIMEOUT);
  worker.onerror = event => fail(event.message || 'Unable to load worker.');
  worker.onmessageerror = () => fail('Invalid worker message.');
  worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
    if (current !== session || data.job !== session.job) return;
    if (data.type === 'state') {
      clearTimeout(session.startup);
      const terrain = data.terrain ?? (state.epoch === session.job ? state.terrain : null);
      if (data.snapshot.terrainId !== terrain?.id || (data.snapshot.terrainRevision ?? 0) !== (terrain?.revision ?? 0)) { fail('Terrain and snapshot identities disagree. Restart this world.'); return; }
      update({ snapshot: data.snapshot, terrain, status: data.status, epoch: session.job, revision: data.revision ?? 0, connection: 'ready' });
    } else if (data.type === 'error') {
      if (data.fatal || state.connection === 'starting') fail(data.message);
      else if (data.requestId !== undefined) session.pending.get(data.requestId)?.finish(new Error(data.message));
      else update({ error: data.message });
    } else if (data.type === 'result' || data.type === 'ack' || data.type === 'checkpoint') {
      session.pending.get(data.requestId)?.finish(null, data);
    } else if (data.type === 'complete') {
      for (const callback of completed) callback(data.result);
    }
  };
}
export function startWorker(config: ExperimentConfig = DEFAULT_CONFIG, paused = false): () => void {
  if (current || challengeOwnsWorkspace) return () => {};
  cancelWorldRestore();
  let session: Session;
  try { session = makeSession(); }
  catch { update({ connection: 'failed', error: 'Unable to start simulation worker.', status: IDLE }); return () => {}; }
  current = session;
  update({ connection: 'starting', error: null, status: IDLE });
  connect(session);
  try { session.worker.postMessage({ type: paused || (typeof document !== 'undefined' && document.hidden) ? 'reset' : 'init', config, job: session.job } satisfies WorkerCommand); }
  catch { dispose(session, 'Unable to send initial configuration.'); }
  return () => dispose(session);
}

// Keep the live worker until the candidate publishes its validated, paused world.
export function restoreWorld(checkpoint: WorldCheckpoint, tracking?: StoryTracking): Promise<void> {
  if (challengeOwnsWorkspace) return Promise.reject(new Error('Leave challenges before opening a personal world.'));
  cancelWorldRestore();
  return new Promise((resolve, reject) => {
    const candidate = makeSession();
    const { worker } = candidate;
    let waiting = true;
    function fail(message: string) {
      if (!waiting) return;
      waiting = false;
      clearTimeout(candidate.startup);
      worker.onmessage = worker.onmessageerror = worker.onerror = null;
      worker.terminate();
      cancelCandidate = undefined;
      reject(new Error(message));
    }
    cancelCandidate = () => fail('World opening superseded.');
    candidate.startup = setTimeout(() => fail('Opening this world timed out.'), REQUEST_TIMEOUT);
    worker.onerror = event => fail(event.message || 'World worker failed.');
    worker.onmessageerror = () => fail('Unreadable world response.');
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const data = event.data;
      if (!waiting || data.job !== candidate.job) return;
      if (data.type === 'error') { fail(data.message); return; }
      if (data.type !== 'state') return;
      if (!data.status.paused || data.snapshot.tick !== checkpoint.tick || data.snapshot.terrainId !== checkpoint.terrain?.id || data.snapshot.terrainId !== data.terrain?.id ||
          (data.snapshot.terrainRevision ?? 0) !== (data.terrain?.revision ?? 0)) {
        fail('Restored world did not match the requested checkpoint.'); return;
      }
      waiting = false;
      clearTimeout(candidate.startup);
      cancelCandidate = undefined;
      if (current) dispose(current);
      current = candidate;
      connect(candidate);
      worker.onmessage!(event);
      resolve();
    };
    try { worker.postMessage({ type: 'restore', checkpoint, tracking, job: candidate.job } satisfies WorkerCommand); }
    catch { fail('Unable to send checkpoint to the worker.'); }
  });
}
export function send(command: WorkerCommand): boolean {
  if (challengeOwnsWorkspace && command.type !== 'park' && command.type !== 'unpark') return false;
  const session = current;
  if (!session || state.connection !== 'ready') {
    update({ error: 'Simulation worker unavailable. Restart the worker to continue.' });
    return false;
  }
  if (command.type === 'reset' || command.type === 'batch' || command.type === 'init') {
    cancelWorldRestore();
    rejectPending(session, 'Experiment changed before the export completed.');
    session.job = ++jobId;
    session.startup = setTimeout(() => dispose(session, 'World generation timed out. Restart the worker.'), REQUEST_TIMEOUT);
    update({ connection: 'starting', error: null });
  }
  try {
    const outbound = command.type === 'init' && typeof document !== 'undefined' && document.hidden ? { ...command, type: 'reset' } : command;
    session.worker.postMessage({ ...outbound, job: session.job }); return true;
  }
  catch { dispose(session, 'Unable to send command to simulation worker.'); return false; }
}
// Page lifecycle messages can arrive during startup. Queue behind the init message.
export function suspendLiveWorld(): void {
  const session = current;
  if (!session) return;
  try { session.worker.postMessage({ type: 'inactive', job: session.job } satisfies WorkerCommand); }
  catch { dispose(session, 'Unable to suspend simulation worker.'); }
}
export function getStore(): Store { return state; }
export function subscribeSimulation(callback: () => void): () => void {
  listeners.add(callback);
  return () => { listeners.delete(callback); };
}
export function useSimulation(): Store { return useSyncExternalStore(subscribeSimulation, getStore); }
export function clearError(): void { update({ error: null }); }
function request(command: EditorCommand | { type: 'export' | 'checkpoint' | 'unpark' } | { type: 'park'; capture: boolean }): Promise<Reply> {
  const session = current;
  if (!session || state.connection !== 'ready') return Promise.reject(new Error('Simulation worker unavailable.'));
  if (session.pending.size >= 4) return Promise.reject(new Error('Too many pending simulation requests.'));
  return new Promise((resolve, reject) => {
    const id = ++requestId;
    const timeout = setTimeout(() => finish(new Error('Simulation request timed out.')), REQUEST_TIMEOUT);
    function finish(error: Error | null, reply?: Reply) {
      clearTimeout(timeout);
      session!.pending.delete(id);
      if (error) reject(error);
      else resolve(reply!);
    }
    session.pending.set(id, { finish });
    if (!send({ ...command, requestId: id })) finish(new Error('The personal session is unavailable.'));
  });
}
export async function exportResult(): Promise<ExperimentResult> {
  const reply = await request({ type: 'export' });
  if (reply.type !== 'result') throw new Error('Unexpected experiment response.');
  return reply.result;
}
export async function captureWorld() {
  const epoch = state.epoch;
  const reply = await request({ type: 'checkpoint' });
  if (reply.type !== 'checkpoint' || state.epoch !== epoch) throw new Error('World changed during capture.');
  return { checkpoint: reply.checkpoint, revision: reply.revision, epoch };
}
async function edit(command: EditorCommand): Promise<void> {
  if ((await request(command)).type !== 'ack') throw new Error('Unexpected editor response.');
}
export const beginHabitatEdit = () => edit({ type: 'beginEdit' });
export const endHabitatEdit = () => edit({ type: 'endEdit' });
export const applyHabitatEdit = (transaction: HabitatEdit) => edit({ type: 'edit', edit: transaction });
export const setHabitatEnvironment = (values: LiveParameters) => edit({ type: 'editEnvironment', values });
export const undoHabitatEdit = () => edit({ type: 'undo' });
export const redoHabitatEdit = () => edit({ type: 'redo' });
export function onBatchComplete(callback: (r: ExperimentResult) => void): () => void {
  completed.add(callback);
  return () => { completed.delete(callback); };
}


// Keep the original worker and its exact personal revision, journal and paused edit history.
// Only the challenge worker can advance while the challenge workspace is open.
export async function parkPersonalSession(capture: boolean): Promise<WorldCheckpoint | undefined> {
  if (challengeOwnsWorkspace || state.connection === 'starting') throw new Error('Wait for the current session to finish opening.');
  if (capture && (!current || !state.terrain)) throw new Error('Open a living habitat before creating its challenge.');
  challengeOwnsWorkspace = true;
  cancelWorldRestore();
  try {
    if (!current) return undefined;
    const reply = await request({ type: 'park', capture });
    if (reply.type === 'checkpoint' && capture) return reply.checkpoint;
    if (reply.type !== 'ack' || capture) throw new Error('The personal world did not acknowledge suspension.');
    return undefined;
  } catch (error) {
    await releasePersonalSession();
    throw error;
  }
}
export async function releasePersonalSession(): Promise<void> {
  if (!challengeOwnsWorkspace) return;
  try {
    if (current) await request({ type: 'unpark' });
  } finally { challengeOwnsWorkspace = false; }
}
