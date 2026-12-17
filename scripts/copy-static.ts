// Copies the page into dist/ and lets the browser load all modules at once instead of one after another.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

const modules = new Set<string>();
const visit = (file: string): void => {
  if (modules.has(file)) return;
  modules.add(file);
  for (const [, path] of readFileSync(`dist/${file}`, 'utf8').matchAll(/from '(\.[^']+)'/g)) {
    visit(new URL(path, `file:///${file}`).pathname.slice(1));
  }
};
visit('ui/main.js');
visit('ui/worker.js');

const links = [...modules].map((file) => `<link rel="modulepreload" href="${file}">`).join('\n');
writeFileSync('dist/index.html', readFileSync('index.html', 'utf8').replace('</head>', () => `${links}\n</head>`));
copyFileSync('style.css', 'dist/style.css');
