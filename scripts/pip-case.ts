import { deepStrictEqual, strictEqual } from 'node:assert';
import { parseArgs } from 'node:util';
import { Simulation } from '../src/engine/Simulation';
import { cellAt } from '../src/engine/Terrain';
import { startMeadow, youngsters } from '../src/experiments/CloverHollow';
import { runPipCase } from '../src/experiments/PipCase';
import { address, parseAddress } from '../src/experiments/pipAddress';

function replay(site: string) {
  const cell = parseAddress(site);
  if (cell === youngsters[1].site) throw new Error(address(cell) + ' is the fixed eastern patch.');
  const run = runPipCase(cell);
  const opening = run.frames[0];
  const firstMeal = run.frames.find(frame => frame.agents.some(a => a.id === 8 && a.feedings > 0));
  const delta = run.checkpoint.config.simulation.fixedDeltaTime;
  const lost = run.deaths.filter(d => opening.agents.some(a => a.id === d.id));
  return {
    case: 'The Eighth Animal', seed: run.checkpoint.config.seed, site: address(cell),
    originalSurvivorsAtTick240: run.survivors,
    lostOriginals: lost.map(({ id, tick, cause }) => ({
      id, name: run.view.journal.creatures.find(c => c.id === id)?.name ?? null, tick, cause,
    })),
    pipFirstMealSecondsAfterPlanting: firstMeal ? Number(((firstMeal.tick - opening.tick) * delta).toFixed(1)) : null,
    epilogue: run.epilogue,
  };
}

// Independently verify the puzzle without using the replay or its frames.
// Each trial starts from the same checkpoint, including both random streams.
function verify(spoilers: boolean) {
  const { start } = startMeadow();
  const terrain = start.terrain;
  if (!terrain) throw new Error('Clover Hollow has no terrain.');
  const [west, east] = youngsters.map(child => child.site);
  const original = start.agents.map(a => a.id);
  const families = new Set(start.agents.map(a => a.lineageId).filter(id => id != null));
  strictEqual(start.tick, 120);
  strictEqual(original.length, 8);
  strictEqual(families.size, 4);

  function survivors(sim: Simulation) {
    sim.step(240 - sim.tick);
    const alive = new Set(sim.agents.map(a => a.id));
    return original.filter(id => alive.has(id));
  }

  const untouched = survivors(Simulation.restore(start));
  const planted = Simulation.restore(start);
  planted.applyHabitat({ tool: 'plant', cells: [west, east] });
  const both = survivors(planted);
  deepStrictEqual(untouched, [1, 2, 4, 5, 8]);
  deepStrictEqual(both, [1, 2, 3, 4, 5, 6, 7]);

  const occupied = new Set(start.food.map(f => cellAt(terrain, f.x, f.y)));
  const trials: { cell: number; sharedSight: boolean; savedAll: boolean; keptFamilies: boolean }[] = [];
  for (let cell = 0; cell < terrain.cells.length; cell++) {
    if (cell === west || cell === east || occupied.has(cell)) continue;
    const sim = Simulation.restore(start);
    const x = (cell % terrain.cols + .5) * terrain.width / terrain.cols;
    const y = (Math.floor(cell / terrain.cols) + .5) * terrain.height / terrain.rows;
    if (!sim.world.clear({ x, y })) continue;
    sim.applyHabitat({ tool: 'plant', cells: [cell, east].sort((a, b) => a - b) });
    const sharedSight = [8, youngsters[0].id].every(id => {
      const animal = sim.agents.find(a => a.id === id)!;
      return sim.observe(animal).food.some(f => cellAt(terrain, f.x, f.y) === cell);
    });
    const savedAll = survivors(sim).length === original.length;
    sim.step(600 - sim.tick);
    const represented = new Set(sim.agents.map(a => a.lineageId));
    const keptFamilies = [...families].every(id => represented.has(id)) &&
      sim.agents.some(a => a.species === 'cooperator');
    trials.push({ cell, sharedSight, savedAll, keptFamilies });
  }

  function success(group: typeof trials) {
    const rescued = group.filter(t => t.savedAll).length;
    return { placements: group.length, rescued, percent: Number((100 * rescued / group.length).toFixed(1)) };
  }
  const solved = trials.filter(t => t.savedAll);
  const lasting = solved.filter(t => t.keptFamilies);
  const seen = success(trials.filter(t => t.sharedSight));
  const others = success(trials.filter(t => !t.sharedSight));
  deepStrictEqual([trials.length, solved.length, lasting.length], [153, 20, 3]);
  deepStrictEqual([seen.placements, seen.rescued, others.placements, others.rescued], [17, 12, 136, 8]);

  return {
    case: 'The Eighth Animal', seed: start.config.seed, verified: true,
    originalSurvivorsAtTick240: { untouched: untouched.length, bothPatches: both.length },
    allEightAtTick240: success(trials),
    alsoFourHareFamiliesAndBadgerAtTick600: lasting.length,
    ...(spoilers ? {
      patchVisibleToPipAndCloverAtTick120: { yes: seen, no: others },
      rescueSites: solved.map(t => address(t.cell)),
      lastingRescueSites: lasting.map(t => address(t.cell)),
    } : { details: 'Run npm run case:pip -- --spoilers for the clue and solution sites.' }),
  };
}

try {
  const { values } = parseArgs({ options: { spoilers: { type: 'boolean' }, site: { type: 'string' } } });
  if (values.site !== undefined && values.spoilers) throw new Error('Choose either --site or --spoilers.');
  const report = values.site !== undefined ? replay(values.site) : verify(!!values.spoilers);
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
