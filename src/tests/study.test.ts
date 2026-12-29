import { afterEach, expect, it, vi } from 'vitest';
import { presetConfig } from '../experiments/config';
import { aggregateStudy, parseStudy, parseStudySeeds, serializeStudy, STUDY_LIMITS, studyCSV, StudyRunner, type StudySetup } from '../experiments/Study';
import { DEFAULT_GENETICS_PARAMETERS } from '../evolution/HereditaryGenetics';
import type { StudyCommand, StudyUpdate } from '../workers/StudyWorker';

function setup(): StudySetup {
  const config = presetConfig('cooperation');
  config.agents.population = 12;
  config.simulation.historyLimit = 8;
  config.controllers.forager = { id: 'heritable-forager', parameters: { ...DEFAULT_GENETICS_PARAMETERS } };
  return { config, seeds: [4, 5, 6], ticks: 35, isogenic: true };
}
function finished(chunk: number) {
  const runner = new StudyRunner(setup());
  while (runner.report.status === 'incomplete') runner.advance(chunk);
  return runner.report;
}
it('reproduces complete results across chunk sizes and validates round-trip exports', () => {
  const a = finished(1), b = finished(97);
  const comparable = (report: typeof a) => ({ ...report, runs: report.runs.map(row => ({
    ...row, result: { ...row.result, createdAt: '' },
  })) });
  expect(comparable(a)).toEqual(comparable(b));
  expect(parseStudy(JSON.stringify(a))).toEqual(a);
  expect(a.runs[0].founderGenomeHash).toBe(a.runs[1].founderGenomeHash);
  expect(a.runs[0].initialEnvironmentHash).toBe(a.runs[2].initialEnvironmentHash);
});
it('fits compact study exports to the UTF-8 import budget and warns without truncating larger evidence', () => {
  const input = setup();
  input.config.name = '潮汐';
  const runner = new StudyRunner(input);
  runner.advance(35);
  runner.stop('cancelled');
  const report = runner.report;
  const original = STUDY_LIMITS.bytes;
  try {
    // Exercise the byte boundary without a 20 MB fixture or a long simulation.
    STUDY_LIMITS.bytes = Buffer.byteLength(JSON.stringify(report) + '\n');
    expect(() => parseStudy(JSON.stringify(report, null, 2))).toThrow('import limit');
    const { json, warning } = serializeStudy(report);
    expect(warning).toBeUndefined();
    expect(parseStudy(json)).toEqual(report);
    STUDY_LIMITS.bytes--;
    expect(json.length).toBeLessThan(STUDY_LIMITS.bytes);
    expect(serializeStudy(report)).toEqual({ json, warning: expect.stringContaining('import limit') });
    expect(() => parseStudy(json)).toThrow('import limit');
  } finally { STUDY_LIMITS.bytes = original; }
});
it('uses matched paired differences and excludes undefined diversity and unfinished runs', () => {
  const report = finished(35);
  const populations = [11, 8, 12, 10, 11, 12, 15, 4, 14];
  report.runs.forEach((run, index) => { run.result.summary.population = populations[index]; });
  report.runs[0].result.genetics!.final.population = 0;
  report.runs[4].result.genetics!.final.diversity = 0.1;
  report.runs[3].result.genetics!.final.diversity = 0.2;
  report.runs[7].founderGenomeHash = '00000000';
  const summary = aggregateStudy(report);
  expect(summary).toMatchObject({ matched: 2, excluded: 1 });
  expect(summary.metrics.find(x => x.key === 'population')).toEqual({
    key: 'population', count: 2, excluded: 1, differences: [{ seed: 4, value: 3 }, { seed: 5, value: -1 }],
    mean: 1, sd: Math.sqrt(8),
  });
  expect(summary.metrics.find(x => x.key === 'extinction')!.differences[0]).toEqual({ seed: 4, value: 1 });
  expect(summary.metrics.find(x => x.key === 'diversity')).toMatchObject({ count: 1, excluded: 2, mean: 0.1, sd: null });
  report.runs = report.runs.slice(0, 1);
  report.status = 'cancelled';
  expect(aggregateStudy(report).metrics.every(x => x.count === 0 && x.mean === null && x.sd === null)).toBe(true);
  expect(studyCSV(report)).toContain('4,mutation-disabled,cancelled,,,,');
});
it('validates seeds, work, report versions, statuses, matching hashes and run consistency', () => {
  expect(parseStudySeeds('0, 4294967295')).toEqual([0, 4294967295]);
  for (const input of ['01,1', '0,', '-1', '4294967296', '1e3']) expect(() => parseStudySeeds(input)).toThrow();
  expect(() => new StudyRunner({ ...setup(), ticks: 18_000 })).toThrow('exceeds');
  const good = finished(80);
  for (const invalid of [
    { ...good, version: 3 }, { ...good, runs: [] }, { ...good, status: 'cancelled' },
    { ...good, runs: [{ ...good.runs[0], founderGenomeHash: '00000000' }, ...good.runs.slice(1)] },
    { ...good, runs: [{ ...good.runs[0], result: { ...good.runs[0].result, summary: { ...good.runs[0].result.summary, population: -1 } } }, ...good.runs.slice(1)] },
  ]) expect(() => parseStudy(JSON.stringify(invalid))).toThrow();
  expect(parseStudy(JSON.stringify({ ...good, aggregate: { matched: 500 } }))).toEqual(good);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
it('cancels at a chunk boundary, retains completed runs, and starts a clean replacement job', async () => {
  vi.useFakeTimers();
  const updates: StudyUpdate[] = [];
  vi.stubGlobal('onmessage', null);
  vi.stubGlobal('postMessage', (data: StudyUpdate) => updates.push(structuredClone(data)));
  await import('../workers/StudyWorker');
  const send = (data: StudyCommand) => (globalThis as unknown as {
    onmessage: (event: { data: StudyCommand }) => void;
  }).onmessage({ data });
  send({ type: 'start', id: 1, setup: setup() });
  vi.advanceTimersByTime(2);
  send({ type: 'cancel', id: 1 });
  expect(updates.at(-1)).toMatchObject({ id: 1, ticks: 48, startIndex: 1, status: 'cancelled', runs: [] });
  expect(updates.flatMap(x => x.runs)).toHaveLength(1);
  expect(vi.getTimerCount()).toBe(0);
  send({ type: 'start', id: 2, setup: setup() });
  send({ type: 'cancel', id: 1 });
  vi.runAllTimers();
  expect(updates.at(-1)).toMatchObject({ id: 2, ticks: 315, status: 'completed' });
  expect(updates.filter(x => x.id === 2).flatMap(x => x.runs)).toHaveLength(9);
  expect(vi.getTimerCount()).toBe(0);
});
