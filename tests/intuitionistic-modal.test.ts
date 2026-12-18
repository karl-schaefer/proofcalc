/**
 * Intuitionistic modal logic checked by its own semantics, not by the translation: birelational
 * models with persistent atoms and the conditions F1 and F2. Countermodels are evaluated
 * directly; valid verdicts are compared with every model of up to two states; proofs of the
 * translation are read by the independent proof checker.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, classical, tableau } from '../src/features/run.ts';
import type { Request, Results } from '../src/features/run.ts';
import type { Formula } from '../src/syntax/ast.ts';
import { parseArgument } from '../src/syntax/parser.ts';
import { showArgument } from '../src/syntax/print.ts';
import type { Model } from '../src/model/model.ts';
import { randomFormula, rng } from './oracles/random.ts';
import { checkProof } from './proof-check.ts';

const verdict = (request: Request): Results => {
  const found: Results = {};
  analyze({ ...request, base: 'intuitionistic' }, (part) => Object.assign(found, part));
  return found;
};

interface Frame { states: number; le: (a: number, b: number) => boolean; r: (a: number, b: number) => boolean; p: (name: string, w: number) => boolean }

function forces(f: Formula, m: Frame, w: number): boolean {
  const all = Array.from({ length: m.states }, (_, i) => i);
  const later = all.filter((v) => m.le(w, v));
  switch (f.k) {
    case 'atom': return m.p(f.name, w);
    case 'top': return true;
    case 'bot': case 'eq': return false;
    case 'and': return forces(f.a, m, w) && forces(f.b, m, w);
    case 'or': return forces(f.a, m, w) || forces(f.b, m, w);
    case 'not': return later.every((v) => !forces(f.a, m, v));
    case 'imp': return later.every((v) => !forces(f.a, m, v) || forces(f.b, m, v));
    case 'iff': return later.every((v) => forces(f.a, m, v) === forces(f.b, m, v));
    case 'box': return later.every((v) => all.every((u) => !m.r(v, u) || forces(f.a, m, u)));
    case 'dia': return all.some((u) => m.r(w, u) && forces(f.a, m, u));
    case 'all': case 'ex': throw new Error('propositional only');
  }
}

/**
 * The model a returned countermodel describes: ≤ the closure of its covering pairs. Without
 * modal operators the argument is decided as before, and access is ≤; R may then be identity.
 */
function frameOf(m: Model): Frame {
  const covering = m.order ?? m.access;
  const le = (a: number, b: number): boolean => {
    const seen = [a];
    for (let i = 0; i < seen.length; i++) for (const [x, y] of covering) if (x === seen[i] && !seen.includes(y)) seen.push(y);
    return seen.includes(b);
  };
  const r = m.order ? (a: number, b: number) => m.access.some(([x, y]) => x === a && y === b) : (a: number, b: number) => a === b;
  return { states: m.worlds, le, r, p: (name, w) => (m.preds[name] ?? []).some((row) => row[0] === w) };
}

const isModel = (m: Frame, reflexive: boolean): boolean => {
  const all = Array.from({ length: m.states }, (_, i) => i);
  const each = (f: (x: number, y: number, z: number) => boolean) => all.every((x) => all.every((y) => all.every((z) => f(x, y, z))));
  return all.every((x) => m.le(x, x)) && each((x, y, z) => !(m.le(x, y) && m.le(y, z)) || m.le(x, z))
    && each((x, y, z) => !(m.le(x, y) && m.r(x, z)) || all.some((u) => m.r(y, u) && m.le(z, u))) // F1
    && each((x, y, z) => !(m.r(x, y) && m.le(y, z)) || all.some((u) => m.le(x, u) && m.r(u, z))) // F2
    && ['p', 'q'].every((p) => all.every((x) => all.every((y) => !(m.p(p, x) && m.le(x, y)) || m.p(p, y))))
    && (!reflexive || all.every((x) => m.r(x, x)));
};

/** A countermodel among all models of up to two states, or none. */
function bruteForce(premises: Formula[], conclusion: Formula, reflexive: boolean): boolean {
  for (const states of [1, 2]) {
    const pairs = Array.from({ length: states * states }, (_, i) => [Math.floor(i / states), i % states] as const);
    for (let les = 0; les < 2 ** pairs.length; les++) {
      for (let rs = 0; rs < 2 ** pairs.length; rs++) {
        for (let atoms = 0; atoms < 4 ** states; atoms++) {
          const bit = (mask: number, a: number, b: number) => (mask >> pairs.findIndex(([x, y]) => x === a && y === b) & 1) === 1;
          const m: Frame = { states, le: (a, b) => bit(les, a, b), r: (a, b) => bit(rs, a, b), p: (name, w) => (atoms >> (2 * w + (name === 'p' ? 0 : 1)) & 1) === 1 };
          if (!isModel(m, reflexive)) continue;
          for (let w = 0; w < states; w++) if (premises.every((p) => forces(p, m, w)) && !forces(conclusion, m, w)) return true;
        }
      }
    }
  }
  return false;
}

test('IK: the textbook cases', () => {
  const status = (s: string, logic = 'K') => verdict({ argument: parseArgument(s), logic, global: false, ms: 5000 }).validity!.status;
  for (const s of ['⊨ □(p → q) → (□p → □q)', '⊨ □(p → q) → (◇p → ◇q)', '⊨ ◇(p ∨ q) → ◇p ∨ ◇q', '⊨ ¬◇⊥', '⊨ (◇p → □q) → □(p → q)']) assert.equal(status(s), 'valid', s);
  for (const s of ['⊨ □p ∨ ¬□p', '⊨ ¬□p → ◇¬p', '⊨ ◇p ∨ ¬◇p', '⊨ □p → p', '⊨ p ∨ ¬p ∨ □p']) assert.equal(status(s), 'invalid', s);
  assert.equal(status('⊨ □p → p', 'T'), 'valid');
  // The proof needs F2 and a witness for it: the slowest of these, so it gets more time.
  assert.equal(verdict({ argument: parseArgument('⊨ □p → □□p'), logic: 'S4', global: false, ms: 20000 }).validity!.status, 'valid');
  assert.equal(verdict({ argument: parseArgument('p ⊨ □p'), logic: 'K', global: true, ms: 3000 }).validity!.status, 'valid');
});

test('IK agrees with its own semantics, and its proofs check', () => {
  const random = rng(2024);
  const tally = { valid: 0, invalid: 0, unknown: 0 };
  for (let i = 0; i < 120; i++) {
    const make = () => randomFormula(random, { depth: 3, modalDepth: 1, atoms: ['p', 'q'] });
    const premises = [make()].slice(i % 2);
    const conclusion = make();
    const shown = showArgument({ premises, conclusion });
    const logic = i % 4 === 0 ? 'T' : 'K';
    const request: Request = { argument: { premises, conclusion }, logic, global: false, ms: 3000, base: 'intuitionistic' };
    const { validity } = verdict(request);
    tally[validity!.status]++;
    if (validity!.status === 'invalid') {
      const m = frameOf(validity!.model);
      assert.ok(isModel(m, logic === 'T'), `${shown}: not a model`);
      assert.ok(premises.every((p) => forces(p, m, 0)) && !forces(conclusion, m, 0), `${shown}: not a countermodel`);
    }
    if (validity!.status === 'valid') {
      assert.ok(!bruteForce(premises, conclusion, logic === 'T'), `${shown}: valid, but there is a countermodel`);
      const plain = classical(request);
      const t = tableau(plain);
      checkProof(t.root, { premises: [...plain.assume!, ...plain.argument.premises], conclusion: plain.argument.conclusion, conditions: [], global: false, universal: t.universal });
    }
  }
  assert.ok(tally.valid > 15 && tally.invalid > 30, JSON.stringify(tally));
});
