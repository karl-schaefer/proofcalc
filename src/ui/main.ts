/** The page: reads the form, asks the prover's worker and keeps the address up to date. */
import { BASES, unreadable } from '../features/base.ts';
import { Controller } from '../features/controller.ts';
import type { Event as Reply, WorkerLike } from '../features/controller.ts';
import type { Results } from '../features/run.ts';
import { AXIOMS, basis, closure, conditionsOf, DOMAINS, frames, logicName } from '../logics.ts';
import type { FrameCondition } from '../logics.ts';
import { parseArgument } from '../syntax/parser.ts';
import { show as showFormula, showArgument } from '../syntax/print.ts';
import { editor, fit } from './editor.ts';
import { EXAMPLE_GROUPS, EXAMPLES } from './examples.ts';
import { DEFAULTS, decodeHash, encodeHash, operators, readForm } from './input.ts';
import type { FormValues, Operators } from './input.ts';
import { errorView, proseView } from './render.ts';
import type { Context } from './render.ts';
import { add, get, markSettings, show, showPart } from './results.ts';
import { h } from './vdom.ts';
import type { Child } from './vdom.ts';

const TYPING_PAUSE = 150;
const ERROR_PAUSE = 700; // an unfinished formula is not yet a mistake
const BUSY_AFTER = 300; // quicker answers need no "Working…"

const form = get<HTMLFormElement>('form');
const argument = get<HTMLTextAreaElement>('argument');
const [copy, clear, guide, stop, theme, print] = ['copy', 'clear', 'guide', 'stop', 'theme', 'print'].map((id) => get<HTMLButtonElement>(id));
const [message, status, results, help] = ['message', 'status', 'results', 'help'].map((id) => get(id));

const prover = new Controller(() =>
  new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }) as unknown as WorkerLike);
prover.warm();

let checked = ''; // the argument to which the results belong

// ----- the form -----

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

/** Premises numbered in the margin and a line above the conclusion, as in natural deduction. */
function mark(field: HTMLTextAreaElement): void {
  // Found by class: extensions such as LanguageTool put elements of their own next to fields.
  const gutter = field.closest('.field')!.querySelector<HTMLElement>('.gutter')!;
  const lines = (field.value || field.placeholder).split('\n');
  const filled = lines.flatMap((line, i) => (line.trim() ? [i] : []));
  const turnstile = lines.findIndex((line) => /⊨|\|[=-]/.test(line));
  const oneLine = turnstile >= 0 && !/^\s*(⊨|\|[=-])/.test(lines[turnstile]);
  const conclusion = turnstile >= 0 ? turnstile : filled.at(-1) ?? 0;
  const { lineHeight, paddingTop } = getComputedStyle(field);
  const at = (i: number) => `${field.offsetTop + parseFloat(paddingTop) + i * parseFloat(lineHeight)}px`;
  const marks: HTMLElement[] = [];
  let n = 0;
  for (const i of oneLine ? [] : filled.filter((i) => i < conclusion)) {
    let depth = 0;
    const k = 1 + [...lines[i]].filter((c) => (depth += c === '(' ? 1 : c === ')' ? -1 : 0, c === ',' && depth === 0)).length;
    const label = Object.assign(document.createElement('span'), { textContent: k > 1 ? `${n + 1}–${n + k}` : String(n + 1) });
    label.style.top = at(i);
    marks.push(label);
    n += k;
  }
  if (n > 0) {
    const rule = Object.assign(document.createElement('i'), { className: 'rule' });
    rule.style.top = at(conclusion);
    marks.push(rule);
  }
  gutter.replaceChildren(...marks);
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

let seconds = DEFAULTS.seconds;

function values(): FormValues {
  const data = new FormData(form);
  return {
    argument: argument.value,
    logic: logicName(axioms().filter((box) => box.checked).map((box) => box.value as FrameCondition)),
    domains: data.get('domains') as FormValues['domains'],
    mode: data.get('mode') as FormValues['mode'],
    base: data.get('base') as FormValues['base'],
    seconds,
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
  const { base, domains } = values();
  if (base === 'intuitionistic' && domains === 'constant') radio('domains', 'growing').checked = true;
  if (base !== 'intuitionistic' && domains === 'growing' && !operators(argument.value)?.modal) radio('domains', 'constant').checked = true;
});

const BASE_NOTE: Record<FormValues['base'], string> = {
  classical: '',
  intuitionistic: 'Intuitionistic logic: Kripke models, in which what holds at a state holds at every later one.',
  K3: 'K3: a sentence may be neither true nor false, and validity preserves truth.',
  LP: 'LP: a sentence may be true, false or both, and validity preserves truth.',
  FDE: 'FDE: a sentence may be true, false, both or neither, and validity preserves truth.',
};

/** What the settings mean, in sentences. */
function meaning(found: Operators, v: FormValues): Child[] {
  const actual = found.actual ? ' @A: A is true at the actual world, w.' : '';
  return [...settings(found, v), actual];
}

function settings(found: Operators, v: FormValues): Child[] {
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
    return [`Positive free logic: ${free}`, base && ` ${base}`];
  }
  const chosen = axioms().filter((box) => box.checked && !box.disabled).map((box) => box.value as FrameCondition);
  const added = chosen.map((c) => ` + ${AXIOMS.find((a) => a.condition === c)!.letter}`).join('');
  const frame = v.logic === 'K' ? 'any relation' : frames(v.logic, chosen);
  const named = added && v.logic !== `K${added.replaceAll(' + ', '')}` && v.logic !== `K${added}` ? ` = K${added}` : '';
  const domains = !found.quantified ? '' : v.domains === 'constant' ? ' Constant domains.' : ` ${v.domains[0].toUpperCase()}${v.domains.slice(1)} domains, free: ${free}`;
  return [h('b', {}, v.logic), `${named}: ${frame}.`, follows(axioms().filter((box) => box.disabled)), domains, base && ` ${base}`];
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
function adjust(): void {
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
    domainChoices(found.modal ? 'modal' : values().base === 'intuitionistic' ? 'intuitionistic' : 'first-order');
  }
  implied();
  show(get('meaning'), h('p', {}, ...meaning(found ?? { modal: false, quantified: false, actual: false }, values())));
  mark(argument);
  copy.hidden = clear.hidden = print.hidden = !argument.value;
}

function fill(v: FormValues): void {
  argument.value = v.argument;
  seconds = v.seconds;
  const given = basis(conditionsOf(v.logic)!);
  for (const box of axioms()) {
    box.disabled = false;
    box.checked = given.includes(box.value as FrameCondition);
  }
  for (const [name, value] of [['domains', v.domains], ['mode', v.mode], ['base', v.base]]) {
    form.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!.checked = true;
  }
  adjust();
  argument.rows = argument.value ? 1 : 3; // empty fields show how an argument is laid out
  fit(argument);
  adjust(); // the margin needs the fitted fields
}
addEventListener('resize', adjust);

/** Examples and notation take the place of the results: always while there are none, else on request. */
function showHelp(wanted: boolean): void {
  const shown = wanted || !checked;
  guide.hidden = !checked;
  help.hidden = !shown;
  results.hidden = shown;
  guide.setAttribute('aria-expanded', String(shown));
  guide.textContent = shown ? 'back' : 'help';
}

// ----- checking -----

let pause = 0; // until what was typed is checked
let patience = 0; // until "Working…" appears

function finished(reply: Reply): void {
  clearTimeout(patience);
  stop.hidden = true;
  status.textContent = {
    part: '',
    done: '',
    stopped: 'Stopped. What is missing is unknown.',
    timeout: 'The prover did not answer in time and was stopped. What is missing is unknown.',
    error: `Something went wrong: ${'message' in reply ? reply.message : ''}.`,
  }[reply.type];
}

const exampleOf = (now: FormValues) => EXAMPLES.find((e) => e.values.argument === now.argument);

/** The source and reading of an example. */
function showNote(now: FormValues): void {
  const example = exampleOf(now);
  show(get('about'), example ? h('p', { class: 'note' }, h('b', {}, `${example.title}. `), example.note) : null);
}

/** Keeps the address, the title and the list of examples in step with the form. */
function announce(now: FormValues): void {
  const example = exampleOf(now);
  for (const a of get('examples').querySelectorAll('a')) a.setAttribute('aria-current', String(a.textContent === example?.title));
  const hash = encodeHash(now);
  if (hash !== encodeHash(decodeHash(location.hash) ?? DEFAULTS)) history.replaceState(null, '', now.argument ? hash : location.pathname);
}

/** Checks what the form holds. While typing, mistakes are mentioned later and do not move the cursor. */
function run(typing = false): void {
  clearTimeout(pause);
  prover.stop();
  finished({ type: 'done', id: 0 });
  const now = values();
  announce(now);
  const empty = !now.argument.trim();
  if (empty) checked = '';
  showHelp(false);
  if (empty) {
    show(message);
    document.title = 'proofcalc: a logic calculator';
    return;
  }
  const read = readForm(now);
  if (!read.ok) {
    const complain = () => show(message, read.prose ? proseView() : errorView(read.source, read.message, read.pos));
    if (typing) pause = setTimeout(complain, ERROR_PAUSE);
    else {
      complain();
      argument.focus();
      argument.setSelectionRange(read.pos, read.pos + (/[^\n]/.test(read.source[read.pos] ?? '') ? 1 : 0));
    }
    results.classList.add('stale');
    return;
  }
  show(message);
  const context: Context = { ...read.request, href: (setting) => encodeHash({ ...now, ...setting }) };
  document.title = `${showArgument(context.argument)} – proofcalc`;
  const found: Results = {};
  /** What is on the page must not pass for the answer to another question. */
  const fadeOld = () => results.classList.toggle('stale', !found.validity);
  patience = setTimeout(() => {
    stop.hidden = false;
    status.textContent = 'Working…';
    fadeOld();
  }, BUSY_AFTER);

  prover.run(read.request, (reply) => {
    if (reply.type !== 'part') {
      finished(reply);
      fadeOld();
      return;
    }
    Object.assign(found, reply.part);
    if (reply.part.validity) {
      // The previous results stay until there are new ones.
      results.classList.remove('stale');
      if (checked !== now.argument) markSettings();
      showNote(now);
      checked = now.argument;
      showHelp(false);
    }
    showPart(reply.part, found, context, (longer) => {
      seconds = longer;
      run();
    });
  });
}

editor([argument], get('symbols'), () => {
  clearTimeout(pause);
  seconds = DEFAULTS.seconds;
  adjust();
  results.classList.add('stale');
  pause = setTimeout(() => run(true), TYPING_PAUSE);
}, () => form.requestSubmit());

form.addEventListener('submit', (event) => {
  event.preventDefault();
  run();
});
form.addEventListener('change', (event) => {
  if (!(event.target instanceof HTMLInputElement)) return;
  adjust();
  run();
});
stop.addEventListener('click', () => prover.stop());
guide.addEventListener('click', () => showHelp(Boolean(help.hidden)));
copy.addEventListener('click', async () => {
  copy.textContent = await navigator.clipboard.writeText(location.href).then(() => 'copied', () => 'see address bar');
  setTimeout(() => { copy.textContent = 'copy link'; }, 1500);
});
/**
 * Printing: the argument and its settings head the page, and what is folded opens: the
 * countermodels, the analysis and a proof (not the open tree of an invalid argument).
 */
print.addEventListener('click', () => {
  const read = readForm(values());
  if (!read.ok) return;
  const { premises, conclusion } = read.request.argument;
  show(get('printed'), h('div', {},
    h('p', { class: 'math' }, ...premises.flatMap((p, i) => [`${i + 1}. ${showFormula(p)}`, h('br', {})]), `⊨ ${showFormula(conclusion)}`),
    h('p', { class: 'note' }, get('meaning').textContent ?? '')));
  const folded = [...results.querySelectorAll('details')].filter((d) => !d.open
    && !(d.closest('#tree') && !/^Proof/.test(d.querySelector('summary')?.textContent ?? '')));
  for (const d of folded) d.open = true;
  addEventListener('afterprint', () => { for (const d of folded) d.open = false; }, { once: true });
  setTimeout(() => window.print(), 200); // opened trees are drawn first
});

clear.addEventListener('click', () => {
  fill(DEFAULTS);
  run();
  argument.focus();
});

theme.addEventListener('click', () => {
  const root = document.documentElement;
  const dark = getComputedStyle(root).colorScheme === 'dark' || (!root.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'light' : 'dark';
  try {
    localStorage.setItem('theme', root.dataset.theme);
  } catch { /* not remembered */ }
});

// ----- examples and addresses -----

function restore(): void {
  fill(decodeHash(location.hash) ?? DEFAULTS);
  run();
  scrollTo(0, 0);
}

const lists = new Map(EXAMPLE_GROUPS.map((name) => {
  const group = add(get('examples'), h('div', {}, h('h2', {}, name), h('ul')));
  return [name, group.querySelector('ul')!];
}));
for (const { title, group, shows, values: v } of EXAMPLES) {
  const item = add(lists.get(group)!, h('li', {}, h('a', { href: encodeHash(v) }, title), h('small', {}, shows)));
  // An address that has not changed reports nothing.
  item.querySelector('a')!.addEventListener('click', () => {
    if (encodeHash(v) === location.hash) showHelp(false);
  });
}
addEventListener('hashchange', restore);
restore();
