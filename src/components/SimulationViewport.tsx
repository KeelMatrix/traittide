import { useEffect, useRef, useState } from 'react';
import { Expand, Eye, Grid2X2, LocateFixed, Minus, Plus, Route, Tag } from 'lucide-react';
import { CanvasRenderer, type RenderOptions } from '../rendering/CanvasRenderer';
import { getStore, subscribeSimulation } from '../store';
import { bindHabitatMap, type HabitatMapTools } from './habitatMapInput';
import type { RecordedPlace } from './FieldChronicle';

interface Props { selectedId: number | null; selectedName?: string; highlightedLineageId?: number | null; onSelect(id: number | null): void; follow: boolean; onFollow(value: boolean): void; editor?: HabitatMapTools; recordedPlace?: RecordedPlace | null }
export function SimulationViewport({ selectedId, selectedName, highlightedLineageId = null, onSelect, follow, onFollow, editor, recordedPlace }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null), hostRef = useRef<HTMLDivElement>(null), rendererRef = useRef<CanvasRenderer | null>(null);
  const redraw = useRef(() => {});
  const input = useRef<ReturnType<typeof bindHabitatMap> | null>(null);
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const [options, setOptions] = useState({ trails: true, perception: false, grid: false, labels: false });
  const [fps, setFps] = useState(0), [zoom, setZoom] = useState(100);
  const latest = useRef<RenderOptions>({ ...options, selectedId, highlightedLineageId, follow });
  latest.current = { ...options, selectedId, highlightedLineageId, follow, recordedPlace,
    names: selectedId !== null && selectedName && !editor ? [{ id: selectedId, name: selectedName }] : undefined };
  const onSelectRef = useRef(onSelect), onFollowRef = useRef(onFollow); onSelectRef.current = onSelect; onFollowRef.current = onFollow;
  useEffect(() => {
    const canvas = canvasRef.current!, host = hostRef.current!, renderer = new CanvasRenderer(canvas); rendererRef.current = renderer;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0, frames = 0, start = performance.now(), epoch = -1;
    const observer = new ResizeObserver(() => {
      renderer.resize(host.clientWidth, host.clientHeight);
      const snapshot = getStore().snapshot;
      if (snapshot && !latest.current.follow) renderer.fit(snapshot);
      setZoom(Math.round(renderer.camera.zoom * 100));
      invalidate();
    });
    observer.observe(host);
    const render = (now: number) => {
      frame = 0;
      const current = getStore(), snapshot = current.snapshot;
      if (snapshot) {
        if (epoch !== current.epoch) { renderer.fit(snapshot); renderer.reset(); setZoom(Math.round(renderer.camera.zoom * 100)); epoch = current.epoch; }
        const previousZoom = renderer.camera.zoom;
        renderer.render(snapshot, { ...latest.current, terrain: current.terrain, brush: input.current?.brush(), reducedMotion: motion.matches, paused: current.status.paused, batchRunning: current.status.batchRemaining > 0 }, now);
        if (renderer.camera.zoom !== previousZoom) setZoom(Math.round(renderer.camera.zoom * 100));
      }
      frames++;
      if (now - start > 1000) { setFps(Math.round(frames * 1000 / (now - start))); setZoom(Math.round(renderer.camera.zoom * 100)); frames = 0; start = now; }
      if (snapshot && (!current.status.paused || current.status.batchRemaining > 0)) {
        if (!motion.matches) invalidate();
      } else { setFps(0); frames = 0; start = now; }
    };
    function invalidate() { if (!frame) frame = requestAnimationFrame(render); }
    redraw.current = invalidate;
    motion.addEventListener('change', invalidate);
    const unsubscribe = subscribeSimulation(invalidate);
    invalidate();
    input.current = bindHabitatMap(canvas, renderer.camera, {
      terrain: () => getStore().terrain,
      tools: () => editorRef.current,
      inspect: (x, y) => { const snapshot = getStore().snapshot; if (snapshot) onSelectRef.current(renderer.pick(x, y, snapshot)); },
      unfollow: () => { if (latest.current.follow) onFollowRef.current(false); },
      zoomChanged: () => setZoom(Math.round(renderer.camera.zoom * 100)),
      invalidate,
    });
    return () => { unsubscribe(); redraw.current = () => {}; cancelAnimationFrame(frame); observer.disconnect(); motion.removeEventListener('change', invalidate); input.current?.dispose(); input.current = null; rendererRef.current = null; };
  }, []);
  useEffect(() => { input.current?.cancel(); }, [editor?.mode, editor?.size]);
  useEffect(() => { redraw.current(); }, [selectedId, selectedName, highlightedLineageId, follow, options, editor?.mode]);
  useEffect(() => {
    const camera = rendererRef.current?.camera;
    if (camera && recordedPlace) {
      camera.x = recordedPlace.x; camera.y = recordedPlace.y;
      camera.zoom = Math.max(camera.zoom, 1.25);
      setZoom(Math.round(camera.zoom * 100));
    }
    redraw.current();
  }, [recordedPlace]);
  const zoomBy = (factor: number) => {
    const camera = rendererRef.current?.camera;
    if (!camera) return;
    camera.zoomAt(factor, camera.width / 2, camera.height / 2);
    setZoom(Math.round(camera.zoom * 100));
    redraw.current();
  };
  const toggle = (key: keyof typeof options) => setOptions(o => ({ ...o, [key]: !o[key] }));
  return <div className="viewport-shell">
    <div className="viewport" ref={hostRef}>
      <canvas ref={canvasRef} tabIndex={editor ? 0 : undefined} data-map-mode={editor?.mode} aria-label={editor ? 'Habitat editing map' : 'Interactive ecosystem. Click an agent to inspect, drag to pan, scroll to zoom.'} role={editor ? 'application' : 'img'} aria-describedby={editor ? 'habitat-map-instructions' : undefined}/>
      <div className="world-label"><span className="pulse-dot"/> {getStore().status.paused ? 'PAUSED' : 'LIVE'} <span className="world-divider"/> {highlightedLineageId === null ? (getStore().terrain?.biome.toUpperCase() ?? 'ENVIRONMENT') : <span role="status">Lineage #{highlightedLineageId} highlighted</span>}</div>
      <div className="performance"><span>{fps} <small>FPS</small></span><span>{zoom}<small>%</small></span></div>
      <div className="view-tools">
        {([{ key: 'trails', label: 'Movement trails', Icon: Route }, { key: 'perception', label: 'Selected agent perception', Icon: Eye }, { key: 'grid', label: 'Spatial grid', Icon: Grid2X2 }, { key: 'labels', label: 'Agent labels', Icon: Tag }] as const).map(({ key, label, Icon }) => <button key={key} className={`icon-button ${options[key] ? 'active' : ''}`} title={label} aria-label={label} aria-pressed={options[key]} onClick={() => toggle(key)}><Icon size={16}/></button>)}
        <span className="tool-divider"/>
        <button className="icon-button" title="Fit world" aria-label="Fit world" onClick={() => { const s = getStore().snapshot, renderer = rendererRef.current; if (s && renderer) { renderer.fit(s); setZoom(Math.round(renderer.camera.zoom * 100)); } onFollow(false); redraw.current(); }}><Expand size={16}/></button>
        <button className={`icon-button ${follow ? 'active' : ''}`} title="Follow selected agent" aria-label="Follow selected agent" aria-pressed={follow} disabled={selectedId === null || !!editor} onClick={() => onFollow(!follow)}><LocateFixed size={16}/></button>
      </div>
      <div className="canvas-hint">{editor ? editor.mode === 'brush' ? 'Drag to brush · Esc to cancel' : editor.mode === 'pan' ? 'Drag to pan' : 'Click a creature to inspect' : <><span>↖</span> Click to inspect <i/> Drag to pan <i/> Scroll to zoom</>}</div>
      <div className="zoom-tools"><button aria-label="Zoom out" onClick={() => zoomBy(0.8)}><Minus size={15}/></button><button aria-label="Zoom in" onClick={() => zoomBy(1.25)}><Plus size={15}/></button></div>
    </div>
  </div>;
}
