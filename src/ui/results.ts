/** The results on the page: each part is put in its place as it arrives. */
import type { Results, Tableau } from '../features/run.ts';
import type { MinimalLogic } from '../features/analysis.ts';
import { DOMAIN_NAMES } from '../logics.ts';
import type { LogicName } from '../logics.ts';
import { TIME_UP } from '../tableau/types.ts';
import { TIME_LIMITS } from './input.ts';
import { showOutline } from './outline.ts';
import { analysisView, answerView, countermodelView, editable, flipped, tableauSummary, trialView } from './render.ts';
import { modelView } from './model-view.ts';
import type { Model } from '../model/model.ts';
import type { Context } from './render.ts';
import { showTree } from './tree.ts';
import { copyButton } from './clipboard.ts';
import { modelLatex } from './latex.ts';
import { linesOf } from './tableau-view.ts';
import { h, toDom } from './vdom.ts';
import type { Child } from './vdom.ts';

/** A longer proof would be a very wide drawing; it becomes a list of cases. */
const DRAWN = 60;

export const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
export const add = (parent: HTMLElement, child: Child) => parent.appendChild(toDom(child, document)) as HTMLElement;
export const show = (area: HTMLElement, ...content: (Child | null)[]) =>
  area.replaceChildren(...content.filter((c) => c !== null).map((c) => toDom(c, document)));

const [verdictArea, modelArea, treeArea, analysisArea] = ['verdict', 'model', 'tree', 'analysis'].map((id) => get(id));

/** The domain keys say under which domains the argument is valid in the chosen logic, if it is one of the seven compared. */
export function markSettings(data?: MinimalLogic, { logic }: Partial<Context> = {}): void {
  const mark = (name: string, verdicts: (string | undefined)[]) => get(name).querySelectorAll('small').forEach((small, i) => {
    const verdict = verdicts[i];
    small.textContent = verdict ? { valid: '✓', invalid: '✗', unknown: '?' }[verdict]! : ' ';
    small.title = verdict ?? '';
  });
  mark('domains', DOMAIN_NAMES.map((d) => data?.status[d]?.[logic as LogicName]));
}

function showTableau(tableau: Tableau, found: Results): void {
  const valid = found.validity?.status === 'valid';
  const length = linesOf(tableau.root).length;
  const long = valid && length > DRAWN;
  // For an invalid argument the model is the answer; the tree is there for those who ask.
  const open = valid && !long;
  const label = valid ? 'Proof' : found.validity?.status === 'invalid' ? 'Attempted proof' : 'Beginning of a proof';
  const summary = tableauSummary(tableau, found.validity);
  show(treeArea, h('details', {}, h('summary', {}, label, h('span', { class: 'note' }, ` ${length} lines`)), summary ? h('p', { class: 'note' }, summary) : null));
  const box = treeArea.firstElementChild as HTMLDetailsElement;
  const draw = () => (long ? showOutline(box, tableau.root) : showTree(box, tableau));
  if (open) {
    box.open = true;
    draw();
  } else box.addEventListener('toggle', draw, { once: true });
}

function showAnalysis(found: Results, context: Context): void {
  // What the reader has opened stays open while more arrives.
  const name = (d: Element) => `${d.closest('tr')?.firstChild?.textContent} ${d.firstChild!.textContent}`;
  const open = new Set([...analysisArea.querySelectorAll('details[open]')].map(name));
  show(analysisArea, analysisView(found, found.validity!, context));
  for (const d of analysisArea.querySelectorAll('details')) d.open = open.has(name(d));
}

/** The answer; `retry` searches again for that many seconds. */
function showAnswer(found: Results, context: Context, retry: (seconds: number) => void): void {
  const verdict = found.validity!;
  show(verdictArea, answerView(verdict, context, found.satisfiability?.satisfiable === 'no'));
  const longer = TIME_LIMITS.find((t) => 1000 * t > context.ms);
  if (verdict.status === 'unknown' && verdict.reason === TIME_UP && longer) {
    add(verdictArea, h('button', { type: 'button' }, `search for up to ${longer} seconds`)).addEventListener('click', () => retry(longer));
  }
}

/** The countermodel with values that can be changed, and what each change does to the argument. */
function showTrial(found: Model, context: Context): void {
  const { premises, conclusion } = context.argument;
  const area = document.createElement('div');
  const draw = (m: Model) => {
    show(area, modelView(m, [...premises, conclusion], true), trialView(m, context));
    area.onclick = (event) => {
      const cell = (event.target as Element).closest<HTMLElement>('[data-letter]');
      if (!cell) return;
      draw(flipped(m, cell.dataset.letter!, Number(cell.dataset.world)));
      area.querySelector<HTMLElement>(`[data-letter="${cell.dataset.letter}"][data-world="${cell.dataset.world}"]`)?.focus();
    };
  };
  draw(found);
  modelArea.replaceChildren(area);
}

/** Shows a part that has just been added to what was found. */
export function showPart(part: Results, found: Results, context: Context, retry: (seconds: number) => void): void {
  if (part.validity) {
    const { validity: v } = part;
    if (v.status === 'invalid' && editable(v.model, context)) showTrial(v.model, context);
    else show(modelArea, countermodelView(v, context));
    if (v.status === 'invalid') {
      const { premises, conclusion } = context.argument;
      modelArea.append(copyButton('LaTeX', () => modelLatex(v.model, [...premises, conclusion])));
    }
    show(treeArea);
  }
  if (part.validity || part.satisfiability) showAnswer(found, context, retry);
  if (part.tableau) showTableau(part.tableau, found);
  else showAnalysis(found, context);
  if (part.minimalLogic) markSettings(part.minimalLogic, context);
}
