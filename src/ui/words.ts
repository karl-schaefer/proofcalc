/** Formulas in plain English, so that readers can see whether a formula says what they meant. */
import type { Argument, Formula, Term } from '../syntax/ast.ts';
import { printTerm } from '../syntax/print.ts';
import { typeset } from './math.ts';
import { h } from './vdom.ts';
import type { Element } from './vdom.ts';

const list = (items: string[]): string => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
const bracketed = (f: Formula): string => `(${words(f)})`;
const isQuantified = (f: Formula) => f.k === 'all' || f.k === 'ex';
const isConditional = (f: Formula) => f.k === 'imp' || f.k === 'iff';

/** Short enough to stand beside "and" without brackets. */
const isSimple = (f: Formula): boolean => ['atom', 'eq', 'top', 'bot'].includes(f.k) || (f.k === 'not' && ['atom', 'eq'].includes(f.a.k));
const part = (f: Formula): string => (isSimple(f) ? words(f) : bracketed(f));
/** What "necessarily" and "it is not the case that" apply to. */
const scope = (f: Formula): string => ('b' in f ? bracketed(f) : words(f));

function atom(name: string, args: Term[], holds: boolean): string {
  const [first, ...rest] = args.map(printTerm);
  if (first === undefined) return holds ? name : `not ${name}`;
  if (rest.length === 0) return `${first} is ${holds ? '' : 'not '}${name}`;
  if (rest.length === 1) return `${first} ${holds ? 'bears' : 'does not bear'} ${name} to ${rest[0]}`;
  return `${name} ${holds ? 'holds' : 'does not hold'} of ${list([first, ...rest])}`;
}

/** "x and y" of ∀x∀y, and what follows. */
function quantified(f: Formula): { variables: string[]; body: Formula } {
  const variables: string[] = [];
  let body = f;
  while (isQuantified(body) && body.k === f.k) {
    variables.push((body as Extract<Formula, { v: string }>).v);
    body = (body as Extract<Formula, { v: string }>).a;
  }
  return { variables, body };
}

export function words(f: Formula): string {
  switch (f.k) {
    case 'atom': return atom(f.name, f.args, true);
    case 'eq': return `${printTerm(f.left)} is the same as ${printTerm(f.right)}`;
    case 'top': return 'a triviality';
    case 'bot': return 'a contradiction';
    case 'not':
      if (f.a.k === 'atom') return atom(f.a.name, f.a.args, false);
      if (f.a.k === 'eq') return `${printTerm(f.a.left)} is not the same as ${printTerm(f.a.right)}`;
      if (f.a.k === 'ex') return `there is no ${f.a.v} such that ${words(f.a.a)}`;
      return `it is not the case that ${scope(f.a)}`;
    case 'box': return `necessarily ${scope(f.a)}`;
    case 'dia': return `possibly ${scope(f.a)}`;
    case 'and': case 'or': return `${f.a.k === f.k ? words(f.a) : part(f.a)} ${f.k} ${part(f.b)}`; // p and q and r
    case 'iff': return `${part(f.a)} if and only if ${part(f.b)}`;
    case 'imp': {
      const [from, to] = [isConditional(f.a) || isQuantified(f.a) ? bracketed(f.a) : words(f.a), isConditional(f.b) ? bracketed(f.b) : words(f.b)];
      return `if ${from}, then ${to}`;
    }
    case 'all': case 'ex': {
      const { variables, body } = quantified(f);
      if (f.k === 'all') return `for every ${list(variables)}: ${words(body)}`;
      return variables.length > 1 ? `there are ${list(variables)} such that ${words(body)}`
        : `there is ${/^[aefhilmnorsx]/.test(f.v) ? 'an' : 'a'} ${f.v} such that ${words(body)}`;
    }
  }
}

/** A sentence; a letter that begins it stays as it is, since p and P are different. */
const sentence = (f: Formula): string => {
  const text = typeset(words(f));
  return `${/^[a-z]{2}/.test(text) ? text[0].toUpperCase() + text.slice(1) : text}.`;
};

/** An argument read aloud. Longer ones are closed at first, unless `open` says otherwise. */
export function wordsView({ premises, conclusion }: Argument, open?: boolean): Element {
  const rows = [...premises.map((f, i) => [premises.length > 1 ? `Premise ${i + 1}` : 'Premise', sentence(f)]),
    [premises.length > 0 ? 'Conclusion' : 'Formula', sentence(conclusion)]];
  const length = rows.reduce((sum, [, text]) => sum + text.length, 0);
  return h('details', { open: open ?? length < 300 ? '' : undefined },
    h('summary', {}, 'In words'),
    h('dl', { class: 'words' }, rows.flatMap(([name, text]) => [h('dt', {}, name), h('dd', {}, text)])));
}
