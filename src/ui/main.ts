/** The page: coordinates the editor, results and shareable address. */
import { show as showFormula, showArgument } from '../syntax/print.ts';
import { editor, fit, mark } from './editor.ts';
import { EXAMPLE_GROUPS, EXAMPLES } from './examples.ts';
import { DEFAULTS, decodeHash, encodeHash, readForm } from './input.ts';
import type { FormValues } from './input.ts';
import { errorView, proseView } from './render.ts';
import type { Context } from './render.ts';
import { add, get, markSettings, show } from './results.ts';
import { resetSearch, runSearch } from './search.ts';
import { adjustSettings, fillSettings, readSettings } from './settings.ts';
import { h } from './vdom.ts';

const TYPING_PAUSE = 150;
const ERROR_PAUSE = 700; // an unfinished formula is not yet a mistake
const form = get<HTMLFormElement>('form');
const argument = get<HTMLTextAreaElement>('argument');
const [copy, clear, guide, theme, print] = ['copy', 'clear', 'guide', 'theme', 'print'].map((id) => get<HTMLButtonElement>(id));
const [message, results, help] = ['message', 'results', 'help'].map((id) => get(id));

let checked = ''; // the argument to which the results belong
let seconds = DEFAULTS.seconds;
const values = (): FormValues => ({ argument: argument.value, ...readSettings(), seconds });

function adjust(): void {
  adjustSettings();
  mark(argument);
  copy.hidden = clear.hidden = print.hidden = !argument.value;
}

function fill(v: FormValues): void {
  argument.value = v.argument;
  seconds = v.seconds;
  fillSettings(v);
  argument.rows = argument.value ? 1 : 3; // empty fields show how an argument is laid out
  fit(argument);
  adjust();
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
  resetSearch();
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
  runSearch(context, () => {
    if (checked !== now.argument) markSettings();
    showNote(now);
    checked = now.argument;
    showHelp(false);
  }, (longer) => {
    seconds = longer;
    run();
  });
}

editor([argument], get('symbols'), () => {
  clearTimeout(pause);
  resetSearch();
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
