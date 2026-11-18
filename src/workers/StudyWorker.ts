import { StudyRunner, type StudySetup, type StudyReport } from '../experiments/Study';

export type StudyCommand = { id: number; type: 'start'; setup: StudySetup } | { id: number; type: 'cancel' };
export type StudyUpdate = {
  id: number; ticks: number; startIndex: number; runs: StudyReport['runs']; status: StudyReport['status']; error?: string;
};
const scope = globalThis as unknown as {
  onmessage: (event: MessageEvent<StudyCommand>) => void;
  postMessage(message: StudyUpdate): void;
};
let job: { id: number; runner: StudyRunner; sent: number; lastUpdate: number } | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

function publish(active: NonNullable<typeof job>, error?: string) {
  const { runner, sent } = active;
  scope.postMessage({ id: active.id, ticks: runner.doneTicks, startIndex: sent, runs: runner.report.runs.slice(sent),
    status: runner.report.status, error });
  active.sent = runner.report.runs.length;
  active.lastUpdate = performance.now();
}
function stopTimer() {
  clearTimeout(timer);
  timer = undefined;
}
function pump() {
  timer = undefined;
  const active = job;
  if (!active) return;
  try {
    active.runner.advance(16);
    const { report } = active.runner;
    if (report.runs.length !== active.sent || report.status !== 'incomplete' || performance.now() - active.lastUpdate >= 80) publish(active);
    if (report.status === 'incomplete') timer = setTimeout(pump, 0);
    else job = undefined;
  } catch (error) {
    active.runner.stop('error');
    publish(active, error instanceof Error ? error.message : String(error));
    job = undefined;
  }
}
scope.onmessage = ({ data }) => {
  if (data.type === 'cancel') {
    if (job?.id !== data.id) return;
    stopTimer();
    job.runner.stop('cancelled');
    publish(job);
    job = undefined;
    return;
  }
  stopTimer();
  job = undefined;
  try {
    job = { id: data.id, runner: new StudyRunner(data.setup), sent: 0, lastUpdate: performance.now() };
    timer = setTimeout(pump, 0);
  } catch (error) {
    scope.postMessage({ id: data.id, ticks: 0, startIndex: 0, runs: [], status: 'error',
      error: error instanceof Error ? error.message : String(error) });
  }
};
