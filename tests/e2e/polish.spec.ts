import { expect, test } from '@playwright/test';
import { expectPageRendered, fixturePath, openFixture, storedRects } from './helpers.ts';
import { FAKE } from '../../scripts/fixture-values.ts';

test('privacy page opens from the footer link and closes with Escape', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'How privacy works', exact: true }).click();
  await expect(page.getByTestId('privacy-page')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Redaction removes the information, not just hides it' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('privacy-page')).toHaveCount(0);
});

test('keyboard only: add a box, move and resize it with arrow keys', async ({ page }) => {
  await openFixture(page, '01-one-page-text.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Add box' }).click();
  await expect(page.getByTestId('redaction-box')).toBeFocused();
  const [a] = await storedRects(page);
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Alt+ArrowRight');
  const [b] = await storedRects(page);
  expect(b.y - a.y).toBeCloseTo(0.02, 3);
  expect(b.width - a.width).toBeCloseTo(0.005, 3);
});

test('"What did we miss?" opens an email that contains nothing from the document', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  const link = page.getByTestId('report-missed');
  const href = (await link.getAttribute('href'))!;
  expect(href.startsWith('mailto:')).toBe(true);
  const decoded = decodeURIComponent(href);
  for (const secret of ['ABCPT1234Q', 'Asha', 'asha.testuser', '05-fake-pii']) expect(decoded).not.toContain(secret);
});

test('remember my boxes: off by default; when on, the same file offers to restore; forget clears it', async ({ page }) => {
  await openFixture(page, '01-one-page-text.pdf');
  await expectPageRendered(page, 1);
  const toggle = page.getByLabel('Remember my boxes on this device');
  await expect(toggle).not.toBeChecked();
  await page.getByRole('button', { name: 'Add box' }).click();
  // Off: nothing is saved.
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('redacty:boxes:')))).toEqual([]);

  await toggle.check();
  await page.getByRole('button', { name: 'Add box' }).click();
  const saved = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('redacty:boxes:')));
  expect(saved).toHaveLength(1);
  // Only numbers and ids; no text from the PDF.
  expect(saved[0][1]).not.toMatch(/Redacty|Lorem|fixture/i);

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await openFixture(page, '01-one-page-text.pdf');
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('restore-banner')).toContainText('Bring back your 2 boxes?');
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByTestId('redaction-box')).toHaveCount(2);

  await page.getByRole('button', { name: 'Forget all saved boxes' }).click();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('redacty:boxes:')))).toEqual([]);

  // A different file never gets the banner.
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('restore-banner')).toHaveCount(0);
});

test('closing with unsaved boxes asks first, and the logo does too', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  const panel = page.getByTestId('suggestions-panel');
  await panel.getByRole('button', { name: 'Redact all 7' }).click();
  await expect(page.getByTestId('box-count')).toHaveText('7 boxes');

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Close without exporting?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep working' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('box-count')).toHaveText('7 boxes');

  // The logo goes home too, but asks first while there is unsaved work.
  await page.getByRole('button', { name: 'Redacty home page' }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('box-count')).toHaveText('7 boxes');

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialog.getByRole('button', { name: 'Discard and close' }).click();
  await expect(page.getByRole('heading', { name: "Share what's needed. Nothing more." })).toBeVisible();
});

test('next finding jumps to it and highlights it', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  const panel = page.getByTestId('suggestions-panel');
  await expect(panel.getByTestId('findings-summary')).toContainText('7 found');

  await panel.getByRole('button', { name: 'Next finding' }).click();
  await expect(page.locator('[data-testid=suggestion-outline].is-target')).toHaveCount(1);

  await panel.getByRole('button', { name: `Redact ${FAKE.pan}` }).click();
  await expect(panel.getByTestId('findings-summary')).toContainText('1 marked');
  await expect(page.locator('[data-category=pan]')).toHaveAttribute('data-status', 'accepted');
});

test('with no work yet, the logo goes straight to the home page', async ({ page }) => {
  await openFixture(page, '01-one-page-text.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Redacty home page' }).click();
  await expect(page.getByRole('heading', { name: "Share what's needed. Nothing more." })).toBeVisible();
});

test('the finished-file page has the logo to go home, and no long downloads note', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  const panel = page.getByTestId('suggestions-panel');
  await expect(panel.getByTestId('findings-summary')).toContainText('7 found');
  await panel.getByRole('button', { name: `Redact ${FAKE.pan}` }).click();
  await page.getByRole('button', { name: 'Export redacted PDF' }).click();
  await page.getByRole('button', { name: 'Create redacted PDF' }).click();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });

  // The header says "Saved" once, without the downloads-list how-to.
  const preview = page.getByRole('dialog', { name: 'Redacted PDF preview' });
  await expect(preview.getByText('Saved', { exact: true })).toBeVisible();
  await expect(preview.getByText(/Can't find it/)).toHaveCount(0);
  // (Screen readers still hear "Saved to your downloads"; it takes no space.)
  expect((await preview.getByText('Saved to your downloads.').boundingBox())?.height ?? 0).toBeLessThanOrEqual(1);

  // The file is already in the downloads, so the logo goes straight home.
  await page.getByTestId('output-home').click();
  await expect(page.getByRole('heading', { name: "Share what's needed. Nothing more." })).toBeVisible();
});

test('clicking text or the logo leaves no blinking cursor; boxes you can type in still show one', async ({ page }) => {
  await page.goto('/');
  const caret = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).caretColor);
  expect(await caret('h1')).toBe('rgba(0, 0, 0, 0)');
  expect(await caret('header a, header button')).toBe('rgba(0, 0, 0, 0)');
  const typed = await page.evaluate(() => {
    const el = document.body.appendChild(document.createElement('input'));
    const c = getComputedStyle(el).caretColor;
    el.remove();
    return c;
  });
  expect(typed).not.toBe('rgba(0, 0, 0, 0)');
});

test('the upload box says Drop a file, lists the formats under the button, and the device note sits on the folder tab', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Drop a file', { exact: true })).toBeVisible();
  await expect(page.getByTestId('accepted-formats')).toHaveText('PDF, Word (.docx), JPG, PNG or HEIC');
  await expect(page.getByText('Stays on your device')).toBeVisible();
});

test('a file opening shows how to drag a box, then points at a suggestion; it stops once the person has done either', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  const hint = page.getByTestId('draw-hint');
  await expect(hint).toBeVisible();
  await expect(hint).toContainText(/Drag .*across anything to cover it/);
  // The drag is shown in the lower half of the screen.
  const caption = hint.getByText(/across anything/);
  const box = (await caption.boundingBox())!;
  expect(box.y).toBeGreaterThan(page.viewportSize()!.height / 2);
  await expect(hint).toContainText(/a yellow box to black it out/, { timeout: 8000 });
  // It's only a demo: nothing was redacted.
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
  // Clicking anywhere ends it straight away, and the click still works.
  await page.getByTestId('suggestion-outline').first().click();
  await expect(hint).toHaveCount(0);
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
  // Having tapped one, a second file in the same visit doesn't replay it.
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  const discard = page.getByRole('button', { name: /Discard|Close anyway|Leave/ });
  if (await discard.count()) await discard.first().click();
  await page.getByTestId('file-input').setInputFiles(fixturePath('05-fake-pii.pdf'));
  await expect(page.getByTestId('suggestion-outline').first()).toBeVisible();
  await page.waitForTimeout(800);
  await expect(hint).toHaveCount(0);
});

test('the window itself never scrolls past the editor or the finished screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto('/');
  await page.locator('input[type=file]').first().setInputFiles(fixturePath('20-codes-and-photos.pdf'));
  const panel = page.getByTestId('suggestions-panel');
  await expect(panel.locator('[data-category=image]')).toHaveCount(1, { timeout: 30_000 });
  const overflow = () => page.evaluate(() => document.scrollingElement!.scrollHeight - innerHeight);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await page.mouse.move(700, 400);
  for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 1000);
  expect(await page.evaluate(() => scrollY)).toBe(0);

  // Even if something does stick out past the editor (here a box placed far
  // down), the window stays put: it's locked while a file is open.
  await page.evaluate(() => {
    const stray = document.createElement('div');
    stray.style.cssText = 'position:absolute;top:6000px;width:10px;height:10px';
    document.querySelector('main')!.append(stray);
  });
  expect(await overflow()).toBeLessThanOrEqual(0);
  for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 1000);
  await page.keyboard.press('End');
  expect(await page.evaluate(() => scrollY)).toBe(0);

  await panel.getByRole('button', { name: /^Redact all/ }).click();
  await page.getByRole('button', { name: 'Export redacted PDF' }).click();
  await page.getByRole('button', { name: 'Create redacted PDF' }).click();
  await expect(page.getByTestId('preview-scroller')).toBeVisible({ timeout: 60_000 });
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test('closing the file gives the home page its normal scrolling back', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').first().setInputFiles(fixturePath('01-one-page-text.pdf'));
  await expect(page.locator('html')).toHaveClass(/editor-open/, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Close', exact: true }).last().click();
  await expect(page.locator('html')).not.toHaveClass(/editor-open/);
  await page.mouse.wheel(0, 600);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
});
