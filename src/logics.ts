export type Condition = 'reflexive' | 'serial' | 'symmetric' | 'transitive' | 'euclidean';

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

/** The accessibility relation of each logic, for readers. */
export const FRAMES: Record<LogicName, string> = {
  K: 'any accessibility relation',
  D: 'serial: every world sees some world',
  T: 'reflexive: every world sees itself',
  B: 'reflexive and symmetric',
  K4: 'transitive',
  S4: 'reflexive and transitive',
  S5: 'every world sees every world',
};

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

export const LOGIC_NAMES = Object.keys(LOGICS) as LogicName[];
