/**
 * Proofs and models as LaTeX, to paste into a paper or a handout. Proofs need the packages
 * forest and amssymb; models need amssymb. The text is that of the page, symbol for symbol.
 */
import type { Formula } from '../syntax/ast.ts';
import { EXISTS } from '../syntax/ast.ts';
import { signature } from '../syntax/inspect.ts';
import type { Model } from '../model/model.ts';
import type { TraceLine, TraceNode } from '../tableau/types.ts';
import { formulaText, hasWorlds } from './tableau-view.ts';
import { worldName } from './math.ts';
import { isPropositional } from './model-view.ts';

const SYMBOLS: Record<string, string> = {
  '¬': '\\neg ', '∧': '\\land ', '∨': '\\lor ', '→': '\\to ', '↔': '\\leftrightarrow ', '□': '\\Box ', '◇': '\\Diamond ',
  '∀': '\\forall ', '∃': '\\exists ', '≠': '\\neq ', '⊤': '\\top ', '⊥': '\\bot ', '≤': '\\leq ', '⊨': '\\models ',
  '∘': '\\circ ', '∅': '\\emptyset ', '⟨': '\\langle ', '⟩': '\\rangle ', '↦': '\\mapsto ', '⁺': '^{+}', '⁻': '^{-}',
  '{': '\\{', '}': '\\}', '@': '\\mathord{@}', '…': '\\dots ', '×': '\\times ',
};

/** Text as the page shows it, as LaTeX math: symbols become commands, numerals subscripts, E! stays E!. */
function latexMath(text: string): string {
  return text
    .replace(/[¬∧∨→↔□◇∀∃≠⊤⊥≤⊨∘∅⟨⟩↦⁺⁻{}@…×]/gu, (c) => SYMBOLS[c])
    .replace(/E!/g, 'E{!}')
    .replace(/([A-Za-z])(\d+)/g, '$1_{$2}')
    .replace(/ +/g, ' ')
    .replace(/ ([,)}])/g, '$1')
    .trim();
}

const rule = (l: TraceLine) => {
  const from = l.from.join(', ');
  const name = l.rule.replace(/[#$%&_{}]/g, (c) => `\\${c}`);
  const shown = /^[¬∧∨→↔□◇∀∃=@.]|^T$|^F$/.test(l.rule) ? `$${latexMath(l.rule)}$` : name;
  return `(${[shown, from].filter(Boolean).join(' ')})`;
};

/** The proof as a forest tree: each branch a table of numbered lines with world and justification. */
export function tableauLatex(root: TraceNode): string {
  const labelled = hasWorlds(root);
  const columns = labelled ? 'r@{\\ }l@{\\quad}l@{\\quad}l' : 'r@{\\ }l@{\\quad}l';
  const MARK = { closed: '$\\times$', open: 'open', unfinished: '\\dots', split: '' };
  const node = (n: TraceNode, depth: number): string => {
    const pad = '  '.repeat(depth);
    const rows = n.lines.map((l) => [`${l.id}.`, `$${latexMath(formulaText(l))}$`,
      ...(labelled ? [l.formula ? `$${latexMath(worldName(l.world))}$` : ''] : []), rule(l)].join(' & '));
    if (MARK[n.status]) rows.push(`& ${MARK[n.status]}${labelled ? ' &' : ''} &`);
    const table = rows.length > 0 ? `{\\begin{tabular}{${columns}}\n${rows.map((r) => `${pad}  ${r}`).join(' \\\\\n')}\n${pad}\\end{tabular}}` : '{}';
    return `${pad}[${table}${n.children.map((c) => `\n${node(c, depth + 1)}`).join('')}\n${pad}]`;
  };
  return [
    '% \\usepackage{amssymb,forest}',
    '\\begin{forest}',
    'for tree={align=center, parent anchor=south, child anchor=north, l sep=1.2em, s sep=2em}',
    node(root, 0),
    '\\end{forest}',
  ].join('\n');
}

const set = (items: string[]) => (items.length > 0 ? `\\{${items.join(', ')}\\}` : '\\emptyset');
const pair = (t: (string | number)[]) => (t.length === 1 ? String(t[0]) : `\\langle ${t.join(', ')}\\rangle`);
const VALUE: Record<string, string> = { true: '\\mathsf{t}', false: '\\mathsf{f}', both: '\\mathsf{b}', neither: '\\mathsf{n}' };

/** The model as a display of sets: worlds, relation, domains, functions and extensions. */
export function modelLatex(m: Model, formulas: Formula[]): string {
  const { preds, funcs } = signature(formulas);
  const at = (rows: number[][] | undefined, w: number) => (rows ?? []).filter((r) => r[0] === w).map((r) => r.slice(1));
  const value = (name: string, w: number) => {
    const yes = at(m.preds[name], w).length > 0;
    if (!m.anti) return yes ? '1' : '0';
    const no = at(m.anti[name], w).length > 0;
    if (!yes && !no && m.third) return m.third === '½' ? '\tfrac{1}{2}' : '\ast';
    return VALUE[yes && no ? 'both' : yes ? 'true' : no ? 'false' : 'neither'];
  };
  const names = [...preds.keys()].filter((name) => name !== EXISTS);
  if (isPropositional(formulas) && !m.persistent) {
    return `\\[ ${names.map((name) => `v(${latexMath(name)}) = ${value(name, 0)}`).join(',\\quad ') || 'v \\text{ arbitrary}'} \\]`;
  }
  const worlds = Array.from({ length: m.worlds }, (_, w) => w);
  const w = (i: number) => latexMath(worldName(i));
  const modal = m.worlds > 1 || m.access.length > 0 || m.persistent === true;
  const lines: string[] = [];
  if (modal) {
    lines.push(`W = ${set(worlds.map(w))}`);
    const arrows = set(m.access.map(([a, b]) => pair([w(a), w(b)])));
    if (m.persistent && m.order) lines.push(`R = ${arrows}`, `{\\leq} = \\text{the reflexive, transitive closure of } ${set(m.order.map(([a, b]) => pair([w(a), w(b)])))}`);
    else if (m.persistent) lines.push(`{\\leq} = \\text{the reflexive, transitive closure of } ${arrows}`);
    else lines.push(`R = ${arrows}`);
  }
  const things = funcs.size > 0 || [...preds.values()].some((arity) => arity > 0);
  if (things || m.exists) {
    lines.push(`D = ${set(Array.from({ length: m.domain }, (_, d) => String(d)))}`);
    if (m.exists) for (const i of modal ? worlds : [0]) lines.push(`${modal ? `D(${w(i)})` : 'E{!}'} = ${set(m.exists[i].map(String))}`);
  }
  for (const [name, arity] of funcs) {
    const rows = m.funcs[name] ?? [];
    lines.push(arity === 0 ? `${latexMath(name)} = ${rows[0]?.[0] ?? 0}` : `${latexMath(name)} = ${set(rows.map((r) => `${pair(r.slice(0, -1))} \\mapsto ${r.at(-1)}`))}`);
  }
  for (const name of names) {
    const arity = preds.get(name)!;
    const n = latexMath(name);
    if (arity === 0 && modal) {
      lines.push(m.anti
        ? worlds.map((i) => `v_{${w(i)}}(${n}) = ${value(name, i)}`).join(',\\ ')
        : `V(${n}) = ${set(worlds.filter((i) => value(name, i) === '1').map(w))}`);
      continue;
    }
    if (arity === 0) { lines.push(`v(${n}) = ${value(name, 0)}`); continue; }
    const ext = (rows: Record<string, number[][]>, i: number) => set(at(rows[name], i).map(pair));
    for (const i of modal ? worlds : [0]) {
      const where = modal ? `_{${w(i)}}` : '';
      if (m.anti) lines.push(`${n}^{+}${where} = ${ext(m.preds, i)},\\quad ${n}^{-}${where} = ${ext(m.anti, i)}`);
      else lines.push(`${n}${where} = ${ext(m.preds, i)}`);
    }
  }
  return ['% \\usepackage{amssymb}', '\\[', '\\begin{array}{l}', lines.join(' \\\\\n'), '\\end{array}', '\\]'].join('\n');
}
