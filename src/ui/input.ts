/** The form's values: parsing them, sharing them as a URL, and typing symbols. */
import { parseArgument } from '../syntax/parser.ts';
import { SyntaxProblem, tokenize } from '../syntax/lexer.ts';
import type { TokenType } from '../syntax/lexer.ts';
import { LOGICS } from '../logics.ts';
import type { LogicName } from '../logics.ts';
import type { Request } from '../features/run.ts';

export interface FormValues {
  argument: string;
  second: string;
  logic: LogicName;
  mode: 'local' | 'global';
  seconds: number;
}

export const DEFAULTS: FormValues = { argument: '', second: '', logic: 'K', mode: 'local', seconds: 5 };
export const TIME_LIMITS = [2, 5, 20];

export type Read =
  | { ok: true; request: Request }
  | { ok: false; source: string; message: string; pos: number };

export function readForm(values: FormValues): Read {
  const arity = new Map<string, number>(); // shared, so that both arguments agree
  let source = values.argument;
  try {
    const argument = parseArgument(source, arity);
    source = values.second;
    const second = source.trim() ? parseArgument(source, arity) : undefined;
    return {
      ok: true,
      request: { argument, second, logic: values.logic, global: values.mode === 'global', ms: values.seconds * 1000 },
    };
  } catch (e) {
    if (!(e instanceof SyntaxProblem)) throw e;
    return { ok: false, source, message: e.message, pos: e.pos };
  }
}

export function encodeHash(v: FormValues): string {
  const params = new URLSearchParams({ a: v.argument });
  if (v.second.trim()) params.set('b', v.second);
  if (v.logic !== DEFAULTS.logic) params.set('l', v.logic);
  if (v.mode !== DEFAULTS.mode) params.set('c', v.mode);
  if (v.seconds !== DEFAULTS.seconds) params.set('t', String(v.seconds));
  return '#' + params.toString();
}

export function decodeHash(hash: string): FormValues | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const argument = params.get('a');
  if (argument === null) return null;
  const logic = params.get('l') ?? '';
  const seconds = Number(params.get('t'));
  return {
    argument,
    second: params.get('b') ?? '',
    logic: Object.hasOwn(LOGICS, logic) ? (logic as LogicName) : DEFAULTS.logic,
    mode: params.get('c') === 'global' ? 'global' : 'local',
    seconds: TIME_LIMITS.includes(seconds) ? seconds : DEFAULTS.seconds,
  };
}

const SYMBOLS: Partial<Record<TokenType, string>> = {
  not: '¬', and: '∧', or: '∨', imp: '→', iff: '↔', box: '□', dia: '◇', all: '∀', ex: '∃',
  top: '⊤', bot: '⊥', neq: '≠', turnstile: '⊨',
};
const PREFIX: TokenType[] = ['not', 'box', 'dia', 'all', 'ex'];

/**
 * Replaces ASCII and LaTeX spellings by symbols while the reader types. A spelling
 * that ends at the cursor and may still grow, such as "-" into "->", is left alone.
 */
export function prettify(source: string, cursor: number): { text: string; cursor: number } {
  let tokens;
  try {
    tokens = tokenize(source);
  } catch (e) {
    if (e instanceof SyntaxProblem) return { text: source, cursor }; // for example after "<" or "\for"
    throw e;
  }
  let text = '';
  let at = 0;
  let moved = cursor;
  for (const { type, text: spelled, pos } of tokens) {
    const symbol = SYMBOLS[type];
    let end = pos + spelled.length;
    if (!symbol || !/^[ -~]+$/.test(spelled)) continue;
    if (end === cursor && /^[-|!&]$|[A-Za-z]$/.test(spelled)) continue;
    // "all x" and "\forall x" become "∀x".
    if (PREFIX.includes(type) && /[A-Za-z]$/.test(spelled) && source[end] === ' ') end++;
    text += source.slice(at, pos) + symbol;
    if (cursor >= end) moved += symbol.length - (end - pos);
    else if (cursor > pos) moved = text.length;
    at = end;
  }
  return { text: text + source.slice(at), cursor: moved };
}

/** Whether the text contains a modal operator; null if it cannot be read yet. */
export function mentionsModality(source: string): boolean | null {
  try {
    return tokenize(source).some((t) => t.type === 'box' || t.type === 'dia');
  } catch {
    return null;
  }
}
