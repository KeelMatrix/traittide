import { ChallengeSession, verifyChallenge } from '../challenges/Challenge';
import { SimulationClock } from '../engine/SimulationClock';
import type { GeneratedTerrain } from '../engine/Terrain';
import type { ChallengeCommand, ChallengeReply } from './challengeProtocol';

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<ChallengeCommand>) => void) | null;
  postMessage(data: ChallengeReply): void;
};
let session: ChallengeSession | undefined;
let clock: SimulationClock | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let sentTerrain: GeneratedTerrain | undefined, revision = 0, lastTime = 0, lastFrame = 0;

function publish() {
  if (!session || !clock) return;
  const terrain = session.terrain;
  scope.postMessage({ type: 'frame', frame: {
    snapshot: session.snapshot(), progress: session.progress(), paused: clock.paused, speed: clock.speed, revision,
    ...(terrain && terrain !== sentTerrain ? { terrain } : {}),
  } });
  sentTerrain = terrain;
  lastFrame = performance.now();
}
function halt() {
  clock?.setPaused(true);
  clearTimeout(timer);
  timer = undefined;
}
function schedule() {
  if (clock && !clock.paused && timer === undefined) timer = setTimeout(pump, 8);
}
function pump() {
  timer = undefined;
  if (!session || !clock || clock.paused) return;
  try {
    const now = performance.now();
    clock.accumulate(Math.min(.1, (now - lastTime) / 1000));
    lastTime = now;
    while (performance.now() - now < 10 && clock.takeTick()) {
      session.step();
      revision++;
      if (session.progress().status !== 'active') { halt(); break; }
    }
    if (clock.paused || now - lastFrame >= 65) publish();
    schedule();
  } catch (error) {
    halt();
    scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
}
scope.onmessage = ({ data }) => {
  const { requestId } = data;
  try {
    if (data.type === 'verify') {
      scope.postMessage({ type: 'verified', requestId, verification: verifyChallenge(data.evidence) });
      return;
    }
    if (data.type === 'start' || data.type === 'resume') {
      if (session) throw new Error('A measured attempt already owns this worker.');
      session = data.type === 'start' ? new ChallengeSession(data.definition, data.attemptId) : ChallengeSession.resume(data.evidence);
      clock = new SimulationClock(session.definition.start.config.simulation.fixedDeltaTime);
      halt();
      publish();
      scope.postMessage({ type: 'capture', requestId, evidence: session.evidence() });
      return;
    }
    if (!session || !clock) throw new Error('Open a challenge first.');
    switch (data.type) {
      case 'capture':
        scope.postMessage({ type: 'capture', requestId, evidence: session.evidence() });
        return;
      case 'intervene':
        if (!clock.paused) throw new Error('Pause the world before applying an intervention.');
        session.intervene(data.action);
        revision++;
        break;
      case 'step':
        if (!Number.isSafeInteger(data.ticks) || data.ticks < 1 || data.ticks > 3600) throw new Error('Step between 1 and 3,600 ticks.');
        if (session.progress().status !== 'active') throw new Error('This attempt has ended.');
        halt();
        session.step(data.ticks);
        revision++;
        break;
      case 'abandon':
        session.abandon();
        revision++;
        break;
      case 'play':
        if (session.progress().status !== 'active') throw new Error('This attempt has ended.');
        lastTime = performance.now();
        clock.setPaused(false);
        break;
      case 'pause': halt(); break;
      case 'speed': clock.setSpeed(data.speed); break;
      default: throw new Error('Unsupported challenge command.');
    }
    if (session.progress().status !== 'active') halt();
    publish();
    if (data.type === 'intervene' || data.type === 'abandon') {
      scope.postMessage({ type: 'capture', requestId, evidence: session.evidence() });
    } else scope.postMessage({ type: 'ack', requestId });
    schedule();
  } catch (error) {
    scope.postMessage({ type: 'error', requestId, message: error instanceof Error ? error.message : String(error) });
  }
};
