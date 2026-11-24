import { useEffect, useRef } from 'react';
import type { SimulationSnapshot, Species } from '../engine/types';
import type { GeneratedTerrain } from '../engine/Terrain';
import { CanvasRenderer } from '../rendering/CanvasRenderer';
import { paintCreature } from '../rendering/CreatureArt';

/** A still painting of the actual founder state. No clock or animation loop. */
export function WorldPortrait({ terrain, snapshot }: { terrain: GeneratedTerrain; snapshot: SimulationSnapshot }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!, host = canvas.parentElement!;
    const renderer = new CanvasRenderer(canvas);
    function draw() {
      if (!host.clientWidth || !host.clientHeight) return;
      renderer.resize(host.clientWidth, host.clientHeight);
      renderer.fit(snapshot);
      renderer.camera.zoom = Math.min(host.clientWidth / terrain.width, host.clientHeight / terrain.height);
      renderer.render(snapshot, { terrain, reducedMotion: true, trails: false, perception: false, grid: false, labels: false, selectedId: null, follow: false, paused: true });
    }
    const observer = new ResizeObserver(draw);
    observer.observe(host); draw();
    return () => observer.disconnect();
  }, [terrain, snapshot]);
  return <canvas ref={ref} role="img" aria-label={`Generated ${terrain.biome} habitat and founder creatures, seed ${terrain.seed}`} style={{ width: '100%', height: '100%', display: 'block' }}/>;
}

export function CreaturePortrait({ species, id }: { species: Species; id?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c) return;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 210, 132);
    const zoom = species === 'hunter' ? 6.2 : species === 'random' ? 9.7 : 8.2;
    c.save(); c.translate(species === 'hunter' ? 116 : 105, species === 'forager' ? 82 : 70); c.scale(zoom, zoom);
    paintCreature(c, species, 0, 'searching', id); c.restore();
  }, [species, id]);
  return <canvas ref={ref} width={210} height={132} aria-hidden="true" style={{ width: 70, height: 44, maxWidth: '100%', objectFit: 'contain' }}/>;
}
