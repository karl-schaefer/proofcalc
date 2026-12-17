/** A few worked examples, each for another thing the calculator does. Checked by tests/examples.test.ts. */
import type { Setting } from '../features/analysis.ts';
import { DEFAULTS } from './input.ts';
import type { FormValues } from './input.ts';

export const EXAMPLE_GROUPS = ['First steps', 'All and some', 'Must and can'] as const;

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
  example('First steps', 'Rain', 'a valid argument',
    'p: it rains; q: the street is wet. If it rains, the street is wet. It rains. So the street is wet. This form is called modus ponens.',
    { argument: 'p → q\np\n∴ q' }, 'valid'),
  example('First steps', 'A common mistake', 'an invalid argument',
    'p: it rains; q: the street is wet. If it rains, the street is wet. The street is wet. So it rains? No, someone may have washed it. '
    + 'This is called affirming the consequent.',
    { argument: 'p → q\nq\n∴ p' }, 'invalid'),
  example('First steps', 'Socrates', 'a quantifier',
    'H: is human; M: is mortal; s: Socrates. All humans are mortal. Socrates is human. So Socrates is mortal.',
    { argument: '∀x(Hx → Mx)\nHs\n∴ Ms' }, 'valid'),
  example('Must and can', 'Ontological argument', 'weakest logic',
    'After Malcolm, Hartshorne and Plantinga; g: God exists. God’s existence is possible, and necessarily, if God exists, '
    + 'God exists necessarily. Usually stated in S5, but the weaker B is enough. (Gödel’s own proof quantifies over properties and '
    + 'cannot be written in first-order logic.)',
    { argument: '◇g\n□(g → □g)\n∴ □g', logic: 'S5' }, 'valid', [{ logic: 'B', domains: 'constant' }]),
  example('Must and can', 'Barcan formula', 'varying domains',
    'If everything is necessarily F, is it necessary that everything is F? Not if there could be things that do not actually exist. '
    + 'The formula needs domains that never grow along accessibility, its converse domains that never shrink.',
    { argument: '∀x□Fx ⊨ □∀xFx', second: '□∀xFx ⊨ ∀x□Fx', domains: 'varying' }, 'invalid', [{ logic: 'K', domains: 'shrinking' }]),
  example('Must and can', 'Chisholm’s paradox', 'contradictory premises',
    '□: it ought to be that; g: Jones goes to help his neighbours; t: he tells them he is coming. The four sentences seem consistent '
    + 'and independent, but in standard deontic logic (D) they contradict each other.',
    { argument: '□g\n□(g → t)\n¬g → □¬t\n¬g\n∴ ⊥', logic: 'D' }, 'valid', [{ logic: 'D', domains: 'constant' }]),
  example('All and some', 'Problem of evil', 'needed premises',
    'After Mackie, “Evil and Omnipotence” (1955). God is omnipotent (O) and wholly good (W); a good thing eliminates (L) every evil (E) it can '
    + 'eliminate (C); an omnipotent thing can eliminate anything; what is eliminated does not exist. So there is no evil. That God is also '
    + 'omniscient (K) plays no part.',
    { argument: 'Og\nWg\nKg\n∀x∀y((Wx ∧ Ey ∧ Cxy) → Lxy)\n∀x∀y(Ox → Cxy)\n∀y¬∃xLxy\n∴ ¬∃yEy' }, 'valid'),
  example('All and some', 'One and one is two', 'identity',
    'Exactly one F, exactly one G, and nothing is both: so exactly two things are F or G. The numbers are expressed by quantifiers and identity alone.',
    { argument: '∃x(Fx ∧ ∀y(Fy → y = x))\n∃x(Gx ∧ ∀y(Gy → y = x))\n¬∃x(Fx ∧ Gx)\n∴ ∃x∃y(x ≠ y ∧ ∀z((Fz ∨ Gz) ↔ (z = x ∨ z = y)))' }, 'valid'),
  example('All and some', 'Unique inverses', 'function symbols',
    'm is an associative operation with unit e. If b is a left inverse and c a right inverse of a, then b and c are the same.',
    { argument: '∀x∀y∀z m(x,m(y,z)) = m(m(x,y),z)\n∀x m(e,x) = x\n∀x m(x,e) = x\nm(b,a) = e\nm(a,c) = e\n∴ b = c' }, 'valid'),
  example('Must and can', 'Deduction theorem', 'global consequence',
    'If p is true at every world, so is □p. Yet p → □p is not a logical truth: for global consequence, an argument and its conditional can come apart.',
    { argument: 'p ⊨ □p', mode: 'global', second: '⊨ p → □p' }, 'valid', [{ logic: 'K', domains: 'constant' }]),
];
