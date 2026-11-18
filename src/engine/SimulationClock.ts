/** Scheduling only: speed changes tick count, never the engine timestep. */
export class SimulationClock {
  paused = false;
  speed = 1;
  private accumulator = 0;
  constructor(readonly dt: number) {}
  setPaused(paused: boolean): void { this.paused = paused; this.accumulator = 0; }
  setSpeed(speed: number): void { if (![0.25, 0.5, 1, 2, 5, 10].includes(speed)) throw new Error('Invalid simulation speed.'); this.speed = speed; }
  accumulate(seconds: number): void { if (!this.paused) this.accumulator = Math.min(1, this.accumulator + Math.max(0, seconds) * this.speed); }
  takeTick(): boolean { if (this.paused || this.accumulator + 1e-12 < this.dt) return false; this.accumulator = Math.max(0, this.accumulator - this.dt); return true; }
  advance(seconds: number, step: () => void): number { this.accumulate(seconds); let ticks = 0; while (this.takeTick()) { step(); ticks++; } return ticks; }
  singleStep(step: () => void): void { this.setPaused(true); step(); }
}
