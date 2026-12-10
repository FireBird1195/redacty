/**
 * Destructive export: the security-critical tests.
 *
 * "Export succeeded" is not proof of redaction. Each test downloads the real
 * output file and inspects it the way a recipient trying to recover data
 * would: raw bytes, text extraction, metadata, structure, and pixels. Where
 * poppler-utils is installed (pdftotext, pdfinfo, pdftoppm, pdfdetach),
 * a second, independent PDF engine checks the same file.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Request } from '@playwright/test';
import { FAKE } from '../../scripts/fixture-values.ts';
import { expectPageRendered, openFixture, storedRects } from './helpers.ts';
import { downloadOutput, encodings, exportAndPreview, hasTool, run, structureOf } from './exportHelpers.ts';

const AADHAAR = '2345 6789 0124';
const ALL_FAKE = [FAKE.pan, FAKE.email, FAKE.creditCard, FAKE.phoneIndia, FAKE.ssnUs, AADHAAR, FAKE.name, FAKE.salary];
const poppler = hasTool('pdftotext');
// In CI the second, independent PDF engine is required, not optional.
if (process.env.CI && !poppler) throw new Error('CI must install poppler-utils (pdftotext, pdfinfo, pdfdetach) for the export tests');

async function redactAllSuggestions(page: import('@playwright/test').Page, expected: number) {
  const panel = page.getByTestId('suggestions-panel');
  await expect(panel.getByTestId('findings-summary')).toContainText(`${expected} found`);
  if (expected > 1) await panel.getByRole('button', { name: `Redact all ${expected}` }).click();
  else await panel.getByRole('button', { name: /^Redact / }).first().click();
}

test('fake payslip: redacted values are gone from every layer of the file', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await redactAllSuggestions(page, 7);
  const boxes = await storedRects(page);
  await exportAndPreview(page);

  // In-app verification summary all green.
  const checks = page.getByTestId('verification').locator('[data-check]');
  await expect(checks).toHaveCount(6);
  for (const c of await checks.all()) await expect(c).toHaveAttribute('data-passed', 'true');

  const { bytes, path, name } = await downloadOutput(page);
  expect(name).toBe('redacted-document.pdf');
  const raw = bytes.toString('latin1');

  // 1. Raw bytes: no trace of any planted value, in any common encoding.
  for (const value of ALL_FAKE) for (const enc of encodings(value)) expect(raw.includes(enc), `found "${value}"`).toBe(false);
  // Non-redacted words are also gone as text (whole page is an image).
  expect(raw.includes('Employee name')).toBe(false);
  // 2. Structure: only images, no fonts, no text operators.
  const structure = structureOf(bytes);
  expect(structure).not.toMatch(/\/Font\b/);
  expect(structure).toMatch(/\/Subtype\s*\/Image/);

  // 3. Pixels: render the downloaded output in the preview; every redacted
  //    area must be solid black (JPEG may vary by a few levels, never more).
  const canvas = page.getByTestId('preview-page-1').locator('canvas');
  await expect(canvas).toBeAttached({ timeout: 15_000 });
  const darkness = await canvas.evaluate((c: HTMLCanvasElement, rects) => {
    const ctx = c.getContext('2d')!;
    return rects.map((r) => {
      // Sample the inner area (avoid the 1px edge where JPEG blends with white).
      const x = Math.ceil(r.x * c.width) + 2;
      const y = Math.ceil(r.y * c.height) + 2;
      const w = Math.floor(r.width * c.width) - 4;
      const h = Math.floor(r.height * c.height) - 4;
      const d = ctx.getImageData(x, y, w, h).data;
      let max = 0;
      for (let i = 0; i < d.length; i += 4) max = Math.max(max, d[i], d[i + 1], d[i + 2]);
      return max;
    });
  }, boxes);
  for (const m of darkness) expect(m, 'brightest pixel inside a redaction').toBeLessThan(40);

  // 4. Independent engine (poppler), when installed.
  if (poppler) {
    expect(run('pdftotext', [path, '-']).trim()).toBe('');
    const info = run('pdfinfo', [path]);
    expect(info).toMatch(/Pages:\s+1/);
    expect(info).toMatch(/Producer:\s+Redacty/);
    expect(info).not.toMatch(/Title:|Author:|Creator:|Subject:|Keywords:/);
  }
});

test('metadata, XMP and attachments are not carried over', async ({ page }) => {
  await openFixture(page, '10-metadata-and-attachment.pdf');
  await expectPageRendered(page, 1);
  await exportAndPreview(page);
  const { bytes, path } = await downloadOutput(page);
  const raw = bytes.toString('latin1');
  for (const secret of [FAKE.name, FAKE.pan, FAKE.email, 'Fixture HR System', 'Fixture PDF Producer', 'bank-details', '000123456789', 'Payslip']) {
    for (const enc of encodings(secret)) expect(raw.includes(enc), `found "${secret}"`).toBe(false);
  }
  const structure = structureOf(bytes);
  for (const key of ['/Metadata', '/EmbeddedFile', '/EmbeddedFiles', '/Names', '/Author', '/Title', '/Subject', '/Keywords', '/Creator', '/CreationDate', '/ModDate']) {
    expect(structure.includes(key), key).toBe(false);
  }
  if (poppler) {
    expect(run('pdfdetach', ['-list', path])).toMatch(/0 embedded files/);
  }
});

test('annotations, hidden notes and JavaScript are removed', async ({ page }) => {
  await openFixture(page, '08-annotations-and-javascript.pdf');
  await expectPageRendered(page, 1);
  await exportAndPreview(page);
  const out = (await downloadOutput(page)).bytes;
  const raw = out.toString('latin1');
  const structure = structureOf(out);
  for (const key of ['/Annots', '/JavaScript', '/JS', '/OpenAction', '/URI', '/Link']) expect(structure.includes(key), key).toBe(false);
  // The sticky note contained an Aadhaar number that was never visible on the page.
  for (const enc of encodings(AADHAAR)) expect(raw.includes(enc)).toBe(false);
  expect(raw.includes('example.com/tracking')).toBe(false);
});

test('form fields: values are visible in the editor, redactable, and flattened to pixels', async ({ page }) => {
  await openFixture(page, '09-form-fields.pdf');
  await expectPageRendered(page, 1);
  // The form's values are drawn into the page image, so detection can't see
  // them as text, but the user can see and box them. Box the PAN field.
  const layer = page.getByTestId('redaction-layer-1');
  const b = (await layer.boundingBox())!;
  // Field rect in the fixture: x 150..350, y 695..719 (PDF points, bottom-up), page 595.28 x 841.89.
  const fx = (x: number) => b.x + (x / 595.28) * b.width;
  const fy = (y: number) => b.y + ((841.89 - y) / 841.89) * b.height;
  await page.mouse.move(fx(148), fy(721));
  await page.mouse.down();
  await page.mouse.move(fx(352), fy(693), { steps: 4 });
  await page.mouse.up();
  await exportAndPreview(page);
  const out = (await downloadOutput(page)).bytes;
  const raw = out.toString('latin1');
  for (const key of ['/AcroForm', '/Widget', '/Annots', '/FT']) expect(structureOf(out).includes(key), key).toBe(false);
  for (const v of [FAKE.pan, FAKE.email]) for (const enc of encodings(v)) expect(raw.includes(enc)).toBe(false);
});

test('page count, sizes and orientation are preserved (rotated and mixed sizes)', async ({ page }) => {
  for (const [file, expected] of [
    ['03-rotated-pages.pdf', [[595, 842], [842, 595], [595, 842], [842, 595]]],
    ['04-mixed-page-sizes.pdf', [[595, 842], [612, 792], [1191, 842], [227, 567]]],
  ] as const) {
    await openFixture(page, file);
    await expectPageRendered(page, 1);
    await exportAndPreview(page);
    const { bytes, path } = await downloadOutput(page);
    const dir = mkdtempSync(join(tmpdir(), 'redacty-'));
    writeFileSync(join(dir, 'out.pdf'), bytes);
    const raw = bytes.toString('latin1');
    const boxes = [...raw.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((m) => [Math.round(+m[1]), Math.round(+m[2])]);
    expect(boxes).toEqual(expected);
    expect(raw).not.toMatch(/\/Rotate\s+[1-9]/); // rotation is baked into the image
    if (poppler) expect(run('pdfinfo', [path])).toMatch(new RegExp(`Pages:\\s+${expected.length}\\b`));
    await page.getByRole('button', { name: 'Back to editing' }).click();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
  }
});

test('rotated page: the red marker lands in the same displayed spot in the output', async ({ page }) => {
  await openFixture(page, '03-rotated-pages.pdf');
  await expectPageRendered(page, 1);
  await exportAndPreview(page);
  const u = 100 / 595.28;
  const v = 76 / 841.89;
  const expected = [{ x: u, y: v }, { x: 1 - v, y: u }, { x: 1 - u, y: 1 - v }, { x: v, y: 1 - u }];
  for (let i = 0; i < 4; i++) {
    const el = page.getByTestId(`preview-page-${i + 1}`);
    await el.scrollIntoViewIfNeeded();
    const canvas = el.locator('canvas');
    await expect(canvas).toBeAttached({ timeout: 15_000 });
    const [r, g, b] = await canvas.evaluate(
      (c: HTMLCanvasElement, p) => Array.from(c.getContext('2d')!.getImageData(Math.round(p.x * c.width), Math.round(p.y * c.height), 1, 1).data),
      expected[i],
    );
    expect(r, `page ${i + 1} red`).toBeGreaterThan(150);
    expect(g).toBeLessThan(90);
    expect(b).toBeLessThan(90);
  }
});

test('a box drawn on a rotated page is burned at the right place', async ({ page }) => {
  await openFixture(page, '03-rotated-pages.pdf');
  await page.getByTestId('page-2').scrollIntoViewIfNeeded();
  await expectPageRendered(page, 2);
  // Draw over the red marker as displayed on the 90-degree page.
  const layer = page.getByTestId('redaction-layer-2');
  const b = (await layer.boundingBox())!;
  const cx = 1 - 76 / 841.89;
  const cy = 100 / 595.28;
  await page.mouse.move(b.x + (cx - 0.03) * b.width, b.y + (cy - 0.12) * b.height);
  await page.mouse.down();
  await page.mouse.move(b.x + (cx + 0.03) * b.width, b.y + (cy + 0.12) * b.height, { steps: 4 });
  await page.mouse.up();
  await exportAndPreview(page);
  const el = page.getByTestId('preview-page-2');
  await el.scrollIntoViewIfNeeded();
  const canvas = el.locator('canvas');
  await expect(canvas).toBeAttached({ timeout: 15_000 });
  const [r, g, bl] = await canvas.evaluate(
    (c: HTMLCanvasElement, p) => Array.from(c.getContext('2d')!.getImageData(Math.round(p.x * c.width), Math.round(p.y * c.height), 1, 1).data),
    { x: cx, y: cy },
  );
  // Where the red marker was, the output is now black.
  expect(Math.max(r, g, bl)).toBeLessThan(40);
});

test('high resolution produces a larger, sharper file', async ({ page }) => {
  await openFixture(page, '01-one-page-text.pdf');
  await expectPageRendered(page, 1);
  await exportAndPreview(page, 'Balanced');
  const balanced = (await downloadOutput(page)).bytes;
  await page.getByRole('button', { name: 'Back to editing' }).click();
  await exportAndPreview(page, 'High resolution');
  const high = (await downloadOutput(page)).bytes;
  const width = (b: Buffer) => Number(/\/Width\s+(\d+)/.exec(b.toString('latin1'))![1]);
  expect(width(balanced)).toBe(Math.floor((595.28 * 150) / 72));
  expect(width(high)).toBe(Math.floor((595.28 * 300) / 72));
  expect(high.length).toBeGreaterThan(balanced.length);
});

test('export can be cancelled, and no file is offered', async ({ page }) => {
  await openFixture(page, '12-large-100-pages.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Export redacted PDF' }).click();
  await page.getByRole('button', { name: 'Create redacted PDF' }).click();
  await expect(page.getByTestId('export-progress')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog', { name: 'Create redacted PDF' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toHaveCount(0);
  await expect(page.getByTestId('download')).toHaveCount(0);
});

test('100-page export completes and keeps every page', async ({ page }) => {
  test.setTimeout(120_000);
  await openFixture(page, '12-large-100-pages.pdf');
  await expectPageRendered(page, 1);
  await exportAndPreview(page);
  const raw = (await downloadOutput(page)).bytes.toString('latin1');
  expect([...raw.matchAll(/\/Type\s*\/Page\b/g)]).toHaveLength(100);
});

test('export makes no network requests beyond our own static files', async ({ page, baseURL }) => {
  const requests: Request[] = [];
  page.on('request', (r) => requests.push(r));
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await redactAllSuggestions(page, 7);
  await exportAndPreview(page);
  await downloadOutput(page);
  const origin = new URL(baseURL!).origin;
  for (const r of requests) {
    const url = new URL(r.url());
    if (url.protocol === 'blob:' || url.protocol === 'data:') continue;
    expect(url.origin).toBe(origin);
    expect(r.method()).toBe('GET');
  }
});
