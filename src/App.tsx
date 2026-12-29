import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Activity, ArrowDownToLine, ArrowUpFromLine, ArrowUpRight, BookOpen, ChevronRight, CircleHelp, CirclePause, Dices, FlaskConical, Leaf, Pause, Play, RotateCcw, Save, SkipForward, Sprout, Users, X, Zap } from 'lucide-react';
import { DEFAULT_CONFIG, cloneConfig, validateConfig } from './experiments/config';
import type { ExperimentConfig, ExperimentResult } from './engine/types';
import { compareExperimentEvidence } from './experiments/StudyVerification';
import { MAX_EXPERIMENT_BYTES, parseExperiment, toCSV } from './experiments/experimentFile';
import { download, downloadResult, loadRuns, storeRuns } from './experiments/storage';
import { clearError, exportResult, getStore, onBatchComplete, send, startWorker, stopWorker, suspendLiveWorld, useSimulation } from './store';
import { SimulationViewport } from './components/SimulationViewport';
import { MetricsDashboard } from './components/MetricsDashboard';
import { BUILTIN_CONTROLLERS } from './agents/controllers';
import { ENGINE_VERSION } from './engine/types';
import { freezeAgentStrategy } from './analytics/LineageResearch';
import { useStudy } from './useStudy';
import { LivingWorld, WorldSelection } from './components/LivingWorlds';
import { MyWorlds } from './components/MyWorlds';
import { BIOME_NAMES } from './experiments/livingWorld';
import { usePersonalWorlds } from './usePersonalWorlds';
import { endHabitatEdit, parkPersonalSession, releasePersonalSession } from './store';
import type { WorldCheckpoint } from './engine/Checkpoint';
import { freshWorldSeed, useWorldPreview } from './useWorldPreview';

const ChallengeWorkspace = lazy(() => import('./components/ChallengeWorkspace'));
const ExperimentPanel = lazy(() => import('./components/ExperimentPanel').then(module => ({ default: module.ExperimentPanel })));
const LineageObservatory = lazy(() => import('./components/LineageObservatory').then(module => ({ default: module.LineageObservatory })));
const ControlPanel = lazy(() => import('./components/ControlPanel').then(module => ({ default: module.ControlPanel })));
const AgentInspector = lazy(() => import('./components/AgentInspector').then(module => ({ default: module.AgentInspector })));

const formatTime = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
function browserConfig(input: ExperimentConfig): ExperimentConfig {
  const config = validateConfig(input);
  for (const entry of Object.values(config.controllers)) if (!BUILTIN_CONTROLLERS.some(controller => controller.id === entry.id)) throw new Error(`Controller "${entry.id}" is not registered in this application.`);
  return config;
}
export default function App() {
  const { snapshot, terrain, status, error, epoch, connection } = useSimulation();
  const [workspace, setWorkspace] = useState<'worlds' | 'lab'>('worlds');
  const [challengeSpace, setChallengeSpace] = useState<{source?: WorldCheckpoint; resumeId?: string} | null>(null);
  const [enteringChallenge, setEnteringChallenge] = useState(false);
  const [returnRescueId, setReturnRescueId] = useState<string | null>(null);
  const clearReturnFocus = useCallback(() => setReturnRescueId(null), []);
  const challengeGate = useRef(false);
  const entryControl = useRef('');
  const [showSelection, setShowSelection] = useState(true);
  const preview = useWorldPreview(!challengeSpace && workspace === 'worlds' && showSelection);
  const study = useStudy();
  const [draft, setDraft] = useState<ExperimentConfig>(() => cloneConfig(DEFAULT_CONFIG));
  const [activeConfig, setActiveConfig] = useState<ExperimentConfig>(() => cloneConfig(DEFAULT_CONFIG));
  const [runs, setRuns] = useState<ExperimentResult[]>(loadRuns);
  const [notebook, setNotebook] = useState<'runs' | 'study' | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const notebookButton = useRef<HTMLButtonElement>(null);
  const [notice, setNotice] = useState<string | null>(null), [localError, setLocalError] = useState<string | null>(null);
  const [imported, setImported] = useState<ExperimentResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null), replayExpected = useRef<ExperimentResult | null>(null);
  const importRequest = useRef(0), runsRef = useRef(runs);
  const [unsavedRuns, setUnsavedRuns] = useState<Set<ExperimentResult>>(new Set());
  useEffect(() => {
    const visibility = () => { if (document.hidden) suspendLiveWorld(); };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', suspendLiveWorld);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', suspendLiveWorld);
      ++importRequest.current; stopWorker();
    };
  }, []);
  const [awaitingEpoch, setAwaitingEpoch] = useState<number | null>(null);
  const worldStarting = awaitingEpoch !== null && awaitingEpoch === epoch;
  const worlds = usePersonalWorlds(cp => {
    ++importRequest.current;
    setActiveConfig(cloneConfig(cp.initialConfig));
    setDraft(cloneConfig(cp.config));
    replayExpected.current = null; setImported(null); setAwaitingEpoch(null);
    setWorkspace('worlds'); setShowSelection(false); setNotebook(null);
  }, setNotice, setLocalError);
  const { confirmReplacement, fresh, view, changeView } = worlds;
  const { selectedId, selectedFamilyId: selectedLineageId, follow } = view;
  const setSelectedId = (id: number | null) => changeView({ selectedId: id });
  const setSelectedLineageId = (id: number | null) => changeView({ selectedFamilyId: id });
  const setFollow = (follow: boolean) => changeView({ follow });
  const library = <MyWorlds worlds={worlds.cards} activeId={worlds.active?.id ?? null} dirty={worlds.dirty} busy={worlds.busy}
    onOpen={worlds.open} onRename={worlds.rename} onDuplicate={worlds.duplicate} onExport={worlds.exportWorld}
    onDelete={worlds.remove} onImport={worlds.importWorld}/>;
  async function openChallenges(author = false, resumeId?: string) {
    if (challengeGate.current || worlds.busy || study.running) return;
    challengeGate.current = true;
    setEnteringChallenge(true);
    entryControl.current = document.activeElement?.textContent?.trim() ?? '';
    ++importRequest.current;
    worlds.invalidate(); study.invalidateImport();
    try {
      const source = await parkPersonalSession(author);
      setNotice(null); setLocalError(null); setNotebook(null); setShowHelp(false);
      setChallengeSpace({ source, resumeId });
    } catch (e) {
      setLocalError((e as Error).message);
      challengeGate.current = false;
    } finally { setEnteringChallenge(false); }
  }
  async function leaveChallenges() {
    try { await releasePersonalSession(); }
    catch (e) { setLocalError((e as Error).message); }
    setChallengeSpace(null);
    challengeGate.current = false;
    if (challengeSpace?.resumeId) {
      setReturnRescueId(challengeSpace.resumeId);
      return;
    }
    requestAnimationFrame(() => {
      const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-challenge-entry]')];
      (buttons.find(button => button.textContent?.trim() === entryControl.current) ?? buttons[0])?.focus();
    });
  }
  function openLab() {
    if (getStore().status.editing) void endHabitatEdit().catch(e => setLocalError(e.message));
    worlds.invalidate();
    if (getStore().connection === 'stopped') startWorker(activeConfig);
    setWorkspace('lab');
  }
  function openWorlds() {
    ++importRequest.current;
    setNotebook(null);
    if (!activeConfig.world.habitat) setShowSelection(true);
    setWorkspace('worlds');
  }
  const { invalidate: invalidateWorld } = worlds;
  const chooseAnotherWorld = useCallback(() => {
    invalidateWorld();
    suspendLiveWorld();
    if (getStore().status.editing) void endHabitatEdit().catch(e => setLocalError(e.message));
    setShowSelection(true);
  }, [invalidateWorld]);
  const saveRun = useCallback((result: ExperimentResult) => {
    const next = [...runsRef.current, result].slice(-8);
    runsRef.current = next;
    setRuns(next);
    setNotice(null);
    try {
      storeRuns(next);
      setUnsavedRuns(new Set());
      setNotice(`Run saved · ${result.summary.population} agents at tick ${result.ticks.toLocaleString()}`);
      return true;
    } catch (e) {
      setUnsavedRuns(old => new Set(next.filter(run => old.has(run) || run === result)));
      setLocalError(`Run unsaved. ${(e as Error).message}`);
      return false;
    }
  }, []);
  useEffect(() => onBatchComplete(result => {
    const saved = saveRun(result);
    if (replayExpected.current) {
      const [difference] = compareExperimentEvidence(replayExpected.current, result);
      if (difference) setLocalError(`Replay differs at ${difference.field}. Saved ${difference.saved}, recomputed ${difference.recomputed}.`);
      else if (saved) setNotice('Replay matched all saved measurements.');
      replayExpected.current = null;
    }
  }), [saveRun]);
  useEffect(() => { if (!notice) return; const timeout = setTimeout(() => setNotice(null), 6000); return () => clearTimeout(timeout); }, [notice]);
  useEffect(() => {
    if (!notebook && !showHelp) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
    const focusable = () => [...(dialog()?.querySelectorAll<HTMLElement>('button, input, select, a[href], [tabindex="0"]') ?? [])].filter(item => !item.matches(':disabled') && item.getClientRects().length > 0);
    const initialFocus = () => { const first = focusable()[0]; if (first) { first.focus(); observer.disconnect(); } };
    const observer = new MutationObserver(initialFocus);
    observer.observe(document.body, { childList: true, subtree: true });
    initialFocus();
    const trap = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setNotebook(null); setShowHelp(false); }
      if (event.key !== 'Tab') return;
      const items = focusable(), first = items[0], last = items.at(-1);
      if (!items.length) return;
      if (event.shiftKey && (document.activeElement === first || !dialog()?.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !dialog()?.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', trap);
    return () => {
      observer.disconnect();
      document.removeEventListener('keydown', trap);
      if (previous?.isConnected && previous !== document.body) previous.focus();
      else if (notebook) notebookButton.current?.focus();
    };
  }, [notebook, showHelp]);
  // Releasing a personal world also drops its recovery checkpoint. Only do
  // that once the worker has accepted the replacement command for delivery.
  const acceptReplacement = useCallback((config: ExperimentConfig, replay: ExperimentResult | null) => {
    fresh(config.world.habitat ? BIOME_NAMES[config.world.habitat.biome] : undefined);
    ++importRequest.current;
    setActiveConfig(cloneConfig(config));
    setDraft(cloneConfig(config));
    setLocalError(null);
    replayExpected.current = replay;
  }, [fresh]);
  const restart = useCallback((config: ExperimentConfig, play = false) => {
    try {
      const clean = browserConfig(config);
      if (!confirmReplacement()) return false;
      const state = getStore();
      if (state.connection === 'failed' || state.connection === 'stopped') {
        startWorker(clean, !play);
        if (getStore().connection !== 'starting') return false;
      } else if (!send({ type: play ? 'init' : 'reset', config: clean })) return false;
      acceptReplacement(clean, null);
      return true;
    } catch (e) { setLocalError((e as Error).message); return false; }
  }, [confirmReplacement, acceptReplacement]);
  function startWorld(config: ExperimentConfig) {
    const previous = getStore().epoch;
    if (restart(config, true)) {
      setAwaitingEpoch(previous);
      setShowSelection(false);
    }
  }
  const newSeed = useCallback(() => restart({ ...activeConfig, seed: crypto.getRandomValues(new Uint32Array(1))[0] }), [activeConfig, restart]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (challengeGate.current || getStore().status.editing || event.defaultPrevented) return;
      if (event.key === 'Escape' && (notebook || showHelp)) { setNotebook(null); setShowHelp(false); return; }
      if (event.target instanceof HTMLElement && (['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName) || event.target.isContentEditable || (event.code === 'Space' && event.target.closest('button, summary, a[href]')))) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (notebook || showHelp || (workspace === 'worlds' && showSelection)) return;
      if (event.key === 'Escape') { changeView({ selectedId: null, selectedFamilyId: null, follow: false }); return; }
      if (event.code === 'Space') { event.preventDefault(); const s = getStore().status; send({ type: 'pause', paused: s.batchRemaining > 0 ? true : !s.paused }); }
      else if (event.key.toLowerCase() === 'r') restart(activeConfig, workspace === 'worlds');
      else if (event.key.toLowerCase() === 'n') {
        if (workspace === 'lab') newSeed();
        else { preview.select(activeConfig.world.habitat?.biome ?? 'meadow', freshWorldSeed()); chooseAnotherWorld(); }
      }
      else if (event.key === '.') send({ type: 'step' });
    };
    window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler);
  }, [activeConfig, restart, newSeed, notebook, showHelp, workspace, showSelection, preview.select, changeView, chooseAnotherWorld]);
  async function exportData(kind: 'json' | 'csv' | 'save') {
    try {
      const result = await exportResult();
      const name = `traittide-${result.config.seed}-${result.ticks}`;
      if (kind === 'save') saveRun(result);
      else if (kind === 'csv') download(`${name}.csv`, toCSV(result), 'text/csv');
      else {
        const warning = downloadResult(`${name}.json`, result);
        if (warning) setLocalError(warning);
      }
    }
    catch (e) { setLocalError((e as Error).message); }
  }
  const runBatch = (ticks: number, result?: ExperimentResult) => {
    try {
      const config = browserConfig(result?.config ?? draft);
      if (!confirmReplacement()) return;
      setNotebook(null);
      if (!send({ type: 'batch', config, ticks, commands: result?.commands })) return;
      acceptReplacement(config, result ?? null);
    } catch (e) { setLocalError((e as Error).message); }
  };
  const displayedError = connection === 'failed' ? (error ?? localError) : (localError ?? error);
  const metrics = snapshot?.metrics, busy = status.batchRemaining > 0;
  return <div className={workspace === 'worlds' || challengeSpace ? 'app-shell living-shell' : 'app-shell'}>
    <header className="app-header">
      <a className="brand" href="#" aria-label="TraitTide home" onClick={event => { event.preventDefault(); if (!challengeGate.current) openWorlds(); }}><span className="brand-symbol"><Sprout size={24}/></span><strong>Trait<span>Tide</span></strong></a>
      <nav aria-label="Workspace">
        <button disabled={!!challengeSpace || enteringChallenge} aria-current={!challengeSpace && workspace === 'worlds' ? 'page' : undefined} className={!challengeSpace && workspace === 'worlds' ? 'nav-active' : ''} title={challengeSpace ? 'Return from the challenge to resume this workspace' : undefined} onClick={openWorlds}><Leaf size={15}/> Living Worlds</button>
        <button data-challenge-entry disabled={!!challengeSpace || enteringChallenge || worlds.busy || busy || study.running} aria-current={challengeSpace ? 'page' : undefined} className={challengeSpace ? 'nav-active' : ''} onClick={() => void openChallenges()}><Sprout size={15}/> Challenges</button>
        <button disabled={!!challengeSpace || enteringChallenge} aria-current={!challengeSpace && workspace === 'lab' && !notebook ? 'page' : undefined} className={!challengeSpace && workspace === 'lab' && !notebook ? 'nav-active' : ''} onClick={() => { setNotebook(null); openLab(); }}><FlaskConical size={15}/> Lab</button>
        {!challengeSpace && workspace === 'lab' && <button ref={notebookButton} className={notebook ? 'nav-active' : ''} onClick={() => setNotebook('runs')}><BookOpen size={15}/> Experiments <span className="count-chip">{runs.length}</span></button>}
      </nav>
      <div className="header-right"><button className="icon-button" disabled={!!challengeSpace} aria-label="Help and shortcuts" onClick={() => setShowHelp(true)}><CircleHelp size={19}/></button></div>
    </header>
    {!challengeSpace && workspace === 'lab' && <>
    <div className="workspace-heading"><div><div className="breadcrumb">WORKSPACE <ChevronRight size={11}/> ECOSYSTEM LAB</div><h1>Ecosystem Lab<span>Measure a world. Compare repeatable runs.</span></h1></div><div className="workspace-actions"><button className="secondary" onClick={() => fileRef.current?.click()}><ArrowUpFromLine size={15}/> Import</button><button className="secondary" title="Download current run with configuration, metrics, and command log" onClick={() => exportData('json')} disabled={!snapshot}><ArrowDownToLine size={15}/> Export</button><button className="primary" onClick={() => exportData('save')} disabled={!snapshot}><Save size={15}/> Save run</button></div></div>
    <input ref={fileRef} hidden type="file" accept=".json,application/json" aria-label="Import experiment JSON" onChange={async event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      const request = ++importRequest.current;
      const session = getStore().epoch;
      const owned = () => request === importRequest.current && getStore().epoch === session;
      if (!file) return;
      setNotice(null);
      setLocalError(null);
      try {
        if (file.size > MAX_EXPERIMENT_BYTES) throw new Error('File exceeds the 20 MB limit.');
        const text = await file.text();
        if (!owned()) return;
        const parsed = parseExperiment(text);
        setDraft(browserConfig(parsed.config));
        setImported(parsed.result ?? null);
        setNotice(parsed.result ? 'Result imported. Apply configuration, or reproduce its command sequence in Experiments.' : 'Configuration imported as a draft. Apply & restart to use it.');
      } catch (e) { if (owned()) setLocalError((e as Error).message); }
    }}/>
    </>}
    {displayedError && <div className="error-banner" role="alert"><strong>{workspace === 'worlds' ? 'World needs attention' : 'Experiment needs attention'}</strong><span>{displayedError}</span><button aria-label="Dismiss error" onClick={() => { setLocalError(null); clearError(); }}><X size={16}/></button></div>}
    {!challengeSpace && connection === 'failed' && worlds.active?.fallback && <button className="secondary" onClick={() => worlds.exportWorld()}>Export last captured world</button>}
    {!challengeSpace && connection === 'failed' && <button className="secondary" onClick={() => workspace === 'worlds' && activeConfig.world.habitat ? startWorld(activeConfig) : restart(activeConfig)}>Restart simulation worker</button>}
    {notice && <div className="toast" role="status"><span className="tiny-dot"/>{notice}<button aria-label="Dismiss notification" onClick={() => setNotice(null)}><X size={14}/></button></div>}
    <Suspense fallback={<main className="lw-page" role="status">Opening workspace…</main>}>
    {challengeSpace ? <ChallengeWorkspace returnLabel={workspace === 'lab' ? 'Return to Lab' : undefined} source={challengeSpace.source} resumeId={challengeSpace.resumeId} onExit={() => void leaveChallenges()}/> : workspace === 'worlds' ? (
      showSelection ? <WorldSelection onStudy={() => { openLab(); setNotebook('study'); }} onAdopt={worlds.adopt} onChallenge={worlds.busy || busy || study.running || enteringChallenge ? undefined : id => void openChallenges(false, id)} focusRescue={returnRescueId} afterFocus={clearReturnFocus} worlds={worlds.cards} onContinue={worlds.open} opening={worlds.busy || enteringChallenge || busy} library={library} preview={preview} onStart={startWorld} hasActive={!!snapshot && connection === 'ready'}
        onReturn={activeConfig.world.habitat && snapshot && connection === 'ready' ? () => setShowSelection(false) : undefined}/> :
      snapshot && terrain && !worldStarting && connection === 'ready' ?
        <LivingWorld onAuthorChallenge={worlds.busy || busy || study.running ? undefined : () => void openChallenges(true)} key={epoch} journal={view.journal} onJournalChange={journal => changeView({ journal })}
          selectedFamilyId={selectedLineageId} onSelectFamily={setSelectedLineageId} library={library} worldName={worlds.active?.name ?? activeConfig.name} draftName={worlds.draftName} onNameChange={worlds.changeName} dirty={worlds.dirty}
          saving={worlds.busy} onSave={worlds.save} onExportWorld={() => worlds.exportWorld()} snapshot={snapshot} terrain={terrain} status={status} selectedId={selectedId} onSelect={setSelectedId}
          follow={follow} onFollow={setFollow} onChoose={chooseAnotherWorld} onRestart={() => startWorld(activeConfig)} onExport={() => exportData('json')}/> :
        <main className="lw-page"><p role="status">{connection === 'failed' ? 'The world stopped.' : 'Starting the selected habitat…'}</p>
          <button className="lw-secondary" onClick={() => setShowSelection(true)}>Choose another world</button></main>
    ) : <><main className="workstation">
      <ControlPanel draft={draft} setDraft={setDraft} current={snapshot?.config ?? activeConfig} epoch={epoch} dirty={JSON.stringify(draft) !== JSON.stringify(activeConfig)} onApply={() => restart(draft)} onLive={values => { if (send({ type: 'environment', values })) setNotice('Environment change sent to the simulation.'); }} busy={busy || connection === 'starting'}/>
      <div className="center-column"><section className="world-panel"><div className="world-heading"><div className="world-title"><span className="world-icon"><Leaf size={18}/></span><div><h2>{activeConfig.name}</h2><p>Seed {activeConfig.seed} <i/> {activeConfig.world.width} × {activeConfig.world.height} units</p></div></div><span className={`status-badge ${status.paused && !busy ? 'paused' : ''}`}><span className="tiny-dot"/>{busy ? 'FIXED-LENGTH RUN' : status.paused ? 'PAUSED' : 'RUNNING'}</span></div>
        <SimulationViewport selectedId={selectedId} onSelect={setSelectedId} follow={follow} onFollow={setFollow} highlightedLineageId={selectedLineageId}/>
        {metrics && metrics.population === 0 && <div className="extinction-note">No living agents. Inspect the metrics or adjust conditions and restart.</div>}
        <div className="playback-bar"><div className="transport"><button className="play-button" aria-label={busy ? 'Stop fixed-length run' : status.paused ? 'Resume simulation' : 'Pause simulation'} title="Space · pause/resume" onClick={() => send({ type: 'pause', paused: busy ? true : !status.paused })}>{busy || !status.paused ? <Pause size={16} fill="currentColor"/> : <Play size={16} fill="currentColor"/>}</button><button className="icon-button" aria-label="Single step" title=". · one fixed tick" onClick={() => send({ type: 'step' })}><SkipForward size={17}/></button><button className="icon-button" aria-label="Restart experiment" title="R · restart with the same seed" onClick={() => restart(activeConfig)}><RotateCcw size={16}/></button><button className="icon-button" aria-label="Restart with new seed" title="N · restart with a new seed" onClick={newSeed}><Dices size={16}/></button></div><span className="playback-divider"/><div className="speed-controls" aria-label="Simulation speed">{[0.25, 0.5, 1, 2, 5, 10].map(speed => <button key={speed} className={status.speed === speed ? 'active' : ''} aria-pressed={status.speed === speed} onClick={() => send({ type: 'speed', speed })}>{speed}×</button>)}</div><div className="simulation-time"><strong data-testid="sim-time">{formatTime(snapshot?.time ?? 0)}</strong><span>TICK <b data-testid="tick">{(snapshot?.tick ?? 0).toLocaleString()}</b></span></div></div>
        {busy && <div className="batch-progress"><div style={{ width: `${(1 - status.batchRemaining / status.batchTarget) * 100}%` }}/><span>{status.batchRemaining.toLocaleString()} ticks remaining</span></div>}
      </section>
      {metrics ? <><div className="metric-strip"><div><span><Users size={14}/> Total population</span><strong data-testid="population">{metrics.population.toLocaleString()}<small className={metrics.population >= activeConfig.agents.population ? 'positive' : 'negative'}>{metrics.population - activeConfig.agents.population >= 0 ? '+' : ''}{metrics.population - activeConfig.agents.population}</small></strong><p>agents in the ecosystem</p></div><div><span><Zap size={14}/> Mean energy</span><strong>{metrics.averageEnergy.toFixed(1)}<small>u</small></strong><p>median {metrics.medianEnergy.toFixed(1)} units</p></div><div><span><Leaf size={14}/> Resource reserve</span><strong>{Math.round(metrics.totalFoodEnergy).toLocaleString()}<small>u</small></strong><p>{metrics.availableFood} active food sources</p></div><div><span><Activity size={14}/> Life cycles</span><strong><span className="positive">+{metrics.births}</span><em>/</em><span className="negative">−{metrics.deaths}</span></strong><p>births & deaths this run</p></div></div><MetricsDashboard metrics={metrics} history={snapshot!.history}/></> : <div className="loading-state"><Activity size={20}/> Initializing seeded world…</div>}
      {snapshot?.genetics && snapshot.geneticsResearch && <LineageObservatory familyBookmarks={view.journal.families} key={epoch} snapshot={snapshot} selectedLineageId={selectedLineageId} selectedAgentId={selectedId} onLineage={id => changeView({ selectedFamilyId: id, selectedId: null, follow: false })} onInspect={setSelectedId} onExport={() => exportData('json')} onFreeze={agent => {
        try { const config = freezeAgentStrategy(snapshot.config, agent); download(`traittide-agent-${agent.id}-lineage-${agent.lineageId}.json`, JSON.stringify(config, null, 2)); setNotice(`Agent #${agent.id} strategy exported as a fixed evolved-forager configuration.`); }
        catch (e) { setLocalError((e as Error).message); }
      }}/ >}
      <div className="research-strip"><BookOpen size={16}/><p><strong>Follow the evidence.</strong> Change a condition. Save a run. Compare what survives.</p><button onClick={() => setNotebook('runs')}>Open notebook <ArrowUpRight size={15}/></button></div>
      </div>
      {metrics && <AgentInspector chronicle={snapshot!.chronicle} observedName={view.journal.creatures.find(row => row.id === selectedId)?.name} onFamily={setSelectedLineageId} agent={snapshot!.agents.find(a => a.id === selectedId)} selectedId={selectedId} metrics={metrics} agents={snapshot!.agents} onSelect={setSelectedId} follow={follow} onFollow={() => setFollow(!follow)}/>}
    </main>
    <footer className="app-footer"><span><span className="tiny-dot"/> {connection === 'ready' ? 'Worker connected' : 'Worker ' + connection} <i/> Engine {ENGINE_VERSION} <i/> Fixed Δt {(activeConfig.simulation.fixedDeltaTime * 1000).toFixed(2)} ms</span><span>{status.tps.toFixed(0)} ticks/s <i/> {status.tickMs.toFixed(2)} ms/tick <i/> <button onClick={() => { try { download(`traittide-config-${draft.seed}.json`, JSON.stringify(validateConfig(draft), null, 2)); } catch (e) { setLocalError((e as Error).message); } }}>Save config</button><button onClick={() => exportData('csv')}>Export CSV</button></span></footer>
    </>}
    {notebook && <ExperimentPanel initialTab={notebook} unsaved={unsavedRuns} study={study} runs={runs} config={draft} busy={busy || connection !== 'ready'} imported={imported} onClose={() => setNotebook(null)} onRun={ticks => runBatch(ticks)} onReplay={r => runBatch(r.ticks, r)} onRemove={index => { const next = runs.filter((_, i) => i !== index); runsRef.current = next; setRuns(next); try { storeRuns(next); setUnsavedRuns(new Set()); } catch (e) { setLocalError((e as Error).message); } }}/ >}
    </Suspense>
    {showHelp && <div className="modal-backdrop" onClick={() => setShowHelp(false)}>
      <section className="help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={e => e.stopPropagation()}>
        <div className="modal-header"><div><span className="eyebrow">TRAITTIDE</span><h2 id="help-title">An experimental artificial-life sandbox</h2></div>
          <button className="icon-button" aria-label="Close help" onClick={() => setShowHelp(false)}><X size={18}/></button></div>
        <p>Animals act on what they sense nearby. Finding berries restores energy. Moving costs energy, and parents share their reserves with their young.</p>
        <div className="help-grid">
          <div><Sprout size={20}/><h3>Investigate Pip</h3><p>In Living Worlds, compare two versions of Clover Hollow. Follow Pip, rewind and move one berry patch to help all eight survive. Meet Clover &amp; Bramble opens a shorter story.</p></div>
          <div><Leaf size={20}/><h3>Follow a family</h3><p>In a sandbox, pause and inspect a creature. Name it, bookmark it and follow its relatives. Edit habitat lets you plant food or create a refuge.</p></div>
          <div><Save size={20}/><h3>Come back tomorrow</h3><p>Save world keeps the population and your names in this browser. Time stops while you’re away. Export world makes a portable copy.</p></div>
          <div><FlaskConical size={20}/><h3>Test an idea in Lab</h3><p>Inspect measurements from the open sandbox. Open Paired study to compare the same founders with mutation on and off. Export the measurements and verify them by replay.</p></div>
        </div>
        <div className="shortcut-row"><span><CirclePause size={14}/> Sandbox &amp; Lab</span><span><kbd>Space</kbd> Pause / resume</span><span><kbd>.</kbd> Step</span>
          <span><kbd>R</kbd> Restart</span><span><kbd>N</kbd> New seed</span><span><kbd>Esc</kbd> Deselect</span></div>
        <p className="parameter-note">The animals use simplified rules. Outcomes describe this model and can change with the seed, starting conditions or timing of your actions.</p>
        <button className="primary" onClick={() => setShowHelp(false)}>Start exploring <ArrowUpRight size={15}/></button>
      </section>
    </div>}
  </div>;
}
