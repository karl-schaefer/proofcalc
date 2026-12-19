/**
 * Trying other countermodels: the reader changes values, extensions, arrows, domains and the
 * number of worlds and individuals, and sees whether the model is still one of the logic and
 * still a countermodel. The verdict comes from src/model/check.ts, not from the prover.
 */
import type { Formula } from '../syntax/ast.ts';
import { EXISTS } from '../syntax/ast.ts';
import { domainsMatter, isModal, signature } from '../syntax/inspect.ts';
import { holdsAt, inDomainClass, inFrameClass, isSerious } from '../model/check.ts';
import type { Model } from '../model/model.ts';
import { range, tuples } from '../model/model.ts';
import { conditionsOf } from '../logics.ts';
import type { FrameCondition } from '../logics.ts';
import { designated, isManyValued, MARK, reduction, THIRD } from '../features/many-valued.ts';
import type { ManyValued } from '../features/many-valued.ts';
import type { Request } from '../features/run.ts';
import { worldName } from './math.ts';

export type Value = 'true' | 'false' | 'both' | 'neither';

/** The values a sentence letter takes in turn, by base. */
const CYCLE: Record<'classical' | ManyValued, Value[]> = {
  classical: ['true', 'false'],
  K3: ['true', 'false', 'neither'],
  LP: ['true', 'false', 'both'],
  FDE: ['true', 'false', 'both', 'neither'],
  'Ł3': ['true', 'false', 'neither'],
  B3: ['true', 'false', 'neither'],
  PWK: ['true', 'false', 'neither'],
};

const manyValued = (c: Request): ManyValued | null => (isManyValued(c.base) ? c.base : null);
const formulasOf = (c: Request): Formula[] => [...c.argument.premises, c.argument.conclusion];

/** Countermodels can be changed except in intuitionistic logic, whose states must keep what they know. */
export const editable = (m: Model, c: Request): boolean =>
  !m.persistent && !m.order && c.base !== 'intuitionistic' && (isModal(formulasOf(c)) || signature(formulasOf(c)).preds.size > 0);

// ----- changes -----

const key = (row: number[]) => row.join();
const toggle = (rows: number[][] = [], row: number[]): number[][] =>
  (rows.some((r) => key(r) === key(row)) ? rows.filter((r) => key(r) !== key(row)) : [...rows, row]);
const without = (rows: number[][] = [], row: number[]) => rows.filter((r) => key(r) !== key(row));

/** The value of an atom at a row [world, ...elements]. */
export function valueAt(m: Model, name: string, row: number[]): Value {
  const has = (rows?: number[][]) => (rows ?? []).some((r) => key(r) === key(row));
  const yes = has(m.preds[name]);
  if (!m.anti) return yes ? 'true' : 'false';
  const no = has(m.anti[name]);
  return yes && no ? 'both' : yes ? 'true' : no ? 'false' : 'neither';
}

/** A sentence letter, or an atom at a row, takes the next value its base allows. */
export function nextValue(m: Model, name: string, row: number[], c: Request): Model {
  const cycle = CYCLE[manyValued(c) ?? 'classical'];
  const now = cycle.indexOf(valueAt(m, name, row));
  const next = cycle[(now + 1) % cycle.length];
  const preds = { ...m.preds, [name]: without(m.preds[name], row) };
  if (next === 'true' || next === 'both') preds[name].push(row);
  if (!m.anti) return { ...m, preds };
  const anti = { ...m.anti, [name]: without(m.anti[name], row) };
  if (next === 'false' || next === 'both') anti[name].push(row);
  return { ...m, preds, anti };
}

/** A tuple enters or leaves the extension (+) or, in K3, LP and FDE, the anti-extension (−). */
export function toggleTuple(m: Model, name: string, sign: '+' | '-', row: number[]): Model {
  if (sign === '+') return { ...m, preds: { ...m.preds, [name]: toggle(m.preds[name], row) } };
  return { ...m, anti: { ...m.anti, [name]: toggle(m.anti?.[name], row) } };
}

export const toggleArrow = (m: Model, from: number, to: number): Model =>
  ({ ...m, access: toggle(m.access, [from, to]) as [number, number][] });

/** An individual comes to exist at a world, or stops existing there. */
export function toggleExists(m: Model, w: number, d: number): Model {
  const exists = (m.exists ?? Array.from({ length: m.worlds }, () => range(m.domain))).map((here, v) =>
    (v !== w ? here : here.includes(d) ? here.filter((x) => x !== d) : [...here, d].sort((a, b) => a - b)));
  return { ...m, exists };
}

/** A new world, which sees nothing and which nothing sees; its domain is everything. */
export const addWorld = (m: Model): Model => ({
  ...m, worlds: m.worlds + 1, exists: m.exists && [...m.exists, range(m.domain)],
});

/** The last world goes, with its arrows, its domain and the values at it. */
export function removeWorld(m: Model): Model {
  const w = m.worlds - 1;
  const keep = (rows: Record<string, number[][]>) => Object.fromEntries(Object.entries(rows).map(([n, r]) => [n, r.filter((x) => x[0] !== w)]));
  return {
    ...m, worlds: w, access: m.access.filter(([a, b]) => a !== w && b !== w), exists: m.exists?.slice(0, w),
    preds: keep(m.preds), anti: m.anti && keep(m.anti),
  };
}

/** A new individual, existing at every world, in no extension; functions are 0 on it. */
export const addIndividual = (m: Model): Model => ({
  ...m, domain: m.domain + 1, exists: m.exists?.map((here) => [...here, m.domain]),
});

/** The last individual goes; what pointed to it points to 0. */
export function removeIndividual(m: Model): Model {
  const d = m.domain - 1;
  const keep = (rows: Record<string, number[][]>) => Object.fromEntries(Object.entries(rows).map(([n, r]) => [n, r.filter((x) => !x.slice(1).includes(d))]));
  const funcs = Object.fromEntries(Object.entries(m.funcs).map(([n, rows]) =>
    [n, rows.filter((r) => !r.slice(0, -1).includes(d)).map((r) => (r[r.length - 1] === d ? [...r.slice(0, -1), 0] : r))]));
  return { ...m, domain: d, exists: m.exists?.map((here) => here.filter((x) => x !== d)), preds: keep(m.preds), anti: m.anti && keep(m.anti), funcs };
}

// ----- the verdict -----

const CONDITION: Record<FrameCondition, string> = {
  reflexive: 'reflexive', serial: 'serial', symmetric: 'symmetric', transitive: 'transitive', euclidean: 'euclidean',
  convergent: 'convergent', connected: 'connected', functional: 'functional', dense: 'dense',
};

/** What keeps the model from being one of the logic, if anything. */
export function problems(m: Model, c: Request): string[] {
  const found: string[] = [];
  const modal = isModal(formulasOf(c));
  const at = (row: number[]) => `${row.length > 1 ? `(${row.slice(1).join(', ')})` : ''}${modal ? ` at ${worldName(row[0])}` : ''}`;
  const base = manyValued(c);
  if (base && m.anti) {
    const { preds } = signature(formulasOf(c));
    for (const [name, arity] of preds) {
      if (name === EXISTS) continue;
      const rows = Array.from({ length: m.worlds }, (_, w) => tuples(arity, m.domain).map((t) => [w, ...t])).flat();
      const glut = (base === 'K3' || THIRD[base]) && rows.find((r) => valueAt(m, name, r) === 'both');
      const gap = base === 'LP' && rows.find((r) => valueAt(m, name, r) === 'neither');
      if (glut) found.push(`in ${base} nothing is both true and false, but ${name}${at(glut)} is`);
      if (gap) found.push(`in LP everything is true or false, but ${name}${at(gap)} is neither`);
    }
  }
  if (modal) {
    const failing = (conditionsOf(c.logic) ?? []).filter((x) => !inFrameClass(m, [x]));
    if (failing.length > 0) found.push(`in ${c.logic} the relation must be ${failing.map((x) => CONDITION[x]).join(', ')}`);
  }
  const domains = domainsMatter(c.argument) && c.domains ? c.domains : 'constant';
  if (!c.empty && m.exists && m.exists.some((here) => here.length === 0)) found.push('every world needs something that exists there');
  else if (!inDomainClass(m, domains, c.empty)) found.push(`the domains are not ${domains}`);
  if (c.serious && !isSerious(m)) found.push('with serious actualism, predicates are true only of what exists');
  return found;
}

/** The value of a formula at a world: true or false, and in the many-valued logics also both or neither (½, meaningless). */
export function evaluate(m: Model, f: Formula, w: number, c: Request): Value {
  const base = manyValued(c);
  if (!base || !m.anti) return holdsAt(m, f, w, c.serious && domainsMatter(c.argument) && c.domains !== 'constant') ? 'true' : 'false';
  // The reduction's classical reading: p for “p is true”, p⁻ for “p is false”.
  const r = reduction(base);
  const marked: Model = { ...m, preds: { ...m.preds, ...Object.fromEntries(Object.entries(m.anti).map(([n, rows]) => [n + MARK, rows])) } };
  const [one, zero] = r.value(f);
  const t = holdsAt(marked, one, w);
  const u = holdsAt(marked, zero, w);
  return t && u ? 'both' : t ? 'true' : u ? 'false' : 'neither';
}

export interface Judgement {
  /** The premises and the conclusion with their values. */
  values: string[];
  upshot: string;
  countermodel: boolean;
}

/** What the changed model makes of the argument. */
export function judge(m: Model, c: Request): Judgement {
  const { premises, conclusion } = c.argument;
  const worlds = c.global && isModal(formulasOf(c)) ? range(m.worlds) : [0];
  // A premise counts as true where it is true (in LP and FDE perhaps also false) at every world that matters.
  const premiseValue = (f: Formula): Value => {
    const all = worlds.map((w) => evaluate(m, f, w, c));
    return all.find((v) => !designated(manyValued(c), v)) ?? all[0];
  };
  const values = [...premises.map(premiseValue), evaluate(m, conclusion, 0, c)];
  const good = (v: Value) => designated(manyValued(c), v);
  const found = problems(m, c);
  const falsePremise = values.slice(0, -1).findIndex((v) => !good(v));
  const upshot = found.length > 0 ? `Not a model of the logic: ${found.join('; ')}.`
    : falsePremise >= 0 ? `Not a countermodel: premise ${falsePremise + 1} is not ${c.base === 'PWK' ? 'designated' : 'true'}.`
    : good(values.at(-1)!) ? `Not a countermodel: the conclusion is ${c.base === 'PWK' ? 'designated' : 'true'}.` : 'Still a countermodel.';
  return {
    values: values.map((v, i) => `${i < premises.length ? `premise ${i + 1}` : 'conclusion'} ${v === 'neither' ? m.third ?? v : v}`),
    upshot,
    countermodel: found.length === 0 && falsePremise < 0 && !good(values.at(-1)!),
  };
}
