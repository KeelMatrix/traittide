import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Simulation } from '../engine/Simulation';
import { livingWorldConfig } from '../experiments/livingWorld';
import { DEFAULT_CONFIG } from '../experiments/config';
import type { WorkerCommand, WorkerResponse } from '../workers/protocol';

class TestWorker {
  static instances: TestWorker[] = [];
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror = null;
  commands: WorkerCommand[] = [];
  terminate = vi.fn();
  constructor() { TestWorker.instances.push(this); }
  postMessage(command: WorkerCommand) { this.commands.push(command); }
  receive(data: WorkerResponse) { this.onmessage?.({ data } as MessageEvent<WorkerResponse>); }
  ready() {
    this.receive({ type: 'state', job: this.commands.at(-1)?.job, epoch: 1,
      snapshot: new Simulation(DEFAULT_CONFIG).snapshot(),
      status: { paused: true, speed: 1, batchRemaining: 0, batchTarget: 0, tickMs: 0, tps: 0 } });
  }
}
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  TestWorker.instances = [];
  vi.stubGlobal('Worker', TestWorker);
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('releases failed workers and rejects pending and new exports before recovery', async () => {
  const bridge = await import('../store');
  const cleanup = bridge.startWorker();
  const first = TestWorker.instances[0];
  first.ready();
  const response = first.onmessage!;
  const request = expect(bridge.exportResult()).rejects.toThrow('crashed');
  first.onerror?.({ message: 'crashed' } as ErrorEvent);
  await request;
  await expect(bridge.exportResult()).rejects.toThrow('unavailable');
  expect(first.terminate).toHaveBeenCalledTimes(1);
  bridge.startWorker(DEFAULT_CONFIG, true);
  const second = TestWorker.instances[1];
  second.ready();
  response({ data: { type: 'error', job: first.commands[0].job, fatal: true, message: 'old' } } as MessageEvent<WorkerResponse>);
  cleanup();
  expect(bridge.getStore().connection).toBe('ready');
  expect(second.terminate).not.toHaveBeenCalled();
  bridge.stopWorker();
  bridge.stopWorker();
  expect(second.terminate).toHaveBeenCalledTimes(1);
});

it('times out unanswered exports and ignores reset-superseded responses', async () => {
  const bridge = await import('../store');
  bridge.startWorker();
  const worker = TestWorker.instances[0];
  worker.ready();
  const pending = expect(bridge.exportResult()).rejects.toThrow('timed out');
  vi.advanceTimersByTime(10_000);
  await pending;
  const prior = worker.commands[0].job;
  const replaced = expect(bridge.exportResult()).rejects.toThrow('Experiment changed');
  bridge.send({ type: 'reset', config: DEFAULT_CONFIG });
  await replaced;
  const complete = vi.fn();
  bridge.onBatchComplete(complete);
  worker.receive({ type: 'complete', job: prior, result: new Simulation(DEFAULT_CONFIG).result() });
  expect(complete).not.toHaveBeenCalled();
  worker.ready();
  worker.receive({ type: 'error', job: worker.commands.at(-1)?.job, message: 'Invalid command' });
  expect(bridge.getStore().connection).toBe('ready');
  bridge.stopWorker();
});


it('keeps the live world across invalid restores and retires stale candidates and captures', async () => {
  const bridge = await import('../store');
  const source = new Simulation(livingWorldConfig('meadow', 19));
  source.step(7);
  const checkpoint = source.checkpoint();
  bridge.startWorker();
  const live = TestWorker.instances[0];
  live.ready();
  const original = bridge.getStore().snapshot;
  const first = expect(bridge.restoreWorld(checkpoint)).rejects.toThrow('invalid');
  const invalid = TestWorker.instances[1];
  invalid.receive({ type: 'error', fatal: true, message: 'invalid checkpoint', job: invalid.commands[0].job });
  await first;
  expect(bridge.getStore().snapshot).toBe(original);
  expect(live.terminate).not.toHaveBeenCalled();
  const obsolete = expect(bridge.restoreWorld(checkpoint)).rejects.toThrow('superseded');
  const stale = TestWorker.instances[2], delayed = stale.onmessage!;
  const capture = expect(bridge.captureWorld()).rejects.toThrow('closed');
  const latest = bridge.restoreWorld(checkpoint);
  await obsolete;
  const replacement = TestWorker.instances[3];
  const restored = { type: 'state' as const, epoch: 1, revision: 0, snapshot: source.snapshot(),
    terrain: source.world.terrain!, status: { paused: true, speed: 1, batchRemaining: 0, batchTarget: 0, tickMs: 0, tps: 0 } };
  delayed({ data: { ...restored, job: stale.commands[0].job } } as MessageEvent<WorkerResponse>);
  expect(bridge.getStore().snapshot).toBe(original);
  replacement.receive({ ...restored, job: replacement.commands[0].job });
  await Promise.all([capture, latest]);
  expect(bridge.getStore().snapshot?.tick).toBe(7);
  expect(live.terminate).toHaveBeenCalledOnce();
  expect(stale.terminate).toHaveBeenCalledOnce();
  expect(replacement.terminate).not.toHaveBeenCalled();
  bridge.stopWorker();
});
