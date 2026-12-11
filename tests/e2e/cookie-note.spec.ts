import { expect, test } from '@playwright/test';

// Phones: it slides up once you read down. Computers: only at the end of the page.
const readDown = (page: import('@playwright/test').Page) => page.mouse.wheel(0, 20000);

test('the cookie note shows up once the visitor reads down, closes with a tap anywhere, sets no cookie, and stays closed after a refresh', async ({ page }) => {
  await page.goto('/');
  const note = page.getByTestId('cookie-note');
  // Not over the drop box people came for.
  await expect(note).toHaveCount(0);
  await readDown(page);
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
  await readDown(page);
  await page.waitForTimeout(500);
  await expect(note).toHaveCount(0);
  // A new tab is a new visit: it shows again there, because nothing was kept.
  const fresh = await page.context().newPage();
  await fresh.goto('/');
  await readDown(fresh);
  await expect(fresh.getByTestId('cookie-note')).toBeVisible();
});

test('on a phone, the Fair enough button closes it too, and spans the note', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await readDown(page);
  const note = page.getByTestId('cookie-note');
  const button = note.getByRole('button', { name: 'Fair enough' });
  const [n, b] = [(await note.boundingBox())!, (await button.boundingBox())!];
  expect(b.width).toBeGreaterThan(n.width - 48);
  await button.click();
  await expect(note).toHaveCount(0);
});

test('on a computer, it waits for the questions near the end, sits small at the bottom left, and stays above the footer', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  const note = page.getByTestId('cookie-note');
  await page.mouse.wheel(0, 1500);
  await page.waitForTimeout(400);
  await expect(note).toHaveCount(0);
  await readDown(page);
  await expect(note).toBeVisible();
  await page.waitForTimeout(800); // let it finish sliding in
  const box = (await note.boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(290);
  expect(box.x).toBeLessThan(40);
  // Never over the footer (logo, credit, links).
  const footer = (await page.locator('footer').boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(footer.y + 1);
  await note.getByRole('button', { name: 'Fair enough' }).click();
  await expect(note).toHaveCount(0);
});
