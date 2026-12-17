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

## Domains, finite models and two columns (December 2026)

- The feature list asks for the weakest frame *and domain* settings. Besides constant domains there are now growing, shrinking and varying ones; the weakest settings are sought among all pairs of a logic and domains. docs/spec/semantics.md (frozen) describes the default, constant domains.
- Semantics without constant domains: quantifiers range over what exists at the world, something exists at every world, and names and functions are rigid but may denote what does not exist at a world. So `∀xFx ⊨ Fa` then fails. In tableaux a line `E!a` says that a exists at a world; the rules for quantifiers use and produce such lines.
- With a symmetric relation (B, S5) growing and shrinking domains come to the same, and without names also to constant ones. Only one of the equivalent settings is named as a weakest one.
- tests/domains.test.ts compares all this with a translation into constant domains, judged by the frozen oracles, and checks the proofs line by line.
- Finite pass: it now bounds the number of all individuals, not of new constants, and lets every term, also `f(a)`, stand for one of them. So it ends with function symbols as well, finds the smallest models first, and replaces the separate search for models with one individual. This differs from the pass described in docs/spec/rules.md, but like that one it only looks for countermodels, and the checker judges them.
- Both searches start with small limits on size instead of 50 ms each, which answers most arguments in a few milliseconds.
- All questions of the feature list are answered on the page, also where the answer is unremarkable. Earlier such answers were left out.
- "A Gödelian ontological argument" was misnamed: Gödel's proof is higher-order. It is now the modal argument as in the Stanford Encyclopedia ("Ontological Arguments", section 8). The premises of the problem of evil are now Mackie's (Mind 1955, 200–201); Chisholm's paradox follows the Stanford Encyclopedia ("Deontic Logic", 4.1). "De dicto and de re" gave way to the Barcan formula.
- Where domains matter, a table of all settings takes the place of the lattice (ui-06).

## Guided search (December 2026)

- Arguments with many nested quantifiers ran out of time because every universal line was applied to every term in turn. After the quick search, the prover now chooses each step by the model the branch describes so far (what is written holds, no other atom does): only lines this model is at odds with are applied. First come steps that close a branch at once, then those with few branches and old terms; formulas whose branchings have mostly played no part in closing anything come last (`Prover.repair`).
- The guided search changes only the order of steps. Verdicts are justified as before: a closed tableau, or a model that passes the checker. As soon as the model fits all lines it is offered to the checker, without completing the branch.
- The closing of a branch by identities depends only on the equations it needs, and in S5 an arrow only on the worlds it joins. Both let the search skip more branchings that do not matter.
- A tree to be drawn is found by the same search, so branchings that turned out not to matter are taken out of it. Before, each of them had to be closed on all sides.
- From `∃x x = t` follows `E!t` without a new constant, since t is the witness. docs/spec/rules.md (frozen) would introduce one.
- Not rewritten in C++ or WebAssembly: the number of steps grows exponentially with bad choices, so better choices gain far more than faster steps, and the build would need a second toolchain.

## One search for verdict and proof
- A valid verdict brings the trace of its search, so the proof on the page is the one behind the verdict and is not searched for again.
- When nothing is found with all premises but one, subsets of these premises get a fortieth of the time. This can only turn an answer into "unknown", and the page then says that fewer premises might do.
- Proofs of more than 60 lines are not drawn as a tree: the drawing of 2,900 lines needed 64,000 elements and was almost empty. They have no slider (ui-14 holds for drawn trees).
