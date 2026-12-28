import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Request } from '@playwright/test';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { FAKE } from '../../scripts/fixture-values.ts';
import { downloadOutput, exportAndPreview, hasTool, run } from './exportHelpers.ts';
import { expectPageRendered, openFixture, storedRects } from './helpers.ts';

test.setTimeout(120_000);

const A4 = { w: 595.28, h: 841.89 };
/**
 * Where the QR symbol sits on fixture 20's rotated page, as stored fractions.
 * The image is 160 pt; the writer adds a white quiet zone of 16 of its 148 px
 * on each side, so the dark symbol starts about 17 pt inside the image.
 */
const QUIET = (160 * 16) / 148;
const ROTATED_QR = {
  x: (100 + QUIET) / A4.w,
  y: 1 - (460 - QUIET) / A4.h,
  width: (160 - 2 * QUIET) / A4.w,
  height: (160 - 2 * QUIET) / A4.h,
};

test('finds QR codes, barcodes and photos, and the export leaves no readable code', async ({ page, baseURL }) => {
  const requests: Request[] = [];
  page.on('request', (r) => requests.push(r));
  await openFixture(page, '20-codes-and-photos.pdf');
  await expectPageRendered(page, 1);
  const panel = page.getByTestId('suggestions-panel');

  const codes = panel.locator('[data-category=barcode]');
  await expect(codes).toHaveCount(3, { timeout: 30_000 });
  await expect(codes.filter({ hasText: `QR code: ${FAKE.name}|${FAKE.pan}` })).toHaveCount(2);
  await expect(codes.filter({ hasText: 'Barcode (Code128): INV-2026-000123' })).toHaveCount(1);
  // The photo is suggested; the QR and barcode images are not suggested twice.
  await expect(panel.locator('[data-category=image]')).toHaveCount(1);
  await expect(panel.getByTestId('findings-summary')).not.toContainText('Looking for');

  await panel.getByRole('button', { name: 'Redact all 4' }).click();
  await expect(page.getByTestId('redaction-box')).toHaveCount(4);

  // The box on the rotated page fully covers where the QR was drawn.
  const rects = await storedRects(page);
  const covering = rects.filter(
    (r) =>
      r.x <= ROTATED_QR.x + 0.002 &&
      r.y <= ROTATED_QR.y + 0.002 &&
      r.x + r.width >= ROTATED_QR.x + ROTATED_QR.width - 0.002 &&
      r.y + r.height >= ROTATED_QR.y + ROTATED_QR.height - 0.002,
  );
  expect(covering.length).toBeGreaterThanOrEqual(1);

  // Reader came from our own site only.
  const origin = new URL(baseURL!).origin;
  for (const r of requests) {
    const url = new URL(r.url());
    if (url.protocol === 'blob:' || url.protocol === 'data:') continue;
    expect(url.origin, r.url()).toBe(origin);
  }
  expect(requests.some((r) => r.url().endsWith('barcode/zxing_reader.wasm'))).toBe(true);

  // Independent check: render the exported PDF with poppler and try to read codes from it.
  await exportAndPreview(page);
  const out = await downloadOutput(page);
  test.skip(!hasTool('pdftoppm'), 'poppler-utils not installed');
  const dir = mkdtempSync(join(tmpdir(), 'redacty-codes-'));
  run('pdftoppm', ['-r', '150', '-png', out.path, join(dir, 'p')]);
  prepareZXingModule({
    overrides: { wasmBinary: readFileSync('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm').buffer as ArrayBuffer },
  });
  const pngs = readdirSync(dir).filter((f) => f.endsWith('.png'));
  expect(pngs).toHaveLength(2);
  for (const f of pngs) {
    const found = await readBarcodes(new Blob([readFileSync(join(dir, f))]), { tryHarder: true });
    expect(found.filter((r) => r.isValid), f).toHaveLength(0);
  }
});

test('the original fixture really has readable codes (so the test above means something)', async () => {
  test.skip(!hasTool('pdftoppm'), 'poppler-utils not installed');
  const dir = mkdtempSync(join(tmpdir(), 'redacty-codes-'));
  run('pdftoppm', ['-r', '150', '-png', 'tests/fixtures/20-codes-and-photos.pdf', join(dir, 'p')]);
  prepareZXingModule({
    overrides: { wasmBinary: readFileSync('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm').buffer as ArrayBuffer },
  });
  let total = 0;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.png'))) {
    total += (await readBarcodes(new Blob([readFileSync(join(dir, f))]), { tryHarder: true })).filter((r) => r.isValid).length;
  }
  expect(total).toBe(3);
});

test('tapping one of two identical codes on the page blacks out only that one', async ({ page }) => {
  await openFixture(page, '20-codes-and-photos.pdf');
  await expectPageRendered(page, 1);
  const qr = page.getByTestId('suggestions-panel').locator('[data-category=barcode]', { hasText: `QR code: ${FAKE.name}|${FAKE.pan}` });
  await expect(qr).toHaveCount(2, { timeout: 30_000 });
  await page.locator('[data-testid=suggestion-outline][aria-label*="QR code" i], [data-testid=suggestion-outline][aria-label*="barcode" i]').first().click();
  await expect(page.getByTestId('redaction-box')).toHaveCount(1);
  await expect(qr.and(page.locator('[data-status=pending]'))).toHaveCount(1);
});
