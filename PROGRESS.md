# Progress

## Blocked
(none)

## Log
- Spec phase: skeleton, spec, oracles, 153-entry feature list, integrity test. Next: syntax-01.
- syntax-01 done: Lexer reads the Unicode connectives ¬ ∧ ∨ → ↔ □ ◇ ∀ ∃ ≠ ⊤ ⊥ and their common variants
- syntax-02 done: Lexer reads the ASCII spellings of every connective, quantifier and modal operator
- syntax-03 done: Lexer reads the LaTeX commands, ignores $ and spacing commands, and rejects unknown commands
- syntax-04 done: Lexer reads juxtaposed letters as separate names, keeps digits and primes, and finds keywords only at the start of a word
- syntax-05 done: Parser builds propositional letters and ⊤ ⊥
- syntax-06 done: Parser follows the precedence ¬□◇∀∃ over ∧ over ∨ over → over ↔
- syntax-07 done: Parser associates → to the right and ∧ ∨ ↔ to the left
- syntax-08 done: Parser accepts round, square and curly brackets without confusing [] with a bracket
- syntax-09 done: Parser reads predicates with juxtaposed arguments and with argument lists
- syntax-10 done: Parser reads function applications, nested ones included
- syntax-11 done: Parser reads identity and non-identity
- syntax-12 done: Parser reads quantifiers, including the forms (∀x)Fx and ∀x.Fx
- syntax-13 done: Parser makes a name a variable exactly when a quantifier binds it
- syntax-14 done: Parser rejects a symbol used with two arities
- syntax-15 done: Parser reports errors with the position in the source
- syntax-16 done: Parser rejects pathologically deep input with an error instead of crashing
- syntax-17 done: Arguments of the form P1, P2 ⊨ C parse, with every turnstile spelling and with no premises
- syntax-18 done: Arguments given as numbered or labelled lines parse, with the conclusion marked or last
- syntax-19 done: Argument errors (no conclusion, two conclusions, two turnstiles) are reported
- syntax-20 done: Printer writes formulas with minimal brackets
- syntax-21 done: parse(print(f)) = f on 3000 random propositional modal formulas
- syntax-22 done: parse(print(f)) = f on 3000 random first-order modal formulas with identity and functions
- syntax-23 done: printArgument output parses back to the same argument
- syntax-24 done: Negated identity prints as ≠ and negations of compound formulas are bracketed
- syntax-25 done: Comments, blank lines and trailing full stops in an argument do not change its meaning
- translation-01 done: Translation gives predicates and propositional letters a world argument and leaves identity alone
- translation-02 done: Translation turns □ and ◇ into quantifiers over accessible worlds with fresh world variables
- translation-03 done: Local consequence is translated at one designated world constant
- translation-04 done: Global consequence translates premises universally over worlds
- translation-05 done: The two-sorted evaluator agrees with the Kripke oracle on random propositional models
- translation-06 done: The two-sorted evaluator agrees with the FOML oracle on random first-order modal models
- translation-07 done: Translated formulas keep object quantifiers and terms unchanged
- translation-08 done: Modal depth and modality detection are computed for arguments
- prop-01 done: Formula store shares identical subformulas and substitutes terms for variables
- prop-02 done: Tableau decides formulas with ¬ and ∧ as the truth tables do
- prop-03 done: Tableau decides formulas with ∨ and →
- prop-04 done: Tableau decides formulas with ↔, ⊤ and ⊥
- prop-05 done: A closed tableau yields valid and an open saturated branch yields invalid
- prop-06 done: Tableau agrees with truth tables on 100000 random propositional formulas
- prop-07 done: Tableau agrees with truth tables on 5000 random arguments with several premises
- prop-08 done: Line and time limits give unknown
- prop-09 done: The trace records every line with its rule and source lines, and every branch with its status
- prop-10 done: The nine propositional rules each have the branches given in the specification
- prop-11 done: Classical textbook theorems (Peirce, excluded middle, De Morgan, contraposition) are proved
- prop-12 done: Long conjunctions, disjunctions and biconditional chains are decided within the default limits
- prop-13 done: A branch that exceeds its limit does not stop an open branch elsewhere from giving invalid
- modal-01 done: K: box and diamond rules decide K-theorems and non-theorems
- modal-02 done: K: tableau agrees with brute-force Kripke oracle on 3000 random formulas up to modal depth 3
- modal-03 done: D: tableau agrees with brute-force Kripke oracle on 2000 random formulas and always terminates
- modal-04 done: T: tableau agrees with brute-force Kripke oracle on 2000 random formulas and always terminates
- modal-05 done: B: tableau agrees with brute-force Kripke oracle on 2000 random formulas and always terminates
- modal-06 done: K4: tableau agrees with brute-force Kripke oracle on 2000 random formulas and always terminates
- modal-07 done: S4: tableau agrees with brute-force Kripke oracle on 2000 random formulas up to modal depth 3 and always terminates
- modal-08 done: S5: tableau agrees with brute-force Kripke oracle on 2000 random formulas up to modal depth 3 and always terminates
- modal-09 done: Every one of the 32 combinations of frame conditions agrees with the oracle on random formulas and terminates
- modal-10 done: Blocking ends infinite chains such as □◇p and ◇p in transitive frames
- modal-11 done: Euclidean frames use a single cluster and stay small
- modal-12 done: Global consequence agrees with the Kripke oracle in all seven named logics
- modal-13 done: Global consequence agrees with the Kripke oracle for the other frame combinations
- modal-14 done: Modal arguments with several premises agree with the oracle
- modal-15 done: The trace shows access lines and the world of every formula
- modal-16 done: Textbook modal theorems and non-theorems of each named logic get the expected verdicts
- modal-17 done: The frame relation on a branch is the closure of the created arrows under the frame rules
- modal-18 done: Serial successors are created only where a necessity needs one
- modal-19 done: Witness rules are skipped when an accessible world already has the line
- modal-20 done: Verdicts are monotone along the inclusions between the named logics
- model-01 done: The checker evaluates connectives, modalities, quantifiers, identity and functions like the oracle on random models
- model-02 done: The checker rejects models outside the frame class and models that do not refute the argument
- model-03 done: Countermodels are extracted from open branches with the frame relation closed
- model-04 done: Blocked worlds are redirected to their blockers in the countermodel
- model-05 done: Serial frames get loops on worlds without successors
- model-06 done: Every countermodel for random modal formulas passes the checker and the oracle in all 32 frame combinations
- model-07 done: Every countermodel for random global arguments passes the checker
- model-08 done: Simplification removes unreachable and redundant worlds
- model-09 done: Simplification removes unnecessary arrows and atoms while keeping the frame conditions
- model-10 done: Simplified countermodels for □p ⊨ p in K have one world without arrows
- model-11 done: A model that fails the check is never reported as invalid
- model-12 done: Countermodel extraction gives the same truth values for every line of the open branch
- model-13 done: Models found for first-order arguments have constant domains and rigid function tables
- fo-01 done: Universal formulas are instantiated with every ground term, and one constant is introduced if there is none
- fo-02 done: Existential formulas get a new constant unless a term already witnesses them
- fo-03 done: Quantifier arguments on the curated list marked valid are proved
- fo-04 done: Quantifier arguments on the curated list marked invalid get a checked countermodel
- fo-05 done: The finite-witness pass finds countermodels where the plain tableau would not terminate
- fo-06 done: Arguments that need infinitely many individuals or exceed limits give unknown, never valid
- fo-07 done: Congruence closure makes identity reflexive, symmetric, transitive and congruent
- fo-08 done: Atoms that differ only in identical terms close a branch
- fo-09 done: Identity and function arguments on the curated list marked valid are proved
- fo-10 done: Identity and function arguments on the curated list marked invalid get a checked countermodel
- fo-11 done: First-order modal arguments on the curated list marked valid are proved with constant domains
- fo-12 done: First-order modal arguments on the curated list marked invalid get a checked countermodel
- fo-13 done: The Barcan formula and its converse are valid in all named logics
- fo-14 done: Necessity of identity and distinctness holds for rigid terms
- fo-15 done: No random first-order argument gets a verdict contradicted by the finite-model oracle
- fo-16 done: No random first-order modal argument gets a verdict contradicted by the finite-model oracle
- fo-17 done: The time limit is respected on hard first-order input
- fo-18 done: Function symbols generate new terms fairly, so that later instances are still reached
- fo-19 done: Branching first-order arguments are decided without exhausting the line limit
- fo-20 done: Vacuous and shadowed quantifiers are handled correctly
- features-01 done: Validity query returns valid, invalid with a countermodel, or unknown with the reason
- features-02 done: Queries are cached by premise set, conclusion, logic and mode
- features-03 done: Joint satisfiability reports consistent premises with a model
- features-04 done: Inconsistent premises produce a warning
- features-05 done: Minimal premise sets match brute force over all subsets on random propositional arguments
- features-06 done: Minimal premise sets match brute force over all subsets on random modal arguments
- features-07 done: Subset search prunes with known results and countermodels
- features-08 done: Unknown subqueries mark minimal premise sets as possibly incomplete or not minimal
- features-09 done: Minimal logic returns the weakest named logics in which the argument is valid
- features-10 done: Minimal logic matches checking all seven logics on random modal arguments
- features-11 done: Minimal logic reports incomparable minima and arguments invalid even in S5
- features-12 done: Minimal logic is skipped for arguments without modal operators
- features-13 done: Dropped premise gives a checked countermodel for each premise that is needed
- features-14 done: Premise independence says for each premise whether the others entail it
- features-15 done: Conclusion alone reports a logically valid conclusion
- features-16 done: Conclusion alone reports a contradictory conclusion
- features-17 done: Comparison reports both verdicts and entailment between the conclusions
- features-18 done: Comparison reports whether each premise set entails the other
- features-19 done: The full analysis runs features 1 to 8 and emits results one by one
- features-20 done: The tableau is produced on demand for the validity query
- features-21 done: Worker protocol returns analysis parts and tableau for a request
- features-22 done: The controller kills a silent worker after the watchdog time and reports unknown
- features-23 done: Deadlines make every query of an analysis finish with unknown instead of hanging
- features-24 done: Global mode applies to all features
- features-25 done: An analysis of a non-modal argument uses the same answers in every logic
- features-26 done: Duplicate premises are reported once and do not confuse subset search
- features-27 done: Arguments without premises are analysed without premise features
- ui-01 done: The page has a form with argument, logic, consequence mode, time limit and a labelled submit button
- ui-02 done: Input errors are shown with the line and a marker at the position
- ui-03 done: Validity result states Valid, Invalid or Unknown in words and explains unknown
- ui-04 done: The premise satisfiability warning is shown before the verdict
- ui-05 done: Minimal premise sets are listed by premise number
- ui-06 done: Minimal logic is shown with a lattice of the seven logics marked in words
- ui-07 done: Countermodel world graph is drawn as inline SVG with black strokes and a title
- ui-08 done: Countermodel tables list worlds, arrows, domain, constants, functions and extensions
- ui-09 done: Dropped premise and independence results are listed per premise with countermodels on demand
- ui-10 done: Conclusion alone result is shown
- ui-11 done: The second argument can be entered and the comparison is shown as a table
- ui-12 done: Tableau layout places branches side by side without overlapping text
- ui-13 done: Tableau view draws lines and formulas in modal notation and marks closed and open branches
- ui-14 done: Tableau view replays step by step with previous, next and show all
- ui-15 done: Shareable URL encodes argument, comparison, logic and mode and restores them
- ui-16 done: Worked examples fill the form and all of them parse
- ui-17 done: A short help text explains the accepted notation
- ui-18 done: The page is semantic, usable by keyboard and readable without the stylesheet
- ui-19 done: The design uses one stylesheet under 50 lines without colours, shadows, rounded corners or animations
- ui-20 done: All text from user input is escaped in the rendered page
- ui-21 done: The build output contains every module the page and worker import
- ui-22 done: The worker runs the prover so that the page stays responsive, with a stop button
- ui-23 done: Tables of minimal premise sets and comparison use thin rules and header cells
- ui-24 done: Logic lattice is drawn as inline SVG with plain lines
- ui-25 done: World graphs show reflexive loops and two-way arrows legibly
- ui-26 done: Tableau is computed only when the reader asks for it
- ui-27 done: Submitting with Ctrl+Enter runs the analysis and progress is announced
- Redesign: proof trees laid out in columns and pruned, answer first, further analysis in sentences, typing of symbols, 37 new examples.
  Design rules are in docs/spec/design.md (rewritten on request), decisions and conflicts with frozen features in docs/DECISIONS.md.
- Second redesign and refactoring: checking while typing, logic keys with verdicts, tree slider, 8 examples instead of 37, faster search.
  One worker stream instead of three commands; main.ts split into editor, tree and model views. Decisions in docs/DECISIONS.md.
- Domains as a setting (constant, growing, shrinking, varying) and weakest pairs of logic and domains; finite models with function symbols; searches about ten times faster.
  Two columns, every question of the feature list answered, examples corrected after their sources.
- Guided search: steps are chosen by what stands against a model of the branch. A cosmological argument with seven premises, out of reach before, takes about a second.
  Checked against the oracles and line by line in tests/guided.test.ts; reasons in docs/DECISIONS.md.

Second redesign of the page (results.ts and outline.ts are new): examples and notation fill the place of the answer until there is one,
the analysis is no longer buried under long proofs, and these are lists of cases that unfold. The verdict's own search now provides the proof.

Verification and clean-up: the prover split into rules, branch state and backtracking (same searches, line by line); minimal sets in their own file with fewer queries.
New: `npm run audit` and `npm run bench`, Pelletier's problems as tests, docs/ARCHITECTURE.md. Fixed: old results no longer look like the answer while a new search runs or after Stop.

Third redesign of the page, after a plain start page: one narrow monospace column, light and dark, text instead of boxes, examples in groups.
Italics and thin spaces in formulas are gone (math.ts, tableau-view.ts and tree.ts became simpler); tests check the greys and their contrast.

The page for readers without logic: words.ts reads arguments aloud, English input is noticed and answered, mistakes, models and proofs are explained in sentences.
Enter starts a new line (Ctrl+Enter goes to a mistake); three beginners' examples replace the reduction law.

Less text: a short example instead of paragraphs on the first page, one-line verdicts ("Counterexample: …"), shorter notes and explanations;
the counterexample stands directly under the verdict, and a rule divides the answer from the further analysis.

The logic is K plus checkboxes for D, T, B, 4, 5, named by frame condition; implied axioms are ticked [+]; any of the fifteen logics of the modal cube, by its usual name.
Prose in a book serif, formulas and controls in monospace; a larger verdict; the axiom table shows each formula.
A cleaner, modern look: system sans-serif, a boxed field with the symbol bar joined below, segmented buttons, real checkboxes, plain-word actions, a bold verdict.
For logicians: no ∴ (numbered premises and an inference line in the field), typeable key words (other → ≠), technical verdicts and headings, model tables, models for the conclusion alone, seven expert examples; words.ts removed.
The second argument and comparison removed; propositional models are satisfying and falsifying structures (true/false); axioms are toggle keys; the analysis is a list of rows.
The field margin is found by class, so extensions such as LanguageTool that add elements beside the field no longer freeze the numbering; grammar extensions are told to leave the field alone.
New frame conditions .2 (convergent), .3 (connected, with world identity), CD (functional), C4 (dense): S4.2, S4.3, K4.3 and 73 more names; a pass with at most four worlds finds their finite countermodels; brute-force tests over frames of four worlds.
Positive free logic for first-order arguments: classical or free, E! for existence, checked against the classical reduction.
Free modal logic made explicit (varying domains read as free logic, E! counts for the weakest-logic search); examples for free logic, free modal logic and function countermodels, each with a visible line on what it shows; larger small labels and a full-contrast placeholder.
LP (Priest) as a Values setting for every argument, decided by a classical reduction and checked by LP's own semantics; examples Drinker paradox, Necessitism, Diodorean necessity, Explosion and Russell's paradox in four groups.
Intuitionistic logic (IQC with growing domains, CD with constant ones) by Gödel's translation, with proofs in signed T/F form and Kripke countermodels, checked by Kripke semantics; a Base row (classical, intuitionistic, LP); the settings described in sentences without ·.
Intuitionistic domains explained and ordered (growing for IQC first, constant for CD); domain choices carry their meaning as titles; world graphs as tight as what they draw; example groups in three columns; disabled choices dimmed.
K3 and FDE beside LP (one reduction); the actuality operator @ (local consequence; unknown with global); intuitionistic modal logic IK and its extensions by translation into first-order logic about states; LaTeX export of proofs and models; every base works with every kind of argument, and the two combinations without a semantics here give unknown with a reason and are greyed out. Audit seed 6262: 0 wrong.
@ and ⊥ keys in the symbol row (14 keys, 7 per row on phones); "actually" becomes @ while typing; the help says which combinations are not available and why.
- Editable countermodels (click a letter's value; the page says whether it is still a countermodel), a print button, IK proofs read back as signed lines at states with ≤ and R arrows and named conditions, and IT/IS4/IS5 with reflexivity built into the translation (IS4's 4 axiom: 3.3 s → 27 ms). Fitch-style natural deduction noted as an idea for later in DECISIONS.md.
- Trees on phones open with the root's lines in view, redraw on rotation and explain a line on a tap; the text version and long proofs number cases by their place (2.1) and say which lines close each branch, equations included.
  "Unknown" names what stopped the search (time only if it ran out; otherwise the limit and the small models ruled out); a countermodel failing the check no longer ends the search early.
  The freeze is enforced: CI compares frozen files with the previous commit and waits for the owner's approval (environment `frozen`); CODEOWNERS and Claude deny rules. Four examples whose proofs close by identities.

SEP check (possibilism-actualism, modal logic, origins): 45 formulas from the entries agree with the solver. Diodorean example corrected: Prior conjectured S4, Geach found ◇□p → □◇p, linear time gives S4.3 (Dummett and Lemmon 1959, Bull 1965), not S4.2. Barcan example credits Barcan 1946 and Kripke 1963.
Strict implication: A ⥽ B (also "strictly", \strictif) is read as □(A → B), between ↔ and → in binding, to the right; proofs show the □ form. Example "Strict implication" (Lewis), tests/strict.test.ts.
Consistency operator ∘ (also "consistent", \circ): ∘A says A is classical; over LP it is LFI1, over K3 determinedness. Stored as flagged A ∨ ¬A; the reduction reads the flag, and its falsity mark is now p⁻. Example "Gentle explosion", tests/consistency.test.ts.
Countermodels can be changed again and more: values in every base but intuitionistic (both and neither in K3, LP, FDE), extension and anti-extension tuples, arrows, what exists; worlds and individuals added or removed; reset; LaTeX of the current model. The verdict (src/ui/trial.ts, by model/check) says when a change leaves the logic (frame condition, domains, K3 glut, LP gap). tests/trial.test.ts, browser test for arrows.
Keys for ⥽ (strictly) and ∘ (consistent): sixteen keys, two rows of eight everywhere. Clean-up: range, tuples and isManyValued shared instead of copied; exports nothing else uses made local; empty src/translate removed; local preview config ignored.
Empty domains and serious actualism as options for non-constant domains (prover rules, checker, extraction, settings, address e=1/s=1, verdict wording); examples "Serious actualism" (Plantinga) and "Empty worlds" (Kripke); tests/actualism.test.ts with a random check that the options move validity the right way.
Freeze guard: CI now compares frozen files with the last deployed commit (Actions API), not the previous push.
Serious actualism covers identity (Williamson’s being constraint), so without modal operators it is negative free logic proper; intuitionistic proofs say they are read off Gödel’s translation; T is also called M.
Ł3, B3 (Bochvar) and PWK (Halldén) as bases, checked against their own truth tables; examples "Future contingents" and "Meaningless conjunct".
Truth tables for propositional arguments in classical logic and the finite-valued bases, with counterexample rows in bold.
