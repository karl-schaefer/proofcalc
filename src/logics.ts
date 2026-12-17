export type Condition = 'reflexive' | 'serial' | 'symmetric' | 'transitive' | 'euclidean';

export const CONDITIONS: Condition[] = ['reflexive', 'serial', 'symmetric', 'transitive', 'euclidean'];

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

export const LOGIC_NAMES = Object.keys(LOGICS) as LogicName[];
