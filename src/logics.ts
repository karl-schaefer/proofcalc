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

export const LOGIC_NAMES = Object.keys(LOGICS) as LogicName[];
