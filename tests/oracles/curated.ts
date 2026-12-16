/**
 * Hand-picked first-order and first-order modal arguments with known answers.
 * 'valid': must be proved. 'invalid': a finite countermodel exists and the
 * prover must find one. 'not-valid': invalid, but the tableau may not terminate,
 * so unknown is acceptable.
 */
import type { LogicName } from '../../src/logics.ts';

export interface Case {
  argument: string;
  expect: 'valid' | 'invalid' | 'not-valid';
  logic?: LogicName;
  global?: boolean;
}

const valid = (argument: string, logic?: LogicName, global?: boolean): Case => ({ argument, expect: 'valid', logic, global });
const invalid = (argument: string, logic?: LogicName, global?: boolean): Case => ({ argument, expect: 'invalid', logic, global });
const open = (argument: string, logic?: LogicName): Case => ({ argument, expect: 'not-valid', logic });

/** Quantifiers without identity or function symbols. */
export const QUANTIFIERS: Case[] = [
  valid('∀x(Fx → Gx), Fa ⊨ Ga'),
  valid('∀x(Fx → Gx), ∀x(Gx → Hx) ⊨ ∀x(Fx → Hx)'),
  valid('∀x Fx ⊨ ∃x Fx'),
  valid('∃x ∀y Rxy ⊨ ∀y ∃x Rxy'),
  valid('⊨ ∃x(Dx → ∀y Dy)'),
  valid('¬∀x Fx ⊨ ∃x ¬Fx'),
  valid('¬∃x Fx ⊨ ∀x ¬Fx'),
  valid('∀x(Fx ∧ Gx) ⊨ ∀x Fx ∧ ∀x Gx'),
  valid('∃x(Fx ∨ Gx) ⊨ ∃x Fx ∨ ∃x Gx'),
  valid('∀x(p → Fx) ⊨ p → ∀x Fx'),
  valid('∀x(Fx → p), ∃x Fx ⊨ p'),
  valid('⊨ ¬∃x ∀y(Ryx ↔ ¬Ryy)'),
  valid('∀x ∀y(Rxy → Ryx), Rab ⊨ Rba'),
  valid('∀x ∀y ∀z((Rxy ∧ Ryz) → Rxz), Rab, Rbc ⊨ Rac'),
  valid('∀x ¬Rxx, ∀x ∀y ∀z((Rxy ∧ Ryz) → Rxz) ⊨ ∀x ∀y(Rxy → ¬Ryx)'),
  valid('∃x(Fx ∧ ∀y(Gy → Rxy)), ∀x(Fx → ∀y(Hy → ¬Rxy)) ⊨ ∀x(Gx → ¬Hx)'),
  invalid('∃x Fx ⊨ ∀x Fx'),
  invalid('∀x(Fx → Gx), Ga ⊨ Fa'),
  invalid('∃x Fx, ∃x Gx ⊨ ∃x(Fx ∧ Gx)'),
  invalid('∀x(Fx ∨ Gx) ⊨ ∀x Fx ∨ ∀x Gx'),
  invalid('Fa ⊨ Fb'),
  invalid('∀x(Fx → Gx) ⊨ ∃x Fx'),
  invalid('⊨ ∀x ∀y(Rxy → Ryx)'),
  invalid('∀x Rxx ⊨ ∀x ∀y Rxy'),
  invalid('Rab, Rbc ⊨ Rac'),
  open('∀x ∃y Rxy ⊨ ∃y ∀x Rxy'),
  open('∀x ∃y Rxy ⊨ ∃x Rxx'),
];

export const IDENTITY: Case[] = [
  valid('⊨ a = a'),
  valid('a = b ⊨ b = a'),
  valid('a = b, b = c ⊨ a = c'),
  valid('a = b, Fa ⊨ Fb'),
  valid('Fa, ¬Fb ⊨ a ≠ b'),
  valid('⊨ ∀x ∃y x = y'),
  valid('∀x x = a, Fa ⊨ ∀x Fx'),
  valid('∃x(Fx ∧ ∀y(Fy → y = x)), Fa, Fb ⊨ a = b'),
  valid('⊨ f(a) = f(a)'),
  valid('a = b ⊨ f(a) = f(b)'),
  valid('f(a) = a ⊨ f(f(f(a))) = a'),
  valid('f(f(f(a))) = a, f(f(f(f(f(a))))) = a ⊨ f(a) = a'),
  valid('∀x Fx ⊨ F(f(a))'),
  valid('∀x R(x,f(x)) ⊨ ∃y R(a,y)'),
  valid('g(a,b) = c, a = b ⊨ g(b,a) = c'),
  invalid('⊨ a = b'),
  invalid('⊨ ∀x ∀y x = y'),
  invalid('f(a) = f(b) ⊨ a = b'),
  invalid('a ≠ b ⊨ f(a) ≠ f(b)'),
  invalid('Fa, a ≠ b ⊨ ¬Fb'),
  invalid('f(f(a)) = a ⊨ f(a) = a'),
];

export const MODAL: Case[] = [
  // Constant domains: the Barcan formula and its converse.
  valid('⊨ ∀x □Fx → □∀x Fx'),
  valid('⊨ □∀x Fx → ∀x □Fx'),
  valid('⊨ ◇∃x Fx → ∃x ◇Fx'),
  valid('⊨ ∃x ◇Fx → ◇∃x Fx'),
  valid('⊨ ∃x □Fx → □∃x Fx'),
  invalid('⊨ □∃x Fx → ∃x □Fx'),
  invalid('⊨ ∀x ◇Fx → ◇∀x Fx'),
  // Rigid terms: necessity of identity and of distinctness.
  valid('a = b ⊨ □a = b'),
  valid('a ≠ b ⊨ □a ≠ b'),
  valid('◇a = b ⊨ a = b'),
  invalid('□Fa ⊨ Fa'),
  valid('□Fa ⊨ Fa', 'T'),
  valid('□∀x Fx ⊨ □Fa'),
  valid('∀x □(Fx → Gx), □Fa ⊨ □Ga'),
  invalid('□Fa ∨ □Ga ⊨ Fa ∨ Ga'),
  invalid('□(Fa ∨ Ga) ⊨ □Fa ∨ □Ga'),
  valid('◇□∀x Fx ⊨ ∀x Fx', 'S5'),
  valid('∀x □Fx ⊨ □□Fa', 'S4'),
  invalid('◇Fa ⊨ □◇Fa', 'T'),
  valid('◇Fa ⊨ □◇Fa', 'S5'),
  // Global consequence.
  valid('Fa ⊨ □Fa', 'K', true),
  invalid('Fa ⊨ □Fa', 'K'),
  invalid('∃x Fx ⊨ ∀x Fx', 'K', true),
];
