/** A minimal element tree: rendered to the DOM in the page, to text in tests. */
export interface Element {
  tag: string;
  attrs: Record<string, string>;
  children: Child[];
}
export type Child = Element | string;

export function h(
  tag: string,
  attrs: Record<string, string | number | undefined> = {},
  ...children: (Child | Child[] | null | undefined)[]
): Element {
  const kept: Record<string, string> = {};
  for (const [name, value] of Object.entries(attrs)) if (value !== undefined) kept[name] = String(value);
  return { tag, attrs: kept, children: children.flat().filter((c): c is Child => c !== null && c !== undefined) };
}

const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export function toHtml(node: Child): string {
  if (typeof node === 'string') return escape(node);
  const attrs = Object.entries(node.attrs).map(([k, v]) => ` ${k}="${escape(v)}"`).join('');
  return `<${node.tag}${attrs}>${node.children.map(toHtml).join('')}</${node.tag}>`;
}

export function findAll(node: Child, tag: string): Element[] {
  if (typeof node === 'string') return [];
  return [...(node.tag === tag ? [node] : []), ...node.children.flatMap((c) => findAll(c, tag))];
}

/** Builds real DOM nodes; text is always inserted as text, never parsed. */
export function toDom(node: Child, doc: Document, svg = false): Node {
  if (typeof node === 'string') return doc.createTextNode(node);
  const inSvg = svg || node.tag === 'svg';
  const element = inSvg ? doc.createElementNS('http://www.w3.org/2000/svg', node.tag) : doc.createElement(node.tag);
  for (const [name, value] of Object.entries(node.attrs)) element.setAttribute(name, value);
  for (const child of node.children) element.appendChild(toDom(child, doc, inSvg));
  return element;
}

/** All text below a node, without markup. */
export const textOf = (node: Child): string => (typeof node === 'string' ? node : node.children.map(textOf).join(''));

// ----- common pieces -----

/** A wide element that scrolls by itself instead of widening the page. */
export const scroll = (content: Element): Element => h('div', { class: 'scroll' }, content);

export const details = (summary: string, ...content: (Element | null)[]): Element =>
  h('details', {}, h('summary', {}, summary), content.filter((c) => c !== null));

export const table = (head: Child[], rows: (Child | Child[])[][]): Element => scroll(h('table', {},
  h('thead', {}, h('tr', {}, head.map((c) => h('th', { scope: 'col' }, c)))),
  h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))))));

/** "a", "a and b", "a, b and c" */
export const listed = (items: Child[][]): Child[] =>
  items.flatMap((item, i) => [...(i === 0 ? [] : [i === items.length - 1 ? ' and ' : ', ']), ...item]);
