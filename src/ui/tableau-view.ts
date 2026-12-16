/** Tableaux drawn as trees: a column of lines, branches side by side below. */
import type { TraceLine, TraceNode } from '../tableau/prover.ts';
import { print } from '../syntax/print.ts';
import { h } from './vdom.ts';
import type { Element } from './vdom.ts';
import { line, svg, text } from './graph.ts';

const LINE = 20;
export const CHAR = 8.2; // a generous estimate of the width of a 14px serif letter
const GAP = 30;
const FORK = 34;

export function lineText(l: TraceLine): string {
  const body = l.formula
    ? `w${l.world}: ${print(l.sign ? l.formula : { k: 'not', a: l.formula })}`
    : `w${l.world} R w${l.to}`;
  const from = l.from.filter((id) => id > 0);
  return `${l.id}. ${body}   (${l.rule}${from.length ? ' ' + from.join(', ') : ''})`;
}

const MARKS = { closed: '× closed', open: 'open', unfinished: 'not finished', split: '' };

export interface Box {
  node: TraceNode;
  x: number; // centre
  y: number; // top
  width: number; // of the whole subtree
  own: number; // of this node's text
  height: number; // of this node's text
  last: number; // highest line number in the subtree
  children: Box[];
}

const rowWidth = (children: Box[]) =>
  children.reduce((sum, c) => sum + c.width, 0) + GAP * Math.max(0, children.length - 1);

function measure(node: TraceNode): Box {
  const texts = [...node.lines.map(lineText), MARKS[node.status]];
  const own = Math.max(60, ...texts.map((t) => t.length * CHAR));
  const children = node.children.map(measure);
  return {
    node, x: 0, y: 0, own,
    width: Math.max(own, rowWidth(children)),
    height: (node.lines.length + (MARKS[node.status] ? 1 : 0)) * LINE,
    last: Math.max(0, ...node.lines.map((l) => l.id), ...children.map((c) => c.last)),
    children,
  };
}

function place(box: Box, left: number, top: number): void {
  box.x = left + box.width / 2;
  box.y = top;
  let at = left + (box.width - rowWidth(box.children)) / 2;
  for (const child of box.children) {
    place(child, at, top + box.height + FORK);
    at += child.width + GAP;
  }
}

export function layout(root: TraceNode): Box {
  const box = measure(root);
  place(box, 10, 10);
  return box;
}

export function lastLine(root: TraceNode): number {
  return measure(root).last;
}

const bottom = (box: Box): number => Math.max(box.y + box.height, ...box.children.map(bottom));

/**
 * The tableau after `step` lines, in the order the prover wrote them. The layout
 * is that of the finished tree, so nothing moves between steps.
 */
export function tableauSvg(root: TraceNode, step = Infinity): Element {
  const box = layout(root);
  const shapes: Element[] = [];
  const draw = (b: Box) => {
    let y = b.y + 14;
    for (const l of b.node.lines) {
      if (l.id <= step) shapes.push(text(b.x, y, lineText(l)));
      y += LINE;
    }
    const mark = MARKS[b.node.status];
    if (mark && step >= b.last) shapes.push(text(b.x, y, mark));
    for (const child of b.children) {
      if ((child.node.lines[0]?.id ?? 0) > step) continue;
      shapes.push(line([b.x, b.y + b.height + 2], [child.x, child.y - 2]));
      draw(child);
    }
  };
  draw(box);
  return svg(box.width + 20, bottom(box) + 20, 'Tableau; the list below has the same lines', ...shapes);
}

/** The same content as nested lists, for reading without the drawing. */
export function tableauList(node: TraceNode): Element {
  return h('ul', {},
    node.lines.map((l) => h('li', {}, lineText(l))),
    MARKS[node.status] ? h('li', {}, MARKS[node.status]) : null,
    node.children.map((c, i) => h('li', {}, `Branch ${i + 1}`, tableauList(c))));
}
