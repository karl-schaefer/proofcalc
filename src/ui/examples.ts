/** A few worked examples, each for another thing the calculator does. Checked by tests/examples.test.ts. */
import type { Setting } from '../features/analysis.ts';
import { DEFAULTS } from './input.ts';
import type { FormValues } from './input.ts';

export const EXAMPLE_GROUPS = ['First-order', 'Free', 'Modal'] as const;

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
  example('First-order', 'Problem of evil', 'needed premises',
    'Mackie, “Evil and Omnipotence” (1955). O: omnipotent, W: wholly good, K: omniscient, E: evil, C: can eliminate, L: eliminates. Kg is idle.',
    { argument: 'Og\nWg\nKg\n∀x∀y((Wx ∧ Ey ∧ Cxy) → Lxy)\n∀x∀y(Ox → Cxy)\n∀y¬∃xLxy\n¬∃yEy' }, 'valid'),
  example('First-order', 'One and one is two', 'identity',
    'Numerical quantifiers by identity: exactly one F, exactly one G, none both ⊨ exactly two things are F or G.',
    { argument: '∃x(Fx ∧ ∀y(Fy → y = x))\n∃x(Gx ∧ ∀y(Gy → y = x))\n¬∃x(Fx ∧ Gx)\n∃x∃y(x ≠ y ∧ ∀z((Fz ∨ Gz) ↔ (z = x ∨ z = y)))' }, 'valid'),
  example('First-order', 'Unique inverses', 'function symbols',
    'A monoid (m, e): a left inverse b and a right inverse c of a coincide.',
    { argument: '∀x∀y∀z m(x,m(y,z)) = m(m(x,y),z)\n∀x m(e,x) = x\n∀x m(x,e) = x\nm(b,a) = e\nm(a,c) = e\nb = c' }, 'valid'),
  example('First-order', 'Involutions', 'function countermodel',
    'A function that undoes itself need not have a fixed point: f swaps two individuals.',
    { argument: '∀x f(f(x)) = x ⊨ ∃x f(x) = x' }, 'invalid'),
  example('Free', 'Pegasus', 'free logic',
    'Existential generalization fails for empty names: p (Pegasus) may denote what does not exist (E!).',
    { argument: 'Wp ⊨ ∃x Wx', domains: 'varying' }, 'invalid'),
  example('Free', 'Round square', 'existence predicate',
    'Against Meinong: if nothing is both round and square, the round square c does not exist.',
    { argument: '¬∃x(Rx ∧ Sx)\nRc ∧ Sc\n¬E!c', domains: 'varying' }, 'valid'),
  example('Free', 'Necessary existence', 'free modal logic',
    'Socrates exists, so necessarily exists? Only if domains grow along R; with varying domains he is contingent.',
    { argument: 'E!s ⊨ □E!s', domains: 'varying' }, 'invalid', [{ logic: 'K', domains: 'growing' }]),
  example('Modal', 'Ontological argument', 'weakest logic',
    'Malcolm, Hartshorne, Plantinga; g: God exists. Usually stated in S5; B suffices.',
    { argument: '◇g\n□(g → □g)\n□g', logic: 'S5' }, 'valid', [{ logic: 'B', domains: 'constant' }]),
  example('Modal', 'Barcan formula', 'varying domains',
    'BF needs D(v) ⊆ D(w) whenever wRv (shrinking domains); its converse needs D(w) ⊆ D(v) (growing domains).',
    { argument: '∀x□Fx ⊨ □∀xFx', domains: 'varying' }, 'invalid', [{ logic: 'K', domains: 'shrinking' }]),
  example('Modal', 'Chisholm’s paradox', 'unsatisfiable premises',
    'Standard deontic logic (D), □ read as obligation; g: Jones helps his neighbours, t: he tells them he is coming.',
    { argument: '□g\n□(g → t)\n¬g → □¬t\n¬g\n⊥', logic: 'D' }, 'valid', [{ logic: 'D', domains: 'constant' }]),
  example('Modal', 'Sea battle', 'invalid in every logic',
    'Aristotle, De Interpretatione 9: necessarily, p or not p; it does not follow that p is necessary or ¬p is. Invalid even in S5.',
    { argument: '□(p ∨ ¬p) ⊨ □p ∨ □¬p', logic: 'S5' }, 'invalid', []),
];
