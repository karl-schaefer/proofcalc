/** Messages between the page and the prover's worker. */
import { analyze } from './run.ts';
import type { Request, Results } from './run.ts';

export interface Command { id: number; request: Request }

export type Reply =
  | { type: 'part'; id: number; part: Results }
  | { type: 'done'; id: number }
  | { type: 'error'; id: number; message: string };

export function handle({ id, request }: Command, post: (reply: Reply) => void): void {
  try {
    analyze(request, (part) => post({ type: 'part', id, part }));
    post({ type: 'done', id });
  } catch (e) {
    post({ type: 'error', id, message: (e as Error).message });
  }
}
