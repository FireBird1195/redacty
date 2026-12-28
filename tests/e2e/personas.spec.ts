/**
 * What went wrong when Redacty was tried the way different people would use it:
 * a scan that went in upside down, a name all through a contract, a set of
 * payslips where some details have to stay, and reviewing without a mouse.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { degrees, PDFDocument } from '@cantoo/pdf-lib';
import { makePayslip } from '../scorecard/payslips.ts';
import { exportAndPreview } from './exportHelpers.ts';
import { expectPageRendered, fixturePath, openFixture } from './helpers.ts';

test.setTimeout(120_000);

/** The scanned payslip, fed in the wrong way round (the page itself isn't marked as turned). */
async function wrongWayUp(turn: 90 | 180): Promise<Buffer> {
  const out = await PDFDocument.create();
  const [scan] = await out.embedPdf(readFileSync(fixturePath('18-scanned-payslip.pdf')));
  const { width: w, height: h } = scan;
  const page = out.addPage(turn === 90 ? [h, w] : [w, h]);
  page.drawPage(scan, turn === 90 ? { x: h, y: 0, rotate: degrees(90) } : { x: w, y: h, rotate: degrees(180) });
  return Buffer.from(await out.save());
}
const rows = (page: Page) => page.getByTestId('suggestions-panel').getByTestId('suggestion');

for (const turn of [180, 90] as const) {
  test(`a scan that is ${turn === 180 ? 'upside down' : 'on its side'} is read, and its boxes land on the details`, async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('file-input').setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: await wrongWayUp(turn) });
    await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
    await expect(rows(page).filter({ hasText: 'asha.testuser@example.com' })).toHaveCount(1);
    await expect(page.getByTestId('unread-warning')).toHaveCount(0);

    // The same scan the right way up says where the email is; turned, it must be there too.
    const place = async () => {
      const id = await page.getByTestId('suggestion-outline').and(page.locator('[title^="Email"]')).first().getAttribute('data-candidate-id');
      const outline = (await page.locator(`[data-candidate-id="${id}"]`).first().boundingBox())!;
      const sheet = (await page.getByTestId('redaction-layer-1').boundingBox())!;
      return { x: (outline.x + outline.width / 2 - sheet.x) / sheet.width, y: (outline.y + outline.height / 2 - sheet.y) / sheet.height };
    };
    const turned = await place();
    await openFixture(page, '18-scanned-payslip.pdf');
    await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
    const upright = await place();
    const expected = turn === 180 ? { x: 1 - upright.x, y: 1 - upright.y } : { x: upright.y, y: 1 - upright.x };
    expect(turned.x).toBeCloseTo(expected.x, 1);
    expect(turned.y).toBeCloseTo(expected.y, 1);
  });
}

test('find a word and redact it everywhere, in one step that can be undone', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Find', exact: true }).click();
  const input = page.getByLabel(/^Find a word/);
  await expect(input).toBeFocused();
  await input.fill('page');
  const find = page.getByTestId('find-text');
  await expect(find.getByRole('status')).toContainText(/^\d+ places on \d+ pages\./);
  const places = await find.getByTestId('find-place').count();
  expect(places).toBeGreaterThan(1);
  await find.getByRole('button', { name: `Redact all ${places}` }).click();
  // Until the whole file has been checked it adds that more may turn up. A busy machine takes a while over that.
  await expect(find.getByRole('status')).toHaveText(`All ${places} are redacted.`, { timeout: 60_000 });
  await expect(input).toBeFocused();
  await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
  await expect(find.getByTestId('find-place')).toHaveCount(places);
  await input.fill('nowhere to be seen');
  await expect(find.getByRole('status')).toContainText('Not found in this file.');
});

test('"Redact all files" can go back to only what the person chose', async ({ page }) => {
  const slips = await Promise.all([0, 1, 2].map((n) => makePayslip('columns', n)));
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(slips.map((s) => ({ name: s.name, mimeType: 'application/pdf', buffer: Buffer.from(s.bytes) })));
  await expectPageRendered(page, 1);
  await rows(page).filter({ has: page.locator('[data-decide]') }).first().locator('[data-decide]').click();
  await page.getByTestId('redact-all-files').click();
  // Everything at once, with no question in the way.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const previews = page.getByTestId('files-panel').getByTestId('file-preview');
  for (const n of [0, 1, 2]) await expect(previews.nth(n)).toHaveAttribute('data-status', /boxes/, { timeout: 30_000 });
  await page.getByTestId('sweep-note').getByRole('button', { name: 'Only hide the 1 spot I chose' }).click();
  for (const n of [0, 1, 2]) await expect(previews.nth(n)).toContainText('1 box', { timeout: 30_000 });
});

test('a redacted detail: Show opens its box up on the page, Hide closes it, and Undo takes it off, all from the list', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  const panel = page.getByTestId('suggestions-panel');
  await panel.getByRole('button', { name: 'Redact All 7' }).click();
  const box = page.getByTestId('redaction-box');
  await expect(box).toHaveCount(7);
  const pan = panel.locator('[data-testid=suggestion][data-category=pan]');
  const open = page.locator('[data-see-through]');

  await pan.getByRole('button', { name: 'Show this detail' }).click();
  await expect(pan).toContainText('still hidden in the export');
  await expect(open).toHaveCount(1);
  await expect(open).toBeInViewport();
  expect(await open.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  await pan.getByRole('button', { name: 'Hide this detail' }).click();
  await expect(open).toHaveCount(0);
  // A press on the opened box closes it too.
  await pan.getByRole('button', { name: 'Show this detail' }).click();
  await open.click();
  await expect(open).toHaveCount(0);
  await expect(box).toHaveCount(7);

  await pan.getByRole('button', { name: 'Show this detail' }).click();
  await pan.getByRole('button', { name: /^Undo/ }).click();
  await expect(box).toHaveCount(6);
  await expect(pan).toHaveAttribute('data-status', 'pending');
  // The keyboard stays with it, and redacted again it starts out hidden.
  await expect(pan.locator('[data-decide]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(box).toHaveCount(7);
  await expect(open).toHaveCount(0);
});

test('a detail left open with Show is still blacked out in the export', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  const panel = page.getByTestId('suggestions-panel');
  await panel.getByRole('button', { name: 'Redact All 7' }).click();
  await panel.locator('[data-category=pan]').getByRole('button', { name: 'Show this detail' }).click();
  await expect(page.locator('[data-see-through]')).toHaveCount(1);
  const [x, y, w, h] = (await page.locator('[data-see-through]').getAttribute('data-rect'))!.split(',').map(Number);
  await exportAndPreview(page);
  // The finished file, drawn: nothing but black where the box was see-through.
  const canvas = page.getByTestId('preview-page-1').locator('canvas');
  await expect(canvas).toBeAttached({ timeout: 15_000 });
  const brightest = await canvas.evaluate((c: HTMLCanvasElement, [x, y, w, h]) => {
    const at = [Math.ceil(x * c.width) + 2, Math.ceil(y * c.height) + 2, Math.floor(w * c.width) - 4, Math.floor(h * c.height) - 4] as const;
    return c.getContext('2d')!.getImageData(...at).data.reduce((max, v, i) => (i % 4 === 3 ? max : Math.max(max, v)), 0);
  }, [x, y, w, h]);
  expect(brightest).toBeLessThan(40);
});

test('deciding with the keyboard moves on to the next suggestion', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expect(rows(page).first()).toBeVisible({ timeout: 20_000 });
  const pending = rows(page).and(page.locator('[data-status=pending]'));
  const before = await pending.count();
  await pending.first().locator('[data-decide]').focus();
  for (let n = 1; n <= 3; n++) {
    await page.keyboard.press('Enter');
    await expect(pending).toHaveCount(before - n);
    await expect(pending.first().locator('[data-decide]')).toBeFocused();
  }
});
