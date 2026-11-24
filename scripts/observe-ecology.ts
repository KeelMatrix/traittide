import { regionAt, type Region } from '../src/engine/Environment';
import { Simulation } from '../src/engine/Simulation';
import { livingWorldConfig } from '../src/experiments/livingWorld';

// Fixed illustrative cohort. Print every condition, including extinction.
const seeds = [0, 24, 42];
const ticks = 3600;

function reserves(sim: Simulation, region: Region) {
  const sites = sim.world.food.filter(f => regionAt(f, sim.world.width, sim.world.height) === region);
  return sites.length ? Number((sites.reduce((sum, site) => sum + site.amount, 0) / sites.length).toFixed(2)) : null;
}

for (const biome of ['meadow','drylands','wetlands'] as const) {
  for (const seed of seeds) {
    const seasonal = new Simulation(livingWorldConfig(biome, seed, 'seasonal', 'family-grove'));
    const constant = new Simulation(livingWorldConfig(biome, seed, 'constant', 'family-grove'));
    seasonal.step(120);
    const firstDryRegion = seasonal.environment.reading.dryRegion!;
    const foodAtOnset = reserves(seasonal, firstDryRegion);
    seasonal.step(120);
    const foodAtRecovery = reserves(seasonal, firstDryRegion);
    seasonal.step(60);
    const foodAtDryEnd = reserves(seasonal, firstDryRegion);
    seasonal.step(ticks - seasonal.tick);
    constant.step(ticks);
    const result = seasonal.result(), final = result.genetics!.final;
    const { population, counters } = result.summary;
    console.log(JSON.stringify({ biome, seed, ticks, population, constantPopulation: constant.agents.length,
      births: counters.births, deaths: counters.deaths, drySpells: result.environment.spellsStarted,
      livingLineages: final.livingLineages, extinctLineages: final.extinctLineages,
      maximumGeneration: final.maxGeneration, redistributions: result.chronicle!.counts.redistribution,
      firstDryRegion, foodAtOnset, foodAtRecovery, foodAtDryEnd }));
  }
}
