/** Turns results into sentences and tables. */
import type { Formula } from '../syntax/ast.ts';
import { show, showArgument } from '../syntax/print.ts';
import { isModal } from '../syntax/inspect.ts';
import { FRAMES } from '../logics.ts';
import type { LogicName } from '../logics.ts';
import type { Request, Results, Tableau } from '../features/run.ts';
import type { Verdict } from '../features/solve.ts';
import type { MinimalLogic, MinimalSets, PerPremise, Comparison } from '../features/analysis.ts';
import { lattice } from './graph.ts';
import { math } from './math.ts';
import { isPropositional, modelView, valuation } from './model-view.ts';
import { details, h, listed, scroll, table } from './vdom.ts';
import type { Child, Element } from './vdom.ts';

export interface Context extends Request {
  /** The address of the same argument in another logic. */
  href?: (logic: LogicName) => string;
}

const p = (...content: (Child | Child[] | null)[]) => h('p', {}, ...content);
const formulasOf = ({ argument: { premises, conclusion } }: Context): Formula[] => [...premises, conclusion];
const inLogic = (c: Context, formulas = formulasOf(c)) => (isModal(formulas) ? ` in ${c.logic}` : '');
const WORD = { valid: 'Valid', invalid: 'Invalid', unknown: 'Unknown' };

/**
 * What is wrong with the input, and where. The marked copy of the line is left out while
 * the reader is still typing; its marker is an underline, in place whatever the font.
 */
export function errorView(source: string, message: string, pos: number, where = '', typing = false): Element {
  const before = source.slice(0, pos).split('\n');
  const row = before.length - 1;
  const column = before[row].length;
  const text = source.split('\n')[row];
  return h('div', {},
    p(`Line ${row + 1}, column ${column + 1}${where}: ${message}.`),
    typing ? null : h('p', { class: 'math' }, text.slice(0, column), h('u', {}, text[column] ?? '  '), text.slice(column + 1)));
}

// ----- the answer -----

/** The verdict in one sentence. */
export function answerView(v: Verdict, c: Context, contradictory = false): Element {
  const many = c.argument.premises.length > 1;
  const none = c.argument.premises.length === 0;
  const say = (...sentence: Child[]) => h('p', { class: 'answer' }, h('strong', {}, `${WORD[v.status]}${inLogic(c)}.`), ' ', sentence);
  if (v.status === 'unknown') {
    return say(`The search ended without an answer (${v.reason}). No mechanical method settles every argument of this kind, `
      + 'and this calculator never guesses.');
  }
  if (v.status === 'valid') {
    return say(contradictory
      ? 'But only because the premises contradict each other: they cannot all be true, so anything follows from them.'
      : none ? 'The formula is a logical truth.'
        : c.global ? 'If the premises are true at every world, so is the conclusion.' : 'The conclusion follows from the premises.');
  }
  const claim = none ? 'the formula is false' : `the premise${many ? 's are' : ' is'} true and the conclusion false`;
  if (isPropositional(formulasOf(c))) {
    const when = valuation(v.model, formulasOf(c));
    return say(claim[0].toUpperCase() + claim.slice(1), ...(when.length > 0 ? [' if ', ...when] : []), '.');
  }
  if (!isModal(formulasOf(c))) return say(`In this model ${claim}.`);
  return c.global && !none
    ? say(`In this model the premise${many ? 's are' : ' is'} true at every world and the conclusion is false at `, math('w'), '.')
    : say(`In this model ${claim} at `, math('w'), '.');
}

/** The countermodel, unless the answer has already described it. */
export const countermodelView = (v: Verdict, c: Context): Element | null =>
  (v.status === 'invalid' && !isPropositional(formulasOf(c)) ? modelView(v.model, formulasOf(c)) : null);

/** What the drawn tree shows, if that needs saying. */
export function tableauSummary(t: Tableau, v?: Verdict): string {
  const access = t.universal ? ' In S5 all worlds see each other, so the tree does not mention accessibility.' : '';
  if (t.status === 'closed') return access.trim();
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

// ----- the analysis -----

/** "2 (¬d → r)" */
function named(c: Context, i: number): Child[] {
  const text = show(c.argument.premises[i]);
  return [String(i + 1), ...(text.length <= 40 ? [' (', math(text), ')'] : [])];
}
const premisesNamed = (c: Context, indices: number[], word = 'premise'): Child[] =>
  [indices.length > 1 ? `${word}s ` : `${word} `, ...listed(indices.map((i) => named(c, i)))];

function minimalSetsView({ sets, complete }: MinimalSets, c: Context, kept: number): Element[] {
  const result: Element[] = [];
  const certain = sets.every((s) => s.certain);
  const unsure = certain ? '' : ' Perhaps even fewer would do: some searches ended without an answer.';
  if (sets.length === 1) {
    const used = sets[0].premises;
    const idle = c.argument.premises.map((_, i) => i).filter((i) => !used.includes(i));
    if (used.length === 0) result.push(p('The conclusion is a logical truth, so it needs no premises.'));
    else if (used.length < kept) {
      result.push(p(...premisesNamed(c, used, 'Premise'), used.length > 1 ? ' suffice; ' : ' suffices; ',
        ...premisesNamed(c, idle), idle.length > 1 ? ' are not needed.' : ' is not needed.', unsure));
    } else if (kept > 1) {
      return [p(certain ? `${kept === 2 ? 'Both' : `All ${kept}`} premises are needed.`
        : 'No smaller set of premises was shown to suffice, but some searches ended without an answer.')];
    }
  } else if (sets.length > 1) {
    result.push(p(`There are ${sets.length} minimal sets of premises, each enough for the conclusion.${unsure}`),
      table(['Premises that suffice'], sets.map((s) => [listed(s.premises.map((i) => named(c, i)))])));
  }
  if (!complete) result.push(p('Not every set of premises could be examined, so there may be further minimal ones.'));
  return result;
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

function premisesView(r: Results, v: Verdict, c: Context): Element[] {
  const result: Element[] = [];
  const kept = c.argument.premises.length - (r.duplicates?.length ?? 0);
  if (r.duplicates) result.push(p(r.duplicates.map(([i, j]) => `Premise ${i + 1} repeats premise ${j + 1}.`).join(' ')));
  if (v.status !== 'invalid') {
    if (r.minimalSets) result.push(...minimalSetsView(r.minimalSets, c, kept));
    if (r.droppedPremises && kept > 1) {
      result.push(details('Premise by premise', premiseTable(r.droppedPremises, r.independence, v, c)));
    }
  } else if (r.independence && r.satisfiability?.satisfiable !== 'no') {
    const entailed = r.independence.filter((x) => x.verdict.status === 'valid').map((x) => x.premise);
    if (entailed.length > 0) {
      result.push(p(...premisesNamed(c, entailed, 'Premise'), entailed.length > 1 ? ' each follow' : ' follows',
        kept > 1 ? ' from the other premises.' : ' from nothing: it is a logical truth.'));
    }
  }
  return result;
}

function consistencyView({ satisfiability }: Results, v: Verdict, c: Context): Element[] {
  if (satisfiability?.satisfiable === 'unknown' && v.status !== 'invalid') {
    return [p(`Whether the premises can all be true together is unknown (${satisfiability.reason}).`)];
  }
  if (satisfiability?.satisfiable !== 'yes' || v.status !== 'valid') return [];
  return [p('The premises can all be true together.'), details('A model of the premises', modelView(satisfiability.model, c.argument.premises))];
}

function conclusionView({ conclusionAlone }: Results, v: Verdict, c: Context): Element[] {
  const none = c.argument.premises.length === 0;
  if (conclusionAlone?.contradictory === 'yes') return [p(`The ${none ? 'formula' : 'conclusion'} is contradictory: it cannot be true.`)];
  return conclusionAlone?.contradictory === 'no' && none && v.status === 'invalid'
    ? [p('The formula is contingent: its negation is not a logical truth either.')] : [];
}

function logicView(data: MinimalLogic, v: Verdict, c: Context): Element[] {
  const { minima, certain, status } = data;
  const name = (l: LogicName): Child => (l === c.logic || !c.href ? l : h('a', { href: c.href(l) }, l));
  const where = (l: LogicName): Child[] => [name(l), ` (${FRAMES[l]})`];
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
  return [p(...text), details('How the logics are related', scroll(lattice(data)),
    p('Stronger logics are higher; what is valid in one is valid in those above it.'))];
}

/** "The two arguments have equivalent premises." and the like; empty if nothing is known to follow. */
function relation(what: string, forward: string, backward: string): string {
  const entail = what.endsWith('s') ? 'entail' : 'entails';
  if (forward === 'yes' && backward === 'yes') return `The two arguments have equivalent ${what}. `;
  if (forward === 'yes') return `The ${what} of the first argument ${entail} the ${what} of the second, but not conversely. `;
  if (backward === 'yes') return `The ${what} of the second argument ${entail} the ${what} of the first, but not conversely. `;
  return '';
}

function comparisonView(data: Comparison, c: Context): Element[] {
  const second = c.second!;
  return [
    p(math(showArgument(second))),
    p(h('strong', {}, `${WORD[data.second]}${inLogic(c, [...formulasOf(c), ...second.premises, second.conclusion])}.`), ' ',
      relation('premises', data.premisesForward, data.premisesBackward)
      + relation('conclusion', data.conclusionForward, data.conclusionBackward)),
    details('Details', table(['Question', 'Answer'], [
      ['Does the first conclusion entail the second?', data.conclusionForward],
      ['Does the second conclusion entail the first?', data.conclusionBackward],
      ['Do the first premises entail all the second premises?', data.premisesForward],
      ['Do the second premises entail all the first premises?', data.premisesBackward],
    ])),
  ];
}

/** What else there is to say, by topic; nothing that does not bear on this argument. */
export function analysisView(r: Results, v: Verdict, c: Context): Element | null {
  const topics: [string, Element[]][] = [
    ['Premises', premisesView(r, v, c)],
    ['Consistency', consistencyView(r, v, c)],
    ['Conclusion', conclusionView(r, v, c)],
    ['Logic', r.minimalLogic ? logicView(r.minimalLogic, v, c) : []],
    ['Second argument', r.comparison ? comparisonView(r.comparison, c) : []],
  ];
  const told = topics.filter(([, content]) => content.length > 0);
  return told.length === 0 ? null : h('dl', {}, told.flatMap(([topic, content]) => [h('dt', {}, topic), h('dd', {}, content)]));
}
