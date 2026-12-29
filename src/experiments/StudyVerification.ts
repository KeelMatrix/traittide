import type { ExperimentResult } from '../engine/types';
import type { StudyReport } from './Study';

export interface EvidenceDifference {
  field: string;
  saved: string;
  recomputed: string;
}
export interface StudyVerification {
  outcome: 'matched' | 'mismatch' | 'incomplete';
  planned: number;
  saved: number;
  checked: number;
  fingerprintsMatched: number;
  differences: EvidenceDifference[];
}
const MAX_DIFFERENCES = 8;
function preview(value: unknown): string {
  if (value === undefined) return 'missing';
  if (Array.isArray(value)) return `array (${value.length} entries)`;
  if (value !== null && typeof value === 'object') return 'object';
  return (JSON.stringify(value) ?? String(value)).slice(0, 120);
}
function scientificRun(run: StudyReport['runs'][number]) {
  const { createdAt: _createdAt, ...result } = run.result;
  return { ...run, result };
}
function reportContext(report: StudyReport) {
  const { runs: _runs, status: _status, ...context } = report;
  return context;
}

function evidenceComparison() {
  const differences: EvidenceDifference[] = [];
  function record(field: string, a: unknown, b: unknown) {
    if (differences.length < MAX_DIFFERENCES) differences.push({ field, saved: preview(a), recomputed: preview(b) });
  }
  function compare(a: unknown, b: unknown, field: string): void {
    if (differences.length >= MAX_DIFFERENCES || a === b) return;
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) record(field + '.length', a.length, b.length);
      for (let i = 0; i < Math.min(a.length, b.length) && differences.length < MAX_DIFFERENCES; i++) compare(a[i], b[i], `${field}[${i}]`);
    } else if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
      const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
      for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
        if (differences.length >= MAX_DIFFERENCES) break;
        compare(Object.hasOwn(x, key) ? x[key] : undefined, Object.hasOwn(y, key) ? y[key] : undefined, `${field}.${key}`);
      }
    } else record(field, a, b);
  }
  return { differences, compare };
}
function replayEvidence(result: ExperimentResult) {
  // A standalone replay depends only on the controllers selected by this configuration.
  const { createdAt: _time, controllerVersions, ...evidence } = result;
  const configured = Object.values(result.config.controllers).map(({ id }) => [id, controllerVersions[id]]);
  return { ...evidence, controllerVersions: Object.fromEntries(configured) };
}
export function compareExperimentEvidence(saved: ExperimentResult, recomputed: ExperimentResult): EvidenceDifference[] {
  const { compare, differences } = evidenceComparison();
  compare(replayEvidence(saved), replayEvidence(recomputed), 'result');
  return differences;
}

/** Compare the saved completed prefix. Array order and numeric measurements are exact.
 * Report status tracks execution, so a completed prefix can be checked even if the original stopped early.
 * The only omitted result field is its creation timestamp.
 */
export function compareStudyEvidence(saved: StudyReport, recomputed: StudyReport): StudyVerification {
  const { differences, compare } = evidenceComparison();
  compare(reportContext(saved), reportContext(recomputed), 'study');
  let fingerprintsMatched = 0;
  const checked = Math.min(saved.runs.length, recomputed.runs.length);
  for (let i = 0; i < checked; i++) {
    const a = saved.runs[i], b = recomputed.runs[i];
    if (a.result.stateHash === b.result.stateHash) fingerprintsMatched++;
    compare(scientificRun(a), scientificRun(b), `runs[${i}]`);
  }
  const outcome = differences.length ? 'mismatch' : checked === 0 || checked < saved.runs.length ? 'incomplete' : 'matched';
  return { outcome, planned: saved.setup.seeds.length * (saved.setup.isogenic ? 3 : 2), saved: saved.runs.length,
    checked, fingerprintsMatched, differences };
}

export function verificationTicks(report: StudyReport): number {
  if (report.runs.length === 0) throw new Error('There are no completed conditions to verify.');
  return report.setup.ticks * report.runs.length;
}
