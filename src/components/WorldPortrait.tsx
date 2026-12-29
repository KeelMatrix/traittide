import { useEffect, useRef } from 'react';
import type { SimulationSnapshot, Species } from '../engine/types';
import type { GeneratedTerrain } from '../engine/Terrain';
import { CanvasRenderer } from '../rendering/CanvasRenderer';
import { paintCreature } from '../rendering/CreatureArt';

/** Redraw only on resize or a new frame. Reuse the terrain sheet across frames. */
export function WorldPortrait({ terrain, snapshot, names, description }: {
  terrain: GeneratedTerrain; snapshot: SimulationSnapshot;
  names?: readonly { id: number; name: string }[]; description?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<CanvasRenderer | null>(null);
  const draw = useRef(() => {});
  useEffect(() => {
    const canvas = ref.current!, host = canvas.parentElement!;
    const artist = new CanvasRenderer(canvas);
    renderer.current = artist;
    const observer = new ResizeObserver(() => {
      if (!host.clientWidth || !host.clientHeight) return;
      artist.resize(host.clientWidth, host.clientHeight);
      draw.current();
    });
    observer.observe(host);
    artist.resize(host.clientWidth, host.clientHeight);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    draw.current = () => {
      const artist = renderer.current!;
      artist.fit(snapshot);
      artist.render(snapshot, { terrain, names, markEdiblePlants: !!names, reducedMotion: true,
        trails: false, perception: false, grid: false, labels: false, selectedId: null, follow: false, paused: true });
    };
    draw.current();
  }, [terrain, snapshot, names]);
  return <canvas ref={ref} role="img" aria-label={description ?? `Generated ${terrain.biome} habitat and founder creatures, seed ${terrain.seed}`} style={{ width: '100%', height: '100%', display: 'block' }}/>;
}

export function CreaturePortrait({ species, id }: { species: Species; id?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c) return;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 210, 132);
    const zoom = species === 'hunter' ? 6.2 : species === 'random' ? 9.7 : species === 'forager' ? 7 : 8.2;
    c.save(); c.translate(species === 'hunter' ? 116 : 105, species === 'forager' ? 88 : 70); c.scale(zoom, zoom);
    paintCreature(c, species, 0, 'searching', id); c.restore();
  }, [species, id]);
  return <canvas ref={ref} width={210} height={132} aria-hidden="true" style={{ width: 70, height: 44, maxWidth: '100%', objectFit: 'contain' }}/>;
}
