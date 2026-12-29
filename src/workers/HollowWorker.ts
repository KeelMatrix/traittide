import { playHollow, type HollowStory } from '../experiments/CloverHollow';

export type HollowReply = { story: HollowStory } | { error: string };
const scope = globalThis as unknown as { postMessage(message: HollowReply): void };
try {
  scope.postMessage({ story: playHollow() });
} catch (error) {
  scope.postMessage({ error: error instanceof Error ? error.message : 'Could not open Clover Hollow.' });
}
