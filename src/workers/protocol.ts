import type { ExperimentConfig, ExperimentResult, ExternalCommand, LiveParameters, SimulationSnapshot } from '../engine/types';
import type { GeneratedTerrain } from '../engine/Terrain';

export type WorkerCommand = (
  | { type: 'init' | 'reset'; config: ExperimentConfig }
  | { type: 'pause'; paused: boolean }
  | { type: 'speed'; speed: number }
  | { type: 'step' }
  | { type: 'environment'; values: LiveParameters }
  | { type: 'export'; requestId: number }
  | { type: 'batch'; config: ExperimentConfig; ticks: number; commands?: ExternalCommand[] }
) & { job?: number };
export interface WorkerStatus { paused: boolean; speed: number; tps: number; tickMs: number; batchRemaining: number; batchTarget: number }
export type WorkerResponse = (
  | { type: 'state'; snapshot: SimulationSnapshot; status: WorkerStatus; epoch: number; terrain?: GeneratedTerrain }
  | { type: 'result'; result: ExperimentResult; requestId: number }
  | { type: 'complete'; result: ExperimentResult }
  | { type: 'error'; message: string; fatal?: boolean; requestId?: number }
) & { job?: number };
