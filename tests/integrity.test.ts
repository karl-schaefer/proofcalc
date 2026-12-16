import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';

const root = `${import.meta.dirname}/..`;
const read = (path: string) => readFileSync(`${root}/${path}`, 'utf8').replace(/\r\n?/g, '\n');
interface Feature { id: string; area: string; description: string; passes: boolean }

test('frozen files are unchanged', () => {
  const hashes: Record<string, string> = JSON.parse(read('tests/hashes.json'));
  const present = ['LICENSE', 'tests/features.frozen.json'];
  for (const dir of ['docs/spec', 'tests/oracles']) {
    present.push(...readdirSync(`${root}/${dir}`, { recursive: true }).map((n) => `${dir}/${n}`));
  }
  assert.deepEqual(present.sort(), Object.keys(hashes).sort());
  for (const [file, hash] of Object.entries(hashes)) {
    assert.equal(createHash('sha256').update(read(file)).digest('hex'), hash, `${file} was changed`);
  }
});

test('the feature list only ever changes its passes flags', () => {
  const frozen: Feature[] = JSON.parse(read('tests/features.frozen.json'));
  const live: Feature[] = JSON.parse(read('feature_list.json'));
  const strip = (list: Feature[]) => list.map(({ passes, ...rest }) => rest);
  assert.deepEqual(strip(live), strip(frozen));
  assert.ok(live.every((f) => typeof f.passes === 'boolean'));
  assert.ok(frozen.every((f) => !f.passes));
});
