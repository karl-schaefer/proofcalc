/** Countermodels in words, drawings and tables. */
import type { Formula } from '../syntax/ast.ts';
import { hasIdentity, hasQuantifier, isModal, signature } from '../syntax/inspect.ts';
import type { Model } from '../model/model.ts';
import { worldGraph } from './graph.ts';
import { math, worldName } from './math.ts';
import { details, h, listed, scroll, table } from './vdom.ts';
import type { Child, Element } from './vdom.ts';

const speaksOfThings = (f: Formula) => hasQuantifier(f) || hasIdentity(f);

export function isPropositional(formulas: Formula[]): boolean {
  const { preds, funcs } = signature(formulas);
  return !isModal(formulas) && funcs.size === 0 && [...preds.values()].every((arity) => arity === 0)
    && !formulas.some(speaksOfThings);
}

/** "p and q are true and r is false" */
export function valuation(m: Model, formulas: Formula[]): Child[] {
  const names = [...signature(formulas).preds.keys()];
  const part = (value: boolean): Child[][] => {
    const some = names.filter((name) => ((m.preds[name]?.length ?? 0) > 0) === value);
    return some.length === 0 ? [] : [[...listed(some.map((name) => [math(name)])), `${some.length > 1 ? ' are' : ' is'} ${value}`]];
  };
  return listed([...part(true), ...part(false)]);
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const braces = (items: (string | number)[]) => (items.length > 0 ? `{${items.join(', ')}}` : '∅');
const tuple = (t: number[]) => (t.length === 1 ? String(t[0]) : `⟨${t.join(', ')}⟩`);
const MAX_VALUES = 30;

/** Worlds, arrows, individuals and extensions. */
export function modelView(m: Model, formulas: Formula[]): Element {
  if (isPropositional(formulas)) return h('p', {}, 'For example, ', valuation(m, formulas), '.');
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

  /** "a is 0", "f(0) = 1, f(1) = 0" */
  const values = (name: string, arity: number): Child[] => {
    if (arity === 0) return [math(name), ` is ${value(name, [])}`];
    const all = tuples(arity);
    return [all.slice(0, MAX_VALUES).map((t) => `${name}(${t.join(', ')}) = ${value(name, t)}`).join(', ') + (all.length > MAX_VALUES ? ', …' : '')];
  };
  /** " is true of 0 and 1", " relates 0 to 1" */
  const fact = (name: string, arity: number): Child[] => {
    const found = (m.preds[name] ?? []).map((r) => r.slice(1));
    if (arity === 0) return [` is ${found.length > 0}`];
    if (found.length === 0) return [arity === 2 ? ' relates nothing to anything' : ' is true of nothing'];
    return [arity === 2 ? ' relates ' : ' is true of ', ...listed(found.map((t) => [arity === 2 ? `${t[0]} to ${t[1]}` : tuple(t)]))];
  };

  const rows: [Child, string][] = [];
  if (funcs.size > 0 || [...preds.values()].some((arity) => arity > 0) || formulas.some(speaksOfThings)) {
    rows.push(['Individuals', braces(range(m.domain)) + (modal && !m.exists ? ' at every world' : '')]);
  }
  for (const [name, arity] of funcs) {
    const all = tuples(arity);
    const shown = all.slice(0, MAX_VALUES).map((t) => (arity === 0 ? '' : `${tuple(t)} ↦ `) + value(name, t));
    rows.push([math(name), shown.join(', ') + (all.length > MAX_VALUES ? ', …' : '')]);
  }
  if (!modal) for (const [name, arity] of preds) rows.push([math(name), extension(name, arity, 0)]);
  const things = rows.length === 0 ? null : scroll(h('table', { class: 'plain' },
    h('tbody', {}, rows.map(([head, cell]) => h('tr', {}, h('th', { scope: 'row' }, head), h('td', {}, cell))))));
  if (!modal) {
    return h('div', {}, h('p', {}, m.domain === 1 ? 'There is just one thing, 0.' : ['There are just ', String(m.domain), ' things: ', ...listed(range(m.domain).map((d) => [String(d)])), '.']),
      h('ul', { class: 'facts' },
        [...funcs].map(([name, arity]) => h('li', {}, ...values(name, arity))),
        [...preds].map(([name, arity]) => h('li', {}, math(name), ...fact(name, arity)))),
      rows.length > 0 ? details('As a table', things!) : null);
  }

  const sees = (w: number): Child[] => {
    const seen = m.access.filter(([a]) => a === w).map(([, b]) => b).sort((a, b) => a - b);
    return seen.length === 0 ? ['no world'] : seen.flatMap((b, i) => [...(i ? [', '] : []), math(worldName(b))]);
  };
  return h('div', {}, h('p', { class: 'note' }, 'Circles are possible worlds. An arrow leads from a world to one that is possible from there. What stands beside a world is true in it.'),
    scroll(worldGraph(m)), things,
    table(['World', 'Sees', ...(m.exists ? ['What exists'] : []), ...[...preds.keys()].map(math)], range(m.worlds).map((w) => [
      math(worldName(w)), sees(w), ...(m.exists ? [braces(m.exists[w])] : []), ...[...preds].map(([name, arity]) => extension(name, arity, w)),
    ])));
}
