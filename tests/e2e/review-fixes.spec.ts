/**
 * Fixes from the outside reviews (Gemini, GPT): export trade-offs and file
 * name, dialogs that hold focus, review wording.
 */
import { expect, test } from '@playwright/test';
import { FAKE } from '../../scripts/fixture-values.ts';
import { expectPageRendered, openFixture } from './helpers.ts';

test('export says what the new file loses and lets you rename it', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Export redacted PDF' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create redacted PDF' });
  await expect(dialog.getByTestId('export-tradeoffs')).toContainText("won't have a password or a digital signature");

  const name = dialog.getByRole('textbox', { name: 'File name' });
  await expect(name).toHaveValue('05-fake-pii-redacted.pdf');
  await name.fill(`statement ${FAKE.pan}`);
  await expect(dialog).toContainText('seems to contain a private detail');
  await name.fill('march statement');
  await expect(dialog).toContainText('The name travels with the file');

  await dialog.getByRole('button', { name: 'Create redacted PDF' }).click();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download').click()]);
  expect(dl.suggestedFilename()).toBe('march statement.pdf');
});

test('dialogs keep keyboard focus inside, close on Escape and hand focus back', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  const opener = page.getByRole('button', { name: 'Export redacted PDF' });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Create redacted PDF' });
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('the Review count says what it counts', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await expect(page.getByRole('button', { name: 'Review (7 left)' })).toBeVisible();
  await expect(page.getByTestId('keep-needed')).toContainText('suggestions, not instructions');
  await page.getByTestId('suggestions-panel').getByRole('button', { name: 'Redact all 7' }).click();
  await expect(page.getByRole('button', { name: 'Review (all done)' })).toBeVisible();
  // Marked values are hidden in the list until asked for.
  await expect(page.getByTestId('suggestions-panel')).not.toContainText(FAKE.pan);
});
