import { MAX_WORLD_TICKS } from '../engine/Checkpoint';
import { Simulation } from '../engine/Simulation';
import { SimulationClock } from '../engine/SimulationClock';
import { PausedHabitatHistory } from '../engine/HabitatHistory';
import { applyExternalCommand } from '../experiments/ExperimentRunner';
import { validateCommands } from '../experiments/resultValidation';
import type { ExternalCommand } from '../engine/types';
import type { StoryTracking, WorkerCommand, WorkerResponse } from './protocol';

const scope = globalThis as unknown as { onmessage: ((event: MessageEvent<WorkerCommand>) => void) | null; postMessage(message: WorkerResponse): void };
let sim: Simulation | null = null, clock: SimulationClock | null = null, epoch = 0;
let lastTime = performance.now(), lastPublish = 0, perfTime = performance.now(), perfTicks = 0, perfCost = 0, tps = 0, tickMs = 0;
let batchRemaining = 0, batchTarget = 0, commands: ExternalCommand[] = [], commandIndex = 0;
let timer: ReturnType<typeof setTimeout> | undefined, job: number | undefined;
let sentTerrain: Simulation['world']['terrain'];
let revision = 0, editing = false, parked = false;
let observation: StoryTracking | undefined;
const history = new PausedHabitatHistory();
function closeEditor() { editing = false; history.clear(); }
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
  send({ type: 'state', snapshot: sim.snapshot(), status: { paused: clock.paused, speed: clock.speed, tps, tickMs, batchRemaining, batchTarget, editing, canUndo: history.canUndo, canRedo: history.canRedo }, epoch, revision,
    ...(sentTerrain !== sim.world.terrain && sim.world.terrain ? { terrain: sim.world.terrain } : {}) });
  sentTerrain = sim.world.terrain;
  lastPublish = performance.now();
}
function step(): void {
  if (!sim) return;
  while (commandIndex < commands.length && commands[commandIndex].tick === sim.tick) applyExternalCommand(sim, commands[commandIndex++]);
  const start = performance.now(); sim.step(); revision++; perfCost += performance.now() - start; perfTicks++;
}
scope.onmessage = ({ data }) => {
  const replacing = data.type === 'init' || data.type === 'reset' || data.type === 'restore' || data.type === 'batch';
  if (!replacing && data.job !== job) return;
  if (parked && data.type !== 'unpark') {
    if ('requestId' in data) send({ type: 'error', requestId: data.requestId, message: 'The personal session is paused for challenges.' });
    return;
  }
  job = data.job;
  try {
    if (data.type === 'init' || data.type === 'reset' || data.type === 'batch' || data.type === 'restore') {
      const next = data.type === 'restore' ? Simulation.restore(data.checkpoint) : new Simulation(data.config);
      const tracking = data.type === 'restore' ? data.tracking : undefined;
      if (tracking) next.trackStories(tracking.creatureIds, tracking.familyIds);
      if (data.type === 'batch' && (!Number.isInteger(data.ticks) || data.ticks < 0 || data.ticks > MAX_WORLD_TICKS)) throw new Error('Batch length must be 0–10,000,000 ticks.');
      const nextCommands = data.type === 'batch' ? validateCommands(data.commands ?? [], data.ticks, next.config.world) : [];
      const speed = clock?.speed ?? 1;
      observation = tracking;
      sim = next; clock = new SimulationClock(sim.config.simulation.fixedDeltaTime); clock.setSpeed(speed);
      epoch++; revision = 0; closeEditor(); sentTerrain = undefined; lastTime = performance.now(); perfTicks = 0; perfCost = 0; perfTime = lastTime; tps = 0; tickMs = 0;
      batchRemaining = data.type === 'batch' ? data.ticks : 0; batchTarget = batchRemaining;
      commands = nextCommands; commandIndex = 0;
      clock.setPaused(data.type !== 'init');
      if (data.type === 'batch' && data.ticks === 0) {
        while (commandIndex < commands.length) applyExternalCommand(sim, commands[commandIndex++]);
        send({ type: 'complete', result: sim.result() });
      }
    } else if (sim && clock) {
      if (data.type === 'park') {
        if (batchRemaining) throw new Error('Finish or stop the Lab run before opening challenges.');
        clock.setPaused(true); tps = 0; tickMs = 0; parked = true;
        publish();
        if (data.capture) send({ type: 'checkpoint', requestId: data.requestId, checkpoint: sim.checkpoint(), revision });
        else send({ type: 'ack', requestId: data.requestId });
        return;
      } else if (data.type === 'unpark') {
        parked = false; lastTime = performance.now();
      } else if (data.type === 'trackStories') {
        sim.trackStories(data.creatureIds, data.familyIds);
        observation = { creatureIds: data.creatureIds, familyIds: data.familyIds };
      } else if (data.type === 'inactive') {
        if (batchRemaining || clock.paused) return;
        clock.setPaused(true); lastTime = performance.now(); tps = 0; tickMs = 0;
      } else if (data.type === 'pause') {
        if (!data.paused && sim.tick >= MAX_WORLD_TICKS) throw new Error('World reached its 10,000,000 tick limit. Save or export this habitat.');
        if (!data.paused) closeEditor(); batchRemaining = 0; batchTarget = 0; commands = []; clock.setPaused(data.paused); lastTime = performance.now(); perfTime = lastTime; perfTicks = 0; perfCost = 0; tps = 0; tickMs = 0; }
      else if (data.type === 'speed') clock.setSpeed(data.speed);
      else if (data.type === 'step') { closeEditor(); batchRemaining = 0; batchTarget = 0; commands = []; clock.singleStep(step); }
      else if (data.type === 'environment') { if (batchRemaining) throw new Error('Wait for the fixed-length run to finish before changing the environment.'); if (editing) history.environment(sim, data.values); else sim.applyEnvironment(data.values); revision++; }
      else if (data.type === 'checkpoint') {
        if (batchRemaining) throw new Error('Wait for the fixed-length run to finish before saving.');
        send({ type: 'checkpoint', requestId: data.requestId, checkpoint: sim.checkpoint(), revision });
        return;
      } else if (data.type === 'beginEdit') {
        if (!sim.world.terrain || batchRemaining) throw new Error('Open a living habitat before editing.');
        clock.setPaused(true); tps = 0; tickMs = 0; editing = true;
      } else if (data.type === 'endEdit') closeEditor();
      else if (data.type === 'edit' || data.type === 'editEnvironment' || data.type === 'undo' || data.type === 'redo') {
        if (!editing || !clock.paused || batchRemaining) throw new Error('Enter Edit habitat before making changes.');
        if (data.type === 'edit') history.apply(sim, data.edit);
        else if (data.type === 'editEnvironment') history.environment(sim, data.values);
        else {
          sim = data.type === 'undo' ? history.undo(sim) : history.redo(sim);
          if (observation) {
            const nextId = 1 + sim.config.agents.population + sim.counters.births + (sim.counters.introductions ?? 0);
            observation = { creatureIds: observation.creatureIds.filter(id => id < nextId), familyIds: observation.familyIds.filter(id => id < nextId) };
            sim.trackStories(observation.creatureIds, observation.familyIds);
          }
        }
        revision++;
      } else if (data.type === 'export') { send({ type: 'result', result: sim.result(), requestId: data.requestId }); return; }
    }
    publish();
    if ('requestId' in data) send({ type: 'ack', requestId: data.requestId });
  } catch (error) {
    send({ type: 'error', message: error instanceof Error ? error.message : String(error),
      fatal: data.type === 'init' || data.type === 'restore', requestId: 'requestId' in data ? data.requestId : undefined });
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
          while (commandIndex < commands.length && commands[commandIndex].tick === sim.tick) applyExternalCommand(sim, commands[commandIndex++]);
          send({ type: 'complete', result: sim.result() }); publish(); break;
        }
        if (sim.tick === MAX_WORLD_TICKS) {
          clock.setPaused(true);
          tps = 0; tickMs = 0;
          publish();
          send({ type: 'error', message: 'World paused at its 10,000,000 tick limit. Save or export this habitat.' });
          break;
        }
      }
      if (now - perfTime >= 1000) { tps = perfTicks / ((now - perfTime) / 1000); tickMs = perfTicks ? perfCost / perfTicks : 0; perfTicks = 0; perfCost = 0; perfTime = now; }
      if (now - lastPublish >= (batchRemaining > 0 ? 180 : clock.paused ? 1000 : clock.speed >= 5 ? 120 : 50)) publish();
    }
    lastTime = now;
  } catch (error) { clock?.setPaused(true); batchRemaining = 0; send({ type: 'error', fatal: true, message: error instanceof Error ? error.message : String(error) }); }
  schedule();
}
