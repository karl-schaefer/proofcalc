# Design: one narrow column, set like a book

The page does one thing: an argument goes in, and the answer appears below it. In this
order of importance it is easy to use, has little on it, and looks made by hand.

- One centred column, read from top to bottom: argument, settings, verdict, why,
  analysis. Only a drawn tree may be wider than the column.
- Two typefaces of the system: a book serif for what is read (sentences, the verdict,
  questions, the name), a monospace for what is typed or exact (the field, formulas,
  symbols, trees, tables, settings and actions). Numerals in formulas are lowered (x₁).
- Text instead of boxes: no cards, panels, icons, shadows, rounded corners, gradients,
  animations or slogans. The argument stands on a line, actions are words in brackets
  (`[ help ]`), what unfolds starts with + or -, list items with -, and group names are
  small grey capitals.
- Five greys and no other colour: background, text, accent (formulas, the verdict, what
  is chosen or pointed at), secondary text, lines. Each has a value for light and one
  for dark. The system decides between them until the reader uses `[ theme ]`.
  Text keeps a contrast of at least 4.5 to 1.
- The verdict is the one large thing on the page.
- The first page says what the calculator does, shows newcomers how to write an argument
  down, and lists the examples by group, easy ones first. This comes back with `[ help ]`.
  `[ new ]`, `[ copy link ]` and `[ help ]` appear when they have a use.
- One stylesheet under 50 lines. Semantic HTML, keyboard usable, readable without
  CSS, usable at 375px.

## For readers without logic
Nobody has to know a symbol or a technical term to begin.
- The field says what goes where; each symbol has its word below it.
- Ordinary English is noticed before it is parsed ("Socrates is human" would pass for a
  predicate with many arguments) and answered with how to write it down.
- Mistakes are named in plain words and marked in a copy of the line, but only after a
  pause, because an unfinished formula is not a mistake.
- "In words" reads the argument aloud, premise by premise, so that readers see whether
  it says what they meant. Brackets stay where English would be ambiguous.
- The verdict says what it means. Countermodels are sentences first ("F is true of 0"),
  tables on request; what circles and arrows mean, and how a proof works, stands beside them.
- Each logic and kind of domains is explained when it is chosen. The analysis consists
  of questions and answers.

## Using it
- The argument is checked while it is typed. There is no button to press; Enter starts a
  new line, for the next premise; Ctrl+Enter puts the cursor on a mistake.
- The last results stay, faded, until there are new ones, so nothing jumps or flickers.
  "Working…" and `[ stop ]` appear only if the answer takes noticeably long.
- ASCII and LaTeX become symbols while typing. The row below the field inserts a
  symbol; pointing at one says how to type it.
- Logic and consequence can be chosen when there are modal operators, domains when there
  are quantifiers too. The logic is K plus any of the axioms D, T, B, 4 and 5, one
  checkbox each, named by its frame condition (serial, reflexive, symmetric, transitive,
  euclidean) and shown with its formula. What the ticked ones imply is ticked too, marked
  [+], and goes when they go. Below stands the usual name of the result (S5 = K + T + 5,
  KD45, KB5), its frame conditions and what it says in words. Domains are words in a
  row, the chosen one underlined, each saying whether the argument is valid under it.
- The second argument appears on request. More time is offered only when time was what
  ended the search.
- The address always holds the current argument; `[ copy link ]` copies it.

## The answer
1. "Valid", "Invalid" or "Unknown" in large type and one sentence, then, without a
   further click, the countermodel or the proof. A long proof (over 60 lines) and the
   open tree of an invalid argument are closed at first and say how long they are. Contradictory premises are
   mentioned in this sentence. "Unknown" is explained.
2. The analysis, one question after the other: consistency of the premises, the
   premises (which are needed; is the argument valid without each, does each follow from
   the others?), the conclusion alone, weakest logic and domains, comparison. Short answers, with models
   on demand. Without its premise an invalid argument stays invalid, so that column is
   left out then.

A few examples, each for another thing the calculator does. They are attributed, and
their formal versions follow the literature; a note says what the letters stand for.

## Proof trees
- A proof of more than 60 lines is a list of lines with cases inside cases; a case shows
  its first formula and its length, and unfolds when it is opened. The rest is about
  drawn trees.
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
