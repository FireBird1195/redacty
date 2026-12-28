/** Hints teach something once. However much the person does after that, the same one never comes back in that visit. */
import { expect, test, type Page } from '@playwright/test';
import { makePayslip } from '../scorecard/payslips.ts';
import { drawBox, expectPageRendered, fixturePath, openFixture } from './helpers.ts';

/** Notes every hint as it comes up, so one that shows for a moment between two checks still counts. */
async function watchHints(page: Page) {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { hintsSeen: string[] }).hintsSeen = seen;
    new MutationObserver((records) => {
      for (const r of records)
        for (const n of r.addedNodes) {
          if (!(n instanceof Element)) continue;
          for (const el of [n, ...n.querySelectorAll('[data-hint]')]) if (el.matches('[data-hint]')) seen.push(el.getAttribute('data-hint')!);
        }
    }).observe(document, { childList: true, subtree: true });
  });
  return (name: string) => page.evaluate((n) => (window as unknown as { hintsSeen: string[] }).hintsSeen.filter((h) => h === n).length, name);
}

const drawHint = (page: Page) => page.getByTestId('draw-hint');
const selectHint = (page: Page) => page.getByTestId('select-hint');
const mode = (page: Page, name: 'Select' | 'Draw boxes') => page.getByRole('button', { name, exact: true });

test('the drag hint plays once, and no change brings it back', async ({ page }) => {
  const times = await watchHints(page);
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(['02-multi-page.pdf', '05-fake-pii.pdf'].map(fixturePath));
  await expectPageRendered(page, 1);
  // It plays to its end without the person doing anything.
  await expect(drawHint(page)).toContainText(/across anything/);
  await expect(drawHint(page)).toHaveCount(0, { timeout: 12_000 });

  // Another file, and back.
  await page.getByRole('button', { name: 'Next file' }).click();
  await expect(page.getByTestId('suggestion-outline').first()).toBeVisible();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Previous file' }).click();
  await expectPageRendered(page, 1);
  // A page taken out: another page is now the first one.
  await page.getByRole('button', { name: 'Remove page 1' }).click();
  await expect(page.getByTestId('removed-1')).toBeVisible();
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Put page 1 back' }).click();
  // A box, and its undo.
  await drawBox(page, 1, { x: 0.2, y: 0.2 }, { x: 0.5, y: 0.25 });
  await page.getByRole('button', { name: 'Undo' }).last().click();
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
  await page.waitForTimeout(700);
  expect(await times('draw')).toBe(1);
});

test('the first time Select is on, it says to drag across text, on a line of the page; then never again', async ({ page }) => {
  const times = await watchHints(page);
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await mode(page, 'Select').click();
  await expect(drawHint(page)).toHaveCount(0);
  await expect(page.getByRole('status').getByText('Drag across text to black it out')).toBeVisible();
  // The demo runs over real words, and is only a demo.
  await expect(page.getByTestId('select-hint-line')).toBeInViewport();
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
  // The words stay until the person starts, and don't get in the way of the drag.
  await page.waitForTimeout(3500);
  await expect(selectHint(page).getByText('Drag across text')).toBeVisible();
  await drawBox(page, 1, { x: 0.25, y: 0.141 }, { x: 0.27, y: 0.167 });
  await expect(page.getByTestId('box-count')).toHaveText('2 boxes');
  await expect(selectHint(page)).toHaveCount(0);

  await mode(page, 'Draw boxes').click();
  await mode(page, 'Select').click();
  await page.waitForTimeout(700);
  expect(await times('select')).toBe(1);
});

test('Select on a page that is only a picture says why there is nothing to select', async ({ page }) => {
  await openFixture(page, '07-scanned-image-only.pdf');
  await expectPageRendered(page, 1);
  await mode(page, 'Select').click();
  await expect(selectHint(page)).toContainText('no text to select');
  await mode(page, 'Draw boxes').click();
  await expect(selectHint(page)).toHaveCount(0);
});

test('with less motion, the Select prompt is only words', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await mode(page, 'Select').click();
  await expect(selectHint(page)).toContainText('Drag across text to black it out');
  await expect(page.getByTestId('select-hint-line')).toHaveCount(0);
});

test('the Saved Layouts tool lights up once, not again on every file', async ({ page }) => {
  await page.goto('/');
  const slips = await Promise.all([0, 1].map((n) => makePayslip('columns', n)));
  await page.getByTestId('file-input').setInputFiles(slips.map((s) => ({ name: s.name, mimeType: 'application/pdf', buffer: Buffer.from(s.bytes) })));
  await expectPageRendered(page, 1);
  await page.getByTestId('suggestions-panel').getByRole('button', { name: /^Redact All/ }).click({ timeout: 20_000 });
  const button = page.getByTestId('layouts-button');
  await expect(button).toHaveClass(/\bglow\b/);
  await page.getByTestId('layouts-note').getByRole('button', { name: 'Not now' }).click();
  await page.getByRole('button', { name: 'Next file' }).click();
  await expectPageRendered(page, 1);
  await expect(button).toContainText('New');
  await expect(button).not.toHaveClass(/\bglow\b/);
});

test('the drawings on the start page play once and then rest', async ({ page }) => {
  await page.goto('/');
  const loops = () => page.evaluate(() => document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).length);
  await page.locator('.anim-lift').scrollIntoViewIfNeeded();
  await expect(page.locator('.anim-lift')).toHaveClass(/\bplay\b/);
  await page.locator('.anim-tap').scrollIntoViewIfNeeded();
  await expect(page.locator('.anim-tap')).toHaveClass(/\bplay\b/);
  expect(await loops()).toBe(0);
});
