/** Turns results into sentences and tables. */
import type { Formula } from '../syntax/ast.ts';
import { show, showArgument } from '../syntax/print.ts';
import { domainsMatter, isModal } from '../syntax/inspect.ts';
import { DOMAIN_NAMES, DOMAINS, FRAMES, LOGIC_NAMES } from '../logics.ts';
import type { Domains } from '../logics.ts';
import type { Request, Results, Tableau } from '../features/run.ts';
import type { Verdict } from '../features/solve.ts';
import type { Comparison, ConclusionAlone, MinimalLogic, PerPremise, Satisfiability, Setting } from '../features/analysis.ts';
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
const inLogic = (c: Context, formulas = formulasOf(c)) => (isModal(formulas) ? ` in ${c.logic}${domainsMatter(c.argument, c.second) ? withDomains(c.domains) : ''}` : '');
const withDomains = (d?: Domains) => (d && d !== 'constant' ? ` with ${d} domains` : '');
const WORD = { valid: 'Valid', invalid: 'Invalid', unknown: 'Unknown' };

/** The parser's messages for readers who do not think in terms of parsers. */
const PLAIN: [RegExp, string][] = [
  [/^formula ends too early/, 'something is missing here'],
  [/^expected “\)”/, 'a closing bracket is missing here'],
  [/^unexpected “\)”/, 'this bracket was never opened'],
  [/^unexpected “/, 'a symbol such as ∧ or → is missing before this'],
  [/^expected a formula, found/, 'a statement is missing before this'],
  [/^there is no conclusion/, 'the conclusion is missing'],
  [/^more than one turnstile/, '⊨ can stand only once, before the conclusion'],
];

/** What is wrong with the input, and where. The marker is an underline, in place whatever the font. */
export function errorView(source: string, message: string, pos: number, where = ''): Element {
  const before = source.slice(0, pos).split('\n');
  const row = before.length - 1;
  const column = before[row].length;
  const text = source.split('\n')[row];
  const plain = PLAIN.find(([pattern]) => pattern.test(message))?.[1] ?? message;
  return h('div', {},
    p(`Line ${row + 1}${where}: ${plain}.`),
    h('p', { class: 'math' }, text.slice(0, column), h('u', {}, text[column] ?? '  '), text.slice(column + 1)));
}

/** For readers who begin with sentences. */
export const proseView = (): Element => h('div', {},
  p('The calculator reads letters and symbols, not words. Choose a letter for each simple statement and join the letters:'),
  h('dl', { class: 'words' },
    h('dt', {}, math('p')), h('dd', {}, 'It rains.'),
    h('dt', {}, math('p → q')), h('dd', {}, 'If it rains, the street is wet.'),
    h('dt', {}, math('Hs')), h('dd', {}, 'Socrates is human.'),
    h('dt', {}, math('∀x(Hx → Mx)')), h('dd', {}, 'All humans are mortal.')));

// ----- the answer -----

/** The verdict in one sentence. */
export function answerView(v: Verdict, c: Context, contradictory = false): Element {
  const many = c.argument.premises.length > 1;
  const none = c.argument.premises.length === 0;
  const say = (...sentence: Child[]) => h('p', { class: 'answer' }, h('strong', {}, WORD[v.status], inLogic(c) ? h('span', {}, inLogic(c)) : '', '.'), ' ', sentence);
  if (v.status === 'unknown') {
    return say(`The search ended without an answer (${v.reason}). No mechanical method settles every argument of this kind, `
      + 'and this calculator never guesses.');
  }
  if (v.status === 'valid') {
    return say(contradictory
      ? 'But only because the premises contradict each other: they cannot all be true, so anything follows from them.'
      : none ? 'The formula is a logical truth: it cannot be false.'
        : c.global ? 'If the premises are true at every world, so is the conclusion.'
          : `The conclusion follows: if the premise${many ? 's are' : ' is'} true, it must be true too.`);
  }
  const start = none ? 'There are no premises, so the question is whether the formula must be true. It need not be. ' : 'The conclusion does not follow. ';
  const claim = none ? 'the formula is false' : `the premise${many ? 's are' : ' is'} true and the conclusion false`;
  if (isPropositional(formulasOf(c))) {
    const when = valuation(v.model, formulasOf(c));
    return say(`${start}${claim[0].toUpperCase()}${claim.slice(1)}`, ...(when.length > 0 ? [' if ', ...when] : []), '.');
  }
  if (!isModal(formulasOf(c))) return say(`${start}Here is a case in which ${claim}.`);
  return c.global && !none
    ? say(`${start}Here is a case in which the premise${many ? 's are' : ' is'} true at every world and the conclusion is false at world `, math('w'), '.')
    : say(`${start}Here is a case in which ${claim} at world `, math('w'), '.');
}

/** The countermodel, unless the answer has already described it. */
export const countermodelView = (v: Verdict, c: Context): Element | null =>
  (v.status === 'invalid' && !isPropositional(formulasOf(c)) ? modelView(v.model, formulasOf(c)) : null);

/** What the drawn tree shows, if that needs saying. */
export function tableauSummary(t: Tableau, v?: Verdict): string {
  const exists = linesOf(t.root).some((l) => l.formula?.k === 'atom' && l.formula.name === EXISTS);
  const access = (exists ? ' E!a says that a exists at the world.' : '')
    + (t.universal ? ' In S5 all worlds see each other, so the tree does not mention accessibility.' : '');
  if (t.status === 'closed') {
    const opposite = linesOf(t.root)[0]?.rule === 'premise' ? 'true premises and a false conclusion' : 'the formula is false';
    return `This supposes the opposite: ${opposite}. Every branch ends in a contradiction (×), `
      + `so that is impossible. Numbers in brackets say which lines a line comes from.${access}`;
  }
  if (t.status === 'open') {
    const rest = 'A branch stays open although every rule has been applied, and so describes a countermodel; the model above is this one '
      + `made as small as possible. Branches after it were not continued.${access}`;
    return t.bound === undefined ? rest
      : 'With the usual rules this tree would never end, because they ask for ever new individuals. Here only '
        + `${t.bound} individual${t.bound === 1 ? ' is' : 's are'} allowed, and new terms may stand for old ones. ${rest}`;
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

/** "2 (¬d → r)"; with many premises the numbers are enough, since a table lists them. */
function named(c: Context, i: number): Child[] {
  const text = show(c.argument.premises[i]);
  return [String(i + 1), ...(c.argument.premises.length <= 4 && text.length <= 40 ? [' (', math(text), ')'] : [])];
}
const premisesNamed = (c: Context, indices: number[], word = 'premise'): Child[] =>
  [indices.length > 1 ? `${word}s ` : `${word} `, ...listed(indices.map((i) => named(c, i)))];

function consistencyView(s: Satisfiability, c: Context): Element[] {
  const one = c.argument.premises.length === 1;
  if (s.satisfiable === 'unknown') return [p(`Whether the premises can be true together is unknown (${s.reason}).`)];
  if (s.satisfiable === 'no') return [p(one ? 'No, the premise is contradictory.' : 'No, they contradict each other.')];
  return [p(one ? 'Yes, the premise can be true.' : 'Yes, they can all be true together.'),
    details('Example', modelView(s.model, c.argument.premises))];
}

function minimalSetsView({ sets, complete }: MinimalSets, c: Context, kept: number): Element[] {
  const certain = sets.every((s) => s.certain);
  const doubt = certain ? '' : ` Some searches ended without an answer, so fewer${complete ? '' : ', or others,'} might do.`;
  const missing = complete || !certain ? [] : [p('Not every set of premises could be examined, so there may be further minimal ones.')];
  if (sets.length > 1) {
    return [p(`There are ${sets.length} minimal sets of premises; each is enough by itself.${doubt}`),
      table(['Premises that suffice'], sets.map((s) => [listed(s.premises.map((i) => named(c, i)))])), ...missing];
  }
  const used = sets[0]?.premises;
  if (!used) return missing;
  if (used.length === 0) return [p('None: the conclusion is a logical truth.')];
  const repeated = new Set(c.argument.premises.map((f) => show(f)).flatMap((f, i, all) => (all.indexOf(f) < i ? [i] : [])));
  const idle = c.argument.premises.map((_, i) => i).filter((i) => !used.includes(i) && !repeated.has(i));
  if (idle.length > 0) {
    return [p(...premisesNamed(c, idle, 'Premise'), idle.length > 1 ? ' are' : ' is', ' not needed; ', ...premisesNamed(c, used),
      used.length > 1 ? ' suffice.' : ' suffices.', doubt), ...missing];
  }
  if (!certain) return [p('No smaller set of premises was shown to suffice, but some searches ended without an answer.')];
  return [p(kept === 1 ? 'The premise is needed.' : `${kept === 2 ? 'Both' : `All ${kept}`} premises are needed.`), ...missing];
}

/**
 * Premise by premise: is the argument valid without it, and does it follow from the
 * others? An invalid argument does not become invalid by losing a premise, so there
 * only the second question is asked.
 */
export function premiseTable(dropped: PerPremise[], independence: PerPremise[] | undefined, v: Verdict, c: Context): Element {
  const without = (w: Verdict): Child[] => {
    if (w.status === 'valid') return ['still valid'];
    if (w.status === 'unknown') return ['unknown'];
    return [details('invalid', modelView(w.model, formulasOf(c)))];
  };
  const others = (w: Verdict): Child[] => {
    if (w.status === 'valid') return ['yes, so it is redundant'];
    if (w.status === 'unknown') return ['unknown'];
    return [details('no', modelView(w.model, c.argument.premises))];
  };
  const asked = v.status !== 'invalid';
  return table(['Premise', ...(asked ? ['Without it'] : []), ...(independence ? [dropped.length > 1 ? 'Follows from the others' : 'Logical truth'] : [])],
    dropped.map(({ premise: i, verdict }, n) => [
      [`${i + 1}. `, math(show(c.argument.premises[i]))], ...(asked ? [without(verdict)] : []),
      ...(independence ? [others(independence[n].verdict)] : []),
    ]));
}

function conclusionView({ valid, contradictory }: ConclusionAlone, c: Context): Element[] {
  const none = c.argument.premises.length === 0;
  if (contradictory === 'yes') return [p(`The ${none ? 'formula' : 'conclusion'} is contradictory: it cannot be true.`)];
  if (valid === 'yes') return none ? [] : [p('A logical truth, so the argument is valid whatever its premises are.')];
  if (valid === 'unknown' || contradictory === 'unknown') return [p('Whether it is a logical truth or contradictory is unknown.')];
  return [p(none ? 'It is contingent: its negation is not a logical truth either.' : 'Neither a logical truth nor contradictory.')];
}

function logicView(data: MinimalLogic, v: Verdict, c: Context): Element[] {
  const { minima, certain, status } = data;
  const rows = DOMAIN_NAMES.filter((d) => status[d]);
  const quantified = rows.length > 1;
  const current = (s: Setting) => s.logic === c.logic && (!quantified || s.domains === (c.domains ?? 'constant'));
  const name = (s: Setting): Child[] => {
    const text = `${s.logic}${quantified ? ` with ${s.domains} domains` : ''}`;
    const meaning = quantified && s.logic === 'K' ? '' : ` (${FRAMES[s.logic]})`;
    return [current(s) || !c.href ? text : h('a', { href: c.href(s) }, text), meaning];
  };
  const doubt = certain ? '' : ' Some searches ended without an answer, so a weaker one might do.';
  const [first] = minima;
  let text: Child[];
  if (!first) {
    text = [rows.some((d) => Object.values(status[d]!).includes('unknown')) ? 'No logic was shown to make the argument valid.'
      : `None: it is invalid in all seven logics, even in S5${quantified ? ' with constant domains' : ''}.`];
  } else if (first.logic === 'K' && (!quantified || first.domains === 'varying')) {
    text = [`Valid in every normal modal logic${quantified ? ', whatever the domains' : ''}.`];
  } else if (minima.length > 1) {
    text = ['There are ', String(minima.length), ' weakest ones, none of which contains another: ', ...listed(minima.map(name)), '.', doubt];
  } else text = ['At least ', ...name(first), '.', current(first) && v.status === 'valid' ? ' Nothing weaker than the chosen setting would do.' : '', doubt];
  return [p(...text), quantified
    ? details('All settings', table(['Domains', ...LOGIC_NAMES], rows.map((d) => [h('span', { title: DOMAINS[d] }, d), ...LOGIC_NAMES.map((l) => status[d]![l])])))
    : details('How the logics are related', scroll(lattice(data)), p('Stronger logics are higher; what is valid in one is valid in those above it.'))];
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

/** The analysis, question by question; only what has been computed and applies. */
export function analysisView(r: Results, v: Verdict, c: Context): Element | null {
  const { length } = c.argument.premises;
  const kept = length - (r.duplicates?.length ?? 0);
  const repeated = r.duplicates?.map(([i, j]) => `Premise ${i + 1} repeats premise ${j + 1}.`).join(' ');
  const topics: [string, (Element | null)[]][] = [
    [length === 1 ? 'Can the premise be true?' : 'Can the premises all be true?', r.satisfiability ? consistencyView(r.satisfiability, c) : []],
    [length === 1 ? (v.status === 'invalid' ? 'Is the premise a logical truth?' : 'Is the premise needed?')
      : v.status === 'invalid' ? 'Do the premises depend on each other?' : 'Which premises are needed?', [
      ...(r.minimalSets && v.status !== 'invalid' ? minimalSetsView(r.minimalSets, c, kept) : []),
      repeated ? p(repeated) : null,
      r.droppedPremises ? premiseTable(r.droppedPremises, r.independence, v, c) : null,
    ]],
    [length === 0 ? 'Is it contingent?' : 'What about the conclusion alone?', r.conclusionAlone ? conclusionView(r.conclusionAlone, c) : []],
    ['Which logic does it need?', r.minimalLogic ? logicView(r.minimalLogic, v, c) : []],
    ['How do the two arguments compare?', r.comparison ? comparisonView(r.comparison, c) : []],
  ];
  const told = topics.map(([topic, content]) => [topic, content.filter((x) => x !== null)] as const).filter(([, content]) => content.length > 0);
  return told.length === 0 ? null : h('dl', {}, told.flatMap(([topic, content]) => [h('dt', {}, topic), h('dd', {}, content)]));
}
