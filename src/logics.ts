export type Condition = 'reflexive' | 'serial' | 'symmetric' | 'transitive' | 'euclidean';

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

/** What can be added to K: the axiom, its frame condition and what both say. */
export interface Axiom { letter: string; condition: Condition; formula: string; frame: string; says: string }

export const AXIOMS: Axiom[] = [
  { letter: 'D', condition: 'serial', formula: '□p → ◇p', frame: 'every world sees some world', says: 'what is necessary is possible' },
  { letter: 'T', condition: 'reflexive', formula: '□p → p', frame: 'every world sees itself', says: 'what is necessary is true' },
  { letter: 'B', condition: 'symmetric', formula: 'p → □◇p', frame: 'a world sees the worlds that see it', says: 'what is true is necessarily possible' },
  { letter: '4', condition: 'transitive', formula: '□p → □□p', frame: 'a world sees what the worlds it sees see', says: 'what is necessary is necessarily necessary' },
  { letter: '5', condition: 'euclidean', formula: '◇p → □◇p', frame: 'worlds seen from one world see each other', says: 'what is possible is necessarily possible' },
];

/** Frame conditions that together imply another one. */
const IMPLIES: [Condition[], Condition][] = [
  [['reflexive'], 'serial'],
  [['reflexive', 'euclidean'], 'symmetric'],
  [['symmetric', 'transitive'], 'euclidean'],
  [['symmetric', 'euclidean'], 'transitive'],
  [['serial', 'symmetric', 'transitive'], 'reflexive'],
];

const ordered = (set: Set<Condition>) => AXIOMS.map((a) => a.condition).filter((c) => set.has(c));

/** All conditions that follow from the given ones, in the order of AXIOMS. */
export function closure(conditions: Iterable<Condition>): Condition[] {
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
export function basis(conditions: Iterable<Condition>): Condition[] {
  const set = new Set(closure(conditions));
  for (const c of ['serial', 'symmetric', 'transitive', 'euclidean', 'reflexive'] as const) {
    if (set.delete(c) && !closure(set).includes(c)) set.add(c);
  }
  return ordered(set);
}

const CLASSIC: Record<string, string> = { '': 'K', D: 'D', DT: 'T', DTB: 'B', DT4: 'S4', DTB45: 'S5' };
const letters = (conditions: Condition[]) => conditions.map((c) => AXIOMS.find((a) => a.condition === c)!.letter).join('');

/** The usual name of the logic of these frames: S4, KD45, KB5. */
export function logicName(conditions: Iterable<Condition>): string {
  const all = closure(conditions);
  return CLASSIC[letters(all)] ?? `K${letters(all.filter((c) => c !== 'serial' || !all.includes('reflexive'))).replace('B45', 'B5')}`;
}

/** Every logic of some frame conditions, by name: the fifteen of the modal cube. */
const NAMED = new Map<string, Condition[]>();
for (let bits = 0; bits < 2 ** AXIOMS.length; bits++) {
  const conditions = closure(AXIOMS.filter((_, i) => bits & (1 << i)).map((a) => a.condition));
  NAMED.set(logicName(conditions), basis(conditions));
}

/** The fewest conditions of a logic named as logicName names it, as the prover takes them; undefined for other names. */
export const conditionsOf = (name: string): Condition[] | undefined => NAMED.get(name);

const USUAL: Record<string, string> = { D: ' Usual for obligation.', S4: ' Usual for knowledge.', KD45: ' Usual for belief.', S5: ' Usual for metaphysical necessity.' };

/** What a logic says about necessity, by the axioms given for it, for readers who do not think in terms of worlds. */
export function meaning(name: string, given = basis(conditionsOf(name) ?? [])): string {
  const axioms = ordered(new Set(given)).map((c) => AXIOMS.find((a) => a.condition === c)!);
  if (axioms.length === 0) return 'Assumes nothing about necessity, not even that what is necessary is true.';
  const said = axioms.map((a) => a.says).join('; ');
  return `${said[0].toUpperCase()}${said.slice(1)}.${USUAL[name] ?? ''}`;
}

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
