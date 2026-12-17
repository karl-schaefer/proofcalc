# Design: minimal academic page

- Black on white; grey only for secondary text, thin rules and keys. No other colour,
  no gradients, shadows, rounded boxes, cards, icons, animations, slogans or dark mode.
- The system's sans serif for the page, a serif (Cambria, STIX Two, Times) for
  formulas, models and trees. In formulas letters are italic, symbols upright, numerals
  lowered (x₁), and thin spaces separate arguments and a quantifier from a letter.
- On wide windows two columns: argument, settings and examples on the left, the answer
  on the right, so that both stay in view. On narrow ones a single column: argument,
  answer, examples, notation.
- One stylesheet under 50 lines. Semantic HTML, keyboard usable, readable without
  CSS, usable at 375px.

## Using it
- The argument is checked while it is typed. There is no button to press; Enter checks
  at once and, if there is an error, puts the cursor on it. Shift+Enter starts a line.
- The last results stay, faded, until there are new ones, so nothing jumps or flickers.
  "Working…" and Stop appear only if the answer takes noticeably long.
- ASCII and LaTeX become symbols while typing. The keys below the field show each
  symbol and how to type it.
- Logic and consequence can be chosen when there are modal operators, domains when there
  are quantifiers too. Logics and domains are keys in a row, and each says whether the
  argument is valid under it.
- The second argument appears on request. More time is offered only when time was what
  ended the search.
- The address always holds the current argument; "Copy link" copies it.

## The answer
1. "Valid", "Invalid" or "Unknown" in large type and one sentence, then, without a
   further click, the proof tree or the countermodel. Contradictory premises are
   mentioned in this sentence. "Unknown" is explained.
2. The analysis, one question after the other: consistency of the premises, premises
   needed, each premise (valid without it? does it follow from the others?), the
   conclusion alone, weakest logic and domains, comparison. Short answers, with models
   on demand. Without its premise an invalid argument stays invalid, so that column is
   left out then.
3. The notation; it is open while there is no argument.

A few examples, each for another thing the calculator does. They are attributed, and
their formal versions follow the literature; a note says what the letters stand for.

## Proof trees
- Columns: line number, formula centred on the axis of its branch, world (only in
  modal arguments), source lines in brackets. A small × closes a branch.
- Parents stand over the middle of their branches; subtrees are packed as tightly
  as their outlines allow. Text widths are measured with the real font.
- Closed trees show only the lines and branchings their closure needs, besides the
  premises and the denied conclusion. In S5 accessibility is not written.
- Worlds are w, v, u, t, s, r, w1, … in trees and models.
- A slider goes through the tree line by line and stays in view with long trees.
  Pointing at a line says where it comes from and marks the lines it cites. Every tree
  has a text version.
- A tree that is unfinished, or finished only with a bound on the number of
  individuals, says so.

## Formulas
`∧` and `∨` are bracketed inside each other and inside `→` and `↔`:
`p ∨ (q ∧ r)`. What is shown can be read back to the same formula.
