import type { PipAgent, PipRun } from '../experiments/PipCase';
import type { Vec2 } from '../engine/types';
import { drawBerrySprig } from './HabitatArt';
import { paintCreature } from './CreatureArt';

type Ink = CanvasRenderingContext2D;
const tau = 2 * Math.PI;
const ink = '#193830';
const butter = '#ffdf79';

function circle(c: Ink, p: Vec2, radius: number) {
  c.beginPath();
  c.arc(p.x, p.y, radius, 0, tau);
}

function paint(c: Ink, a: PipAgent, scale: number, tick: number, highlighted: boolean) {
  c.save();
  c.translate(a.x, a.y);
  if (highlighted) {
    circle(c, { x: 0, y: 0 }, 10);
    c.fillStyle = '#ffffda91'; c.fill();
    c.strokeStyle = ink; c.lineWidth = .75; c.stroke();
  }
  c.scale(Math.cos(a.angle) < 0 ? -scale : scale, scale);
  paintCreature(c, a.species, Math.sin(tick * 1.4), a.behavior, a.id);
  c.restore();
}

function flag(c: Ink, x: number, y: number, name: string, scale: number, width: number, height: number, dead = false) {
  c.save();
  c.font = 'bold 13px system-ui, sans-serif';
  const w = c.measureText(name).width + 18;
  const left = Math.max(3, Math.min(width - w - 3, x - w / 2));
  const top = y > scale * 10 + 32 ? y - scale * 10 - 30 : Math.min(height - 26, y + scale * 10 + 5);
  c.fillStyle = dead ? '#763826' : ink;
  c.beginPath(); c.roundRect(left, top, w, 23, 7); c.fill();
  c.fillStyle = '#fffce8'; c.fillText(name, left + 9, top + 16);
  c.restore();
}

export interface SceneInput {
  run: PipRun;
  index: number;
  subject: number;
  name: string;
  planning?: boolean;
  sight: boolean;
}

/** The comparison follows the same animal in two independent records.
 * Canvas transforms never change model coordinates or the agent's view. */
export function drawPipScene(c: Ink, sheet: HTMLCanvasElement, w: number, h: number,
  { run, index, subject, name, planning, sight }: SceneInput) {
  const { width, height } = run.checkpoint.terrain!;
  const frame = run.frames[index];
  const agent = frame.agents.find(a => a.id === subject);
  const death = run.deaths.find(a => a.id === subject && a.tick <= frame.tick);
  const focus = agent ?? death ?? run.frames[0].agents.find(a => a.id === subject)!;
  const target = (agent?.behavior === 'foraging' || agent?.behavior === 'searching') && frame.food.find(f => f.id === agent.targetId);
  const scale = planning ? w / width : Math.max(w / 235, h / 146);
  // Keep a fixed composition around the two western hares until the animal leaves the inset.
  const origin = (size: number, extent: number, point: number, anchor: number) =>
    Math.min(extent - size, Math.max(0, Math.min(point - size * .19, Math.max(point - size * .81, anchor - size / 2))));
  const x = planning ? 0 : origin(w / scale, width, focus.x, 125);
  const y = planning ? 0 : origin(h / scale, height, focus.y, 118);
  c.save();
  c.scale(scale, planning ? h / height : scale);
  c.translate(-x, -y);
  c.drawImage(sheet, 0, 0, width, height);
  c.fillStyle = '#f8c77425'; c.fillRect(0, 0, width, height);
  if (agent && sight && !planning) {
    circle(c, agent, agent.perception);
    c.strokeStyle = '#f7f6d6c0'; c.lineWidth = 1.3 / scale; c.stroke();
    c.rect(0, 0, width, height);
    c.fillStyle = '#112e2c60'; c.fill('evenodd');
  }
  for (const f of frame.food) {
    if (!planning) {
      circle(c, f, 8);
      c.lineWidth = 2 / scale;
      c.strokeStyle = f.id === run.patchId ? butter : '#fffbd3'; c.stroke();
      if (f.id === run.patchId) {
        circle(c, f, 9.5); c.strokeStyle = ink; c.lineWidth = 1 / scale; c.stroke();
      }
    }
    drawBerrySprig(c, f);
  }
  if (!planning) {
    c.beginPath();
    for (let k = 0; k <= index; k++) {
      const a = run.frames[k].agents.find(a => a.id === subject);
      if (a) c.lineTo(a.x, a.y);
    }
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = '#2a3e33bb'; c.lineWidth = 5 / scale; c.stroke();
    c.strokeStyle = '#fff8cf'; c.lineWidth = 2.5 / scale; c.stroke();
    if (target) {
      c.beginPath(); c.moveTo(focus.x, focus.y); c.lineTo(target.x, target.y);
      c.strokeStyle = ink; c.setLineDash([5 / scale, 4 / scale]); c.lineWidth = 2 / scale; c.stroke();
      c.setLineDash([]);
      circle(c, target, 8); c.strokeStyle = ink; c.lineWidth = 1.5 / scale; c.stroke();
    }
  }
  for (const a of frame.agents) {
    if (a.id === subject && !planning) continue;
    c.globalAlpha = planning || !sight ? .96 : .52;
    paint(c, a, planning ? 1.04 : .79, frame.tick, false);
  }
  c.globalAlpha = 1;
  if (!planning) {
    if (agent) paint(c, agent, 1.14, frame.tick, true);
    else {
      circle(c, focus, 7); c.fillStyle = '#763826'; c.fill();
      c.translate(focus.x, focus.y);
      c.strokeStyle = '#fff6ce'; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(-3, -3); c.lineTo(3, 3); c.moveTo(-3, 3); c.lineTo(3, -3); c.stroke();
    }
  }
  c.restore();
  if (!planning) flag(c, (focus.x - x) * scale, (focus.y - y) * scale, name, scale, w, h, !!death);
}
