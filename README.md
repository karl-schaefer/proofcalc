# proofcalc

A logic calculator for philosophers that runs entirely in the browser:
propositional, first-order (identity, functions) and normal modal logic with
constant, growing, shrinking or varying domains. <https://karl-schaefer.github.io/proofcalc/>

Every answer is *valid* (with a proof tree), *invalid* (with a checked
countermodel) or *unknown*.

    npm ci
    npm run check   # typecheck
    npm test
    npm run build   # into dist/

Specification: `docs/spec/`. Licence: BSD-2-Clause.
