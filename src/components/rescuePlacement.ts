import { checkChallengeBrush, interventionCost, MAX_CHALLENGE_COMMANDS, type ChallengeAction, type ChallengeDefinition } from '../challenges/Challenge';
import { prepareHabitatEdit } from '../engine/HabitatEdit';
import type { GeneratedTerrain } from '../engine/Terrain';
import type { SimulationSnapshot } from '../engine/types';
import { World } from '../engine/World';

// The paused rendering frame supplies only geometry for a price/placement preview.
// Preparing a transaction runs the same clearance and capacity checks as a commit.
// Only the worker receives a command or applies the returned mutation.
export function placementPreview(snapshot: SimulationSnapshot, terrain: GeneratedTerrain, definition: ChallengeDefinition, remaining: number, commandCount: number) {
  const layout = new World(terrain.width, terrain.height);
  layout.restoreTerrain(terrain, snapshot.config.agents.perception);
  layout.agents = snapshot.agents;
  layout.food = snapshot.food;
  layout.obstacles = snapshot.obstacles;
  layout.obstacleIndex.rebuild(layout.obstacles);
  return (action: ChallengeAction): { cost: number; problem: string | null } => {
    const unit = definition.costs[action.tool];
    if (unit === undefined) return { cost: 0, problem: 'This challenge does not allow that tool.' };
    const cost = interventionCost(unit, action);
    let problem: string | null = null;
    if (commandCount >= MAX_CHALLENGE_COMMANDS) problem = 'This attempt has used all 256 interventions.';
    else if (cost > remaining) problem = 'This costs '+cost+' credits. You have '+remaining+' left.';
    else if (action.tool === 'regeneration') {
      if (!Number.isFinite(action.value) || action.value < 0 || action.value > 10) problem = 'Choose a food regrowth rate between 0 and 10.';
      else if (action.value === snapshot.config.resources.regeneration) problem = 'Choose a different rate to change regrowth.';
    } else {
      try {
        checkChallengeBrush(layout, action);
        prepareHabitatEdit(layout, snapshot.config, snapshot.metrics.counters.introductions ?? 0, action, () => {});
      } catch (error) { problem = error instanceof Error ? error.message : 'Choose a different target.'; }
    }
    return { cost, problem };
  };
}
