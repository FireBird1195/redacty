import { expect, test } from '@playwright/test';

test('the cookie note shows up once the visitor reads down, sets no cookie, and closes', async ({ page }) => {
  await page.goto('/');
  const note = page.getByTestId('cookie-note');
  // Not over the drop box people came for.
  await expect(note).toHaveCount(0);
  await page.mouse.wheel(0, 2000);
  await expect(note).toBeVisible();
  await expect(note).toContainText('No cookie banner');
  await note.getByRole('button', { name: 'Fair enough' }).click();
  await expect(note).toHaveCount(0);
  // It said so, and it's true: no cookies, and closing it stored nothing.
  const stored = await page.evaluate(() => ({ cookies: document.cookie, local: localStorage.length, session: sessionStorage.length }));
  expect(stored).toEqual({ cookies: '', local: 0, session: 0 });
  expect(await page.context().cookies()).toEqual([]);
});
