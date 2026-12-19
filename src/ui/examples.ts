/** A few worked examples, each for another thing the calculator does. Checked by tests/examples.test.ts. */
import type { Setting } from '../features/analysis.ts';
import { DEFAULTS } from './input.ts';
import type { FormValues } from './input.ts';

export const EXAMPLE_GROUPS = ['First-order', 'Free', 'Modal', 'Intuitionistic', 'Many-valued'] as const;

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
  example('First-order', 'Argument from doubt', 'Leibniz’s law',
    'Descartes, Meditations II and VI: I can doubt that my body b exists (D), not that I (i) exist, so I am not my body. Valid by the indiscernibility of identicals, which fails where “can be doubted” is intensional (the masked-man fallacy).',
    { argument: 'Db\n¬Di\ni ≠ b' }, 'valid'),
  example('First-order', 'Definite descriptions', 'proof by equations',
    'Russell, “On Denoting” (1905): the king of France is bald, as ∃x(Kx ∧ ∀y(Ky → y = x) ∧ Bx); if l is a king of France, l is bald. The proof closes with l = a.',
    { argument: '∃x(Kx ∧ ∀y(Ky → y = x) ∧ Bx)\nKl\nBl' }, 'valid'),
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
  example('Free', 'To be is to be a value', 'existence as identity',
    'Quine, “On What There Is” (1948): to exist is to be the value of a variable. In free logic E!p and ∃x x = p coincide, so if Pegasus (p) does not exist, nothing is Pegasus.',
    { argument: '¬E!p ⊨ ¬∃x x = p', domains: 'varying' }, 'valid'),
  example('Free', 'Necessary existence', 'free modal logic',
    'Socrates exists, so necessarily exists? Only if domains grow along R; with varying domains he is contingent.',
    { argument: 'E!s ⊨ □E!s', domains: 'varying' }, 'invalid', [{ logic: 'K', domains: 'growing' }]),
  example('Free', 'Necessitism', 'quantified modal logic',
    'Williamson: necessarily everything is necessarily something. Valid with constant or growing domains, not where things can cease to exist.',
    { argument: '⊨ □∀x□∃y y = x', domains: 'varying' }, 'invalid', [{ logic: 'K', domains: 'growing' }]),
  example('Free', 'Serious actualism', 'predication implies existence',
    'Plantinga: nothing has a property in a world where it does not exist. So if Socrates (s) might not have existed, he might not have been human (H).',
    { argument: '◇¬E!s ⊨ ◇¬Hs', domains: 'varying', serious: true }, 'valid', [{ logic: 'K', domains: 'varying' }]),
  example('Free', 'Empty worlds', 'empty domains',
    'Kripke (1963) lets a world have nothing in it; then even “necessarily something exists” fails, though it holds wherever domains must be nonempty.',
    { argument: '⊨ □∃x x = x', domains: 'varying', empty: true }, 'invalid', [{ logic: 'K', domains: 'constant' }]),
  example('Modal', 'Ontological argument', 'weakest logic',
    'Malcolm, Hartshorne, Plantinga; g: God exists. Usually stated in S5; B suffices.',
    { argument: '◇g\n□(g → □g)\n□g', logic: 'S5' }, 'valid', [{ logic: 'B', domains: 'constant' }]),
  example('Modal', 'Barcan formula', 'varying domains',
    'Barcan (1946); Kripke (1963) refuted it with varying domains. BF needs D(v) ⊆ D(w) whenever wRv (shrinking domains); its converse needs D(w) ⊆ D(v) (growing domains).',
    { argument: '∀x□Fx ⊨ □∀xFx', domains: 'varying' }, 'invalid', [{ logic: 'K', domains: 'shrinking' }]),
  example('Modal', 'Necessity of identity', 'rigid names',
    'Barcan Marcus (1947), Kripke, “Identity and Necessity” (1971): with names that denote the same thing at every world, a true identity such as Hesperus = Phosphorus holds necessarily, already in K.',
    { argument: 'h = p ⊨ □h = p' }, 'valid', [{ logic: 'K', domains: 'constant' }]),
  example('Modal', 'Strict implication', 'Lewis’s ⥽',
    'C. I. Lewis (1912, 1932) read “implies” as A ⥽ B, □(A → B), to avoid the paradoxes of material implication; yet an impossible p still strictly implies every q.',
    { argument: '¬◇p ⊨ p ⥽ q' }, 'valid', [{ logic: 'K', domains: 'constant' }]),
  example('Modal', 'Chisholm’s paradox', 'unsatisfiable premises',
    'Standard deontic logic (D), □ read as obligation; g: Jones helps his neighbours, t: he tells them he is coming.',
    { argument: '□g\n□(g → t)\n¬g → □¬t\n¬g\n⊥', logic: 'D' }, 'valid', [{ logic: 'D', domains: 'constant' }]),
  example('Modal', 'Sea battle', 'invalid in every logic',
    'Aristotle, De Interpretatione 9: necessarily, p or not p; it does not follow that p is necessary or ¬p is. Invalid even in S5.',
    { argument: '□(p ∨ ¬p) ⊨ □p ∨ □¬p', logic: 'S5' }, 'invalid', []),
  example('Modal', 'Diodorean necessity', 'S4.3',
    'Diodorus: necessary is what is true now and always will be. Prior conjectured S4, but ◇□p → □◇p holds (Geach); with linear time the logic is S4.3 (Dummett and Lemmon 1959, Bull 1965).',
    { argument: '◇□p ⊨ □◇p', logic: 'S4.3' }, 'valid', [{ logic: 'B', domains: 'constant' }]),
  example('Modal', 'Contingent a priori', 'actuality @',
    'Evans, Davies and Humberstone: “if p, then actually p” and its converse are valid, true at the actual world of every model, yet not necessary: at another world p may fail although actually p.',
    { argument: '⊨ □(@p → p)', logic: 'S5' }, 'invalid', []),
  example('Intuitionistic', 'Excluded middle', 'Kripke countermodel',
    'Brouwer: p ∨ ¬p is not a law; at the root neither p nor ¬p is established, as p may be later. Its double negation ¬¬(p ∨ ¬p) is valid.',
    { argument: '⊨ p ∨ ¬p', base: 'intuitionistic' }, 'invalid'),
  example('Intuitionistic', 'Constant domains', 'growing domains',
    'The axiom CD fails when new individuals appear at later states; with constant domains it holds.',
    { argument: '∀x(Fx ∨ p) ⊨ ∀x Fx ∨ p', base: 'intuitionistic', domains: 'growing' }, 'invalid'),
  example('Intuitionistic', 'Modal duality', 'IK',
    'Intuitionistic modal logic (Fischer Servi, Simpson): that p is not necessary does not make ¬p possible, so □ and ◇ are not each other’s duals.',
    { argument: '¬□p ⊨ ◇¬p', base: 'intuitionistic' }, 'invalid'),
  example('Many-valued', 'Borderline case', 'K3',
    'Vagueness as a truth-value gap: if h is a borderline case of baldness, “h is bald or not bald” is neither true nor false in Kleene’s K3.',
    { argument: '⊨ Bh ∨ ¬Bh', base: 'K3' }, 'invalid'),
  example('Many-valued', 'Explosion', 'LP',
    'Priest’s Logic of Paradox: a contradiction p, ¬p need not make everything true; p may be both true and false.',
    { argument: 'p\n¬p\nq', base: 'LP' }, 'invalid'),
  example('Many-valued', 'Gentle explosion', 'consistency ∘',
    'Logics of formal inconsistency (da Costa; Carnielli and Marcos): ∘p says that p is consistent. Over LP this is LFI1: a contradiction explodes only where consistency is assumed. Over K3, ∘ says that p is determined.',
    { argument: '∘p\np\n¬p\nq', base: 'LP' }, 'valid'),
  example('Many-valued', 'Russell’s paradox', 'inconsistent, not trivial',
    'Naive comprehension for y = {x : x ∉ x} (M: is a member of). Classically it entails ⊥; in LP the Russell set is and is not a member of itself.',
    { argument: '∃y∀x(Mxy ↔ ¬Mxx) ⊨ ⊥', base: 'LP' }, 'invalid'),
  example('Many-valued', 'Future contingents', 'Ł3',
    'Łukasiewicz (1920), against Aristotle’s fatalist: “there will be a sea battle tomorrow” (s) is indeterminate today, so s ∨ ¬s is not true. Unlike in K3, s → s still is: A → B is true when A is no truer than B.',
    { argument: 's → s ⊨ s ∨ ¬s', base: 'Ł3' }, 'invalid'),
  example('Many-valued', 'Meaningless conjunct', 'PWK',
    'Halldén (1949): a sentence with a meaningless part is meaningless, and in his logic of nonsense what is not false may be asserted. So if q is meaningless, p ∧ q holds though p is false: simplification fails.',
    { argument: 'p ∧ q ⊨ p', base: 'PWK' }, 'invalid'),
  example('Many-valued', 'Irrelevance', 'FDE',
    'A contradiction entails a tautology in K3 (the premise is never true) and in LP (the conclusion always is), but not in FDE, the logic of first-degree relevant entailment.',
    { argument: 'p ∧ ¬p ⊨ q ∨ ¬q', base: 'FDE' }, 'invalid'),
];
