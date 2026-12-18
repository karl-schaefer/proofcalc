import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, SyntaxProblem } from '../src/syntax/lexer.ts';
import { parseArgument, parseFormula } from '../src/syntax/parser.ts';
import { print } from '../src/syntax/print.ts';
import { randomFormula, rng } from './oracles/random.ts';
import { printArgument } from './support.ts';

const types = (s: string) => tokenize(s).map((t) => t.type).slice(0, -1).join(' ');
const names = (s: string) => tokenize(s).map((t) => t.text).slice(0, -1).join(' ');
const same = (a: string, b: string) => assert.deepEqual(parseFormula(a), parseFormula(b));
const again = (s: string) => print(parseFormula(s));
const bad = (s: string, re: RegExp) => assert.throws(() => parseFormula(s), re);
const arg = (s: string) => {
  const a = parseArgument(s);
  return printArgument(a.premises, a.conclusion);
};

test('syntax-01 Unicode symbols', () => {
  assert.equal(types('¬ ∧ ∨ → ↔ □ ◇ ∀ ∃ ≠ ⊤ ⊥'), 'not and or imp iff box dia all ex neq top bot');
  assert.equal(types('⊃ ≡ ♢ ◻ ⊨ ⊢ ∴'), 'imp iff dia box turnstile turnstile turnstile');
});

test('syntax-02 ASCII spellings', () => {
  assert.equal(types('~ - ! not & && ^ /\\ and | || \\/ or'), 'not not not not and and and and and or or or or');
  assert.equal(types('-> => implies <-> <=> iff [] box <> dia diamond'), 'imp imp imp iff iff iff box box dia dia dia');
  assert.equal(types('all forall exists some != _|_ bot top |= |- ='), 'all all ex ex neq bot bot top turnstile turnstile eq');
});

test('syntax-03 LaTeX commands', () => {
  assert.equal(types('$\\neg \\lnot \\land \\wedge \\lor \\vee \\to \\rightarrow \\supset$'), 'not not and and or or imp imp imp');
  assert.equal(types('\\leftrightarrow \\equiv \\Box \\Diamond \\forall \\exists \\neq \\top \\bot \\models \\vdash'),
    'iff iff box dia all ex neq top bot turnstile turnstile');
  same('\\left( p \\, \\land \\; q \\right)', 'p ∧ q');
  assert.throws(() => tokenize('\\alpha p'), /unknown command/);
});

test('syntax-04 juxtaposed letters, suffixes and keywords', () => {
  assert.equal(names('Rxy'), 'R x y');
  assert.equal(names("F'x1y_{2}"), "F' x1 y2");
  assert.equal(names('Rall'), 'R a l l');
  assert.equal(types('all x'), 'all name');
});

test('syntax-05 propositional letters and constants', () => {
  assert.deepEqual(parseFormula('p'), { k: 'atom', name: 'p', args: [] });
  assert.deepEqual(parseFormula('⊤ ∨ ⊥'), { k: 'or', a: { k: 'top' }, b: { k: 'bot' } });
});

test('syntax-06 precedence', () => {
  same('¬p ∧ q ∨ r → s ↔ t', '((((¬p) ∧ q) ∨ r) → s) ↔ t');
  same('□p ∧ ◇q', '(□p) ∧ (◇q)');
  same('∀x Fx → p', '(∀x Fx) → p');
});

test('syntax-07 associativity', () => {
  same('p → q → r', 'p → (q → r)');
  same('p ∧ q ∧ r', '(p ∧ q) ∧ r');
  same('p ∨ q ∨ r', '(p ∨ q) ∨ r');
  same('p ↔ q ↔ r', '(p ↔ q) ↔ r');
});

test('syntax-08 kinds of brackets', () => {
  same('[p ∧ q] → {r}', '(p ∧ q) → r');
  same('[]p', '□p');
  same('[[]p]', '□p');
  bad('(p ∧ q', /expected “\)”/);
});

test('syntax-09 predicates', () => {
  same('Rxy', 'R(x,y)');
  same('Fa', 'F(a)');
  assert.deepEqual(parseFormula('P'), { k: 'atom', name: 'P', args: [] });
});

test('syntax-10 function applications', () => {
  const f = parseFormula('F(g(f(a),b))');
  assert.ok(f.k === 'atom' && f.args[0].k === 'fn' && f.args[0].args.length === 2);
  assert.equal(print(f), 'F(g(f(a),b))');
});

test('syntax-11 identity', () => {
  assert.equal(parseFormula('a = b').k, 'eq');
  same('a ≠ b', '¬ a = b');
  same('f(a) != a', '¬(f(a) = a)');
});

test('syntax-12 quantifiers', () => {
  same('(∀x)Fx', '∀x Fx');
  same('(∃x)(Fx)', '∃x. Fx');
  same('∀x∃y Rxy', 'all x exists y R(x,y)');
});

test('syntax-13 variables are the bound names', () => {
  const f = parseFormula('∀x Rxa ∧ Fx');
  assert.ok(f.k === 'and' && f.a.k === 'all' && f.a.a.k === 'atom' && f.b.k === 'atom');
  assert.deepEqual(f.a.a.args.map((t) => t.k), ['var', 'fn']);
  assert.equal(f.b.args[0].k, 'fn');
});

test('syntax-14 one arity per symbol', () => {
  bad('Fa ∧ Fab', /1 and 2 arguments/);
  bad('f(a) = f(a,b)', /function f/);
  assert.throws(() => parseArgument('Fa ⊨ Fab'), /predicate F/);
});

test('syntax-15 error positions', () => {
  const at = (s: string) => {
    try { parseFormula(s); } catch (e) { return (e as SyntaxProblem).pos; }
    return -1;
  };
  assert.equal(at('p ∧ §'), 4);
  assert.equal(at('p ∧'), 3);
  assert.equal(at('(p q)'), 3);
});

test('syntax-16 deep input is rejected, not a crash', () => {
  bad('¬'.repeat(100000) + 'p', /nested too deeply/);
  bad('('.repeat(100000) + 'p', /nested too deeply/);
  bad('p' + ' ∧ p'.repeat(100000), /too long/);
  bad('p' + ' → p'.repeat(100000), /too long|nested/);
});

test('syntax-17 one-line arguments', () => {
  assert.equal(arg('p → q, p ⊨ q'), 'p → q, p ⊨ q');
  for (const t of ['|=', '⊢', '|-', '∴', '\\models', '\\vdash', '\\therefore']) assert.equal(arg(`p ${t} p`), 'p ⊨ p');
  assert.equal(arg('⊨ p ∨ ¬p'), '⊨ p ∨ ¬p');
  assert.equal(arg('p ∨ ¬p'), '⊨ p ∨ ¬p');
});

test('syntax-18 line arguments', () => {
  assert.equal(arg('1. p → q\n2. p\n3. q'), 'p → q, p ⊨ q');
  assert.equal(arg('P1: p\nC: q\nP2: p → q'), 'p, p → q ⊨ q');
  assert.equal(arg('(1) p\n∴ q'), 'p ⊨ q');
  assert.equal(arg('p, r\n⊨ q'), 'p, r ⊨ q');
});

test('syntax-19 argument errors', () => {
  assert.throws(() => parseArgument('   \n '), /no conclusion/);
  assert.throws(() => parseArgument('p ⊨'), /no conclusion/);
  assert.throws(() => parseArgument('p ⊨ q, r'), /more than one conclusion/);
  assert.throws(() => parseArgument('p ⊨ q ⊨ r'), /more than one turnstile/);
});

test('syntax-20 minimal brackets', () => {
  assert.equal(again('((p ∧ q) ∨ (r)) → (s → t)'), 'p ∧ q ∨ r → s → t');
  assert.equal(again('(p → q) → r'), '(p → q) → r');
  assert.equal(again('p ∧ (q ∧ r)'), 'p ∧ (q ∧ r)');
  assert.equal(again('□(p ∧ q) ∨ ¬(◇r)'), '□(p ∧ q) ∨ ¬◇r');
  assert.equal(again('∀x (Fx → Gx)'), '∀x (Fx → Gx)');
});

test('syntax-21 parse(print(f)) = f, propositional modal', () => {
  const random = rng(21);
  for (let i = 0; i < 3000; i++) {
    const f = randomFormula(random, { depth: 6, modalDepth: 3 });
    assert.deepEqual(parseFormula(print(f)), f);
  }
});

test('syntax-22 parse(print(f)) = f, first-order modal', () => {
  const random = rng(22);
  for (let i = 0; i < 3000; i++) {
    const f = randomFormula(random, {
      depth: 7, modalDepth: 2, preds: [['F', 1], ['R', 2], ['p', 0]], functions: [['f', 1], ['g', 2]], identity: true,
    });
    assert.deepEqual(parseFormula(print(f)), f);
  }
});

test('syntax-23 printed arguments parse back', () => {
  for (const s of ['∀x (Fx → Gx), Fa ⊨ Ga', 'a = b, □Fa ⊨ □Fb', '⊨ ◇⊤']) {
    const a = parseArgument(s);
    assert.deepEqual(parseArgument(printArgument(a.premises, a.conclusion)), a);
  }
});

test('syntax-24 printing negations', () => {
  assert.equal(again('¬(a = b)'), 'a ≠ b');
  assert.equal(again('¬¬(a = b)'), '¬a ≠ b');
  assert.equal(again('¬(p ∧ q)'), '¬(p ∧ q)');
});

test('syntax-25 comments, blank lines and full stops', () => {
  assert.equal(arg('# modus ponens\n1. p → q.\n\n2. p.  % minor premise\n\nC: q.'), 'p → q, p ⊨ q');
});
