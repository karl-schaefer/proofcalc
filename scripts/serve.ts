/** Serves dist/ on this computer: `npm start`, or `node scripts/serve.ts <port>`. */
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 4173);
const root = `${import.meta.dirname}/../dist`;
const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css' };

createServer(({ url }, response) => {
  const path = new URL(url, 'http://localhost').pathname.replace(/\/$/, '/index.html'); // URL resolves any ".."
  const type = TYPES[path.split('.').at(-1)!];
  if (!type || path.includes('%') || !existsSync(root + path)) response.writeHead(404).end();
  else response.writeHead(200, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' }).end(readFileSync(root + path, 'utf8'));
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}/`));
