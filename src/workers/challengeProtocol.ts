import type { ChallengeDefinition, ChallengeEvidence, ChallengeProgress, ChallengeSession, verifyChallenge } from '../challenges/Challenge';
import type { GeneratedTerrain } from '../engine/Terrain';
import type { SimulationSnapshot } from '../engine/types';

export type ChallengeAction = Parameters<ChallengeSession['intervene']>[0];
export type ChallengeVerification = ReturnType<typeof verifyChallenge>;
export type ChallengeRequest =
  | { type: 'start'; definition: ChallengeDefinition; attemptId: string }
  | { type: 'resume' | 'verify'; evidence: ChallengeEvidence }
  | { type: 'intervene'; action: ChallengeAction }
  | { type: 'step'; ticks: number }
  | { type: 'speed'; speed: number }
  | { type: 'play' | 'pause' | 'capture' | 'abandon' };
export type ChallengeCommand = ChallengeRequest & { requestId: number };
export interface ChallengeFrame {
  snapshot: SimulationSnapshot; terrain?: GeneratedTerrain; progress: ChallengeProgress;
  paused: boolean; speed: number; revision: number;
}
export type ChallengeReply =
  | { type: 'frame'; frame: ChallengeFrame }
  | { type: 'ack'; requestId: number }
  | { type: 'capture'; requestId: number; evidence: ChallengeEvidence }
  | { type: 'verified'; requestId: number; verification: ChallengeVerification }
  | { type: 'error'; requestId?: number; message: string };
