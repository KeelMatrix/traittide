import { useEffect, useRef, useState } from 'react';
import { Expand, Eye, Grid2X2, LocateFixed, Minus, Plus, Route, Tag } from 'lucide-react';
import { CanvasRenderer, type RenderOptions } from '../rendering/CanvasRenderer';
import { getStore, subscribeSimulation } from '../store';

interface Props { selectedId: number | null; highlightedLineageId?: number | null; onSelect(id: number | null): void; follow: boolean; onFollow(value: boolean): void }
export function SimulationViewport({ selectedId, highlightedLineageId = null, onSelect, follow, onFollow }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null), hostRef = useRef<HTMLDivElement>(null), rendererRef = useRef<CanvasRenderer | null>(null);
  const redraw = useRef(() => {});
  const [options, setOptions] = useState({ trails: true, perception: false, grid: false, labels: false });
  const [fps, setFps] = useState(0), [zoom, setZoom] = useState(100);
  const latest = useRef<RenderOptions>({ ...options, selectedId, highlightedLineageId, follow });
  latest.current = { ...options, selectedId, highlightedLineageId, follow };
  const onSelectRef = useRef(onSelect), onFollowRef = useRef(onFollow); onSelectRef.current = onSelect; onFollowRef.current = onFollow;
  useEffect(() => {
    const canvas = canvasRef.current!, host = hostRef.current!, renderer = new CanvasRenderer(canvas); rendererRef.current = renderer;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0, frames = 0, start = performance.now(), epoch = -1, lastSnapshotTick = -1;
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
        renderer.render(snapshot, { ...latest.current, terrain: current.terrain, reducedMotion: motion.matches, paused: current.status.paused, batchRunning: current.status.batchRemaining > 0 }, now);
        if (renderer.camera.zoom !== previousZoom) setZoom(Math.round(renderer.camera.zoom * 100));
        lastSnapshotTick = snapshot.tick;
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
    let drag: { x: number; y: number; moved: number } | null = null;
    const down = (event: PointerEvent) => { if (event.button !== 0) return; drag = { x: event.clientX, y: event.clientY, moved: 0 }; canvas.setPointerCapture(event.pointerId); };
    const move = (event: PointerEvent) => {
      if (!drag) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = event.clientX; drag.y = event.clientY;
      if (drag.moved > 3) { renderer.camera.pan(dx, dy); if (latest.current.follow) onFollowRef.current(false); invalidate(); }
    };
    const up = (event: PointerEvent) => {
      if (!drag) return;
      if (drag.moved < 5 && lastSnapshotTick >= 0) { const rect = canvas.getBoundingClientRect(), snapshot = getStore().snapshot; if (snapshot) onSelectRef.current(renderer.pick(event.clientX - rect.left, event.clientY - rect.top, snapshot)); }
      drag = null;
    };
    const wheel = (event: WheelEvent) => { event.preventDefault(); const rect = canvas.getBoundingClientRect(); renderer.camera.zoomAt(Math.exp(-event.deltaY * 0.001), event.clientX - rect.left, event.clientY - rect.top); setZoom(Math.round(renderer.camera.zoom * 100)); invalidate(); };
    const cancel = () => { drag = null; };
    canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', cancel); canvas.addEventListener('wheel', wheel, { passive: false });
    return () => { unsubscribe(); redraw.current = () => {}; cancelAnimationFrame(frame); observer.disconnect(); motion.removeEventListener('change', invalidate); canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', cancel); canvas.removeEventListener('wheel', wheel); rendererRef.current = null; };
  }, []);
  useEffect(() => { redraw.current(); }, [selectedId, highlightedLineageId, follow, options]);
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
      <canvas ref={canvasRef} aria-label="Interactive ecosystem. Click an agent to inspect, drag to pan, scroll to zoom." role="img" />
      <div className="world-label"><span className="pulse-dot"/> {getStore().status.paused ? 'PAUSED' : 'LIVE'} <span className="world-divider"/> {highlightedLineageId === null ? (getStore().terrain?.biome.toUpperCase() ?? 'ENVIRONMENT') : <span role="status">Lineage #{highlightedLineageId} highlighted</span>}</div>
      <div className="performance"><span>{fps} <small>FPS</small></span><span>{zoom}<small>%</small></span></div>
      <div className="view-tools">
        {([{ key: 'trails', label: 'Movement trails', Icon: Route }, { key: 'perception', label: 'Selected agent perception', Icon: Eye }, { key: 'grid', label: 'Spatial grid', Icon: Grid2X2 }, { key: 'labels', label: 'Agent labels', Icon: Tag }] as const).map(({ key, label, Icon }) => <button key={key} className={`icon-button ${options[key] ? 'active' : ''}`} title={label} aria-label={label} aria-pressed={options[key]} onClick={() => toggle(key)}><Icon size={16}/></button>)}
        <span className="tool-divider"/>
        <button className="icon-button" title="Fit world" aria-label="Fit world" onClick={() => { const s = getStore().snapshot, renderer = rendererRef.current; if (s && renderer) { renderer.fit(s); setZoom(Math.round(renderer.camera.zoom * 100)); } onFollow(false); redraw.current(); }}><Expand size={16}/></button>
        <button className={`icon-button ${follow ? 'active' : ''}`} title="Follow selected agent" aria-label="Follow selected agent" aria-pressed={follow} disabled={selectedId === null} onClick={() => onFollow(!follow)}><LocateFixed size={16}/></button>
      </div>
      <div className="canvas-hint"><span>↖</span> Click to inspect <i/> Drag to pan <i/> Scroll to zoom</div>
      <div className="zoom-tools"><button aria-label="Zoom out" onClick={() => zoomBy(0.8)}><Minus size={15}/></button><button aria-label="Zoom in" onClick={() => zoomBy(1.25)}><Plus size={15}/></button></div>
    </div>
  </div>;
}
