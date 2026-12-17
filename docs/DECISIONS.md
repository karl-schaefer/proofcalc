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

## Redesign (December 2026)

- The prover is untouched. `src/features/proof.ts` turns its trace into a tree for readers: it merges lines printed alike, completes the citations, drops unused lines and branchings and renames constants and worlds. `tests/proof-check.ts` checks the result rule by rule without sharing code with it.
- Formulas are printed in two ways: `print` compactly, for comparing them, and `show` with more brackets, for readers.
- For invalid arguments the countermodel is shown and the open tree only on request: the model is the answer, the tree is often large.
- If the ordinary tree of an invalid quantified argument never ends, the tree of the finite-witness search is shown and its different rule explained. If that is not possible either, the page shows the beginning of the tree and says so.
- S5 trees omit accessibility lines, as textbooks do, except with global premises.
- Typing replaces ASCII and LaTeX by symbols. Symbols typed as Unicode, such as ⊃, are left alone.

Conflicts with frozen feature descriptions, which are not edited:

- ui-04 wants the warning about contradictory premises before the verdict. It is now part of the verdict sentence.
- ui-26 wants the tableau only on request. Proofs of valid arguments now come at once; open trees are still on request.
- ui-19 forbids colours. Grey is now used for secondary text, as the new design asks.
- ui-09 and ui-10: results per premise and on the conclusion alone are shown only where they say something about the argument. For invalid arguments there is no table of dropped premises.

## Second redesign and refactoring (December 2026)

- Arguments are checked while they are typed, so there is no Check button and no time limit setting. Old addresses with a time limit still work.
- One worker and one stream of results: verdict, proof, analysis, and last an open tree. There used to be two workers and three commands, which computed the verdict twice.
- The prover keeps the lines of the current branch in one place and takes them back on backtracking, instead of copying them for every alternative. The order of the search is unchanged; traces and models were identical to the old prover's in 6000 random searches.
- With quantifiers the ordinary and the finite-witness search first get 50 ms each, then the remaining time. Small countermodels used to wait for half the time limit. The rules themselves are those of docs/spec/rules.md.
- Models with one individual are looked for separately (`src/model/single.ts`): there the question is propositional and always decided. With function symbols the other searches often do not end. Like every model, these pass the checker.
- The standard translation is only used in tests and moved there.
- No bundler: the build lists all modules for preloading, so they load at once, and TypeScript stays the only dependency.
- Typing and changing settings replace the history entry; examples and links add one.
- Eight examples, each for another feature, instead of 37.

Further conflicts with frozen feature descriptions:

- ui-01 wants a submit button and a time limit. Neither is needed any more; more time is offered when time ran out.
- ui-26: open trees are computed after everything else and drawn on request.
