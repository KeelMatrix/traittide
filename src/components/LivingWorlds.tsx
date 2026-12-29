import { lazy, memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Check, ChevronDown, Compass, Dices, Download, Droplets, FlaskConical, LocateFixed, Map, Mountain, Paintbrush, Pause, Play, RotateCcw, Save, SkipForward, Sprout, Waves } from 'lucide-react';
import { BIOMES, type Biome, type GeneratedTerrain } from '../engine/Terrain';
import { SPECIES, type Agent, type Behavior, type ExperimentConfig, type SimulationSnapshot, type Species } from '../engine/types';
import { BIOME_NAMES } from '../experiments/livingWorld';
import type { WorldJournal, WorldView } from '../experiments/personalWorld';
import type { WorldCheckpoint } from '../engine/Checkpoint';
import { HollowCover, HollowVisit } from './HollowVisit';
import { storyForCreature } from '../analytics/Chronicle';
import { flankMark } from '../rendering/CreatureArt';
import { SeasonalConditions } from './SeasonalConditions';
import { BookmarkControl, Bookmarks, FamilyRecord, LifeStory } from './CreatureStories';
import { creatureName, storyLine } from './storyText';
import { FieldChronicle, ObservationGuide, type RecordedPlace } from './FieldChronicle';
import { freshWorldSeed, type useWorldPreview } from '../useWorldPreview';
import { send } from '../store';
import type { WorkerStatus } from '../workers/protocol';
import { SimulationViewport } from './SimulationViewport';
import { CreaturePortrait, WorldPortrait } from './WorldPortrait';
import { HabitatCreator, LocalObservation, useHabitatEditor } from './HabitatCreator';
import { InterventionNote } from './InterventionNote';
import '../living.css';
import './hollow.css';
import './fieldNotes.css';
import { ContinueWorlds } from './ContinueWorlds';
import type { LibraryCard } from '../experiments/worldLibrary';

const PipMystery = lazy(() => import('./PipMystery'));

const habitats = {
  meadow: { caption: 'Fertile grassland', description: 'Food grows in clusters across connected grassland. Fertile patches refill faster.' },
  drylands: { caption: 'Scattered oases', description: 'Food grows around scattered oases and replenishes slowly. Rough ground slows creatures.' },
  wetlands: { caption: 'Channels and shallows', description: 'Food lines the shores. Shallow crossings connect the banks, while deep water blocks movement.' },
};
const inhabitants: Record<Species, { name: string; role: string; note: string }> = {
  forager: { name: 'Hare', role: 'Forager', note: 'Seeks food and avoids hunters. Each hare inherits its own behavioral parameters.' },
  cooperator: { name: 'Badger', role: 'Cooperator', note: 'Looks for food and can share surplus energy with nearby allies.' },
  hunter: { name: 'Fox', role: 'Hunter', note: 'Pursues nearby prey and can gain energy from a successful hunt.' },
  random: { name: 'Beetle', role: 'Wanderer', note: 'Wanders the habitat and eats available food within reach.' },
};
const activities: Record<Behavior, string> = {
  searching: 'Exploring the habitat.', foraging: 'Seeking a food source.', fleeing: 'Moving away from a nearby hunter.',
  hunting: 'Pursuing nearby prey.', resting: 'Resting to conserve energy.', sharing: 'Trying to share energy with a nearby ally.',
};

function HabitatStamp({ biome }: { biome: Biome }) {
  // Small atlas illustrations identify biome families; the large map is always the generated world.
  return <svg viewBox="0 0 76 50" aria-hidden="true" className="lw-stamp">
    {biome === 'meadow' ? <>
      <path fill="#e5e1b9" d="M0 0h76v50H0z"/><circle cx="57" cy="13" r="6" fill="#f9efc3"/>
      <path d="M0 26Q14 11 29 22T76 17V50H0" fill="#839b6e"/><path d="M0 34Q18 20 42 29T76 25V50H0" fill="#526f53"/>
      <path d="M0 45Q23 26 47 36T76 35V50H0" fill="#2f5143"/><path stroke="#afbb87" d="m15 39-2-5m2 5 3-7m17 4-2-6m2 6 3-9m19 14 2-8m3 5 2-5"/>
    </> : biome === 'drylands' ? <>
      <path fill="#f0d7a6" d="M0 0h76v50H0z"/><circle cx="20" cy="14" r="7" fill="#fff1b8"/>
      <path d="m0 31 16-7 9 3 16-13 9 5 9-6 17 13v24H0" fill="#ba8865"/><path d="m0 35 18-5 9 2 17-10 12 6 20-8v30H0" fill="#94624a"/>
      <path d="M0 42q22-10 44-6t32-1v15H0" fill="#cc9e67"/><path d="m0 46 25-4 18 2 18-2 15 1" fill="none" stroke="#e2bd80"/>
    </> : <>
      <path fill="#c4d9cd" d="M0 0h76v50H0z"/><circle cx="56" cy="13" r="6" fill="#e8eacb"/>
      <path d="M0 29q16-10 34-5t42-4v30H0" fill="#729b8b"/><path d="M0 30q23-9 41 1L24 39h52v11H0" fill="#427674"/>
      <path d="M0 38q16-9 36-6L17 43q20 0 45 7H0" fill="#98aa78"/><path stroke="#526d53" strokeWidth="1.4" d="m7 37-1-12m1 12 3-10m4 8 1-11m47 3 1-12m3 12 2-8"/>
    </>}
  </svg>;
}

const HabitatKey = memo(function HabitatKey({ terrain, hasRocks }: { terrain: GeneratedTerrain; hasRocks: boolean }) {
  const ground = new Set(terrain.cells);
  return <div className="lw-key" aria-label="Habitat key">
    <span><Sprout size={14}/> Food</span>{hasRocks && <span><Mountain size={14}/> Rock</span>}
    {ground.has('fertile') && <span><i className="lw-soil fertile"/> Fertile ground</span>}
    {ground.has('rough') && <span><i className="lw-soil rough"/> Rough ground &middot; slow</span>}
    {ground.has('water') && <span><Waves size={15}/> Deep water &middot; blocked</span>}
    {ground.has('shallow') && <span><Droplets size={14}/> Shallows &middot; slow</span>}
    {!!terrain.sanctuary?.length && <span><i className="lw-soil sanctuary"/> Sanctuary &middot; prey protected</span>}
  </div>;
});
function FieldGuide({ heritable = true }: { heritable?: boolean }) {
  return <section className="lw-fieldguide" aria-labelledby="fieldguide-title">
    <h2 id="fieldguide-title">Meet the inhabitants</h2>
    <div className="lw-species-grid">{SPECIES.map(species => <article key={species}>
      <CreaturePortrait species={species}/><div><h3>{inhabitants[species].name}</h3><span>{inhabitants[species].role}</span></div>
      <p>{species === 'forager' && !heritable ? 'Seeks nearby food and avoids hunters using the configured forager policy.' : inhabitants[species].note}</p>
    </article>)}</div>
  </section>;
}
type Preview = ReturnType<typeof useWorldPreview>;
interface SelectionProps {
  preview: Preview;
  onAdopt(checkpoint: WorldCheckpoint, view: WorldView): void;
  onStart(config: ExperimentConfig): void;
  onStudy(): void;
  onChallenge?(id?: string): void;
  worlds: LibraryCard[];
  onContinue(id: string): void;
  opening: boolean;
  focusRescue: string | null;
  afterFocus(): void;
  hasActive: boolean;
  onReturn?: () => void;
  library: ReactNode;
}
export function WorldSelection({ preview, onStart, onAdopt, hasActive, onReturn, onStudy, onChallenge, library, worlds, onContinue, opening, focusRescue, afterFocus }: SelectionProps) {
  const [visiting, setVisiting] = useState<'story' | 'case' | null>(null);
  const { selection: { biome, seed, mode, community }, select, cancel, outcome } = preview;
  const [seedText, setSeedText] = useState(String(seed));
  const [seedError, setSeedError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const restoreAfterRetry = useRef(false);
  useEffect(() => {
    if (document.activeElement === document.body && (hasActive || worlds.length)) heading.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (outcome.kind === 'ready' && restoreAfterRetry.current) {
      if (document.activeElement === document.body) startButton.current?.focus({ preventScroll: true });
      restoreAfterRetry.current = false;
    }
  }, [outcome.kind]);
  function change(nextBiome: Biome, nextSeed: number) {
    setSeedText(String(nextSeed));
    setSeedError('');
    select(nextBiome, nextSeed);
  }
  function applySeed() {
    const trimmed = seedText.trim();
    if (!/^\d+$/.test(trimmed) || Number(trimmed) > 0xffffffff) {
      setSeedError('Enter a whole number from 0 to 4294967295.');
      return;
    }
    change(biome, Number(trimmed));
  }
  const ready = outcome.kind === 'ready' ? outcome.data : null;
  if (visiting) {
    const Visit = visiting === 'case' ? PipMystery : HollowVisit;
    return <Visit busy={opening} onAdopt={onAdopt} onExit={() => {
      setVisiting(null);
      requestAnimationFrame(() => document.getElementById(visiting === 'case' ? 'investigate-pip' : 'meet-clover')?.focus());
    }}/>;
  }
  return <main className="lw-page lw-home">
    <ContinueWorlds worlds={worlds} onWorld={onContinue} onRescue={onChallenge} busy={opening} focusRescue={focusRescue} afterFocus={afterFocus}/>
    <div className="lw-intro">
      <div>
        <span className="lw-overline">Artificial-life sandbox</span>
        <h1 tabIndex={-1} ref={heading}>Living Worlds</h1>
        <p>Start a seeded habitat, change its food supply or compare generations with mutation on and off.</p>
      </div>
      <div className="lw-explore">
        {onReturn && <button className="lw-secondary" onClick={onReturn}>Return to current world <ArrowRight size={15}/></button>}
        <button className="lw-secondary" disabled={opening} onClick={onStudy}><FlaskConical size={16}/> Paired study</button>
        <button id="lw-try-challenge" className="lw-secondary" data-challenge-entry disabled={!onChallenge} onClick={() => onChallenge?.()}><Sprout size={16}/> Try a challenge</button>
      </div>
    </div>
    <HollowCover busy={opening} onOpen={() => setVisiting('story')} onCase={() => setVisiting('case')} compact={hasActive || worlds.some(w => !w.corrupt)}/>
    {library}
    <div className="lw-layout">
      <section className="lw-map-card" aria-label="World preview">
        <header><div><span className="lw-overline"><Map size={13}/> Habitat preview</span><h2>{BIOME_NAMES[biome]}</h2></div>
          <button ref={startButton} className="lw-play lw-start-preview" disabled={!ready || opening} onClick={() => { if (ready) onStart(ready.snapshot.config); }}>Start this world <ArrowRight size={16}/></button></header>
        <div className="lw-portrait" aria-busy={outcome.kind === 'generating'}>
          {ready ? <WorldPortrait terrain={ready.terrain} snapshot={ready.snapshot}/> :
            <div className="lw-placeholder"><Compass size={32}/><p role={outcome.kind === 'error' ? 'alert' : 'status'}>{outcome.kind === 'error' ? outcome.message : outcome.kind === 'cancelled' ? 'Preview cancelled.' : 'Generating habitat…'}</p>
              {outcome.kind === 'generating' ? <button className="lw-secondary" onClick={cancel}>Cancel preview</button> : <button className="lw-secondary" onClick={() => { restoreAfterRetry.current = true; change(biome, seed); }}>Retry preview</button>}
            </div>}
        </div>
        <div className="lw-map-caption"><span className="lw-condition" role="status">{ready ? 'Preview ready' : outcome.kind === 'generating' ? 'Generating' : 'Preview unavailable'}</span>
          {ready && <span>{ready.snapshot.agents.length} creatures <i/> {ready.snapshot.food.length} food sites</span>}</div>
        {ready && <details className="lw-world-details"><summary>World details</summary>Seed {seed} · Habitat ID <code data-testid="world-id">{ready.terrain.id}</code></details>}
      </section>
      <section className="lw-selector" aria-labelledby="choose-biome"><h2 id="choose-biome">Choose a biome</h2>
        <div className="lw-biomes">{BIOMES.map(item => <button key={item} aria-label={BIOME_NAMES[item]} aria-pressed={item === biome}
          onClick={() => { if (item !== biome) change(item, seed); }} className="lw-biome">
          <HabitatStamp biome={item}/><span><strong>{BIOME_NAMES[item]}</strong><small>{habitats[item].caption}</small></span>
          <span className="lw-biome-check">{item === biome && <Check size={12}/>}</span>
        </button>)}</div>
        <p className="lw-rule">{habitats[biome].description}</p>
        <div className="lw-seed-tools"><button className="lw-link" onClick={() => change(biome, freshWorldSeed())}><Dices size={15}/> New seed</button>
          <details className="lw-advanced"><summary>Advanced seed <ChevronDown size={13}/></summary><form onSubmit={event => { event.preventDefault(); applySeed(); }}>
            <label>World seed<input inputMode="numeric" value={seedText} onChange={event => setSeedText(event.target.value)} aria-invalid={!!seedError}/></label>
            {seedError && <p role="alert">{seedError}</p>}<button className="lw-secondary">Preview seed</button>
          </form></details></div>
        <details className="lw-setup"><summary>Environment settings</summary>
          <label>Environment mode<select value={mode} onChange={e => select(biome, seed, e.target.value === 'seasonal' ? 'seasonal' : 'constant')}>
            <option value="seasonal">Seasonal cycle</option><option value="constant">Constant conditions</option></select></label>
          <label>Starting community<select value={community} onChange={e => select(biome, seed, mode, e.target.value === 'family-grove' ? 'family-grove' : 'mixed')}>
            <option value="mixed">Mixed community</option><option value="family-grove">Family grove</option></select></label>
          <p>Family grove begins with one hunter and faster food regrowth. Try it to follow a hare family across generations.</p>
        </details>
        {hasActive && <p className="lw-change-note">Starting a new world replaces the one you have open.</p>}
      </section>
    </div>
    {ready && <HabitatKey terrain={ready.terrain} hasRocks={ready.snapshot.obstacles.length > 0}/>}<FieldGuide/>
  </main>;
}

function SelectedCreature({ agent, snapshot, journal, onJournalChange, onFamily, selectedId, follow, onFollow, onInspect, onRelative, onNext, population, editing }:
  { agent?: Agent; snapshot: SimulationSnapshot; journal: WorldJournal; onJournalChange(value: WorldJournal): void; onFamily(id: number): void;
    selectedId: number | null; follow: boolean; onFollow(): void; onInspect(): void; onRelative(id: number): void; onNext(): void; population: number; editing?: boolean }) {
  const entry = agent && inhabitants[agent.species];
  const retained = selectedId !== null && snapshot.chronicle ? storyForCreature(snapshot.chronicle, selectedId) : [];
  const death = retained.find(f => f.kind === 'death' && f.agentId === selectedId);
  const origin = retained.find(f => 'agentId' in f && f.agentId === selectedId);
  const lineage = agent?.lineageId ?? (origin && 'lineageId' in origin ? origin.lineageId : null);
  const name = journal.creatures.find(row => row.id === selectedId)?.name;
  const mark = agent && flankMark(agent.id);
  const focusAfterInspect = useRef(false);
  const followButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (agent && focusAfterInspect.current) {
      focusAfterInspect.current = false;
      followButton.current?.focus({ preventScroll: true });
    }
  }, [agent?.id]);
  return <section className="lw-notebook" aria-labelledby="lw-observer-heading">
    <span className="lw-overline"><Compass size={14}/> Field notes</span>
    <h2 id="lw-observer-heading">{selectedId === null ? 'Creature observer' : (name || entry?.name || 'Creature') + ' #' + selectedId}</h2>
    {agent && entry ? <>
      <div className="lw-animal"><CreaturePortrait species={agent.species} id={agent.id}/><span>{entry.name} · {entry.role}<small>Generation {agent.generation}</small>
        {mark && <small>{mark.count} {mark.name} flank {mark.count === 1 ? 'spot' : 'spots'} · cosmetic</small>}</span></div>
      <p className="lw-behavior">{activities[agent.behavior]}</p>
      <dl className="lw-vitals"><div><dt>Energy</dt><dd>{Math.ceil(agent.energy)} / {Math.round(agent.traits.maxEnergy)}</dd></div><div><dt>Nearby food sites</dt><dd>{agent.perceived.food}</dd></div>
      </dl>
      {agent.energy < .25 * agent.traits.maxEnergy && <p className="lw-hungry">Low energy. Try planting food nearby in Edit habitat.</p>}
      <button ref={followButton} className="lw-secondary" aria-pressed={follow} disabled={editing} onClick={onFollow}><LocateFixed size={15}/>{follow ? 'Stop following' : 'Follow creature'}</button>
      {population > 1 && <button className="lw-link lw-next" onClick={onNext}>Next creature <ArrowRight size={13}/></button>}
    </> : <>{death?.kind === 'death' && <div className="lw-animal"><CreaturePortrait species={death.species} id={death.agentId}/>
      <span>{inhabitants[death.species].name}<small>Generation {death.generation}</small></span></div>}
      <p>{selectedId !== null ? death?.kind === 'death' ? 'Died of ' + death.cause + ' at tick ' + death.tick + '.' : 'This creature is no longer living. Its death details are unavailable.' : population === 0 ? 'No living creatures remain in this world.' : 'Pick a creature on the map or choose Inspect a creature. Give it a name and watch how it finds food.'}</p>
      {selectedId !== null && population > 0 && <button className="lw-secondary" onClick={() => { focusAfterInspect.current = true; onInspect(); }}><LocateFixed size={15}/> Choose a living creature</button>}</>}
    {selectedId !== null && <LifeStory id={selectedId} facts={retained} snapshot={snapshot} journal={journal} onInspect={onRelative}/>}
    {lineage != null && <button className="lw-link lw-family-link" onClick={() => onFamily(lineage)}>Inspect family <ArrowRight size={14}/></button>}
    {selectedId !== null && <BookmarkControl id={selectedId} seed={snapshot.config.seed} subject="creature" journal={journal} onJournalChange={onJournalChange}/>}
    {agent && <details className="lw-retention"><summary>How behavior works</summary>
      <p>{agent.controller === 'heritable-forager' ? 'This hare inherited eight behavioral parameters. Offspring can inherit changes.' : agent.controller === 'evolved-forager' ? 'This hare uses a shared set of fixed behavioral parameters, which can be optimized offline in Lab.' : 'This creature follows a fixed rule-based policy.'}</p></details>}
  </section>;
}

interface LiveProps {
  snapshot: SimulationSnapshot; terrain: GeneratedTerrain; status: WorkerStatus;
  selectedId: number | null; onSelect(id: number | null): void; follow: boolean; onFollow(follow: boolean): void;
  onChoose(): void; onRestart(): void; onExport(): void; onAuthorChallenge?(): void;
  library: ReactNode; worldName: string; draftName: string; onNameChange(name: string): void; dirty: boolean; saving: boolean;
  onSave(name: string): void; onExportWorld(): void;
  journal: WorldJournal; onJournalChange(value: WorldJournal): void; selectedFamilyId: number | null; onSelectFamily(id: number | null): void;
}
export function LivingWorld({ snapshot, terrain, status, selectedId, onSelect, follow, onFollow, onChoose, onRestart, onExport, onAuthorChallenge, library, worldName, draftName, onNameChange, dirty, saving, onSave, onExportWorld, journal, onJournalChange, selectedFamilyId, onSelectFamily }: LiveProps) {
  const { metrics } = snapshot;
  const [place, setPlace] = useState<RecordedPlace | null>(null);
  const map = useRef<HTMLElement>(null), family = useRef<HTMLDivElement>(null), observer = useRef<HTMLDivElement>(null);
  function inspectFamily(id: number) {
    onSelectFamily(id);
    family.current?.focus();
  }
  function inspectCreature(id: number) {
    setPlace(null);
    onSelect(id);
    observer.current?.focus();
  }
  function firstCreature() {
    const first = snapshot.agents.find(agent => agent.species === 'forager') ?? snapshot.agents[0];
    if (first) inspectCreature(first.id);
  }
  const heading = useRef<HTMLHeadingElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const editor = useHabitatEditor(!!status.editing, () => onFollow(false));
  const leave = useRef(editor.leave);
  leave.current = editor.leave;
  useEffect(() => {
    if (!status.editing) return;
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('[aria-modal="true"]')) {
        event.preventDefault();
        leave.current();
        editButton.current?.focus({ preventScroll: true });
      }
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [status.editing]);
  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [terrain.id]);
  const selected = snapshot.agents.find(agent => agent.id === selectedId);
  const name = journal.creatures.find(row => row.id === selectedId)?.name;
  const milestone = snapshot.chronicle?.recent.filter(f => f.kind === 'birth' || f.kind === 'death' || f.kind === 'survival').at(-1);
  const eventNames = { feeding: 'ate food', hunting: 'attacked prey', sharing: 'shared energy', birth: 'was born', death: 'died' };
  const latestEvent = snapshot.events?.filter(event => event.agentId === selectedId).at(-1);
  return <main className="lw-page lw-live">
    <div className="lw-intro"><div><button className="lw-overline lw-back" aria-label="Choose another world" onClick={onChoose}><Map size={14}/> Living Worlds <span aria-hidden="true">/</span> {BIOME_NAMES[terrain.biome]}</button><h1 tabIndex={-1} ref={heading}>{worldName || BIOME_NAMES[terrain.biome]}</h1>
      <p>{metrics.population} living creatures · {snapshot.environment.phase === 'constant' ? 'Steady conditions' : snapshot.environment.phase}</p></div>
    <form className="lw-save-world" aria-label="Save your world" onSubmit={event => { event.preventDefault(); if (draftName.trim()) onSave(draftName.trim()); }}>
      <label>World name<input maxLength={80} required disabled={saving} value={draftName} onChange={event => onNameChange(event.target.value)}/></label>
      <button className="lw-play" disabled={saving || editor.busy || !draftName.trim()}><Save size={15}/>{saving ? 'Saving…' : 'Save world'}</button>
      <button className="lw-secondary" type="button" disabled={saving || editor.busy} onClick={onExportWorld}><Download size={15}/>Export world</button>
      <span role="status">{dirty ? 'Unsaved changes' : 'Saved in this browser'}</span>
    </form>
    </div>
    <div className="lw-layout"><section className="lw-map-card lw-live-map" ref={map} tabIndex={-1} aria-label="Living habitat">
      <div className="lw-transport">
        <button className="lw-play" disabled={editor.busy} aria-label={status.paused ? 'Resume simulation' : 'Pause simulation'} onClick={() => send({ type: 'pause', paused: !status.paused })}>
          {status.paused ? <Play size={16}/> : <Pause size={16}/>} {status.paused ? 'Resume' : 'Pause'}</button>
        <button className="lw-secondary" disabled={editor.busy} aria-label="Single step" onClick={() => send({ type: 'step' })}><SkipForward size={16}/> Step</button>
        <label>Speed <select aria-label="Playback speed" value={status.speed} onChange={event => send({ type: 'speed', speed: Number(event.target.value) })}>
          {[0.25, 0.5, 1, 2, 5, 10].map(speed => <option key={speed} value={speed}>{speed}×</option>)}</select></label>
        <span className="lw-clock"><b>{status.paused ? 'Paused' : 'Running'} · </b>Tick <span data-testid="tick">{snapshot.tick}</span></span>
        <button ref={editButton} className="lw-secondary" disabled={editor.busy} aria-pressed={!!status.editing} onClick={status.editing ? editor.leave : editor.enter}>
          <Paintbrush size={15}/>{status.editing ? 'Done editing' : 'Edit habitat'}</button>
        {!status.editing && <button className="lw-secondary" aria-controls="living-creature-notes" disabled={selectedId === null && !metrics.population}
          onClick={selectedId === null ? firstCreature : () => observer.current?.focus()}><LocateFixed size={15}/>{selectedId === null ? 'Inspect a creature' : 'Creature notes'}</button>}
      </div>
      <SimulationViewport selectedId={selectedId} selectedName={name} highlightedLineageId={selectedFamilyId} onSelect={onSelect} follow={follow} onFollow={onFollow} editor={editor.map} recordedPlace={place}/>
      {place && <div className="lw-place"><span>Recorded location · tick {place.tick}. The map shows the current world.</span>
        <button className="lw-link" onClick={() => setPlace(null)}>Clear marker</button></div>}
      <InterventionNote snapshot={snapshot}/>
      <SeasonalConditions snapshot={snapshot} terrain={terrain} creature={selected}/><HabitatKey terrain={terrain} hasRocks={snapshot.obstacles.length > 0}/>
      {editor.cursor !== null && <LocalObservation cell={editor.cursor} terrain={terrain} snapshot={snapshot}/>}
    </section>
    <aside className="lw-observations">
      {status.editing && <HabitatCreator editor={editor} status={status} snapshot={snapshot}/>}
      {editor.feedback && (status.editing || editor.feedback.error) && <p className={editor.feedback.error ? 'lw-edit-error' : 'lw-edit-feedback'} role={editor.feedback.error ? 'alert' : 'status'}>{editor.feedback.text}</p>}
      <Bookmarks journal={journal} agents={snapshot.agents} selectedId={selectedId} onSelect={inspectCreature} onSelectFamily={inspectFamily}/>
      <div ref={observer} id="living-creature-notes" tabIndex={-1}>{(!status.editing || editor.mode === 'inspect') && <SelectedCreature agent={selected} snapshot={snapshot} journal={journal} onJournalChange={onJournalChange} onFamily={inspectFamily} selectedId={selectedId} population={metrics.population} follow={follow} editing={status.editing} onFollow={() => onFollow(!follow)}
        onNext={() => {
          const index = snapshot.agents.findIndex(agent => agent.id === selectedId);
          const next = snapshot.agents[(index + 1) % snapshot.agents.length];
          if (next) onSelect(next.id);
        }}
        onRelative={inspectCreature} onInspect={firstCreature}/>}</div>
      {selectedId === null && milestone && !status.editing && <div className="lw-news"><span className="lw-overline">Latest milestone · Tick {milestone.tick}</span>
        <button className="lw-link" onClick={() => {
          if ('agentId' in milestone) inspectCreature(milestone.agentId);
          else if (milestone.kind === 'survival') inspectFamily(milestone.lineageId);
        }}>{storyLine(milestone, journal)} <ArrowRight size={14}/></button></div>}
      <div ref={family} tabIndex={-1}>{selectedFamilyId !== null && <FamilyRecord key={selectedFamilyId} id={selectedFamilyId} snapshot={snapshot}
        selectedId={selectedId} journal={journal} onJournalChange={onJournalChange} onInspect={inspectCreature} onClose={() => onSelectFamily(null)}/>}</div>
      {latestEvent && <p className="lw-event">Tick {latestEvent.tick} · {creatureName(journal, latestEvent.agentId)} {eventNames[latestEvent.kind]}.</p>}
      <section className="lw-census"><h2>World census</h2><dl className="lw-vitals">
      <div><dt>Living creatures</dt><dd>{metrics.population}</dd></div><div><dt>Births</dt><dd>{metrics.births}</dd></div><div><dt>Deaths</dt><dd>{metrics.deaths}</dd></div>
      <div><dt>Food sites</dt><dd>{snapshot.food.length}</dd></div>
      <div><dt>Introductions</dt><dd>{metrics.counters.introductions ?? 0}</dd></div>
      </dl></section>
      <details className="lw-world-details"><summary>World details</summary>Seed {snapshot.config.seed} · Habitat ID <code data-testid="world-id">{terrain.id}</code></details>
      <div className="lw-world-actions"><button className="lw-link" onClick={onRestart}><RotateCcw size={14}/>Restart this world</button><button className="lw-link" onClick={onExport}><Download size={14}/>Export result</button></div>
    </aside>
    <div className="lw-log">
      <ObservationGuide/>
      <FieldChronicle journal={journal} snapshot={snapshot} creatureId={selectedId} familyId={selectedFamilyId} onInspect={inspectCreature} onFamily={inspectFamily}
        onPlace={point => { onFollow(false); setPlace(point); map.current?.focus(); }}/>
    </div></div>

    <div className="lw-world-nav">{library}
      {onAuthorChallenge && <button className="lw-link create-challenge-link" data-challenge-entry onClick={onAuthorChallenge}>Create challenge from this world <ArrowRight size={14}/></button>}
    </div>
    <FieldGuide heritable={snapshot.config.controllers.forager.id === 'heritable-forager'}/>
  </main>;
}
