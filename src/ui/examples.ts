/** Worked examples. Every verdict below is checked by tests/examples.test.ts. */
import { DEFAULTS } from './input.ts';
import type { FormValues } from './input.ts';
import type { LogicName } from '../logics.ts';

export interface Example {
  title: string;
  /** Why it matters, in one sentence. */
  note: string;
  values: FormValues;
  expected: 'valid' | 'invalid' | 'unknown';
  /** The weakest of the seven logics in which it is valid; empty if there is none. */
  weakest?: LogicName[];
}
export interface Group { topic: string; examples: Example[] }

type Extra = Partial<Pick<FormValues, 'logic' | 'mode' | 'second'>> & Pick<Example, 'weakest'>;
const example = (
  expected: Example['expected'], title: string, argument: string, note: string, { weakest, ...values }: Extra = {},
): Example => ({ title, note, expected, weakest, values: { ...DEFAULTS, argument, ...values } });
const valid = example.bind(null, 'valid');
const invalid = example.bind(null, 'invalid');
const unknown = example.bind(null, 'unknown');

export const GROUPS: Group[] = [
  { topic: 'Ontological arguments', examples: [
    valid('The modal ontological argument', '□(g → □g), ◇g ⊨ □g',
      'In the style of Hartshorne: if God’s existence could not be contingent, its mere possibility makes it necessary. Symmetric accessibility is enough; S5 is not needed.',
      { logic: 'B', weakest: ['B'] }),
    valid('From possibly necessary to necessary', '◇□g ⊨ □g',
      'The step in Plantinga’s version, where maximal greatness is necessary by definition. This one does need S5.',
      { logic: 'S5', weakest: ['S5'] }),
    valid('The reverse ontological argument', '□(g → □g), ◇¬g ⊨ ¬g',
      'The same conditional, with the possibility that there is no God, gives the opposite result, and already in T.',
      { logic: 'T', weakest: ['T'] }),
    valid('Both possibilities together', '□(g → □g), ◇g, ◇¬g ⊨ □g',
      'The two possibility premises contradict each other given the first, so anything at all follows.',
      { logic: 'S5', weakest: ['B'] }),
    valid('The last step of a Gödel-style proof', '□∀x(Gx → □∃y Gy), ◇∃x Gx ⊨ □∃x Gx',
      'Gödel’s axioms serve to establish the two premises; this is how the conclusion is then drawn.',
      { logic: 'S5', weakest: ['B'] }),
    valid('Modal collapse', '□g, p → □(g → p) ⊨ p → □p',
      'In the style of Sobel’s objection to Gödel: if a necessary God entails every truth, every truth is necessary.',
      { weakest: ['K'] }),
  ] },
  { topic: 'Fate and freedom', examples: [
    invalid('Foreknowledge and fatalism', '□(k → p), k ⊨ □p',
      'The necessity of the consequence is not the necessity of the consequent. If the past knowledge k is itself necessary (second argument), p is too.',
      { logic: 'S5', weakest: [], second: '□(k → p), □k ⊨ □p' }),
    valid('An argument for incompatibilism', '□h, □l, □((h ∧ l) → p) ⊨ □p',
      'In the style of van Inwagen: read □ as “no one has a choice about”. The history h and the laws l settle every act p; the form is valid, so the dispute is about the premises.',
      { weakest: ['K'] }),
  ] },
  { topic: 'Quantifiers and modality', examples: [
    valid('The Barcan formulas', '∀x□Fx ⊨ □∀xFx',
      'Valid because every world here has the same individuals. With varying domains it would say that nothing new could have existed, and its converse (second argument) that nothing could have failed to exist.',
      { weakest: ['K'], second: '□∀xFx ⊨ ∀x□Fx' }),
    valid('The Buridan formula', '◇∀xFx ⊨ ∀x◇Fx',
      'If all could be F together, each could be. The converse (second argument) fails: each ticket may win, but not all.',
      { weakest: ['K'], second: '∀x◇Fx ⊨ ◇∀xFx' }),
    invalid('De dicto and de re', '□∃xWx ⊨ ∃x□Wx',
      'Necessarily someone wins the game, but no one is such that they must win. The converse (second argument) is valid.',
      { logic: 'S5', weakest: [], second: '∃x□Wx ⊨ □∃xWx' }),
    invalid('The number of planets', '∃x(Nx ∧ □Gx) ⊨ □∃x(Nx ∧ Gx)',
      'After Quine: eight, which numbers the planets, is necessarily greater than seven, yet there might have been seven planets or fewer.',
      { logic: 'S5', weakest: [] }),
    invalid('The two Barbaras', '□∀x(Bx → Ax), ∀x(Cx → Bx) ⊨ ∀x(Cx → □Ax)',
      'Aristotle accepts a necessary conclusion from a necessary major premise. It follows if the necessity is read de re (second argument), not de dicto.',
      { logic: 'S5', weakest: [], second: '∀x(Bx → □Ax), ∀x(Cx → Bx) ⊨ ∀x(Cx → □Ax)' }),
    valid('The necessity of identity', '⊨ ∀x∀y(x = y → □(x = y))',
      'Proved by Ruth Barcan Marcus and made famous by Kripke: there are no contingent identities between things.',
      { weakest: ['K'] }),
    valid('The necessity of distinctness', '⊨ ∀x∀y(x ≠ y → □(x ≠ y))',
      'Axiomatic systems need symmetry to derive this; here it holds even in K, because = is one and the same relation at every world.',
      { weakest: ['K'] }),
  ] },
  { topic: 'Principles of modal logic', examples: [
    valid('The Geach formula', '◇□p ⊨ □◇p',
      'It corresponds to convergent accessibility, and so also holds in every symmetric frame.', { logic: 'S5', weakest: ['B'] }),
    valid('Two weakest logics', '□◇□◇p ⊨ □◇p',
      'A reduction law for transitive frames that, for another reason, also holds in B. Neither logic contains the other, so there is no single weakest one.',
      { logic: 'S4', weakest: ['B', 'K4'] }),
    invalid('Linearity (.3)', '⊨ □(□p → q) ∨ □(□q → p)',
      'It says that of any two accessible worlds one sees the other. S4 allows time to branch, so it fails there.',
      { logic: 'S4', weakest: ['S5'] }),
    invalid('The McKinsey formula', '□◇p ⊨ ◇□p',
      'What always recurs need not ever settle. The formula corresponds to no first-order condition on frames and fails even in S5.',
      { logic: 'S5', weakest: [] }),
    invalid('Löb’s formula', '□(□p → p) ⊨ □p',
      'The principle of provability logic. A single world that sees itself refutes it, so it conflicts with reading □ as truth-entailing.',
      { logic: 'K4', weakest: [] }),
    valid('Necessitation as a rule', 'p ⊨ □p',
      'From p as an assumption about one world nothing follows about others; from p as a theorem, true at all worlds, □p does. Switch to local consequence to see the difference.',
      { mode: 'global', weakest: ['K'] }),
  ] },
  { topic: 'Knowledge, belief and obligation', examples: [
    valid('An unknowable truth', '⊨ ¬□(p ∧ ¬□p)',
      'The lemma behind the Church–Fitch paradox: no one can know that p is true and unknown. It needs only that knowledge is of truths.',
      { logic: 'T', weakest: ['T'] }),
    invalid('Knowing that one knows', '□p ⊨ □□p',
      'The KK principle, defended by Hintikka and attacked by Williamson, amounts to transitive accessibility.',
      { logic: 'T', weakest: ['K4'] }),
    valid('A Gettier case', '□f, ¬f, b ⊨ □(f ∨ b) ∧ (f ∨ b)',
      'Read □ as “is justified in believing”. From a false belief in f one gets a justified true belief in f ∨ b that is true by luck. In T, where □ is factive, the premises are inconsistent.',
      { logic: 'D', weakest: ['K'] }),
    valid('Chisholm’s paradox', '□h, □(h → t), ¬h → □¬t, ¬h ⊨ ⊥',
      'You ought to help; if you help you ought to say so; if you do not help you ought not to say so; you do not help. Intuitively consistent, yet contradictory in D.',
      { logic: 'D', weakest: ['D'] }),
  ] },
  { topic: 'Paradoxes and puzzles of quantification', examples: [
    valid('Russell’s paradox', '⊨ ¬∃y∀x(Exy ↔ ¬Exx)',
      'No set contains exactly the sets that are not members of themselves; the proof uses nothing about sets.'),
    valid('The barber', '∃x(Bx ∧ ∀y(Vy → (Sxy ↔ ¬Syy))) ⊨ ∃x(Bx ∧ ¬Vx)',
      'A barber who shaves exactly those villagers who do not shave themselves is no paradox, only someone from outside the village.'),
    valid('The drinker paradox', '⊨ ∃x(Dx → ∀yDy)',
      'Smullyan’s example: in every pub there is someone such that, if they drink, everyone drinks. Note that the domain is not empty.'),
    valid('Andrews’s challenge', '⊨ (∃x∀y(Px ↔ Py) ↔ (∃xQx ↔ ∀yQy)) ↔ (∃x∀y(Qx ↔ Qy) ↔ (∃xPx ↔ ∀yPy))',
      'Number 34 of Pelletier’s problems for theorem provers, easy to state and laborious to prove.'),
    invalid('A first cause?', '∀x∃y Cyx ⊨ ∃y∀x Cyx',
      'That everything has a cause does not give one cause of everything: the quantifier shift fallacy.'),
    unknown('An endless regress', '∀x∃y Pxy, ∀x∀y∀z((Pxy ∧ Pyz) → Pxz) ⊨ ∃x Pxx',
      'If everything is preceded by something and precedence is transitive, must something precede itself? No, but only infinite models show it, and these the calculator cannot find; it says so.'),
  ] },
  { topic: 'Identity, number and description', examples: [
    valid('One and one is two', '∃x(Fx ∧ ∀y(Fy → y = x)), ∃x(Gx ∧ ∀y(Gy → y = x)), ¬∃x(Fx ∧ Gx) ⊨ ∃x∃y(x ≠ y ∧ ∀z((Fz ∨ Gz) ↔ (z = x ∨ z = y)))',
      'Numerical statements need no numbers, only quantifiers and identity: one F and one G, none of them both, make two things.'),
    invalid('The present king of France', '¬∃x((Kx ∧ ∀y(Ky → y = x)) ∧ Bx) ⊨ ∃x((Kx ∧ ∀y(Ky → y = x)) ∧ ¬Bx)',
      'On Russell’s analysis “The king is not bald” is ambiguous: denying that there is a bald king does not give a king who is not bald.'),
    valid('Undoing a function', '∀x f(f(x)) = x ⊨ ∀x∀y(f(x) = f(y) → x = y)',
      'Leibniz’s law with function symbols: an operation that undoes itself, such as negation, never maps two things to one.'),
  ] },
  { topic: 'Premises under examination', examples: [
    valid('The problem of evil', 'g → o\ng → k\ng → b\n(o ∧ (k ∧ b)) → ¬e\ne\ng ∨ e\n∴ ¬g',
      'In the style of Mackie: an omnipotent, omniscient and good God would leave no evil. One premise is idle; every other one is an exit for the theist.'),
    valid('Cogito', 'd → t, t → e, d, t ⊨ e',
      'I doubt, so I think, so I am; or simply: I think, so I am. Two different sets of premises suffice.'),
    invalid('Darapti', '∀x(Mx → Px), ∀x(Mx → Sx) ⊨ ∃x(Sx ∧ Px)',
      'A syllogism Aristotle counts as valid. It needs the assumption that there are Ms, which the second argument adds.',
      { second: '∀x(Mx → Px), ∀x(Mx → Sx), ∃xMx ⊨ ∃x(Sx ∧ Px)' }),
  ] },
];

export const EXAMPLES: Example[] = GROUPS.flatMap((g) => g.examples);
