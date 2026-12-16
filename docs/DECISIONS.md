# Decisions

- TypeScript 7 is the only dependency; a small `tests/node-shim.d.ts` replaces `@types/node`. Keeps the one-dependency rule.
- `.claude/` is not created; frozen files are protected by SHA-256 hashes in the integrity test. User's instruction.
- A name in term position is a constant unless a quantifier binds it. Matches usage in Treeproof; no free variables.
- Lowercase letters are propositional letters in formula position and terms in term position. Both conventions are common in philosophy.
- Predicates are single uppercase letters (plus digits or primes), so `Rxy` can be read without commas. Textbook notation.
- A symbol has one arity per argument. Catches typos.
- B means reflexive and symmetric (KTB). Textbook usage.
- A countermodel's designated world is world 0; in global mode premises hold at every world. Simplifies checking.
- The prover works on signed labelled modal formulas, which abbreviate their two-sorted translations. The tableau can be shown in modal notation directly.
- Added a finite-witness pass used only to find countermodels, so that common invalid quantified modal arguments are not reported unknown.
