/** Turns results into sentences, models and tables. */
import type { Formula } from '../syntax/ast.ts';
import { show, showArgument } from '../syntax/display.ts';
import { hasIdentity, hasQuantifier, isModal, signature } from '../syntax/inspect.ts';
import type { Part, Request, Tableau } from '../features/run.ts';
import type { Verdict } from '../features/solve.ts';
import type { PerPremise } from '../features/analysis.ts';
import type { Model } from '../model/model.ts';
import type { LogicName } from '../logics.ts';
import { h } from './vdom.ts';
import type { Child, Element } from './vdom.ts';
import { lattice, worldGraph } from './graph.ts';
import { tableauList } from './tableau-view.ts';
import { math, worldName } from './math.ts';

export interface Context extends Request {
  /** The address of the same argument in another logic. */
  href?: (logic: LogicName) => string;
}
type Data<K extends Part['part']> = Extract<Part, { part: K }>['data'];
export type Results = { [K in Part['part']]?: Data<K> };

const FRAMES: Record<LogicName, string> = {
  K: 'any accessibility relation', D: 'every world sees some world', T: 'every world sees itself',
  B: 'accessibility is reflexive and symmetric', K4: 'accessibility is transitive',
  S4: 'accessibility is reflexive and transitive', S5: 'every world sees every world',
};

const p = (...content: (Child | Child[] | null)[]) => h('p', {}, ...content);
const details = (summary: string, ...content: (Element | null)[]) =>
  h('details', {}, h('summary', {}, summary), ...content);
const table = (head: Child[], rows: (Child | Child[])[][]): Element =>
  h('div', { class: 'scroll' }, h('table', {},
    h('thead', {}, h('tr', {}, head.map((c) => h('th', { scope: 'col' }, c)))),
    h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))))));

/** "a", "a and b", "a, b and c" */
const listed = (items: Child[][], word = 'and'): Child[] =>
  items.flatMap((item, i) => [...(i === 0 ? [] : [i === items.length - 1 ? ` ${word} ` : ', ']), ...item]);

const formulasOf = ({ argument: { premises, conclusion } }: Context): Formula[] => [...premises, conclusion];
const modal = (c: Context) => isModal(formulasOf(c));

export function errorView(source: string, message: string, pos: number, where = ''): Element {
  const before = source.slice(0, pos).split('\n');
  const row = before.length - 1;
  const column = before[row].length;
  const text = source.split('\n')[row];
  return h('div', { role: 'alert' },
    p(h('strong', {}, 'Not well-formed.'), ` Line ${row + 1}, column ${column + 1}${where}: ${message}.`),
    // The marker is an underline, which is in place whatever the font.
    h('p', { class: 'math' }, text.slice(0, column), h('u', {}, text[column] ?? '  '), text.slice(column + 1)));
}

const unknownExplanation = (reason: string) =>
  `The search ended without an answer (${reason}). No mechanical method settles every argument of this kind, `
  + 'and this calculator never guesses. A longer time limit may help.';

// ----- models -----

const isPropositional = (formulas: Formula[]) => {
  const { preds, funcs } = signature(formulas);
  return !isModal(formulas) && funcs.size === 0 && [...preds.values()].every((arity) => arity === 0)
    && !formulas.some((f) => hasQuantifier(f) || hasIdentity(f));
};

/** "p and q are true and r is false" */
function valuation(m: Model, formulas: Formula[]): Child[] {
  const names = [...signature(formulas).preds.keys()];
  const part = (value: boolean): Child[][] => {
    const some = names.filter((name) => ((m.preds[name]?.length ?? 0) > 0) === value);
    if (some.length === 0) return [];
    return [[...listed(some.map((name) => [math(name)])), `${some.length > 1 ? ' are' : ' is'} ${value}`]];
  };
  return listed([...part(true), ...part(false)]);
}

const braces = (items: (string | number)[]) => (items.length > 0 ? `{${items.join(', ')}}` : '∅');
const tuple = (t: number[]) => (t.length === 1 ? String(t[0]) : `⟨${t.join(', ')}⟩`);

/** Worlds, arrows, individuals and extensions. */
export function modelView(m: Model, formulas: Formula[]): Element {
  if (isPropositional(formulas)) return p('For example, ', ...valuation(m, formulas), '.');
  const { preds, funcs } = signature(formulas);
  const many = isModal(formulas);
  const worlds = Array.from({ length: m.worlds }, (_, w) => w);
  const domain = Array.from({ length: m.domain }, (_, d) => d);
  const tuples = (arity: number): number[][] =>
    arity === 0 ? [[]] : tuples(arity - 1).flatMap((t) => domain.map((d) => [...t, d]));
  const extension = (name: string, arity: number, w: number): string => {
    const rows = (m.preds[name] ?? []).filter((r) => r[0] === w).map((r) => r.slice(1));
    return arity === 0 ? String(rows.length > 0) : braces(rows.map(tuple));
  };
  const value = (name: string, args: number[]) =>
    m.funcs[name]?.find((r) => args.every((x, i) => r[i] === x))?.[args.length] ?? 0;

  const rows: [Child, string][] = [];
  if (funcs.size > 0 || [...preds.values()].some((arity) => arity > 0) || formulas.some((f) => hasQuantifier(f) || hasIdentity(f))) {
    rows.push(['Individuals', braces(domain) + (many ? ' at every world' : '')]);
  }
  for (const [name, arity] of funcs) {
    const all = tuples(arity);
    const shown = all.slice(0, 30).map((t) => (arity === 0 ? '' : `${tuple(t)} ↦ `) + value(name, t));
    rows.push([math(name), shown.join(', ') + (all.length > 30 ? ', …' : '')]);
  }
  if (!many) for (const [name, arity] of preds) rows.push([math(name), extension(name, arity, 0)]);
  const things = rows.length === 0 ? null : h('div', { class: 'scroll' }, h('table', { class: 'plain' },
    h('tbody', {}, rows.map(([head, cell]) => h('tr', {}, h('th', { scope: 'row' }, head), h('td', {}, cell))))));
  if (!many) return h('div', { class: 'model' }, things);
  const sees = (w: number): Child[] => {
    const seen = m.access.filter(([a]) => a === w).map(([, b]) => b).sort((a, b) => a - b);
    return seen.length === 0 ? ['no world'] : seen.flatMap((b, i) => [...(i ? [', '] : []), math(worldName(b))]);
  };
  return h('div', { class: 'model' },
    h('div', { class: 'scroll' }, worldGraph(m)),
    things,
    table(['World', 'Sees', ...[...preds.keys()].map(math)], worlds.map((w) => [
      math(worldName(w)), sees(w), ...[...preds].map(([name, arity]) => extension(name, arity, w)),
    ])));
}

// ----- the answer -----

/** One sentence, and the countermodel if there is one. */
export function answerView(v: Verdict, c: Context, contradictory = false): Element {
  const { premises } = c.argument;
  const say = (word: string, ...rest: Child[]) =>
    h('p', { class: 'answer' }, h('strong', {}, `${word}${modal(c) ? ` in ${c.logic}` : ''}.`), ' ', ...rest);
  if (v.status === 'unknown') return h('div', {}, say('Unknown', unknownExplanation(v.reason)));
  if (v.status === 'valid') {
    return h('div', {}, say('Valid', contradictory
      ? 'But only because the premises contradict each other: they cannot all be true, so anything follows from them.'
      : premises.length === 0 ? 'The formula is a logical truth.'
        : c.global ? 'If the premises are true at every world, so is the conclusion.' : 'The conclusion follows from the premises.'));
  }
  const claim = premises.length === 0 ? 'the formula is false'
    : `the premise${premises.length > 1 ? 's are' : ' is'} true and the conclusion false`;
  if (isPropositional(formulasOf(c))) {
    const when = valuation(v.model, formulasOf(c));
    return h('div', {}, say('Invalid', claim[0].toUpperCase() + claim.slice(1), ...(when.length > 0 ? [' if ', ...when] : []), '.'));
  }
  const sentence: Child[] = !modal(c) ? [`In this model ${claim}.`]
    : c.global && premises.length > 0
      ? [`In this model the premise${premises.length > 1 ? 's are' : ' is'} true at every world and the conclusion is false at `, math('w'), '.']
      : [`In this model ${claim} at `, math('w'), '.'];
  return h('div', {}, say('Invalid', ...sentence), modelView(v.model, formulasOf(c)));
}

/** What the drawn tree shows. */
export function tableauSummary(t: Tableau, v?: Verdict): string {
  const access = t.universal ? ' In S5 all worlds see each other, so the tree does not mention accessibility.' : '';
  if (t.status === 'closed') return `Every branch closes.${access}`;
  if (t.status === 'open') {
    const rest = 'A branch stays open although every rule has been applied, and so describes a countermodel; the model above is this one '
      + `made as small as possible. Branches after it were not continued.${access}`;
    return t.bound === undefined ? rest
      : 'With the usual rules this tree would never end, because they ask for ever new individuals. Here the rules for '
        + `∃ and ¬∀ also branch over the individuals already named. ${rest}`;
  }
  if (v?.status === 'invalid') {
    return `The usual rules do not finish this tree (${t.reason}); this is its beginning. The countermodel above comes from `
      + 'a separate search through small domains and has been checked by itself.';
  }
  return v?.status === 'valid'
    ? `The argument has been proved, but its tree is too large to draw (${t.reason}); this is its beginning.`
    : `The tree was not finished (${t.reason}); this is its beginning.`;
}

export const tableauText = (t: Tableau): Element => details('Text version', tableauList(t.root));

// ----- further analysis -----

/** "2 (¬d → r)" */
function named(c: Context, i: number): Child[] {
  const text = show(c.argument.premises[i]);
  return [String(i + 1), ...(text.length <= 40 ? [' (', math(text), ')'] : [])];
}
const premisesNamed = (c: Context, indices: number[], word = 'premise'): Child[] =>
  [indices.length > 1 ? `${word}s ` : `${word} `, ...listed(indices.map((i) => named(c, i)))];

function minimalSetsView({ sets, complete }: Data<'minimalSets'>, c: Context, kept: number): Element[] {
  const result: Element[] = [];
  const unsure = sets.some((s) => !s.certain) ? ' Perhaps even fewer would do: some searches ended without an answer.' : '';
  if (sets.length === 1) {
    const used = sets[0].premises;
    const idle = c.argument.premises.map((_, i) => i).filter((i) => !used.includes(i));
    if (used.length === 0) result.push(p('The conclusion is a logical truth, so it needs no premises.'));
    else if (used.length < kept) {
      result.push(p(...premisesNamed(c, used, 'Premise'), used.length > 1 ? ' suffice; ' : ' suffices; ',
        ...premisesNamed(c, idle), idle.length > 1 ? ' are not needed.' : ' is not needed.', unsure));
    } else if (kept > 1) result.push(p(`${kept === 2 ? 'Both' : `All ${kept}`} premises are needed.${unsure}`));
  } else if (sets.length > 1) {
    result.push(p(`There are ${sets.length} minimal sets of premises, each enough for the conclusion.${unsure}`),
      table(['Premises that suffice'], sets.map((s) => [listed(s.premises.map((i) => named(c, i)))])));
  }
  if (!complete) result.push(p('Not every set of premises could be examined, so there may be further minimal ones.'));
  return result;
}

function minimalLogicView(data: Data<'minimalLogic'>, v: Verdict, c: Context): Element[] {
  const { minima, certain, status } = data;
  const name = (l: LogicName): Child => (l === c.logic || !c.href ? l : h('a', { href: c.href(l) }, l));
  const where = (l: LogicName): Child[] => [name(l), `, where ${FRAMES[l]}`];
  const doubt = certain ? '' : ' Some searches ended without an answer, so a weaker logic might do.';
  let text: Child[];
  if (minima.length === 0) {
    text = [Object.values(status).includes('unknown') ? 'No logic was shown to make the argument valid.'
      : 'It is invalid in all seven logics, even in S5, the strongest.'];
  } else if (minima[0] === 'K') text = ['It is valid in every normal modal logic, whatever the accessibility relation.'];
  else if (minima.length > 1) {
    text = ['The weakest logics that make it valid are ', ...listed(minima.map(where)), '; neither contains the other.', doubt];
  } else if (minima[0] === c.logic && v.status === 'valid') text = [`No weaker logic than ${c.logic} would do.${doubt}`];
  else text = ['The weakest logic that makes it valid is ', ...where(minima[0]), '.', doubt];
  return [p(...text), details('All seven logics', h('div', { class: 'scroll' }, lattice(data)),
    p('Stronger logics are higher; what is valid in one is valid in those above it.'))];
}

/**
 * Premise by premise. A premise is needed only if the argument is valid with it:
 * an invalid argument does not become invalid by losing one.
 */
export function premiseTable(dropped: PerPremise[], independence: PerPremise[] | undefined, v: Verdict, c: Context): Element {
  const without = (w: Verdict): Child[] => {
    if (w.status === 'valid') return ['Not needed: valid without it.'];
    if (w.status === 'unknown') return ['Unknown.'];
    if (v.status === 'invalid') return ['Invalid with or without it.'];
    return [v.status === 'valid' ? 'Needed: invalid without it.' : 'Invalid without it.',
      details('Countermodel', modelView(w.model, formulasOf(c)))];
  };
  const others = (w: Verdict): Child[] => {
    if (w.status === 'valid') return ['Follows from them.'];
    if (w.status === 'unknown') return ['Unknown.'];
    return ['Independent.', details('Model where only it fails', modelView(w.model, c.argument.premises))];
  };
  return table(['Premise', 'Without it', ...(independence ? ['Given the others'] : [])],
    dropped.map(({ premise: i, verdict }, n) => [
      [`${i + 1}. `, math(show(c.argument.premises[i]))], without(verdict),
      ...(independence ? [others(independence[n].verdict)] : []),
    ]));
}

const WORD = { valid: 'Valid', invalid: 'Invalid', unknown: 'Unknown' };

/** "The two conclusions are equivalent." and the like; empty if nothing is known to follow. */
function relation(what: string, forward: string, backward: string): string {
  if (forward === 'yes' && backward === 'yes') return `The two arguments have equivalent ${what}. `;
  if (forward === 'yes') return `The ${what} of the first argument entail${what.endsWith('s') ? '' : 's'} the ${what} of the second, but not conversely. `;
  if (backward === 'yes') return `The ${what} of the second argument entail${what.endsWith('s') ? '' : 's'} the ${what} of the first, but not conversely. `;
  return '';
}

function comparisonView(data: Data<'comparison'>, c: Context): Element[] {
  const { second } = c;
  if (!second) return [];
  const inLogic = isModal([...formulasOf(c), ...second.premises, second.conclusion]) ? ` in ${c.logic}` : '';
  return [
    h('h3', {}, 'The second argument'),
    p(math(showArgument(second))),
    p(h('strong', {}, `${WORD[data.second]}${inLogic}.`), ' ',
      relation('premises', data.premisesForward, data.premisesBackward)
      + relation('conclusion', data.conclusionForward, data.conclusionBackward)),
    details('Comparison', table(['Question', 'Answer'], [
      ['First argument', WORD[data.first]],
      ['Second argument', WORD[data.second]],
      ['Does the first conclusion entail the second?', data.conclusionForward],
      ['Does the second conclusion entail the first?', data.conclusionBackward],
      ['Do the first premises entail all the second premises?', data.premisesForward],
      ['Do the second premises entail all the first premises?', data.premisesBackward],
    ])),
  ];
}

/** What else there is to say, in a few sentences; nothing that does not bear on this argument. */
export function furtherView(r: Results, v: Verdict, c: Context): Element[] {
  const { premises } = c.argument;
  const result: Element[] = [];
  const kept = premises.length - (r.duplicates?.length ?? 0);
  if (r.duplicates) result.push(p(r.duplicates.map(([i, j]) => `Premise ${i + 1} repeats premise ${j + 1}.`).join(' ')));
  if (r.satisfiability?.satisfiable === 'unknown' && v.status !== 'invalid') {
    result.push(p(`Whether the premises can all be true together is unknown (${r.satisfiability.reason}).`));
  }
  if (r.conclusionAlone?.contradictory === 'yes') {
    result.push(p(`The ${premises.length > 0 ? 'conclusion' : 'formula'} is contradictory: it cannot be true.`));
  } else if (r.conclusionAlone?.contradictory === 'no' && premises.length === 0 && v.status === 'invalid') {
    result.push(p('The formula is contingent: its negation is not a logical truth either.'));
  }
  if (r.minimalSets && v.status !== 'invalid') result.push(...minimalSetsView(r.minimalSets, c, kept));
  if (r.droppedPremises && v.status !== 'invalid' && kept > 1) {
    result.push(details('Premise by premise', premiseTable(r.droppedPremises, r.independence, v, c)));
  }
  if (r.satisfiability?.satisfiable === 'yes' && v.status === 'valid') {
    result.push(details('A model in which the premises are all true', modelView(r.satisfiability.model, premises)));
  }
  if (r.independence && v.status === 'invalid' && r.satisfiability?.satisfiable !== 'no') {
    const entailed = r.independence.filter((x) => x.verdict.status === 'valid').map((x) => x.premise);
    if (entailed.length > 0) {
      result.push(p(...premisesNamed(c, entailed, 'Premise'), entailed.length > 1 ? ' each follow' : ' follows',
        kept > 1 ? ' from the other premises.' : ' from nothing: it is a logical truth.'));
    }
  }
  if (r.minimalLogic) result.push(...minimalLogicView(r.minimalLogic, v, c));
  if (r.comparison) result.push(...comparisonView(r.comparison, c));
  return result;
}
