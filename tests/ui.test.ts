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
