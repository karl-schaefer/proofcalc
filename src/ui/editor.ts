/** Typing formulas: symbols replace ASCII, and the keys below the field insert them. */
import { prettify } from './input.ts';
import { math } from './math.ts';
import { h, toDom } from './vdom.ts';

/** Symbol, what its key inserts, its name, the word below it (typing it gives the symbol), and an ASCII spelling. */
const KEYS = [
  ['¬', '¬', 'negation', 'not', '~'], ['∧', ' ∧ ', 'conjunction', 'and', '&'], ['∨', ' ∨ ', 'disjunction', 'or', '|'],
  ['→', ' → ', 'conditional', 'implies', '->'], ['↔', ' ↔ ', 'biconditional', 'iff', '<->'],
  ['⥽', ' ⥽ ', 'strict implication', 'strictly', '\\strictif'],
  ['∀', '∀', 'universal quantifier', 'all', '\\forall'], ['∃', '∃', 'existential quantifier', 'some', '\\exists'],
  ['=', ' = ', 'identity', 'same', '='], ['≠', ' ≠ ', 'non-identity', 'other', '!='],
  ['□', '□', 'necessity', 'must', '[]'], ['◇', '◇', 'possibility', 'can', '<>'],
  ['∘', '∘', 'consistency', 'consistent', '\\circ'],
  ['@', '@', 'actuality', 'actually', '@'], ['⊥', '⊥', 'falsum', 'bot', '_|_'], ['⊨', ' ⊨ ', 'consequence', 'so', '|='],
];

/** Puts text in place of a range so that the browser's undo still works. */
function replaceText(field: HTMLTextAreaElement, text: string, from: number, to: number): void {
  field.focus();
  field.setSelectionRange(from, to);
  if (!document.execCommand(text ? 'insertText' : 'delete', false, text)) {
    field.setRangeText(text, from, to, 'end');
    field.dispatchEvent(new Event('input'));
  }
}

/** Replaces only the stretch that differs. */
function replaceValue(field: HTMLTextAreaElement, text: string, cursor: number): void {
  const old = field.value;
  let start = 0;
  while (start < text.length && text[start] === old[start]) start++;
  let end = 0;
  while (end < Math.min(text.length, old.length) - start && text.at(-1 - end) === old.at(-1 - end)) end++;
  replaceText(field, text.slice(start, text.length - end), start, old.length - end);
  field.setSelectionRange(cursor, cursor);
}

/** Text fields grow with their text. */
export function fit(field: HTMLTextAreaElement): void {
  field.style.height = 'auto';
  field.style.height = `${field.scrollHeight + 2}px`;
}

/** Premises numbered in the margin and a line above the conclusion, as in natural deduction. */
export function mark(field: HTMLTextAreaElement): void {
  // Found by class: extensions such as LanguageTool put elements of their own next to fields.
  const gutter = field.closest('.field')!.querySelector<HTMLElement>('.gutter')!;
  const lines = (field.value || field.placeholder).split('\n');
  const filled = lines.flatMap((line, i) => (line.trim() ? [i] : []));
  const turnstile = lines.findIndex((line) => /⊨|\|[=-]/.test(line));
  const oneLine = turnstile >= 0 && !/^\s*(⊨|\|[=-])/.test(lines[turnstile]);
  const conclusion = turnstile >= 0 ? turnstile : filled.at(-1) ?? 0;
  const { lineHeight, paddingTop } = getComputedStyle(field);
  const at = (i: number) => `${field.offsetTop + parseFloat(paddingTop) + i * parseFloat(lineHeight)}px`;
  // Long lines scroll sideways; they pass under a strip behind the numbers instead of through them.
  gutter.style.setProperty('--top', `${field.getBoundingClientRect().top - gutter.getBoundingClientRect().top + field.clientTop}px`);
  gutter.style.setProperty('--height', `${field.clientHeight}px`);
  const marks: HTMLElement[] = [];
  let n = 0;
  for (const i of oneLine ? [] : filled.filter((i) => i < conclusion)) {
    let depth = 0;
    const k = 1 + [...lines[i]].filter((c) => (depth += c === '(' ? 1 : c === ')' ? -1 : 0, c === ',' && depth === 0)).length;
    const label = Object.assign(document.createElement('span'), { textContent: k > 1 ? `${n + 1}–${n + k}` : String(n + 1) });
    label.style.top = at(i);
    marks.push(label);
    n += k;
  }
  if (n > 0) {
    const rule = Object.assign(document.createElement('i'), { className: 'rule' });
    rule.style.top = at(conclusion);
    marks.push(rule);
  }
  gutter.replaceChildren(...marks);
}

/** Connects the fields with the keys; `changed` follows every edit, `entered` Ctrl+Enter. */
export function editor(fields: HTMLTextAreaElement[], keys: HTMLElement, changed: () => void, entered: () => void): void {
  let last = fields[0]; // the field the keys write to
  let replacing = false;
  for (const field of fields) {
    field.addEventListener('focus', () => { last = field; });
    field.addEventListener('input', (event) => {
      if (replacing) return;
      const { inputType = '', isComposing } = event as InputEvent;
      if (!isComposing && inputType.startsWith('insert')) {
        const { text, cursor } = prettify(field.value, field.selectionStart);
        if (text !== field.value) {
          replacing = true;
          replaceValue(field, text, cursor);
          replacing = false;
        }
      }
      fit(field);
      changed();
    });
    field.addEventListener('keydown', (event) => {
      // Enter alone starts a new line, for the next premise.
      if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.isComposing) return;
      event.preventDefault();
      entered();
    });
  }
  for (const [symbol, inserted, name, word, ascii] of KEYS) {
    const key = toDom(h('button', { type: 'button', title: `${name}: type ${word} or ${ascii}`, 'aria-label': name }, math(symbol), h('small', {}, word)), document);
    key.addEventListener('mousedown', (event) => event.preventDefault()); // the field keeps the focus
    key.addEventListener('click', () => {
      const { selectionStart: from, selectionEnd: to, value } = last;
      replaceText(last, /(^|\s)$/.test(value.slice(0, from)) ? inserted.trimStart() : inserted, from, to);
    });
    keys.append(key);
  }
}
