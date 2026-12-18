# proofcalc

A logic calculator for philosophers that runs entirely in the browser.
[Open proofcalc](https://karl-schaefer.github.io/proofcalc/).

Every answer is *valid* (with a proof), *invalid* (with a checked
countermodel) or *unknown*. Type one premise per line and put the conclusion
last, or enter an argument on one line, such as `p → q, p ⊨ q`.

- Classical propositional and first-order logic with identity and functions, plus positive free logic.
- Normal modal logic with selectable frame conditions, four domain settings, and the actuality operator `@` for local consequence.
- Intuitionistic propositional and first-order logic, propositional intuitionistic modal logic (IK and extensions), and the many-valued logics K3, LP, and FDE.

Explore which premises are needed, change truth values in classical countermodels,
and share an argument and its settings by URL. Proofs and countermodels can be
copied as LaTeX, and results can be printed.

Development requires Node 24.12 or later. The browser app has no runtime dependencies.

    npm ci
    npm start                           # serve http://localhost:4173/
    npm run check                       # typecheck
    npm run check:html                  # validate the page
    npm test                            # core tests and search budgets
    npx playwright install chromium     # one-time browser setup
    npm run test:browser                # build and exercise the browser app
    npm run audit                       # independently check random verdicts
    npm run bench                       # show verdict and analysis timings

To work on it, start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): a map of the
code, what must stay true, and how to change things. Specification: `docs/spec/`; reasons
for decisions: `docs/DECISIONS.md`.

Licence: BSD-2-Clause.
