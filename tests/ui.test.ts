import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { DEFAULTS, decodeHash, encodeHash, isProse, operators, prettify, readForm } from '../src/ui/input.ts';
import type { FormValues } from '../src/ui/input.ts';
import { EXAMPLE_GROUPS, EXAMPLES } from '../src/ui/examples.ts';
import { analysisView, answerView, countermodelView, errorView, premiseTable, tableauSummary } from '../src/ui/render.ts';
import type { Context } from '../src/ui/render.ts';
import { lattice, worldGraph, worldPositions } from '../src/ui/graph.ts';
import { estimate, formulaText, lastLine, layout, tableauList, tableauSvg } from '../src/ui/tableau-view.ts';
import type { Box } from '../src/ui/tableau-view.ts';
import { math, worldName } from '../src/ui/math.ts';
import { words, wordsView } from '../src/ui/words.ts';
import { findAll, h, textOf, toHtml } from '../src/ui/vdom.ts';
import type { Element } from '../src/ui/vdom.ts';
import { analyze, tableau } from '../src/features/run.ts';
import type { Request, Results } from '../src/features/run.ts';
import type { Verdict } from '../src/features/solve.ts';
import type { Model } from '../src/model/model.ts';

const root = `${import.meta.dirname}/..`;
const read = (path: string) => readFileSync(`${root}/${path}`, 'utf8');
const page = () => read('index.html');
const main = () => read('src/ui/main.ts');
const resultsFile = () => read('src/ui/results.ts');
const form = (argument: string, extra: Partial<FormValues> = {}): FormValues => ({ ...DEFAULTS, argument, ...extra });
const requestFor = (argument: string, extra: Partial<FormValues> = {}): Request => {
  const result = readForm(form(argument, extra));
  assert.ok(result.ok);
  return result.request;
};
/** What the page shows for an argument: the answer with its model, and the analysis, as HTML and as plain text. */
function shown(argument: string, extra: Partial<FormValues> = {}, href?: Context['href']) {
  const context: Context = { ...requestFor(argument, extra), href };
  const results: Results = {};
  analyze(context, (part) => Object.assign(results, part));
  const verdict = results.validity as Verdict;
  const first = h('div', {}, answerView(verdict, context, results.satisfiability?.satisfiable === 'no'), countermodelView(verdict, context));
  const further = analysisView(results, verdict, context) ?? '';
  return { verdict, context, results, answer: textOf(first), answerHtml: toHtml(first), further: textOf(further), furtherHtml: toHtml(further) };
}
const count = (s: string, what: string | RegExp) => s.split(what).length - 1;
const model: Model = { worlds: 2, access: [[0, 0], [0, 1], [1, 0]], domain: 2, preds: { p: [[0]] }, funcs: {} };

test('ui-01 the form', () => {
  const html = page();
  for (const id of ['argument', 'second']) assert.match(html, new RegExp(`<label for="${id}">[^<]+</label>\\s*<textarea id="${id}"`));
  assert.match(html, /<legend>Logic<\/legend><div id="logic"/);
  assert.match(html, /<legend>Domains<\/legend><div id="domains"/);
  for (const mode of ['local', 'global']) assert.match(html, new RegExp(`<input type="radio" name="mode" value="${mode}"><span>[^<]+</span>`));
  assert.match(main(), /choice\('domains', DOMAINS\);/);
  // The logic is K plus axioms, each a checkbox named by its frame condition.
  assert.match(main(), /for \(const \{ letter, condition, formula, frame \} of AXIOMS\)[^]*?type: 'checkbox', name: 'axiom', value: condition/);
  assert.deepEqual(requestFor('p ⊨ q', { logic: 'S4', mode: 'global', seconds: 2 }),
    { ...requestFor('p ⊨ q'), logic: 'S4', global: true, ms: 2000 });
  assert.equal(decodeHash('#a=p&l=KD45')!.logic, 'KD45');
  assert.equal(decodeHash('#a=p&l=S6')!.logic, 'K');
});

test('ui-02 input errors point at the position', () => {
  const result = readForm(form('p → q,\np ∧ ⊨ q'));
  assert.ok(!result.ok);
  const view = errorView(result.source, result.message, result.pos);
  assert.match(textOf(view), /Line 2: something is missing here\./);
  assert.match(toHtml(view), /<p class="math">p ∧ <u>⊨<\/u> q<\/p>/);
  assert.match(toHtml(errorView('p ∧', 'x', 3)), /p ∧<u>\u00a0+<\/u>/); // at the end there is nothing to underline
  for (const [source, plain] of [['(p ∧ q', /closing bracket is missing/], ['p ∧ q)', /never opened/], ['p q', /∧ or → is missing/], ['p ⊨', /conclusion is missing/]] as const) {
    const read = readForm(form(source));
    assert.ok(!read.ok);
    assert.match(textOf(errorView(read.source, read.message, read.pos)), plain);
  }
  const second = readForm(form('Fa ⊨ Fa', { second: 'Fab ⊨ p' }));
  assert.ok(!second.ok && second.source === 'Fab ⊨ p' && /1 and 2 arguments/.test(second.message));
});

test('ui-03 verdicts in words', () => {
  assert.match(shown('p ⊨ p').answerHtml, /<strong>Valid\.<\/strong> The conclusion follows\./);
  assert.equal(shown('p, r ⊨ q').answer, 'Invalid. The conclusion does not follow. Counterexample: p and r are true and q is false.');
  assert.match(shown('□p ⊨ p').answer, /^Invalid in K\. The conclusion does not follow\. A counterexample, at world w:/);
  assert.match(shown('p ⊨ □p', { mode: 'global' }).answer, /^Valid in K\. If the premises are true at every world/);
  const unknown = textOf(answerView({ status: 'unknown', reason: 'time limit reached' }, requestFor('p ⊨ q')));
  assert.match(unknown, /^Unknown\..*time limit reached.*never guesses/);
});

test('ui-04 the answer itself warns of contradictory premises', () => {
  assert.match(shown('p, ¬p ⊨ q').answer, /^Valid\. But only because the premises contradict each other/);
  assert.match(shown('p, p → q ⊨ q').further, /Can the premises all be true\?Yes\.Example/);
  assert.match(resultsFile(), /answerView\(verdict, context, found\.satisfiability\?\.satisfiable === 'no'\)/);
});

test('ui-05 minimal premise sets by number', () => {
  assert.match(shown('p, r, p → q ⊨ q').further, /Premise 2\u00a0\(r\) is not needed; premises 1\u00a0\(p\) and 3\u00a0\(p → q\) suffice\./);
  assert.match(shown('p ⊨ q ∨ ¬q').further, /None: the conclusion is a logical truth/);
  assert.match(shown('p, p → q ⊨ q').further, /Both premises are needed/);
  const doubtful = analysisView({ minimalSets: { sets: [{ premises: [0, 1], certain: false }], complete: false } }, { status: 'valid' }, requestFor('p, q ⊨ p'));
  assert.ok(!/are needed\./.test(textOf(doubtful!)));
  assert.match(shown('p, r, p → q, r → q ⊨ q').further, /There are 2 minimal sets of premises/);
});

test('ui-06 the minimal logic and the lattice', () => {
  const { further, furtherHtml } = shown('□p ⊨ p', {}, ({ logic }) => `#${logic}`);
  assert.match(further, /Which logic does it need\?At least T \(reflexive\)\./);
  assert.ok(furtherHtml.includes('<a href="#T">T</a>'));
  for (const label of ['K: invalid', 'D: invalid', 'T: valid (weakest)', 'B: valid', 'K4: invalid', 'S4: valid', 'S5: valid']) {
    assert.ok(furtherHtml.includes(`>${label}<`), label);
  }
  assert.match(shown('◇p ⊨ □p').further, /invalid in all seven logics/);
  assert.match(shown('□p ⊨ □(p ∨ q)').further, /Valid in every normal modal logic/);
  assert.match(shown('□□p ⊨ □□p ∧ □□p').further, /every normal modal logic/);
  assert.match(shown('□◇□◇p ⊨ □◇p').further, /There are 2 weakest ones, none of which contains another: B.* and K4/);
});

test('ui-07 the world graph', () => {
  const graph = worldGraph(model);
  assert.equal(graph.tag, 'svg');
  assert.match(toHtml(findAll(graph, 'title')[0]), /Countermodel with 2 worlds/);
  assert.equal(findAll(graph, 'circle').length, 2);
  for (const tag of ['line', 'path', 'circle']) {
    for (const e of findAll(graph, tag)) assert.equal(e.attrs.stroke, 'currentColor');
  }
  assert.deepEqual(findAll(graph, 'text').map(textOf), ['w', 'p', 'v']);
});

test('ui-08 the model in tables', () => {
  const { answer: text, answerHtml } = shown('◇Rab, Fa ⊨ □F(f(a))');
  for (const heading of ['World', 'Sees']) assert.ok(answerHtml.includes(`>${heading}</th>`), heading);
  assert.match(text, /Individuals\{0.*at every world/);
  assert.match(text, /0 ↦ \d/);
  assert.match(text, /⟨\d, \d⟩/);
  // Without modal operators there is no talk of worlds.
  const plain = shown('∀x∃y Lxy ⊨ ∃y∀x Lxy').answer;
  assert.match(plain, /^Invalid\. .* A counterexample:2 things: 0 and 1\.L relates [01] to [01] and [01] to [01]As a tableIndividuals\{0, 1\}L\{⟨/);
  assert.ok(!/World|Sees/.test(plain));
});

test('ui-09 per-premise results', () => {
  const { further, furtherHtml } = shown('p → q, p, r ⊨ q');
  assert.equal(count(furtherHtml, '<summary>invalid</summary>'), 2);
  assert.equal(count(further, 'still valid'), 1);
  assert.ok(further.includes('3. r'));
  assert.equal(count(furtherHtml, '<summary>no</summary>'), 3);
  assert.equal(count(shown('p, q, p ∧ q ⊨ q').further, 'yes, redundant'), 3);
});

test('a premise is called needed only if the argument is valid with it', () => {
  for (const source of ['□p ⊨ p', 'p, r ⊨ q']) {
    const { verdict, context, results, further } = shown(source);
    assert.equal(verdict.status, 'invalid');
    const table = textOf(premiseTable(results.droppedPremises!, results.independence, verdict, context));
    assert.ok(!/[Nn]eeded/.test(table + further), source);
    assert.ok(!/Without it/.test(table));
  }
});

test('ui-10 the conclusion alone', () => {
  assert.match(shown('p ⊨ q ∨ ¬q').further, /A logical truth, so the argument is valid whatever its premises are/);
  assert.match(shown('p ⊨ q ∧ ¬q').further, /The conclusion is contradictory: it cannot be true/);
  assert.match(shown('⊨ p').further, /contingent/);
  assert.match(shown('p ⊨ q').further, /What about the conclusion alone\?Neither a logical truth nor contradictory/);
});

test('ui-11 comparison', () => {
  assert.match(page(), /<textarea id="second"/);
  const { further, furtherHtml } = shown('p ⊨ p ∧ p', { second: 'q ⊨ p ∨ q' });
  assert.match(furtherHtml, /<td>Does the first conclusion entail the second\?<\/td><td>yes<\/td>/);
  assert.match(furtherHtml, /<td>Does the second conclusion entail the first\?<\/td><td>no<\/td>/);
  assert.match(further, /q ⊨ p ∨ qValid\. The conclusion of the first argument entails the conclusion of the second, but not conversely/);
  assert.ok(!shown('p ⊨ p').further.includes('Comparison'));
});

test('ui-12 branches do not overlap', () => {
  for (const source of ['(p ∨ q) ∧ (r ∨ s), (p → t) ∧ (q → t) ⊨ t ∧ r', 'p ↔ q, q ↔ r ⊨ p ↔ r', '□(p ∨ q) ⊨ □p ∨ □q']) {
    const t = tableau(requestFor(source)).root;
    const box = layout(t);
    const all = (b: Box): Box[] => [b, ...b.children.flatMap(all)];
    const boxes = all(box);
    assert.ok(boxes.length >= 3);
    for (const b of boxes) {
      assert.ok(b.x - b.left >= 0);
      for (const l of b.node.lines) assert.ok(estimate(formulaText(l)) / 2 <= b.half);
      if (b.children.length > 1) { // parents stand over the middle of their branches
        assert.ok(Math.abs(b.x - (b.children[0].x + b.children.at(-1)!.x) / 2) < 0.01);
      }
      for (const c of b.children) assert.ok(c.y > b.y + b.height);
      for (const o of boxes) {
        if (o === b || o.y >= b.y + b.height || b.y >= o.y + o.height) continue;
        assert.ok(o.x - o.left >= b.x + b.right || b.x - b.left >= o.x + o.right, source);
      }
    }
  }
});

test('trees use the width they need, not more', () => {
  const t = tableau(requestFor('⊨ (p ∨ (q ∧ r)) → ((p ∨ q) ∧ (p ∨ r))')).root;
  assert.equal(lastLine(t), 15);
  assert.ok(Number(tableauSvg(t).attrs.width) < 640);
});

test('ui-13 the tableau in modal notation', () => {
  const closed = tableau(requestFor('□p, ◇q ⊨ ◇(p ∧ q)'));
  const rows = (e: Element) => findAll(e, 'g').map((g) => findAll(g, 'text').map(textOf));
  const svg = tableauSvg(closed.root);
  assert.deepEqual(rows(svg).slice(0, 4), [['1.', '□p', 'w', ''], ['2.', '◇q', 'w', ''], ['3.', '¬◇(p ∧ q)', 'w', ''], ['4.', 'wRv', '(2)']]);
  assert.ok(findAll(svg, 'text').some((e) => textOf(e) === '×') && findAll(svg, 'line').length === 2);
  assert.ok(rows(tableauSvg(closed.root, { rules: true })).some((r) => r[3] === '(□ 1, 4)'));
  assert.match(tableauSummary(closed), /^Suppose true premises and a false conclusion: every branch ends in a contradiction ×\.$/);
  assert.match(tableauSummary(tableau(requestFor('⊨ p ∨ ¬p'))), /^Suppose the formula is false:/);
  const open = tableau(requestFor('p ∨ q ⊨ p'));
  const texts = findAll(tableauSvg(open.root), 'text').map(textOf);
  assert.ok(texts.includes('open') && !texts.includes('w')); // no worlds without modal operators
  assert.match(textOf(tableauList(open.root)), /1\. p ∨ q \(premise\)/);
  assert.deepEqual([0, 1, 2, 6].map(worldName), ['w', 'v', 'u', 'w1']);
});

test('branches that were not continued are drawn as such', () => {
  const t = tableau(requestFor('∀x∃y Cyx ⊨ ∃y∀x Cyx')).root;
  const marks = (step: number) => findAll(tableauSvg(t, { step }), 'text').filter((e) => textOf(e) === '…').length;
  assert.ok(marks(lastLine(t)) > 0);
  assert.equal(marks(lastLine(t)), marks(Infinity));
  assert.equal(marks(1), 0);
});

test('ui-14 step replay', () => {
  const t = tableau(requestFor('p → q, p ⊨ q'));
  const total = lastLine(t.root);
  const linesAt = (step: number) => findAll(tableauSvg(t.root, { step }), 'g').length;
  for (let step = 1; step <= total; step++) assert.equal(linesAt(step), step);
  assert.equal(tableauSvg(t.root, { step: 1 }).attrs.viewBox, tableauSvg(t.root).attrs.viewBox);
  assert.ok(!toHtml(tableauSvg(t.root, { step: 1 })).includes('×'));
  const tree = read('src/ui/tree.ts');
  assert.match(tree, /\['previous', 'next', 'show all'\]\.map\(button\)/);
  assert.match(tree, /type: 'range', min: 1, max: total/);
});

test('ui-15 shareable URL', () => {
  const values = form('□p → q, a = b ⊨ ∀x (Fx & G#%+)', { second: 'p ⊨ p', logic: 'S4', domains: 'growing', mode: 'global', seconds: 20 });
  assert.deepEqual(decodeHash(encodeHash(values)), values);
  assert.equal(encodeHash(form('p')), '#a=p');
  assert.equal(decodeHash(''), null);
  assert.deepEqual(decodeHash('#a=p&l=nonsense&c=x&t=999&d=toString'), form('p'));
});

test('ui-16 worked examples', () => {
  for (const { title, group, shows, note, values } of EXAMPLES) {
    assert.ok(EXAMPLE_GROUPS.includes(group), title);
    assert.ok(title && shows && note && readForm(values).ok, title);
    assert.deepEqual(decodeHash(encodeHash(values)), values);
  }
  // Examples are links, and an address fills the form.
  assert.match(main(), /h\('a', \{ href: encodeHash\(v\), title: shows \}, title\)/);
  assert.match(main(), /fill\(decodeHash\(location\.hash\) \?\? DEFAULTS\);\s*run\(\);/);
  assert.match(page(), /<div id="examples" class="groups">/);
});

test('ui-17 help on the notation', () => {
  const help = page().split('<summary>All symbols and rules</summary>')[1].split('</details>')[0];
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
  for (const file of ['main', 'editor', 'results', 'outline', 'tree']) {
    assert.ok(!/h\('(div|span|p|li)'[^)]*\)[^\n]*addEventListener/.test(read(`src/ui/${file}.ts`)), file);
  }
});

test('ui-19 plain design', () => {
  const css = read('style.css');
  assert.ok(css.split('\n').length < 50);
  assert.ok(!/shadow|radius|gradient|animation|transition|rgb|hsl/.test(css));
  // Five greys, each for light and dark, are named once; every rule uses the names.
  const [palette, ...rules] = css.split('\n');
  const pairs = [...palette.matchAll(/--(\w+): light-dark\((#\w+), (#\w+)\)/g)];
  assert.deepEqual(pairs.map(([, name]) => name), ['bg', 'fg', 'accent', 'muted', 'line']);
  const level = (colour: string) => {
    const channels = colour.slice(1).match(colour.length === 4 ? /./g : /../g)!.map((c) => parseInt(c.padEnd(2, c), 16));
    assert.equal(new Set(channels).size, 1, `${colour} is not a grey`);
    const light = channels[0] / 255;
    return light <= 0.04045 ? light / 12.92 : ((light + 0.055) / 1.055) ** 2.4;
  };
  const tones = Object.fromEntries(pairs.map(([, name, light, dark]) => [name, [level(light), level(dark)]]));
  for (const name of ['fg', 'accent', 'muted']) {
    for (const theme of [0, 1]) { // readable: WCAG AA
      const [low, high] = [tones[name][theme], tones.bg[theme]].sort((a, b) => a - b);
      assert.ok((high + 0.05) / (low + 0.05) >= 4.5, name);
    }
  }
  assert.ok(!/#[0-9a-f]{3,8}\b(?=[^{}]*\})/i.test(rules.join('\n')));
  for (const [, value] of rules.join('\n').matchAll(/(?:^|[;{ ])(?:color|background|fill)\s*:\s*([^;}]+)/g)) {
    assert.match(value, /^(inherit|none|currentColor|var\(--\w+\))$/);
  }
  assert.equal(count(page(), 'rel="stylesheet"'), 1);
  assert.ok(!page().includes('<style'));
});

test('the theme follows the system until the reader chooses one', () => {
  assert.match(read('style.css'), /:root \{ color-scheme: light dark;/);
  for (const theme of ['light', 'dark']) assert.ok(read('style.css').includes(`[data-theme="${theme}"] { color-scheme: ${theme}; }`));
  assert.match(page(), /<script>try \{[^<]*localStorage\.getItem\('theme'\)[^<]*\} catch/); // before the first paint
  assert.match(main(), /localStorage\.setItem\('theme', root\.dataset\.theme\)/);
});

test('ui-20 user text is escaped', () => {
  const hostile = '<img src=x onerror="alert(1)">&';
  assert.equal(toHtml(h('p', { title: '"<' }, hostile)),
    '<p title="&quot;&lt;">&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&amp;</p>');
  const result = readForm(form(hostile));
  assert.ok(!result.ok);
  assert.ok(!toHtml(errorView(result.source, result.message, result.pos)).includes('<img'));
  for (const file of readdirSync(`${root}/src/ui`)) {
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
  assert.ok(main().includes("new URL('./worker.js', import.meta.url), { type: 'module' }"));
  assert.match(page(), /<script type="module" src="ui\/main\.js">/);
  assert.match(read('tsconfig.build.json'), /"include": \["src"\]/);
  for (const part of ["visit('ui/main.js')", "visit('ui/worker.js')", "'dist/index.html'", "'dist/style.css'"]) {
    assert.ok(read('scripts/copy-static.ts').includes(part), part);
  }
});

test('ui-22 the prover runs in a worker and can be stopped', () => {
  for (const file of ['main', 'editor', 'results', 'outline', 'tree', 'render', 'tableau-view']) {
    assert.ok(!/from '\.\.\/(tableau\/prover|features\/(run|solve|engine|analysis|protocol))\.ts'/
      .test(read(`src/ui/${file}.ts`).replace(/^import type .*$/gm, '')), `${file} must not import the prover`);
  }
  assert.match(main(), /stop\.addEventListener\('click', \(\) => prover\.stop\(\)\);/);
  assert.match(page(), /<button type="button" id="stop" hidden>stop<\/button>/);
  assert.match(read('src/ui/worker.ts'), /handle\(data/);
});

test('ui-23 tables have header cells and thin rules', () => {
  const { furtherHtml } = shown('p, r, p → q, r → q ⊨ q', { second: 'p ⊨ q' });
  for (const head of ['Premises that suffice', 'Question']) {
    assert.ok(furtherHtml.includes(`<table><thead><tr><th scope="col">${head}</th>`), head);
  }
  assert.match(read('style.css'), /th, td \{[^}]*border-bottom: 1px solid var\(--line\)/);
});

test('ui-24 the lattice is plain SVG', () => {
  const graph = lattice({ status: { constant: { K: 'valid', D: 'valid', T: 'valid', B: 'valid', K4: 'valid', S4: 'valid', S5: 'valid' } }, minima: [{ logic: 'K', domains: 'constant' }], certain: true });
  assert.equal(findAll(graph, 'line').length, 8);
  assert.equal(findAll(graph, 'text').length, 7);
  for (const e of [...findAll(graph, 'line'), ...findAll(graph, 'rect')]) assert.equal(e.attrs.stroke, 'currentColor');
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

test('ui-26 the proof comes with the answer, an open tree is drawn only on request', () => {
  const { results } = shown('p ⊨ p');
  assert.equal(results.tableau!.status, 'closed');
  assert.match(resultsFile(), /const open = valid && !long;/);
  assert.match(resultsFile(), /addEventListener\('toggle', draw, \{ once: true \}\)/);
});

test('ui-27 arguments are checked while typing or with Ctrl+Enter, and progress is announced', () => {
  assert.match(main(), /setTimeout\(\(\) => run\(true\), TYPING_PAUSE\)/);
  assert.match(read('src/ui/editor.ts'), /event\.key !== 'Enter' \|\| !\(event\.ctrlKey \|\| event\.metaKey\)[\s\S]*entered\(\)/);
  assert.match(main(), /\(\) => form\.requestSubmit\(\)/);
  assert.match(page(), /<span id="status" role="status" aria-live="polite">/);
  assert.match(main(), /status\.textContent = 'Working…'/);
});

test('symbols replace what is typed as soon as it is unambiguous', () => {
  const type = (text: string) => {
    let state = { text: '', cursor: 0 };
    for (const c of text) {
      const { text: t, cursor } = state;
      state = prettify(t.slice(0, cursor) + c + t.slice(cursor), cursor + 1);
      assert.ok(state.cursor <= state.text.length);
    }
    return state.text;
  };
  for (const [typed, result] of [
    ['p -> q', 'p → q'], ['p <-> q', 'p ↔ q'], ['[]p |= <>p', '□p ⊨ ◇p'], ['~p & -q | r', '¬p ∧ ¬q ∨ r'], ['p || q && r', 'p ∨ q ∧ r'],
    ['all x Fx', '∀x Fx'], ['\\forall x Fx', '∀x Fx'], ['a != b', 'a ≠ b'], ['p \\top', 'p \\top'], ['p \\to q', 'p → q'], ['p /\\ q \\/ r', 'p ∧ q ∨ r'],
    ['p → q', 'p → q'], ['Rall', 'Rall'], ['not p or q ', '¬p ∨ q '],
  ]) assert.equal(type(typed), result);
  assert.deepEqual(prettify('p -> q, r', 4), { text: 'p → q, r', cursor: 3 }); // the cursor stays where it was
});

test('modal settings appear with modal operators', () => {
  assert.deepEqual(operators('[]p |= p'), { modal: true, quantified: false });
  assert.deepEqual(operators('∀x Fx ⊨ Fa'), { modal: false, quantified: true });
  assert.equal(operators('p <'), null); // cannot be read yet: leave things as they are
  assert.match(page(), /<div id="modal" hidden>/);
});

test('an unfinished tree beside a countermodel is explained', () => {
  const endless = tableau({ ...requestFor('∀x∃y Rxy, ∀x∀y∀z((Rxy ∧ Ryz) → Rxz), ∀x ¬Rxx ⊨ p'), ms: 400 });
  assert.match(tableauSummary(endless, { status: 'invalid', model }), /do not finish this tree.*separate search through small domains/);
  assert.match(tableauSummary(tableau(requestFor('∀x∃y Lxy ⊨ ∃y∀x Lxy')), { status: 'invalid', model }), /this tree would never end/);
});

test('atom labels keep clear of arrows and loops', () => {
  const at = (m: Model) => {
    const graph = worldGraph(m);
    const label = findAll(graph, 'text').find((e) => textOf(e) === 'p')!;
    const circle = findAll(graph, 'circle')[m.preds.p[0][0]].attrs;
    return [Number(label.attrs.x) - Number(circle.cx), Number(label.attrs.y) - Number(circle.cy)];
  };
  // A loop below the world: the label goes above it.
  assert.ok(at({ worlds: 3, access: [[2, 2]], domain: 1, preds: { p: [[2]] }, funcs: {} })[1] < 0);
  // An arrow leads down from v to u: the label does not stand on it.
  const [x, y] = at({ worlds: 3, access: [[1, 2]], domain: 1, preds: { p: [[1]] }, funcs: {} });
  assert.ok(y < 0 || x !== 0);
});

test('settings of domains are named, marked and linked', () => {
  const { answer, further, furtherHtml } = shown('∀x□Fx ⊨ □∀xFx', { domains: 'varying' }, ({ logic, domains }) => `#${logic}-${domains}`);
  assert.match(answer, /^Invalid in K with varying domains\..*What exists/);
  assert.ok(furtherHtml.includes('<a href="#K-shrinking">K with shrinking domains</a>'));
  assert.match(further, /All settingsDomainsKDTBK4S4S5constantvalid/);
  assert.match(shown('□p ⊨ p', { domains: 'varying' }).answer, /^Invalid in K\./); // nothing for domains to change
  const barcan = requestFor('∀x□Fx ⊨ □∀xFx', { domains: 'shrinking' });
  assert.match(tableauSummary(tableau(barcan)), /E!a says that a exists/);
});

test('formulas are set with lowered numerals', () => {
  assert.equal(textOf(math('∀x1Fx1 ∧ ∀xFx ∧ ∀x(Fx) ∧ R(a,f(b))')), '∀x₁Fx₁ ∧ ∀xFx ∧ ∀x(Fx) ∧ R(a,f(b))');
});

test('ordinary English is noticed, not read as a formula', () => {
  for (const text of ['Socrates is human', 'All humans are mortal', 'If it rains, the street is wet', 'God exists', 'it rains', 'if p then q', 'rain → wet']) {
    const read = readForm(form(text));
    assert.ok(!read.ok && read.prose, text);
  }
  for (const text of ['all x Fx', 'not p or q', 'p implies q and r', 'some x Fxy and Gab', '∀x ∃y Rxy', 'p # it rains today\nq', '\\forall x Fx', 'Fab\nGab', 'therefore q']) {
    assert.ok(!isProse(text), text);
  }
  for (const { title, values } of EXAMPLES) assert.ok(!isProse(values.argument) && !isProse(values.second), title);
  const unfinished = readForm(form('p ∧'));
  assert.ok(!unfinished.ok && !unfinished.prose);
});

test('formulas are read aloud without ambiguity', () => {
  const say = (source: string) => words(requestFor(source).argument.conclusion);
  for (const [source, spoken] of [
    ['p → q', 'if p, then q'], ['¬p', 'not p'], ['¬Fa', 'a is not F'], ['Rab', 'a bears R to b'], ['Babc', 'B holds of a, b and c'],
    ['(p ∧ q) ∨ r', '(p and q) or r'], ['p ∧ (q ∨ r)', 'p and (q or r)'], ['p ∧ q ∧ r', 'p and q and r'],
    ['(p → q) → r', 'if (if p, then q), then r'], ['¬(p ∧ q)', 'it is not the case that (p and q)'], ['a ≠ b', 'a is not the same as b'],
    ['□p ∧ q', '(necessarily p) and q'], ['□(p ∧ q)', 'necessarily (p and q)'],
    ['∀x∀y Rxy', 'for every x and y: x bears R to y'], ['∀x∃y Rxy', 'for every x: there is a y such that x bears R to y'],
    ['∀xFx ∧ p', '(for every x: x is F) and p'], ['¬∃xFx', 'there is no x such that x is F'],
  ]) assert.equal(say(source), spoken);
  const { argument } = requestFor('Hs, ∀x1(Hx1 → Mx1) ⊨ Ms');
  assert.equal(textOf(wordsView(argument)), 'In wordsPremise 1s is H.Premise 2For every x₁: if x₁ is H, then x₁ is M.Conclusions is M.');
  assert.equal(wordsView(argument).attrs.open, '');
  assert.equal(wordsView(argument, false).attrs.open, undefined);
});
