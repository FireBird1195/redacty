import { expect, test } from '@playwright/test';

test('the cookie note shows up once the visitor reads down, closes with a tap anywhere, sets no cookie, and stays closed after a refresh', async ({ page }) => {
  await page.goto('/');
  const note = page.getByTestId('cookie-note');
  // Not over the drop box people came for.
  await expect(note).toHaveCount(0);
  await page.mouse.wheel(0, 2000);
  await expect(note).toBeVisible();
  await expect(note).toContainText('No cookie banner');
  // A tap on its text closes it, not only the button.
  await note.getByText('No cookie banner').click();
  await expect(note).toHaveCount(0);
  // It said so, and it's true: no cookies. Just one note that it was closed.
  const stored = await page.evaluate(() => ({ cookies: document.cookie, local: { ...localStorage }, session: sessionStorage.length }));
  expect(stored).toEqual({ cookies: '', local: { 'redacty.cookie-note': 'closed' }, session: 0 });
  expect(await page.context().cookies()).toEqual([]);
  // Once means once: not again after a refresh.
  await page.reload();
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(500);
  await expect(note).toHaveCount(0);
});

test('the Fair enough button closes it too, and spans the note', async ({ page }) => {
  await page.goto('/');
  await page.mouse.wheel(0, 2000);
  const note = page.getByTestId('cookie-note');
  const button = note.getByRole('button', { name: 'Fair enough' });
  const [n, b] = [(await note.boundingBox())!, (await button.boundingBox())!];
  expect(b.width).toBeGreaterThan(n.width - 48);
  await button.click();
  await expect(note).toHaveCount(0);
});
