/** A few worked examples, each for another thing the calculator does. Checked by tests/examples.test.ts. */
import type { Setting } from '../features/analysis.ts';
import { DEFAULTS } from './input.ts';
import type { FormValues } from './input.ts';

export const EXAMPLE_GROUPS = ['First-order', 'Free', 'Modal', 'Intuitionistic', 'Paraconsistent'] as const;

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
  example('First-order', 'Drinker paradox', 'nested quantifiers',
    'Smullyan: there is someone such that, if they drink, everyone drinks. Valid because the domain is not empty.',
    { argument: '⊨ ∃x(Dx → ∀y Dy)' }, 'valid'),
  example('Free', 'Pegasus', 'free logic',
    'Existential generalization fails for empty names: p (Pegasus) may denote what does not exist (E!).',
    { argument: 'Wp ⊨ ∃x Wx', domains: 'varying' }, 'invalid'),
  example('Free', 'Round square', 'existence predicate',
    'Against Meinong: if nothing is both round and square, the round square c does not exist.',
    { argument: '¬∃x(Rx ∧ Sx)\nRc ∧ Sc\n¬E!c', domains: 'varying' }, 'valid'),
  example('Free', 'Necessary existence', 'free modal logic',
    'Socrates exists, so necessarily exists? Only if domains grow along R; with varying domains he is contingent.',
    { argument: 'E!s ⊨ □E!s', domains: 'varying' }, 'invalid', [{ logic: 'K', domains: 'growing' }]),
  example('Free', 'Necessitism', 'quantified modal logic',
    'Williamson: necessarily everything is necessarily something. Valid with constant or growing domains, not where things can cease to exist.',
    { argument: '⊨ □∀x□∃y y = x', domains: 'varying' }, 'invalid', [{ logic: 'K', domains: 'growing' }]),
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
  example('Modal', 'Diodorean necessity', 'S4.2',
    'Diodorus: necessary is what is true now and always will be. Prior found its logic to be S4.2, whose axiom .2 is ◇□p → □◇p.',
    { argument: '◇□p ⊨ □◇p', logic: 'S4.2' }, 'valid', [{ logic: 'B', domains: 'constant' }]),
  example('Intuitionistic', 'Excluded middle', 'Kripke countermodel',
    'Brouwer: p ∨ ¬p is not a law; at the root neither p nor ¬p is established, as p may be later. Its double negation ¬¬(p ∨ ¬p) is valid.',
    { argument: '⊨ p ∨ ¬p', base: 'intuitionistic' }, 'invalid'),
  example('Intuitionistic', 'Constant domains', 'growing domains',
    'The axiom CD fails when new individuals appear at later states; with constant domains it holds.',
    { argument: '∀x(Fx ∨ p) ⊨ ∀x Fx ∨ p', base: 'intuitionistic', domains: 'growing' }, 'invalid'),
  example('Paraconsistent', 'Explosion', 'LP',
    'Priest’s Logic of Paradox: a contradiction p, ¬p need not make everything true; p may be both true and false.',
    { argument: 'p\n¬p\nq', base: 'LP' }, 'invalid'),
  example('Paraconsistent', 'Russell’s paradox', 'inconsistent, not trivial',
    'Naive comprehension for y = {x : x ∉ x} (M: is a member of). Classically it entails ⊥; in LP the Russell set is and is not a member of itself.',
    { argument: '∃y∀x(Mxy ↔ ¬Mxx) ⊨ ⊥', base: 'LP' }, 'invalid'),
];
