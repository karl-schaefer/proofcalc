# How it is built

Text becomes formulas, formulas go to the prover, and what the prover finds is checked
before it is shown. Everything is plain TypeScript without runtime dependencies.

```
text ─ syntax/ ─▶ Argument ─ features/ ─▶ parts of an analysis ─ ui/ ─▶ page
                                │
                 tableau/ ◀─────┴─────▶ model/
             searches for a           checks and shrinks
               countermodel            what was found
```

Folders only use those to their left: `syntax` → `model`, `tableau` → `features` → `ui`.
`logics.ts` (logics and domains) is used everywhere. One exception: `model/extract.ts`
reads a model off a branch of the tableau. `model/check.ts` shares no code with the prover.

## Where things are

| File | What it does |
| --- | --- |
| **syntax/** `lexer` `parser` | Text to `Formula` and `Argument`; `SyntaxProblem` with a position. `A ⥽ B` is read as `□(A → B)`, so nothing else knows it; `∘A` is `A ∨ ¬A` with the flag `consistent`, which only the many-valued reduction and the printer read |
| `print` | `print` for comparing formulas, `show` for readers |
| `inspect` | Questions about formulas: modal? quantified? which symbols? |
| **tableau/** `prover` | The rules and the loop that applies them |
| `state` | One branch: its worlds, terms, identities, and what is still to be done |
| `lines` | The lines of the current branch, with fast lookup |
| `points` | Branch points and backtracking |
| `guide` | Which step is the most promising next; never whether one is correct |
| `store` | Formulas and terms as numbers, so that equal ones are the same number |
| `frame` `congruence` | Accessibility closed under its conditions; which terms are equal |
| `types` | Options, limits, results and the trace |
| **model/** `check` | Is this a countermodel? The last word on every “invalid” |
| `extract` `simplify` | A model from an open branch; the same made as small as possible |
| **features/** `solve` | One query: a schedule of searches, then valid, invalid or unknown |
| `engine` | Queries of one analysis, remembered |
| `analysis` `minimal-sets` | The questions of docs/spec/features.md |
| `proof` | The prover's trace as a tree for readers |
| `base` | The base logic: classical, or a translation into it whose results are read back |
| `intuitionistic` | Intuitionistic logic by Gödel's translation into S4 |
| `intuitionistic-modal` | IK and its extensions by the standard translation into first-order logic about states |
| `many-valued` | K3, LP, FDE, Ł3, B3 and PWK by their reduction to classical logic (p true, p⁻ for p false) |
| `truth-table` | truth tables for propositional arguments in the finite-valued bases |
| `run` | All parts of an analysis in the order in which they are shown |
| `protocol` `controller` | The worker's side and the page's side of the messages |
| **ui/** `main` | The editor, shareable address, examples and page actions |
| `settings` | Logic, domain and consequence choices and their descriptions |
| `search` | The worker lifecycle, progress and streamed results |
| `results` `render` | Puts parts on the page; turns them into sentences and tables |
| `tableau-view` `tree` `outline` | Trees: layout, the drawn tree, long proofs as cases |
| `model-view` `graph` `math` | Models, drawings, formulas as shown |
| `trial` | Countermodels changed by hand, and whether the changed model is still a countermodel of the logic (by `model/check`) |
| `editor` `input` `examples` | Typing symbols; form values and addresses; the examples |
| `latex` `clipboard` | Proofs and models as LaTeX; buttons that copy |
| `vdom` | Elements as plain objects: the DOM in the page, text in tests |

## What must stay true

1. **Valid** only if every branch closed; **invalid** only with a model that passes
   `model/check.ts`; everything else is **unknown**. A limit never yields an answer.
2. The search with a bound on individuals (`maxDomain`) can only refute.
3. The guide decides the order of steps and nothing else.
4. Every line carries `dep`, the branch points it depends on. A rule that forgets one makes
   backjumping skip branches that are still open, and a wrong “valid” follows.
5. The proof on the page is the one behind the verdict, and `tests/proof-check.ts` can
   verify it line by line.
6. Text from the reader enters the page only as text (`vdom.ts`).

## How a query is answered

`solve.ts` first runs the ordinary search with small limits, then looks for models with 1,
2, 3 individuals, then runs the guided search with most of the time, and last looks for
larger models. Without quantifiers the first search always ends by itself.

Inside, `Prover.#expand` takes one branch: write the lines that are due (`#write` also
applies the rules that need no choice), then ask `#next` what to do, then `#perform` it.
When the branch closes, `Points.backjump` finds the next one the contradiction leaves open.

## Changing things

- **A logic**: any set of the nine frame conditions can be chosen on the page; `logics.ts`
  names it (`logicName`), closes it (`closure`) and gives the prover the fewest
  (`conditionsOf`). The analysis compares only the seven in `LOGICS`; to add one there,
  give it its place in `STRONGER` (`analysis.ts`) and `PLACES`, `LATTICE_EDGES` (`graph.ts`).
  A new frame condition needs `AXIOMS` and `IMPLIES`, `frame.ts` or a rule in the prover,
  `check.ts`, `tests/frames.ts` and a thought about blocking.
- **Frame conditions** come in two kinds. `Condition` holds the five of the modal cube, which the
  frozen oracles know and `Relation` closes arrows under. `FrameCondition` adds four that ask
  for worlds or identities and are rules of the prover:
  - .2 convergent: two successors of a world get a common successor (`converge` task);
  - .3 connected: of two successors u, v, uRv or u = v or vRu, a three-way branching; u = v
    merges the worlds (`#identify`, the trace line `u = v`, lines carried over by `=`);
  - CD functional: a world has at most one successor, so ◇A and ¬□A put A at every successor;
  - C4 dense: an arrow wRv gets a world between (`dense` task).
  Convergence and density create worlds without end, so these logics also have a pass with at
  most 1 to 4 worlds (`maxWorlds`), where a new world may be one already there; like the
  bounded domain it can only refute. Every arrow carries its own deps (`Relation.dep`), and
  so do merged worlds (`findDep`); a line written at a world depends on both.
- **A base logic**: a faithful translation into classical (modal, first-order) logic in
  `base.ts`, with what it fixes (logic, domains, assumptions in `Query.assume`) and how
  models and trees are read back; an evaluator of its own semantics in `tests/`.
- **A connective**: let the compiler lead. Add it to `Formula` in `ast.ts` and mend every
  `switch` that no longer covers all cases. The frozen oracles switch over `Formula` too, so a
  connective they never see may instead ride on an existing node, as @ does (`actual` on □):
  then the prover's store gives it a kind of its own (`act`), and every `case 'box'` checks it.
- **A rule of the prover**: `#write` if it needs no choice, else a `Task`. Teach
  `tests/proof-check.ts` the rule independently.
- **A question about an argument**: a function on `Engine` in `analysis.ts`, a field in
  `Results` and a line in `analyze` (`run.ts`), a view in `render.ts`.
- **An example**: `examples.ts`; its claims are checked by the tests.

## Checking

| Command | When |
| --- | --- |
| `npm run check`, `npm test` | always; under a minute |
| `npm run check:html`, `npm run test:browser` | changes to the page, editor, worker wiring or result rendering |
| `npm run audit -- <seed> <seconds>` | after changes to `tableau/`, `model/` or `solve.ts` |
| `npm run bench` | before and after changes for speed |

`tests/frames.test.ts` compares the four newer conditions with brute force over all frames of
up to four worlds (`tests/frames.ts`, its own definitions beside the frozen oracles), checks
their proofs and that the pass with few worlds misses no small countermodel. `tests/free.test.ts`
compares free logic with its classical reduction (∀x A as ∀x(E!x → A), plus ∃x E!x).

The audit generates random arguments across the seven core frame logics, domain settings
and consequence modes, and checks each answer in up to five
ways that share little or nothing with the prover: the model checker of the oracles, brute
force over small models, the proof checker, the same question in other words, and its
translation into first-order logic without any modal rules. `tests/oracles/` and
`docs/spec/` are frozen by hashes (`tests/hashes.json`); they are what the code is measured by. A change to them, or to
the hashes or the guard, makes CI wait for the owner's approval before deploying (`scripts/frozen-diff.ts`, the `frozen` environment).

The browser suite builds and serves the production modules before testing typing, proofs,
settings and share URLs, editable countermodels, and worker cancellation. Install its browser
with `npx playwright install chromium`. The HTML validator checks the source markup.
Its submit-button rule is disabled because the editor checks input automatically and also
supports Ctrl+Enter.

The guided-search suite checks line budgets on representative proofs. The budget counts
lines written across all branches, including discarded ones. Benchmarks report timings
for broader diagnosis on the machine where they run.

## Limits that are known

- Equations are only used to compare terms, not to rewrite them: the axioms of a group
  overwhelm the prover.
- Countermodels are finite with at most four individuals or what an open branch happens to
  describe; an argument whose countermodels are all infinite stays “unknown”.
