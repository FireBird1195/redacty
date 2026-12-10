import { expect, test } from '@playwright/test';
import { expectPageRendered, openFixture, storedRects } from './helpers.ts';
import { FAKE } from '../../scripts/fixture-values.ts';

test('privacy page opens from the header badge and closes with Escape', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'How privacy works' }).click();
  await expect(page.getByTestId('privacy-page')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Redaction removes the information, not just hides it' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('privacy-page')).toHaveCount(0);
});

test('keyboard only: add a box, move and resize it with arrow keys', async ({ page }) => {
  await openFixture(page, '01-one-page-text.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByRole('button', { name: 'Add box' }).click();
  await expect(page.getByTestId('redaction-box')).toBeFocused();
  const [a] = await storedRects(page);
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Alt+ArrowRight');
  const [b] = await storedRects(page);
  expect(b.y - a.y).toBeCloseTo(0.02, 3);
  expect(b.width - a.width).toBeCloseTo(0.005, 3);
});

test('"What did we miss?" links to a GitHub issue that contains nothing from the document', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  const link = page.getByTestId('report-missed');
  const href = (await link.getAttribute('href'))!;
  expect(new URL(href).origin).toBe('https://github.com');
  expect(await link.getAttribute('rel')).toContain('noreferrer');
  const decoded = decodeURIComponent(href);
  for (const secret of ['ABCPT1234Q', 'Asha', 'asha.testuser', '05-fake-pii']) expect(decoded).not.toContain(secret);
});

test('remember my boxes: off by default; when on, the same file offers to restore; forget clears it', async ({ page }) => {
  await openFixture(page, '01-one-page-text.pdf');
  await expectPageRendered(page, 1);
  const toggle = page.getByLabel('Remember my boxes on this device');
  await expect(toggle).not.toBeChecked();
  await page.getByRole('button', { name: 'More tools' }).click();
  await page.getByRole('button', { name: 'Add box' }).click();
  // Off: nothing is saved.
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('redacty:boxes:')))).toEqual([]);

  await toggle.check();
  await page.getByRole('button', { name: 'More tools' }).click();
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

  await page.getByRole('button', { name: /start over/ }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('box-count')).toHaveText('7 boxes');

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await dialog.getByRole('button', { name: 'Discard and close' }).click();
  await expect(page.getByRole('heading', { name: 'Redact a PDF without uploading it.' })).toBeVisible();
});

test('next finding jumps to it and highlights it; scan again keeps decisions', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  const panel = page.getByTestId('suggestions-panel');
  await expect(panel.getByTestId('findings-summary')).toContainText('7 found');

  await panel.getByRole('button', { name: 'Next finding' }).click();
  await expect(page.locator('[data-testid=suggestion-outline].is-target')).toHaveCount(1);

  await panel.getByRole('button', { name: `Redact ${FAKE.pan}` }).click();
  await expect(panel.getByTestId('findings-summary')).toContainText('1 marked');
  await panel.getByRole('button', { name: 'Scan again' }).click();
  await expect(panel.getByTestId('findings-summary')).toContainText('7 found');
  await expect(panel.getByTestId('findings-summary')).toContainText('1 marked');
  await expect(page.locator('[data-category=pan]')).toHaveAttribute('data-status', 'accepted');
});
