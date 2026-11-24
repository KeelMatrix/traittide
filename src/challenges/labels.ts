import type { ChallengeMetric } from './ChallengeDefinition';

export const metricNames: Record<ChallengeMetric,string> = {
  population: 'Living creatures', prey: 'Living prey', speciesDiversity: 'Species present',
  livingFamilies: 'Living hare families', originalFamilies: 'Starting families still here',
  foodEnergy: 'Food remaining', foodSites: 'Edible patches', crossings: 'Shallow-water cells',
  restoredCrossings: 'Deep-water cells made shallow', sanctuaryCells: 'Sanctuary cells', births: 'Births since the start',
};
