# Build plan: logic calculator for philosophers

> Historical: the plan the first version was built from. For the present state see [ARCHITECTURE.md](ARCHITECTURE.md).

16 Dec 2026 · @Lars

## Decisions

A browser-only logic calculator for philosophers, built by Claude Code from the terminal in one autonomous sweep, plain academic design, BSD-2-Clause license.

**Logics**

- Classical propositional logic; first-order logic with identity and function symbols.
- Normal modal propositional logics K, D, T, B, K4, S4, S5 (frame conditions reflexive, serial, symmetric, transitive, euclidean).
- First-order modal logic with constant domains and rigid terms, as in Treeproof.
- Local consequence by default; global as an option.

**Engine**

- Modal input is translated into two-sorted first-order logic (worlds, objects).
- One handwritten tableau prover on the translation; frame conditions are rules, not axioms.
- Tableau shown in modal notation (w:□A, wRv); countermodels read off open, fully expanded branches.
- A small countermodel checker verifies every countermodel before “invalid” is shown. It doubles as a test oracle.
- Every result is valid, invalid or unknown (timeout). Never a guess.
- Not in v1: model finder, proof checker, varying domains, non-rigid terms, descriptions, natural deduction.

**Features**

1. Validity
2. Joint satisfiability of the premises (checked first; warns on inconsistency)
3. Minimal premise sets
4. Minimal logic
5. Countermodel per dropped premise
6. Premise independence
7. Conclusion alone (valid by itself, or contradictory?)
8. Compare two arguments
9. Tableau on demand

**Design: plain academic HTML**

- Black text on white. No colour, gradients, shadows, rounded cards, icons, animations or dark mode.
- Serif body font from the system (Georgia, Times); monospace only for typed input.
- One column, about 40em wide, like a printed paper. Headings, paragraphs, plain tables with thin rules, underlined links.
- Tableaux and countermodels drawn with plain lines and text (inline SVG, black strokes).
- One stylesheet under 50 lines. Semantic HTML (`main`, `form`, `table`), keyboard usable, readable without CSS.

**License:** BSD-2-Clause (short, permissive). Treeproof’s code is GPL-3.0, so no code may be copied from it; ideas are fine.

## Stack

One dependency: the TypeScript compiler. No framework, no bundler, no test library.

| Part | Choice | Why |
| --- | --- | --- |
| Language | TypeScript, erasable syntax only (no `enum`, no namespaces, no parameter properties) | Types catch the agent’s mistakes; Node can run the files directly |
| Runtime for tests | Node.js current LTS | Runs `.ts` files natively by stripping types (stable since Node 24.12) |
| Tests | `node --test` (built in) and `node:assert` | No test framework to install; random-formula tests use a small seeded generator written in the repo |
| Typecheck and build | `tsc` (only dev dependency) | `tsc --noEmit` checks; `tsc` emits plain `.js` ES modules into `dist/` for the browser |
| Browser | Native ES modules, a module Web Worker for the prover | No bundler needed; the page stays responsive and timeouts kill the worker |
| UI | Hand-written HTML, one CSS file, DOM APIs, inline SVG | Matches the plain academic design |
| Hosting | GitHub Pages, deployed by one GitHub Actions workflow | Free, no server |

**tsconfig essentials:** `strict`, `target esnext`, `module nodenext`, `erasableSyntaxOnly`, `verbatimModuleSyntax`, `rewriteRelativeImportExtensions` (imports are written as `./file.ts`, emitted as `./file.js`).

**package.json scripts:** `test` = `node --test`, `check` = `tsc --noEmit`, `build` = `tsc`, `serve` = any static server for local viewing (e.g. `npx serve dist`, not a dependency).

## How the one sweep works

One short human checkpoint (the spec), then one autonomous, resumable sweep to the finished project. A literally uninterrupted run is not possible on Pro: the five-hour session limit and the weekly limit will pause it several times. The setup below makes each pause harmless.

**Anthropic’s long-running agent pattern**

Each new context starts without memory of the previous one, so the state lives in files, not in the conversation:

- `feature_list.json`: every testable feature with a `passes` flag. The agent may only flip `passes`; it never edits or deletes entries.
- `PROGRESS.md`: a short log the agent appends to after each feature (done, next, open problems).
- Git: one commit per feature, so any state can be recovered.
- Each working stretch starts the same way: read `PROGRESS.md` and `git log`, run the tests, pick the next unfinished feature, implement it, test it, commit, update the files.

**What keeps the sweep honest**

- `/goal`: a separate model checks a stated condition after every turn and sends Claude back to work until it holds.
- A `Stop` hook runs the tests; if they fail (exit code 2), Claude cannot end its turn.
- `deny` rules make the spec, the oracles and the frozen feature list read-only. Deny rules hold in every permission mode, including auto mode.
- Auto mode (the default for terminal sessions) lets Claude work without asking for each command, while a classifier blocks risky actions.

**The three phases**

1. **Spec phase (interactive, one session, you review):** Claude writes `docs/spec/`, `feature_list.json`, the test oracles, the project skeleton and the deploy workflow. You read the spec and the feature list; this is the one place your review matters most. Then commit and freeze.
2. **The sweep (autonomous):** one prompt with `/goal`. Claude works through the feature list until every feature passes and all checks are green. When a usage limit pauses it, run `claude --continue` after the reset and type `continue`.
3. **Final review:** you try worked examples in the browser, skim `PROGRESS.md`, and share the link.

## Setup checklist for Claude on your PC

Hand this list to Claude using your computer. It takes about 20 minutes; steps marked (you) need your own login or approval.

1. Install Git and Node.js (current LTS, 24.12 or newer). On Windows, either works natively; WSL2 additionally allows Claude Code’s sandbox.
2. Install Claude Code using the install command on Anthropic’s Claude Code docs page.
3. (you) Run `claude` in a terminal and log in with your Claude Pro account. Confirm no `ANTHROPIC_API_KEY` environment variable is set, or the API is billed instead of your plan.
4. (you) Create a public GitHub repository, e.g. `proofcalc`, with no template files. In Settings → Pages, set the source to GitHub Actions.
5. Clone it into a folder such as `~/code/proofcalc` and `cd` into it.
6. Optional (you): install the GitHub CLI (`gh`) and run `gh auth login`, so Claude can push and check workflow runs.
7. Run `claude` in the repo folder and paste the spec-phase prompt below.

## Repo control files

Four small files steer the sweep. Per Anthropic’s guidance, CLAUDE.md holds only what Claude cannot read from the code; rules that must never break live in settings, not in prose.

**Layout**

```
CLAUDE.md               rules and commands (under 40 lines)
LICENSE                 BSD-2-Clause
feature_list.json       all features, each with "passes": false|true
PROGRESS.md             append-only log of the sweep
docs/spec/              semantics.md, rules.md, features.md, design.md (frozen)
src/                    syntax, translate, tableau, model, features, ui
tests/oracles/          truth tables, brute-force Kripke, countermodel checks (frozen)
tests/features.frozen.json   copy of the feature list for the integrity test (frozen)
index.html, style.css   the whole UI shell
.claude/settings.json   deny rules + Stop hook
.github/workflows/pages.yml  test, build, deploy to GitHub Pages
```

**CLAUDE.md**

```markdown
# proofcalc
Browser-only logic calculator for philosophers. Spec: docs/spec/ (read the file for the area you touch).

## Commands
- npm test (node --test), npm run check (tsc --noEmit), npm run build (tsc -> dist/)

## Rules
- Only erasable TypeScript; imports end in .ts. No runtime dependencies.
- valid = closed tableau; invalid = countermodel that passes src/model/check.ts; otherwise unknown.
- Limits and timeouts give unknown, never a guess or a crash.
- Design: docs/spec/design.md. Plain black-on-white academic HTML; no colour, no frameworks.
- No code from github.com/wo/tpg (GPL-3.0). This project is BSD-2-Clause.

## Sweep routine
1. Read PROGRESS.md and git log -15; run npm test.
2. Pick the first feature in feature_list.json with passes=false.
3. Write its test, implement, run all checks.
4. Set only its passes field to true; append 2-3 lines to PROGRESS.md; commit.
```

**feature_list.json** (one entry; expect 150–250)

```json
{ "id": "modal-07", "area": "modal",
  "description": "S4: tableau agrees with brute-force Kripke oracle on 2000 random formulas up to modal depth 3 and always terminates",
  "passes": false }
```

A test compares ids and descriptions with `tests/features.frozen.json`, so entries cannot be quietly edited or deleted.

**.claude/settings.json** (added at the end of the spec phase)

```json
{
  "permissions": {
    "deny": ["Edit(./docs/spec/**)", "Edit(./tests/oracles/**)",
             "Edit(./tests/features.frozen.json)", "Edit(./LICENSE)"]
  },
  "hooks": {
    "Stop": [{ "hooks": [{ "type": "command",
      "command": "npm run -s check 1>&2 && npm test --silent 1>&2 || exit 2" }] }]
  }
}
```

Check the exact format with `/hooks` and `/permissions` in Claude Code after it writes the file.

## Build order

The feature list is grouped by area in this order; the sweep works top to bottom. Oracles come first because they are what lets the agent, and you, trust the rest.

| Area | Contents | Done when |
| --- | --- | --- |
| 0. Skeleton | package.json, tsconfig, LICENSE, index.html, style.css, Pages workflow | CI green; placeholder page live |
| 1. Oracles (spec phase) | Truth tables; brute-force Kripke checker over all frames up to 4 worlds; first-order/FOML countermodel checker; seeded random formula generator | Oracles reproduce T↔reflexive, D↔serial, B↔symmetric, 4↔transitive, 5↔euclidean |
| 2. Syntax | Lexer and parser for Unicode, ASCII and LaTeX input; arguments as “P1, P2 ⊨ C” or numbered lines; pretty-printer; error positions | parse(print(f)) = f on random formulas |
| 3. Translation | Modal → two-sorted first-order; local and global consequence | Same truth value as the oracle in random small models |
| 4. Propositional tableau | Signed formulas, rules, scheduler, closure | Agrees with truth tables on 100,000 random formulas |
| 5. Modal tableau | □/◇ rules on world labels, frame rules, loop checking, S5 shortcut | Agrees with the Kripke oracle for every frame combination; always terminates |
| 6. Countermodels | Extraction from open branches, simplification, checking | Every countermodel passes the checker |
| 7. First-order and FOML | ∀/∃ with fair instantiation, identity by congruence closure, function symbols, constant domains, timeouts | No wrong answers on curated valid/invalid lists |
| 8. Features 1–9 | Query cache, Web Worker with timeout, minimal premise sets and minimal logic by subset search with pruning | Match brute force over all subsets (≤ 8 premises) and all frame combinations |
| 9. UI | Input form, results, tableau view (step replay), countermodel view (world graph + tables), logic lattice, comparison table, shareable URL, worked examples | Every feature usable from the page without a manual |

## The prompts

Export this doc as Markdown and save it in the repo as `docs/PLAN.md` before the first prompt; Claude Code cannot see this doc otherwise.

**1. Spec phase** (paste into `claude` in the repo folder)

```
Read docs/PLAN.md: it is the full build plan. Do the spec phase only.
1. Area 0: skeleton, BSD-2-Clause LICENSE (holder: <your name>), CLAUDE.md as in
   the plan, index.html and style.css per the design rules, Pages workflow.
2. Write docs/spec/: semantics.md (logics, local/global consequence, constant
   domains, rigid terms), rules.md (signed labelled tableau rules for every
   connective, quantifier, modal operator and frame condition, plus loop checking
   and fairness), features.md (features 1-9 as satisfiability queries),
   design.md (plain academic HTML).
3. Area 1: the oracles and the seeded random formula generator, with tests.
4. feature_list.json for areas 2-9: 150-250 small, testable entries, all
   passes=false; copy it to tests/features.frozen.json and add the integrity test.
5. Commit, push, confirm the Pages deploy.
Then stop. Summarise the spec and list every design question you had to decide.
```

**Your review (about 30 minutes):** read `docs/spec/rules.md` and `semantics.md`, skim the feature list, answer the listed questions. Then:

```
Approved (with my changes above). Add .claude/settings.json from docs/PLAN.md,
commit, and start a fresh session.
```

**2. The sweep** (in a new `claude` session)

```
/goal Every entry in feature_list.json has passes=true or is listed under
"Blocked" in PROGRESS.md with a reason; npm run check, npm test and
npm run build succeed; the latest push deployed to GitHub Pages.
```

```
Work through feature_list.json with the sweep routine in CLAUDE.md until the
goal holds. One feature per commit; push after each area. Never edit a feature,
the spec or the oracles: if one looks wrong or impossible, record it under
"Blocked" in PROGRESS.md with the reason and move on.
```

**When it pauses at a usage limit:** after the reset, run `claude --continue` in the repo folder and type `continue`. If the conversation is lost, start a new session and paste the sweep prompts again; the files carry the state.

## Limits, risks and sources

**Usage on Pro:** the sweep will likely need several five-hour windows and may hit the weekly limit; plan for it to run over one to three weeks of pauses. Check `/usage` when it pauses. Usage credits or a temporary Max upgrade shorten it if you want it faster.

| Risk | Effect | Mitigation |
| --- | --- | --- |
| Spec errors | Everything built on a wrong rule | Your review in the spec phase; oracles test the rules independently |
| Agent weakens tests or features | Silent bugs, false “done” | Deny rules, frozen feature list with integrity test, Stop hook |
| Loop checking for transitive, symmetric, euclidean frames | Non-termination or wrong “invalid” | Kripke oracle for every frame combination; countermodel checker |
| First-order search blow-up; no model finder | More “unknown” on invalid first-order arguments | Timeouts, clear explanation of “unknown” in the UI; model finder possible in v2 |
| Features 3–4 exponential in premises | Slow on long arguments | Cache, subset/superset pruning, progress display |
| Unattended pushes | Broken site | Stop hook blocks failing builds; deploy runs tests first |

**Sources**

- [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices) (CLAUDE.md, /goal, Stop hooks, deny rules, auto mode)
- [Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents) (feature list, progress file, session routine)
- [Node.js: Modules: TypeScript](https://nodejs.org/api/typescript.html) (type stripping, tsconfig settings)
- [Tree Proof Generator](https://www.umsu.de/trees/) and [its source](https://github.com/wo/tpg) (GPL-3.0)
- [Open Logic Project](https://builds.openlogicproject.org/open-logic-complete.pdf) (tableau rules, modal correspondence)
