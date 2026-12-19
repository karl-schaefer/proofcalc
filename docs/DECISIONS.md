# Decisions

What was decided and why, as it stands now. Earlier stages are in the git history.

## Project

- The browser app has no runtime dependencies. The build lists all modules for preloading. TypeScript, Playwright and HTML Validate are development tools. `tests/node-shim.d.ts` declares the few Node APIs used by the TypeScript tests and scripts.
- Frozen files are protected three ways. The integrity test compares them with SHA-256 hashes, but a commit that changes a file and its hash together passes it. So CI also compares them, the hashes and the guard itself with the last commit that was deployed (`scripts/frozen-diff.ts`; the workflow asks the Actions API for the newest successful run on main), not with the push before: otherwise a frozen change whose approval was refused or never given would go out with the next push. Without a deployed commit it fails safe; when one changed, the run waits in the GitHub environment `frozen`, which only the owner can approve, and nothing is deployed before that. CODEOWNERS asks for the owner's review on pull requests, and `.claude/settings.json` denies Claude edits to them. A push to main is not blocked, since the owner pushes there too: the change is loud, not impossible.
- Not written in C++ or WebAssembly: the number of steps grows exponentially with bad choices, so better choices gain far more than faster steps, and the build would need a second toolchain.

## Language

- A name in term position is a constant unless a quantifier binds it. There are no free variables.
- Lowercase letters are propositional letters in formula position and terms in term position. Predicates are single uppercase letters (plus digits or primes), so `Rxy` can be read without commas.
- A symbol has one arity per argument, which catches typos. Trailing commas and full stops are ignored; `#` and `%` start comments.
- Formulas are printed in two ways: `print` compactly, for comparing them, and `show` with more brackets, for readers.
- Typing replaces ASCII and LaTeX by symbols. Symbols typed as Unicode, such as ⊃, are left alone.

## Logic

- B means reflexive and symmetric (KTB).
- The designated world of a countermodel is world 0; with global consequence premises hold at every world.
- docs/spec/semantics.md (frozen) describes constant domains. With the others, quantifiers range over what exists at the world, something exists at every world, and names and functions are rigid but may denote what does not exist at a world, so `∀xFx ⊨ Fa` then fails. In tableaux the line `E!a` says that a exists at a world. Two options leave these defaults (SEP, Modal Logic and Possibilism–Actualism): `empty` lets a world have nothing that exists at it, as Kripke (1963) allows, so ∃x x = x and □∃x x = x fail (the rule “nonempty domain” is then not used; in free logic without modal operators this is inclusive free logic); `serious` is serious actualism, under which an atomic sentence is true at a world only of what exists there (the rule “serious actualism” writes E!t for each argument of a true atom). Identity is not exempt (Williamson’s being constraint): s = t is read as s = t ∧ E!s ∧ E!t, where the prover’s = is co-reference, so the proof shows that reading and a = a says that a exists. Without modal operators this is exactly negative free logic as the SEP entry on free logic gives it (a = a fails for a non-existent a, E!a ↔ a = a, non-existents are indiscernible); an earlier version exempted identity and so was not negative free logic, though the page said it was. With identity serious actualism no longer only strengthens the logic: ⊨ a = a is valid without it and invalid with it. Both only apply without constant domains and not to intuitionistic logic. The checker has them as `inDomainClass(…, empty)` and `isSerious`, the address as e=1 and s=1.
- Without modal operators the same choice is classical or free logic: constant domains, or positive free logic with an outer domain, where E!a picks out the inner domain, quantifiers range over it, it is not empty, and names denote in the outer domain. Atomic sentences about non-existents may be true (positive). Negative and neutral free logic are not offered.
- E! is a predicate: `E!a`, typed as such. It counts as speaking of existence, so arguments with E! and no quantifiers can also be read freely.
- .2, .3, CD and C4 extend the axioms. docs/spec/rules.md and docs/spec/semantics.md (frozen) do not cover them; their rules are in docs/ARCHITECTURE.md and their brute-force check in tests/frames.ts, outside the frozen oracles. .3 is weak connectedness (successors of one world are comparable), so K4.3 and S4.3 are the usual logics; names: S4.2, S4.3, K4.3, K.2, K + CD, K + C4 and so on, Triv for reflexive and functional.
- Intuitionistic logic without modal operators uses Gödel's translation into S4, with □ before atoms, ¬, → and ∀. Growing domains give Kripke's semantics for IQC, and constant ones give the logic CD. Names and function values denote at the root, as assumptions beside the premises (`Query.assume`) so that premise numbers stay. Proofs are shown in the argument's language, signed T and F with states ordered by ≤ as in Fitting's intuitionistic tableaux. Intermediate steps of the translation are left out and their citations passed on. Arguments whose countermodels are all infinite, such as the double negation shift, stay unknown.
- A propositional modal search that grows too large is followed by the search among few worlds, since S4, the target of the translation, has small countermodels that the ordinary rules can miss.
- ∘A says that A is classical: true or false, not both and not neither. Over LP it is the consistency operator of LFI1, over K3 determinedness, over FDE both; ∘A itself is classical. It is stored as A ∨ ¬A with a flag, which is its classical meaning, so the classical and intuitionistic provers need nothing new (intuitionistically ∘A is A ∨ ¬A, “A is decided”); the many-valued reduction reads the flag. The mark for falsity in the reduction is now p⁻ (it was p°, too close to ∘).
- Ł3, B3 and PWK, after the SEP entries on many-valued logic and future contingents, have a third value besides 1 and 0 and K3’s atoms. Ł3 (Łukasiewicz) keeps Kleene’s connectives but A → B is 1 when A is no truer than B, so p → p is valid and contraction fails; B3 (Bochvar) and PWK (Halldén) use weak Kleene tables, in which a meaningless part makes the whole meaningless, with quantifiers and □ as long conjunctions and disjunctions; B3 designates 1, PWK 1 and the third value. The reduction writes “A is 1” and “A is 0” as classical formulas; validity asks for “A is 1”, or in PWK for “A is not 0”. Gödel’s G3 was left out: as an intermediate logic it belongs with intuitionistic logic, and philosophers seldom use its matrix. [The three-valued tests](../tests/three-valued.test.ts) check each against its own tables.
- Truth tables come with every propositional argument in classical logic and the finite-valued bases, up to 64 rows: T, F and B, N, ½ or * for the other values, with the counterexample rows in bold. They are computed from the reduction in a one-world model; a test checks that a counterexample row exists exactly when the prover says invalid.
- Intuitionistic proofs are signed tableaux in Fitting’s style read off a proof of Gödel’s translation in S4, and the page now says so beside the proof. T is also called M.
- K3, LP and FDE use one classical reduction in [many-valued.ts](../src/features/many-valued.ts). The translation uses p for truth and ¬p ∧ p⁻, ¬p ∨ p⁻, or p⁻ for falsity in K3, LP, or FDE respectively. Proofs show the reduction, and countermodels are read back with extensions and anti-extensions. Identity and E! remain classical. [The many-valued tests](../tests/many-valued.test.ts) check each base against its own semantics.
- With a symmetric relation (B, S5) growing and shrinking domains come to the same, and without names also to constant ones. Only one of the equivalent settings is named as a weakest one.

## Prover

- It works on signed labelled modal formulas, which abbreviate their two-sorted translations, so proofs are in modal notation from the start. The translation itself is only used in tests.
- The lines of the current branch are kept in one place and taken back on backtracking; only the rest of the state is copied for each alternative.
- Dependency-directed backjumping. Branchings that turn out not to matter are also taken out of the trace.
- A branch closed by identities depends only on the equations needed, and in S5 an arrow only on the worlds it joins. Both let more branchings be skipped.
- The finite pass bounds the number of all individuals, not of new constants, and lets every term stand for one of them. So it ends with function symbols too and finds the smallest models first. This differs from docs/spec/rules.md (frozen), but like the pass described there it only looks for countermodels.
- Both passes first run with small limits, which answers most arguments in milliseconds. Then comes the guided search (`guide.ts`): steps are chosen by what stands against the model the branch describes. It made arguments with many nested quantifiers possible.
- From `∃x x = t` follows `E!t` without a new constant, since t is the witness; docs/spec/rules.md would introduce one.
- Tried and dropped: judging the body of a quantifier before its instances. It saves combinations, but hardly any time, as most steps see only a handful of individuals.

## Analysis

- One worker and one stream of results: verdict, proof, further questions, and last an open tree. The verdict has the whole time limit, each further query a quarter of it.
- A valid verdict brings the trace of its search, so the proof shown is the one behind the verdict.
- Minimal sets: first each premise is left out alone, which the analysis asks anyway. Premises that are then missed belong to every sufficient set, so few sets remain. Where nothing was found without one premise, smaller sets get a fortieth of the time; this can only turn an answer into “unknown”, and the page says that fewer premises might do. At most 14 premises.
- `proof.ts` merges lines printed alike, completes citations, drops unused lines and renames constants and worlds. S5 trees omit accessibility, as textbooks do, except with global premises.
- If the ordinary tree of an invalid argument never ends, that of the finite pass is shown and its rule explained; failing that, the beginning of the tree.

## Modal extensions and presentation

- The actuality operator @: @A at any world puts A at world 0, which the search and the checker treat as actual. It rides on the □ node (`actual: true`) so that the frozen oracles keep compiling; the store gives it its own kind. With global consequence a closed search proves nothing (the conclusion might fail only at a non-actual world), so the answer is then unknown unless there is a countermodel, and the page offers local consequence only.
- Propositional intuitionistic modal logic uses IK (Fischer Servi, Plotkin–Stirling, Simpson) with optional frame conditions on R (IT, IS4, IS5, …). The prover has one relation, so the argument goes into first-order logic about states, with ≤, R, persistence, F1 and F2 as axioms (`Query.assume`). Models are read back with ≤ dashed and R solid. Quantified intuitionistic modal logic and intuitionistic logic with @ return unknown with a reason, and the page disables those choices.
- Relevance logic was asked for and then withdrawn; FDE is its first-degree fragment.
- LaTeX export: proofs as `forest` trees and models as sets, from the same text the page shows.
- IK proofs are read back from the first-order proof: Lab becomes a ≤ b, Rab becomes aRb, a translated formula at a becomes T A or F A at a; steps in between and the conditions on models are left out, and lines that rest on a condition cite it by name. The proof view keeps only lines that close branches, so the arrow to a later state opened by F → or F ¬ is put back.
- With R reflexive (IT, IS4, IS5, not Triv), □ and ◇ look at the state itself and the reflexivity axiom is left out: every such model may be taken to have R reflexive, and R ∪ identity keeps F1, F2 and the other conditions (euclidean is replaced by symmetric and transitive). IS4's 4 axiom went from 3.3 s to 27 ms.
- Countermodels can be edited except in intuitionistic logic, whose states must keep what they know. A click gives a sentence letter its next value (true, false, and in K3, LP and FDE also both or neither), puts a tuple into an extension or anti-extension or takes it out, adds or removes an arrow or an existing individual; worlds and individuals can be added and the last one removed, and the countermodel found comes back with one button. Below the model a line gives each premise and the conclusion their values and says whether it is still a countermodel. That verdict comes from src/model/check.ts: a model that breaks the logic (a frame condition, the kind of domains, a glut in K3, a gap in LP) is called no model of the logic, with the reason. LaTeX copies the model as it now is. Function tables stay fixed. Earlier only classical sentence letters could be changed.
- Printing: a `print` button opens what is folded (not the open tree of an invalid argument), puts the argument and its settings on top, and leaves the form and buttons out.

- “Unknown” says what stopped the search. Time is named only if the whole time was used or the last proof search ran out of its share; otherwise the limit that stopped the proof search, and the size of the small countermodels that were looked for and not found (four individuals, or four worlds). More time would not change such an answer, so no longer search is offered. A countermodel that fails the check no longer ends the search early; if nothing else is found, that is the reason given.

## Ideas for later

- Fitch-style natural deduction: proofs shown in the form most philosophy courses teach, and checking a proof the reader types in. Wanted, not yet planned.
- Quantified intuitionistic modal logic and @ in intuitionistic logic: no settled semantics, so not offered.

## Page

- The design rules are in docs/spec/design.md, rewritten on request; the model was a plain monospace start page.
- Monospace fonts lack some of the symbols of logic, so the browser takes them from other fonts. Widths in drawn trees are therefore measured, never counted in characters.
- Drawings use `currentColor`, so they follow the theme. A chosen theme is the only thing kept in the browser; a line in the page's head applies it before the first paint.
- Arguments are checked while they are typed. Typing and changing settings replace the history entry; examples and links add one. Old addresses with a time limit still work.
- For invalid arguments the countermodel is shown and the open tree only on request: the model is the answer.
- Proofs of more than 60 lines are lists of cases: the drawing of 2,900 lines needed 64,000 elements and was almost empty.
- Cases are numbered by their place (case 2.1 is the first case within case 2), in the text version and in long proofs, and every closed branch says which lines close it, equations included (`TraceNode.closedBy`, set in `proof.ts`). Translated proofs keep it only if all those lines are still shown.
- A tree stands with its trunk, not its bounding box, on the middle axis of the column, as far as the drawing then still fits (line numbers and citations differ in width, and so do the branches). A wider tree scrolls, at first with the trunk in the middle unless that would cut off the root's line numbers.
- On phones a tree opens with the root's lines in view, line numbers included, is drawn again when the screen turns, and a tap on a line explains it as hovering does.
- The logic is chosen axiom by axiom, as philosophers name logics (K + T + B), not from a list: all fifteen logics of the modal cube can be had. Addresses keep the usual name (`l=KD45`), so old links to the seven still work. The weakest-logic analysis still compares the seven of the spec.
- Text is set in the system's sans-serif and formulas in a monospace; controls are real ones (a boxed field, segmented buttons, checkboxes) with thin lines and no rounding, which the frozen ui-19 forbids.
- Examples for logicians, at most 31, each for something else; one shows Lewis's strict implication, one the consistency operator ∘; four of them have proofs that close by identities (Leibniz's law, descriptions, necessity of identity, existence as identity). Earlier: seven examples for logicians, first-order and modal; the beginners' examples, "In words" and the plain-language explanations were removed when the audience was set to people who know logic.
- No ∴: premises are numbered in the field's margin and a line marks the conclusion. ∴ is still read, for old links.
- Sixteen symbol keys in two rows of eight, on phones too; ⥽ and ∘ have keys since they came in. The words under the symbol keys are input spellings (other → ≠, must → □, so → ⊨, consistent → ∘). They are keywords only as whole words, so Rso stays R, s, o.
- Two neighbouring words of two or more letters are English, not a formula. Formulas have a symbol or a comma there. (`Rxy abc`, one predicate with a gap among its arguments, could be parsed but is refused.) The word “therefore” is a turnstile.
- The ontological argument follows the Stanford Encyclopedia (“Ontological Arguments”, section 8), the problem of evil Mackie (Mind 1955, 200–201), Chisholm's paradox the Stanford Encyclopedia (“Deontic Logic”, 4.1).

## Where the page departs from frozen feature descriptions

These are not edited; later requests took precedence.

- ui-01: no submit button and no time limit setting; arguments are checked while typed, and more time is offered when it ran out.
- ui-04: contradictory premises are mentioned in the sentence of the verdict, not before it.
- ui-06: where domains matter, a table of all settings takes the place of the lattice.
- ui-09: for invalid arguments there is no column for the argument without each premise.
- ui-14: long proofs shown as cases have no slider.
- ui-07: strokes have the colour of the text, so they are black only in the light theme.
- ui-19: greys are used, and there is a dark theme.
- ui-26: proofs of valid arguments come at once; open trees are drawn on request.
- features.md (Compare two arguments), ui-11, ui-15 (the second argument in the address): the comparison of two arguments was removed on request, with its code and tests. Old addresses with `b=` are read without it.
- ui-01 and design: the logic is a set of axiom checkboxes, not one radio per logic, so the keys of the logic row no longer say under which logic the argument is valid; the weakest-logic answer and its lattice (ui-06) say it.
