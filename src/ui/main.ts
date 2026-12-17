/** Connects the page to the prover worker. */
import { Controller } from '../features/controller.ts';
import type { Event as Reply, WorkerLike } from '../features/controller.ts';
import type { Tableau } from '../features/run.ts';
import type { Verdict } from '../features/solve.ts';
import type { LogicName } from '../logics.ts';
import { showArgument } from '../syntax/display.ts';
import { DEFAULTS, decodeHash, encodeHash, mentionsModality, prettify, readForm } from './input.ts';
import type { FormValues } from './input.ts';
import { GROUPS } from './examples.ts';
import { answerView, errorView, furtherView, tableauSummary, tableauText } from './render.ts';
import type { Context, Results } from './render.ts';
import { estimate, lastLine, tableauSvg } from './tableau-view.ts';
import type { Measure } from './tableau-view.ts';
import { math } from './math.ts';
import { h, toDom } from './vdom.ts';
import type { Child } from './vdom.ts';

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const form = get<HTMLFormElement>('form');
const argument = get<HTMLTextAreaElement>('argument');
const second = get<HTMLTextAreaElement>('second');
const logic = get<HTMLSelectElement>('logic');
const mode = get<HTMLSelectElement>('mode');
const time = get<HTMLSelectElement>('time');
const stop = get<HTMLButtonElement>('stop');
const status = get('status');
const answerArea = get('answer');
const tableauArea = get('tableau');
const furtherArea = get('further');

const makeWorker = () =>
  new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }) as unknown as WorkerLike;
const analysis = new Controller(makeWorker);
const prover = new Controller(makeWorker);

const add = (parent: HTMLElement, child: Child) => parent.appendChild(toDom(child, document)) as HTMLElement;

// ----- the form -----

function values(): FormValues {
  return {
    argument: argument.value,
    second: second.value,
    logic: logic.value as LogicName,
    mode: mode.value as FormValues['mode'],
    seconds: Number(time.value),
  };
}

/** Text fields grow with their text; modal settings appear with modal operators. */
function adjust(): void {
  for (const f of [argument, second]) {
    f.style.height = 'auto';
    if (f.scrollHeight > 0) f.style.height = `${f.scrollHeight + 2}px`;
  }
  const modal = mentionsModality(`${argument.value}\n${second.value}`);
  if (modal !== null) get('modal').hidden = !modal;
  // The closed part of the form says what it holds.
  get('summary').textContent = second.value.trim() ? `Second argument: ${second.value.replaceAll('\n', ', ')}` : 'Second argument and time limit';
}

function fill(v: FormValues): void {
  argument.value = v.argument;
  second.value = v.second;
  get<HTMLDetailsElement>('more').open = false;
  logic.value = v.logic;
  mode.value = v.mode;
  time.value = String(v.seconds);
  adjust();
}

/** Puts text in place of a range so that the browser's undo still works. */
function replaceText(f: HTMLTextAreaElement, text: string, from: number, to: number): void {
  f.focus();
  f.setSelectionRange(from, to);
  if (!document.execCommand(text ? 'insertText' : 'delete', false, text)) f.setRangeText(text, from, to, 'end');
}

let replacing = false;
let field = argument; // the text field used last
for (const f of [argument, second]) {
  f.addEventListener('focus', () => { field = f; });
  f.addEventListener('input', (event) => {
    const { inputType = '', isComposing } = event as InputEvent;
    if (!replacing && !isComposing && inputType.startsWith('insert')) {
      const old = f.value;
      const { text, cursor } = prettify(old, f.selectionStart);
      if (text !== old) {
        // Replace only the stretch that differs.
        let a = 0;
        while (a < text.length && text[a] === old[a]) a++;
        let b = 0;
        while (b < Math.min(text.length, old.length) - a && text.at(-1 - b) === old.at(-1 - b)) b++;
        replacing = true;
        replaceText(f, text.slice(a, text.length - b), a, old.length - b);
        f.setSelectionRange(cursor, cursor);
        replacing = false;
      }
    }
    adjust();
  });
  f.addEventListener('keydown', (event) => {
    // Enter and Ctrl+Enter check, Shift+Enter starts a new line.
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    form.requestSubmit();
  });
}

const SYMBOLS = [
  ['¬', '¬', 'not'], ['∧', ' ∧ ', 'and'], ['∨', ' ∨ ', 'or'], ['→', ' → ', 'if … then'], ['↔', ' ↔ ', 'if and only if'],
  ['∀', '∀', 'for all'], ['∃', '∃', 'there is'], ['=', ' = ', 'is identical to'], ['≠', ' ≠ ', 'is distinct from'],
  ['□', '□', 'necessarily'], ['◇', '◇', 'possibly'], ['⊨', ' ⊨ ', 'therefore'],
];
for (const [symbol, inserted, name] of SYMBOLS) {
  const button = add(get('symbols'), h('button', { type: 'button', title: name, 'aria-label': name }, symbol));
  button.addEventListener('mousedown', (event) => event.preventDefault()); // the text field keeps the focus
  button.addEventListener('click', () => {
    const before = field.value.slice(0, field.selectionStart);
    replaceText(field, /(^|\s)$/.test(before) ? inserted.trimStart() : inserted, field.selectionStart, field.selectionEnd);
    adjust();
  });
}

// ----- results -----

/** Reports the end of a command; false while it is still running. */
function finished(event: Reply): boolean {
  const messages: Partial<Record<Reply['type'], string>> = {
    done: '',
    stopped: 'Stopped.',
    timeout: 'The prover did not answer in time and was stopped. What is missing here is unknown.',
  };
  const message = event.type === 'error' ? `Something went wrong: ${event.message}.` : messages[event.type];
  if (message === undefined) return false;
  const busy = analysis.busy || prover.busy;
  if (message || (!busy && status.textContent === 'Working…')) status.textContent = message;
  stop.hidden = !busy;
  return true;
}

function announceWork(): void {
  stop.hidden = false;
  status.textContent = 'Working…';
}

const pen = document.createElement('canvas').getContext('2d');
const family = getComputedStyle(document.body).fontFamily;
const measure: Measure = (text, italic) => {
  if (!pen) return estimate(text, italic);
  pen.font = `${italic ? 'italic ' : ''}17px ${family}`;
  return pen.measureText(text).width;
};

/** The tree, with buttons to go through it line by line. */
function showTableau(t: Tableau, verdict: Verdict): void {
  const total = lastLine(t.root);
  let step = total;
  let rules = false;
  tableauArea.replaceChildren();
  if (t.status !== 'closed') add(tableauArea, h('p', {}, tableauSummary(t, verdict)));
  const view = add(tableauArea, h('div', { class: 'wide scroll', tabindex: 0, role: 'group', 'aria-label': 'Proof tree' }));
  const controls = add(tableauArea, h('p', { class: 'steps' }, 'Step through: '));
  const count = document.createElement('span');
  const draw = () => {
    const tree = toDom(tableauSvg(t.root, { step, rules, measure }), document) as SVGSVGElement;
    const [width, height] = [Number(tree.getAttribute('width')), Number(tree.getAttribute('height'))];
    // A little smaller if that saves scrolling, but never too small to read.
    const scale = Math.min(1, Math.max(0.75, tableauArea.clientWidth / width));
    tree.setAttribute('width', String(width * scale));
    tree.setAttribute('height', String(height * scale));
    const first = view.childElementCount === 0;
    const before = view.scrollLeft;
    view.replaceChildren(tree);
    const axis = Number(tree.querySelector('.formula')?.getAttribute('x')) * scale;
    view.scrollLeft = first ? axis - view.clientWidth / 2 : before;
    count.textContent = step < total ? `line ${step} of ${total} ` : '';
  };
  const button = (label: string, to: () => number) => {
    const b = add(controls, h('button', { type: 'button' }, label));
    b.addEventListener('click', () => {
      step = Math.min(total, Math.max(1, to()));
      draw();
    });
    controls.append(' ');
  };
  button('First line', () => 1);
  button('Previous', () => step - 1);
  button('Next', () => step + 1);
  button('Show all', () => total);
  controls.append(count);
  const naming = add(controls, h('label', {}, h('input', { type: 'checkbox' }), ' Name the rules'));
  naming.addEventListener('change', () => {
    rules = !rules;
    draw();
  });
  // Pointing at a line marks the lines it comes from.
  const cite = (from: string[]) => {
    for (const g of view.querySelectorAll('g[data-line]')) g.classList.toggle('cited', from.includes(g.getAttribute('data-line')!));
  };
  view.addEventListener('mouseover', (event) =>
    cite((event.target as Element).closest('g[data-from]')?.getAttribute('data-from')?.split(' ') ?? []));
  view.addEventListener('mouseleave', () => cite([]));
  if (t.status === 'closed' && t.universal && t.root) add(tableauArea, h('p', { class: 'note' }, tableauSummary(t, verdict)));
  add(tableauArea, tableauText(t));
  draw();
}

/** For arguments that are not valid the tree is drawn on request. */
function offerTableau(request: Context, verdict: Verdict): void {
  const label = verdict.status === 'invalid' ? 'Show the open tree' : 'Show the beginning of the tree';
  const button = add(add(tableauArea, h('p', {})), h('button', { type: 'button' }, label));
  button.addEventListener('click', () => {
    announceWork();
    prover.run('tableau', plain(request), (event) => {
      if (event.type === 'tableau') showTableau(event.tableau, verdict);
      finished(event);
    });
  });
}

/** Without the function, which a worker cannot receive. */
const plain = ({ href, ...request }: Context) => request;

function run(): void {
  analysis.stop();
  prover.stop();
  status.textContent = '';
  for (const area of [answerArea, tableauArea, furtherArea]) area.replaceChildren();
  const now = values();
  if (!now.argument.trim()) return;
  const hash = encodeHash(now);
  if (hash !== location.hash && hash !== encodeHash(decodeHash(location.hash) ?? DEFAULTS)) history.pushState(null, '', hash);
  const read = readForm(now);
  if (!read.ok) {
    const inSecond = read.source !== now.argument;
    add(answerArea, errorView(read.source, read.message, read.pos, inSecond ? ' of the second argument' : ''));
    const wrong = inSecond ? second : argument;
    if (inSecond) get<HTMLDetailsElement>('more').open = true;
    wrong.focus();
    wrong.setSelectionRange(read.pos, read.pos + (/[^\n]/.test(read.source[read.pos] ?? '') ? 1 : 0));
    return;
  }
  const request: Context = { ...read.request, href: (l) => encodeHash({ ...now, logic: l }) };
  document.title = `${showArgument(request.argument)} – proofcalc`;
  announceWork();

  let verdict: Verdict | null = null;
  const results: Results = {};
  const showAnswer = () => {
    if (verdict) answerArea.replaceChildren(toDom(answerView(verdict, request, results.satisfiability?.satisfiable === 'no'), document));
  };
  const showFurther = () => {
    if (!verdict) return;
    // What the reader has already opened stays open while more arrives.
    const name = (d: HTMLDetailsElement) => d.firstChild!.textContent;
    const open = new Set([...furtherArea.querySelectorAll('details')].filter((d) => d.open).map(name));
    const views = furtherView(results, verdict, request);
    furtherArea.replaceChildren();
    if (views.length > 0) add(furtherArea, h('h2', {}, 'Further analysis'));
    for (const view of views) add(furtherArea, view);
    for (const d of furtherArea.querySelectorAll('details')) d.open = open.has(name(d));
  };
  prover.run('answer', plain(request), (event) => {
    if (event.type === 'part' && event.part.part === 'validity') {
      verdict = event.part.data;
      showAnswer();
      showFurther();
    }
    if (event.type === 'tableau' && verdict) showTableau(event.tableau, verdict);
    if (finished(event) && event.type === 'done' && verdict && verdict.status !== 'valid') offerTableau(request, verdict);
  });
  analysis.run('analyze', plain(request), (event) => {
    if (event.type === 'part') {
      Object.assign(results, { [event.part.part]: event.part.data });
      // The same search may have had a little more time here.
      if (event.part.part === 'validity' && verdict?.status === 'unknown') verdict = event.part.data;
      if (event.part.part === 'validity' || event.part.part === 'satisfiability') showAnswer();
      showFurther();
    }
    finished(event);
  });
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  run();
});
for (const setting of [logic, mode, time]) {
  setting.addEventListener('change', () => { if (answerArea.childElementCount > 0) run(); });
}
stop.addEventListener('click', () => {
  analysis.stop();
  prover.stop();
});

// ----- examples and addresses -----

for (const { topic, examples } of GROUPS) {
  add(get('examples'), h('h3', {}, topic));
  const list = add(get('examples'), h('ul', {}));
  for (const { title, note, values: v } of examples) {
    const item = add(list, h('li', {}));
    const link = add(item, h('a', { href: encodeHash(v) }, title));
    add(item, h('div', {}, math(v.argument.replaceAll('\n', ', ').replace(', ∴', ' ⊨'))));
    add(item, h('div', { class: 'note' }, note));
    // Also works when the address already shows this example.
    link.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      fill(v);
      run();
      scrollTo(0, 0);
    });
  }
}

const restore = () => {
  fill(decodeHash(location.hash) ?? DEFAULTS);
  run();
};
addEventListener('hashchange', () => {
  restore();
  scrollTo(0, 0);
});
restore();
