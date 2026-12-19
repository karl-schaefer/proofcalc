/** Logic, domain and consequence controls and their descriptions. */
import { BASES, unreadable } from '../features/base.ts';
import { AXIOMS, basis, closure, conditionsOf, DOMAINS, frames, logicName } from '../logics.ts';
import type { FrameCondition } from '../logics.ts';
import { parseArgument } from '../syntax/parser.ts';
import { operators } from './input.ts';
import type { FormValues, Operators } from './input.ts';
import { add, get, show } from './results.ts';
import { h } from './vdom.ts';
import type { Child } from './vdom.ts';

type Settings = Pick<FormValues, 'logic' | 'domains' | 'empty' | 'serious' | 'mode' | 'base'>;

const form = get<HTMLFormElement>('form');
const argument = get<HTMLTextAreaElement>('argument');

/** A row of keys, each with a place for the verdict under that setting. */
function choice(name: string, options: Record<string, string>): void {
  for (const [value, title] of Object.entries(options)) {
    add(get(name), h('label', { title }, h('input', { type: 'radio', name, value }), h('span', {}, value, h('small', {}, ' '))));
  }
}
choice('base', BASES);
choice('domains', DOMAINS);

/** The axioms that can be added to K, each with its frame condition. */
for (const { letter, condition, formula, frame } of AXIOMS) {
  add(get('logic'), h('label', { title: `${formula}: ${frame}` }, h('input', { type: 'checkbox', name: 'axiom', value: condition }), h('span', {}, letter, h('small', {}, condition))));
}
const axioms = () => [...form.querySelectorAll<HTMLInputElement>('input[name="axiom"]')];

/** "D and C4 follow.", for the boxes ticked because others are. */
function follows(boxes: HTMLInputElement[]): string {
  const names = boxes.map((box) => AXIOMS.find((a) => a.condition === box.value)!.letter);
  if (names.length === 0) return '';
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return ` ${list} follow${names.length === 1 ? 's' : ''}.`;
}

/** What the chosen conditions imply is ticked too, and goes when they go. */
function implied(): void {
  const chosen = axioms().filter((box) => box.checked && !box.disabled).map((box) => box.value as FrameCondition);
  const all = closure(chosen);
  for (const box of axioms()) {
    box.checked = all.includes(box.value as FrameCondition);
    box.disabled = box.checked && !chosen.includes(box.value as FrameCondition);
    const { formula, frame } = AXIOMS.find((a) => a.condition === box.value)!;
    box.parentElement!.title = `${formula}: ${frame}${box.disabled ? ' (implied)' : ''}`;
  }
}

export function readSettings(): Settings {
  const data = new FormData(form);
  return {
    logic: logicName(axioms().filter((box) => box.checked).map((box) => box.value as FrameCondition)),
    domains: data.get('domains') as FormValues['domains'],
    empty: data.has('empty'),
    serious: data.has('serious'),
    mode: data.get('mode') as FormValues['mode'],
    base: data.get('base') as FormValues['base'],
  };
}

type Reading = 'modal' | 'first-order' | 'intuitionistic';
/**
 * Which domains make sense, in this order, with their names and what they mean: per world with
 * modal operators; standard or free in first-order logic; intuitionistically growing (Kripke's
 * semantics, the usual logic IQC) or, less often, constant (the stronger logic CD).
 */
const DOMAIN_LABELS: Record<Reading, Partial<Record<FormValues['domains'], [string, string]>>> = {
  modal: {
    constant: ['constant', DOMAINS.constant], growing: ['growing', DOMAINS.growing],
    shrinking: ['shrinking', DOMAINS.shrinking], varying: ['varying', DOMAINS.varying],
  },
  'first-order': { constant: ['standard', 'Every name denotes something that exists'], varying: ['free', 'Names may denote what does not exist (E!)'] },
  intuitionistic: {
    growing: ['growing', 'Kripke semantics: individuals may appear at later states; intuitionistic predicate logic (IQC)'],
    constant: ['constant', 'The same individuals at every state: the stronger logic CD, with ∀x(A ∨ Fx) → A ∨ ∀x Fx'],
  },
};
const FALLBACK: Record<Reading, FormValues['domains']> = { modal: 'constant', 'first-order': 'varying', intuitionistic: 'growing' };

function domainChoices(reading: Reading): void {
  const labels = DOMAIN_LABELS[reading];
  const order = Object.keys(labels);
  for (const label of get('domains').querySelectorAll('label')) {
    const input = label.querySelector('input')!;
    const [name, title] = labels[input.value as FormValues['domains']] ?? [];
    label.hidden = !name;
    label.title = title ?? '';
    label.style.order = String(order.indexOf(input.value));
    label.querySelector('span')!.firstChild!.textContent = name ?? input.value;
    if (!name && input.checked) radio('domains', FALLBACK[reading]).checked = true;
  }
}

const radio = (name: string, value: string) => form.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!;

/** Intuitionistic logic is read with growing domains unless asked otherwise; the others with constant ones. */
get('base').addEventListener('change', () => {
  const { base, domains } = readSettings();
  if (base === 'intuitionistic' && domains === 'constant') radio('domains', 'growing').checked = true;
  if (base !== 'intuitionistic' && domains === 'growing' && !operators(argument.value)?.modal) radio('domains', 'constant').checked = true;
});

const BASE_NOTE: Record<FormValues['base'], string> = {
  classical: '',
  intuitionistic: 'Intuitionistic logic: Kripke models, in which what holds at a state holds at every later one.',
  K3: 'K3: a sentence may be neither true nor false, and validity preserves truth.',
  LP: 'LP: a sentence may be true, false or both, and validity preserves truth.',
  FDE: 'FDE: a sentence may be true, false, both or neither, and validity preserves truth.',
  'Ł3': 'Ł3 (Łukasiewicz): a sentence may be indeterminate (½), as future contingents are; A → B is true if A is no truer than B, so p → p is valid though p ∨ ¬p is not.',
  B3: 'B3 (Bochvar): a sentence may be meaningless, and so is every compound with a meaningless part; validity preserves truth.',
  PWK: 'PWK (Halldén): Bochvar’s tables, but validity preserves what is not false, so meaningless premises do no harm and explosion fails.',
};

/** What the settings mean, in sentences. */
function meaning(found: Operators, v: Settings): Child[] {
  const actual = found.actual ? ' @A: A is true at the actual world, w.' : '';
  return [...settings(found, v), actual];
}

/** The two options for free and varying domains, as sentences. */
const options = (v: Settings, modal = true): string => (v.domains === 'constant' || v.base === 'intuitionistic' ? '' : [
  v.empty ? ` ${modal ? 'A domain may be empty (Kripke)' : 'The domain may be empty'}, so ∃x x = x is not valid.` : '',
  v.serious ? (modal ? ' Serious actualism: at a world, predicates and identity are true only of what exists there (Williamson’s being constraint), so even a = a needs a to exist.' : ' Atomic sentences, identities included, are true only of what exists, so a = a says that a exists.') : '',
].join(''));

function settings(found: Operators, v: Settings): Child[] {
  const free = 'names may denote what does not exist, quantifiers range over what does, and E!t says that t exists.';
  const base = BASE_NOTE[v.base];
  if (v.base === 'intuitionistic' && found.modal) {
    const chosen = axioms().filter((box) => box.checked && !box.disabled).map((box) => box.value as FrameCondition);
    const frame = v.logic === 'K' ? 'any relation' : frames(v.logic, chosen);
    return [h('b', {}, `I${v.logic}`), ': intuitionistic modal logic (Fischer Servi, Simpson). States are ordered by ≤ and related by R, which is ', frame,
      '; if x ≤ y and xRz, then yRu and z ≤ u for some u, and if xRy and y ≤ z, then x ≤ u and uRz for some u. □A holds at a state if every state that a later state sees has A; ◇A if a state it sees has A.'];
  }
  if (v.base === 'intuitionistic') {
    if (!found.quantified) return [base];
    return [base, v.domains === 'constant'
      ? ' Constant domains: the stronger logic CD, in which ∀x(A ∨ Fx) → A ∨ ∀x Fx holds.'
      : ' Domains grow along ≤, as in Kripke’s semantics for intuitionistic predicate logic; names denote at every state.'];
  }
  if (!found.modal) {
    if (!found.quantified) return [base || 'Classical propositional logic.'];
    if (v.domains === 'constant') return [base || 'Classical first-order logic.'];
    return [`${v.serious ? 'Negative' : 'Positive'} free logic: ${free}${options(v, false)}`, base && ` ${base}`];
  }
  const chosen = axioms().filter((box) => box.checked && !box.disabled).map((box) => box.value as FrameCondition);
  const added = chosen.map((c) => ` + ${AXIOMS.find((a) => a.condition === c)!.letter}`).join('');
  const frame = v.logic === 'K' ? 'any relation' : frames(v.logic, chosen);
  const named = added && v.logic !== `K${added.replaceAll(' + ', '')}` && v.logic !== `K${added}` ? ` = K${added}` : '';
  const domains = !found.quantified ? '' : v.domains === 'constant' ? ' Constant domains.' : ` ${v.domains[0].toUpperCase()}${v.domains.slice(1)} domains, free: ${free}${options(v)}`;
  return [h('b', {}, v.logic), v.logic === 'T' ? ' (also called M)' : '', `${named}: ${frame}.`, follows(axioms().filter((box) => box.disabled)), domains, base && ` ${base}`];
}

/** Why intuitionistic logic cannot read the argument, as a title; '' if it can or the text cannot be read yet. */
function intuitionisticProblem(): string {
  try {
    const why = unreadable('intuitionistic', parseArgument(argument.value));
    return why ? why[0].toUpperCase() + why.slice(1) : '';
  } catch {
    return '';
  }
}

/** The settings that matter to the argument, and what they mean. */
export function adjustSettings(): void {
  const found = operators(argument.value);
  if (found) {
    // Each choice that does not fit the argument is disabled, with the reason as its title.
    const unfit: [HTMLInputElement, string, string][] = [
      [radio('base', 'intuitionistic'), intuitionisticProblem(), 'classical'],
      [radio('mode', 'global'), found.actual ? '@ is read at the actual world: local consequence' : '', 'local'],
    ];
    for (const [input, why, instead] of unfit) {
      input.disabled = why !== '';
      input.dataset.title ??= input.parentElement!.title; // the title it has when it fits
      input.parentElement!.title = why || input.dataset.title;
      if (why && input.checked) radio(input.name, instead).checked = true;
    }
    get('modal').hidden = !argument.value.trim(); // the base matters to every argument
    get('modality').hidden = get('consequence').hidden = !found.modal;
    get('things').hidden = !found.quantified;
    domainChoices(found.modal ? 'modal' : readSettings().base === 'intuitionistic' ? 'intuitionistic' : 'first-order');
    // Empty domains and serious actualism only mean something where not everything exists everywhere.
    const { domains, base } = readSettings();
    get('actualism').hidden = domains === 'constant' || base === 'intuitionistic';
  }
  implied();
  show(get('meaning'), h('p', {}, ...meaning(found ?? { modal: false, quantified: false, actual: false }, readSettings())));
}

/** Restores the available choices from an example or a shared address. */
export function fillSettings(v: Settings): void {
  const given = basis(conditionsOf(v.logic)!);
  for (const box of axioms()) {
    box.disabled = false;
    box.checked = given.includes(box.value as FrameCondition);
  }
  for (const [name, value] of [['domains', v.domains], ['mode', v.mode], ['base', v.base]]) {
    radio(name, value).checked = true;
  }
  for (const name of ['empty', 'serious'] as const) form.querySelector<HTMLInputElement>(`input[name="${name}"]`)!.checked = v[name];
}
