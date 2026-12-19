/** The results on the page: each part is put in its place as it arrives. */
import type { Results, Tableau } from '../features/run.ts';
import type { MinimalLogic } from '../features/analysis.ts';
import { DOMAIN_NAMES } from '../logics.ts';
import type { LogicName } from '../logics.ts';
import { TIME_UP } from '../tableau/types.ts';
import { TIME_LIMITS } from './input.ts';
import { showOutline } from './outline.ts';
import { analysisView, answerView, countermodelView, tableauSummary } from './render.ts';
import { addIndividual, addWorld, editable, judge, nextValue, removeIndividual, removeWorld, toggleArrow, toggleExists, toggleTuple } from './trial.ts';
import { hasQuantifier, hasIdentity, isModal, signature } from '../syntax/inspect.ts';
import { modelView } from './model-view.ts';
import type { Model } from '../model/model.ts';
import type { Context } from './render.ts';
import { showTree } from './tree.ts';
import { copyButton } from './clipboard.ts';
import { modelLatex } from './latex.ts';
import { linesOf } from './tableau-view.ts';
import { truthTable } from '../features/truth-table.ts';
import { truthTableView } from './truth-table-view.ts';
import { h, toDom } from './vdom.ts';
import { worldName } from './math.ts';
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

function showTableau(tableau: Tableau, found: Results, context: Context): void {
  const valid = found.validity?.status === 'valid';
  const length = linesOf(tableau.root).length;
  const long = valid && length > DRAWN;
  // For an invalid argument the model is the answer; the tree is there for those who ask.
  const open = valid && !long;
  const label = valid ? 'Proof' : found.validity?.status === 'invalid' ? 'Attempted proof' : 'Beginning of a proof';
  const summary = tableauSummary(tableau, found.validity);
  show(treeArea, h('details', {}, h('summary', {}, label, h('span', { class: 'note' }, ` ${length} lines`)), summary ? h('p', { class: 'note' }, summary) : null));
  const box = treeArea.firstElementChild as HTMLDetailsElement;
  const truth = truthTable(context.argument, context.base);
  if (truth) add(treeArea, truthTableView(truth, context.argument));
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

/**
 * The countermodel with everything that can be changed: values, extensions, arrows, domains, and
 * the number of worlds and individuals; below it, what the changed model makes of the argument.
 */
function showTrial(found: Model, context: Context): void {
  const { premises, conclusion } = context.argument;
  const formulas = [...premises, conclusion];
  const modal = isModal(formulas);
  const things = formulas.some((f) => hasQuantifier(f) || hasIdentity(f)) || [...signature(formulas).preds.values()].some((n) => n > 0);
  const parts = [signature(formulas).preds.size > 0 ? 'a value' : '', things ? 'an element' : '', modal ? 'an arrow' : ''].filter(Boolean);
  const changeable = `Click ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} or ${parts.at(-1)}` : parts[0] ?? 'an arrow'} to change it.`;
  const area = document.createElement('div');
  let current = found;
  const draw = (m: Model, focus?: string) => {
    current = m;
    const { values, upshot } = judge(m, context);
    const where = modal ? (context.global ? ' (premises at every world, conclusion at w)' : ' at w') : '';
    const tools = [
      ...(modal ? [['add-world', 'add a world'], ...(m.worlds > 1 ? [['remove-world', `remove ${worldName(m.worlds - 1)}`]] : [])] : []),
      ...(things ? [['add-individual', 'add an individual'], ...(m.domain > 1 ? [['remove-individual', `remove ${m.domain - 1}`]] : [])] : []),
      ...(m !== found ? [['reset', 'back to the countermodel found']] : []),
    ];
    show(area, modelView(m, formulas, true),
      h('p', { class: 'note', 'aria-live': 'polite' }, `${changeable} Now${where}: ${values.join(', ')}. `, h('b', {}, upshot)),
      tools.length > 0 ? h('p', { class: 'steps' }, tools.map(([tool, label]) => h('button', { type: 'button', 'data-tool': tool }, label))) : null);
    area.querySelector('.note')!.before(copyButton('LaTeX', () => modelLatex(current, formulas)));
    if (focus) area.querySelector<HTMLElement>(focus)?.focus();
  };
  area.onclick = (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-edit], button[data-tool]');
    if (!button) return;
    const d = button.dataset;
    const row = (d.row ?? '').split(',').map(Number);
    const m = current;
    const next = d.edit === 'value' ? nextValue(m, d.name!, row, context)
      : d.edit === 'tuple' ? toggleTuple(m, d.name!, d.sign as '+' | '-', row)
      : d.edit === 'arrow' ? toggleArrow(m, Number(d.from), Number(d.to))
      : d.edit === 'exists' ? toggleExists(m, Number(d.world), Number(d.individual))
      : d.tool === 'add-world' ? addWorld(m) : d.tool === 'remove-world' ? removeWorld(m)
      : d.tool === 'add-individual' ? addIndividual(m) : d.tool === 'remove-individual' ? removeIndividual(m)
      : found;
    // Focus stays on the same switch, or on the tool if it is still there.
    const same = [...Object.entries(d)].map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${v}"]`).join('');
    draw(next, `button${same}`);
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
    if (v.status === 'invalid' && !editable(v.model, context)) {
      const { premises, conclusion } = context.argument;
      modelArea.append(copyButton('LaTeX', () => modelLatex(v.model, [...premises, conclusion])));
    }
    show(treeArea);
  }
  if (part.validity || part.satisfiability) showAnswer(found, context, retry);
  if (part.tableau) showTableau(part.tableau, found, context);
  else showAnalysis(found, context);
  if (part.minimalLogic) markSettings(part.minimalLogic, context);
}
