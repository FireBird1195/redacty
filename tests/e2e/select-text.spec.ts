import { expect, test } from '@playwright/test';
import { drawBox, expectPageRendered, openFixture, storedRects } from './helpers.ts';

// 05-fake-pii.pdf is A4 (595 x 842 pt). Word positions are from `pdftotext -bbox`.
const W = 595.28;
const H = 841.89;
const at = (xPt: number, yPt: number) => ({ x: xPt / W, y: yPt / H });

test.beforeEach(async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Select', exact: true }).click();
});

test('in Select mode, dragging across text redacts it, one box per line', async ({ page }) => {
  // From "Asha" on the name line to the middle of the email address on the next line.
  await drawBox(page, 1, at(150, 119), at(160, 141));
  await expect(page.getByTestId('box-count')).toHaveText('2 boxes');
  const [name, email] = (await storedRects(page)).sort((a, b) => a.y - b.y);
  // "Asha Testuser" (143 to 221 pt), covered completely. The safety margin may
  // touch the colon of "name:" (ends at 140 pt), but not its letters.
  expect(name.x * W).toBeLessThan(143.4);
  expect(name.x * W).toBeGreaterThan(134);
  expect((name.x + name.width) * W).toBeGreaterThan(220.7);
  expect(name.y * H).toBeLessThan(113.3);
  expect((name.y + name.height) * H).toBeGreaterThan(124.3);
  // The second line from its start through the word the drag reached.
  expect(email.x * W).toBeLessThan(50);
  expect((email.x + email.width) * W).toBeGreaterThan(242.2);

  // The whole selection is one undo step.
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
});

test('a click on text, or a drag on empty paper, adds nothing', async ({ page }) => {
  await drawBox(page, 1, at(75, 119), at(75, 119)); // "Employee"
  await drawBox(page, 1, at(400, 300), at(500, 400));
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
});
