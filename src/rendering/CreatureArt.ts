import type { Agent, Behavior, SimulationSnapshot, Species } from '../engine/types';

const TAU = 2 * Math.PI;
type Ink = CanvasRenderingContext2D;
const paths = new Map<string, Path2D>();
function shape(c: Ink, outline: string, fill: string, edge?: string) {
  let path = paths.get(outline);
  if (!path) { path = new Path2D(outline); paths.set(outline, path); }
  c.fillStyle = fill; c.fill(path);
  if (edge) { c.strokeStyle = edge; c.lineWidth = .7; c.stroke(path); }
}
function oval(c: Ink, x: number, y: number, rx: number, ry: number, color: string, rotation = 0) {
  c.beginPath(); c.ellipse(x, y, rx, ry, rotation, 0, TAU); c.fillStyle = color; c.fill();
}

function leg(c: Ink, x: number, y: number, swing: number, fur: string) {
  c.save(); c.translate(x, y); c.rotate(swing);
  shape(c, 'M-1 -1 Q1 -1 1.2 .5 L2.8 2.3 Q3.2 3.6 1.4 3.3 L-.5 2.1 Z', fur);
  c.restore();
}

function hare(c: Ink, stride: number, rest: boolean) {
  const coat = '#d3b28b', dark = '#5d4d40';
  leg(c, -4, 1.7, -stride * .8, dark); leg(c, 3, 1.5, stride * .8, dark);
  oval(c, -7.2, -.3, 2.1, 1.9, '#f6e7c5');
  shape(c, 'M-7 .7 Q-8 -3 -4.2 -4.6 Q-.5 -6 2.8 -2.9 L4 .7 Q3.2 3.1 .3 3.4 L-4.5 3.6 Q-6.6 3.4 -7 .7 Z', coat, dark);
  oval(c, -3, .3, 3.3, 2.9, '#c49d76', -.3);
  leg(c, -4.1, 2.4, stride, '#b08863'); leg(c, 2, 1.9, -stride * .9, coat);
  c.save(); c.translate(3.5, -.8); if (rest) c.rotate(.18);
  shape(c, 'M.7 -2.5 Q-4.5 -4.2 -7.7 -7 Q-8.2 -8.7 -5.7 -8.2 Q-1 -7.2 2 -3.4 Z', '#bf9471', dark);
  shape(c, 'M1.6 -2.6 Q-1.7 -6.8 -2.8 -10.2 Q-2.5 -11.7 -.8 -10.5 Q2.5 -7.1 3.4 -3.7 Z', '#e2c3a0', dark);
  shape(c, 'M1.7 -4 Q-.1 -6.9 -1.4 -9 L2.3 -5.2 Z', '#b87866');
  shape(c, 'M-.6 .4 Q-1.7 -3.5 1.8 -4 Q4.6 -5 5.7 -2.1 L7 -.1 Q6 .9 4.7 1.3 L2.7 1.8 Q.4 2.3 -.6 .4 Z', coat, dark);
  oval(c, 5.1, .1, 1.5, .94, '#ecd5b0'); oval(c, 6.65, -.5, .66, .55, dark);
  oval(c, 3.8, -2.05, .68, rest ? .2 : .7, '#292f2a'); c.restore();
}

function fox(c: Ink, stride: number, rest: boolean) {
  const dark = '#593f34';
  c.save(); c.translate(-4.5, -.2); c.rotate(stride * .13 + (rest ? -.38 : 0));
  shape(c, 'M1 .8 Q-3 5.4 -8.2 3.9 Q-12 2.7 -13.5 -.9 Q-10 1.3 -7 -.3 Q-3.8 -2.5 0 -2.2 Z', '#b95933', dark);
  shape(c, 'M-13.5 -.9 Q-11 1 -8.7 .5 L-7.8 2.2 -9.4 2.1 -8.1 3.8 Q-11.5 2.9 -13.5 -.9 Z', '#f4d9af'); c.restore();
  leg(c, -3.9, 1.8, -stride, dark); leg(c, 2.9, 1.4, stride, dark);
  shape(c, 'M-6 0 Q-6.3 -3.7 -2.2 -4.2 L3.6 -3.2 5.4 -.7 3 2.6 Q-.6 3.8 -4.7 2.5 Z', '#ce7340', dark);
  shape(c, 'M-4.5 -1.9 Q-.7 -4.3 3.7 -2.6 Q-.7 -2.9 -3.8 -1 Z', '#f2af60');
  leg(c, -3.6, 2.2, stride * 1.1, '#674738'); leg(c, 3, 1.6, -stride * .8, '#674738');
  shape(c, 'M2.3 -1.3 L2.1 -6.8 5.1 -4.7 7 -7 7.7 -3.5 Q9.7 -2.4 12.2 -.4 L9.6 1.1 6.1 2.7 3.2 2.2 Z', '#d77e43', dark);
  shape(c, 'M3.5 -5.8 L4.9 -4.4 3.4 -4.1 Z M6.4 -4.7 L7 -5.9 7.1 -4.2 Z', dark);
  shape(c, 'M5.1 .3 Q8.4 2.1 11.6 -.3 L9.4 1.3 6.2 2.6 4.2 2 Z', '#f1d4ab');
  oval(c, 11.7, -.5, .8, .68, '#382f2c'); oval(c, 8, -1.8, .63, rest ? .2 : .6, '#382f2c');
}

function badger(c: Ink, stride: number, rest: boolean) {
  const dark = '#353e39';
  shape(c, 'M-6.6 -.7 Q-9.7 -.6 -10.1 1.7 Q-8.6 2.6 -6.3 1.3 Z', '#696e62', dark);
  leg(c, -4, 2, stride, dark); leg(c, 4, 1.7, -stride, dark);
  shape(c, 'M-7.3 .8 Q-8 -3.7 -4.2 -5 Q.3 -6.2 4.9 -3.3 L4.8 2.4 Q1.3 5 -4.2 4 Q-7 3.7 -7.3 .8 Z', '#777c72', dark);
  shape(c, 'M-6.8 -.7 Q-6 -4.4 -2.1 -4.7 Q.3 -5 2.7 -3.9 Q-2.5 -4.5 -6.8 -.7 Z', '#adb1a0');
  leg(c, -4.3, 2.7, -stride * .85, dark); leg(c, 3.2, 2.2, stride * .8, dark);
  oval(c, 2.6, -3.9, 1.4, 1.5, dark); oval(c, 2.7, -4.05, .8, .72, '#c6c6ae');
  shape(c, 'M2.5 -2.7 Q4.9 -4.8 7.3 -3.2 Q8.4 -2.4 10.9 -.4 Q10.1 1.6 6.7 2.5 Q4.2 3.1 2.5 1 Z', '#dedcc6', dark);
  shape(c, 'M3 -2.7 Q5 -3.6 6.6 -2.4 L10.1 -.3 Q7.2 -.1 5.3 -.8 Z', dark);
  oval(c, 7.3, -1.55, .43, rest ? .15 : .42, '#f8e9c7'); oval(c, 10.6, -.17, .7, .54, dark);
}

function beetle(c: Ink, stride: number) {
  const dark = '#443b45';
  c.strokeStyle = dark; c.lineWidth = .85; c.beginPath();
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = -3 + i * 2.6, swing = stride * (i % 2 ? 1 : -1);
      c.moveTo(x, sign * 2.6); c.lineTo(x - .7 + swing, sign * 4.1); c.lineTo(x - 1.6 + swing, sign * 5.2);
    }
    c.moveTo(4.2, sign * .8); c.quadraticCurveTo(6.5, sign * 1.5, 7.1, sign * 3.2);
  }
  c.stroke(); oval(c, 3.5, 0, 2.3, 2.15, dark);
  shape(c, 'M-6.9 .2 Q-7.4 -3.8 -3.2 -4.5 Q.4 -4.9 2.4 -2.5 Q4 1.1 1.5 3.1 Q-1 5.2 -4.1 3.8 Q-6.7 2.9 -6.9 .2 Z', '#8d7692', dark);
  shape(c, 'M-6 .1 Q-2.8 -.2 2.5 -.4', dark, dark);
  oval(c, -1.8, -2.7, 2.35, .64, '#c5adc0', -.09);
  oval(c, -4.5, 1.4, .8, .48, '#c5adc0');
}

const flankInks = [
  { name: 'cream', color: '#fff1be' }, { name: 'copper', color: '#a84c24' },
  { name: 'slate', color: '#455367' }, { name: 'umber', color: '#654032' },
] as const;

/** Flank marks depend only on the stable creature ID. They consume no random draws. */
export function flankMark(id: number) {
  const pigment = Math.imul(id, 0x9e3779b1) >>> 0;
  return { ...flankInks[pigment % flankInks.length], count: 1 + (pigment >>> 8) % 3 };
}

/** Positive X is the nose. Gait follows measured distance travelled. */
export function paintCreature(c: Ink, species: Species, stride = 0, behavior: Behavior = 'searching', id?: number) {
  c.lineJoin = 'round'; c.lineCap = 'round';
  const rest = behavior === 'resting';
  if (rest) c.scale(1.01, .84);
  if (species === 'forager') hare(c, stride, rest);
  else if (species === 'hunter') fox(c, stride, rest);
  else if (species === 'cooperator') badger(c, stride, rest);
  else beetle(c, stride);
  if (id !== undefined) {
    const mark = flankMark(id);
    for (let i = 0; i < mark.count; i++) oval(c, -4 + i * 1.85, -1.15 - (i % 2) * .75, .85, .65, mark.color, -.35);
  }
}

export function drawAnimal(c: Ink, agent: Agent, zoom: number, reducedMotion: boolean) {
  c.save(); c.translate(agent.x, agent.y); c.rotate(agent.angle);
  // Keep a recognizable silhouette at maximum overview, without growing at detail zoom.
  const scale = Math.max(1.1, 0.93 / zoom);
  // Mirror left-facing profiles so their feet stay on the ground in the drawing.
  c.scale(scale, Math.cos(agent.angle) < 0 ? -scale : scale);
  oval(c, -.5, 1.7, agent.species === 'hunter' ? 9 : 6.9, 3.5, '#28382747');
  const stride = reducedMotion || agent.behavior === 'resting' ? 0 : Math.sin(agent.distance * .43) * .72;
  if (agent.behavior === 'fleeing' || agent.behavior === 'hunting') c.scale(1.07, .94);
  paintCreature(c, agent.species, stride, agent.behavior, agent.id);
  c.restore();
}

export function drawWorldEvents(c: Ink, snapshot: SimulationSnapshot, zoom: number, reducedMotion: boolean) {
  // Repeated bites from one animal share one mark. Young rare events draw last.
  const marks = new Map<string, NonNullable<SimulationSnapshot['events']>[number]>();
  for (const event of snapshot.events ?? []) marks.set(event.kind + event.agentId, event);
  const colors = { birth: '#faf0b8', death: '#3a4042', feeding: '#853f33', sharing: '#316663', hunting: '#85432b' };
  for (const event of marks.values()) {
    const age = snapshot.tick - event.tick;
    const life = event.kind === 'birth' || event.kind === 'death' ? 48 : 15;
    if (age < 0 || age >= life) continue;
    const fade = age / life, size = Math.max(1, .92 / zoom);
    c.save(); c.translate(event.x, event.y); c.scale(size, size);
    c.globalAlpha = reducedMotion ? .85 : 1 - fade * .7;
    c.strokeStyle = colors[event.kind]; c.fillStyle = colors[event.kind]; c.lineWidth = 1.4;
    const y = -9 - (reducedMotion ? 0 : fade * 3);
    if (event.kind === 'birth') {
      c.strokeStyle = '#5e603d'; c.lineWidth = 2;
      shape(c, 'M0 -16 L1.5 -12 5 -11 1.5 -9.5 0 -6 -1.4 -9.5 -5 -11 -1.4 -12 Z', colors.birth, '#626044');
    } else if (event.kind === 'death') {
      c.beginPath(); c.moveTo(-3, -3); c.lineTo(3, 3); c.moveTo(-3, 3); c.lineTo(3, -3); c.stroke();
    } else if (event.kind === 'feeding') {
      oval(c, -1, y, 1.45, 1.45, '#8c4838'); oval(c, 2.8, y - 1.5, 1.1, 1.1, '#ad6543');
    } else if (event.kind === 'sharing') {
      c.beginPath(); c.arc(-1.7, y, 2, 0, TAU); c.moveTo(3.7, y); c.arc(1.7, y, 2, 0, TAU); c.stroke();
    } else {
      c.beginPath(); c.moveTo(-2.5, y - 1.8); c.lineTo(-.3, y + 1.3); c.moveTo(.6, y - 2.4); c.lineTo(2.9, y + .6); c.stroke();
    }
    c.restore();
  }
}
