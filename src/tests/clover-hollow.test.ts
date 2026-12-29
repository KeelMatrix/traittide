import { describe, expect, it } from 'vitest';
import { storyForCreature, storyForFamily } from '../analytics/Chronicle';
import { storyLine, suggestName } from '../components/storyText';
import { Simulation } from '../engine/Simulation';
import { hollowChoices, playHollow, youngsters } from '../experiments/CloverHollow';
import { parseExperiment } from '../experiments/experimentFile';
import { runExperiment } from '../experiments/ExperimentRunner';
import { parsePersonalWorld, personalWorld } from '../experiments/personalWorld';
import { compareExperimentEvidence } from '../experiments/StudyVerification';
import { returnNote } from '../experiments/worldLibrary';

describe('Clover Hollow', () => {
  const story = playHollow();
  it('starts with two actual parent links and reveals the cost to a third young hare', () => {
    const start = story.wild.frames[0];
    expect(start.agents).toHaveLength(8);
    for (const k of youngsters) {
      expect(start.agents.find(a => a.id === k.id)).toMatchObject({ parentId: k.parent, species: k.species });
    }
    expect(start.agents.find(a => a.id === 8)).toMatchObject({ species: 'forager', generation: 1 });
    const outcomes = hollowChoices.map(choice => {
      const { checkpoint, survivors, births } = story[choice];
      const alive = checkpoint.agents.map(a => a.id);
      return [alive.includes(6), alive.includes(7), alive.includes(8), survivors, births];
    });
    expect(outcomes).toEqual([
      [true, false, false, 6, 1], [false, true, false, 6, 1],
      [false, false, true, 5, 1], [true, true, false, 7, 1],
    ]);
  });

  it.each(hollowChoices)('restores and replays the complete %s branch without personal names in results', choice => {
    const { frames, checkpoint, view } = story[choice];
    expect(frames[0].agents).toEqual(story.wild.frames[0].agents);
    expect(frames[0].environment.phase).toBe('scarcity');
    expect(frames.map(f => f.tick)).toEqual(Array.from({ length: 121 }, (_, i) => i + 120));
    expect(checkpoint.environment.phase).toBe('recovery');
    expect(checkpoint.agents).toEqual(frames.at(-1)!.agents);
    const portable = parsePersonalWorld(JSON.stringify(personalWorld('Clover Hollow', view, checkpoint)));
    expect(portable.view).toEqual(view);
    const sim = Simulation.restore(portable.checkpoint);
    const payload = JSON.stringify(sim.result());
    expect(payload).not.toContain('Bramble');
    const saved = parseExperiment(payload).result!;
    const replay = runExperiment(saved.config, saved.ticks, saved.commands);
    expect(compareExperimentEvidence(saved, replay)).toEqual([]);
    const original = new Simulation(checkpoint.initialConfig);
    original.step(120);
    for (const c of checkpoint.commands) if (c.type === 'habitat') original.applyHabitat(c.values);
    original.step(155);
    sim.step(35);
    expect(compareExperimentEvidence(original.result(), sim.result())).toEqual([]);
  });

  it('keeps names in personal milestones and return notes, including a death', () => {
    const { view, checkpoint } = story.west;
    const family = storyForFamily(checkpoint.chronicle!, 3);
    const birth = family.find(f => f.kind === 'birth' && f.agentId === 6)!;
    expect(storyLine(birth, view.journal)).toContain('Fern became a parent to Clover');
    expect(storyLine(family.find(f => f.kind === 'survival')!, view.journal)).toContain('Fern family reached recovery with 2');
    expect(returnNote(checkpoint, view)).toMatch(/Clover .* energy .*120 ticks to growth/);
    const bramble = storyForCreature(checkpoint.chronicle!, 7).find(f => f.kind === 'death')!;
    expect(storyLine(bramble, view.journal)).toContain('Bramble ran out of energy');
    expect(returnNote(checkpoint, { ...view, selectedId: 7 })).toContain('Bramble died of starvation');
    expect(returnNote(checkpoint, { ...view, selectedId: null, selectedFamilyId: 3 })).toContain('Fern family · 2 living');
  });

  it('suggests repeatable unused names without changing the journal', () => {
    const journal = { creatures: [{ id: 2, name: 'Aster' }], families: [] };
    const name = suggestName(1, 16, '', journal);
    expect(name).toBe('Brook');
    expect(suggestName(1, 16, name, journal)).not.toBe(name);
    expect(journal.creatures).toEqual([{ id: 2, name: 'Aster' }]);
  });
});
