# Design: one clean, modern column

The page does one thing: an argument goes in, and the answer appears below it. In this
order of importance it is easy to use, has little on it, and looks clean and modern
without looking generated.

- One centred column, read from top to bottom: argument, settings, verdict, why,
  analysis. Only a drawn tree may be wider than the column.
- Two typefaces of the system: its sans-serif for everything read, a monospace for
  formulas (the field, symbols, trees, tables). Numerals in formulas are lowered (x₁).
- Thin lines instead of cards: no shadows, rounded corners, gradients, animations,
  icons or slogans. The field is a box with the row of symbols joined below it;
  settings are rows divided by lines; choices are segmented buttons, the chosen one
  filled; axioms are toggle keys like the symbol keys. Actions are plain grey words (`help`), what unfolds
  starts with ▸ or ▾, group names are small grey capitals.
- Five greys and no other colour: background, text, accent (formulas, the verdict, what
  is chosen or pointed at), secondary text, lines. Each has a value for light and one
  for dark. The system decides between them until the reader uses `theme`.
  Text keeps a contrast of at least 4.5 to 1.
- The verdict is the one large thing on the page.
- The first page is the field, the examples by group and the notation. It comes back
  with `help`.
  `new`, `copy link` and `help` appear when they have a use.
- One stylesheet under 50 lines. Semantic HTML, keyboard usable, readable without
  CSS, usable at 375px.

## For logicians
The readers know logic. The page uses its vocabulary and explains little.
- Premises are numbered in a margin and a line stands above the conclusion, as in
  natural deduction; in the one-line form (p, q ⊨ r) the turnstile does this. No ∴.
- Each symbol key has a word below it (not, and, or, implies, iff, all, some, same,
  other, must, can, so); typing the word gives the symbol.
- Ordinary English is noticed before it is parsed ("Socrates is human" would pass for a
  predicate with many arguments). Syntax errors are the parser's, marked in a copy of
  the line, after a pause, because an unfinished formula is not a mistake.
- Verdicts are one line: "Falsifying structure: p true; q false", "Countermodel, evaluated at
  w:", "The premises are unsatisfiable." Models are tables: D, constants, function
  values, extensions, accessibility.
- The analysis is headed by its technical names: joint satisfiability, minimal premise
  sets or independence, conclusion alone (valid, unsatisfiable or contingent, with a
  model and a countermodel where they exist), minimal logic. In propositional logic
  models are structures that make sentence letters true or false: "Satisfying
  structure", "Falsifying structure". The analysis is a list of rows, the topic on the
  left, the answer on the right.

## Using it
- The argument is checked while it is typed. There is no button to press; Enter starts a
  new line, for the next premise; Ctrl+Enter puts the cursor on a mistake.
- The last results stay, faded, until there are new ones, so nothing jumps or flickers.
  "Working…" and `stop` appear only if the answer takes noticeably long.
- ASCII and LaTeX become symbols while typing. The row below the field inserts a
  symbol; pointing at one says how to type it.
- The base (classical, intuitionistic, K3, LP, FDE) can be chosen for every argument.
  Intuitionistic with modal operators is intuitionistic modal logic (IK and its extensions),
  propositional; a choice that does not fit the argument is greyed out and says why (intuitionistic
  with @ or with quantified modal formulas; global consequence with @). The meaning of the
  settings is said in sentences, without separators such as ·.
- Logic and consequence can be chosen when there are modal operators, domains when there
  are quantifiers too. The logic is K plus any of the axioms D, T, B, 4 and 5, one
  toggle key each, showing its letter and frame condition (serial, reflexive, symmetric,
  transitive, euclidean); its formula is the key's title. What the ticked ones imply is ticked too, greyed
  out, and goes when they go. Below stands the usual name of the result (S5 = K + T + 5,
  KD45, KB5), its frame conditions and what is implied. Domains are segmented
  buttons, each saying whether the argument is valid under it.
- There is one argument at a time. More time is offered only when time was what
  ended the search.
- The address always holds the current argument; `copy link` copies it.
- Proofs and countermodels have a `LaTeX` button that copies them for a paper: proofs as
  forest trees, models as sets.
- `print` prints the argument, its settings, the answer, the proof or countermodel and the
  analysis, unfolded, without the form.
- In a classical countermodel the values of sentence letters can be clicked to change them;
  a line says what each premise and the conclusion are then, and whether it is still a
  countermodel.

## The answer
1. "Valid", "Invalid" or "Unknown" in large type and one sentence, then, without a
   further click, the countermodel or the proof. A long proof (over 60 lines) and the
   open tree of an invalid argument are closed at first and say how long they are. Contradictory premises are
   mentioned in this sentence. "Unknown" is explained.
2. The analysis, one question after the other: consistency of the premises, the
   premises (which are needed; is the argument valid without each, does each follow from
   the others?), the conclusion alone, weakest logic and domains. Short answers, with models
   on demand. Without its premise an invalid argument stays invalid, so that column is
   left out then.

A few examples, each for another thing the calculator does, in five groups: first-order
(with function symbols), free, modal, intuitionistic and many-valued. Under each title a grey line says what it shows.
They are attributed, and their formal versions follow the literature; a note says what
the letters stand for.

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
