import { expect, test } from '@playwright/test';

test('typing an argument produces a proof in the browser', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  const argument = page.getByRole('textbox', { name: /premises/i });
  await argument.fill('p -> q\np\nq');
  await expect(argument).toHaveValue('p → q\np\nq');
  await expect(page.locator('.gutter span')).toHaveText(['1', '2']);
  await expect(page.locator('#verdict')).toHaveText(/^Valid\b/);
  await expect(page.locator('#tree > details').first()).toHaveJSProperty('open', true);
  await expect(page.locator('#tree svg')).toBeVisible();
  await expect(page.locator('#tree').getByRole('button', { name: 'LaTeX' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('long premises scroll under the line numbers, not through them', async ({ page }) => {
  await page.goto('/');
  const argument = page.getByRole('textbox', { name: /premises/i });
  await argument.fill(`${'∀x(Fx → Gx) ∧ '.repeat(12)}p\np\nq`);
  await argument.evaluate((field) => { field.scrollLeft = 300; });
  const cover = await page.evaluate(() => {
    const field = document.querySelector('#argument');
    const gutter = document.querySelector('.gutter');
    const strip = getComputedStyle(gutter, '::before');
    const inside = field.getBoundingClientRect().top - gutter.getBoundingClientRect().top + field.clientTop;
    return { scrolled: field.scrollLeft > 0, aligned: Math.abs(parseFloat(strip.top) - inside) < 0.5 && Math.abs(parseFloat(strip.height) - field.clientHeight) < 0.5,
      opaque: strip.backgroundColor === getComputedStyle(document.body).backgroundColor,
      covers: parseFloat(strip.left) + parseFloat(strip.width) >= gutter.querySelector('span').getBoundingClientRect().width };
  });
  expect(cover).toEqual({ scrolled: true, aligned: true, opaque: true, covers: true });
});

test('Ctrl+Enter selects the syntax error', async ({ page }) => {
  await page.goto('/');
  const argument = page.getByRole('textbox', { name: /premises/i });
  await argument.fill('p ⊨ )');
  await argument.press('Control+Enter');
  await expect(page.locator('#message')).toBeVisible();
  await expect(argument).toBeFocused();
  await expect(argument).toHaveJSProperty('selectionStart', 4);
  await expect(argument).toHaveJSProperty('selectionEnd', 5);
});

test('changing a modal setting updates the answer and survives sharing', async ({ page, context }) => {
  await page.goto('/');
  const source = '□p ⊨ p';
  await page.getByRole('textbox', { name: /premises/i }).fill(source);
  await expect(page.locator('#verdict')).toHaveText(/^Invalid in K\b/);
  await expect(page.locator('#model svg')).toBeVisible();
  await expect(page.locator('#tree > details').first()).toHaveJSProperty('open', false);
  await page.getByText('Attempted proof', { exact: false }).click();
  await expect(page.locator('#tree svg')).toBeVisible();

  await page.getByRole('checkbox', { name: /reflexive/i }).check();
  await expect(page.locator('#verdict')).toHaveText(/^Valid in T\b/);
  await expect(page).toHaveURL(/&l=T$/);
  const shared = await context.newPage();
  await shared.goto(page.url());
  await expect(shared.getByRole('textbox', { name: /premises/i })).toHaveValue(source);
  await expect(shared.getByRole('checkbox', { name: /reflexive/i })).toBeChecked();
  await expect(shared.locator('#verdict')).toHaveText(/^Valid in T\b/);
});

test('changing a countermodel updates its evaluation and retains keyboard focus', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: /premises/i }).fill('p ⊨ q');
  await expect(page.locator('#verdict')).toHaveText(/^Invalid\b/);
  const model = page.locator('#model');
  const value = model.getByRole('button', { name: 'false' });
  await expect(value).toBeVisible();
  await value.focus();
  await value.press('Enter');
  const changed = model.locator('button[data-name="q"]');
  await expect(changed).toHaveText('true');
  await expect(changed).toBeFocused();
  await expect(model).toContainText(/not a countermodel/i);
  await changed.press('Enter');
  await expect(changed).toHaveText('false');
  await expect(model).toContainText(/still a countermodel/i);
});

test('arrows and extensions of a modal countermodel can be changed and reset', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: /premises/i }).fill('□∃x Fx ⊨ ∃x□Fx');
  await expect(page.locator('#verdict')).toHaveText(/^Invalid in K\b/);
  const model = page.locator('#model');
  const loop = model.locator('button[data-edit="arrow"][data-from="0"][data-to="0"]');
  await expect(loop).toHaveAttribute('aria-pressed', 'false');
  await loop.click();
  await expect(loop).toHaveAttribute('aria-pressed', 'true');
  await expect(loop).toBeFocused();
  await expect(model).toContainText(/not a countermodel: premise 1 is not true/i);
  await model.getByRole('button', { name: 'back to the countermodel found' }).click();
  await expect(model).toContainText(/still a countermodel/i);
  await expect(loop).toHaveAttribute('aria-pressed', 'false');
});

test('stopping an unanswered worker allows a fresh check', async ({ page }) => {
  await page.addInitScript(() => {
    const NativeWorker = window.Worker;
    let first = true;
    window.Worker = class extends NativeWorker {
      constructor(url, options) {
        const source = first
          ? URL.createObjectURL(new Blob(['self.onmessage = () => {};'], { type: 'text/javascript' }))
          : url;
        super(source, options);
        first = false;
      }
    };
  });
  await page.goto('/');
  const argument = page.getByRole('textbox', { name: /premises/i });
  await argument.fill('p ⊨ q');
  await expect(page.getByRole('status')).toHaveText('Working…');
  await page.getByRole('button', { name: 'stop', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText(/^Stopped\./);
  await expect(page.locator('#results')).toBeHidden();

  await argument.fill('q ⊨ q');
  await expect(page.locator('#verdict')).toHaveText(/^Valid\b/);
});
