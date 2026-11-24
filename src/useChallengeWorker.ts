import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ChallengeDefinition, ChallengeEvidence } from './challenges/Challenge';
import type { ChallengeAction, ChallengeFrame, ChallengeReply, ChallengeRequest } from './workers/challengeProtocol';

class WorkerPort {
  private sequence = 0;
  private pending = new Map<number, (reply: ChallengeReply | Error) => void>();
  private closed = false;
  private readonly fail: (reason: string) => void;
  private worker = new Worker(new URL('./workers/ChallengeWorker.ts', import.meta.url), { type: 'module' });

  constructor(frame: (value: ChallengeFrame) => void, fatal: (reason: string) => void) {
    const fail = this.fail = (reason: string) => { this.close(reason); fatal(reason); };
    this.worker.onerror = event => fail(event.message || 'Challenge worker failed.');
    this.worker.onmessageerror = () => fail('Unreadable challenge worker response.');
    this.worker.onmessage = ({ data }: MessageEvent<ChallengeReply>) => {
      if (this.closed) return;
      if (data.type === 'frame') frame(data.frame);
      else if (data.type === 'error' && data.requestId === undefined) fail(data.message);
      else if (data.requestId !== undefined) this.pending.get(data.requestId)?.(data.type === 'error' ? new Error(data.message) : data);
    };
  }
  request(command: ChallengeRequest): Promise<ChallengeReply> {
    if (this.closed) return Promise.reject(new Error('Challenge worker is unavailable.'));
    if (this.pending.size >= 8) return Promise.reject(new Error('Wait for the current challenge action.'));
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const finish = (answer: ChallengeReply | Error) => {
        this.pending.delete(id); clearTimeout(timer);
        if (answer instanceof Error) reject(answer); else resolve(answer);
      };
      const timer = setTimeout(() => this.fail('Challenge request timed out.'), 60000);
      this.pending.set(id, finish);
      try { this.worker.postMessage({ ...command, requestId: id }); }
      catch { finish(new Error('Could not send the challenge request.')); }
    });
  }
  close(reason = 'Challenge operation superseded.') {
    if (this.closed) return;
    this.closed = true;
    this.worker.onmessage = this.worker.onmessageerror = this.worker.onerror = null;
    this.worker.terminate();
    for (const finish of this.pending.values()) finish(new Error(reason));
  }
}

const idle = () => ({
  snapshot: null as ChallengeFrame['snapshot'] | null, terrain: null as NonNullable<ChallengeFrame['terrain']> | null,
  attemptId: null as string | null, commands: [] as ChallengeEvidence['commands'],
  progress: null as ChallengeFrame['progress'] | null, paused: true, speed: 1, revision: 0, failed: false, error: null as string | null,
});

export class ChallengeBridge {
  private state = idle();
  private listeners = new Set<() => void>();
  private current?: WorkerPort;
  private opening?: WorkerPort;
  private generation = 0;
  private verifier?: WorkerPort;
  private fallback?: ChallengeEvidence;
  get = () => this.state;
  subscribe = (notify: () => void) => { this.listeners.add(notify); return () => { this.listeners.delete(notify); }; };
  private update(fields: Partial<ReturnType<typeof idle>>) {
    this.state = { ...this.state, ...fields };
    this.listeners.forEach(notify => notify());
  }
  private async open(command: Extract<ChallengeRequest, { type: 'start' | 'resume' }> | { type: 'resume'; evidence: ChallengeEvidence }) {
    const generation = ++this.generation;
    this.opening?.close();
    // Leave the previous valid attempt intact until the candidate publishes its validated state.
    if (this.current && !this.state.paused) await this.pause();
    if (generation !== this.generation) throw new Error('Challenge opening superseded.');
    let first: ChallengeFrame | undefined;
    const port = new WorkerPort(frame => {
      if (port === this.current) this.update({ ...frame, terrain: frame.terrain ?? this.state.terrain });
      else first = frame;
    }, reason => {
      if (port === this.current) this.update({ failed: true, paused: true, error: reason + ' The last captured attempt is available for export.' });
    });
    this.opening = port;
    try {
      const reply = await port.request(command);
      if (port !== this.opening || !first?.terrain || reply.type !== 'capture') throw new Error('Challenge opening was superseded or incomplete.');
      this.current?.close(); this.current = port; this.fallback = reply.evidence;
      this.update({ ...first, terrain: first.terrain, attemptId: reply.evidence.attemptId, commands: reply.evidence.commands, failed: false, error: null });
    } catch (reason) {
      port.close(); throw reason;
    } finally { if (this.opening === port) this.opening = undefined; }
  }
  start = (definition: ChallengeDefinition) => this.open({ type: 'start', definition, attemptId: crypto.randomUUID() });
  resume = (evidence: ChallengeEvidence) => this.open({ type: 'resume', evidence });
  private async action(command: ChallengeRequest) {
    if (!this.current || this.state.failed) throw new Error('Open an available challenge attempt.');
    const port = this.current;
    const reply = await port.request(command);
    if (port !== this.current) throw new Error('Attempt changed during action.');
    if (reply.type === 'capture') {
      this.fallback = reply.evidence;
      this.update({ commands: reply.evidence.commands });
      return;
    }
    if (reply.type !== 'ack') throw new Error('Unexpected challenge acknowledgement.');
  }
  play = () => this.action({ type: 'play' });
  pause = () => this.action({ type: 'pause' });
  step = (ticks = 1) => this.action({ type: 'step', ticks });
  setSpeed = (speed: number) => this.action({ type: 'speed', speed });
  intervene = (action: ChallengeAction) => this.action({ type: 'intervene', action });
  abandon = () => this.action({ type: 'abandon' });
  capture = async () => {
    if (this.state.failed && this.fallback) return this.fallback;
    const port = this.current;
    if (!port) throw new Error('Open a challenge before capturing it.');
    const reply = await port.request({ type: 'capture' });
    if (port !== this.current || reply.type !== 'capture') throw new Error('Attempt changed during capture.');
    this.fallback = reply.evidence;
    return reply.evidence;
  };
  verify = async (evidence: ChallengeEvidence) => {
    this.verifier?.close();
    const port = new WorkerPort(() => {}, () => {});
    this.verifier = port;
    try {
      const reply = await port.request({ type: 'verify', evidence });
      if (port !== this.verifier || reply.type !== 'verified') throw new Error('Verification superseded.');
      return reply.verification;
    } finally {
      port.close();
      if (port === this.verifier) this.verifier = undefined;
    }
  };
  close = () => {
    this.generation++;
    this.verifier?.close(); this.opening?.close(); this.current?.close();
    this.current = this.opening = this.verifier = undefined;
    this.fallback = undefined;
    this.update(idle());
  };
}

export function useChallengeWorker() {
  const [bridge] = useState(() => new ChallengeBridge());
  const state = useSyncExternalStore(bridge.subscribe, bridge.get);
  useEffect(() => {
    const suspend = () => { if (!bridge.get().paused) void bridge.pause().catch(() => {}); };
    const visibility = () => { if (document.hidden) suspend(); };
    document.addEventListener('visibilitychange', visibility); window.addEventListener('pagehide', suspend);
    return () => { document.removeEventListener('visibilitychange', visibility); window.removeEventListener('pagehide', suspend); bridge.close(); };
  }, [bridge]);
  return { ...state, start: bridge.start, resume: bridge.resume, capture: bridge.capture, verify: bridge.verify,
    play: bridge.play, pause: bridge.pause, step: bridge.step, setSpeed: bridge.setSpeed,
    intervene: bridge.intervene, abandon: bridge.abandon, close: bridge.close };
}
