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
