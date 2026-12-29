import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Eye, MoveRight, Pause, Play, Rewind, RotateCcw, SkipForward, Sprout } from 'lucide-react';
import type { PipRun } from '../experiments/PipCase';
import { cellAt } from '../engine/Terrain';
import type { PipOpening, PipReply } from '../workers/PipWorker';
import { PipMap, PipPlanner } from './PipPlanner';
import { address } from '../experiments/pipAddress';
import { creatureName } from './storyText';
import { CreaturePortrait } from './WorldPortrait';
import './pip.css';

interface Props {
  onAdopt(checkpoint: PipRun['checkpoint'], view: PipRun['view']): void;
  onExit(): void;
  busy: boolean;
}

interface Entry { cell: number; survivors: number }
interface Request { input: 'open' | number }

export default function PipMystery({ onAdopt, onExit, busy }: Props) {
  const [opening, setOpening] = useState<PipOpening>();
  const [attempt, setAttempt] = useState<PipRun>();
  const [untouched, setUntouched] = useState(false);
  const [history, setHistory] = useState<Entry[]>([]);
  const [planning, plan] = useState(false);
  const [bookmark, setBookmark] = useState<number>();
  const [request, send] = useState<Request | null>({ input: 'open' });
  const [error, setError] = useState('');
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, [planning]);

  // Each request owns one worker. Closing a case or cancelling an attempt
  // stops the simulation and prevents its reply from replacing a later run.
  useEffect(() => {
    if (!request) return;
    let closed = false;
    let worker: Worker | undefined;
    const timeout = setTimeout(() => finish({ error: 'The meadow took too long to respond.' }), 15000);
    function stop() {
      closed = true;
      clearTimeout(timeout);
      worker?.terminate();
    }
    function finish(reply: PipReply) {
      if (closed) return;
      stop();
      if ('error' in reply) { setError(reply.error); return; }
      if ('attempt' in reply) {
        const { attempt } = reply;
        setAttempt(attempt);
        setUntouched(false);
        setBookmark(undefined);
        const cell = attempt.cell!;
        setHistory(prev => [{ cell, survivors: attempt.survivors }, ...prev.filter(item => item.cell !== cell)]);
        plan(false);
      } else setOpening(reply);
      send(null);
    }
    try {
      worker = new Worker(new URL('../workers/PipWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<PipReply>) => finish(e.data);
      worker.onerror = e => { e.preventDefault(); finish({ error: 'The meadow simulation stopped.' }); };
      worker.onmessageerror = () => finish({ error: 'Could not read this run.' });
      worker.postMessage(request.input);
    } catch {
      finish({ error: 'Could not start the meadow simulation.' });
    }
    return stop;
  }, [request]);

  return <main className="lw-page pip-case">
    <div className="lw-intro">
      <div><span className="lw-overline">Clover Hollow &nbsp; / &nbsp; Mystery 01</span>
        <h1 tabIndex={-1} ref={title}>{planning ? 'Move one patch' : 'The Eighth Animal'}</h1></div>
      <button className="lw-link" disabled={busy} onClick={onExit}><ArrowLeft size={15}/> Back to worlds</button>
    </div>
    {request && <div className="pip-wait">
      {error ? <><span role="alert">{error}</span>
        <button className="lw-secondary" onClick={() => { setError(''); send({ ...request }); }}>Try again</button></> :
        <span role="status">{opening ? 'Playing out your rescue…' : 'Tracing Pip’s two paths…'}</span>}
      {opening && <button className="lw-link" onClick={() => { setError(''); send(null); }}>Cancel</button>}
    </div>}
    {opening && (planning ?
      <PipPlanner opening={opening} history={history} busy={busy || !!request}
        onBack={() => plan(false)} onPlay={cell => send({ input: cell })}/> :
      <Investigation opening={opening} attempt={untouched ? undefined : attempt} bookmark={bookmark}
        onRewind={i => { setBookmark(i); plan(true); }} busy={busy} onAdopt={onAdopt}
        onCompare={attempt ? () => setUntouched(!untouched) : undefined}/>)}
  </main>;
}

interface Comparison extends Omit<Props, 'onExit'> {
  opening: PipOpening;
  attempt?: PipRun;
  bookmark?: number;
  onRewind(index: number): void;
  onCompare?: () => void;
}

const pip = 8;
const at = (run: PipRun, i: number, id: number) => run.frames[i].agents.find(a => a.id === id);
const seconds = (run: PipRun, index: number) => (index * run.checkpoint.config.simulation.fixedDeltaTime).toFixed(1) + ' s';
const bite = (run: PipRun, id: number) => run.frames.findIndex(frame => frame.agents.some(a => a.id === id && a.feedings > 0));
const sighting = (run: PipRun, id: number) => run.frames.findIndex(frame =>
  frame.agents.some(a => a.id === id && run.patchId !== null && a.visibleFood.includes(run.patchId)));

function changes(run: PipRun, subject: number) {
  const switches: number[] = [];
  let last: number | null = null;
  for (const [i, frame] of run.frames.entries()) {
    const a = frame.agents.find(a => a.id === subject);
    if (a?.targetId == null || (a.behavior !== 'foraging' && a.behavior !== 'searching')) continue;
    if (last !== null && a.targetId !== last) switches.push(i);
    last = a.targetId;
  }
  return switches;
}

function Investigation({ opening: { original, wild }, attempt, bookmark, onRewind, onCompare, busy, onAdopt }: Comparison) {
  const comparison = attempt ?? wild;
  const end = original.frames.length - 1;
  const [index, seek] = useState(bookmark ?? 0);
  const [paused, pause] = useState(() => bookmark != null || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [subject, follow] = useState(pip);
  const [sight, setSight] = useState(true);
  const done = index === end;
  const playing = !paused && !done;
  const title = attempt ? 'Your rescue · ' + address(attempt.cell!) : 'No planting';
  const animals = original.frames[0].agents;
  const name = creatureName(original.view.journal, subject);
  const firstSwitch = changes(original, subject)[0];
  const firstSight = sighting(attempt ?? original, subject);
  const firstBite = bite(comparison, subject);
  const young = [pip, 6, 7];
  const interval = original.checkpoint.config.simulation.fixedDeltaTime * 1000;
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => seek(i => Math.min(end, i + 1)), interval);
    const hide = () => { if (document.hidden) pause(true); };
    document.addEventListener('visibilitychange', hide);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', hide); };
  }, [end, playing, interval]);

  function jump(to: number) { pause(true); seek(to); }
  return <>
    <div className="pip-follow">
      <div className="pip-subjects">
        {young.map(id => <button key={id} aria-pressed={subject === id} onClick={() => follow(id)}>
          <CreaturePortrait id={id} species={at(original, 0, id)!.species}/>{creatureName(original.view.journal, id)}
        </button>)}
        <select aria-label="Follow another animal" value={young.includes(subject) ? '' : subject} onChange={e => follow(Number(e.target.value))}>
          <option value="" disabled>More animals</option>
          {animals.filter(a => !young.includes(a.id)).map(a => <option key={a.id} value={a.id}>
            {creatureName(original.view.journal, a.id)} · {a.id === 4 ? 'Pip’s parent' : a.species === 'forager' ? 'Hare' : 'Badger'}
          </option>)}
        </select>
      </div>
      <button className="lw-link" aria-pressed={sight} onClick={() => setSight(!sight)}><Eye size={16}/> Sight range {sight ? 'on' : 'off'}</button>
    </div>
    <div className="pip-pair">
      <RecordPane run={original} label="Original rescue" {...{ index, name, subject, sight }}/>
      <RecordPane run={comparison} label={title} {...{ index, name, subject, sight }}/>
    </div>
    <div className="pip-transport">
      <button className="lw-play" onClick={() => { if (done) seek(0); pause(playing); }}>
        {done ? <RotateCcw size={15}/> : playing ? <Pause size={15}/> : <Play size={15}/>}
        {done ? 'Replay' : playing ? 'Pause' : index ? 'Resume' : 'Play'}
      </button>
      <input aria-label="Time since planting" aria-valuetext={seconds(original, index)} type="range" min={0} max={end}
        step={1} value={index} onChange={e => jump(Number(e.target.value))}/>
      <output>{seconds(original, index)}</output>
      <button className="lw-link" disabled={done} onClick={() => jump(end)}>Recovery <SkipForward size={14}/></button>
    </div>
    <div className="pip-jumps">
      <span>Jump to</span>
      <button onClick={() => jump(0)}>Start</button>
      {firstSight > 0 && <button onClick={() => jump(firstSight)}>New patch in sight · {attempt ? 'your rescue' : 'original'}</button>}
      {firstSwitch != null && <button onClick={() => jump(firstSwitch)}>First target switch · original</button>}
      {firstBite >= 0 && <button onClick={() => jump(firstBite)}>First bite · {attempt ? 'your rescue' : 'no planting'}</button>}
    </div>
    <section className={'pip-result' + (done && attempt?.survivors === animals.length ? ' solved' : '')}>
      <div role={done ? 'status' : undefined}>
        {done ? <Verdict original={original} other={comparison}/> : <FieldNote {...{ original, attempt, index, subject, name }}/>}
      </div>
      <button className="lw-play" disabled={busy} onClick={() => onRewind(index)}><Rewind size={16}/>{attempt ? 'Try another site' : 'Rewind & move a patch'}</button>
    </section>
    {done && attempt && <Epilogue original={original} attempt={attempt}/>}
    {onCompare && <div className="pip-footer">
      <button className="lw-link" disabled={busy} onClick={() => { pause(true); onCompare(); window.scrollTo(0, 0); }}>
        {attempt ? 'Compare with no planting' : 'Return to your rescue'}</button>
      {done && attempt && <button className="lw-secondary" disabled={busy} onClick={() => onAdopt(attempt.checkpoint, attempt.view)}>Continue in sandbox <ArrowRight size={15}/></button>}
    </div>}
  </>;
}

function FieldNote({ original, attempt, index, subject, name }: {
  original: PipRun; attempt?: PipRun; index: number; subject: number; name: string;
}) {
  if (subject !== pip) {
    const parent = at(original, 0, subject)?.parentId;
    return <><h2>Following {name}</h2>
      <p>{parent && <>Parent · {creatureName(original.view.journal, parent)}. </>}
      The pale trail shows where {name} went. The dashed line points to the food target. Moving costs energy.</p></>;
  }
  const selected = attempt ?? original;
  const animal = at(selected, index, pip);
  const switches = changes(selected, pip).filter(t => t <= index).length;
  const first = bite(selected, pip);
  const sees = animal?.visibleFood.includes(selected.patchId!);
  let message = 'Follow the pale trail. The dashed line points to Pip’s food target. Can Pip reach a meal before running out of energy?';
  if (!animal) message = 'Pip ran out of energy. Rewind to the first change of target and compare the two paths.';
  else if (first >= 0 && first <= index) message = 'Pip ate after ' + seconds(selected, first) + '. Watch Clover and Bramble too. All eight need to survive until recovery.';
  else if (switches >= 2) message = 'Pip has switched between food patches ' + switches + ' times without eating. Watch the dashed line and the energy reading.';
  else if (sees) message = 'The new patch is in sight. Pip still has to reach it. The dashed line shows the current target.';
  else if (!attempt && !switches) message = 'Clover could see the new patch immediately. Pip couldn’t. Watch when the dashed line first points to the new berries.';
  return <><h2>{attempt ? 'Will all eight make it?' : 'Why did Pip starve?'}</h2><p>{message}</p></>;
}

interface RecordProps { run: PipRun; label: string; index: number; subject: number; name: string; sight: boolean }
function RecordPane({ run, label, index, subject, name, sight }: RecordProps) {
  const frame = run.frames[index];
  const a = at(run, index, subject);
  const death = run.deaths.find(d => d.id === subject && d.tick <= frame.tick);
  const first = bite(run, subject);
  const food = a && (a.behavior === 'foraging' || a.behavior === 'searching') && frame.food.find(f => f.id === a.targetId);
  const action = food ? (a.visibleFood.includes(food.id) ? 'Target · ' : 'Last target · ') +
    (food.id === run.patchId ? 'new patch ' : 'patch ') + address(cellAt(run.checkpoint.terrain!, food.x, food.y))
    : a && a.behavior[0].toUpperCase() + a.behavior.slice(1);
  const health = a ? a.energy.toFixed(1) + ' energy' : 'Died · ' + death?.cause;
  const meal = first >= 0 && first <= index ? 'First bite ' + seconds(run, first) : 'No bites';
  return <section className="pip-record" aria-label={label}>
    <header><h2>{label}</h2><span>{frame.survivors} / {run.frames[0].agents.length} alive</span></header>
    <PipMap run={run} index={index} subject={subject} name={name} sight={sight}
      description={name + ' · ' + health + ' · ' + meal + (a ? ' · ' + action : '')}/>
    <div className="pip-stats">
      <strong className={!a || a.energy < 12 ? 'pip-low' : ''}>{health}
        {a && <meter min={0} low={12} high={35} optimum={100} max={run.checkpoint.agents.find(agent => agent.id === subject)?.traits.maxEnergy ?? 140}
          value={a.energy} aria-label={name + ' energy'}/>}</strong>
      <span>{meal}</span>
      <span>{a ? action : 'At ' + seconds(run, death!.tick - run.frames[0].tick)}</span>
    </div>
  </section>;
}

function Verdict({ original, other }: { original: PipRun; other: PipRun }) {
  const n = original.frames[0].agents.length;
  const lost = original.frames[0].agents.filter(a => !at(other, other.frames.length - 1, a.id))
    .map(a => creatureName(original.view.journal, a.id));
  const ate = bite(other, pip);
  if (other.cell === null) return <>
    <h2>More food, one hungry hare</h2>
    <p>Pip switched food targets {changes(original, pip).length} times and never ate. Without planting, Pip ate after {seconds(other, ate)}. Can you move one patch so Pip reaches food in time?</p>
  </>;
  const shared = [pip, 6].every(id => at(other, 0, id)?.visibleFood.includes(other.patchId!));
  const saw = sighting(other, pip);
  const arrived = saw < 0 ? 'Pip never saw the new berries.' : saw === 0 ? 'Pip saw the berries immediately.' :
    'Pip spotted the berries after ' + seconds(other, saw) + '.';
  return <>
    <h2>{!lost.length ? <><Check size={22}/> All eight made it</> : other.survivors + ' of ' + n + ' survived'}</h2>
    <p>{arrived} {ate >= 0 ? 'First bite at ' + seconds(other, ate) + '.' : 'Pip never reached a meal.'}{' '}
      {lost.length ? 'Lost by recovery — ' + lost.join(', ') + '. ' + (shared ?
        'Both hares saw the berries. Try changing how far they have to travel.' : 'Try somewhere both young hares can see.') :
        'You saved every original animal. Newborns don’t count toward the eight.'}</p>
  </>;
}

function Epilogue({ original, attempt }: { original: PipRun; attempt: PipRun }) {
  const survived = (id: number) => attempt.epilogue.families.includes(at(attempt, 0, id)!.lineageId!);
  const rescued = attempt.survivors === attempt.frames[0].agents.length;
  const lasting = attempt.epilogue.families.length === 4 && attempt.epilogue.badgers > 0;
  const hares = survived(pip) && survived(6) ? 'Pip’s and Clover’s families are both still here.' :
    survived(pip) ? 'Pip’s family survived, but Clover’s line died out.' :
    survived(6) ? 'Clover’s family survived, but Pip’s line died out.' : 'Pip’s and Clover’s lines both died out.';
  return <><section className="pip-epilogue" aria-label="One cycle later">
    <div><span className="lw-overline"><Sprout size={14}/> One cycle later</span>
      <h2>Which families are still here?</h2>
      <p>{hares} {rescued && (lasting ? 'You also kept all four hare families and a badger alive through the next cycle.' :
        'For an extra challenge, save all eight and keep all four hare families and a badger through the next cycle.')}</p>
      <small>No further edits in either run. The sandbox starts at recovery.</small>
    </div>
    <div>{[original, attempt].map(run => {
      const census = run.epilogue;
      return <div className="pip-census" key={run.cell}>
        <b>{run === attempt ? 'Your rescue' : 'Original'}</b><MoveRight size={16}/>
        <span>{census.families.length} / 4 hare families</span>
        <span>{census.badgers} {census.badgers === 1 ? 'badger' : 'badgers'}</span>
      </div>;
    })}</div>
  </section>
  <details className="pip-reproduce"><summary>Reproduce this rescue</summary>
    <p>Clover Hollow · Seed {attempt.checkpoint.config.seed} · Site {address(attempt.cell!)} · Recovery at tick {attempt.checkpoint.tick} · Family count at tick {attempt.epilogue.tick}</p>
    <code>npm run case:pip -- --site {address(attempt.cell!)}</code>
  </details></>;
}
