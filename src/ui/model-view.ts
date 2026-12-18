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

/** A propositional structure: "p, r true; q false". */
export function valuation(m: Model, formulas: Formula[]): Child[] {
  const names = [...signature(formulas).preds.keys()];
  const part = (value: boolean): Child[] => {
    const some = names.filter((name) => ((m.preds[name]?.length ?? 0) > 0) === value);
    return some.length === 0 ? [] : [...some.flatMap((name, i) => [...(i ? [', '] : []), math(name)]), ` ${value}`];
  };
  const [yes, no] = [part(true), part(false)];
  return names.length === 0 ? ['any'] : [...yes, ...(yes.length && no.length ? ['; '] : []), ...no];
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const braces = (items: (string | number)[]) => (items.length > 0 ? `{${items.join(', ')}}` : '∅');
const tuple = (t: number[]) => (t.length === 1 ? String(t[0]) : `⟨${t.join(', ')}⟩`);
const MAX_VALUES = 30;

/** Worlds, arrows, individuals and extensions. */
export function modelView(m: Model, formulas: Formula[]): Element {
  if (isPropositional(formulas)) return h('p', {}, ...valuation(m, formulas));
  const { preds, funcs } = signature(formulas);
  const modal = isModal(formulas);
  const tuples = (arity: number): number[][] =>
    arity === 0 ? [[]] : tuples(arity - 1).flatMap((t) => range(m.domain).map((d) => [...t, d]));
  const extension = (name: string, arity: number, w: number): string => {
    const rows = (m.preds[name] ?? []).filter((r) => r[0] === w).map((r) => r.slice(1));
    return arity === 0 ? String(rows.length > 0) : braces(rows.map(tuple));
  };
  const value = (name: string, args: number[]) =>
    m.funcs[name]?.find((r) => args.every((x, i) => r[i] === x))?.[args.length] ?? 0;


  const rows: [Child, string][] = [];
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
  if (!modal) for (const [name, arity] of preds) rows.push([math(name), extension(name, arity, 0)]);
  const things = rows.length === 0 ? null : scroll(h('table', { class: 'plain' },
    h('tbody', {}, rows.map(([head, cell]) => h('tr', {}, h('th', { scope: 'row' }, head), h('td', {}, cell))))));
  if (!modal) return h('div', {}, things);

  const sees = (w: number): Child[] => {
    const seen = m.access.filter(([a]) => a === w).map(([, b]) => b).sort((a, b) => a - b);
    return seen.length === 0 ? ['∅'] : seen.flatMap((b, i) => [...(i ? [', '] : []), math(worldName(b))]);
  };
  return h('div', {}, scroll(worldGraph(m)), things,
    table(['World', 'Accessible', ...(m.exists ? ['D(w)'] : []), ...[...preds.keys()].map(math)], range(m.worlds).map((w) => [
      math(worldName(w)), sees(w), ...(m.exists ? [braces(m.exists[w])] : []), ...[...preds].map(([name, arity]) => extension(name, arity, w)),
    ])));
}
