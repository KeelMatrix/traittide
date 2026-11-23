import { Simulation } from '../engine/Simulation';
import { SimulationClock } from '../engine/SimulationClock';
import { validateCommands } from '../experiments/ExperimentRunner';
import type { ExternalCommand } from '../engine/types';
import type { WorkerCommand, WorkerResponse } from './protocol';

const scope = globalThis as unknown as { onmessage: ((event: MessageEvent<WorkerCommand>) => void) | null; postMessage(message: WorkerResponse): void };
let sim: Simulation | null = null, clock: SimulationClock | null = null, epoch = 0;
let lastTime = performance.now(), lastPublish = 0, perfTime = performance.now(), perfTicks = 0, perfCost = 0, tps = 0, tickMs = 0;
let batchRemaining = 0, batchTarget = 0, commands: ExternalCommand[] = [], commandIndex = 0;
let timer: ReturnType<typeof setTimeout> | undefined, job: number | undefined;
let terrainSent = false;
const send = (message: WorkerResponse) => scope.postMessage({ ...message, job });
function schedule(): void {
  if (batchRemaining > 0 || (clock && !clock.paused)) {
    timer ??= setTimeout(pump, 5);
  } else if (timer !== undefined) {
    clearTimeout(timer);
    timer = undefined;
  }
}
function publish(): void {
  if (!sim || !clock) return;
  send({ type: 'state', snapshot: sim.snapshot(), status: { paused: clock.paused, speed: clock.speed, tps, tickMs, batchRemaining, batchTarget }, epoch,
    ...(!terrainSent && sim.world.terrain ? { terrain: sim.world.terrain } : {}) });
  terrainSent = true;
  lastPublish = performance.now();
}
function step(): void {
  if (!sim) return;
  while (commandIndex < commands.length && commands[commandIndex].tick === sim.tick) sim.applyEnvironment(commands[commandIndex++].values);
  const start = performance.now(); sim.step(); perfCost += performance.now() - start; perfTicks++;
}
scope.onmessage = ({ data }) => {
  job = data.job;
  try {
    if (data.type === 'init' || data.type === 'reset' || data.type === 'batch') {
      const next = new Simulation(data.config);
      if (data.type === 'batch' && (!Number.isInteger(data.ticks) || data.ticks < 0 || data.ticks > 1e7)) throw new Error('Batch length must be 0–10,000,000 ticks.');
      const nextCommands = data.type === 'batch' ? validateCommands(data.commands ?? [], data.ticks) : [];
      const speed = clock?.speed ?? 1;
      sim = next; clock = new SimulationClock(sim.config.simulation.fixedDeltaTime); clock.setSpeed(speed);
      epoch++; terrainSent = false; lastTime = performance.now(); perfTicks = 0; perfCost = 0; perfTime = lastTime; tps = 0; tickMs = 0;
      batchRemaining = data.type === 'batch' ? data.ticks : 0; batchTarget = batchRemaining;
      commands = nextCommands; commandIndex = 0;
      clock.setPaused(data.type !== 'init');
      if (data.type === 'batch' && data.ticks === 0) {
        while (commandIndex < commands.length) sim.applyEnvironment(commands[commandIndex++].values);
        send({ type: 'complete', result: sim.result() });
      }
    } else if (sim && clock) {
      if (data.type === 'pause') { batchRemaining = 0; batchTarget = 0; commands = []; clock.setPaused(data.paused); lastTime = performance.now(); perfTime = lastTime; perfTicks = 0; perfCost = 0; tps = 0; tickMs = 0; }
      else if (data.type === 'speed') clock.setSpeed(data.speed);
      else if (data.type === 'step') { batchRemaining = 0; batchTarget = 0; commands = []; clock.singleStep(step); }
      else if (data.type === 'environment') { if (batchRemaining) throw new Error('Wait for the fixed-length run to finish before changing the environment.'); sim.applyEnvironment(data.values); }
      else if (data.type === 'export') { send({ type: 'result', result: sim.result(), requestId: data.requestId }); return; }
    }
    publish();
  } catch (error) {
    send({ type: 'error', message: error instanceof Error ? error.message : String(error),
      fatal: data.type === 'init', requestId: data.type === 'export' ? data.requestId : undefined });
  } finally { schedule(); }
};
function pump(): void {
  timer = undefined;
  try {
    const now = performance.now();
    if (sim && clock) {
      clock.accumulate(Math.min(0.1, (now - lastTime) / 1000));
      const budget = performance.now() + 10;
      while (performance.now() < budget && (batchRemaining > 0 || clock.takeTick())) {
        step();
        if (batchRemaining > 0 && --batchRemaining === 0) {
          while (commandIndex < commands.length && commands[commandIndex].tick === sim.tick) sim.applyEnvironment(commands[commandIndex++].values);
          send({ type: 'complete', result: sim.result() }); publish(); break;
        }
      }
      if (now - perfTime >= 1000) { tps = perfTicks / ((now - perfTime) / 1000); tickMs = perfTicks ? perfCost / perfTicks : 0; perfTicks = 0; perfCost = 0; perfTime = now; }
      if (now - lastPublish >= (batchRemaining > 0 ? 180 : clock.paused ? 1000 : clock.speed >= 5 ? 120 : 50)) publish();
    }
    lastTime = now;
  } catch (error) { clock?.setPaused(true); batchRemaining = 0; send({ type: 'error', fatal: true, message: error instanceof Error ? error.message : String(error) }); }
  schedule();
}
