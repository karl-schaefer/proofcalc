/**
 * Lists the frozen files that changed since a base commit: `node scripts/frozen-diff.ts <base>`.
 * In GitHub Actions it writes changed=true|false to $GITHUB_OUTPUT, and the workflow then waits
 * for the owner's approval (the `frozen` environment) before anything is deployed.
 *
 * The integrity test only compares the files with tests/hashes.json, so a commit that changes a
 * file and its hash together passes it. This check compares with the commit before instead.
 * Without a usable base (a new branch, a manual run) it fails safe: approval is required.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

/** The frozen files, their hashes, and what guards them. */
export const GUARDED = [
  /^docs\/spec\//, /^tests\/oracles\//, /^tests\/features\.frozen\.json$/, /^tests\/hashes\.json$/, /^LICENSE$/,
  /^tests\/integrity\.test\.ts$/, /^scripts\/(frozen-diff|hash-frozen)\.ts$/, /^CODEOWNERS$/,
  /^\.github\/workflows\//, /^\.claude\/settings\.json$/,
];

export const guarded = (files: string[]): string[] => files.filter((f) => GUARDED.some((g) => g.test(f)));

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();

function changedSince(base: string | undefined): string[] | null {
  if (!base || /^0+$/.test(base)) return null;
  try {
    git('cat-file', '-e', `${base}^{commit}`);
  } catch {
    return null;
  }
  return git('diff', '--name-only', base, 'HEAD').split('\n').filter(Boolean);
}

if (import.meta.main) {
  const files = changedSince(process.argv[2]);
  const touched = files === null ? null : guarded(files);
  const changed = touched === null || touched.length > 0;
  if (touched === null) console.log('No base commit to compare with: the owner must approve.');
  else if (touched.length === 0) console.log('No frozen file changed.');
  else {
    console.log(`Frozen files changed; the owner must approve:\n${touched.map((f) => `  ${f}`).join('\n')}`);
    for (const f of touched) console.log(`::warning file=${f}::frozen file changed; deploy waits for the owner's approval`);
  }
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);
}
