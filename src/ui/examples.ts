/** A few worked examples, each for another thing the calculator does. Checked by tests/examples.test.ts. */
import type { LogicName } from '../logics.ts';
import { DEFAULTS } from './input.ts';
import type { FormValues } from './input.ts';

export interface Example {
  title: string;
  /** What it shows about the calculator. */
  shows: string;
  /** Why it matters. */
  note: string;
  values: FormValues;
  expected: 'valid' | 'invalid';
  /** The weakest of the seven logics in which it is valid; empty if there is none. */
  weakest?: LogicName[];
}

const example = (
  title: string, shows: string, note: string, values: Partial<FormValues>, expected: Example['expected'], weakest?: LogicName[],
): Example => ({ title, shows, note, values: { ...DEFAULTS, ...values }, expected, weakest });

export const EXAMPLES: Example[] = [
  example('A Gödelian ontological argument', 'Quantified modal proof, weakest logic',
    'Godlike beings would exist necessarily, and one is possible. The last step of such proofs is said to need S5; B is enough.',
    { argument: '□∀x(Gx → □∃y Gy), ◇∃x Gx ⊨ □∃x Gx', logic: 'S5' }, 'valid', ['B']),
  example('De dicto and de re', 'Countermodel with worlds, comparison with the converse',
    'Necessarily someone wins, but no one is such that they must win. The converse holds.',
    { argument: '□∃xWx ⊨ ∃x□Wx', logic: 'S5', second: '∃x□Wx ⊨ □∃xWx' }, 'invalid', []),
  example('Chisholm’s paradox', 'Contradictory premises',
    'You ought to help; you ought to say so if you help, and not if you do not; you do not help. This sounds consistent, but not in deontic logic.',
    { argument: '□h, □(h → t), ¬h → □¬t, ¬h ⊨ ⊥', logic: 'D' }, 'valid', ['D']),
  example('A reduction law', 'Two weakest logics',
    'It holds in all transitive frames and, for another reason, in all reflexive and symmetric ones.',
    { argument: '□◇□◇p ⊨ □◇p', logic: 'S4' }, 'valid', ['B', 'K4']),
  example('The problem of evil', 'Which premises are needed',
    'A powerful and benevolent being prevents every evil; what is prevented does not happen; some evil happens; '
    + 'God is powerful; God causes all that happens. One premise is idle.',
    { argument: '∀x((Px ∧ Bx) → ∀y(Ey → Rxy))\n∀x∀y(Rxy → ¬Hy)\n∃y(Ey ∧ Hy)\nPg\n∀y(Hy → Cgy)\n∴ ¬Bg' }, 'valid'),
  example('One and one is two', 'Identity, a longer proof',
    'Exactly one F, exactly one G and nothing that is both: exactly two things that are F or G. No numbers needed.',
    { argument: '∃x(Fx ∧ ∀y(Fy → y = x)), ∃x(Gx ∧ ∀y(Gy → y = x)), ¬∃x(Fx ∧ Gx) ⊨ ∃x∃y(x ≠ y ∧ ∀z((Fz ∨ Gz) ↔ (z = x ∨ z = y)))' }, 'valid'),
  example('Inverses are unique', 'Function symbols',
    'In a monoid with unit e, a left inverse b and a right inverse c of the same element are identical.',
    { argument: '∀x∀y∀z m(x,m(y,z)) = m(m(x,y),z)\n∀x m(e,x) = x\n∀x m(x,e) = x\nm(b,a) = e\nm(a,c) = e\n∴ b = c' }, 'valid'),
  example('The deduction theorem fails', 'Global consequence',
    'If p is true at every world, so is □p. But the conditional p → □p is not a logical truth.',
    { argument: 'p ⊨ □p', mode: 'global', second: '⊨ p → □p' }, 'valid', ['K']),
];
