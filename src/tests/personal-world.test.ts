import { describe, expect, it } from 'vitest';
import { Simulation } from '../engine/Simulation';
import { livingWorldConfig } from '../experiments/livingWorld';
import { emptyWorldView, parsePersonalWorld, personalWorld, trackingIds, type PersonalWorld } from '../experiments/personalWorld';

function fixture() {
  const sim = new Simulation(livingWorldConfig('meadow', 19));
  sim.step(7);
  const cp = sim.checkpoint(), hare = cp.agents.find(a => a.lineageId !== undefined)!;
  const view = { selectedId: hare.id, selectedFamilyId: hare.lineageId!, follow: true,
    journal: { creatures: [{ id: hare.id, name: 'Juniper' }], families: [{ id: hare.lineageId!, name: 'South bank' }] } };
  return personalWorld('Home pond', view, cp);
}
describe('portable personal worlds', () => {
  it('separates identity preferences from checkpoint state and preserves names and follow target', () => {
    const file = fixture(), json = JSON.stringify(file), restored = parsePersonalWorld(json);
    expect(restored).toEqual(file);
    expect(JSON.stringify(restored.checkpoint)).not.toContain('Juniper');
    expect(trackingIds(restored.view)).toEqual({ creatureIds: [file.view.selectedId], familyIds: [file.view.selectedFamilyId] });
    restored.view.journal.creatures[0].name = 'Another name';
    expect(file.view.journal.creatures[0].name).toBe('Juniper');
    const a = Simulation.restore(file.checkpoint), b = Simulation.restore(restored.checkpoint);
    a.step(31); b.step(31);
    expect(b.result('same')).toEqual(a.result('same'));
  });
  it('accepts an empty journal and rejects unsupported files without changing the source', () => {
    const { checkpoint } = fixture();
    const file = personalWorld('Fresh', emptyWorldView(), checkpoint);
    expect(parsePersonalWorld(JSON.stringify(file)).view).toEqual(emptyWorldView());
    const source = JSON.stringify(checkpoint);
    expect(() => parsePersonalWorld(source)).toThrow('Unsupported personal world');
    expect(JSON.stringify(checkpoint)).toBe(source);
  });
  const damage: [string, (p: PersonalWorld) => void][] = [
    ['duplicate bookmark', p => p.view.journal.creatures.push(p.view.journal.creatures[0])],
    ['unknown creature', p => { p.view.selectedId = p.checkpoint.nextAgentId; }],
    ['unknown family', p => { p.view.selectedFamilyId = 900; }],
    ['long name', p => { p.view.journal.creatures[0].name = 'x'.repeat(41); }],
    ['control characters', p => { p.view.journal.creatures[0].name = 'a\nb'; }],
    ['excessive notebook', p => { p.view.journal.creatures = Array.from({ length: 9 }, (_, i) => ({ id: i + 1, name: '' })); }],
    ['follow without selection', p => { p.view.selectedId = null; }],
    ['unexpected field', p => { Object.assign(p.view, { additional: true }); }],
    ['future version', p => { Object.assign(p, { version: 100 }); }],
  ];
  it.each(damage)('rejects %s before adopting an imported world', (_label, change) => {
    const file = fixture();
    change(file);
    expect(() => parsePersonalWorld(JSON.stringify(file))).toThrow();
  });
});
