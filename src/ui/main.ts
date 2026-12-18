/** The page: reads the form, asks the prover's worker and keeps the address up to date. */
import { VALUES } from '../features/lp.ts';
import { Controller } from '../features/controller.ts';
import type { Event as Reply, WorkerLike } from '../features/controller.ts';
import type { Results } from '../features/run.ts';
import { AXIOMS, basis, closure, conditionsOf, DOMAINS, frames, logicName } from '../logics.ts';
import type { FrameCondition } from '../logics.ts';
import { showArgument } from '../syntax/print.ts';
import { editor, fit } from './editor.ts';
import { EXAMPLE_GROUPS, EXAMPLES } from './examples.ts';
import { DEFAULTS, decodeHash, encodeHash, operators, readForm } from './input.ts';
import type { FormValues } from './input.ts';
import { errorView, proseView } from './render.ts';
import type { Context } from './render.ts';
import { add, get, markSettings, show, showPart } from './results.ts';
import { h } from './vdom.ts';

const TYPING_PAUSE = 150;
const ERROR_PAUSE = 700; // an unfinished formula is not yet a mistake
const BUSY_AFTER = 300; // quicker answers need no "Working…"

const form = get<HTMLFormElement>('form');
const argument = get<HTMLTextAreaElement>('argument');
const [copy, clear, guide, stop, theme] = ['copy', 'clear', 'guide', 'stop', 'theme'].map((id) => get<HTMLButtonElement>(id));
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
choice('values', VALUES);
choice('domains', DOMAINS);

/** The axioms that can be added to K, each with its frame condition. */
for (const { letter, condition, formula, frame } of AXIOMS) {
  add(get('logic'), h('label', { title: `${formula}: ${frame}` }, h('input', { type: 'checkbox', name: 'axiom', value: condition }), h('span', {}, letter, h('small', {}, condition))));
}
const axioms = () => [...form.querySelectorAll<HTMLInputElement>('input[name="axiom"]')];

/** " · D, B implied", for the boxes ticked because others are. */
function follows(boxes: HTMLInputElement[]): string {
  const names = boxes.map((box) => AXIOMS.find((a) => a.condition === box.value)!.letter);
  return names.length === 0 ? '' : ` · ${names.join(', ')} implied`;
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
    values: data.get('values') as FormValues['values'],
    seconds,
  };
}

/** Without modal operators there is one world: its domain is everything (classical) or what exists (free). */
function freeOrClassical(on: boolean): void {
  for (const label of get('domains').querySelectorAll('label')) {
    const input = label.querySelector('input')!;
    const many = input.value === 'growing' || input.value === 'shrinking';
    label.hidden = on && many;
    label.querySelector('span')!.firstChild!.textContent = on ? ({ constant: 'classical', varying: 'free' } as Record<string, string>)[input.value] ?? input.value : input.value;
    if (on && many && input.checked) form.querySelector<HTMLInputElement>('input[name="domains"][value="varying"]')!.checked = true;
  }
}

/** Modal settings appear with modal operators, domains with quantifiers or E!. */
function adjust(): void {
  const found = operators(argument.value);
  if (found) {
    get('modal').hidden = !argument.value.trim(); // the values matter to every argument
    get('modality').hidden = get('consequence').hidden = !found.modal;
    get('things').hidden = !found.quantified;
    freeOrClassical(!found.modal);
  }
  implied();
  const { logic, domains, values: valued } = values();
  const lp = valued === 'LP' ? ' · LP: a sentence may be true, false or both; validity preserves truth' : '';
  const chosen = axioms().filter((box) => box.checked && !box.disabled).map((box) => box.value as FrameCondition);
  const added = chosen.map((c) => ` + ${AXIOMS.find((a) => a.condition === c)!.letter}`).join('');
  const frame = logic === 'K' ? 'any relation' : frames(logic, chosen);
  if (get('modality').hidden) {
    const base = get('things').hidden ? (valued === 'LP' ? 'Propositional' : 'Classical propositional logic')
      : domains === 'constant' ? (valued === 'LP' ? 'First-order' : 'Classical first-order logic')
      : 'Positive free logic: names may denote what does not exist; quantifiers range over what does; E!t says t exists';
    show(get('meaning'), h('p', {}, base, lp));
    mark(argument);
    copy.hidden = clear.hidden = !argument.value;
    return;
  }
  show(get('meaning'), h('p', {}, h('b', {}, logic), added && logic !== `K${added.replaceAll(' + ', '')}` && logic !== `K${added}` ? ` = K${added}` : '', ` · ${frame}`, follows(axioms().filter((box) => box.disabled)), get('things').hidden ? '' : ` · ${domains} domains`, get('things').hidden || domains === 'constant' ? '' : ' · free: names may denote outside D(w); E!t says t ∈ D(w)', lp));
  mark(argument);
  copy.hidden = clear.hidden = !argument.value;
}

function fill(v: FormValues): void {
  argument.value = v.argument;
  seconds = v.seconds;
  const given = basis(conditionsOf(v.logic)!);
  for (const box of axioms()) {
    box.disabled = false;
    box.checked = given.includes(box.value as FrameCondition);
  }
  for (const [name, value] of [['domains', v.domains], ['mode', v.mode], ['values', v.values]]) {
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
