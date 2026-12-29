import { expect, it } from 'vitest';
import { parseNaturalSelectionArgs } from '../../scripts/natural-selection';
import { aggregateStudy, completedStudyPairs, parseStudy, studyCSV, StudyRunner, studyValues, type StudySetup } from '../experiments/Study';
import { compareStudyEvidence, verificationTicks } from '../experiments/StudyVerification';
import { hereditaryObservations, retainedEvidence } from '../experiments/StudyEvidence';

const mutationSetup = () => parseNaturalSelectionArgs(['--scenario', 'cooperation', '--seeds', '42',
  '--ticks', '900', '--population', '30', '--sample-interval', '60', '--stdout']).study!;

function run(setup: StudySetup, chunk: number, limit?: number) {
  const runner = new StudyRunner(setup);
  const target = limit ?? runner.totalTicks;
  while (runner.doneTicks < target) runner.advance(Math.min(chunk, target - runner.doneTicks));
  return runner.report;
}

it('reproduces real inheritance and mutation with different chunk sizes', () => {
  const setup = mutationSetup();
  const first = run(setup, 7), second = run(setup, 111);
  const genes = first.runs[0].result.genetics!.final;
  expect(genes.heritableBirths).toBe(15);
  expect(genes.mutatedOffspring).toBe(9);
  expect(genes.maxGeneration).toBe(2);
  expect(first.runs[1].result.genetics!.final.mutatedOffspring).toBe(0);
  expect(compareStudyEvidence(first, second)).toMatchObject({ outcome: 'matched', checked: 2, fingerprintsMatched: 2, differences: [] });
  expect(first.runs.map(row => row.result.stateHash)).toEqual(['227b8f04', 'a3a7cd44']);
});

it('reports edited final measurements and sampled history despite matching fingerprints', () => {
  const authentic = run(mutationSetup(), 64);
  const edited = structuredClone(authentic);
  edited.runs[0].result.summary.averageEnergy += 1;
  edited.runs[1].result.series[1].averageEnergy += 1;
  edited.runs[0].result.createdAt = '2020-01-01T00:00:00.000Z';
  const imported = parseStudy(JSON.stringify({ ...edited, verified: true }));
  expect(imported).not.toHaveProperty('verified');
  expect(compareStudyEvidence(imported, authentic)).toMatchObject({
    outcome: 'mismatch', checked: 2, fingerprintsMatched: 2,
    differences: [{ field: 'runs[0].result.summary.averageEnergy' }, { field: 'runs[1].result.series[1].averageEnergy' }],
  });
  expect(imported).toEqual(edited);
});

it('replays only the saved prefix and keeps unfinished pairs separate', () => {
  const setup = mutationSetup(), runner = new StudyRunner(setup);
  runner.advance(903);
  runner.stop('cancelled');
  const saved = parseStudy(JSON.stringify(runner.report));
  expect(verificationTicks(saved)).toBe(900);
  const recomputed = run(setup, 37, verificationTicks(saved));
  expect(recomputed.status).toBe('incomplete');
  expect(completedStudyPairs(saved)).toEqual([]);
  expect(compareStudyEvidence(saved, recomputed)).toMatchObject({
    outcome: 'matched', checked: 1, saved: 1, planned: 2, fingerprintsMatched: 1,
  });
  expect(compareStudyEvidence(saved, run(setup, 16, 16))).toMatchObject({ outcome: 'incomplete', checked: 0 });
});

it('uses recorded endpoints and distinguishes extinction and absent founders', () => {
  const setup = mutationSetup();
  setup.ticks = 360;
  setup.config.simulation.historyLimit = 2;
  setup.config.agents.metabolism = 10;
  setup.config.resources.count = 0;
  const [extinct] = run(setup, 100).runs;
  const genetics = extinct.result.genetics!;
  expect(genetics.initial.population).toBeGreaterThan(0);
  expect(genetics.final.population).toBe(0);
  expect(hereditaryObservations(genetics)).toContain('The hereditary population became extinct.');
  expect(hereditaryObservations(genetics)[0]).toMatch(/no opportunity/);
  expect(studyValues(extinct)).toMatchObject({ extinction: 1, diversity: null });
  expect(retainedEvidence(genetics).map(sample => sample.tick)).toEqual([0, 300, 360]);
  expect(genetics.history.map(sample => sample.tick)).toEqual([300, 360]);
  setup.config.agents.cooperativeRatio = 1;
  const absent = run(setup, 120);
  const noFounders = absent.runs[0].result.genetics!;
  expect(noFounders.initial.population).toBe(0);
  expect(hereditaryObservations(noFounders)).toContain('No heritable founders were present.');
  expect(hereditaryObservations(noFounders)).not.toContain('The hereditary population became extinct.');
  expect(studyValues(absent.runs[0])).toMatchObject({ foragers: 0, extinction: null, diversity: null });
  const aggregate = aggregateStudy(absent);
  expect(aggregate.matched).toBe(1);
  expect(aggregate.metrics.find(metric => metric.key === 'extinction')).toMatchObject({ count: 0, excluded: 1, mean: null });
  const [header, enabled, disabled] = studyCSV(absent).split('\n').map(line => line.split(','));
  const extinction = header.indexOf('extinction');
  expect([enabled[extinction], disabled[extinction]]).toEqual(['', '']);
});
