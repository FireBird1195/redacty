import { expect, test, type Page, type Request } from '@playwright/test';
import { FAKE } from '../../scripts/fixture-values.ts';
import { scan } from './a11y-scan.ts';
import { extraParts } from '../../src/export/pictureBytes.ts';
import { downloadOutput, exportPhoto, hasTool, run } from './exportHelpers.ts';
import { drawBox, expectPageRendered, fixturePath } from './helpers.ts';

test.setTimeout(120_000);

async function openFiles(page: Page, names: string[]) {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(names.map(fixturePath));
}

test('a sideways phone photo opens upright, is read, comes back as a photo, and its location and camera details never reach the file', async ({ page }) => {
  await openFiles(page, ['25-card-photo-sideways.jpg']);
  const first = await expectPageRendered(page, 1);
  // The camera saved it on its side; the page comes out upright (wider than tall, like the card).
  const box = (await first.boundingBox())!;
  expect(box.width).toBeGreaterThan(box.height);
  await expect(page.getByText('25-card-photo-sideways.jpg')).toBeVisible();

  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  const panel = page.getByTestId('suggestions-panel');
  const fromImage = panel.locator('[data-testid=suggestion]', { hasText: 'read from an image' });
  await expect(fromImage.filter({ hasText: FAKE.pan })).toHaveCount(1);
  await expect(fromImage.filter({ hasText: 'ASHA TESTUSER' })).toHaveCount(1);
  await expect(fromImage.filter({ hasText: '14/08/1995' })).toHaveCount(1);

  await panel.getByRole('button', { name: /^Redact all/ }).click();
  await exportPhoto(page);
  await expect(page.getByTestId('verification')).toContainText('5 of 5 checks passed');
  await expect(page.getByTestId('preview-photo')).toBeVisible();
  await scan(page, 'the finished photo');
  const { bytes, name } = await downloadOutput(page);
  expect(name).toBe('redacted-photo.jpg');
  expect(extraParts(bytes, 'jpg')).toEqual([]);
  const text = bytes.toString('latin1');
  // The photo's EXIF block (camera name, GPS) was dropped when the picture was redrawn.
  expect(text).not.toContain('FAKECAM');
  expect(text).not.toContain('Exif');
});

test('an iPhone HEIC photo opens (decoder loaded from this site only) and is read', async ({ page, baseURL }) => {
  const requests: Request[] = [];
  page.on('request', (r) => requests.push(r));
  await openFiles(page, ['26-card-photo.heic']);
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  const fromImage = page.getByTestId('suggestions-panel').locator('[data-testid=suggestion]', { hasText: 'read from an image' });
  await expect(fromImage.filter({ hasText: FAKE.pan })).toHaveCount(1);
  const origin = new URL(baseURL!).origin;
  for (const r of requests) {
    const url = new URL(r.url());
    if (url.protocol === 'blob:' || url.protocol === 'data:') continue;
    expect(url.origin, r.url()).toBe(origin);
  }
});

/** Size, and the colour at a few points (as fractions), of a finished picture. */
const look = (page: Page, bytes: Buffer, mime: string, points: [number, number][]) =>
  page.evaluate(
    async ({ data, mime, points }) => {
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: mime }));
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(bmp, 0, 0);
      return { width: bmp.width, height: bmp.height, colours: points.map(([x, y]) => [...ctx.getImageData(Math.floor(x * bmp.width), Math.floor(y * bmp.height), 1, 1).data]) };
    },
    { data: bytes.toString('base64'), mime, points },
  );
const black = (c: number[]) => Math.max(c[0], c[1], c[2]) < 30;

/** A made-up picture, drawn in the page: red, green, blue and yellow quarters. */
const quarters = async (page: Page, width: number, height: number, mime: string): Promise<Buffer> =>
  Buffer.from(
    await page.evaluate(
      ({ width, height, mime }) => {
        const c = document.createElement('canvas');
        c.width = width;
        c.height = height;
        const ctx = c.getContext('2d')!;
        ['#f00', '#0f0', '#00f', '#ff0'].forEach((colour, i) => {
          ctx.fillStyle = colour;
          ctx.fillRect((i % 2) * (width / 2), Math.floor(i / 2) * (height / 2), width / 2, height / 2);
        });
        return c.toDataURL(mime).split(',')[1];
      },
      { width, height, mime },
    ),
    'base64',
  );

test('a turned PNG stays a PNG at its own size, with the box where it was drawn', async ({ page }) => {
  await page.goto('/');
  const buffer = await quarters(page, 400, 200, 'image/png');
  await page.getByTestId('file-input').setInputFiles({ name: 'chart.png', mimeType: 'image/png', buffer });
  await expectPageRendered(page, 1);
  await drawBox(page, 1, { x: 0.05, y: 0.1 }, { x: 0.3, y: 0.4 }); // in the red quarter
  await page.getByRole('button', { name: /^Rotate right/ }).click();
  await exportPhoto(page);
  const { bytes, name } = await downloadOutput(page);
  expect(name).toBe('redacted-photo.png');
  expect(extraParts(bytes, 'png')).toEqual([]);
  // Turned right: red goes to the top right, blue to the top left.
  const out = await look(page, bytes, 'image/png', [[0.75, 0.15], [0.95, 0.45], [0.25, 0.25], [0.25, 0.75], [0.75, 0.75]]);
  expect([out.width, out.height]).toEqual([200, 400]);
  expect(black(out.colours[0])).toBe(true);
  expect(out.colours.slice(1).map((c) => c.slice(0, 3))).toEqual([[255, 0, 0], [0, 0, 255], [255, 255, 0], [0, 255, 0]]);
});

test('a WebP comes back as a JPG, and a photo too big for browsers is made smaller and says so', async ({ page }) => {
  await page.goto('/');
  const buffer = await quarters(page, 6000, 4000, 'image/webp');
  await page.getByTestId('file-input').setInputFiles({ name: 'big.webp', mimeType: 'image/webp', buffer });
  await expectPageRendered(page, 1);
  await drawBox(page, 1, { x: 0.05, y: 0.1 }, { x: 0.3, y: 0.4 });
  await exportPhoto(page);
  await expect(page.getByTestId('shrunk-note')).toContainText('4898 × 3265');
  const { bytes, name } = await downloadOutput(page);
  expect(name).toBe('redacted-photo.jpg');
  const out = await look(page, bytes, 'image/jpeg', [[0.15, 0.25], [0.4, 0.25]]);
  expect(black(out.colours[0])).toBe(true);
  expect(out.colours[1][0]).toBeGreaterThan(240);
});

test('a photo can still come back as a PDF', async ({ page }) => {
  await openFiles(page, ['27-payslip-screenshot.png']);
  await expectPageRendered(page, 1);
  await drawBox(page, 1, { x: 0.1, y: 0.1 }, { x: 0.5, y: 0.2 });
  await exportPhoto(page, 'PDF');
  const { bytes, name } = await downloadOutput(page);
  expect(name).toBe('redacted-photo.pdf');
  expect(bytes.toString('latin1').startsWith('%PDF-')).toBe(true);
});

/** Each page's size in points, by a second PDF reader. */
const pageSizes = (path: string) => [...run('pdfinfo', ['-l', '99', path]).matchAll(/size:\s+([\d.]+) x ([\d.]+)/g)].map((m) => [Math.round(Number(m[1])), Math.round(Number(m[2]))]);

async function createPdf(page: Page) {
  await page.getByTestId('combine-start').click();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
  return downloadOutput(page);
}

test('photos side by side go into one PDF, laid out as chosen, moved or left out', async ({ page }) => {
  await openFiles(page, ['25-card-photo-sideways.jpg', '26-card-photo.heic', '27-payslip-screenshot.png']);
  await page.getByRole('button', { name: /^Separate files/ }).click();
  await expectPageRendered(page, 1);
  await drawBox(page, 1, { x: 0.05, y: 0.05 }, { x: 0.95, y: 0.95 });
  await page.getByTestId('combine-photos').click();
  const dialog = page.getByRole('dialog', { name: 'Photos in one PDF' });
  await expect(dialog.getByTestId('combine-summary')).toHaveText('3 photos on 3 A4 pages');
  await expect(dialog.getByTestId('combine-warning')).toContainText('Nothing is blacked out in 2 photos.');
  await scan(page, 'Photos in one PDF');

  await dialog.getByText('2', { exact: true }).click();
  await expect(dialog.getByTestId('combine-page')).toHaveCount(2);
  // Leave the payslip out, then put the redacted photo second.
  await dialog.getByRole('button', { name: 'Photo 3' }).click();
  await dialog.getByRole('button', { name: 'Leave out' }).click();
  await expect(dialog.getByTestId('combine-summary')).toHaveText('2 photos on 1 A4 page');
  await dialog.getByRole('button', { name: 'Photo 1' }).click();
  await dialog.getByRole('button', { name: 'Later' }).click();

  const { bytes, path, name } = await createPdf(page);
  expect(name).toBe('redacted-photos.pdf');
  expect(bytes.toString('latin1')).not.toContain('FAKECAM');
  if (hasTool('pdfinfo')) expect(pageSizes(path)).toEqual([[595, 842]]);
  // The preview draws the finished file: the top photo is clear, the bottom one black.
  await expect(page.locator('[data-testid=preview-page-1] [data-status=done]')).toBeVisible();
  const shades = await page.locator('[data-testid=preview-page-1] canvas').evaluate((c: HTMLCanvasElement) => [0.27, 0.73].map((y) => c.getContext('2d')!.getImageData(c.width / 2, c.height * y, 1, 1).data[0]));
  expect(shades[0]).toBeGreaterThan(150);
  expect(shades[1]).toBeLessThan(30);
  await page.getByRole('button', { name: 'Back to editing' }).click();
  await expect(page.locator('[data-testid=file-preview]', { hasText: 'Downloaded' })).toHaveCount(2);
});

test('several photos at once: One PDF makes a page of each, in the order picked', async ({ page }) => {
  await openFiles(page, ['25-card-photo-sideways.jpg', '27-payslip-screenshot.png']);
  await expect(page.getByRole('dialog', { name: 'One PDF, or separate files?' })).toBeVisible();
  await scan(page, 'One PDF, or separate files');
  await page.getByRole('button', { name: /^One PDF/ }).click();
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('page-indicator')).toHaveText('Page 1 of 2');
  const first = (await page.getByTestId('page-1').boundingBox())!;
  const second = (await page.getByTestId('page-2').boundingBox())!;
  expect(first.width).toBeGreaterThan(first.height); // the card
  expect(second.height).toBeGreaterThan(second.width); // the payslip

  await page.getByRole('button', { name: 'Export redacted PDF' }).click();
  const dialog = page.getByRole('dialog', { name: 'Photos in one PDF' });
  await expect(dialog.getByTestId('combine-page')).toHaveCount(2);
  await expect(dialog.locator('img')).toHaveCount(2);
  await dialog.getByText('US Letter').click();
  await dialog.getByText('Landscape').click();
  const { path } = await createPdf(page);
  if (hasTool('pdfinfo')) expect(pageSizes(path)).toEqual([[792, 612], [792, 612]]);
});

test('several photos at once: Separate files keeps each on its own', async ({ page }) => {
  await openFiles(page, ['25-card-photo-sideways.jpg', '27-payslip-screenshot.png']);
  await page.getByRole('button', { name: /^Separate files/ }).click();
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('file-preview')).toHaveCount(2);
  await expect(page.getByTestId('page-indicator')).toHaveText('Page 1 of 1');
});

test('a PDF, a Word file and a photo open together, and each comes back as what it was, except Word', async ({ page }) => {
  await openFiles(page, ['01-one-page-text.pdf', '28-word-letter.docx', '27-payslip-screenshot.png']);
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('file-preview')).toHaveCount(3);
  await drawBox(page, 1, { x: 0.1, y: 0.1 }, { x: 0.3, y: 0.15 });
  for (const name of ['28-word-letter', '27-payslip-screenshot']) {
    await page.getByRole('button', { name: 'Next file' }).click();
    await expect(page.locator('[data-testid=files-panel] [aria-current=true]')).toContainText(name);
    await expectPageRendered(page, 1);
    await drawBox(page, 1, { x: 0.1, y: 0.1 }, { x: 0.3, y: 0.15 });
  }
  // One photo: nothing to combine it with.
  await expect(page.getByTestId('combine-photos')).toHaveCount(0);
  await page.getByTestId('download-menu').click();
  await expect(page.getByRole('menuitem', { name: /This file/ })).toContainText('redacted-03.png');
  await page.getByRole('menuitem', { name: /All redacted files/ }).click();
  const how = page.getByTestId('download-how');
  await expect(how).toContainText('3 separate files');
  await page.getByRole('radio', { name: /Become PDFs/ }).check();
  await expect(how).toContainText('3 separate PDFs');
  await page.getByRole('radio', { name: /Stay photos/ }).check();
  const names: string[] = [];
  page.on('download', (d) => names.push(d.suggestedFilename()));
  await page.getByTestId('download-all-start').click();
  await expect(page.getByRole('heading', { name: '3 files ready to share' })).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => names).toEqual(['redacted-01.pdf', 'redacted-02.pdf', 'redacted-03.png']);
});
