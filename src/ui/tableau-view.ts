/**
 * Proof trees. Every line has four columns, as in a textbook: its number, the
 * formula centred on the axis of its branch, its world, and the lines it comes from.
 */
import type { TraceLine, TraceNode } from '../tableau/types.ts';
import { show } from '../syntax/print.ts';
import { isModal } from '../syntax/inspect.ts';
import { h } from './vdom.ts';
import type { Element } from './vdom.ts';
import { line, svg } from './graph.ts';
import { math, typeset, worldName } from './math.ts';

/** The width of a piece of text; the page measures it with the real font. */
export type Measure = (text: string) => number;
export const estimate: Measure = (text) => text.length * 9;

export interface ViewOptions {
  /** Only the first lines, in the order in which the tree was built. */
  step?: number;
  /** Name the rule in every line. */
  rules?: boolean;
  measure?: Measure;
}

const LINE = 25;
const GAP = 26; // between neighbouring branches
const FORK = 32;
const COLUMN = 9;
const MARGIN = 6;

const MARK = { closed: '×', open: 'open', unfinished: '…', split: '' };

export function formulaText(l: TraceLine): string {
  if (l.equal !== undefined) return `${worldName(l.world)} = ${worldName(l.equal)}`;
  if (!l.formula) {
    const [a, b] = [worldName(l.world), worldName(l.to!)];
    if (l.signed && !l.modal) return l.sign === false ? `${a} ≰ ${b}` : `${a} ≤ ${b}`;
    return l.sign === false ? `¬${a}R${b}` : `${a}R${b}`;
  }
  if (l.signed) return `${l.sign ? 'T' : 'F'} ${show(l.formula)}`;
  return show(l.sign ? l.formula : { k: 'not', a: l.formula });
}

function sourceText(l: TraceLine, rules: boolean): string {
  const from = l.from.join(', ');
  const name = rules ? l.rule : '';
  return name || from ? `(${name}${name && from ? ' ' : ''}${from})` : '';
}

const listed = (ids: number[]) => (ids.length === 1 ? `line ${ids[0]}` : `lines ${ids.slice(0, -1).join(', ')} and ${ids.at(-1)}`);

/** How a branch ends, in words; empty where it splits. */
export function branchEnd(node: TraceNode): string {
  if (node.status === 'closed') {
    const by = node.closedBy ?? [];
    if (by.length === 0) return 'Closed.';
    return by.length === 1 ? `Closed by ${listed(by)}.` : `Closed: ${listed(by)} contradict each other.`;
  }
  return { open: 'Open.', unfinished: 'Not continued.', split: '' }[node.status];
}

/** What a line rests on, in words. */
export function justification(l: TraceLine): string {
  if (l.from.length === 0) return l.rule;
  return `from ${l.from.join(' and ')} by ${/^[a-z]/.test(l.rule) ? 'the ' : ''}${l.rule}${/rule$/.test(l.rule) ? '' : ' rule'}`;
}

const nodes = (n: TraceNode): TraceNode[] => [n, ...n.children.flatMap(nodes)];
export const linesOf = (root: TraceNode): TraceLine[] => nodes(root).flatMap((n) => n.lines);
/** World labels would only be noise in arguments without modal operators. */
export const hasWorlds = (root: TraceNode): boolean =>
  linesOf(root).some((l) => l.to !== undefined || l.world > 0 || isModal([l.formula!]));
export const lastLine = (root: TraceNode): number => Math.max(0, ...linesOf(root).map((l) => l.id));

/** A rectangle that must stay clear, relative to the axis and top of its subtree. */
interface Area { left: number; right: number; top: number; bottom: number }

export interface Box {
  node: TraceNode;
  /** The axis on which formulas are centred, and the top of the first line. */
  x: number;
  y: number;
  height: number;
  /** Half the width of the widest formula; width of the world column. */
  half: number;
  worlds: number;
  /** Extent of this node's own lines from the axis. */
  left: number;
  right: number;
  last: number;
  children: Box[];
  areas: Area[];
}

export function layout(root: TraceNode, { measure = estimate, rules = false }: ViewOptions = {}): Box {
  const labelled = hasWorlds(root);
  const widest = (texts: string[]) => Math.max(0, ...texts.map((t) => measure(typeset(t))));

  const build = (node: TraceNode): Box => {
    const { lines } = node;
    const half = Math.max(8, widest([...lines.map(formulaText), MARK[node.status]]) / 2);
    const worlds = labelled && lines.length > 0 ? widest(lines.map((l) => worldName(l.world))) : 0;
    const sources = widest(lines.map((l) => sourceText(l, rules)));
    const left = half + COLUMN + widest(lines.map((l) => `${l.id}.`));
    const right = half + (worlds ? COLUMN + worlds : 0) + (sources ? COLUMN + sources : 0);
    const height = (lines.length + (MARK[node.status] ? 1 : 0)) * LINE;
    const children = node.children.map(build);

    // Each subtree moves as far to the left as the ones before it allow.
    const placed: Area[] = [];
    for (const child of children) {
      let shift = placed.length > 0 ? -Infinity : 0;
      for (const a of placed) {
        for (const b of child.areas) if (a.top < b.bottom && b.top < a.bottom) shift = Math.max(shift, a.right + GAP - b.left);
      }
      child.x = shift;
      placed.push(...child.areas.map((a) => ({ ...a, left: a.left + shift, right: a.right + shift })));
    }
    const middle = children.length > 0 ? (children[0].x + children.at(-1)!.x) / 2 : 0;
    for (const child of children) child.x -= middle;
    const top = height + FORK;
    const areas: Area[] = [{ left: -left, right, top: 0, bottom: height }];
    if (children.length > 0) areas.push({ left: children[0].x, right: children.at(-1)!.x, top: height, bottom: top });
    areas.push(...placed.map((a) => (
      { left: a.left - middle, right: a.right - middle, top: a.top + top, bottom: a.bottom + top })));
    const last = Math.max(0, ...lines.map((l) => l.id), ...children.map((c) => c.last));
    return { node, x: 0, y: 0, height, half, worlds, left, right, last, children, areas };
  };
  const place = (box: Box, x: number, y: number): void => {
    box.x = x;
    box.y = y;
    for (const child of box.children) place(child, x + child.x, y + box.height + FORK);
  };
  const box = build(root);
  place(box, MARGIN - Math.min(...box.areas.map((a) => a.left)), MARGIN);
  return box;
}

const cell = (x: number, y: number, anchor: string, kind: string, text: string): Element =>
  h('text', { x: Math.round(x * 10) / 10, y, 'text-anchor': anchor, class: kind }, kind === 'note' ? text : typeset(text));

/** The layout is that of the finished tree, so nothing moves between steps. */
export function tableauSvg(root: TraceNode, options: ViewOptions = {}): Element {
  const { step = Infinity, rules = false } = options;
  const box = layout(root, options);
  const labelled = hasWorlds(root);
  const shapes: Element[] = [];
  const draw = (b: Box) => {
    let y = b.y;
    for (const l of b.node.lines) {
      const base = y + 18;
      y += LINE;
      if (l.id > step) continue;
      shapes.push(h('g', { 'data-line': l.id, 'data-from': l.from.join(' ') },
        h('title', {}, `Line ${l.id}: ${justification(l)}`),
        h('rect', { x: Math.round(b.x - b.half - 4), y: y - LINE + 1, width: Math.round(2 * b.half + 8), height: LINE - 2, fill: 'none', 'pointer-events': 'all' }),
        cell(b.x - b.half - COLUMN, base, 'end', 'note', `${l.id}.`),
        cell(b.x, base, 'middle', 'formula', formulaText(l)),
        labelled && l.formula ? cell(b.x + b.half + COLUMN, base, 'start', 'world', worldName(l.world)) : null,
        cell(b.x + b.half + COLUMN + (b.worlds ? b.worlds + COLUMN : 0), base, 'start', 'note', sourceText(l, rules))));
    }
    const mark = MARK[b.node.status];
    if (mark && step >= (b.last || box.last)) {
      shapes.push(h('g', {}, h('title', {}, branchEnd(b.node)), cell(b.x, y + 17, 'middle', b.node.status === 'closed' ? 'mark' : 'note', mark)));
    }
    for (const child of b.children) {
      // A branch that was not continued has no lines and appears last.
      if ((child.node.lines[0]?.id ?? box.last) > step) continue;
      shapes.push(line([b.x, b.y + b.height + 3], [child.x, child.y - 1]));
      draw(child);
    }
  };
  draw(box);
  const width = Math.max(...box.areas.map((a) => a.right)) + box.x + MARGIN;
  const height = Math.max(...box.areas.map((a) => a.bottom)) + box.y + MARGIN;
  return svg(width, height, 'Proof tree; the text version has the same lines', ...shapes);
}

/**
 * The same content as nested lists, for reading without the drawing: each case is indented
 * under the line that splits, numbered by its place (case 2.1 is the first case within case 2),
 * and each branch ends by saying which lines close it.
 */
export function tableauList(root: TraceNode): Element {
  const labelled = hasWorlds(root);
  const list = (node: TraceNode, path: string): Element => h('ul', { class: path ? 'case' : 'proof' },
    node.lines.map((l) => h('li', {}, `${l.id}. `, math(formulaText(l)),
      labelled && l.formula ? [' at ', math(worldName(l.world))] : [], h('span', { class: 'note' }, ` (${justification(l)})`))),
    branchEnd(node) ? h('li', { class: 'note' }, branchEnd(node)) : null,
    node.children.map((c, i) => h('li', {}, h('b', {}, `Case ${path}${i + 1}`), list(c, `${path}${i + 1}.`))));
  return list(root, '');
}
