import { useEffect, useRef, useState } from 'react';
import { Expand, Eye, Grid2X2, LocateFixed, Minus, Plus, Route, Tag } from 'lucide-react';
import { CanvasRenderer, type RenderOptions } from '../rendering/CanvasRenderer';
import { getStore } from '../store';

interface Props { selectedId: number | null; highlightedLineageId?: number | null; onSelect(id: number | null): void; follow: boolean; onFollow(value: boolean): void }
export function SimulationViewport({ selectedId, highlightedLineageId = null, onSelect, follow, onFollow }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null), hostRef = useRef<HTMLDivElement>(null), rendererRef = useRef<CanvasRenderer | null>(null);
  const [options, setOptions] = useState({ trails: true, perception: false, grid: false, labels: false });
  const [fps, setFps] = useState(0), [zoom, setZoom] = useState(100);
  const latest = useRef<RenderOptions>({ ...options, selectedId, highlightedLineageId, follow });
  latest.current = { ...options, selectedId, highlightedLineageId, follow };
  const onSelectRef = useRef(onSelect), onFollowRef = useRef(onFollow); onSelectRef.current = onSelect; onFollowRef.current = onFollow;
  useEffect(() => {
    const canvas = canvasRef.current!, host = hostRef.current!, renderer = new CanvasRenderer(canvas); rendererRef.current = renderer;
    let frame = 0, frames = 0, start = performance.now(), epoch = -1, lastSnapshotTick = -1;
    const observer = new ResizeObserver(() => { renderer.resize(host.clientWidth, host.clientHeight); const snapshot = getStore().snapshot; if (snapshot) renderer.fit(snapshot); });
    observer.observe(host);
    const render = (now: number) => {
      const current = getStore(), snapshot = current.snapshot;
      if (snapshot) {
        if (epoch !== current.epoch) { renderer.fit(snapshot); renderer.reset(); epoch = current.epoch; }
        renderer.render(snapshot, { ...latest.current, paused: current.status.paused, batchRunning: current.status.batchRemaining > 0 }, now);
        lastSnapshotTick = snapshot.tick;
      }
      frames++;
      if (now - start > 1000) { setFps(Math.round(frames * 1000 / (now - start))); setZoom(Math.round(renderer.camera.zoom * 100)); frames = 0; start = now; }
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    let drag: { x: number; y: number; moved: number } | null = null;
    const down = (event: PointerEvent) => { if (event.button !== 0) return; drag = { x: event.clientX, y: event.clientY, moved: 0 }; canvas.setPointerCapture(event.pointerId); };
    const move = (event: PointerEvent) => {
      if (!drag) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = event.clientX; drag.y = event.clientY;
      if (drag.moved > 3) { renderer.camera.pan(dx, dy); if (latest.current.follow) onFollowRef.current(false); }
    };
    const up = (event: PointerEvent) => {
      if (!drag) return;
      if (drag.moved < 5 && lastSnapshotTick >= 0) { const rect = canvas.getBoundingClientRect(), snapshot = getStore().snapshot; if (snapshot) onSelectRef.current(renderer.pick(event.clientX - rect.left, event.clientY - rect.top, snapshot)); }
      drag = null;
    };
    const wheel = (event: WheelEvent) => { event.preventDefault(); const rect = canvas.getBoundingClientRect(); renderer.camera.zoomAt(Math.exp(-event.deltaY * 0.001), event.clientX - rect.left, event.clientY - rect.top); setZoom(Math.round(renderer.camera.zoom * 100)); };
    const cancel = () => { drag = null; };
    canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', cancel); canvas.addEventListener('wheel', wheel, { passive: false });
    return () => { cancelAnimationFrame(frame); observer.disconnect(); canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', cancel); canvas.removeEventListener('wheel', wheel); rendererRef.current = null; };
  }, []);
  const toggle = (key: keyof typeof options) => setOptions(o => ({ ...o, [key]: !o[key] }));
  return <div className="viewport-shell">
    <div className="viewport" ref={hostRef}>
      <canvas ref={canvasRef} aria-label="Interactive ecosystem. Click an agent to inspect, drag to pan, scroll to zoom." role="img" />
      <div className="world-label"><span className="pulse-dot"/> LIVE ENVIRONMENT <span className="world-divider"/> {highlightedLineageId === null ? 'WORLD 01' : <span role="status">Lineage #{highlightedLineageId} highlighted</span>}</div>
      <div className="performance"><span>{fps} <small>FPS</small></span><span>{zoom}<small>%</small></span></div>
      <div className="view-tools">
        {([{ key: 'trails', label: 'Movement trails', Icon: Route }, { key: 'perception', label: 'Selected agent perception', Icon: Eye }, { key: 'grid', label: 'Spatial grid', Icon: Grid2X2 }, { key: 'labels', label: 'Agent labels', Icon: Tag }] as const).map(({ key, label, Icon }) => <button key={key} className={`icon-button ${options[key] ? 'active' : ''}`} title={label} aria-label={label} aria-pressed={options[key]} onClick={() => toggle(key)}><Icon size={16}/></button>)}
        <span className="tool-divider"/>
        <button className="icon-button" title="Fit world" aria-label="Fit world" onClick={() => { const s = getStore().snapshot; if (s) rendererRef.current?.fit(s); onFollow(false); }}><Expand size={16}/></button>
        <button className={`icon-button ${follow ? 'active' : ''}`} title="Follow selected agent" aria-label="Follow selected agent" aria-pressed={follow} disabled={selectedId === null} onClick={() => onFollow(!follow)}><LocateFixed size={16}/></button>
      </div>
      <div className="canvas-hint"><span>↖</span> Click to inspect <i/> Drag to pan <i/> Scroll to zoom</div>
      <div className="zoom-tools"><button aria-label="Zoom out" onClick={() => { const c = rendererRef.current?.camera; if (c) c.zoomAt(0.8, c.width / 2, c.height / 2); }}><Minus size={15}/></button><button aria-label="Zoom in" onClick={() => { const c = rendererRef.current?.camera; if (c) c.zoomAt(1.25, c.width / 2, c.height / 2); }}><Plus size={15}/></button></div>
    </div>
  </div>;
}
