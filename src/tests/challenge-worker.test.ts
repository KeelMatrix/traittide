import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ChallengeSession } from '../challenges/Challenge';
import { createScenario } from '../challenges/scenarios';
import type { ChallengeCommand, ChallengeReply } from '../workers/challengeProtocol';
import { ChallengeBridge } from '../useChallengeWorker';

const definition = createScenario('meadow-refuge');
const initial = new ChallengeSession(definition, 'original');

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('schedules only active ticks and keeps playback and unsupported shortcuts outside the measured state', async () => {
  const replies: ChallengeReply[] = [];
  vi.stubGlobal('postMessage', (message: ChallengeReply) => replies.push(message));
  vi.stubGlobal('onmessage', null);
  vi.resetModules();
  await import('../workers/ChallengeWorker');
  let sequence = 0;
  const send = (cmd: object) => {
    (globalThis as unknown as { onmessage(ev: {data: ChallengeCommand}): void }).onmessage({ data: { ...cmd, requestId: ++sequence } as ChallengeCommand });
    return replies.at(-1);
  };
  send({ type: 'start', definition, attemptId:'clock' });
  for (const type of ['reset','init','batch','environment','undo','redo','edit']) expect(send({ type })?.type).toBe('error');
  const unchanged = send({ type:'capture' });
  expect(unchanged?.type === 'capture' && unchanged.evidence.checkpoint).toEqual(initial.evidence().checkpoint);
  expect(vi.getTimerCount()).toBe(0);
  send({ type:'speed',speed:5 });
  send({ type:'play' });
  expect(send({ type:'intervene', action:{tool:'plant',cells:[0]} })).toMatchObject({type:'error', message:'Pause the world before applying an intervention.'});
  vi.advanceTimersByTime(120);
  send({ type:'pause' });
  const pause = send({type:'capture'});
  expect(pause?.type).toBe('capture');
  if (pause?.type !== 'capture') throw new Error('Missing capture');
  const expected = new ChallengeSession(definition,'clock');
  expect(pause.evidence.progress.elapsed).toBeGreaterThan(0);
  expected.step(pause.evidence.progress.elapsed);
  expect(pause.evidence).toEqual(expected.evidence());
  const count = replies.length;
  vi.advanceTimersByTime(60000);
  expect(replies).toHaveLength(count);
  send({ type:'play' });
  vi.advanceTimersByTime(9000);
  expected.step(definition.duration);
  const result = send({type:'capture'});
  expect(result?.type === 'capture' && result.evidence).toEqual(expected.evidence());
  expect(vi.getTimerCount()).toBe(0);
  expect(replies.filter(r => r.type === 'frame' && r.frame.terrain)).toHaveLength(1);
});

class Port {
  static all: Port[] = [];
  onmessage: ((e: {data: ChallengeReply}) => void) | null = null;
  onerror: ((e: {message:string}) => void) | null = null;
  commands: ChallengeCommand[] = [];
  constructor() { Port.all.push(this); }
  postMessage(command: ChallengeCommand) { this.commands.push(command); }
  terminate = vi.fn();
  answer(reply: ChallengeReply) { this.onmessage?.({data:reply}); }
  ready() {
    this.answer({type:'frame',frame:{snapshot:initial.snapshot(),progress:initial.progress(),paused:true,speed:1,revision:0,terrain:initial.terrain}});
    this.answer({type:'capture',requestId:this.commands[0].requestId,evidence:initial.evidence()});
  }
}
it('preserves the active attempt on invalid or superseded opens and keeps the last coherent capture after a crash', async () => {
  Port.all = [];
  vi.stubGlobal('Worker',Port);
  const bridge = new ChallengeBridge();
  const started = bridge.resume(initial.evidence());
  const first = Port.all[0]; first.ready(); await started;
  const rejected = expect(bridge.resume(initial.evidence())).rejects.toThrow('unsupported');
  const bad = Port.all[1]; bad.answer({type:'error',requestId:1,message:'unsupported'}); await rejected;
  expect(first.terminate).not.toHaveBeenCalled();
  const stale = expect(bridge.resume(initial.evidence())).rejects.toThrow('superseded');
  const late = Port.all[2].onmessage!;
  const next = bridge.resume(initial.evidence()); Port.all[3].ready();
  await Promise.all([stale,next]);
  late({data:{type:'error',message:'obsolete'}});
  expect(bridge.get().failed).toBe(false);
  const pending = expect(bridge.step()).rejects.toThrow('crash');
  Port.all[3].onerror!({message:'crash'});
  await pending;
  expect(bridge.get()).toMatchObject({failed:true,paused:true});
  expect(await bridge.capture()).toEqual(initial.evidence());
  bridge.close(); expect(vi.getTimerCount()).toBe(0);
});
