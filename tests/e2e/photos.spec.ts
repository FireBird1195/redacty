import { readFileSync } from 'node:fs';
import { expect, test, type Page, type Request } from '@playwright/test';
import { FAKE } from '../../scripts/fixture-values.ts';
import { scan } from './a11y-scan.ts';
import { extraParts } from '../../src/export/pictureBytes.ts';
import { choose, downloadOutput, exportPhoto, hasTool, openExport, run, structureOf } from './exportHelpers.ts';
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
  await expect(page.getByRole('paragraph').filter({ hasText: '25-card-photo-sideways.jpg' })).toBeVisible();

  await expect(page.getByTestId('ocr-done')).toBeVisible({ timeout: 90_000 });
  const panel = page.getByTestId('suggestions-panel');
  const fromImage = panel.locator('[data-testid=suggestion]', { hasText: 'read from an image' });
  await expect(fromImage.filter({ hasText: FAKE.pan })).toHaveCount(1);
  await expect(fromImage.filter({ hasText: 'ASHA TESTUSER' })).toHaveCount(1);
  await expect(fromImage.filter({ hasText: '14/08/1995' })).toHaveCount(1);

  await panel.getByRole('button', { name: /^Redact All/ }).click();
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

async function exportOnePdf(page: Page) {
  await page.getByTestId('export-start').click();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
  return downloadOutput(page);
}

test('photos open side by side with nothing to answer, and go into one PDF, moved or left out', async ({ page }) => {
  await openFiles(page, ['25-card-photo-sideways.jpg', '26-card-photo.heic', '27-payslip-screenshot.png']);
  await expectPageRendered(page, 1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('file-preview')).toHaveCount(3);
  await drawBox(page, 1, { x: 0.05, y: 0.05 }, { x: 0.95, y: 0.95 });

  const dialog = await openExport(page);
  await expect(dialog.getByRole('radio', { name: 'One PDF' })).toBeChecked();
  await expect(dialog.getByTestId('export-summary')).toContainText('3 pages');
  await expect(dialog.getByTestId('export-notice')).toContainText('Nothing is blacked out in 2 files.');
  await scan(page, 'The Export screen with photos');

  await dialog.getByRole('button', { name: 'More options' }).click();
  await dialog.getByRole('radio', { name: '2', exact: true }).check();
  await expect(dialog.getByTestId('export-page')).toHaveCount(2);
  // Leave the payslip out, then put the redacted photo second.
  await dialog.getByRole('button', { name: 'Page 3' }).click();
  await dialog.getByRole('button', { name: 'Leave out' }).click();
  await expect(dialog.getByTestId('export-summary')).toContainText('1 page,');
  await dialog.getByRole('button', { name: 'Page 1' }).click();
  await dialog.getByRole('button', { name: 'Later' }).click();
  await expect(dialog.getByText('2 of 2')).toBeVisible();

  const { bytes, path, name } = await exportOnePdf(page);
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

test('pages can be dragged into order, and the paper changes the preview and the file', async ({ page }) => {
  await openFiles(page, ['25-card-photo-sideways.jpg', '27-payslip-screenshot.png', '26-card-photo.heic']);
  await expectPageRendered(page, 1);
  const dialog = await openExport(page);
  const wide = async () => {
    const sizes = await dialog.getByTestId('export-page').evaluateAll((els) => els.map((e) => e.firstElementChild!.getBoundingClientRect()).map((r) => r.width > r.height));
    return sizes;
  };
  // Each sheet turns to suit its photo: card, payslip, card.
  await expect.poll(wide).toEqual([true, false, true]);
  // Hovering waits for the pages to stop moving, so the drag starts on the right one.
  await dialog.getByRole('button', { name: 'Page 2' }).hover();
  const from = (await dialog.getByRole('button', { name: 'Page 2' }).boundingBox())!;
  const to = (await dialog.getByRole('button', { name: 'Page 1' }).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 20, { steps: 5 });
  await page.mouse.move(to.x + 10, to.y + 20, { steps: 3 });
  await page.mouse.up();
  await expect.poll(wide).toEqual([false, true, true]);

  await choose(page, 'Page size', 'US Letter');
  await dialog.getByRole('button', { name: 'More options' }).click();
  await dialog.getByRole('radio', { name: 'Landscape' }).check();
  await expect.poll(wide).toEqual([true, true, true]);
  const { path } = await exportOnePdf(page);
  if (hasTool('pdfinfo')) expect(pageSizes(path)).toEqual([[792, 612], [792, 612], [792, 612]]);
});

test('a PDF, a Word file and a photo come back as what they were, except Word; or all as one PDF', async ({ page }) => {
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
  let dialog = await openExport(page);
  await expect(dialog.getByRole('radio', { name: 'Separate files' })).toBeChecked();
  const tiles = dialog.getByTestId('export-file');
  await expect(tiles).toContainText(['redacted-01.pdf', 'redacted-02.pdf', 'redacted-03.png']);
  await dialog.getByRole('radio', { name: 'Become PDFs' }).check();
  await expect(tiles.nth(2)).toContainText('redacted-03.pdf');
  await dialog.getByRole('radio', { name: 'Stay photos' }).check();
  const names: string[] = [];
  page.on('download', (d) => names.push(d.suggestedFilename()));
  await page.getByTestId('export-start').click();
  await expect(page.getByRole('heading', { name: '3 files ready to share' })).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => names).toEqual(['redacted-01.pdf', 'redacted-02.pdf', 'redacted-03.png']);

  // The same three, joined. Each page keeps its own size unless told otherwise.
  await page.getByRole('button', { name: 'Back to editing' }).click();
  dialog = await openExport(page);
  await dialog.getByRole('radio', { name: 'One PDF' }).check();
  const pages = await dialog.getByRole('button', { name: /^Page \d+$/ }).count();
  expect(pages).toBeGreaterThan(3);
  await choose(page, 'Page size', 'A4');
  const { bytes, path, name } = await exportOnePdf(page);
  expect(name).toBe('redacted-files.pdf');
  expect(structureOf(bytes)).not.toContain('/Font');
  if (hasTool('pdfinfo')) {
    const sizes = pageSizes(path);
    expect(sizes).toHaveLength(pages);
    for (const s of sizes) expect([...s].sort()).toEqual([595, 842]);
  }
});

test('every option reaches the file: paper, inches, custom size, layout, greyscale and page range', async ({ page }) => {
  await openFiles(page, ['02-multi-page.pdf']);
  await expectPageRendered(page, 1);
  await drawBox(page, 1, { x: 0.1, y: 0.05 }, { x: 0.5, y: 0.12 });
  const dialog = await openExport(page);
  const start = page.getByTestId('export-start');
  await dialog.getByRole('button', { name: 'More options' }).click();

  // A range that can't be read stops the export, and stays there to correct.
  await dialog.getByRole('radio', { name: 'Some' }).check();
  const range = dialog.getByRole('textbox', { name: 'Which pages' });
  await range.fill('2-9');
  await expect(dialog).toContainText('This document has 5 pages.');
  await expect(start).toBeDisabled();
  await range.fill('1-3, 5');
  await expect(dialog.getByTestId('export-page')).toHaveCount(4);

  // Inches, then a size of its own.
  await dialog.getByRole('combobox', { name: 'Page size' }).click();
  await page.getByRole('radio', { name: 'inches' }).check();
  await expect(page.getByRole('option', { name: 'US Legal' })).toContainText('8.5 × 14 in');
  await page.getByRole('option', { name: 'Custom' }).click();
  await dialog.getByRole('textbox', { name: 'Width' }).fill('90');
  await expect(dialog.getByRole('alert')).toContainText('1 to 47 in');
  await expect(start).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Width' }).fill('10');
  await dialog.getByRole('textbox', { name: 'Height' }).fill('5');
  await dialog.getByRole('radio', { name: '4', exact: true }).check();
  await expect(dialog.getByTestId('export-summary')).toContainText('1 page,');
  await scan(page, 'More options', ['[data-testid=export-screen]']);
  const custom = await exportOnePdf(page);
  if (hasTool('pdfinfo')) expect(pageSizes(custom.path)).toEqual([[720, 360]]);
  await expect(page.getByTestId('verification')).toContainText('10 × 5 in');
  await page.getByRole('button', { name: 'Back to editing' }).click();

  await openExport(page);
  await choose(page, 'Page size', 'US Legal');
  await dialog.getByRole('button', { name: 'More options' }).click();
  await dialog.getByRole('radio', { name: 'Open page' }).check();
  await dialog.getByRole('radio', { name: '1', exact: true }).check();
  const legal = await exportOnePdf(page);
  if (hasTool('pdfinfo')) expect(pageSizes(legal.path)).toEqual([[612, 1008]]);
});

test('greyscale takes the colour out and leaves the boxes black, in a PDF and in a photo; a photo can be made smaller', async ({ page }) => {
  await page.goto('/');
  const buffer = await quarters(page, 3000, 2000, 'image/png');
  await page.getByTestId('file-input').setInputFiles({ name: 'chart.png', mimeType: 'image/png', buffer });
  await expectPageRendered(page, 1);
  await drawBox(page, 1, { x: 0.05, y: 0.1 }, { x: 0.3, y: 0.4 }); // in the red quarter
  const dialog = await openExport(page);
  await expect(dialog).toContainText('3,000 × 2,000 pixels');
  await choose(page, 'Photo size', 'Small');
  await expect(dialog).toContainText('1,024 × 682 pixels');
  await dialog.getByRole('button', { name: 'More options' }).click();
  await dialog.getByRole('radio', { name: 'Greyscale' }).check();
  await page.getByTestId('export-start').click();
  await expect(page.getByRole('heading', { name: 'Your photo is ready to share.' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('shrunk-note')).toHaveCount(0);
  const { bytes } = await downloadOutput(page);
  const points: [number, number][] = [[0.15, 0.25], [0.4, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
  const out = await look(page, bytes, 'image/png', points);
  expect([out.width, out.height]).toEqual([1024, 682]);
  const isGrey = (c: number[]) => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) <= 3;
  expect(black(out.colours[0])).toBe(true);
  expect(out.colours.every(isGrey)).toBe(true);
  // Green is lighter than red, red than blue: it's a grey picture, not a flat one.
  const [, red, green, blue] = out.colours.map((c) => c[0]);
  expect(green).toBeGreaterThan(red);
  expect(red).toBeGreaterThan(blue);

  await page.getByRole('button', { name: 'Back to editing' }).click();
  await openExport(page);
  await dialog.getByRole('radio', { name: 'PDF', exact: true }).check();
  await exportOnePdf(page);
  await expect(page.locator('[data-testid=preview-page-1] [data-status=done]')).toBeVisible();
  const shown = await page.locator('[data-testid=preview-page-1] canvas').evaluate((c: HTMLCanvasElement, at) => at.map(([x, y]) => [...c.getContext('2d')!.getImageData(c.width * x, c.height * y, 1, 1).data]), points);
  expect(black(shown[0])).toBe(true);
  expect(shown.every(isGrey)).toBe(true);
});

test('a password locks the PDFs and leaves the photos, and the finished file is shown with it', async ({ page }) => {
  await openFiles(page, ['01-one-page-text.pdf', '27-payslip-screenshot.png']);
  await expectPageRendered(page, 1);
  await drawBox(page, 1, { x: 0.1, y: 0.1 }, { x: 0.3, y: 0.15 });
  const dialog = await openExport(page);
  const start = page.getByTestId('export-start');
  await dialog.getByRole('radio', { name: 'One PDF' }).check();
  await dialog.getByRole('button', { name: 'More options' }).click();
  await dialog.getByRole('checkbox', { name: 'Lock the PDF with a password' }).check();
  await expect(start).toBeDisabled();
  await expect(dialog.getByTestId('export-summary')).toHaveText('Type a password first');
  const field = dialog.getByRole('textbox', { name: 'Password for the PDF' });
  await field.fill('open sesame 42');
  await expect(field).toHaveAttribute('type', 'password');
  await dialog.getByRole('button', { name: 'Show the password' }).click();
  await expect(field).toHaveAttribute('type', 'text');
  await expect(dialog.getByTestId('export-summary')).toContainText('locked');
  await expect(dialog.getByTestId('export-tradeoffs')).not.toContainText('or password');
  await scan(page, 'Password', ['[data-testid=export-screen]']);

  const { bytes, path } = await exportOnePdf(page);
  await expect(page.locator('[data-check=password]')).toHaveAttribute('data-passed', 'true');
  await expect(page.locator('[data-testid=preview-page-1] [data-status=done]')).toBeVisible();
  await expect(page.getByTestId('share-status')).toContainText('Send the password separately');
  expect(structureOf(bytes)).toContain('/AESV3');
  if (hasTool('pdfinfo')) {
    expect(() => run('pdfinfo', [path])).toThrow();
    expect(run('pdfinfo', ['-upw', 'open sesame 42', path])).toMatch(/Encrypted:\s+yes \(print:yes.*AES-256/);
  }
  // Nothing about it stays on the device.
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain('sesame');

  // Apart: the PDF is locked, the photo comes back as an ordinary photo.
  await page.getByRole('button', { name: 'Back to editing' }).click();
  await openExport(page);
  await dialog.getByRole('radio', { name: 'Separate files' }).check();
  await dialog.getByRole('radio', { name: /^All \d+ files$/ }).check();
  await dialog.getByRole('button', { name: 'More options' }).click();
  await expect(dialog).toContainText("Photos that stay photos can't be locked.");
  const files: Buffer[] = [];
  page.on('download', async (d) => files.push(readFileSync(await d.path())));
  await start.click();
  await expect(page.getByTestId('export-result')).toContainText('open only with your password', { timeout: 60_000 });
  await expect.poll(() => files.length).toBe(2);
  const kinds = files.map((b) => (b.includes('/AESV3') ? 'locked' : b.subarray(1, 4).toString()));
  expect(kinds.sort()).toEqual(['PNG', 'locked']);
});
