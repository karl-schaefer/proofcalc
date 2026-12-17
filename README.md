# proofcalc

A logic calculator for philosophers that runs entirely in the browser:
propositional, first-order (identity, functions) and normal modal logic with
constant, growing, shrinking or varying domains. <https://karl-schaefer.github.io/proofcalc/>

Every answer is *valid* (with a proof), *invalid* (with a checked
countermodel) or *unknown*.

    npm ci            # needs Node 24.12 or later; TypeScript is the only dependency
    npm start         # build and open on http://localhost:4173/
    npm run check     # typecheck
    npm test
    npm run audit     # random arguments, each answer checked independently
    npm run bench     # times

To work on it, start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): a map of the
code, what must stay true, and how to change things. Specification: `docs/spec/`; reasons
for decisions: `docs/DECISIONS.md`.

Licence: BSD-2-Clause.
