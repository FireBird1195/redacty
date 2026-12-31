import { downloadZip } from 'client-zip';
import { expect, test, type Request } from '@playwright/test';
import { FAKE } from '../../scripts/fixture-values.ts';
import { downloadOutput, exportAndPreview, openExport } from './exportHelpers.ts';
import { expectPageRendered, fixturePath } from './helpers.ts';

test.setTimeout(120_000);

test('a Word file opens as a PDF on the device, its details are found as text, and long sections flow onto more pages', async ({ page, baseURL }) => {
  const requests: Request[] = [];
  page.on('request', (r) => requests.push(r));
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(fixturePath('28-word-letter.docx'));
  await expectPageRendered(page, 1);
  // Under its own name everywhere, though it was turned into a PDF to show it.
  await expect(page.getByText('28-word-letter.docx')).toHaveCount(2);
  await expect(page.getByText('28-word-letter.pdf')).toHaveCount(0);
  // One page break in the file, then a section long enough for several pages.
  await expect(page.getByTestId('page-indicator')).toHaveText(/Page 1 of [4-6]/);

  const panel = page.getByTestId('suggestions-panel');
  const asText = panel.locator('[data-testid=suggestion]').filter({ hasNotText: 'read from an image' });
  for (const value of [FAKE.pan, FAKE.email, '50100123456789', 'HDFC0001234', FAKE.creditCard, FAKE.aadhaar]) {
    await expect(asText.filter({ hasText: value }).first()).toBeVisible();
  }
  // The decoy card number (fails Luhn) is not suggested.
  await expect(panel.locator('[data-testid=suggestion]', { hasText: FAKE.creditCardBadLuhn })).toHaveCount(0);
  // The last line of the long section made it into the PDF (nothing lost at page cuts).
  await expect(asText.filter({ hasText: FAKE.aadhaar })).toContainText(/Page [4-6]/);

  await panel.getByRole('button', { name: /^Redact All/ }).click();
  // The export screen says a Word file comes back as a PDF.
  await openExport(page);
  await expect(page.getByTestId('export-format-note')).toHaveText('Word files come back as PDFs.');
  await page.keyboard.press('Escape');
  await exportAndPreview(page);
  const { bytes, name } = await downloadOutput(page);
  expect(name).toMatch(/\.pdf$/);
  expect(bytes.toString('latin1').startsWith('%PDF-')).toBe(true);

  const origin = new URL(baseURL!).origin;
  for (const r of requests) {
    const url = new URL(r.url());
    if (url.protocol === 'blob:' || url.protocol === 'data:') continue;
    expect(url.origin, r.url()).toBe(origin);
  }
});

test('a Word file adds no styles to the app and reports no security-policy problems', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) problems.push(m.text());
  });
  await page.goto('/');
  const sheetsBefore = await page.evaluate(() => document.styleSheets.length + document.adoptedStyleSheets.length);
  await page.getByTestId('file-input').setInputFiles(fixturePath('28-word-letter.docx'));
  await expectPageRendered(page, 1);
  const sheetsAfter = await page.evaluate(() => document.styleSheets.length + document.adoptedStyleSheets.length);
  expect(sheetsAfter).toBe(sheetsBefore);
  expect(problems).toEqual([]);
});

test('a broken Word file gets a clear message', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles({ name: 'broken.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK\u0003\u0004 this is not really a word file') });
  await expect(page.getByRole('alert')).toContainText("This Word file can't be read");
});

test('a Word file with too many pages says so', async ({ page }) => {
  // One with 120 page breaks, and one where the text just runs on.
  const line = '<w:p><w:r><w:t>A line of an invented report.</w:t></w:r></w:p>';
  const breaks = '<w:p><w:r><w:t>Page</w:t></w:r><w:r><w:br w:type="page"/></w:r></w:p>'.repeat(120);
  for (const body of [breaks, line.repeat(6000)]) {
    const files = {
      '[Content_Types].xml':
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      '_rels/.rels':
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      'word/document.xml': `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`,
    };
    const zip = await downloadZip(Object.entries(files).map(([name, input]) => ({ name, input }))).arrayBuffer();
    await page.goto('/');
    await page.getByTestId('file-input').setInputFiles({ name: 'long.docx', mimeType: 'application/octet-stream', buffer: Buffer.from(zip) });
    await expect(page.getByRole('alert')).toContainText('Too many pages', { timeout: 20_000 });
  }
});
