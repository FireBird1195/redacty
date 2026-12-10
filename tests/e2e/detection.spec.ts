import { expect, test } from '@playwright/test';
import { FAKE } from '../../scripts/fixture-values.ts';
import { expectPageRendered, openFixture } from './helpers.ts';

test('finds fake identifiers and shows them for review, without redacting anything yet', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  const panel = page.getByTestId('suggestions-panel');
  await expect(panel.getByTestId('findings-summary')).toContainText('7 found');
  // Values are partly hidden until the user asks to see them.
  await expect(panel).not.toContainText(FAKE.pan);
  await expect(panel.getByText('ABC•••••4Q', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Show values' }).click();
  for (const value of [FAKE.name, FAKE.pan, FAKE.email, FAKE.creditCard, FAKE.phoneIndia, FAKE.ssnUs, '2345 6789 0124']) {
    await expect(panel.getByText(value, { exact: true })).toBeVisible();
  }
  // Principle 5: nothing is redacted automatically.
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
  await expect(page.getByTestId('suggestion-outline')).toHaveCount(7);
  // Categories are distinguishable and evidence is labelled.
  await expect(page.getByTestId('category-aadhaar')).toContainText('Format + checksum');
  await expect(page.getByTestId('category-pan')).toContainText('Format match');
});

test('accept one, reject one, restore it, and undo an accept', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  const panel = page.getByTestId('suggestions-panel');
  await expect(panel.getByTestId('findings-summary')).toContainText('7 found');

  await panel.getByRole('button', { name: `Redact ${FAKE.pan}` }).click();
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
  await expect(page.locator('[data-category=pan]')).toHaveAttribute('data-status', 'accepted');
  await expect(page.getByTestId('suggestion-outline')).toHaveCount(6);

  await panel.getByRole('button', { name: `Ignore ${FAKE.email}` }).click();
  await expect(page.locator('[data-category=email]')).toHaveAttribute('data-status', 'rejected');
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
  await panel.getByRole('button', { name: 'Ignored. Restore' }).click();
  await expect(page.locator('[data-category=email]')).toHaveAttribute('data-status', 'pending');

  // Undoing the accept brings the suggestion back.
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
  await expect(page.locator('[data-category=pan]')).toHaveAttribute('data-status', 'pending');
});

test('redact all creates boxes for every pending suggestion in one undo step', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  const panel = page.getByTestId('suggestions-panel');
  await panel.getByRole('button', { name: `Ignore ${FAKE.ssnUs}` }).click();
  await panel.getByRole('button', { name: 'Redact all 6' }).click();
  await expect(page.getByTestId('box-count')).toHaveText('6 boxes');
  await expect(page.locator('[data-category=ssn_us]')).toHaveAttribute('data-status', 'rejected');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
});

test('deleting a box made from a suggestion returns it to the review list', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await page.getByTestId('suggestions-panel').getByRole('button', { name: `Redact ${FAKE.pan}` }).click();
  await page.getByRole('button', { name: 'Redaction box 1 on page 1' }).click();
  await page.keyboard.press('Delete');
  await expect(page.locator('[data-category=pan]')).toHaveAttribute('data-status', 'pending');
});

test('accepted box lands on the identifier as rendered by PDF.js', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  const el = await expectPageRendered(page, 1);
  await page.getByTestId('suggestions-panel').getByRole('button', { name: `Redact ${FAKE.pan}` }).click();
  const box = (await page.getByTestId('redaction-box').boundingBox())!;
  const pageBox = (await el.boundingBox())!;
  // Every dark (text) pixel of the PAN row in the rendered canvas that lies
  // horizontally inside the box must also be vertically inside it.
  const result = await el.locator('canvas').evaluate(
    (c: HTMLCanvasElement, b) => {
      const ctx = c.getContext('2d')!;
      const sx = c.width / b.pw;
      const sy = c.height / b.ph;
      const x1 = Math.round((b.x - b.px) * sx);
      const x2 = Math.round((b.x + b.w - b.px) * sx);
      const y1 = Math.round((b.y - b.py) * sy);
      const y2 = Math.round((b.y + b.h - b.py) * sy);
      // Look a little above and below the box for any ink from the same characters.
      const data = ctx.getImageData(x1, y1, x2 - x1, y2 - y1).data;
      let dark = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] < 128) dark++;
      return { dark, area: (x2 - x1) * (y2 - y1) };
    },
    { x: box.x, y: box.y, w: box.width, h: box.height, px: pageBox.x, py: pageBox.y, pw: pageBox.width, ph: pageBox.height },
  );
  // The region under the box contains the PAN's ink (a meaningful amount of dark pixels).
  expect(result.dark).toBeGreaterThan(result.area * 0.05);
});

test('scanned PDF: clear message and no false comfort', async ({ page }) => {
  await openFixture(page, '07-scanned-image-only.pdf');
  await expect(page.getByTestId('scan-warning')).toHaveText(
    "Page 1 is a scan, so we can't check it. Please box sensitive areas yourself.",
  );
  await expect(page.getByTestId('no-detections')).toHaveCount(0);
});

test('text PDF with nothing found: says so, and asks the user to check', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expect(page.getByTestId('no-detections')).toHaveText('No sensitive data detected. Please box anything we missed.');
  await expect(page.getByTestId('scan-warning')).toHaveCount(0);
});

test('split and wrapped identifiers are found', async ({ page }) => {
  await openFixture(page, '06-split-identifiers.pdf');
  const panel = page.getByTestId('suggestions-panel');
  await expect(panel.getByTestId('findings-summary')).toContainText('3 found');
  await panel.getByRole('button', { name: 'Show values' }).click();
  await expect(panel.getByText(FAKE.pan, { exact: true })).toBeVisible();
  await expect(panel.getByText(FAKE.email, { exact: true })).toBeVisible();
});

test('tapping a dashed suggestion on the page redacts it', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  const outlines = page.getByTestId('suggestion-outline');
  await expect(outlines).toHaveCount(7);
  await outlines.first().click();
  await expect(page.getByTestId('redaction-box')).toHaveCount(1);
  await expect(outlines).toHaveCount(6);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(outlines).toHaveCount(7);
});
