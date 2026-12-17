/** A few worked examples, each for another thing the calculator does. Checked by tests/examples.test.ts. */
import type { Setting } from '../features/analysis.ts';
import { DEFAULTS } from './input.ts';
import type { FormValues } from './input.ts';

export const EXAMPLE_GROUPS = ['Modal', 'First-order'] as const;

export interface Example {
  title: string;
  group: (typeof EXAMPLE_GROUPS)[number];
  /** What it shows about the calculator. */
  shows: string;
  /** Shown with the result. */
  note: string;
  values: FormValues;
  expected: 'valid' | 'invalid';
  /** The weakest settings in which it is valid. */
  weakest?: Setting[];
}

const example = (
  group: Example['group'], title: string, shows: string, note: string, values: Partial<FormValues>, expected: Example['expected'], weakest?: Setting[],
): Example => ({ group, title, shows, note, values: { ...DEFAULTS, ...values }, expected, weakest });

export const EXAMPLES: Example[] = [
  example('Modal', 'Ontological argument', 'weakest logic',
    'After Malcolm, Hartshorne and Plantinga; g: God exists. God’s existence is possible, and necessarily, if God exists, '
    + 'God exists necessarily. Usually stated in S5, but the weaker B is enough. (Gödel’s own proof quantifies over properties and '
    + 'cannot be written in first-order logic.)',
    { argument: '◇g\n□(g → □g)\n∴ □g', logic: 'S5' }, 'valid', [{ logic: 'B', domains: 'constant' }]),
  example('Modal', 'Barcan formula', 'varying domains',
    'If everything is necessarily F, is it necessary that everything is F? Not if there could be things that do not actually exist. '
    + 'The formula needs domains that never grow along accessibility, its converse domains that never shrink.',
    { argument: '∀x□Fx ⊨ □∀xFx', second: '□∀xFx ⊨ ∀x□Fx', domains: 'varying' }, 'invalid', [{ logic: 'K', domains: 'shrinking' }]),
  example('Modal', 'Chisholm’s paradox', 'contradictory premises',
    '□: it ought to be that; g: Jones goes to help his neighbours; t: he tells them he is coming. The four sentences seem consistent '
    + 'and independent, but in standard deontic logic (D) they contradict each other.',
    { argument: '□g\n□(g → t)\n¬g → □¬t\n¬g\n∴ ⊥', logic: 'D' }, 'valid', [{ logic: 'D', domains: 'constant' }]),
  example('Modal', 'Reduction law', 'two weakest logics',
    'A law of S4 that holds in all transitive frames and, for another reason, in all reflexive and symmetric ones.',
    { argument: '□◇□◇p ⊨ □◇p', logic: 'S4' }, 'valid', [{ logic: 'B', domains: 'constant' }, { logic: 'K4', domains: 'constant' }]),
  example('First-order', 'Problem of evil', 'needed premises',
    'After Mackie, “Evil and Omnipotence” (1955). God is omnipotent (O) and wholly good (W); a good thing eliminates (L) every evil (E) it can '
    + 'eliminate (C); an omnipotent thing can eliminate anything; what is eliminated does not exist. So there is no evil. That God is also '
    + 'omniscient (K) plays no part.',
    { argument: 'Og\nWg\nKg\n∀x∀y((Wx ∧ Ey ∧ Cxy) → Lxy)\n∀x∀y(Ox → Cxy)\n∀y¬∃xLxy\n∴ ¬∃yEy' }, 'valid'),
  example('First-order', 'One and one is two', 'identity',
    'Exactly one F, exactly one G, and nothing is both: so exactly two things are F or G. The numbers are expressed by quantifiers and identity alone.',
    { argument: '∃x(Fx ∧ ∀y(Fy → y = x))\n∃x(Gx ∧ ∀y(Gy → y = x))\n¬∃x(Fx ∧ Gx)\n∴ ∃x∃y(x ≠ y ∧ ∀z((Fz ∨ Gz) ↔ (z = x ∨ z = y)))' }, 'valid'),
  example('First-order', 'Unique inverses', 'function symbols',
    'm is an associative operation with unit e. If b is a left inverse and c a right inverse of a, then b and c are the same.',
    { argument: '∀x∀y∀z m(x,m(y,z)) = m(m(x,y),z)\n∀x m(e,x) = x\n∀x m(x,e) = x\nm(b,a) = e\nm(a,c) = e\n∴ b = c' }, 'valid'),
  example('Modal', 'Deduction theorem', 'global consequence',
    'If p is true at every world, so is □p. Yet p → □p is not a logical truth: for global consequence, an argument and its conditional can come apart.',
    { argument: 'p ⊨ □p', mode: 'global', second: '⊨ p → □p' }, 'valid', [{ logic: 'K', domains: 'constant' }]),
];
