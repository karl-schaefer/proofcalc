/** Typing formulas: symbols replace ASCII, and the keys below the field insert them. */
import { prettify } from './input.ts';
import { math } from './math.ts';
import { h, toDom } from './vdom.ts';

/** Symbol, what its key inserts, how it can be typed, and its name. */
const KEYS = [
  ['¬', '¬', '~', 'not'], ['∧', ' ∧ ', '&', 'and'], ['∨', ' ∨ ', '|', 'or'], ['→', ' → ', '->', 'if … then'],
  ['↔', ' ↔ ', '<->', 'if and only if'], ['∀', '∀', 'all', 'for all'], ['∃', '∃', 'some', 'there is'],
  ['=', ' = ', '=', 'is identical to'], ['≠', ' ≠ ', '!=', 'is distinct from'],
  ['□', '□', '[]', 'necessarily'], ['◇', '◇', '<>', 'possibly'], ['⊨', ' ⊨ ', '|=', 'therefore'],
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

/** Connects the fields with the keys; `changed` follows every edit, `entered` the Enter key. */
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
      // Shift+Enter starts a new line.
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      entered();
    });
  }
  for (const [symbol, inserted, typed, name] of KEYS) {
    const key = toDom(h('button', { type: 'button', title: name, 'aria-label': name }, math(symbol), h('small', {}, typed)), document);
    key.addEventListener('mousedown', (event) => event.preventDefault()); // the field keeps the focus
    key.addEventListener('click', () => {
      const { selectionStart: from, selectionEnd: to, value } = last;
      replaceText(last, /(^|\s)$/.test(value.slice(0, from)) ? inserted.trimStart() : inserted, from, to);
    });
    keys.append(key);
  }
}
