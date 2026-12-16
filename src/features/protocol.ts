/** Messages between the page and the prover worker. */
import { analyze, tableau } from './run.ts';
import type { Part, Request, Tableau } from './run.ts';

export interface Command {
  type: 'analyze' | 'tableau';
  id: number;
  request: Request;
}

export type Reply =
  | { type: 'part'; id: number; part: Part }
  | { type: 'tableau'; id: number; tableau: Tableau }
  | { type: 'done'; id: number }
  | { type: 'error'; id: number; message: string };

export function handle({ type, id, request }: Command, post: (reply: Reply) => void): void {
  try {
    if (type === 'analyze') analyze(request, (part) => post({ type: 'part', id, part }));
    else post({ type: 'tableau', id, tableau: tableau(request) });
    post({ type: 'done', id });
  } catch (e) {
    post({ type: 'error', id, message: (e as Error).message });
  }
}
