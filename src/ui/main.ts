/** The page: reads the form, asks the prover's worker and keeps the address up to date. */
import { Controller } from '../features/controller.ts';
import type { Event as Reply, WorkerLike } from '../features/controller.ts';
import type { Results } from '../features/run.ts';
import { AXIOMS, basis, closure, conditionsOf, DOMAINS, frames, logicName, meaning } from '../logics.ts';
import type { Condition } from '../logics.ts';
import { showArgument } from '../syntax/print.ts';
import { editor, fit } from './editor.ts';
import { EXAMPLE_GROUPS, EXAMPLES } from './examples.ts';
import { DEFAULTS, decodeHash, encodeHash, operators, readForm } from './input.ts';
import type { FormValues } from './input.ts';
import { errorView, proseView } from './render.ts';
import type { Context } from './render.ts';
import { add, get, markSettings, show, showPart } from './results.ts';
import { h } from './vdom.ts';
import { wordsView } from './words.ts';

const TYPING_PAUSE = 150;
const ERROR_PAUSE = 700; // an unfinished formula is not yet a mistake
const BUSY_AFTER = 300; // quicker answers need no "Working…"

const form = get<HTMLFormElement>('form');
const [argument, second] = ['argument', 'second'].map((id) => get<HTMLTextAreaElement>(id));
const [compare, copy, clear, guide, stop, theme] = ['compare', 'copy', 'clear', 'guide', 'stop', 'theme'].map((id) => get<HTMLButtonElement>(id));
const [comparing, message, status, results, help] = ['comparing', 'message', 'status', 'results', 'help'].map((id) => get(id));

const prover = new Controller(() =>
  new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }) as unknown as WorkerLike);
prover.warm();

let checked = ''; // the argument to which the results belong

// ----- the form -----

/** A row of keys, each with a place for the verdict under that setting. */
function choice(name: string, options: Record<string, string>): void {
  for (const [value, title] of Object.entries(options)) {
    add(get(name), h('label', { title }, h('input', { type: 'radio', name, value }), h('span', {}, value), h('small', {}, ' ')));
  }
}
choice('domains', DOMAINS);

/** The axioms that can be added to K, each with its frame condition. */
for (const { letter, condition, formula, frame } of AXIOMS) {
  add(get('logic'), h('label', { title: frame }, h('input', { type: 'checkbox', name: 'axiom', value: condition }), h('span', {}, letter), h('span', {}, condition), h('span', { class: 'note' }, formula)));
}
const axioms = () => [...form.querySelectorAll<HTMLInputElement>('input[name="axiom"]')];

/** " [+] D and B follow from these.", for the boxes ticked because others are. */
function follows(boxes: HTMLInputElement[]): string {
  const names = boxes.map((box) => AXIOMS.find((a) => a.condition === box.value)!.letter);
  if (names.length === 0) return '';
  return ` [+] ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)} follow` : `${names[0]} follows`} from these.`;
}

/** What the chosen conditions imply is ticked too, and goes when they go. */
function implied(): void {
  const chosen = axioms().filter((box) => box.checked && !box.disabled).map((box) => box.value as Condition);
  const all = closure(chosen);
  for (const box of axioms()) {
    box.checked = all.includes(box.value as Condition);
    box.disabled = box.checked && !chosen.includes(box.value as Condition);
    box.parentElement!.title = `${AXIOMS.find((a) => a.condition === box.value)!.frame}${box.disabled ? '; follows from what is ticked' : ''}`;
  }
}

let seconds = DEFAULTS.seconds;

function values(): FormValues {
  const data = new FormData(form);
  return {
    argument: argument.value,
    second: comparing.hidden ? '' : second.value,
    logic: logicName(axioms().filter((box) => box.checked).map((box) => box.value as Condition)),
    domains: data.get('domains') as FormValues['domains'],
    mode: data.get('mode') as FormValues['mode'],
    seconds,
  };
}

/** Modal settings appear with modal operators, the second field when it is wanted. */
function adjust(): void {
  const found = operators(`${argument.value}\n${second.value}`);
  if (found) {
    get('modal').hidden = !found.modal;
    get('things').hidden = !found.quantified;
  }
  implied();
  const { logic, domains } = values();
  const chosen = axioms().filter((box) => box.checked && !box.disabled).map((box) => box.value as Condition);
  const added = chosen.map((c) => ` + ${AXIOMS.find((a) => a.condition === c)!.letter}`).join('');
  const accessibility = logic === 'K' ? 'any' : frames(logic, chosen);
  show(get('meaning'), h('p', {}, h('b', {}, logic), added && logic !== `K${added.replaceAll(' + ', '')}` ? ` = K${added}` : '', `: ${accessibility} accessibility. ${meaning(logic, chosen)}`, follows(axioms().filter((box) => box.disabled))), get('things').hidden ? null : h('p', {}, `${domains[0].toUpperCase()}${domains.slice(1)} domains: ${DOMAINS[domains]}.`));
  compare.textContent = comparing.hidden ? '+ Compare with another argument' : '- Remove the second argument';
  copy.hidden = clear.hidden = !argument.value;
}

function fill(v: FormValues): void {
  argument.value = v.argument;
  second.value = v.second;
  comparing.hidden = !v.second;
  seconds = v.seconds;
  const given = basis(conditionsOf(v.logic)!);
  for (const box of axioms()) {
    box.disabled = false;
    box.checked = given.includes(box.value as Condition);
  }
  for (const [name, value] of [['domains', v.domains], ['mode', v.mode]]) {
    form.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!.checked = true;
  }
  adjust();
  for (const field of [argument, second]) {
    field.rows = field.value ? 1 : 3; // empty fields show how an argument is laid out
    if (field.offsetParent) fit(field);
  }
}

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

const exampleOf = (now: FormValues) => EXAMPLES.find((e) => e.values.argument === now.argument && e.values.second === now.second);

/** What the letters stand for, if known, and the argument read aloud. */
function showWords(now: FormValues, { argument: read }: Context): void {
  const example = exampleOf(now);
  const open = checked === now.argument ? get('about').querySelector('details')?.open : undefined;
  show(get('about'), example ? h('p', { class: 'note' }, h('b', {}, `${example.title}. `), example.note) : null, wordsView(read, open));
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
    const inSecond = read.source !== now.argument;
    const complain = () => show(message, read.prose ? proseView() : errorView(read.source, read.message, read.pos, inSecond ? ' of the second argument' : ''));
    if (typing) pause = setTimeout(complain, ERROR_PAUSE);
    else {
      complain();
      const field = inSecond ? second : argument;
      field.focus();
      field.setSelectionRange(read.pos, read.pos + (/[^\n]/.test(read.source[read.pos] ?? '') ? 1 : 0));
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
      showWords(now, context);
      checked = now.argument;
      showHelp(false);
    }
    showPart(reply.part, found, context, (longer) => {
      seconds = longer;
      run();
    });
  });
}

editor([argument, second], get('symbols'), () => {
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
compare.addEventListener('click', () => {
  comparing.hidden = !comparing.hidden;
  if (comparing.hidden) second.value = '';
  adjust();
  if (comparing.hidden) run();
  else {
    fit(second);
    second.focus();
    second.scrollIntoView({ block: 'center' });
  }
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
  const item = add(lists.get(group)!, h('li', {}, h('a', { href: encodeHash(v), title: shows }, title)));
  // An address that has not changed reports nothing.
  item.querySelector('a')!.addEventListener('click', () => {
    if (encodeHash(v) === location.hash) showHelp(false);
  });
}
addEventListener('hashchange', restore);
restore();
