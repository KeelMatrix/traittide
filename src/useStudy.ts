import { useCallback, useEffect, useRef, useState } from 'react';
import { parseStudy, STUDY_LIMITS, StudyRunner, type StudySetup, type StudyReport } from './experiments/Study';
import { compareStudyEvidence, verificationTicks, type StudyVerification } from './experiments/StudyVerification';
import type { StudyCommand, StudyUpdate } from './workers/StudyWorker';

const STORAGE = 'traittide.study.v1';
interface View {
  report?: StudyReport; running: boolean; cancelling?: boolean; importing?: boolean;
  ticks: number; error?: string; notice?: string;
  origin?: 'imported' | 'computed' | 'stored';
  verification?: { recomputed: StudyReport; ticks: number; comparison?: StudyVerification };
}
interface ActiveStudy {
  worker: Worker;
  id: number;
  cancelTimer?: ReturnType<typeof setTimeout>;
}
function initial(): View {
  try {
    const stored = localStorage.getItem(STORAGE);
    if (stored) {
      const report = parseStudy(stored);
      return { report, origin: 'stored', running: false, ticks: report.runs.length * report.setup.ticks };
    }
  } catch { return { running: false, ticks: 0, error: 'The saved study could not be loaded. Import a report or start a new study.' }; }
  return { running: false, ticks: 0 };
}

export function useStudy() {
  const [view, setView] = useState(initial);
  const active = useRef<ActiveStudy | null>(null);
  const id = useRef(0);
  const selection = useRef(0);
  const invalidateImport = useCallback(() => {
    selection.current++;
    setView(old => old.importing ? { ...old, importing: false } : old);
  }, []);
  useEffect(() => () => {
    selection.current++;
    const job = active.current;
    if (!job) return;
    active.current = null;
    clearTimeout(job.cancelTimer);
    job.worker.terminate();
  }, []);
  useEffect(() => {
    const report = view.report;
    if (!report) return;
    const save = () => {
      try { localStorage.setItem(STORAGE, JSON.stringify(report)); }
      catch { setView(old => ({ ...old, notice: old.notice ?? 'Browser storage is full or unavailable. Export JSON to keep these results.' })); }
    };
    if (!view.running) { save(); return; }
    const checkpoint = setTimeout(save, 750);
    return () => clearTimeout(checkpoint);
  }, [view.report, view.running]);

  function start(setup: StudySetup, expected?: StudyReport) {
    if (active.current) return;
    invalidateImport();
    try {
      if (expected) verificationTicks(expected);
      let report = new StudyRunner(setup).report;
      const worker = new Worker(new URL('./workers/StudyWorker.ts', import.meta.url), { type: 'module' });
      const job: ActiveStudy = { worker, id: ++id.current };
      active.current = job;
      const stop = () => {
        if (active.current !== job) return false;
        active.current = null;
        clearTimeout(job.cancelTimer);
        worker.terminate();
        return true;
      };
      let ticks = 0;
      const update = (running: boolean, error?: string, compare = true) => {
        const recomputed = report;
        const processedTicks = ticks;
        const comparison = expected && !running && compare ? compareStudyEvidence(expected, recomputed) : undefined;
        setView(previous => expected ? {
          ...previous, running, cancelling: running && previous.cancelling, error,
          verification: { recomputed, ticks: processedTicks, comparison },
        } : { report: recomputed, origin: 'computed', running, cancelling: running && previous.cancelling, ticks: processedTicks, error });
      };
      const fail = (error: string) => {
        if (!stop()) return;
        report = { ...report, status: 'error' };
        update(false, error);
      };
      worker.onerror = event => fail(event.message || 'Study worker failed. Start again to retry.');
      worker.onmessageerror = () => fail('Study worker returned an invalid message.');
      worker.onmessage = ({ data }: MessageEvent<StudyUpdate>) => {
        if (active.current !== job || data.id !== job.id || data.startIndex !== report.runs.length) return;
        const runs = [...report.runs, ...data.runs];
        ticks = data.ticks;
        if (data.runs.length || data.status !== report.status) report = { ...report, runs, status: data.status };
        const running = !data.finished;
        if (!running) stop();
        update(running, data.error);
      };
      if (expected) setView(previous => ({ ...previous, running: true, importing: false, error: undefined,
        verification: { recomputed: report, ticks: 0 } }));
      else update(true, undefined, false);
      try { worker.postMessage({ type: 'start', id: job.id, setup: report.setup, verifyRuns: expected?.runs.length } satisfies StudyCommand); }
      catch { fail('Unable to send the study configuration.'); }
    } catch (error) { setView(old => ({ ...old, error: error instanceof Error ? error.message : String(error) })); }
  }
  function cancel() {
    const job = active.current;
    if (!job || job.cancelTimer) return;
    setView(old => ({ ...old, cancelling: true }));
    function terminate() {
      if (active.current !== job) return;
      active.current = null;
      clearTimeout(job!.cancelTimer);
      job!.worker.terminate();
      setView(old => {
        if (old.verification && old.report) {
          const recomputed = { ...old.verification.recomputed, status: 'cancelled' as const };
          return { ...old, running: false, cancelling: false, verification: {
            ...old.verification, recomputed, comparison: compareStudyEvidence(old.report, recomputed),
          } };
        }
        return { ...old, running: false, cancelling: false, report: old.report && { ...old.report, status: 'cancelled' } };
      });
    }
    job.cancelTimer = setTimeout(terminate, 2000);
    try { job.worker.postMessage({ type: 'cancel', id: job.id } satisfies StudyCommand); }
    catch { terminate(); }
  }
  async function importFile(file: Pick<File, 'size' | 'text'>, accepted: (setup: StudySetup) => void) {
    if (active.current) return;
    const selected = ++selection.current;
    setView(old => ({ ...old, importing: true, error: undefined }));
    try {
      if (file.size > STUDY_LIMITS.bytes) throw new Error('Study exceeds the 20 MB import limit.');
      const text = await file.text();
      if (selected !== selection.current || active.current) return;
      const report = parseStudy(text.replace(/^\uFEFF/, ''));
      setView({ report, origin: 'imported', running: false, ticks: report.runs.length * report.setup.ticks });
      accepted(report.setup);
    } catch (error) {
      if (selected !== selection.current || active.current) return;
      setView(old => ({ ...old, importing: false, error: `Study import failed. ${error instanceof Error ? error.message : String(error)}` }));
    }
  }
  return { ...view, start, cancel, importFile, invalidateImport };
}
