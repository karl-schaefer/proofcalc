/** Connects the page to the prover worker. */
import { Controller } from '../features/controller.ts';
import type { Event, WorkerLike } from '../features/controller.ts';
import type { Request, Tableau } from '../features/run.ts';
import type { LogicName } from '../logics.ts';
import { DEFAULTS, EXAMPLES, decodeHash, encodeHash, readForm } from './input.ts';
import type { FormValues } from './input.ts';
import { argumentView, errorView, partView, tableauSummary, tableauText } from './render.ts';
import { lastLine, tableauSvg } from './tableau-view.ts';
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
const results = get('results');
const tableauArea = get('tableau');

const makeWorker = () =>
  new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }) as unknown as WorkerLike;
const analysis = new Controller(makeWorker);
const prover = new Controller(makeWorker);

const add = (parent: HTMLElement, child: Child) => parent.appendChild(toDom(child, document)) as HTMLElement;

function values(): FormValues {
  return {
    argument: argument.value,
    second: second.value,
    logic: logic.value as LogicName,
    mode: mode.value as FormValues['mode'],
    seconds: Number(time.value),
  };
}

function fill(v: FormValues): void {
  argument.value = v.argument;
  second.value = v.second;
  if (v.second) get<HTMLDetailsElement>('compare').open = true;
  logic.value = v.logic;
  mode.value = v.mode;
  time.value = String(v.seconds);
}

/** Reports the end of a command; false while it is still running. */
function finished(event: Event, what: string): boolean {
  const messages: Partial<Record<Event['type'], string>> = {
    done: `${what} finished.`,
    stopped: 'Stopped.',
    timeout: 'The prover did not answer in time and was stopped. The missing results are unknown.',
  };
  const message = event.type === 'error' ? `Something went wrong: ${event.message}.` : messages[event.type];
  if (!message) return false;
  status.textContent = message;
  stop.disabled = !analysis.busy && !prover.busy;
  return true;
}

/** The tableau with buttons to step through it line by line. */
function showTableau(t: Tableau): void {
  const total = lastLine(t.root);
  let step = total;
  tableauArea.replaceChildren();
  add(tableauArea, h('p', {}, tableauSummary(t)));
  const controls = add(tableauArea, h('p', {}));
  const view = add(tableauArea, h('div', { class: 'scroll' }));
  const count = document.createElement('span');
  const draw = () => {
    view.replaceChildren(toDom(tableauSvg(t.root, step), document));
    count.textContent = `Line ${step} of ${total}`;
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
  add(tableauArea, tableauText(t));
  draw();
}

function askForTableau(request: Request): void {
  status.textContent = 'Building the tableau…';
  stop.disabled = false;
  prover.run('tableau', request, (event) => {
    if (event.type === 'tableau') showTableau(event.tableau);
    finished(event, 'Tableau');
  });
}

function run(): void {
  analysis.stop();
  prover.stop();
  results.replaceChildren();
  tableauArea.replaceChildren();
  const read = readForm(values());
  if (!read.ok) {
    status.textContent = '';
    add(results, errorView(read.source, read.message, read.pos));
    return;
  }
  const { request } = read;
  history.replaceState(null, '', encodeHash(values()));
  add(results, argumentView(request.argument));
  status.textContent = 'Working…';
  stop.disabled = false;
  analysis.run('analyze', request, (event) => {
    if (event.type === 'part') add(results, partView(event.part, request));
    if (finished(event, 'Analysis')) {
      const section = add(results, h('section', {}, h('h2', {}, 'Tableau')));
      const button = add(section, h('button', { type: 'button' }, 'Show the tableau'));
      button.addEventListener('click', () => askForTableau(request));
    }
  });
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  run();
});
form.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    form.requestSubmit();
  }
});
stop.addEventListener('click', () => {
  analysis.stop();
  prover.stop();
});

for (const { title, values: v } of EXAMPLES) {
  const item = add(get('examples'), h('li', {}, h('a', { href: encodeHash(v) }, title)));
  // Also works when the address already shows this example.
  item.addEventListener('click', (event) => {
    event.preventDefault();
    fill(v);
    run();
  });
}

const restore = () => {
  const shared = decodeHash(location.hash);
  if (!shared) return;
  fill(shared);
  run();
};
addEventListener('hashchange', restore);
fill(DEFAULTS);
restore();
