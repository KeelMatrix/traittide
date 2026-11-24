import type { ChallengeSession } from './Challenge';
import type { ScenarioKey } from './scenarios';

export interface PlannedIntervention {
  elapsed: number;
  action: Parameters<ChallengeSession['intervene']>[0];
}

/** Recorded ordinary interventions on the three curated maps. Cell indices are zero-based. */
export function curatedSolution(key: ScenarioKey): PlannedIntervention[] {
  switch (key) {
    case 'meadow-refuge': return [{ elapsed: 0, action: { tool: 'plant', cells: [110] } }];
    case 'lean-season': return [{ elapsed: 0, action: { tool: 'regeneration', value: 10 } }];
    case 'open-shore': return [
      { elapsed: 0, action: { tool: 'crossing', cells: [116] } },
      { elapsed: 0, action: { tool: 'crossing', cells: [117] } },
    ];
  }
}

/** Interventions with the same expenditure as the solutions, but a different timing, rate or location. */
export function curatedShortfall(key: ScenarioKey): PlannedIntervention[] {
  switch (key) {
    case 'meadow-refuge': return [{ elapsed: 70, action: { tool: 'plant', cells: [110] } }];
    case 'lean-season': return [{ elapsed: 0, action: { tool: 'regeneration', value: 4 } }];
    case 'open-shore': return [
      { elapsed: 0, action: { tool: 'crossing', cells: [116] } },
      { elapsed: 0, action: { tool: 'crossing', cells: [118] } },
    ];
  }
}
