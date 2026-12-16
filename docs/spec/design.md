# Design: plain academic HTML

- Black text on white. No colour, gradients, shadows, rounded cards, icons,
  animations or dark mode.
- Serif body font from the system (Georgia, Times); monospace only for typed
  input.
- One column about 40em wide, like a printed paper: headings, paragraphs, plain
  tables with thin rules, underlined links. Wide figures scroll horizontally.
- Tableaux and countermodels are drawn with plain lines and text (inline SVG,
  black strokes). Every drawing has a text or table equivalent or a title.
- One stylesheet under 50 lines. Semantic HTML (`main`, `form`, `table`),
  keyboard usable, readable without CSS.
- Verdicts are words ("Valid", "Invalid", "Unknown"), never symbols or colours.
  "Unknown" is explained where it appears.
