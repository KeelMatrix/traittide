import { SPECIES, type Agent, type Behavior, type Counters, type Food, type Metrics } from '../engine/types';

export const behaviorCounts = (): Record<Behavior, number> => ({ searching: 0, foraging: 0, fleeing: 0, hunting: 0, resting: 0, sharing: 0 });
export const newCounters = (): Counters => ({ births: 0, deaths: 0, starvation: 0, predation: 0, oldAge: 0, feedingEvents: 0, huntingEvents: 0, sharingEvents: 0, energyShared: 0, foodConsumed: 0, survivalTotal: 0, distanceTotal: 0, behaviorSeconds: behaviorCounts() });
export function collectMetrics(tick: number, dt: number, agents: readonly Agent[], food: readonly Food[], counters: Counters, initialPopulation: number): Metrics {
  const species = Object.fromEntries(SPECIES.map(s => [s, 0])) as Metrics['species'];
  const behaviors = behaviorCounts(); const energy: number[] = [];
  let totalAge = 0, totalEnergy = 0, availableFood = 0, totalFoodEnergy = 0;
  for (const a of agents) { species[a.species]++; behaviors[a.behavior]++; energy.push(a.energy); totalAge += a.age; totalEnergy += a.energy; }
  for (const f of food) { if (f.amount >= 1) availableFood++; totalFoodEnergy += f.amount; }
  energy.sort((a, b) => a - b);
  const n = agents.length, mid = Math.floor(n / 2), time = tick * dt;
  return {
    tick, time, population: n, species, averageEnergy: n ? totalEnergy / n : 0,
    medianEnergy: n ? (n % 2 ? energy[mid] : (energy[mid - 1] + energy[mid]) / 2) : 0,
    averageAge: n ? totalAge / n : 0, availableFood, totalFoodEnergy,
    growthRate: time > 0 && initialPopulation > 0 ? (n - initialPopulation) / initialPopulation / time * 60 : 0,
    averageSurvival: counters.deaths ? counters.survivalTotal / counters.deaths : null,
    births: counters.births, deaths: counters.deaths, foodConsumed: counters.foodConsumed,
    averageDistance: initialPopulation + counters.births > 0 ? counters.distanceTotal / (initialPopulation + counters.births) : 0,
    behaviors, counters: { ...counters, behaviorSeconds: { ...counters.behaviorSeconds } },
  };
}
