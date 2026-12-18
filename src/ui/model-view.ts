/** Countermodels in words, drawings and tables. */
import type { Formula } from '../syntax/ast.ts';
import { EXISTS } from '../syntax/ast.ts';
import { hasIdentity, hasQuantifier, isModal, signature } from '../syntax/inspect.ts';
import type { Model } from '../model/model.ts';
import { worldGraph } from './graph.ts';
import { math, worldName } from './math.ts';
import { h, scroll, table } from './vdom.ts';
import type { Child, Element } from './vdom.ts';

const speaksOfThings = (f: Formula) => hasQuantifier(f) || hasIdentity(f);

export function isPropositional(formulas: Formula[]): boolean {
  const { funcs } = signature(formulas);
  const preds = new Map([...signature(formulas).preds].filter(([name]) => name !== EXISTS)); // E! is the domain of the world
  return !isModal(formulas) && funcs.size === 0 && [...preds.values()].every((arity) => arity === 0)
    && !formulas.some(speaksOfThings);
}

/** The value of a sentence letter at a world: true or false, and in K3, LP and FDE also neither or both. */
function truthValue(m: Model, name: string, w = 0): string {
  const at = (rows?: number[][]) => (rows ?? []).some((r) => r[0] === w);
  const yes = at(m.preds[name]);
  if (!m.anti) return String(yes);
  const no = at(m.anti[name]);
  return yes && no ? 'both' : yes ? 'true' : no ? 'false' : 'neither';
}

/** A propositional structure: "p, r true; q false", in K3, LP and FDE also "s both" or "t neither". */
export function valuation(m: Model, formulas: Formula[]): Child[] {
  const names = [...signature(formulas).preds.keys()];
  const parts = ['true', 'both', 'neither', 'false'].map((value) => {
    const some = names.filter((name) => truthValue(m, name) === value);
    return some.length === 0 ? [] : [...some.flatMap((name, i) => [...(i ? [', '] : []), math(name)]), ` ${value}`];
  }).filter((part) => part.length > 0);
  return names.length === 0 ? ['any'] : parts.flatMap((part, i) => [...(i ? ['; '] : []), ...part]);
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const braces = (items: (string | number)[]) => (items.length > 0 ? `{${items.join(', ')}}` : '∅');
const tuple = (t: number[]) => (t.length === 1 ? String(t[0]) : `⟨${t.join(', ')}⟩`);
const MAX_VALUES = 30;

/** A sentence letter's value at a world, as a button that changes it when the model is editable. */
const letterCell = (m: Model, name: string, w: number, edit: boolean): Child =>
  (edit ? h('button', { type: 'button', 'data-letter': name, 'data-world': w, title: `Make ${name} ${truthValue(m, name, w) === 'true' ? 'false' : 'true'} at ${worldName(w)}` }, truthValue(m, name, w)) : truthValue(m, name, w));

/**
 * Worlds, arrows, individuals and extensions. With `edit`, the values of sentence letters are
 * buttons (data-letter, data-world) that the page uses to change them.
 */
export function modelView(m: Model, formulas: Formula[], edit = false): Element {
  if (isPropositional(formulas) && !m.persistent) {
    if (!edit) return h('p', {}, ...valuation(m, formulas));
    const letters = [...signature(formulas).preds.keys()];
    return table(letters.map((name) => math(name)), [letters.map((name) => letterCell(m, name, 0, true))]);
  }
  const { preds, funcs } = signature(formulas);
  const modal = isModal(formulas) || m.persistent === true; // Kripke models of intuitionistic logic have states
  const tuples = (arity: number): number[][] =>
    arity === 0 ? [[]] : tuples(arity - 1).flatMap((t) => range(m.domain).map((d) => [...t, d]));
  const extension = (rows: number[][] | undefined, w: number) => braces((rows ?? []).filter((r) => r[0] === w).map((r) => tuple(r.slice(1))));
  // Each predicate as columns: its extension, and in LP also its anti-extension (where it is false).
  const columns: [string, (w: number) => Child][] = [...preds].flatMap(([name, arity]): [string, (w: number) => Child][] =>
    arity === 0 ? [[name, (w) => letterCell(m, name, w, edit)]]
    : m.anti ? [[`${name}⁺`, (w) => extension(m.preds[name], w)], [`${name}⁻`, (w) => extension(m.anti![name], w)]]
    : [[name, (w) => extension(m.preds[name], w)]]);
  const value = (name: string, args: number[]) =>
    m.funcs[name]?.find((r) => args.every((x, i) => r[i] === x))?.[args.length] ?? 0;


  const rows: [Child, Child][] = [];
  if (funcs.size > 0 || [...preds.values()].some((arity) => arity > 0) || formulas.some(speaksOfThings)) {
    rows.push(['D', braces(range(m.domain)) + (modal && !m.exists ? ' at every world' : '')]);
  }
  // Free logic: names may denote what does not exist; the quantifiers range over what does.
  if (!modal && m.exists) rows.push([math(EXISTS), braces(m.exists[0])]);
  for (const [name, arity] of funcs) {
    const all = tuples(arity);
    const shown = all.slice(0, MAX_VALUES).map((t) => (arity === 0 ? '' : `${tuple(t)} ↦ `) + value(name, t));
    rows.push([math(name), shown.join(', ') + (all.length > MAX_VALUES ? ', …' : '')]);
  }
  if (!modal) for (const [name, cell] of columns) rows.push([math(name), cell(0)]);
  const things = rows.length === 0 ? null : scroll(h('table', { class: 'plain' },
    h('tbody', {}, rows.map(([head, cell]) => h('tr', {}, h('th', { scope: 'row' }, head), h('td', {}, cell))))));
  if (!modal) return h('div', {}, things);

  const sees = (w: number): Child[] => {
    const seen = m.access.filter(([a]) => a === w).map(([, b]) => b).sort((a, b) => a - b);
    return seen.length === 0 ? ['∅'] : seen.flatMap((b, i) => [...(i ? [', '] : []), math(worldName(b))]);
  };
  const later = (w: number): Child[] => {
    const next = (m.order ?? []).filter(([a]) => a === w).map(([, b]) => b).sort((a, b) => a - b);
    return next.length === 0 ? ['∅'] : next.flatMap((b, i) => [...(i ? [', '] : []), math(worldName(b))]);
  };
  // Intuitionistic modal models have two relations: ≤ (dashed, its covering pairs) and R.
  const heads = m.order ? ['State', 'Next (≤)', 'Sees (R)'] : m.persistent ? ['State', 'Next'] : ['World', 'Accessible'];
  return h('div', {}, scroll(worldGraph(m)),
    m.order ? h('p', { class: 'note' }, 'Dashed arrows: ≤, to the next states; solid arrows: R.') : null, things,
    table([...heads, ...(m.exists ? ['D(w)'] : []), ...columns.map(([name]) => math(name))], range(m.worlds).map((w) => [
      math(worldName(w)), ...(m.order ? [later(w)] : []), sees(w), ...(m.exists ? [braces(m.exists[w])] : []), ...columns.map(([, cell]) => cell(w)),
    ])));
}
