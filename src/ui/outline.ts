/** A long proof as a list of lines and cases, like an argument in prose: cases unfold when they are opened. */
import type { TraceLine, TraceNode } from '../tableau/types.ts';
import { branchEnd, formulaText, hasWorlds, justification, linesOf } from './tableau-view.ts';
import { math, worldName } from './math.ts';
import { h, toDom } from './vdom.ts';
import type { Element as Markup } from './vdom.ts';

/** Cases up to this length are shown at once. */
const SHORT = 8;

const size = (node: TraceNode) => linesOf(node).length;
const counted = (n: number) => `${n} line${n === 1 ? '' : 's'}`;

const listed = (lines: TraceLine[], closes: boolean, worlds: boolean): Markup =>
  h('ol', { class: 'lines' }, lines.map((l, i) => h('li', { title: justification(l) },
    h('span', { class: 'note' }, `${l.id}.`),
    h('span', {}, math(formulaText(l)), closes && i === lines.length - 1 ? ' ×' : ''),
    worlds && l.formula ? math(worldName(l.world)) : h('span'),
    h('span', { class: 'note' }, l.from.length > 0 ? `${l.rule} ${l.from.join(', ')}` : ''))));

export function showOutline(area: HTMLElement, root: TraceNode): void {
  const worlds = hasWorlds(root);
  const fill = (parent: HTMLElement, node: TraceNode, path = ''): void => {
    parent.append(toDom(listed(node.lines, node.status === 'closed', worlds), document));
    if (node.children.length === 0 && branchEnd(node)) parent.append(toDom(h('p', { class: 'note' }, branchEnd(node)), document));
    node.children.forEach((child, i) => {
      const length = size(child);
      const name = `${path}${i + 1}`;
      const title = h('summary', {}, `Case ${name}: `, math(formulaText(child.lines[0])), h('span', {}, ` ${counted(length)}`));
      const box = toDom(h('details', { class: 'case' }, title), document) as HTMLDetailsElement;
      parent.append(box);
      if (length <= SHORT) {
        box.open = true;
        fill(box, child, `${name}.`);
      } else box.addEventListener('toggle', () => fill(box, child, `${name}.`), { once: true });
    });
  };
  fill(area, root);
}
