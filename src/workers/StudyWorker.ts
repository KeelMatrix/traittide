import { StudyRunner, type StudySetup, type StudyReport } from '../experiments/Study';

export type StudyCommand = { id: number; type: 'start'; setup: StudySetup; verifyRuns?: number } | { id: number; type: 'cancel' };
export type StudyUpdate = {
  id: number; ticks: number; startIndex: number; runs: StudyReport['runs']; status: StudyReport['status']; finished: boolean; error?: string;
};
const scope = globalThis as unknown as {
  onmessage: (event: MessageEvent<StudyCommand>) => void;
  postMessage(message: StudyUpdate): void;
};
let job: { id: number; runner: StudyRunner; sent: number; lastUpdate: number; target: number } | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

function publish(active: NonNullable<typeof job>, finished: boolean, error?: string) {
  const { runner, sent } = active;
  scope.postMessage({ id: active.id, ticks: runner.doneTicks, startIndex: sent, runs: runner.report.runs.slice(sent),
    status: runner.report.status, finished, error });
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
    const { report } = active.runner;
    active.runner.advance(Math.min(16, active.target - active.runner.doneTicks));
    const finished = report.status !== 'incomplete' || active.runner.doneTicks === active.target;
    if (report.runs.length !== active.sent || finished || performance.now() - active.lastUpdate >= 80) publish(active, finished);
    if (!finished) timer = setTimeout(pump, 0);
    else job = undefined;
  } catch (error) {
    active.runner.stop('error');
    publish(active, true, error instanceof Error ? error.message : String(error));
    job = undefined;
  }
}
scope.onmessage = ({ data }) => {
  if (data.type === 'cancel') {
    if (job?.id !== data.id) return;
    stopTimer();
    job.runner.stop('cancelled');
    publish(job, true);
    job = undefined;
    return;
  }
  stopTimer();
  job = undefined;
  try {
    const runner = new StudyRunner(data.setup);
    const target = data.verifyRuns === undefined ? runner.totalTicks : data.verifyRuns * runner.report.setup.ticks;
    if (!Number.isSafeInteger(data.verifyRuns ?? target) || target < runner.report.setup.ticks || target > runner.totalTicks) {
      throw new Error('Invalid number of conditions to verify.');
    }
    job = { id: data.id, runner, target, sent: 0, lastUpdate: performance.now() };
    timer = setTimeout(pump, 0);
  } catch (error) {
    scope.postMessage({ id: data.id, ticks: 0, startIndex: 0, runs: [], status: 'error', finished: true,
      error: error instanceof Error ? error.message : String(error) });
  }
};
