import { narrateFact, type StoryFact } from '../analytics/Chronicle';
import type { WorldJournal } from '../experiments/personalWorld';

const suggestions = ['Aster', 'Brook', 'Cedar', 'Dew', 'Elm', 'Finch', 'Ginger', 'Hazel', 'Ivy', 'Juniper',
  'Kite', 'Lark', 'Maple', 'Nutmeg', 'Oak', 'Pebble', 'Quill', 'Rowan', 'Sorrel', 'Thistle', 'Willow', 'Yarrow', 'Zinnia'];

/** Offering names must never advance either simulation stream. */
export function suggestName(id: number, seed: number, current: string, journal: WorldJournal) {
  const taken = new Set(journal.creatures.map(b => b.name.toLowerCase()));
  const index = suggestions.findIndex(s => s.toLowerCase() === current.trim().toLowerCase());
  const start = index === -1 ? (seed + id * 7) % suggestions.length : index + 1;
  for (let i = 0; i < suggestions.length; i++) {
    const name = suggestions[(start + i) % suggestions.length];
    if (!taken.has(name.toLowerCase())) return name;
  }
  return '';
}

export const creatureName = (journal: WorldJournal, id: number) =>
  journal.creatures.find(row => row.id === id)?.name || 'Creature #' + id;
export const familyName = (journal: WorldJournal, id: number) => {
  const name = journal.families.find(row => row.id === id)?.name;
  return name ? 'The ' + name + ' family' : 'Family #' + id;
};

/** Keep personal narration separate from exported, numeric evidence. */
export function storyLine(f: StoryFact, journal: WorldJournal): string {
  const who = 'agentId' in f ? creatureName(journal, f.agentId) : '';
  switch (f.kind) {
    case 'birth': return f.parentId === null ? who + ' was born.' :
      creatureName(journal, f.parentId) + ' became a parent to ' + who + '.';
    case 'death': return who + (f.cause === 'starvation' ? ' ran out of energy and starved.' :
      f.cause === 'predation' ? ' was killed by a hunter.' : ' died of old age.');
    case 'extinction': return familyName(journal, f.lineageId) + ' lost its last living member.';
    case 'survival': return familyName(journal, f.lineageId) + ' reached recovery with ' + f.after +
      ' living. At the start of scarcity there were ' + f.before + '.';
    case 'feeding': return f.count === 1 ? who + ' ate for the first time.' : who + ' reached ' + f.count + ' feeding interactions.';
    case 'sharing': return f.count === 1 ? who + ' shared energy for the first time.' : who + ' shared energy ' + f.count + ' times.';
    case 'founder': return who + ' was here when the world began.';
    case 'introduced': return who + ' joined the world through a habitat edit.';
    default: return narrateFact(f);
  }
}
