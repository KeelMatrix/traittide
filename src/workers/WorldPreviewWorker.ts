import { Simulation } from '../engine/Simulation';
import type { ExperimentConfig, SimulationSnapshot } from '../engine/types';
import type { GeneratedTerrain } from '../engine/Terrain';

export type PreviewResponse =
  | { id: number; terrain: GeneratedTerrain; snapshot: SimulationSnapshot }
  | { id: number; error: string };

const scope = globalThis as unknown as {
  onmessage(event: MessageEvent<{ id: number; config: ExperimentConfig }>): void;
  postMessage(message: PreviewResponse): void;
};

scope.onmessage = ({ data }) => {
  try {
    const sim = new Simulation(data.config);
    if (!sim.world.terrain) throw new Error('Choose a generated habitat to preview.');
    scope.postMessage({ id: data.id, terrain: sim.world.terrain, snapshot: sim.snapshot() });
  } catch (error) {
    scope.postMessage({ id: data.id, error: error instanceof Error ? error.message : 'World generation failed.' });
  }
};
