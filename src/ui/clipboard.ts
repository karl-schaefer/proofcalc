/**
 * Buttons that copy text. Where the browser refuses the clipboard, the text appears below the
 * button (or below `after`), selected, to be copied by hand.
 */
export function copyButton(label: string, text: () => string, after?: () => Element): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  let shown: HTMLPreElement | null = null;
  button.addEventListener('click', async () => {
    const content = text();
    const copied = await navigator.clipboard.writeText(content).then(() => true, () => false);
    if (!copied) {
      shown ??= (after?.() ?? button).insertAdjacentElement('afterend', document.createElement('pre')) as HTMLPreElement;
      shown.className = 'math scroll';
      shown.textContent = content;
      getSelection()?.selectAllChildren(shown);
    }
    button.textContent = copied ? 'copied' : 'select and copy';
    setTimeout(() => { button.textContent = label; }, 1500);
  });
  return button;
}
