/** Turns results into sentences and tables. */
import type { Formula } from '../syntax/ast.ts';
import { show } from '../syntax/print.ts';
import { domainsMatter, isModal, subformulas } from '../syntax/inspect.ts';
import { holdsAt } from '../model/check.ts';
import type { Model } from '../model/model.ts';
import { DOMAIN_NAMES, DOMAINS, frames, LOGIC_NAMES } from '../logics.ts';
import type { Domains } from '../logics.ts';
import type { Request, Results, Tableau } from '../features/run.ts';
import type { Verdict } from '../features/solve.ts';
import type { ConclusionAlone, MinimalLogic, PerPremise, Satisfiability, Setting } from '../features/analysis.ts';
import type { MinimalSets } from '../features/minimal-sets.ts';
import { EXISTS } from '../syntax/ast.ts';
import { lattice } from './graph.ts';
import { linesOf } from './tableau-view.ts';
import { math } from './math.ts';
import { isPropositional, modelView, valuation } from './model-view.ts';
import { details, h, listed, scroll, table } from './vdom.ts';
import type { Child, Element } from './vdom.ts';

export interface Context extends Request {
  /** The address of the same argument with other settings. */
  href?: (setting: Setting) => string;
}

const p = (...content: (Child | Child[] | null)[]) => h('p', {}, ...content);
const formulasOf = ({ argument: { premises, conclusion } }: Context): Formula[] => [...premises, conclusion];
const inLogic = (c: Context, formulas = formulasOf(c)): string => {
  const lp = c.base === 'K3' || c.base === 'LP' || c.base === 'FDE' ? c.base : '';
  if (c.base === 'intuitionistic' && isModal(formulas)) return ` in I${c.logic}`; // IK, IS4, …
  if (c.base === 'intuitionistic') return ` in intuitionistic logic${domainsMatter(c.argument) && c.domains === 'constant' ? ' with constant domains' : ''}`;
  if (isModal(formulas)) return ` in ${c.logic}${lp ? ` over ${lp}` : ''}${domainsMatter(c.argument) ? withDomains(c.domains) : ''}`;
  const free = domainsMatter(c.argument) && c.domains && c.domains !== 'constant';
  return free ? ` in free ${lp || 'logic'}` : lp ? ` in ${lp}` : '';
};
const withDomains = (d?: Domains) => (d && d !== 'constant' ? ` with ${d} domains` : '');
const WORD = { valid: 'Valid', invalid: 'Invalid', unknown: 'Unknown' };
/** In propositional logic a model is a structure that makes formulas true or false. */
const modelWord = (c: Context, kind: 'Model' | 'Countermodel') =>
  (isPropositional(formulasOf(c)) ? (kind === 'Model' ? 'Satisfying structure' : 'Falsifying structure') : kind);

/** What is wrong with the input, and where. The marker is an underline, in place whatever the font. */
export function errorView(source: string, message: string, pos: number, where = ''): Element {
  const before = source.slice(0, pos).split('\n');
  const row = before.length - 1;
  const column = before[row].length;
  const text = source.split('\n')[row];
  return h('div', {},
    p(`Line ${row + 1}${where}: ${message}.`),
    h('p', { class: 'math' }, text.slice(0, column), h('u', {}, text[column] ?? '  '), text.slice(column + 1)));
}

/** English where formulas belong. */
export const proseView = (): Element => p('Formalize first: sentence letters and predicates, as in ', math('∀x(Hx → Mx), Hs ⊨ Ms'), '.');

// ----- the answer -----

/** The verdict and one line on it. */
export function answerView(v: Verdict, c: Context, contradictory = false): Element {
  const none = c.argument.premises.length === 0;
  const say = (...line: Child[]) => h('p', { class: 'answer' }, h('strong', {}, WORD[v.status], inLogic(c) ? h('span', {}, inLogic(c)) : '', '.'), ' ', line);
  if (v.status === 'unknown') return say(`Search ended without a result: ${v.reason}.`);
  if (v.status === 'valid') return say(contradictory ? 'The premises are unsatisfiable.' : c.global && !none ? 'Global consequence.' : '');
  if (isPropositional(formulasOf(c)) && !v.model.persistent) return say('Falsifying structure: ', ...valuation(v.model, formulasOf(c)), '.');
  if (!isModal(formulasOf(c))) return say('Countermodel:');
  return say('Countermodel, evaluated at ', math('w'), c.global && !none ? ' (premises true at every world):' : ':');
}

/** The countermodel, unless the answer has already described it. */
export const countermodelView = (v: Verdict, c: Context): Element | null =>
  (v.status === 'invalid' && (!isPropositional(formulasOf(c)) || v.model.persistent) ? modelView(v.model, formulasOf(c)) : null);

// ----- trying other values -----

/** A countermodel can be changed by hand where its sentence letters are classical. */
export function editable(m: Model, c: Context): boolean {
  const classical = !c.base || c.base === 'classical';
  return classical && !m.anti && !m.persistent && formulasOf(c).some(hasLetter);
}
const hasLetter = (f: Formula): boolean => (f.k === 'atom' && f.args.length === 0) || subformulas(f).some(hasLetter);

/** The model with a sentence letter's value at a world turned round. */
export function flipped(m: Model, name: string, w: number): Model {
  const rows = m.preds[name] ?? [];
  const has = rows.some((r) => r[0] === w);
  return { ...m, preds: { ...m.preds, [name]: has ? rows.filter((r) => r[0] !== w) : [...rows, [w]] } };
}

/** What the changed model makes of the argument: each premise and the conclusion, and the upshot. */
export function trialView(m: Model, c: Context): Element {
  const { premises, conclusion } = c.argument;
  const worlds = c.global && isModal(formulasOf(c)) ? Array.from({ length: m.worlds }, (_, w) => w) : [0];
  const falsePremise = premises.findIndex((f) => !worlds.every((w) => holdsAt(m, f, w)));
  const conclusionTrue = holdsAt(m, conclusion, 0);
  const value = (b: boolean) => (b ? 'true' : 'false');
  const parts = [
    ...premises.map((f, i) => `premise ${i + 1} ${value(worlds.every((w) => holdsAt(m, f, w)))}`),
    `conclusion ${value(conclusionTrue)}`,
  ];
  const where = isModal(formulasOf(c)) ? (worlds.length > 1 ? ' (premises at every world, conclusion at w)' : ' at w') : '';
  const upshot = falsePremise >= 0 ? `Not a countermodel: premise ${falsePremise + 1} is false.`
    : conclusionTrue ? 'Not a countermodel: the conclusion is true.' : 'Still a countermodel.';
  return h('p', { class: 'note', 'aria-live': 'polite' }, `Click a value to change it. Now${where}: ${parts.join(', ')}. `, h('b', {}, upshot));
}

/** What the drawn tree is, where that is not obvious. */
export function tableauSummary(t: Tableau, v?: Verdict): string {
  const exists = linesOf(t.root).some((l) => l.formula?.k === 'atom' && l.formula.name === EXISTS);
  const notes = [t.note ?? '', exists ? `E!a: a exists${linesOf(t.root).some((l) => l.world > 0 || l.to !== undefined) ? ' at the world' : ''}.` : '', t.universal ? 'Universal accessibility (S5) is left implicit.' : ''].filter(Boolean).join(' ');
  if (t.status === 'closed') return notes;
  if (t.status === 'open') {
    const bound = t.bound === undefined ? '' : `Domain bounded to ${t.bound} individual${t.bound === 1 ? '' : 's'}; new terms may denote old ones. `;
    return `${bound}Completed open branch; the countermodel is its minimal version. Later branches not expanded. ${notes}`.trim();
  }
  if (v?.status === 'invalid') return `Unfinished (${t.reason}); the countermodel comes from a separate finite-model search and is checked independently.`;
  return v?.status === 'valid' ? `Proved, but too large to draw (${t.reason}); initial segment.` : `Unfinished (${t.reason}); initial segment.`;
}

// ----- the analysis -----

/** "2 (¬d → r)"; with many premises the numbers are enough, since a table lists them. */
function named(c: Context, i: number): Child[] {
  const text = show(c.argument.premises[i]);
  return [String(i + 1), ...(c.argument.premises.length <= 4 && text.length <= 40 ? [' (', math(text), ')'] : [])];
}
const premisesNamed = (c: Context, indices: number[], word = 'premise'): Child[] =>
  [indices.length > 1 ? `${word}s ` : `${word} `, ...listed(indices.map((i) => named(c, i)))];

function consistencyView(s: Satisfiability, c: Context): Element[] {
  const one = c.argument.premises.length === 1;
  if (s.satisfiable === 'unknown') return [p(`Unknown (${s.reason}).`)];
  if (s.satisfiable === 'no') return [p(one ? 'Unsatisfiable.' : 'Jointly unsatisfiable.')];
  return [p('Satisfiable.'), details(modelWord(c, 'Model'), modelView(s.model, c.argument.premises))];
}

function minimalSetsView({ sets, complete }: MinimalSets, c: Context, kept: number): Element[] {
  const certain = sets.every((s) => s.certain);
  const doubt = certain ? '' : ` Some searches ended without an answer, so fewer${complete ? '' : ', or others,'} might do.`;
  const missing = complete || !certain ? [] : [p('Not every set of premises could be examined, so there may be further minimal ones.')];
  if (sets.length > 1) {
    return [p(`${sets.length} minimal sufficient sets.${doubt}`),
      table(['Premises'], sets.map((s) => [listed(s.premises.map((i) => named(c, i)))])), ...missing];
  }
  const used = sets[0]?.premises;
  if (!used) return missing;
  if (used.length === 0) return [p('None: the conclusion is valid.')];
  const repeated = new Set(c.argument.premises.map((f) => show(f)).flatMap((f, i, all) => (all.indexOf(f) < i ? [i] : [])));
  const idle = c.argument.premises.map((_, i) => i).filter((i) => !used.includes(i) && !repeated.has(i));
  if (idle.length > 0) {
    return [p(...premisesNamed(c, idle, 'Premise'), idle.length > 1 ? ' are' : ' is', ' not needed; ', ...premisesNamed(c, used),
      used.length > 1 ? ' suffice.' : ' suffices.', doubt), ...missing];
  }
  if (!certain) return [p('No smaller set of premises was shown to suffice, but some searches ended without an answer.')];
  return [p(kept === 1 ? 'The premise is needed.' : `All ${kept} premises are needed.`), ...missing];
}

/**
 * Premise by premise: is the argument valid without it, and does it follow from the
 * others? An invalid argument does not become invalid by losing a premise, so there
 * only the second question is asked.
 */
export function premiseTable(dropped: PerPremise[], independence: PerPremise[] | undefined, v: Verdict, c: Context): Element {
  const without = (w: Verdict): Child[] => {
    if (w.status === 'valid') return ['valid'];
    if (w.status === 'unknown') return ['unknown'];
    return [details('invalid', modelView(w.model, formulasOf(c)))];
  };
  const others = (w: Verdict): Child[] => {
    if (w.status === 'valid') return ['yes'];
    if (w.status === 'unknown') return ['unknown'];
    return [details('no', modelView(w.model, c.argument.premises))];
  };
  const asked = v.status !== 'invalid';
  return table(['Premise', ...(asked ? ['Without it'] : []), ...(independence ? [dropped.length > 1 ? 'Entailed by the rest' : 'Valid'] : [])],
    dropped.map(({ premise: i, verdict }, n) => [
      [`${i + 1}. `, math(show(c.argument.premises[i]))], ...(asked ? [without(verdict)] : []),
      ...(independence ? [others(independence[n].verdict)] : []),
    ]));
}

/** Valid, unsatisfiable or contingent, with a model for each answer that has one. */
function conclusionView({ valid, contradictory, satisfier, falsifier }: ConclusionAlone, c: Context): Element[] {
  const status = contradictory === 'yes' ? 'Unsatisfiable.' : valid === 'yes' ? 'Valid.'
    : valid === 'no' && contradictory === 'no' ? 'Contingent.' : 'Unknown.';
  const formula = [c.argument.conclusion];
  return [p(status),
    satisfier ? details(modelWord(c, 'Model'), modelView(satisfier, formula)) : null,
    falsifier ? details(modelWord(c, 'Countermodel'), modelView(falsifier, formula)) : null,
  ].filter((x) => x !== null);
}

function logicView(data: MinimalLogic, c: Context): Element[] {
  const { minima, certain, status } = data;
  const rows = DOMAIN_NAMES.filter((d) => status[d]);
  const quantified = rows.length > 1;
  const current = (s: Setting) => s.logic === c.logic && (!quantified || s.domains === (c.domains ?? 'constant'));
  const name = (s: Setting): Child[] => {
    const text = `${s.logic}${quantified ? ` with ${s.domains} domains` : ''}`;
    const meaning = quantified && s.logic === 'K' ? '' : ` (${frames(s.logic)})`;
    return [current(s) || !c.href ? text : h('a', { href: c.href(s) }, text), meaning];
  };
  const doubt = certain ? '' : ' Some searches ended without an answer, so a weaker one might do.';
  const [first] = minima;
  let text: Child[];
  if (!first) {
    text = [rows.some((d) => Object.values(status[d]!).includes('unknown')) ? 'None found valid.'
      : `None: invalid in all seven, including S5${quantified ? ' with constant domains' : ''}.`];
  } else if (first.logic === 'K' && (!quantified || first.domains === 'varying')) {
    text = [`K${quantified ? ' with varying domains' : ''}: valid in every normal modal logic.`];
  } else if (minima.length > 1) {
    text = [String(minima.length), ' incomparable minima: ', ...listed(minima.map(name)), '.', doubt];
  } else text = [...name(first), '.', doubt];
  return [p(...text), quantified
    ? details('All logics and domains', table(['Domains', ...LOGIC_NAMES], rows.map((d) => [h('span', { title: DOMAINS[d] }, d), ...LOGIC_NAMES.map((l) => status[d]![l])])))
    : details('Lattice', scroll(lattice(data)))];
}


/** The analysis, question by question; only what has been computed and applies. */
export function analysisView(r: Results, v: Verdict, c: Context): Element | null {
  const { length } = c.argument.premises;
  const kept = length - (r.duplicates?.length ?? 0);
  const repeated = r.duplicates?.map(([i, j]) => `Premise ${i + 1} repeats premise ${j + 1}.`).join(' ');
  const topics: [string, (Element | null)[]][] = [
    [length === 1 ? 'Satisfiability' : 'Joint satisfiability', r.satisfiability ? consistencyView(r.satisfiability, c) : []],
    [v.status === 'invalid' ? (length === 1 ? 'Premise' : 'Independence') : 'Minimal premise sets', [
      ...(r.minimalSets && v.status !== 'invalid' ? minimalSetsView(r.minimalSets, c, kept) : []),
      repeated ? p(repeated) : null,
      r.droppedPremises ? premiseTable(r.droppedPremises, r.independence, v, c) : null,
    ]],
    [length === 0 ? 'Formula' : 'Conclusion alone', r.conclusionAlone ? conclusionView(r.conclusionAlone, c) : []],
    ['Minimal logic', r.minimalLogic ? logicView(r.minimalLogic, c) : []],
  ];
  const told = topics.map(([topic, content]) => [topic, content.filter((x) => x !== null)] as const).filter(([, content]) => content.length > 0);
  return told.length === 0 ? null : h('dl', {}, told.flatMap(([topic, content]) => [h('dt', {}, topic), h('dd', {}, content)]));
}
