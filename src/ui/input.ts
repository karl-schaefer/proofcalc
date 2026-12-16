/** The form's values: parsing them, sharing them as a URL, and examples. */
import { parseArgument } from '../syntax/parser.ts';
import { SyntaxProblem } from '../syntax/lexer.ts';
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

const example = (title: string, argument: string, extra: Partial<FormValues> = {}) =>
  ({ title, values: { ...DEFAULTS, argument, ...extra } });

export const EXAMPLES = [
  example('Modus ponens', 'p → q, p ⊨ q'),
  example('Affirming the consequent', 'p → q, q ⊨ p'),
  example('A redundant premise', 'p → q\nq → r\np → r\np\n∴ r'),
  example('All men are mortal', '∀x(Hx → Mx), Hs ⊨ Ms'),
  example('Quantifier order', '∀x ∃y Lxy ⊨ ∃y ∀x Lxy'),
  example('Identity in a modal context', 'a = b, □Fa ⊨ □Fb'),
  example('The Barcan formula', '∀x □Fx ⊨ □∀x Fx'),
  example('From possibly necessary to necessary (S5)', '◇□p ⊨ □p', { logic: 'S5' }),
  example('A modal collapse?', '□(p → □p), ◇p ⊨ □p', { logic: 'S5' }),
  example('Necessitation needs global premises', 'p ⊨ □p', { mode: 'global' }),
  example('Two arguments compared', '□(p → q), □p ⊨ □q', { second: '□(p → q), ◇p ⊨ ◇q' }),
];
