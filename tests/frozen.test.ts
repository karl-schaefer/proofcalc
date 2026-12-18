/** The CI guard sees every frozen file, its hash and the guard itself, and nothing else. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { guarded } from '../scripts/frozen-diff.ts';

const root = `${import.meta.dirname}/..`;

test('every hashed file, the hashes and the guard need the owner’s approval', () => {
  const hashed = Object.keys(JSON.parse(readFileSync(`${root}/tests/hashes.json`, 'utf8')));
  const guard = ['tests/hashes.json', 'tests/integrity.test.ts', 'scripts/frozen-diff.ts', 'scripts/hash-frozen.ts',
    'CODEOWNERS', '.github/workflows/pages.yml', '.claude/settings.json'];
  assert.deepEqual(guarded([...hashed, ...guard]), [...hashed, ...guard]);
  assert.deepEqual(guarded(['src/features/solve.ts', 'tests/ui.test.ts', 'docs/DECISIONS.md', 'feature_list.json']), []);
});

test('deploying waits for the approval when frozen files changed', () => {
  const workflow = readFileSync(`${root}/.github/workflows/pages.yml`, 'utf8');
  assert.match(workflow, /frozen-approval:[\s\S]*environment: frozen/);
  assert.match(workflow, /needs: \[build, frozen, frozen-approval\]/);
});
