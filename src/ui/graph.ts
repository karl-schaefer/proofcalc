/** Inline SVG drawings of a countermodel's worlds and of the logic lattice. */
import type { Model } from '../model/model.ts';
import type { MinimalLogic } from '../features/analysis.ts';
import type { LogicName } from '../logics.ts';
import { h } from './vdom.ts';
import type { Element } from './vdom.ts';
import { typeset, worldName } from './math.ts';

const RADIUS = 15;
const n = (x: number) => Math.round(x * 10) / 10;

type Point = [number, number];

export function svg(width: number, height: number, title: string, ...children: Element[]): Element {
  return h('svg', {
    viewBox: `0 0 ${n(width)} ${n(height)}`, width: n(width), height: n(height), role: 'img', 'aria-label': title,
  }, h('title', {}, title), ...children);
}

export const line = ([x1, y1]: Point, [x2, y2]: Point, dashed = false): Element =>
  h('line', { x1: n(x1), y1: n(y1), x2: n(x2), y2: n(y2), stroke: 'currentColor', ...(dashed ? { 'stroke-dasharray': '4 3' } : {}) });

export const text = (x: number, y: number, content: string): Element =>
  h('text', { x: n(x), y: n(y), 'text-anchor': 'middle' }, typeset(content));

/** A filled arrowhead with its tip at `tip`, pointing along the angle. */
function head([x, y]: Point, angle: number): Element {
  const corner = (a: number) => `${n(x - 8 * Math.cos(angle + a))},${n(y - 8 * Math.sin(angle + a))}`;
  return h('polygon', { points: `${n(x)},${n(y)} ${corner(0.35)} ${corner(-0.35)}`, fill: 'currentColor' });
}

/** The true atoms at a world, shortened; the tables below the graph have all of them. */
export function trueAt(m: Model, w: number): string {
  const glut = (name: string, r: number[]) => m.anti?.[name]?.some((a) => a.join() === r.join()) ?? false;
  // In LP an atom that is also false is shown with its negation.
  const atoms = Object.entries(m.preds).flatMap(([name, rows]) => rows.filter((r) => r[0] === w)
    .flatMap((r) => {
      const atom = name + (r.length > 1 ? `(${r.slice(1).join(',')})` : '');
      return glut(name, r) ? [atom, '¬' + atom] : [atom];
    }));
  const shown = atoms.sort().join(', ');
  return shown.length > 24 ? shown.slice(0, 22) + ' …' : shown;
}

const ringRadius = (count: number) => (count <= 1 ? 0 : Math.max(90, (count * 110) / (2 * Math.PI)));

/** Worlds on a circle, w at the left; loops point away from the centre. */
export function worldPositions(count: number): { at: Point; out: number }[] {
  const ring = ringRadius(count);
  const centre: Point = [ring, ring];
  return Array.from({ length: count }, (_, i) => {
    const angle = Math.PI + (2 * Math.PI * i) / count;
    return {
      at: [centre[0] + ring * Math.cos(angle), centre[1] + ring * Math.sin(angle)] as Point,
      out: count <= 1 ? -Math.PI / 2 : angle,
    };
  });
}

/** An arrow from a world to itself, bulging outwards. */
function loop(at: Point, angle: number): Element[] {
  const on = (turn: number, r: number): Point =>
    [at[0] + r * Math.cos(angle + turn), at[1] + r * Math.sin(angle + turn)];
  const [start, c1, c2, end] = [on(-0.6, RADIUS), on(-0.75, 3.2 * RADIUS), on(0.75, 3.2 * RADIUS), on(0.6, RADIUS)];
  const d = `M ${start.map(n)} C ${c1.map(n)} ${c2.map(n)} ${end.map(n)}`;
  return [
    h('path', { d, fill: 'none', stroke: 'currentColor', class: 'loop' }),
    head(end, Math.atan2(end[1] - c2[1], end[0] - c2[0])),
  ];
}

/** The worlds with their arrows; in intuitionistic modal models R solid and ≤ dashed. */
export function worldGraph(m: Model): Element {
  const positions = worldPositions(m.worlds);
  const arrows = new Set(m.access.map(([a, b]) => `${a},${b}`));
  const order = new Set((m.order ?? []).map(([a, b]) => `${a},${b}`));
  const shapes: Element[] = [];
  const draw = ([a, b]: [number, number], kinds: Set<string>, dashed: boolean) => {
    const from = positions[a];
    if (a === b) {
      shapes.push(...loop(from.at, from.out));
      return;
    }
    // A pair of opposite arrows is one line with two heads.
    const both = kinds.has(`${b},${a}`);
    if (both && a > b) return;
    const to = positions[b];
    const angle = Math.atan2(to.at[1] - from.at[1], to.at[0] - from.at[0]);
    // Where both relations join the same worlds, the two lines run side by side.
    const shared = (dashed ? arrows : order).has(`${a},${b}`) || (dashed ? arrows : order).has(`${b},${a}`);
    const side = shared ? (dashed ? -3.5 : 3.5) * (a < b ? 1 : -1) : 0;
    const [ox, oy] = [-Math.sin(angle) * side, Math.cos(angle) * side];
    const start: Point = [from.at[0] + RADIUS * Math.cos(angle) + ox, from.at[1] + RADIUS * Math.sin(angle) + oy];
    const end: Point = [to.at[0] - RADIUS * Math.cos(angle) + ox, to.at[1] - RADIUS * Math.sin(angle) + oy];
    shapes.push(line(start, end, dashed), head(end, angle));
    if (both) shapes.push(head(start, angle + Math.PI));
  };
  for (const pair of m.access) draw(pair, arrows, false);
  for (const pair of m.order ?? []) draw(pair, order, true);
  const xs: number[] = [];
  const ys: number[] = [];
  positions.forEach(({ at, out }, w) => {
    shapes.push(h('circle', { cx: n(at[0]), cy: n(at[1]), r: RADIUS, fill: 'none', stroke: 'currentColor' }));
    shapes.push(text(at[0], at[1] + 5, worldName(w)));
    const atoms = trueAt(m, w);
    // Room for the circle, and for a loop where there is one.
    xs.push(at[0] - RADIUS - 2, at[0] + RADIUS + 2);
    ys.push(at[1] - RADIUS - 2, at[1] + RADIUS + 2);
    if (arrows.has(`${w},${w}`)) {
      xs.push(at[0] + 2.7 * RADIUS * Math.cos(out) + Math.sign(Math.cos(out)) * RADIUS);
      ys.push(at[1] + 2.7 * RADIUS * Math.sin(out) + Math.sign(Math.sin(out)) * RADIUS);
    }
    if (atoms === '') return;
    // The atoms stand below, above or beside the world, wherever no arrow or loop is in the way.
    const busy = [...m.access, ...(m.order ?? [])].flatMap(([a, b]) => {
      if (a !== w && b !== w) return [];
      if (a === b) return [out];
      const other = positions[a === w ? b : a].at;
      return [Math.atan2(other[1] - at[1], other[0] - at[0])];
    });
    const clearance = (angle: number) => Math.min(Math.PI, ...busy.map((d) => Math.acos(Math.cos(d - angle))));
    const sides = [Math.PI / 2, -Math.PI / 2, 0, Math.PI];
    const side = sides.find((angle) => clearance(angle) > 1) ?? sides.reduce((p, q) => (clearance(q) > clearance(p) ? q : p));
    const dx = Math.round(Math.cos(side));
    const width = 9 * atoms.length;
    shapes.push(h('text', {
      x: n(at[0] + dx * (RADIUS + 7)), y: n(at[1] + (dx ? 5 : side > 0 ? RADIUS + 18 : -RADIUS - 8)),
      'text-anchor': ['end', 'middle', 'start'][dx + 1],
    }, typeset(atoms)));
    xs.push(at[0] + dx * (RADIUS + 11 + width) - (dx ? 0 : width / 2), at[0] + (dx ? 0 : width / 2));
    ys.push(dx ? at[1] - 12 : side > 0 ? at[1] + RADIUS + 24 : at[1] - RADIUS - 24);
  });
  // As small as the worlds, their loops and labels allow.
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const title = `Countermodel with ${m.worlds} ${m.persistent ? 'state' : 'world'}${m.worlds > 1 ? 's' : ''}`;
  return svg(Math.max(...xs) - x, Math.max(...ys) - y, title, h('g', { transform: `translate(${n(-x)} ${n(-y)})` }, ...shapes));
}

const PLACES: Record<LogicName, Point> = {
  S5: [190, 20], B: [110, 80], S4: [270, 80], T: [110, 140], D: [110, 200], K4: [270, 200], K: [190, 260],
};

export const LATTICE_EDGES: [LogicName, LogicName][] = [
  ['K', 'D'], ['K', 'K4'], ['D', 'T'], ['T', 'B'], ['T', 'S4'], ['K4', 'S4'], ['B', 'S5'], ['S4', 'S5'],
];

/** The seven logics; for arguments to which domains do not matter. */
export function lattice({ status: { constant: status }, minima }: MinimalLogic): Element {
  const shapes = LATTICE_EDGES.map(([a, b]) =>
    line([PLACES[a][0], PLACES[a][1] - 14], [PLACES[b][0], PLACES[b][1] + 10]));
  for (const [name, [x, y]] of Object.entries(PLACES) as [LogicName, Point][]) {
    const weakest = minima.some((m) => m.logic === name);
    if (weakest) shapes.push(h('rect', { x: x - 75, y: y - 16, width: 150, height: 26, fill: 'none', stroke: 'currentColor' }));
    shapes.push(h('text', { x, y: y + 2, 'text-anchor': 'middle' }, `${name}: ${status![name]}${weakest ? ' (weakest)' : ''}`));
  }
  return svg(380, 280, 'Lattice of the logics K, D, T, B, K4, S4, S5; stronger logics are higher', ...shapes);
}
