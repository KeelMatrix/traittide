import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Eye, LockKeyhole, Move, Sprout } from 'lucide-react';
import type { PipOpening } from '../workers/PipWorker';
import { youngsters } from '../experiments/CloverHollow';
import { address, columns } from '../experiments/pipAddress';
import { paintTerrain } from '../rendering/HabitatArt';
import { drawPipScene, type SceneInput } from '../rendering/PipScene';
import { CreaturePortrait } from './WorldPortrait';

const [west, east] = youngsters.map(k => k.site);

export function PipMap({ description, ...input }: SceneInput & { description: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const draw = useRef<() => void>(() => {});
  const { run } = input;
  const sheet = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const terrain = run.checkpoint.terrain!;
    sheet.current = paintTerrain(terrain, run.checkpoint.obstacles);
    const observer = new ResizeObserver(() => draw.current());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [run]);
  useEffect(() => {
    draw.current = () => {
      const canvas = ref.current;
      if (!canvas) return;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h || !sheet.current) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 3);
      if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio);
      if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio);
      const c = canvas.getContext('2d')!;
      c.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
      drawPipScene(c, sheet.current, w, h, input);
    };
    draw.current();
  });
  return <canvas className="pip-map" ref={ref} role="img" aria-label={description}/>;
}

interface PlannerProps {
  opening: PipOpening;
  history: { cell: number; survivors: number }[];
  busy: boolean;
  onBack(): void;
  onPlay(cell: number): void;
}
const directions = { ArrowUp: -columns, ArrowDown: columns, ArrowLeft: -1, ArrowRight: 1 };

export function PipPlanner({ opening: { original, sites, wild }, history, busy, onPlay, onBack }: PlannerProps) {
  const [cell, select] = useState(history[0]?.cell ?? west);
  const [hint, show] = useState(false);
  const selected = sites.find(s => s.cell === cell);
  const board = useRef<HTMLDivElement>(null);
  const shared = sites.filter(s => s.pip && s.clover);
  const { rows, cols, width, height } = original.checkpoint.terrain!;
  function move(next: number) {
    if (busy) return;
    select(next);
    board.current?.querySelector<HTMLButtonElement>('[data-cell="' + next + '"]')?.focus({ preventScroll: true });
  }
  const sight = (id: number) => {
    const a = original.frames[0].agents.find(agent => agent.id === id)!;
    return <circle key={id} cx={a.x} cy={a.y} r={a.perception} fill={id === 8 ? '#fbf5a32b' : '#afe6fd26'}
      stroke={id === 8 ? '#fff4b1' : '#f4fdff'} strokeWidth="1.3" strokeDasharray={id === 8 ? undefined : '4 3'}/>;
  };
  const labels = (id: number, text: string) => {
    const a = original.frames[0].agents.find(agent => agent.id === id)!;
    return <span className="pip-pin" style={{left: (a.x / width * 100) + '%', top: (a.y / height * 100) + '%'}}>{text}</span>;
  };
  return <div className="pip-plan">
    <section className="pip-board-wrap" aria-label="Planting map">
      <div className="pip-board">
        <PipMap run={wild} index={0} subject={8} name="Pip" planning sight={false}
          description="The meadow at the start of the dry spell. Pip stands north of Clover. Bramble is in the east."/>
        <svg viewBox={'0 0 ' + width + ' ' + height} aria-hidden="true">
          {hint && <>{sight(8)}{sight(6)}</>}
        </svg>
        <div ref={board} className="pip-cells" role="group" aria-label="Move the patch with the arrow keys or select a square" onKeyDown={e => {
          if (!Object.hasOwn(directions, e.key)) return;
          e.preventDefault();
          const delta = directions[e.key as keyof typeof directions];
          const next = cell + delta;
          if (next >= 0 && next < rows * cols && (Math.abs(delta) !== 1 || Math.floor(next / cols) === Math.floor(cell / cols))) move(next);
        }}>
          {Array.from({ length: rows * cols }, (_, i) => {
            const site = sites.find(s => s.cell === i);
            const tag = i === east ? 'Bramble’s fixed patch' : i === west ? 'Original patch' : !site ? 'Unavailable' :
              site.pip && site.clover ? 'Visible to Pip and Clover' : site.pip ? 'Visible to Pip' : site.clover ? 'Visible to Clover' : 'Neither can see it';
            const visited = history.find(item => item.cell === i);
            return <button key={i} tabIndex={i === cell ? 0 : -1} data-cell={i} aria-pressed={i === cell}
              aria-label={address(i) + ' · ' + tag + (visited ? ' · ' + visited.survivors + ' survived' : '')}
              className={hint && site?.pip && site.clover ? 'shared' : ''}
              onClick={() => move(i)}>
              {i === east ? <LockKeyhole/> : i === west ? <Move/> : !site ? '×' : i === cell ? <Sprout/> :
                visited ? <span>{visited.survivors}</span> : hint && site.pip && site.clover ? '•' : ''}
            </button>;
          })}
        </div>
        <div aria-hidden="true" className="pip-markers">{labels(8, 'Pip')}{labels(6, 'Clover')}{labels(7, 'Bramble')}</div>
      </div>
      <div className="pip-key"><span><Move size={15}/> Original</span><span><LockKeyhole size={14}/> Fixed</span>
        <span>× &nbsp;Unavailable</span>{history.length > 0 && <span>Numbers show survivors</span>}</div>
    </section>
    <section className="pip-notes">
      <span className="lw-overline">Rewound · Start of the dry spell</span>
      <h2>Where should the berries grow?</h2>
      <p>Pick a square for the western patch. Bramble’s patch stays in place. Give all eight animals a chance to eat.</p>
      <button className="lw-secondary" aria-pressed={hint} disabled={busy} onClick={() => show(!hint)}>
        <Eye size={16}/> {hint ? 'Hide shared sight' : 'Show shared sight'}</button>
      {hint && <p className="pip-hint">The {shared.length} bright squares are in sight of both hares right now. They still have to reach the food.</p>}
      <div className="pip-preview" aria-live="polite">
        <div className="pip-placement">
          <select aria-label="Planting square" value={cell} disabled={busy} onChange={e => select(Number(e.target.value))}>
            {Array.from({ length: rows * cols }, (_, i) =>
              <option key={i} value={i} disabled={!sites.some(site => site.cell === i)}>{address(i)}</option>)}
          </select>
          <h3>{cell === west ? 'Original site' : cell === east ? 'Fixed patch' : selected ? 'Your new site' : 'Unavailable'}</h3>
        </div>
        {selected || cell === west ? [8, 6].map(id => {
          const sees = selected ? (id === 8 ? selected.pip : selected.clover) :
            original.frames[0].agents.find(a => a.id === id)!.visibleFood.includes(original.patchId!);
          return <div key={id}><CreaturePortrait species="forager" id={id}/>
            <strong>{id === 8 ? 'Pip' : 'Clover'}</strong><span>{sees ? 'Can see it' : 'Out of sight'}</span></div>;
        }) : <p>{cell === east ? 'Bramble’s patch is fixed.' : 'This square is occupied or blocked.'} Choose a different square.</p>}
        {history.some(h => h.cell === cell) && <p>Last time, {history.find(h => h.cell === cell)!.survivors} of 8 survived here.</p>}
      </div>
      <div className="pip-plan-actions">
        <button className="lw-play" disabled={!selected || busy} onClick={() => onPlay(cell)}>Test this site <ArrowRight size={16}/></button>
        <button className="lw-link" disabled={busy} onClick={onBack}><ArrowLeft size={15}/> Back to replay</button>
      </div>
    </section>
  </div>;
}
