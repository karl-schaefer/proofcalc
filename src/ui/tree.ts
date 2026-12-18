/** The proof tree on the page: drawn to fit, gone through line by line, with its lines explained. */
import type { Tableau } from '../features/run.ts';
import { estimate, justification, lastLine, layout, linesOf, tableauList, tableauSvg } from './tableau-view.ts';
import type { Measure } from './tableau-view.ts';
import { details, h, toDom } from './vdom.ts';
import { copyButton } from './clipboard.ts';
import { tableauLatex } from './latex.ts';
import type { Element as Markup } from './vdom.ts';

/** Trees shrink this far before they scroll. */
const MIN_SCALE = 0.75;

const pen = document.createElement('canvas').getContext('2d');
const measure: Measure = (text) => {
  if (!pen) return estimate(text);
  return pen.measureText(text).width;
};

const make = <T extends Element>(markup: Markup) => toDom(markup, document) as unknown as T;

/** Fills the area, which must already be visible so that its width is known. */
export function showTree(area: HTMLElement, { root }: Tableau): void {
  const total = lastLine(root);
  const lines = new Map(linesOf(root).map((l) => [String(l.id), l]));
  const view = make<HTMLElement>(h('div', { class: 'tree scroll', tabindex: 0, role: 'group', 'aria-label': 'Proof tree' }));
  const button = (label: string) => make<HTMLButtonElement>(h('button', { type: 'button' }, label));
  const [previous, next, all] = ['previous', 'next', 'show all'].map(button);
  const slider = make<HTMLInputElement>(h('input', { type: 'range', min: 1, max: total, value: total, 'aria-label': 'Lines shown' }));
  const naming = make<HTMLLabelElement>(h('label', {}, h('input', { type: 'checkbox' }), ' rule names'));
  const rules = naming.querySelector('input')!;
  const note = document.createElement('output');
  const controls = make<HTMLElement>(h('div', { class: 'steps' }));
  controls.append(previous, slider, next, all, naming, copyButton('LaTeX', () => tableauLatex(root), () => controls), note);
  area.append(view, controls, toDom(details('As text', tableauList(root)), document));

  // Set once the tree is on the page: the typeface is that of the stylesheet, the size that of its drawings.
  const { fontFamily } = getComputedStyle(view);
  if (pen) pen.font = `15px ${fontFamily}`;

  const draw = () => {
    const step = Number(slider.value);
    const tree = make<SVGSVGElement>(tableauSvg(root, { step, rules: rules.checked, measure }));
    const [width, height] = [Number(tree.getAttribute('width')), Number(tree.getAttribute('height'))];
    const scale = Math.min(1, Math.max(MIN_SCALE, view.clientWidth / width));
    tree.setAttribute('width', String(width * scale));
    tree.setAttribute('height', String(height * scale));
    // The trunk of the tree, not its bounding box, stands on the middle axis of the column, as
    // far as the drawing then still fits; numbers on the left and citations on the right differ
    // in width, and so do the left and right branches.
    const box = layout(root, { measure, rules: rules.checked });
    const [axis, from] = [box.x * scale, (box.x - box.left) * scale];
    const room = view.clientWidth - width * scale;
    tree.style.margin = `0.75rem 0 0.75rem ${room > 0 ? Math.round(Math.min(room, Math.max(0, view.clientWidth / 2 - axis))) : 0}px`;
    const before = view.childElementCount > 0 ? view.scrollLeft : null;
    view.replaceChildren(tree);
    // A wider tree scrolls: at first with the trunk in the middle, unless that would cut off the
    // root's line numbers.
    if (room < 0) view.scrollLeft = before ?? Math.max(0, Math.min(axis - view.clientWidth / 2, from - 6));
    previous.disabled = step === 1;
    next.disabled = all.hidden = step === total;
    explain(step < total ? String(step) : undefined);
  };
  /** Says where a line comes from and marks the lines it cites. */
  const explain = (id?: string) => {
    const line = id === undefined ? undefined : lines.get(id);
    note.textContent = line ? `Line ${line.id}: ${justification(line)}` : '';
    for (const g of view.querySelectorAll('g[data-line]')) {
      g.classList.toggle('cited', line?.from.includes(Number(g.getAttribute('data-line'))) ?? false);
    }
  };
  const go = (step: number) => {
    slider.value = String(step);
    draw();
  };
  previous.addEventListener('click', () => go(Number(slider.value) - 1));
  next.addEventListener('click', () => go(Number(slider.value) + 1));
  all.addEventListener('click', () => go(total));
  slider.addEventListener('input', draw);
  rules.addEventListener('change', draw);
  view.addEventListener('mouseover', (event) => {
    const id = (event.target as Element).closest('g[data-line]')?.getAttribute('data-line');
    if (id) explain(id);
  });
  // Touch screens have no hover: a tap on a line explains it.
  view.addEventListener('click', (event) => {
    const id = (event.target as Element).closest('g[data-line]')?.getAttribute('data-line');
    if (id) explain(id);
  });
  view.addEventListener('mouseleave', () => explain(Number(slider.value) < total ? slider.value : undefined));
  draw();
  // A phone turned on its side, or a window made narrower, gets the tree drawn to its new width.
  let width = view.clientWidth;
  new ResizeObserver(() => {
    if (view.clientWidth === width || !view.isConnected) return;
    width = view.clientWidth;
    draw();
  }).observe(view);
}
