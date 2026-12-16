# Semantics

## Language
Formulas: propositional letters, predicates applied to terms, identity `s = t`
(`s ≠ t` abbreviates `¬ s = t`), `⊤`, `⊥`, `¬`, `∧`, `∨`, `→`, `↔`, `□`, `◇`,
`∀x`, `∃x`. Terms: variables, individual constants, function applications.

A name in term position is a variable if an enclosing quantifier binds it and a
constant otherwise; there are no free variables.

### Concrete syntax
- Lowercase letter (optionally followed by digits and primes): in formula
  position a propositional letter, in term position a variable, constant or (if
  followed by `(`) function symbol.
- Uppercase letter (optionally with digits and primes): predicate. Arguments are
  juxtaposed letters (`Rxy`) or a list (`R(f(a),b)`).
- A predicate or function symbol has one arity per problem.
- Precedence, tightest first: `¬ □ ◇ ∀ ∃`, `∧`, `∨`, `→`, `↔`. `→` associates
  to the right; `∧ ∨ ↔` to the left.
- ASCII: `~ - ! not` / `& && ^ /\ and` / `| || \/ or` / `-> => implies` /
  `<-> <=> iff` / `[] box` / `<> dia diamond` / `all forall` / `exists some` /
  `!=` / `_|_ bot` / `top`.
- LaTeX: `\neg \lnot \land \wedge \lor \vee \to \rightarrow \supset
  \leftrightarrow \equiv \Box \Diamond \forall \exists \neq \top \bot`; `$`,
  `\,`, `\;`, `\left`, `\right` are ignored.
- Arguments: `P1, P2 ⊨ C` (also `|=`, `⊢`, `|-`, `∴`, `\models`, `\vdash`,
  `\therefore`), or one formula per line with optional labels (`1.`, `(2)`,
  `P1:`, `C:`). In line form the conclusion is the line labelled `C` or starting
  with `∴`, else the last line.

## Models
A model is `(W, R, D, I, w0)`: a nonempty set of worlds, an accessibility
relation, a nonempty domain shared by all worlds (constant domains), and an
interpretation. Constants and function symbols denote the same thing in every
world (rigid terms). Predicates and propositional letters have an extension per
world. `=` is identity on D.

Truth at a world is standard: `□A` is true at w iff A is true at every v with
wRv; `◇A` iff at some such v; `∀x A` iff A is true for every element of D.

## Logics
Frame conditions: reflexive, serial, symmetric, transitive, euclidean. The prover
accepts any set of them. Named logics:

| Logic | Conditions |
| --- | --- |
| K | none |
| D | serial |
| T | reflexive |
| B | reflexive, symmetric |
| K4 | transitive |
| S4 | reflexive, transitive |
| S5 | reflexive, euclidean |

Inclusions: K ⊂ D ⊂ T ⊂ B ⊂ S5, T ⊂ S4 ⊂ S5, K ⊂ K4 ⊂ S4.

## Consequence
- Local (default): in every model of the logic and every world w, if all
  premises are true at w then the conclusion is true at w.
- Global: in every model of the logic in which all premises are true at all
  worlds, the conclusion is true at all worlds.

Without modal operators both coincide with classical first-order consequence
(nonempty domain).

## Translation
Modal formulas translate into two-sorted first-order logic (worlds, objects).
`ST(A, w)`: `P(t…)` ↦ `P(w, t…)`; identity, `⊤`, `⊥` unchanged; the connectives
and object quantifiers commute; `□A` ↦ `∀v (R(w,v) → ST(A,v))`; `◇A` ↦
`∃v (R(w,v) ∧ ST(A,v))`. Object terms have no world argument.

Local: premises and negated conclusion translated at one world constant `w0`.
Global: premises as `∀w ST(P, w)`, negated conclusion at `w0`.

## Verdicts
- **valid**: the tableau closed.
- **invalid**: a countermodel was found and independently checked.
- **unknown**: a limit or timeout was reached. Never a guess.
