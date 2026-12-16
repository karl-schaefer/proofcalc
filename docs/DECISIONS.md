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
- Dependency-directed backjumping in the search (off when a tableau is traced for display, so the tree stays complete). Global consequence in transitive frames needs it.
- Minimal premise search enlarges each refuted set as far as possible before going on. Fewer queries.
- The subset search as a whole gets ten times the per-query time limit and at most 14 premises, then reports itself incomplete. Keeps the page responsive.
- Trailing commas and full stops at line ends are ignored; `#` and `%` start comments. Forgiving input.
- The UI is built as plain element trees turned into DOM nodes with text content only, so it is testable without a browser and needs no HTML escaping at run time.
- Analysis and tableau use separate workers, so asking for a tableau never cancels an analysis.
