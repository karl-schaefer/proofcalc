/** The form's values: parsing them, sharing them as a URL, and typing symbols. */
import { parseArgument } from '../syntax/parser.ts';
import { SyntaxProblem, tokenize } from '../syntax/lexer.ts';
import type { TokenType } from '../syntax/lexer.ts';
import { conditionsOf, DOMAINS } from '../logics.ts';
import type { Domains } from '../logics.ts';
import type { Request } from '../features/run.ts';
import { BASES } from '../features/base.ts';
import type { Base } from '../features/base.ts';

export interface FormValues {
  argument: string;
  /** By its usual name: K, KD45, S5. */
  logic: string;
  domains: Domains;
  /** Without constant domains: a world may have an empty domain. */
  empty: boolean;
  /** Without constant domains: predicates are true only of what exists. */
  serious: boolean;
  mode: 'local' | 'global';
  base: Base;
  seconds: number;
}

export const DEFAULTS: FormValues = { argument: '', logic: 'K', domains: 'constant', empty: false, serious: false, mode: 'local', base: 'classical', seconds: 5 };
export const TIME_LIMITS = [2, 5, 20];

export type Read =
  | { ok: true; request: Request }
  | { ok: false; source: string; message: string; pos: number; prose: boolean };

const SPELLED = /^(not|and|or|implies|strictly|consistent|iff|box|dia|diamond|all|forall|exists|some|top|bot|therefore|so|same|other|must|can|actually)$/i;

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
  const source = values.argument;
  if (isProse(source)) return { ok: false, source, message: 'these are ordinary words', pos: 0, prose: true };
  try {
    const argument = parseArgument(source);
    return {
      ok: true,
      request: { argument, logic: values.logic, domains: values.domains, empty: values.empty, serious: values.serious, global: values.mode === 'global', base: values.base, ms: values.seconds * 1000 },
    };
  } catch (e) {
    if (!(e instanceof SyntaxProblem)) throw e;
    return { ok: false, source, message: e.message, pos: e.pos, prose: hasWords(source) };
  }
}

export function encodeHash(v: FormValues): string {
  const params = new URLSearchParams({ a: v.argument });
  if (v.logic !== DEFAULTS.logic) params.set('l', v.logic);
  if (v.domains !== DEFAULTS.domains) params.set('d', v.domains);
  if (v.empty) params.set('e', '1');
  if (v.serious) params.set('s', '1');
  if (v.mode !== DEFAULTS.mode) params.set('c', v.mode);
  if (v.base !== DEFAULTS.base) params.set('b', v.base);
  if (v.seconds !== DEFAULTS.seconds) params.set('t', String(v.seconds));
  return '#' + params.toString();
}

const baseOf = (name: string): Base => (Object.hasOwn(BASES, name) ? (name as Base) : DEFAULTS.base);

export function decodeHash(hash: string): FormValues | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const argument = params.get('a');
  if (argument === null) return null;
  const logic = params.get('l') ?? '';
  const domains = params.get('d') ?? '';
  const seconds = Number(params.get('t'));
  return {
    argument,
    logic: conditionsOf(logic) ? logic : DEFAULTS.logic,
    domains: Object.hasOwn(DOMAINS, domains) ? (domains as Domains) : DEFAULTS.domains,
    empty: params.get('e') === '1',
    serious: params.get('s') === '1',
    mode: params.get('c') === 'global' ? 'global' : 'local',
    base: baseOf(params.get('b') ?? (params.get('v') === 'LP' ? 'LP' : '')), // v=LP: addresses of the first LP version
    seconds: TIME_LIMITS.includes(seconds) ? seconds : DEFAULTS.seconds,
  };
}

const SYMBOLS: Partial<Record<TokenType, string>> = {
  not: '¬', and: '∧', or: '∨', imp: '→', strict: '⥽', circ: '∘', iff: '↔', box: '□', dia: '◇', act: '@', all: '∀', ex: '∃',
  top: '⊤', bot: '⊥', eq: '=', neq: '≠', turnstile: '⊨',
};
const PREFIX: TokenType[] = ['not', 'circ', 'box', 'dia', 'act', 'all', 'ex'];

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

export interface Operators {
  modal: boolean;
  quantified: boolean;
  /** @, which is read at the actual world. */
  actual: boolean;
}

/**
 * Which settings matter: the logic with modal operators, the domains with quantifiers or E!;
 * null if the text cannot be read yet.
 */
export function operators(source: string): Operators | null {
  try {
    const tokens = tokenize(source);
    const types = new Set(tokens.map((t) => t.type));
    return {
      modal: types.has('box') || types.has('dia') || types.has('strict'),
      quantified: types.has('all') || types.has('ex') || tokens.some((t) => t.text === 'E!'),
      actual: types.has('act'),
    };
  } catch {
    return null;
  }
}
