import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LivingWorld } from '../components/LivingWorlds';
import { SeasonalConditions } from '../components/SeasonalConditions';
import { knownAncestry } from '../components/CreatureStories';
import { Simulation } from '../engine/Simulation';
import { environmentAtTick, localRegeneration, regionAt } from '../engine/Environment';
import { livingWorldConfig } from '../experiments/livingWorld';
import { emptyWorldView } from '../experiments/personalWorld';
import type { SimulationSnapshot } from '../engine/types';
import { flankMark } from '../rendering/CreatureArt';

const noop = () => {};
function observe(sim: Simulation, creatureId: number, familyId: number) {
  const view = emptyWorldView();
  view.journal.creatures.push({ id: creatureId, name: 'Juniper' });
  view.journal.families.push({ id: familyId, name: 'Thistle' });
  return renderToStaticMarkup(<LivingWorld snapshot={sim.snapshot()} terrain={sim.world.terrain!}
    status={{ paused: true, speed: 1, tps: 0, tickMs: 0, batchRemaining: 0, batchTarget: 0 }}
    selectedId={creatureId} onSelect={noop} selectedFamilyId={familyId} onSelectFamily={noop} journal={view.journal} onJournalChange={noop}
    follow={true} onFollow={noop} onChoose={noop} onRestart={noop} onExport={noop} library={null} worldName="Grove"
    draftName="Grove" onNameChange={noop} dirty={false} saving={false} onSave={noop} onExportWorld={noop}/>);
}

describe('observing a personal world', () => {
  it('keeps the named individual and documented cause after its family dies', () => {
    const sim = new Simulation(livingWorldConfig('meadow', 21));
    const hare = sim.agents.find(a => a.lineageId !== undefined)!;
    sim.trackStories([hare.id], [hare.lineageId!]);
    const before = sim.stateHash();
    const live = observe(sim, hare.id, hare.lineageId!);
    expect(live).toContain('Juniper #' + hare.id);
    expect(live).toContain('Thistle #' + hare.lineageId);
    expect(live).toContain('Stop following');
    expect(live).toContain('Inspect family member');
    expect(live).toContain(flankMark(hare.id).name + ' flank');
    expect(sim.stateHash()).toBe(before);
    hare.age = sim.config.agents.maxAge + 10000;
    sim.step();
    const dead = observe(sim, hare.id, hare.lineageId!);
    expect(dead).toContain('Juniper #' + hare.id);
    expect(dead).toContain('Died of old age at tick 1.');
    expect(dead).toContain('Last member died at tick 1.');
    expect(dead).toContain('No living family members to follow.');
    expect(dead).not.toContain('Stop following');
    expect(dead).not.toContain('Inspect family member');
  });

  it('stops at an unavailable parent and follows single-parent records when available', () => {
    const sim = new Simulation(livingWorldConfig('wetlands', 8));
    const member = sim.agents[0];
    expect(knownAncestry({ id: 223, parentId: 222 }, [], [])).toEqual({ ids: [223, 222], missing: true, longer: false });
    expect(knownAncestry({ id: 223, parentId: member.id }, [], sim.snapshot().chronicle!.recent)).toEqual({
      ids: [223, member.id], missing: false, longer: false,
    });
  });

  it('reports effective growth and actual reserves from the inspected quadrant through the dry peak', () => {
    const sim = new Simulation(livingWorldConfig('drylands', 6)), terrain = sim.world.terrain!;
    const snapshot = sim.snapshot();
    snapshot.tick = 150;
    snapshot.environment = environmentAtTick(sim.config, snapshot.tick);
    const region = snapshot.environment.dryRegion!;
    const food = snapshot.food.find(f => regionAt(f, terrain.width, terrain.height) === region)!;
    expect(food).toBeDefined();
    const creature = { ...snapshot.agents[0], x: food.x, y: food.y };
    const render = (view: SimulationSnapshot) => renderToStaticMarkup(<SeasonalConditions snapshot={view} terrain={terrain} creature={creature}/>);
    const markup = render(snapshot);
    expect(markup).toContain('dry spell · peak');
    expect(markup).toContain('Food site #' + food.id);
    const rate = localRegeneration(sim.config, terrain, snapshot.environment, food);
    expect(markup).toContain(rate.effective.toFixed(2) + ' energy/s');
    expect(render({ ...snapshot, food: [] })).toContain('No food plants in this region.');
    const steady = environmentAtTick(livingWorldConfig('drylands', 6, 'constant'), 150);
    expect(render({ ...snapshot, environment: steady })).toContain('Constant conditions');
  });
});
