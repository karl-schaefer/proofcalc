/** The frame conditions of the modal cube. */
export type Condition = 'reflexive' | 'serial' | 'symmetric' | 'transitive' | 'euclidean';
/** All frame conditions that can be chosen. */
export type FrameCondition = Condition | 'convergent' | 'connected' | 'functional' | 'dense';

/** The conditions of the modal cube; the others are named after it (S4.2, K4.3, D + CD). */
const CUBE: FrameCondition[] = ['serial', 'reflexive', 'symmetric', 'transitive', 'euclidean'];

/** The seven logics the analysis compares. */
export type LogicName = 'K' | 'D' | 'T' | 'B' | 'K4' | 'S4' | 'S5';

export const LOGICS: Record<LogicName, Condition[]> = {
  K: [],
  D: ['serial'],
  T: ['reflexive'],
  B: ['reflexive', 'symmetric'],
  K4: ['transitive'],
  S4: ['reflexive', 'transitive'],
  S5: ['reflexive', 'euclidean'],
};

export const LOGIC_NAMES = Object.keys(LOGICS) as LogicName[];

/** What can be added to K: the axiom and its frame condition. */
export interface Axiom { letter: string; condition: FrameCondition; formula: string; frame: string }

export const AXIOMS: Axiom[] = [
  { letter: 'D', condition: 'serial', formula: '□p → ◇p', frame: 'every world sees some world' },
  { letter: 'T', condition: 'reflexive', formula: '□p → p', frame: 'every world sees itself' },
  { letter: 'B', condition: 'symmetric', formula: 'p → □◇p', frame: 'a world sees the worlds that see it' },
  { letter: '4', condition: 'transitive', formula: '□p → □□p', frame: 'a world sees what the worlds it sees see' },
  { letter: '5', condition: 'euclidean', formula: '◇p → □◇p', frame: 'worlds seen from one world see each other' },
  { letter: '.2', condition: 'convergent', formula: '◇□p → □◇p', frame: 'two worlds seen from one world both see some world' },
  { letter: '.3', condition: 'connected', formula: '□(p ∧ □p → q) ∨ □(q ∧ □q → p)', frame: 'weakly connected: of two worlds seen from one world, one sees the other or they are the same' },
  { letter: 'CD', condition: 'functional', formula: '◇p → □p', frame: 'every world sees at most one world' },
  { letter: 'C4', condition: 'dense', formula: '□□p → □p', frame: 'between a world and any world it sees lies a world' },
];

/** Frame conditions that together imply another one. */
const IMPLIES: [FrameCondition[], FrameCondition][] = [
  [['reflexive'], 'serial'],
  [['reflexive', 'euclidean'], 'symmetric'],
  [['symmetric', 'transitive'], 'euclidean'],
  [['symmetric', 'euclidean'], 'transitive'],
  [['serial', 'symmetric', 'transitive'], 'reflexive'],
  [['reflexive'], 'dense'],
  [['euclidean'], 'dense'],
  [['euclidean'], 'convergent'],
  [['symmetric'], 'convergent'],
  [['serial', 'functional'], 'convergent'],
  [['euclidean'], 'connected'],
  [['functional'], 'connected'],
  [['reflexive', 'connected'], 'convergent'],
  [['reflexive', 'functional'], 'symmetric'],
  [['reflexive', 'functional'], 'transitive'],
];

const ordered = (set: Set<FrameCondition>) => AXIOMS.map((a) => a.condition).filter((c) => set.has(c));

/** All conditions that follow from the given ones, in the order of AXIOMS. */
export function closure(conditions: Iterable<FrameCondition>): FrameCondition[] {
  const set = new Set(conditions);
  for (let grown = true; grown;) {
    grown = false;
    for (const [given, then] of IMPLIES) {
      if (!set.has(then) && given.every((c) => set.has(c))) grown = Boolean(set.add(then));
    }
  }
  return ordered(set);
}

/** The fewest conditions that give the same frames, as logicians name them: T and 5 for S5, not D, B, 4 and 5. */
export function basis(conditions: Iterable<FrameCondition>): FrameCondition[] {
  const set = new Set(closure(conditions));
  for (const c of ['convergent', 'dense', 'connected', 'serial', 'symmetric', 'transitive', 'euclidean', 'reflexive'] as const) {
    if (set.delete(c) && !closure(set).includes(c)) set.add(c);
  }
  return ordered(set);
}

const CLASSIC: Record<string, string> = { '': 'K', D: 'D', DT: 'T', DTB: 'B', DT4: 'S4', DTB45: 'S5' };
const letters = (conditions: FrameCondition[]) => conditions.map((c) => AXIOMS.find((a) => a.condition === c)!.letter).join('');

/** The usual name of the logic of these frames: S4, KD45, KB5, S4.3, K4.3, D + CD. */
export function logicName(conditions: Iterable<FrameCondition>): string {
  const all = closure(conditions);
  if (all.includes('reflexive') && all.includes('functional')) return 'Triv';
  const cube = all.filter((c) => CUBE.includes(c));
  const name = CLASSIC[letters(cube)] ?? `K${letters(cube.filter((c) => c !== 'serial' || !cube.includes('reflexive'))).replace('B45', 'B5')}`;
  const extra = basis(all).filter((c) => !CUBE.includes(c));
  const dots = extra.filter((c) => c === 'convergent' || c === 'connected');
  const more = extra.filter((c) => c === 'functional' || c === 'dense');
  return `${name}${letters(dots)}${more.map((c) => ` + ${letters([c])}`).join('')}`;
}

/** Every logic of some frame conditions, by name: the fifteen of the modal cube and their extensions. */
const NAMED = new Map<string, FrameCondition[]>();
for (let bits = 0; bits < 2 ** AXIOMS.length; bits++) {
  const conditions = closure(AXIOMS.filter((_, i) => bits & (1 << i)).map((a) => a.condition));
  const name = logicName(conditions);
  const known = NAMED.get(name);
  if (known && closure(known).join() !== conditions.join()) throw new Error(`two logics named ${name}`);
  NAMED.set(name, basis(conditions));
}

/** The fewest conditions of a logic named as logicName names it, as the prover takes them; undefined for other names. */
export const conditionsOf = (name: string): FrameCondition[] | undefined => NAMED.get(name);


/** The frame conditions of a logic in words, by those given for it: "reflexive and transitive". */
export function frames(name: string, given = basis(conditionsOf(name) ?? [])): string {
  const all = closure(conditionsOf(name) ?? []);
  if (all.length === 0) return 'no condition';
  if (all.includes('reflexive') && all.includes('symmetric') && all.includes('transitive')) return 'reflexive, symmetric and transitive';
  const words = ordered(new Set(given));
  return words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

/**
 * Which individuals exist at which worlds. 'growing': whatever exists at a world also
 * exists at the worlds it sees; 'shrinking': the converse. Names and functions may
 * stand for individuals that do not exist at a world, so only constant domains make
 * every name denote something the quantifiers range over.
 */
export type Domains = 'constant' | 'growing' | 'shrinking' | 'varying';

export const DOMAINS: Record<Domains, string> = {
  constant: 'the same individuals exist at every world',
  growing: 'what exists at a world exists at all worlds it sees',
  shrinking: 'what exists at a world exists at all worlds that see it',
  varying: 'each world has its own individuals',
};

export const DOMAIN_NAMES = Object.keys(DOMAINS) as Domains[];
