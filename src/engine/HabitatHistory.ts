import { Simulation } from './Simulation';
import type { HabitatEdit } from './HabitatEdit';
import type { LiveParameters } from './types';

// Checkpoints capture allocations, both random streams and decision caches.
// Text makes the history independent of later object mutations and bounds its size.
export class PausedHabitatHistory {
  private past: string[] = [];
  private future: string[] = [];
  private owner: Simulation | null = null;
  private tick = -1;
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  clear(): void { this.past = []; this.future = []; this.owner = null; this.tick = -1; }

  private checkOwner(sim: Simulation): void {
    if (this.owner !== sim || this.tick !== sim.tick) this.clear();
    this.owner = sim;
    this.tick = sim.tick;
  }
  private remember(stack: string[], other: string[], checkpoint: string): void {
    stack.push(checkpoint);
    // Keep at most eight steps and 16 million UTF-16 code units combined.
    while (stack.length + other.length > 8 || [...stack, ...other].reduce((n, s) => n + s.length, 0) > 16_000_000) {
      if (stack.length > 1 || !other.length) stack.shift();
      else other.shift();
    }
  }
  private record(sim: Simulation, operation: () => void): void {
    this.checkOwner(sim);
    const before = JSON.stringify(sim.checkpoint());
    if (before.length > 16_000_000) throw new Error('This world exceeds the paused edit history limit.');
    operation();
    this.future = [];
    this.remember(this.past, this.future, before);
  }
  apply(sim: Simulation, edit: HabitatEdit): void { this.record(sim, () => sim.applyHabitat(edit)); }
  environment(sim: Simulation, values: LiveParameters): void { this.record(sim, () => sim.applyEnvironment(values)); }
  private change(sim: Simulation, undo: boolean): Simulation {
    this.checkOwner(sim);
    const source = undo ? this.past : this.future, destination = undo ? this.future : this.past;
    const stored = source.at(-1);
    if (!stored) throw new Error(undo ? 'No edit to undo.' : 'No edit to redo.');
    const restored = Simulation.restore(JSON.parse(stored));
    const previous = JSON.stringify(sim.checkpoint());
    source.pop();
    this.remember(destination, source, previous);
    this.owner = restored;
    return restored;
  }
  undo(sim: Simulation) { return this.change(sim, true); }
  redo(sim: Simulation) { return this.change(sim, false); }
}
