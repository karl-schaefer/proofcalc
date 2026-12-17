# Design: minimal academic page

- Black text on white; muted grey only for secondary text (line numbers, worlds,
  sources, notes). No other colour, no gradients, shadows, rounded boxes, cards,
  icons, animations, slogans or dark mode.
- One serif family from the system for text, formulas and input (Cambria, STIX
  Two, Times). Letters in formulas are italic, symbols upright.
- One column of 40rem. Proof trees may use the whole window; they shrink a little
  before they scroll.
- One stylesheet under 50 lines. Semantic HTML, keyboard usable, readable without
  CSS, usable at 375px.

## Order of the page
1. Input: one field, symbol buttons, ASCII replaced by symbols while typing.
   Enter checks, Shift+Enter starts a line. Modal settings appear only with modal
   operators and name the frame condition of each logic. The second argument and
   the time limit are folded away.
2. Answer: one sentence beginning with "Valid", "Invalid" or "Unknown", and then,
   without a further click, the proof tree or the countermodel. Contradictory
   premises are mentioned in this sentence. "Unknown" is explained.
3. Further analysis: a few plain sentences with details on demand. What says
   nothing about the argument at hand is left out. A premise is called needed only
   if the argument is valid with it.
4. Notation, then examples grouped by topic.

## Proof trees
- Columns: line number, formula centred on the axis of its branch, world (only in
  modal arguments), source lines in brackets. A small × closes a branch.
- Parents stand over the middle of their branches; subtrees are packed as tightly
  as their outlines allow. Text widths are measured with the real font.
- Closed trees show only the lines and branchings their closure needs, besides the
  premises and the denied conclusion. In S5 accessibility is not written.
- Worlds are w, v, u, t, s, r, w1, … in trees and models.
- Rule names appear on pointing at a line or through an option. Every tree can be
  stepped through and has a text version.
- A tree that is unfinished, or finished only with a bound on new individuals, says
  so.

## Formulas
`∧` and `∨` are bracketed inside each other and inside `→` and `↔`:
`p ∨ (q ∧ r)`. What is shown can be read back to the same formula.
