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
  // No cookies, nothing kept on the device: only a note for this tab, gone when it closes.
  const stored = await page.evaluate(() => ({ cookies: document.cookie, local: localStorage.length, session: { ...sessionStorage } }));
  expect(stored).toEqual({ cookies: '', local: 0, session: { 'redacty.cookie-note': 'closed' } });
  expect(await page.context().cookies()).toEqual([]);
  // Not again after a refresh.
  await page.reload();
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(500);
  await expect(note).toHaveCount(0);
  // A new tab is a new visit: it shows again there, because nothing was kept.
  const fresh = await page.context().newPage();
  await fresh.goto('/');
  await fresh.mouse.wheel(0, 2000);
  await expect(fresh.getByTestId('cookie-note')).toBeVisible();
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
