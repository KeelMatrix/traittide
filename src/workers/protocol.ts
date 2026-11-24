import type { ExperimentConfig, ExperimentResult, ExternalCommand, LiveParameters, SimulationSnapshot } from '../engine/types';
import type { GeneratedTerrain } from '../engine/Terrain';

import type { WorldCheckpoint } from '../engine/Checkpoint';
import type { HabitatEdit } from '../engine/HabitatEdit';

export interface StoryTracking { creatureIds: number[]; familyIds: number[] }
export type EditorCommand =
  | { type: 'beginEdit' | 'endEdit' | 'undo' | 'redo' }
  | { type: 'edit'; edit: HabitatEdit }
  | { type: 'editEnvironment'; values: LiveParameters };

export type WorkerCommand = (
  | { type: 'init' | 'reset'; config: ExperimentConfig }
  | { type: 'pause'; paused: boolean }
  | { type: 'speed'; speed: number }
  | { type: 'step' }
  | { type: 'environment'; values: LiveParameters }
  | (EditorCommand & { requestId: number })
  | { type: 'restore'; checkpoint: WorldCheckpoint; tracking?: StoryTracking }
  | ({ type: 'trackStories' } & StoryTracking)
  | { type: 'inactive' }
  | { type: 'park'; capture: boolean; requestId: number }
  | { type: 'unpark'; requestId: number }
  | { type: 'export' | 'checkpoint'; requestId: number }
  | { type: 'batch'; config: ExperimentConfig; ticks: number; commands?: ExternalCommand[] }
) & { job?: number };
export interface WorkerStatus { paused: boolean; speed: number; tps: number; tickMs: number; batchRemaining: number; batchTarget: number; editing?: boolean; canUndo?: boolean; canRedo?: boolean }
export type WorkerResponse = (
  | { type: 'state'; snapshot: SimulationSnapshot; status: WorkerStatus; epoch: number; revision?: number; terrain?: GeneratedTerrain }
  | { type: 'checkpoint'; checkpoint: WorldCheckpoint; revision: number; requestId: number }
  | { type: 'ack'; requestId: number }
  | { type: 'result'; result: ExperimentResult; requestId: number }
  | { type: 'complete'; result: ExperimentResult }
  | { type: 'error'; message: string; fatal?: boolean; requestId?: number }
) & { job?: number };
