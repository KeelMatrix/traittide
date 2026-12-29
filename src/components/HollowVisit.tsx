import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Pause, Play, RotateCcw, SkipForward, Sprout } from 'lucide-react';
import { youngsters, type HollowChoice, type HollowRun, type HollowStory } from '../experiments/CloverHollow';
import type { HollowReply } from '../workers/HollowWorker';
import type { SimulationSnapshot } from '../engine/types';
import { CreaturePortrait, WorldPortrait } from './WorldPortrait';
import { creatureName } from './storyText';

export function HollowCover({ onOpen, onCase, busy, compact }: { onOpen(): void; onCase(): void; busy: boolean; compact: boolean }) {
  return <section className={'hollow-cover' + (compact ? ' compact' : '')} aria-label="First visit">
    <div className="hollow-copy">
      <span className="lw-overline">Compare two replays · Clover Hollow · Seed 31</span>
      <h2>Why did Pip starve?</h2>
      <p>Five of eight animals survived the dry spell, including Pip. With two new berry patches, seven survived but Pip starved. Follow his trail, then move one patch and replay.</p>
      <div className="hollow-actions">
        <button className="lw-play" id="investigate-pip" disabled={busy} onClick={onCase}>Investigate Pip <ArrowRight size={16}/></button>
        <button className="lw-link" id="meet-clover" disabled={busy} onClick={onOpen}>Meet Clover &amp; Bramble</button>
      </div>
    </div>
    <div className="hollow-landscape" aria-hidden="true"/>
  </section>;
}

interface Props {
  onAdopt(checkpoint: HollowRun['checkpoint'], view: HollowRun['view']): void;
  onExit(): void;
  busy: boolean;
}

export function HollowVisit({ onExit, onAdopt, busy }: Props) {
  const [data, setData] = useState<HollowReply | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    let worker: Worker | undefined;
    let closed = false;
    const timeout = setTimeout(() => finish({ error: 'Opening the meadow took too long. Please try again.' }), 12000);
    function close() {
      closed = true;
      clearTimeout(timeout);
      worker?.terminate();
    }
    function finish(reply: HollowReply) {
      if (closed) return;
      close();
      setData(reply);
    }
    try {
      worker = new Worker(new URL('../workers/HollowWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<HollowReply>) => finish(event.data);
      worker.onerror = event => { event.preventDefault(); finish({ error: 'Could not load the meadow. Please try again.' }); };
      worker.onmessageerror = () => finish({ error: 'Could not read the meadow.' });
    } catch {
      finish({ error: 'Your browser could not start the meadow simulation.' });
    }
    return close;
  }, []);
  return <main className="lw-page hollow-visit">
    <div className="lw-intro"><div><span className="lw-overline">Guided story · Meadow</span>
      <h1 tabIndex={-1} ref={title}>Clover Hollow</h1></div>
      <button className="lw-link" disabled={busy} onClick={onExit}><ArrowLeft size={15}/> Back to worlds</button></div>
    {!data ? <p role="status">Growing the meadow…</p> : 'error' in data ? <p role="alert">{data.error}</p> :
      <Chapter story={data.story} onAdopt={onAdopt} busy={busy}/>}
  </main>;
}

const choices = {
  west: 'Plant near Clover', east: 'Plant near Bramble', wild: 'Leave the meadow alone', both: 'Plant both patches',
};
const planted = {
  west: 'West patch', east: 'East patch', wild: 'No planting', both: 'Both patches',
};

function Chapter({ story, busy, onAdopt }: Omit<Props, 'onExit'> & { story: HollowStory }) {
  const [choice, choose] = useState<HollowChoice | null>(null);
  const [previous, setPrevious] = useState<HollowChoice | null>(null);
  const [position, seek] = useState(0);
  const [paused, setPaused] = useState(false);
  const panel = useRef<HTMLHeadingElement>(null);
  const pauseControl = useRef<HTMLButtonElement>(null);
  const run = story[choice ?? 'wild'];
  const snapshot = run.frames[position];
  const terrain = run.checkpoint.terrain!;
  const end = run.frames.length - 1;
  const finished = position === end;
  const playing = !!choice && !paused && !finished;
  const dt = snapshot.config.simulation.fixedDeltaTime;
  useEffect(() => {
    if (!playing) return;
    const interval = setInterval(() => seek(index => Math.min(index + 1, end)), dt * 1000);
    function hide() { if (document.hidden) setPaused(true); }
    document.addEventListener('visibilitychange', hide);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', hide); };
  }, [playing, dt, end]);
  useEffect(() => {
    if (choice && !finished) pauseControl.current?.focus({ preventScroll: true });
    else if (choice || previous) panel.current?.focus({ preventScroll: true });
    if (finished) panel.current?.closest('section')?.scrollIntoView({ block: 'nearest' });
    else if (choice || previous) window.scrollTo(0, 0);
  }, [choice, previous, finished]);
  function start(next: HollowChoice) {
    choose(next);
    setPaused(document.hidden);
  }
  function retry() {
    setPrevious(choice);
    seek(0);
    choose(null);
  }
  const sites = ['west', 'east'] as const;
  const alive = youngsters.filter(k => snapshot.agents.some(a => a.id === k.id));
  const result = alive.length === 2 ? 'Both made it through' : alive.length ? alive[0].name + ' made it through' : 'Neither made it through';
  return <div className="hollow-layout">
    <section className="lw-map-card" aria-label="Clover Hollow meadow">
      <div className="hollow-bar"><strong>{finished ? 'Recovery' : 'Dry spell'}</strong>
        <span>{choice ? planted[choice] : 'Choose a site'} · {snapshot.agents.length} living</span></div>
      <div className="hollow-board">
        <WorldPortrait snapshot={snapshot} terrain={terrain} names={youngsters}
          description={choice ? 'Clover Hollow at ' + snapshot.tick + ' ticks. ' + snapshot.agents.length + ' living.' :
            'Clover in the west, Bramble in the east. Rings mark berry plants.'}/>
        {youngsters.map(({ id, site }, i) => {
          const style = { left: ((site % terrain.cols + .5) / terrain.cols * 100) + '%',
            top: ((Math.floor(site / terrain.cols) + .5) / terrain.rows * 100) + '%' };
          if (!choice) return <button key={id} className="hollow-pin" style={style}
            aria-label={choices[sites[i]] + ' on the map'} onClick={() => start(sites[i])}>
            <Sprout size={18}/>{i ? 'B' : 'A'}</button>;
          return (choice === 'both' || choice === sites[i]) &&
            <span className="hollow-planted" key={id} style={style} aria-hidden="true"/>;
        })}
      </div>
      {choice && !finished ? <div className="hollow-bar hollow-controls">
        <button ref={pauseControl} className="lw-secondary" onClick={() => setPaused(!paused)}>{paused ? <Play size={14}/> : <Pause size={14}/>}{paused ? 'Resume' : 'Pause'}</button>
        <progress value={position} max={end} aria-label="Progress to recovery"/>
        <span>{Math.ceil((end - position) * dt)} s left</span>
        <button className="lw-link" onClick={() => seek(end)}>See outcome <SkipForward size={13}/></button>
      </div> : <p className="hollow-legend">{finished ? 'The dry spell has ended. The meadow is paused.' : 'Rings mark berries. The shaded ground is drying out.'}</p>}
    </section>
    <section className="hollow-panel" aria-label="Family story">
      <span className="lw-overline">{finished ? 'At recovery' : choice ? 'Watch their energy' : previous ? 'Same meadow · new choice' : 'One berry patch'}</span>
      <h2 tabIndex={-1} ref={panel}>{finished ? result : choice ? 'Will they find food?' : previous ? 'What would you change?' : 'Who gets the berries?'}</h2>
      {!choice && <p>{previous ? 'Start again from the same moment. This time you can also try two patches.' :
        'Clover and Bramble are running low on energy. Pick a spot to grow food and watch the next 12 seconds.'}</p>}
      <div className="hollow-pair">{youngsters.map(k => <AnimalStatus key={k.id} animal={k} snapshot={snapshot} run={run}/>)}</div>
      {!choice ? <div className="hollow-choices">
        {sites.map((site, i) => <button key={site} className="lw-play" onClick={() => start(site)}><b>{i ? 'B' : 'A'}</b>{choices[site]}<ArrowRight size={15}/></button>)}
        {previous && <button className="lw-secondary" onClick={() => start('both')}><Sprout size={15}/>{choices.both}</button>}
        <button className="lw-link" onClick={() => start('wild')}>{choices.wild}</button>
      </div> : finished ? <>
        <Outcome story={story} choice={choice} previous={previous}/>
        <div className="hollow-choices">
          <button className="lw-play" disabled={busy} onClick={() => onAdopt(run.checkpoint, run.view)}>Continue in sandbox <ArrowRight size={16}/></button>
          <button className="lw-secondary" disabled={busy} onClick={retry}><RotateCcw size={14}/>Try another choice</button>
        </div>
        <small>Keep this meadow and follow the next generation. Choose Save world in the sandbox to revisit it.</small>
      </> : <p>{paused ? 'Paused. Resume to keep watching or skip to recovery.' :
        <>{choice !== 'wild' && 'Gold rings mark your planting. '}Eating restores energy. Moving costs energy. At zero, a creature dies.</>}</p>}
    </section>
  </div>;
}

function AnimalStatus({ animal, snapshot, run }: {
  animal: typeof youngsters[number]; snapshot: SimulationSnapshot; run: HollowRun;
}) {
  const agent = snapshot.agents.find(a => a.id === animal.id);
  const death = !agent && run.checkpoint.chronicle?.recent.find(f => f.kind === 'death' && f.agentId === animal.id && f.tick <= snapshot.tick);
  const initial = run.frames[0].agents.find(a => a.id === animal.id)!;
  const change = agent && Math.ceil(agent.energy) - Math.ceil(initial.energy);
  const elapsed = death && (death.tick - run.frames[0].tick) * snapshot.config.simulation.fixedDeltaTime;
  return <div className="hollow-animal">
    <CreaturePortrait species={animal.species} id={animal.id}/>
    <div><strong>{animal.name}</strong><small>{animal.species === 'forager' ? 'Hare' : 'Badger'} · Parent {animal.parentName}</small>
      {agent && <meter min="0" max={agent.traits.maxEnergy} value={agent.energy} aria-label={animal.name + ' energy'}/>}</div>
    <span>{agent ? <>{Math.ceil(agent.energy)}<small>energy{change ? ' (' + (change > 0 ? '+' : '') + change + ')' : ''}</small></> :
      <>{death && death.kind === 'death' && death.cause === 'starvation' ? 'Starved' : 'Died'}
        {elapsed && <small>after {elapsed.toFixed(1)} s</small>}</>}</span>
  </div>;
}

function Outcome({ story, choice, previous }: { story: HollowStory; choice: HollowChoice; previous: HollowChoice | null }) {
  const run = story[choice];
  const total = run.frames[0].agents.length;
  const alive = (r: HollowRun, id: number) => r.checkpoint.agents.some(a => a.id === id);
  const different = (a: HollowRun, b: HollowRun) => run.frames[0].agents
    .filter(k => alive(a, k.id) && !alive(b, k.id)).map(k => creatureName(run.view.journal, k.id)).join(' and ');
  const gained = different(run, story.wild), lost = different(story.wild, run);
  const compare = previous && previous !== choice && previous !== 'wild' ? previous : null;
  const comparison = (key: HollowChoice) => <div><dt>{planted[key]}</dt><dd>{story[key].survivors} of {total} survived</dd></div>;
  return <div className="hollow-outcome">
    <dl>{comparison(choice)}{choice !== 'wild' && comparison('wild')}{compare && comparison(compare)}</dl>
    <p>{run.births === 1 ? 'One animal was born' : run.births + ' animals were born'} during the dry spell. {run.checkpoint.agents.length} are alive now.</p>
    {choice === 'wild' ? <p>Try planting near one family and see whose story changes.</p> :
      <p>{gained && <>{gained} survived with your planting and died without it. </>}{lost && <>{lost === 'Pip' ? 'Pip, another young hare,' : lost} survived only in the untouched meadow.</>}</p>}
  </div>;
}
