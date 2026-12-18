/**
 * Every combination of base, operators and settings that the page offers gives an answer that
 * is not a crash, and the ones it does not offer give unknown with a reason, never a guess.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, tableau } from '../src/features/run.ts';
import type { Request, Results } from '../src/features/run.ts';
import { BASES } from '../src/features/base.ts';
import type { Base } from '../src/features/base.ts';
import { parseArgument } from '../src/syntax/parser.ts';

const ARGUMENTS: Record<string, string> = {
  propositional: 'p → q, p ⊨ q',
  modal: '□(p → q) ⊨ ◇p → ◇q',
  'first-order': '∀x(Fx → Gx), ∃x Fx ⊨ ∃x Gx',
  free: 'Fa ⊨ ∃x Fx',
  'quantified modal': '∀x□Fx ⊨ □∀x Fx',
  actuality: '◇p ⊨ ◇(p ∧ @◇p)',
};
const UNREAD: [Base, string][] = [['intuitionistic', 'quantified modal'], ['intuitionistic', 'actuality']];

for (const base of Object.keys(BASES) as Base[]) {
  test(`every argument over ${base}`, () => {
    for (const [kind, source] of Object.entries(ARGUMENTS)) {
      for (const [logic, global, domains] of [['K', false, 'constant'], ['S4', true, 'varying'], ['T', false, 'growing']] as const) {
        const request: Request = { argument: parseArgument(source), logic, global, domains, base, ms: 1500 };
        const found: Results = {};
        analyze(request, (part) => Object.assign(found, part));
        const status = found.validity!.status;
        const unread = UNREAD.some(([b, k]) => b === base && k === kind);
        const about = `${kind} over ${base} in ${logic}${global ? ', global' : ''}, ${domains}: ${status}`;
        if (unread) assert.equal(status, 'unknown', about);
        else if (!(kind === 'actuality' && global)) assert.notEqual(status, 'unknown', about);
        assert.ok(tableau(request).root, about);
      }
    }
  });
}
