# proofcalc
Browser-only logic calculator for philosophers. Spec: docs/spec/ (read the file for the area you touch).
Map of the code, invariants and how to change things: docs/ARCHITECTURE.md. Reasons: docs/DECISIONS.md.

## Commands
- npm test (node --test), npm run check (tsc --noEmit), npm run build (tsc -> dist/)
- npm run check:html (validate index.html), npm run test:browser (Playwright, install Chromium once with npx playwright install chromium)
- npm start (build and serve), npm run audit -- <seed> <seconds> (random arguments, after any change to src/tableau, src/model or solve.ts), npm run bench (times)

## Rules
- Only erasable TypeScript; imports end in .ts. No runtime dependencies.
- valid = closed tableau; invalid = countermodel that passes src/model/check.ts; otherwise unknown.
- Limits and timeouts give unknown, never a guess or a crash.
- Design: docs/spec/design.md. One clean modern column, system sans-serif with monospace formulas, light and dark, five greys; no colour, no frameworks.
- No code from github.com/wo/tpg (GPL-3.0). This project is BSD-2-Clause.
- docs/spec/, tests/oracles/, tests/features.frozen.json and LICENSE are frozen (hashes in tests/hashes.json); changing them, the hashes or the guard makes CI wait for the owner's approval.

## Sweep routine
1. Read PROGRESS.md and git log -15; run npm test.
2. Pick the first feature in feature_list.json with passes=false.
3. Write its test, implement, run all checks.
4. Set only its passes field to true; append 2-3 lines to PROGRESS.md; commit.
