import type { ChallengeSession } from './Challenge';
import type { ScenarioKey } from './scenarios';

export interface PlannedIntervention {
  elapsed: number;
  action: Parameters<ChallengeSession['intervene']>[0];
}

/** Recorded ordinary interventions on the three curated maps. Cell indices are zero-based. */
export function curatedSolution(key: ScenarioKey): PlannedIntervention[] {
  switch (key) {
    case 'meadow-refuge': return [{ elapsed: 0, action: { tool: 'plant', cells: [181] } }];
    case 'lean-season': return [{ elapsed: 0, action: { tool: 'regeneration', value: 7 } }];
    case 'open-shore': return [
      { elapsed: 0, action: { tool: 'crossing', cells: [116] } },
      { elapsed: 0, action: { tool: 'crossing', cells: [117] } },
      { elapsed: 0, action: { tool: 'plant', cells: [116] } },
    ];
  }
}

export function curatedAlternative(key: ScenarioKey): PlannedIntervention[] {
  switch (key) {
    case 'meadow-refuge': return [{ elapsed: 0, action: { tool: 'plant', cells: [168] } }];
    case 'lean-season': return [{ elapsed: 0, action: { tool: 'plant', cells: [116, 81] } }];
    case 'open-shore': return [
      { elapsed: 0, action: { tool: 'crossing', cells: [116, 117] } },
      { elapsed: 0, action: { tool: 'plant', cells: [117] } },
    ];
  }
}

/** Spend the successful plan's budget on a different rate or location. */
export function curatedShortfall(key: ScenarioKey): PlannedIntervention[] {
  switch (key) {
    case 'meadow-refuge': return [{ elapsed: 0, action: { tool: 'plant', cells: [24] } }];
    case 'lean-season': return [{ elapsed: 0, action: { tool: 'regeneration', value: 4 } }];
    case 'open-shore': return [
      { elapsed: 0, action: { tool: 'crossing', cells: [1, 2] } },
      { elapsed: 0, action: { tool: 'plant', cells: [1] } },
    ];
  }
}
