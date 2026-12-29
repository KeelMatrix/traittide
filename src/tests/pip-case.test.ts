import { describe, expect, it } from 'vitest';
import { Simulation } from '../engine/Simulation';
import { playHollow } from '../experiments/CloverHollow';
import { parsePersonalWorld, personalWorld } from '../experiments/personalWorld';
import { pipSites, runPipCase, type PipFrame } from '../experiments/PipCase';

function pip(frame: PipFrame) {
  return frame.agents.find(a => a.id === 8);
}

describe('The Eighth Animal', () => {
  const original = runPipCase(99);
  const moved = runPipCase(83);

  it('reproduces both Clover Hollow histories, including the untouched world where Pip lives', () => {
    const story = playHollow();
    const wild = runPipCase(null);
    expect(wild.checkpoint).toEqual(story.wild.checkpoint);
    expect(original.checkpoint).toEqual(story.both.checkpoint);
    expect(wild.survivors).toBe(5);
    expect(wild.patchId).toBeNull();
    expect(pip(wild.frames.at(-1)!)?.feedings).toBe(13);
    expect(original.deaths).toEqual([expect.objectContaining({ id: 8, tick: 229, cause: 'starvation' })]);
    expect(original.survivors).toBe(7);
    expect(original.frames.at(-1)!.agents).toHaveLength(8); // One birth is not a rescue.
    expect(original.frames[108].survivors).toBe(8);
    expect(pip(original.frames[109])).toBeUndefined();
    expect(original.frames[109].survivors).toBe(7);
  });

  it('keeps the starting animals identical and distinguishes perception, targets and actual meals', () => {
    expect(moved.frames.map(f => f.tick)).toEqual(Array.from({ length: 121 }, (_, i) => i + 120));
    const positions = (frame: PipFrame) => frame.agents.map(a => [a.id, a.x, a.y, a.angle, a.energy]);
    expect(positions(moved.frames[0])).toEqual(positions(original.frames[0]));
    const targets = original.frames.map(f => pip(f)?.targetId).filter(id => id != null);
    expect(targets.filter((id, i) => i > 0 && id !== targets[i - 1])).toHaveLength(14);
    expect(original.frames.some(f => pip(f)?.feedings)).toBe(false);
    expect(moved.frames.find(f => pip(f)?.visibleFood.includes(moved.patchId!))?.tick).toBe(125);
    expect(moved.frames.find(f => pip(f)?.targetId === moved.patchId)?.tick).toBe(128);
    expect(moved.frames.find(f => pip(f)?.feedings)?.tick).toBe(146);
    expect(pip(moved.frames.at(-1)!)?.feedings).toBe(16);
    expect(moved.frames.at(-1)!.food[0]).not.toBe(moved.checkpoint.food[0]);
    expect(moved.survivors).toBe(8);
    expect(moved.deaths).toHaveLength(0);
  });

  it('offers exactly the legal moves and reads both animals’ senses from the planting boundary', () => {
    const sites = pipSites();
    expect(new Set(sites.map(s => s.cell)).size).toBe(153);
    expect(sites.some(s => [99, 107].includes(s.cell))).toBe(false);
    expect(sites.filter(s => s.pip && s.clover)).toHaveLength(17);
    const east = runPipCase(118);
    expect(east.patchId).toBe(8); // The eastern plant was assigned first.
    for (const run of [moved, east, runPipCase(68)]) {
      const sees = (id: number) => run.frames[0].agents.find(a => a.id === id)!.visibleFood.includes(run.patchId!);
      expect(sites.find(s => s.cell === run.cell)).toEqual({ cell: run.cell, pip: sees(8), clover: sees(6) });
    }
    for (const cell of [2, 107, -1, 160, 3.5, NaN]) expect(() => runPipCase(cell)).toThrow();
  });

  it('adopts at recovery, then independently reproduces the epilogue from the saved checkpoint', () => {
    const thriving = runPipCase(35);
    expect(moved.epilogue).toEqual({ tick: 600, families: [1, 3], badgers: 0, population: 4 });
    expect(thriving.survivors).toBe(8);
    expect(thriving.epilogue).toEqual({ tick: 600, families: [1, 2, 3, 4], badgers: 1, population: 8 });
    for (const run of [original, moved, thriving]) {
      const saved = parsePersonalWorld(JSON.stringify(personalWorld('Clover Hollow', run.view, run.checkpoint)));
      const sim = Simulation.restore(saved.checkpoint);
      expect(sim.tick).toBe(240);
      expect(sim.world.food).toEqual(run.frames.at(-1)!.food);
      expect(sim.agents.map(a => a.id)).toContain(saved.view.selectedId);
      sim.step(360);
      expect(sim.agents.length).toBe(run.epilogue.population);
      expect([...new Set(sim.agents.filter(a => a.species === 'forager').map(a => a.lineageId))].sort())
        .toEqual(run.epilogue.families);
      expect(sim.agents.filter(a => a.species === 'cooperator')).toHaveLength(run.epilogue.badgers);
    }
  });
});
