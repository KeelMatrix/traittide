import type { ExperimentResult } from '../engine/types';
import { parseExperiment } from './ExperimentRunner';

const KEY = 'traittide.runs.v1';
export function loadRuns(): ExperimentResult[] {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(entries)) return [];
    return entries.slice(-8).flatMap(entry => {
      try {
        const r = parseExperiment(JSON.stringify(entry)).result;
        if (!r || !r.summary || !Array.isArray(r.series) || typeof r.summary.population !== 'number' || !r.summary.counters || !r.summary.species) return [];
        return [r];
      } catch { return []; }
    });
  } catch { return []; }
}
export function storeRuns(runs: ExperimentResult[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(runs.slice(-8))); }
  catch { throw new Error('Browser storage is full or unavailable. Export JSON to keep this run.'); }
}
export function download(name: string, data: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([data], { type })), a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
