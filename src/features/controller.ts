/** Runs analyses in a worker and kills it if it stays silent too long. */
import type { Command, Reply } from './protocol.ts';

export interface WorkerLike {
  postMessage(command: Command): void;
  terminate(): void;
  onmessage: ((event: { data: Reply }) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

export type Event = Reply | { type: 'timeout'; id: number } | { type: 'stopped'; id: number };

export class Controller {
  #make: () => WorkerLike;
  #worker: WorkerLike | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #current: { id: number; listen: (event: Event) => void } | null = null;
  #ids = 0;
  /** Replaceable for tests; by default allows for both passes of a query. */
  watchdog: (ms: number) => number = (ms) => 3 * ms + 5000;

  constructor(make: () => WorkerLike) {
    this.#make = make;
  }

  /** Loads the worker before it is needed. */
  warm(): void {
    this.#worker ??= this.#make();
  }

  run(request: Command['request'], listen: (event: Event) => void): void {
    this.stop();
    const id = ++this.#ids;
    this.#current = { id, listen };
    const worker = (this.#worker ??= this.#make());
    const arm = () => {
      if (this.#timer) clearTimeout(this.#timer);
      this.#timer = setTimeout(() => this.#abort('timeout'), this.watchdog(request.ms));
    };
    worker.onmessage = ({ data }) => {
      if (data.id !== id || this.#current?.id !== id) return;
      arm();
      if (data.type === 'done' || data.type === 'error') this.#finish();
      listen(data);
    };
    worker.onerror = () => {
      if (this.#current?.id !== id) return;
      this.#kill();
      this.#finish();
      listen({ type: 'error', id, message: 'the prover stopped unexpectedly' });
    };
    arm();
    worker.postMessage({ id, request });
  }

  stop(): void {
    this.#abort('stopped');
  }

  get busy(): boolean {
    return this.#current !== null;
  }

  #abort(why: 'timeout' | 'stopped'): void {
    const current = this.#current;
    if (!current) return;
    this.#kill();
    this.#finish();
    current.listen({ type: why, id: current.id });
  }

  #kill(): void {
    this.#worker?.terminate();
    this.#worker = null;
  }

  #finish(): void {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
    this.#current = null;
  }
}
