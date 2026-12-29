import { Simulation } from '../engine/Simulation';
import { MAX_WORLD_TICKS } from '../engine/Checkpoint';
import type { ExperimentConfig, ExperimentResult, ExternalCommand } from '../engine/types';
import { validateCommands } from './resultValidation';

export function applyExternalCommand(sim: Simulation, command: ExternalCommand): void {
  if (command.tick !== sim.tick) throw new Error('Command tick differs from current world tick.');
  if (command.type === 'habitat') sim.applyHabitat(command.values);
  else sim.applyEnvironment(command.values);
}
export function runExperiment(config: ExperimentConfig, ticks: number, commands: ExternalCommand[] = []): ExperimentResult {
  if (!Number.isInteger(ticks) || ticks < 0 || ticks > MAX_WORLD_TICKS) throw new Error('Ticks must be an integer from 0 to 10,000,000.');
  const events = validateCommands(commands, ticks, config.world);
  const sim = new Simulation(config);
  for (const event of events) { sim.step(event.tick - sim.tick); applyExternalCommand(sim, event); }
  sim.step(ticks - sim.tick);
  return sim.result();
}
