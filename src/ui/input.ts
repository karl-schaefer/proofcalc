/** The form's values: parsing them, sharing them as a URL, and typing symbols. */
import { parseArgument } from '../syntax/parser.ts';
import { SyntaxProblem, tokenize } from '../syntax/lexer.ts';
import type { TokenType } from '../syntax/lexer.ts';
import { conditionsOf, DOMAINS } from '../logics.ts';
import type { Domains } from '../logics.ts';
import type { Request } from '../features/run.ts';

export interface FormValues {
  argument: string;
  second: string;
  /** By its usual name: K, KD45, S5. */
  logic: string;
  domains: Domains;
  mode: 'local' | 'global';
  seconds: number;
}

export const DEFAULTS: FormValues = { argument: '', second: '', logic: 'K', domains: 'constant', mode: 'local', seconds: 5 };
export const TIME_LIMITS = [2, 5, 20];

export type Read =
  | { ok: true; request: Request }
  | { ok: false; source: string; message: string; pos: number; prose: boolean };

const SPELLED = /^(not|and|or|implies|iff|box|dia|diamond|all|forall|exists|some|top|bot|therefore|so|same|other|must|can)$/i;

/**
 * Whether the text is ordinary English. It has to be noticed before parsing, because
 * "Socrates is human" would pass for the predicate S with many arguments.
 */
export function isProse(source: string): boolean {
  const text = source.replace(/[#%].*|\\[A-Za-z]+/g, ' ');
  return /[A-Za-z]{2,} +exists\b/.test(text) || [...text.matchAll(/(?=\b([A-Za-z]{2,})['’]?[a-z]* +([A-Za-z]{2,})\b)/g)]
    .some(([, a, b]) => !SPELLED.test(a) && !SPELLED.test(b));
}

/** Words where letters should be, as in "rain → wet". */
const hasWords = (source: string) => [...source.matchAll(/(?<![\\A-Za-z])[a-z]{2,}/g)].some(([word]) => !SPELLED.test(word));

export function readForm(values: FormValues): Read {
  const arity = new Map<string, number>(); // shared, so that both arguments agree
  let source = values.argument;
  for (const text of [values.argument, values.second]) {
    if (isProse(text)) return { ok: false, source: text, message: 'these are ordinary words', pos: 0, prose: true };
  }
  try {
    const argument = parseArgument(source, arity);
    source = values.second;
    const second = source.trim() ? parseArgument(source, arity) : undefined;
    return {
      ok: true,
      request: { argument, second, logic: values.logic, domains: values.domains, global: values.mode === 'global', ms: values.seconds * 1000 },
    };
  } catch (e) {
    if (!(e instanceof SyntaxProblem)) throw e;
    return { ok: false, source, message: e.message, pos: e.pos, prose: hasWords(source) };
  }
}

export function encodeHash(v: FormValues): string {
  const params = new URLSearchParams({ a: v.argument });
  if (v.second.trim()) params.set('b', v.second);
  if (v.logic !== DEFAULTS.logic) params.set('l', v.logic);
  if (v.domains !== DEFAULTS.domains) params.set('d', v.domains);
  if (v.mode !== DEFAULTS.mode) params.set('c', v.mode);
  if (v.seconds !== DEFAULTS.seconds) params.set('t', String(v.seconds));
  return '#' + params.toString();
}

export function decodeHash(hash: string): FormValues | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const argument = params.get('a');
  if (argument === null) return null;
  const logic = params.get('l') ?? '';
  const domains = params.get('d') ?? '';
  const seconds = Number(params.get('t'));
  return {
    argument,
    second: params.get('b') ?? '',
    logic: conditionsOf(logic) ? logic : DEFAULTS.logic,
    domains: Object.hasOwn(DOMAINS, domains) ? (domains as Domains) : DEFAULTS.domains,
    mode: params.get('c') === 'global' ? 'global' : 'local',
    seconds: TIME_LIMITS.includes(seconds) ? seconds : DEFAULTS.seconds,
  };
}

const SYMBOLS: Partial<Record<TokenType, string>> = {
  not: '¬', and: '∧', or: '∨', imp: '→', iff: '↔', box: '□', dia: '◇', all: '∀', ex: '∃',
  top: '⊤', bot: '⊥', eq: '=', neq: '≠', turnstile: '⊨',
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

/** Whether the text contains modal operators and quantifiers; null if it cannot be read yet. */
export function operators(source: string): { modal: boolean; quantified: boolean } | null {
  try {
    const types = new Set(tokenize(source).map((t) => t.type));
    return { modal: types.has('box') || types.has('dia'), quantified: types.has('all') || types.has('ex') };
  } catch {
    return null;
  }
}
