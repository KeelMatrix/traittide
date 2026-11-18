import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Simulation } from '../engine/Simulation';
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
