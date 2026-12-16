// Prints the SHA-256 (line endings normalised) of every frozen file.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';

const files = ['LICENSE', 'tests/features.frozen.json'];
for (const dir of ['docs/spec', 'tests/oracles']) {
  for (const name of readdirSync(dir)) {
    if (!statSync(`${dir}/${name}`).isDirectory()) files.push(`${dir}/${name}`);
  }
}
const hashes = Object.fromEntries(files.sort().map((f) => [f,
  createHash('sha256').update(readFileSync(f, 'utf8').replace(/\r\n?/g, '\n')).digest('hex')]));
writeFileSync('tests/hashes.json', JSON.stringify(hashes, null, 2) + '\n');
