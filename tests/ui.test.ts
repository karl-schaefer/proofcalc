import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { DEFAULTS, EXAMPLES, decodeHash, encodeHash, readForm } from '../src/ui/input.ts';
import type { FormValues } from '../src/ui/input.ts';
import { argumentView, errorView, partView, tableauSummary, tableauText } from '../src/ui/render.ts';
import type { Context } from '../src/ui/render.ts';
import { lattice, worldGraph, worldPositions } from '../src/ui/graph.ts';
import { CHAR, lastLine, layout, lineText, tableauSvg } from '../src/ui/tableau-view.ts';
import type { Box } from '../src/ui/tableau-view.ts';
import { findAll, h, toHtml } from '../src/ui/vdom.ts';
import type { Element } from '../src/ui/vdom.ts';
import { analyze, tableau } from '../src/features/run.ts';
import type { Part, Request } from '../src/features/run.ts';
import type { Model } from '../src/model/model.ts';

const root = `${import.meta.dirname}/..`;
const read = (path: string) => readFileSync(`${root}/${path}`, 'utf8');
const page = () => read('index.html');
const form = (argument: string, extra: Partial<FormValues> = {}): FormValues => ({ ...DEFAULTS, argument, ...extra });
const requestFor = (argument: string, extra: Partial<FormValues> = {}): Request => {
  const result = readForm(form(argument, extra));
  assert.ok(result.ok);
  return result.request;
};
/** The page text of every part of an analysis, by part name. */
function shown(argument: string, extra: Partial<FormValues> = {}): Map<Part['part'], string> {
  const request = requestFor(argument, extra);
  const views = new Map<Part['part'], string>();
  analyze(request, (part) => views.set(part.part, toHtml(partView(part, request as Context))));
  return views;
}
const count = (s: string, what: string | RegExp) => s.split(what).length - 1;
const model: Model = { worlds: 2, access: [[0, 0], [0, 1], [1, 0]], domain: 2, preds: { p: [[0]] }, funcs: {} };

test('ui-01 the form', () => {
  const html = page();
  for (const id of ['argument', 'logic', 'mode', 'time']) {
    assert.match(html, new RegExp(`<label for="${id}">[^<]+</label>`));
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /<button type="submit">[^<]+<\/button>/);
  assert.deepEqual(requestFor('p ⊨ q', { logic: 'S4', mode: 'global', seconds: 2 }),
    { ...requestFor('p ⊨ q'), logic: 'S4', global: true, ms: 2000 });
});

test('ui-02 input errors point at the position', () => {
  const result = readForm(form('p → q,\np ∧ ⊨ q'));
  assert.ok(!result.ok);
  const html = toHtml(errorView(result.source, result.message, result.pos));
  assert.match(html, /role="alert"/);
  assert.match(html, /line 2, column 5: formula ends too early/);
  assert.match(html, /<pre>p ∧ ⊨ q\n {4}\^<\/pre>/);
  const second = readForm(form('Fa ⊨ Fa', { second: 'Fab ⊨ p' }));
  assert.ok(!second.ok && second.source === 'Fab ⊨ p' && /1 and 2 arguments/.test(second.message));
});

test('ui-03 verdicts in words', () => {
  assert.match(shown('p ⊨ p').get('validity')!, /<strong>Valid\.<\/strong> The conclusion follows/);
  assert.match(shown('p ⊨ q').get('validity')!, /<strong>Invalid\.<\/strong> There is a countermodel/);
  const unknown = toHtml(partView({ part: 'validity', data: { status: 'unknown', reason: 'time limit reached' } },
    requestFor('p ⊨ q')));
  assert.match(unknown, /<strong>Unknown\.<\/strong>.*time limit reached.*never guesses/);
});

test('ui-04 the inconsistency warning comes first', () => {
  const views = shown('p, ¬p ⊨ q');
  assert.equal([...views.keys()][0], 'satisfiability');
  assert.match(views.get('satisfiability')!, /<strong>Warning:<\/strong> the premises cannot all be true together/);
  assert.match(shown('p ⊨ q').get('satisfiability')!, /can all be true together.*<details>/);
});

test('ui-05 minimal premise sets by number', () => {
  assert.match(shown('p, r, p → q ⊨ q').get('minimalSets')!, /<td>1, 3<\/td><td>minimal<\/td>/);
  assert.match(shown('p ⊨ q ∨ ¬q').get('minimalSets')!, /none \(the conclusion is valid by itself\)/);
  assert.match(shown('p ⊨ q').get('minimalSets')!, /No set of premises entails/);
  assert.match(toHtml(argumentView(requestFor('p, r ⊨ q').argument)), /<ol><li>p<\/li><li>r<\/li><\/ol>/);
});

test('ui-06 the minimal logic and the lattice', () => {
  const html = shown('□p ⊨ p').get('minimalLogic')!;
  assert.match(html, /Weakest logics in which the argument is valid: T\./);
  for (const label of ['K: invalid', 'D: invalid', 'T: valid (weakest)', 'B: valid', 'K4: invalid', 'S4: valid', 'S5: valid']) {
    assert.ok(html.includes(`>${label}<`), label);
  }
  assert.match(shown('◇p ⊨ □p').get('minimalLogic')!, /invalid in all seven logics/);
});

test('ui-07 the world graph', () => {
  const graph = worldGraph(model);
  assert.equal(graph.tag, 'svg');
  assert.match(toHtml(findAll(graph, 'title')[0]), /Countermodel with 2 worlds/);
  assert.equal(findAll(graph, 'circle').length, 2);
  for (const tag of ['line', 'path', 'circle']) {
    for (const e of findAll(graph, tag)) assert.equal(e.attrs.stroke, '#000');
  }
  assert.ok(toHtml(graph).includes('>w0<'));
});

test('ui-08 the model tables', () => {
  const html = shown('◇Rab, Fa ⊨ □F(f(a))').get('validity')!;
  for (const heading of ['World', 'Accesses', 'Term', 'Denotes', 'Symbol', 'at w0', 'at w1']) {
    assert.ok(html.includes(`>${heading}</th>`), heading);
  }
  assert.match(html, /Individuals \(the same in every world\): 0/);
  for (const cell of ['<td>a</td>', '<td>b</td>', '<td>f(0)</td>', '<td>R</td>', '<td>F</td>']) assert.ok(html.includes(cell), cell);
  assert.match(html, /⟨\d,\d⟩/);
});

test('ui-09 per-premise results', () => {
  const views = shown('p → q, p, r ⊨ q');
  const dropped = views.get('droppedPremises')!;
  assert.equal(count(dropped, 'Needed: invalid without it.'), 2);
  assert.equal(count(dropped, 'Not needed'), 1);
  assert.equal(count(dropped, '<summary>Countermodel without it</summary>'), 2);
  assert.match(dropped, /<td>3\. r<\/td>/);
  assert.equal(count(views.get('independence')!, 'Independent of the others.'), 3);
});

test('ui-10 the conclusion alone', () => {
  assert.match(shown('p ⊨ q ∨ ¬q').get('conclusionAlone')!, /logically valid by itself/);
  assert.match(shown('p ⊨ q ∧ ¬q').get('conclusionAlone')!, /contradictory: it cannot be true/);
  assert.match(shown('p ⊨ q').get('conclusionAlone')!, /contingent/);
});

test('ui-11 comparison', () => {
  assert.match(page(), /<textarea id="second"/);
  const html = shown('p ⊨ p ∧ p', { second: 'q ⊨ p ∨ q' }).get('comparison')!;
  assert.match(html, /<table>.*<td>Does the first conclusion entail the second\?<\/td><td>yes<\/td>/);
  assert.match(html, /<td>Does the second conclusion entail the first\?<\/td><td>no<\/td>/);
  assert.match(html, /Second argument: q ⊨ p ∨ q/);
  assert.equal(shown('p ⊨ p').has('comparison'), false);
});

test('ui-12 branches do not overlap', () => {
  for (const source of ['(p ∨ q) ∧ (r ∨ s), (p → t) ∧ (q → t) ⊨ t ∧ r', 'p ↔ q, q ↔ r ⊨ p ↔ r', '□(p ∨ q) ⊨ □p ∨ □q']) {
    const trace = tableau(requestFor(source)).root;
    const check = (box: Box) => {
      let edge = -Infinity;
      for (const child of box.children) {
        assert.ok(child.x - child.width / 2 >= edge, source);
        edge = child.x + child.width / 2;
        assert.ok(child.y >= box.y + box.height);
        check(child);
      }
      for (const l of box.node.lines) assert.ok(lineText(l).length * CHAR <= box.width + 0.01);
    };
    const box = layout(trace);
    assert.ok(box.children.length === 2);
    check(box);
  }
});

test('ui-13 the tableau in modal notation', () => {
  const closed = tableau(requestFor('□p, ◇q ⊨ ◇(p ∧ q)'));
  const html = toHtml(tableauSvg(closed.root));
  assert.match(html, /1\. w0: □p {3}\(premise\)/);
  assert.match(html, /w0: ¬◇\(p ∧ q\)/);
  assert.match(html, /w0 R w1 {3}\(◇ 2\)/);
  assert.ok(html.includes('× closed') && html.includes('<line'));
  assert.match(tableauSummary(closed), /valid/);
  const open = tableau(requestFor('p ∨ q ⊨ p'));
  assert.match(toHtml(tableauSvg(open.root)), />open</);
  assert.match(toHtml(tableauText(open)), /<li>1\. w0: p ∨ q {3}\(premise\)<\/li>/);
});

test('ui-14 step replay', () => {
  const t = tableau(requestFor('p → q, p ⊨ q'));
  const total = lastLine(t.root);
  const linesAt = (step: number) => findAll(tableauSvg(t.root, step), 'text').filter((e) => /^\d+\. /.test(String(e.children[0]))).length;
  for (let step = 1; step <= total; step++) assert.equal(linesAt(step), step);
  assert.equal(tableauSvg(t.root, 1).attrs.viewBox, tableauSvg(t.root).attrs.viewBox);
  assert.ok(!toHtml(tableauSvg(t.root, 1)).includes('closed'));
  const main = read('src/ui/main.ts');
  for (const label of ['First line', 'Previous', 'Next', 'Show all']) assert.ok(main.includes(`button('${label}'`), label);
});

test('ui-15 shareable URL', () => {
  const values = form('□p → q, a = b ⊨ ∀x (Fx & G#%+)', { second: 'p ⊨ p', logic: 'S4', mode: 'global', seconds: 20 });
  assert.deepEqual(decodeHash(encodeHash(values)), values);
  assert.equal(encodeHash(form('p')), '#a=p');
  assert.equal(decodeHash(''), null);
  assert.deepEqual(decodeHash('#a=p&l=nonsense&c=x&t=999'), form('p'));
});

test('ui-16 worked examples', () => {
  assert.ok(EXAMPLES.length >= 8);
  for (const { title, values } of EXAMPLES) {
    assert.ok(title && readForm(values).ok, title);
    assert.deepEqual(decodeHash(encodeHash(values)), values);
  }
  assert.match(read('src/ui/main.ts'), /for \(const \{ title, values: v \} of EXAMPLES\)[\s\S]*fill\(v\);\s*run\(\);/);
  assert.match(page(), /<ul id="examples">/);
});

test('ui-17 help on the notation', () => {
  const help = page().split('<summary>Notation</summary>')[1].split('</details>')[0];
  for (const symbol of ['¬', '∧', '∨', '→', '↔', '□', '◇', '∀', '∃', '≠', '⊨', 'global']) assert.ok(help.includes(symbol), symbol);
  // Every ASCII spelling offered in the table is accepted.
  assert.ok(readForm(form('- p, p ^ q, p /\\ q, p \\/ q, p => q, p <-> q, [] <> p |- not p or q and p implies q iff q')).ok);
});

test('ui-18 semantic and keyboard usable', () => {
  const html = page();
  assert.match(html, /<html lang="en">/);
  for (const tag of ['main', 'h1', 'form', 'table']) assert.match(html, new RegExp(`<${tag}[ >]`));
  assert.ok(!/tabindex|onclick|<div[^>]*role="button"|style="/.test(html));
  assert.equal(count(html, '<main>'), 1);
  const main = read('src/ui/main.ts');
  assert.ok(!/h\('(div|span|p|li)'[^)]*\)[^\n]*addEventListener/.test(main));
});

test('ui-19 plain design', () => {
  const css = read('style.css');
  assert.ok(css.split('\n').length < 50);
  assert.ok(!/shadow|radius|gradient|animation|transition|@media|rgb|hsl/.test(css));
  for (const colour of css.match(/#[0-9a-f]{3,8}/gi) ?? []) assert.ok(['#000', '#fff'].includes(colour), colour);
  for (const [, value] of css.matchAll(/(?:^|[;{ ])(?:color|background|fill)\s*:\s*([^;}]+)/g)) {
    assert.ok(['#000', '#fff'].includes(value.trim()), value);
  }
  assert.equal(count(page(), 'rel="stylesheet"'), 1);
  assert.ok(!page().includes('<style'));
});

test('ui-20 user text is escaped', () => {
  const hostile = '<img src=x onerror="alert(1)">&';
  assert.equal(toHtml(h('p', { title: '"<' }, hostile)),
    '<p title="&quot;&lt;">&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&amp;</p>');
  const result = readForm(form(hostile));
  assert.ok(!result.ok);
  assert.ok(!toHtml(errorView(result.source, result.message, result.pos)).includes('<img'));
  for (const file of ['main.ts', 'vdom.ts', 'render.ts', 'graph.ts', 'tableau-view.ts']) {
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(read(`src/ui/${file}`)), file);
  }
});

test('ui-21 every imported module is part of the build', () => {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    assert.ok(file.startsWith('src/') && existsSync(`${root}/${file}`), file);
    seen.add(file);
    for (const [, path] of read(file).matchAll(/from '(\.[^']+)'/g)) {
      assert.ok(path.endsWith('.ts'), `${file}: ${path}`);
      visit(new URL(path, `file:///${file}`).pathname.slice(1));
    }
  };
  visit('src/ui/main.ts');
  visit('src/ui/worker.ts');
  assert.ok(seen.has('src/tableau/prover.ts'));
  assert.ok(read('src/ui/main.ts').includes("new URL('./worker.js', import.meta.url), { type: 'module' }"));
  assert.match(page(), /<script type="module" src="ui\/main\.js">/);
  assert.match(read('tsconfig.build.json'), /"include": \["src"\]/);
  assert.match(read('scripts/copy-static.ts'), /'index\.html', 'style\.css'/);
});

test('ui-22 the prover runs in a worker and can be stopped', () => {
  const main = read('src/ui/main.ts');
  assert.ok(!/from '\.\.\/(tableau\/prover|features\/(run|solve|engine|analysis|protocol))\.ts'/
    .test(main.replace(/^import type .*$/gm, '')), 'the page must not import the prover');
  assert.match(main, /stop\.addEventListener\('click', \(\) => \{\s*analysis\.stop\(\);\s*prover\.stop\(\);/);
  assert.match(page(), /<button type="button" id="stop" disabled>Stop<\/button>/);
  assert.match(read('src/ui/worker.ts'), /handle\(data/);
});

test('ui-23 tables have header cells and thin rules', () => {
  const views = shown('p, p → q ⊨ q', { second: 'p ⊨ q' });
  for (const name of ['minimalSets', 'comparison'] as const) {
    assert.match(views.get(name)!, /<table><thead><tr><th scope="col">/);
  }
  assert.match(read('style.css'), /th, td \{ border: 1px solid #000;/);
});

test('ui-24 the lattice is plain SVG', () => {
  const graph = lattice({ status: { K: 'valid', D: 'valid', T: 'valid', B: 'valid', K4: 'valid', S4: 'valid', S5: 'valid' }, minima: ['K'], certain: true });
  assert.equal(findAll(graph, 'line').length, 8);
  assert.equal(findAll(graph, 'text').length, 7);
  for (const e of [...findAll(graph, 'line'), ...findAll(graph, 'rect')]) assert.equal(e.attrs.stroke, '#000');
  assert.equal(findAll(graph, 'title').length, 1);
});

test('ui-25 loops and two-way arrows', () => {
  const graph = worldGraph(model);
  // w0 has a loop; w0 and w1 see each other: one line, two heads.
  assert.equal(findAll(graph, 'path').length, 1);
  assert.equal(findAll(graph, 'line').length, 1);
  assert.equal(findAll(graph, 'polygon').length, 3);
  for (const n of [2, 3, 6, 12]) {
    const at = worldPositions(n).map((p) => p.at);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) assert.ok(Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]) > 90);
    }
  }
  const loop: Element = findAll(worldGraph({ ...model, worlds: 1, access: [[0, 0]] }), 'path')[0];
  assert.match(loop.attrs.d, /^M .* C /);
});

test('ui-26 the tableau only on request', () => {
  const main = read('src/ui/main.ts');
  assert.equal(count(main, "'tableau', request"), 1);
  assert.match(main, /button\.addEventListener\('click', \(\) => askForTableau\(request\)\)/);
  const types: string[] = [];
  analyze(requestFor('p ⊨ p'), (p) => types.push(p.part));
  assert.ok(!types.includes('tableau'));
});

test('ui-27 keyboard submission and announced progress', () => {
  assert.match(read('src/ui/main.ts'), /event\.key === 'Enter' && \(event\.ctrlKey \|\| event\.metaKey\)[\s\S]*requestSubmit\(\)/);
  assert.match(page(), /<p id="status" role="status" aria-live="polite">/);
  assert.match(read('src/ui/main.ts'), /status\.textContent = 'Working…'/);
});

test('atom labels keep clear of loops below a world', () => {
  const m: Model = { worlds: 3, access: [[2, 2]], domain: 1, preds: { p: [[2]] }, funcs: {} };
  const graph = worldGraph(m);
  const label = findAll(graph, 'text').find((e) => e.children[0] === 'p')!;
  assert.ok(Number(label.attrs.y) < Number(findAll(graph, 'circle')[2].attrs.cy));
});
