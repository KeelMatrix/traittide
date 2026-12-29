import { address } from '../../src/experiments/pipAddress';
import type { patches } from './patches';
import type { sanctuary } from './sanctuary';
import type { inheritance } from './inheritance';
import type { ration } from './ration';

const ink = '#152e3c', muted = '#48616d', grid = '#d2dfe0', teal = '#00776b', rust = '#b44124';
const paper = '#fafaf6';
const rect = (x: number, y: number, w: number, h: number, color: string, radius = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${color}"/>`;
const dot = (x: number, y: number, r: number, color: string, opacity = 1) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" opacity="${opacity}"/>`;
const text = (x: number, y: number, value: string | number, size = 16, color = ink, weight = 400, anchor = 'start') =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${color}">${value}</text>`;
const center = (x: number, y: number, value: string | number, size = 16, color = ink, weight = 400) =>
  text(x, y, value, size, color, weight, 'middle');

function figure(height: number, title: string, description: string, body: string[]) {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 ${height}" width="960" height="${height}" role="img" aria-labelledby="title desc">`,
    `<title id="title">${title}</title><desc id="desc">${description}</desc>`,
    '<g font-family="Arial, Helvetica, sans-serif">',
    rect(0, 0, 960, height, paper), rect(0, 0, 8, height, teal),
    text(38, 46, title, 29, ink, 700), text(38, 76, description, 18, muted),
    ...body, '</g></svg>',
  ].join('\n');
}

export function patchMap({ sites, summary }: ReturnType<typeof patches>) {
  const marks: string[] = [];
  for (const individual of [false, true]) {
    const left = individual ? 526 : 61;
    marks.push(text(left, 123, individual ? 'Pip’s survival' : 'Survivors among the original eight', 20, ink, 700));
    for (let i = 0; i < 160; i++) {
      const site = address(i), x = left + 23 * (i % 16), y = 160 + 23 * Math.floor(i / 16);
      if (i < 16) marks.push(center(x + 10, y - 8, site[0], 14, muted));
      if (i % 16 === 0) marks.push(text(x - 8, y + 15, i / 16 + 1, 14, muted, 400, 'end'));
      const row = sites.find(s => s.site === site);
      if (!row) {
        marks.push(center(x + 10, y + 16, site === 'L7' ? 'L' : '·', 18, ink, 700));
        continue;
      }
      const count = (ids: number[]) => individual ? Number(ids.includes(8)) : ids.length;
      const delta = count(row.pair) - count(row.single);
      marks.push(rect(x, y, 21, 21, delta > 0 ? teal : delta < 0 ? rust : grid, 3));
      if (delta) marks.push(center(x + 10.5, y + 16, delta > 0 ? '+' : '−', 16, '#fff', 700));
    }
    const { pipGained, pipLost, better, worse } = summary;
    marks.push(text(left, 421, individual ? `+  Saved at ${pipGained} sites` : `+  Up at ${better} sites`, 18, teal, 700),
      text(left + 185, 421, individual ? `−  Lost at ${pipLost} sites` : `−  Down at ${worse} sites`, 18, rust, 700));
  }
  marks.push(text(61, 462, 'Gray = no change', 16, muted), text(280, 462, 'L = added patch at L7', 16, muted),
    text(526, 462, '· = unavailable site', 16, muted));
  return figure(488, `At ${summary.pipLostDespiteGain} sites, more survive but Pip dies`,
    `Seed 31   /   Each square compares planting there alone with planting there plus L7. Census at tick 240.`, marks);
}

export function refugeTimeline({ control, permanent, pulses, panel, hunterId, decisionInterval }: ReturnType<typeof sanctuary>) {
  const marks: string[] = [];
  const x = (tick: number) => 190 + tick * 3;
  for (const tick of [0, 60, 120, 180, 240]) {
    marks.push(rect(x(tick), 118, 1, 127, tick === 120 ? ink : grid),
      center(x(tick), 110, tick === 120 ? 'Census 120' : tick, 15, muted));
  }
  [control, pulses[0], permanent].forEach((arm, i) => {
    const y = 139 + i * 42, color = i === 0 ? ink : teal;
    marks.push(text(38, y + 6, ['Untouched', 'First tick only', 'Permanent'][i], 17, color, 700),
      rect(190, y, 720, 1, grid));
    for (const hit of arm.hits.filter(h => h.fatal)) {
      marks.push(dot(x(hit.tick), y, 14, color), center(x(hit.tick), y + 5, hit.id, 15, '#fff', 700));
    }
  });
  marks.push(rect(38, 268, 880, 1, grid),
    text(38, 303, `How often did a one-tick refuge change the victim list?`, 21, ink, 700),
    text(38, 328, `Founding prey at tick 120, across ${panel.rows.length} eligible seeds. Shading marks hunter decisions.`, 17, muted));
  for (const p of panel.pulses) {
    const cx = 202 + p.start * 96, h = p.changed * 1.45;
    if (p.start === 0 || (p.start + hunterId) % decisionInterval === 0) marks.push(rect(cx - 41, 343, 82, 171, '#e0eeea', 6));
    marks.push(rect(cx - 25, 480 - h, 50, h, teal), center(cx, 471 - h, p.changed, 18, ink, 700),
      center(cx, 505, p.start, 17, muted));
  }
  marks.push(rect(154, 480, 768, 1, muted), text(38, 505, 'Start tick', 16, muted));
  return figure(534, 'One tick of protection redirects the hunt',
    'Seed 6   /   Each numbered circle marks a death by predation. Numbers identify the victims.', marks);
}

export function geneShifts({ genes, rows, replication }: ReturnType<typeof inheritance>) {
  const marks = [text(38, 118, 'Gene', 16, muted, 700), center(485, 118, 'Change in population mean', 16, muted, 700),
    center(841, 118, 'Largest shift', 16, muted, 700)];
  const sample = rows.filter(r => r.seed > 32);
  const names = ['Food attraction', 'Threat avoidance', 'Threat distance', 'Exploration', 'Throttle', 'Rest energy', 'Food memory', 'Reproduction'];
  genes.forEach((gene, i) => {
    const y = 153 + i * 38;
    const dormant = gene === 'threatAvoidance' || gene === 'threatDistance';
    const color = dormant ? rust : teal;
    if (dormant) marks.push(rect(30, y - 19, 893, 38, '#f7e7df'));
    marks.push(text(38, y + 6, names[i], 17, dormant ? rust : ink, 700),
      rect(220, y, 530, 1, grid), rect(485, y - 19, 1, 38, muted),
      center(841, y + 6, `${replication.clonal.leaders[i]} / ${sample.length}`, 18, color, 700));
    for (const { seed, clonal } of sample) {
      if (clonal.change) marks.push(dot(Math.round(485 + 2120 * clonal.change[i]), y + (seed % 7 - 3) * 3, 3.6, color, .55));
    }
  });
  for (const delta of [-.1, -.05, 0, .05, .1]) marks.push(center(485 + delta * 2120, 464,
    (delta > 0 ? '+' : '') + delta, 15, muted));
  marks.push(text(38, 505, 'Each dot is one seed. The right column counts how often this gene changed the most in either direction.', 16, muted));
  return figure(532, `An unused threat gene leads in ${replication.clonal.threatLeads} of ${sample.length} worlds`,
    'Seeds 33–96   /   No hunters or mutation. Changes use normalized gene values, from tick 0 to tick 600.', marks);
}

export function feedingChart({ arms, seeds, seconds }: ReturnType<typeof ration>) {
  const marks: string[] = [];
  // Keep each seed in the same column in both treatments. The gaps group eight runs.
  const x = (i: number) => 177 + i * 20 + Math.floor(i / 8) * 10;
  for (const [index, label] of ['rate-9.999', 'rate-10'].entries()) {
    const arm = arms.find(a => a.label === label)!;
    const color = index === 0 ? teal : rust;
    const top = 121 + 252 * index;
    const total = arm.survivors.reduce((n, survivors) => n + survivors.length, 0);
    marks.push(text(38, top, `${arm.regeneration} units / second`, 23, color, 700),
      text(923, top, `${total} survivors`, 23, color, 700, 'end'),
      text(151, top + 30, 'Seed', 16, muted, 400, 'end'),
      center(888, top + 30, 'Total', 16, muted));
    seeds.forEach((seed, i) => marks.push(center(x(i), top + 30, seed, 15, muted)));
    for (const [row, count] of arm.byId.entries()) {
      const id = row + 1, y = top + 52 + row * 20 + (row < 4 ? 0 : 8);
      if (row === 0 || row === 4) {
        marks.push(text(38, y + 36, row ? 'Cooperative' : 'Forager', 15, muted, 700));
      }
      marks.push(text(151, y + 6, '#' + id, 17, ink, 700, 'end'), center(888, y + 6, count, 17, ink, 700));
      arm.survivors.forEach((ids, i) => {
        const alive = ids.includes(id);
        marks.push(dot(x(i), y, alive ? 8 : 2.5, alive ? color : '#b6c4c3'));
      });
    }
  }
  marks.push(rect(38, 347, 885, 1, grid));
  return figure(598, 'Who survives when the plant grows faster?',
    `Each column follows one seed. Large dots show animals alive at ${seconds} seconds. Small dots show deaths.`, marks);
}
