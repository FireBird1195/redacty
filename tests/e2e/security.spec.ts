/**
 * Adversarial checks: tricks a bad redaction tool falls for.
 */
import { expect, test } from '@playwright/test';
import { FAKE } from '../../scripts/fixture-values.ts';
import { downloadOutput, encodings, exportAndPreview, hasTool, run } from './exportHelpers.ts';
import { expectPageRendered, fixturePath, openFixture } from './helpers.ts';

test.setTimeout(90_000);

test('hidden text (white, under a box, invisible, off-page, tiny, orphaned, in metadata) never reaches the export', async ({ page }) => {
  // Sanity: the source really contains every secret.
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(fixturePath('22-hidden-text-tricks.pdf')).toString('latin1');
  for (const marker of ['HIDDEN-ORPHAN', 'HIDDEN-INFO']) expect(source).toContain(marker);
  if (hasTool('pdftotext')) {
    // Page text is compressed, so ask a PDF reader: a copy/paste would find these.
    const text = run('pdftotext', [fixturePath('22-hidden-text-tricks.pdf'), '-']);
    for (const marker of ['HIDDEN-WHITE', 'HIDDEN-UNDER-BOX', 'HIDDEN-INVISIBLE', 'HIDDEN-TINY']) expect(text).toContain(marker);
  }

  await openFixture(page, '22-hidden-text-tricks.pdf');
  await expectPageRendered(page, 1);
  // The user draws nothing at all.
  await exportAndPreview(page);
  await expect(page.locator('[data-check][data-passed=false]')).toHaveCount(0);
  const { bytes, path } = await downloadOutput(page);
  const raw = bytes.toString('latin1');
  for (const secret of ['HIDDEN', FAKE.pan, FAKE.aadhaar, FAKE.email, FAKE.phoneIndia, FAKE.creditCard, FAKE.ssnUs, FAKE.name]) {
    for (const enc of encodings(secret)) expect(raw.includes(enc), `found "${secret}"`).toBe(false);
  }
  if (hasTool('pdftotext')) expect(run('pdftotext', [path, '-']).trim()).toBe('');
});

test('a file name that contains an identifier is not reused for the download', async ({ page }) => {
  const { readFileSync } = await import('node:fs');
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles({
    name: `Asha_PAN_${FAKE.pan}.pdf`,
    mimeType: 'application/pdf',
    buffer: readFileSync(fixturePath('01-one-page-text.pdf')),
  });
  await expectPageRendered(page, 1);
  await exportAndPreview(page);
  const { name } = await downloadOutput(page);
  expect(name).toBe('redacted-document.pdf');
});

test('a hostile file name is shown as plain text, never run as code', async ({ page }) => {
  const { readFileSync } = await import('node:fs');
  let dialogs = 0;
  page.on('dialog', (d) => {
    dialogs++;
    void d.dismiss();
  });
  await page.goto('/');
  const evil = '<img src=x onerror=alert(1)>.pdf';
  await page.getByTestId('file-input').setInputFiles({ name: evil, mimeType: 'application/pdf', buffer: readFileSync(fixturePath('01-one-page-text.pdf')) });
  await expectPageRendered(page, 1);
  // In the top bar and in the files panel.
  await expect(page.getByText(evil)).toHaveCount(2);
  for (const name of await page.getByText(evil).all()) await expect(name).toBeVisible();
  expect(await page.locator('img[src="x"]').count()).toBe(0);
  expect(dialogs).toBe(0);
});
