/**
 * Automated accessibility scan (axe-core) of every main screen, against the
 * WCAG 2.0/2.1/2.2 A and AA rules axe can check by machine. This is not a
 * full WCAG audit: screen-reader use and judgement calls still need a person.
 */
import { expect, test } from '@playwright/test';
import { scan } from './a11y-scan.ts';
import { expectPageRendered, openFixture } from './helpers.ts';

test('start screen', async ({ page }) => {
  await page.goto('/');
  await scan(page, 'The start screen');
});

test('editor with suggestions, export dialog and finished screen', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await scan(page, 'The editor');
  await page.getByTestId('suggestions-panel').getByRole('button', { name: 'Redact all 7' }).click();
  await page.getByRole('button', { name: 'Export redacted PDF' }).click();
  await scan(page, 'The export dialog');
  await page.getByRole('button', { name: 'Create redacted PDF' }).click();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
  await scan(page, 'The finished screen');
});

test('privacy page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Privacy' }).first().click();
  await scan(page, 'The privacy page');
});
