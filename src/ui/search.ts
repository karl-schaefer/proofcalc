/** Runs one browser analysis and renders its streamed results. */
import { Controller } from '../features/controller.ts';
import type { Event as Reply, WorkerLike } from '../features/controller.ts';
import type { Results } from '../features/run.ts';
import type { Context } from './render.ts';
import { get, showPart } from './results.ts';

const BUSY_AFTER = 300; // quicker answers need no "Working…"
const stop = get<HTMLButtonElement>('stop');
const status = get('status');
const results = get('results');

const prover = new Controller(() =>
  new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }) as unknown as WorkerLike);
prover.warm();

let patience = 0;
stop.addEventListener('click', () => prover.stop());

function finished(reply?: Exclude<Reply, { type: 'part' }>): void {
  clearTimeout(patience);
  stop.hidden = true;
  status.textContent = {
    done: '',
    stopped: 'Stopped. What is missing is unknown.',
    timeout: 'The prover did not answer in time and was stopped. What is missing is unknown.',
    error: `Something went wrong: ${reply?.type === 'error' ? reply.message : ''}.`,
  }[reply?.type ?? 'done'];
}

export function resetSearch(): void {
  prover.stop();
  finished();
}

export function runSearch(context: Context, onVerdict: () => void, retry: (seconds: number) => void): void {
  const { href: _href, ...request } = context;
  const found: Results = {};
  /** What is on the page must not pass for the answer to another question. */
  const fadeOld = () => results.classList.toggle('stale', !found.validity);
  patience = setTimeout(() => {
    stop.hidden = false;
    status.textContent = 'Working…';
    fadeOld();
  }, BUSY_AFTER);

  prover.run(request, (reply) => {
    if (reply.type !== 'part') {
      finished(reply);
      fadeOld();
      return;
    }
    Object.assign(found, reply.part);
    if (reply.part.validity) {
      results.classList.remove('stale');
      onVerdict();
    }
    showPart(reply.part, found, context, retry);
  });
}
