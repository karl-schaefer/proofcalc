/** Connects the page to the prover's worker. Arguments are checked while they are typed. */
import { Controller } from '../features/controller.ts';
import type { Event as Reply, WorkerLike } from '../features/controller.ts';
import { TIME_UP } from '../tableau/limits.ts';
import type { Results, Tableau } from '../features/run.ts';
import type { MinimalLogic } from '../features/analysis.ts';
import { DOMAIN_NAMES, DOMAINS, FRAMES, LOGIC_NAMES } from '../logics.ts';
import { showArgument } from '../syntax/print.ts';
import { editor, fit } from './editor.ts';
import { EXAMPLES } from './examples.ts';
import { DEFAULTS, decodeHash, encodeHash, operators, readForm, TIME_LIMITS } from './input.ts';
import type { FormValues } from './input.ts';
import { analysisView, answerView, countermodelView, errorView, tableauSummary } from './render.ts';
import type { Context } from './render.ts';
import { showTree } from './tree.ts';
import { h, toDom } from './vdom.ts';
import type { Child } from './vdom.ts';

const TYPING_PAUSE = 200;
const BUSY_AFTER = 300; // quicker answers need no "Working…"

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const add = (parent: HTMLElement, child: Child) => parent.appendChild(toDom(child, document)) as HTMLElement;
const show = (area: HTMLElement, ...content: (Child | null)[]) =>
  area.replaceChildren(...content.filter((c) => c !== null).map((c) => toDom(c, document)));

const form = get<HTMLFormElement>('form');
const argument = get<HTMLTextAreaElement>('argument');
const second = get<HTMLTextAreaElement>('second');
const comparing = get('comparing');
const [compare, copy, clear] = ['compare', 'copy', 'clear'].map((id) => get<HTMLButtonElement>(id));
const about = get('about');
const notation = get<HTMLDetailsElement>('notation');
const message = get('message');
const status = get('status');
const stop = get<HTMLButtonElement>('stop');
const results = get('results');
const [verdictArea, modelArea, treeArea, analysisArea] = ['verdict', 'model', 'tree', 'analysis'].map((id) => get(id));

const prover = new Controller(() =>
  new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }) as unknown as WorkerLike);
prover.warm();

// ----- the form -----

/** A row of keys, each with a place for the verdict under that setting. */
function choice(name: string, options: Record<string, string>): void {
  for (const [value, title] of Object.entries(options)) {
    add(get(name), h('label', { title }, h('input', { type: 'radio', name, value }), value, h('small', {}, ' ')));
  }
}
choice('logic', FRAMES);
choice('domains', DOMAINS);

let seconds = DEFAULTS.seconds;

function values(): FormValues {
  const data = new FormData(form);
  return {
    argument: argument.value,
    second: comparing.hidden ? '' : second.value,
    logic: data.get('logic') as FormValues['logic'],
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
  const { logic, domains } = values();
  get('frame').textContent = FRAMES[logic];
  get('domain').textContent = DOMAINS[domains];
  compare.textContent = comparing.hidden ? 'Compare with another argument' : 'Remove the second argument';
  copy.hidden = clear.hidden = !argument.value;
}

function fill(v: FormValues): void {
  argument.value = v.argument;
  second.value = v.second;
  comparing.hidden = !v.second;
  seconds = v.seconds;
  for (const [name, value] of [['logic', v.logic], ['domains', v.domains], ['mode', v.mode]]) {
    form.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!.checked = true;
  }
  adjust();
  for (const field of [argument, second]) if (field.offsetParent) fit(field);
}

// ----- results -----

/** The keys say under which settings the argument is valid, the other setting being as chosen. */
function markSettings(data?: MinimalLogic): void {
  const { logic, domains } = values();
  const mark = (name: string, verdicts: (string | undefined)[]) =>
    get(name).querySelectorAll('small').forEach((small, i) => { small.textContent = verdicts[i] ?? ' '; });
  const row = data?.status[domains] ?? data?.status.constant;
  mark('logic', LOGIC_NAMES.map((l) => row?.[l]));
  mark('domains', DOMAIN_NAMES.map((d) => data?.status[d]?.[logic]));
}

function treeView(tableau: Tableau, context: Context, found: Results): void {
  const summary = tableauSummary(tableau, found.validity);
  const explanation = summary ? h('p', { class: 'note' }, summary) : null;
  if (tableau.status === 'closed') {
    show(treeArea);
    showTree(treeArea, tableau);
    if (explanation) add(treeArea, explanation);
    return;
  }
  // The countermodel is the answer; the tree, often large, is drawn when asked for.
  const label = found.validity?.status === 'invalid' ? 'Open tree' : 'Beginning of the tree';
  show(treeArea, h('details', {}, h('summary', {}, label), explanation));
  const box = treeArea.firstElementChild as HTMLDetailsElement;
  box.addEventListener('toggle', () => showTree(box, tableau), { once: true });
}

function showAnalysis(found: Results, context: Context): void {
  // What the reader has opened stays open while more arrives.
  const name = (d: Element) => `${d.closest('tr')?.firstChild?.textContent} ${d.firstChild!.textContent}`;
  const open = new Set([...analysisArea.querySelectorAll('details[open]')].map(name));
  show(analysisArea, analysisView(found, found.validity!, context));
  for (const d of analysisArea.querySelectorAll('details')) d.open = open.has(name(d));
}

function showAnswer(found: Results, context: Context): void {
  const verdict = found.validity!;
  show(verdictArea, answerView(verdict, context, found.satisfiability?.satisfiable === 'no'));
  const longer = TIME_LIMITS.find((t) => t > seconds);
  if (verdict.status === 'unknown' && verdict.reason === TIME_UP && longer) {
    const button = add(verdictArea, h('button', { type: 'button' }, `Search for up to ${longer} seconds`));
    button.addEventListener('click', () => {
      seconds = longer;
      run();
    });
  }
}

let checked = ''; // the argument to which the marks on the keys belong
let pause = 0; // until what was typed is checked
let patience = 0; // until "Working…" appears

function finished(reply: Reply): void {
  clearTimeout(patience);
  stop.hidden = true;
  status.textContent = {
    part: '',
    done: '',
    stopped: 'Stopped. What is missing here is unknown.',
    timeout: 'The prover did not answer in time and was stopped. What is missing here is unknown.',
    error: `Something went wrong: ${'message' in reply ? reply.message : ''}.`,
  }[reply.type];
}

/** Checks what the form holds. While typing, errors are mentioned but do not move the cursor. */
function run(typing = false): void {
  clearTimeout(pause);
  prover.stop();
  finished({ type: 'done', id: 0 });
  const now = values();
  const example = EXAMPLES.find((e) => e.values.argument === now.argument && e.values.second === now.second);
  show(about, example ? h('p', { class: 'note' }, h('b', {}, `${example.title}. `), example.note) : null);
  for (const a of get('examples').querySelectorAll('a')) a.toggleAttribute('aria-current', a.textContent === example?.title);
  const hash = encodeHash(now);
  if (hash !== encodeHash(decodeHash(location.hash) ?? DEFAULTS)) history.replaceState(null, '', now.argument ? hash : location.pathname);
  show(message);
  const empty = !now.argument.trim();
  if (results.hidden !== empty) notation.open = empty; // help while there is nothing else to see
  results.hidden = empty;
  if (empty) {
    document.title = 'proofcalc: a logic calculator';
    return;
  }
  const read = readForm(now);
  if (!read.ok) {
    const inSecond = read.source !== now.argument;
    show(message, errorView(read.source, read.message, read.pos, inSecond ? ' of the second argument' : '', typing));
    if (!typing) {
      const field = inSecond ? second : argument;
      field.focus();
      field.setSelectionRange(read.pos, read.pos + (/[^\n]/.test(read.source[read.pos] ?? '') ? 1 : 0));
    }
    results.classList.add('stale');
    return;
  }
  const context: Context = { ...read.request, href: (setting) => encodeHash({ ...now, ...setting }) };
  document.title = `${showArgument(context.argument)} – proofcalc`;
  patience = setTimeout(() => {
    stop.hidden = false;
    status.textContent = 'Working…';
  }, BUSY_AFTER);

  const found: Results = {};
  prover.run(read.request, (reply) => {
    if (reply.type !== 'part') {
      finished(reply);
      return;
    }
    const { part } = reply;
    Object.assign(found, part);
    if (part.validity) {
      // The previous results stay until there are new ones.
      results.classList.remove('stale');
      show(modelArea, countermodelView(part.validity, context));
      show(treeArea);
      if (checked !== now.argument) markSettings();
      checked = now.argument;
    }
    if (part.validity || part.satisfiability) showAnswer(found, context);
    if (part.tableau) treeView(part.tableau, context, found);
    else showAnalysis(found, context);
    if (part.minimalLogic) markSettings(part.minimalLogic);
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
  }
});
stop.addEventListener('click', () => prover.stop());
copy.addEventListener('click', async () => {
  await navigator.clipboard.writeText(location.href);
  copy.textContent = 'Copied';
  setTimeout(() => { copy.textContent = 'Copy link'; }, 1500);
});
clear.addEventListener('click', () => {
  fill(DEFAULTS);
  run();
  argument.focus();
});

// ----- examples and addresses -----

function restore(): void {
  fill(decodeHash(location.hash) ?? DEFAULTS);
  run();
}

for (const { title, shows, values: v } of EXAMPLES) {
  const item = add(get('examples'), h('li', {}, h('a', { href: encodeHash(v) }, title), h('span', { class: 'note' }, shows)));
  // An address that has not changed reports nothing.
  item.querySelector('a')!.addEventListener('click', () => {
    if (encodeHash(v) === location.hash) scrollTo(0, 0);
  });
}
addEventListener('hashchange', () => {
  restore();
  scrollTo(0, 0);
});
restore();
