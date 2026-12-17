# Design: minimal academic page

- Black on white; grey only for secondary text, thin rules and keys. No other colour,
  no gradients, shadows, rounded boxes, cards, icons, animations, slogans or dark mode.
- The system's sans serif for the page, a serif (Cambria, STIX Two, Times) for
  formulas, models and trees. Letters in formulas are italic, symbols upright.
- One column of 44rem. Proof trees may use the whole window; they shrink a little
  before they scroll.
- One stylesheet under 50 lines. Semantic HTML, keyboard usable, readable without
  CSS, usable at 375px.

## Using it
- The argument is checked while it is typed. There is no button to press; Enter checks
  at once and, if there is an error, puts the cursor on it. Shift+Enter starts a line.
- The last results stay, faded, until there are new ones, so nothing jumps or flickers.
  "Working…" and Stop appear only if the answer takes noticeably long.
- ASCII and LaTeX become symbols while typing. The keys below the field show each
  symbol and how to type it.
- Modal settings appear only with modal operators. The logics are keys in a row, and
  each says whether the argument is valid in it.
- The second argument appears on request. More time is offered only when time was what
  ended the search.
- The address always holds the current argument.

## Order of the page
1. Input.
2. Answer: "Valid", "Invalid" or "Unknown" in large type and one sentence, then,
   without a further click, the proof tree or the countermodel. Contradictory premises
   are mentioned in this sentence. "Unknown" is explained.
3. Analysis: a few plain sentences by topic (premises, consistency, conclusion, logic,
   second argument), with details on demand. What says nothing about the argument at
   hand is left out. A premise is called needed only if the argument is valid with it.
4. A few examples, each for another thing the calculator does; then the notation.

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
- A tree that is unfinished, or finished only with a bound on new individuals, says
  so.

## Formulas
`∧` and `∨` are bracketed inside each other and inside `→` and `↔`:
`p ∨ (q ∧ r)`. What is shown can be read back to the same formula.
