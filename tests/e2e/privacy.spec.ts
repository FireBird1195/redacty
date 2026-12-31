/**
 * Network privacy tests. These check the security claim directly:
 * while a user opens and views a confidential PDF, the page makes no request
 * to any other origin, never sends data (no POST/PUT), and the browser's
 * Content Security Policy blocks any attempt to do so.
 */
import { expect, test, type Page, type Request } from '@playwright/test';
import { FAKE } from '../../scripts/fixture-values.ts';
import { openExport } from './exportHelpers.ts';
import { collectCspViolations, expectPageRendered, openFixture } from './helpers.ts';

test('viewing a PDF with sensitive data makes no third-party or upload requests', async ({ page, baseURL }) => {
  const requests: Request[] = [];
  page.on('request', (r) => requests.push(r));
  const csp = collectCspViolations(page);

  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expectPageRendered(page, 1);

  const origin = new URL(baseURL!).origin;
  for (const r of requests) {
    const url = new URL(r.url());
    // blob: and data: URLs are in-memory, not network traffic.
    if (url.protocol === 'blob:' || url.protocol === 'data:') continue;
    expect(url.origin, `unexpected request to ${r.url()}`).toBe(origin);
    expect(r.method(), `unexpected ${r.method()} to ${r.url()}`).toBe('GET');
    const body = r.postData() ?? '';
    expect(body).not.toContain(FAKE.pan);
  }
  expect(csp).toEqual([]);
});

test('the Content Security Policy blocks connections to other servers', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    try {
      await fetch('https://example.com/upload', { method: 'POST', body: 'secret' });
      return 'sent';
    } catch {
      return 'blocked';
    }
  });
  expect(result).toBe('blocked');
});

test('the app keeps working offline once loaded', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: "Share what's needed. Nothing more." })).toBeVisible();
  // Warm up the worker and PDF.js assets, as a user would by opening a first file.
  await page.getByTestId('file-input').setInputFiles(
    (await import('./helpers.ts')).fixturePath('01-one-page-text.pdf'),
  );
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Close' }).click();

  await context.setOffline(true);
  await page.getByTestId('file-input').setInputFiles((await import('./helpers.ts')).fixturePath('02-multi-page.pdf'));
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('page-indicator')).toHaveText('Page 1 of 5');
  await context.setOffline(false);
});

test('nothing about the document is stored in the browser', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  const stored = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    cookies: document.cookie,
    idb: (await indexedDB.databases()).length,
  }));
  expect(stored).toEqual({ local: 0, session: 0, cookies: '', idb: 0 });
});

test('works offline even if the connection drops before the first file is opened', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: "Share what's needed. Nothing more." })).toBeVisible();
  // Background warm-up downloads the editor, PDF engine and writer.
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  await page.getByTestId('file-input').setInputFiles((await import('./helpers.ts')).fixturePath('05-fake-pii.pdf'));
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Black out page 1' }).click();
  await openExport(page);
  await page.getByTestId('export-start').click();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-check][data-passed=false]')).toHaveCount(0);
  await context.setOffline(false);
});

test('on a computer, reading scans works even if the connection drops before the first file', async ({ page, context }) => {
  // The image reader is its runtime plus two small networks, fetched in the background.
  const files = [/ort-wasm-simd-threaded.*\.wasm/, /find-words.*\.onnx/, /read-words.*\.onnx/].map((f) =>
    page.waitForResponse(f, { timeout: 30_000 }).then((r) => r.finished()),
  );
  await page.goto('/');
  await Promise.all(files);
  await page.waitForTimeout(2000); // let the reader finish starting
  await context.setOffline(true);
  await page.getByTestId('file-input').setInputFiles((await import('./helpers.ts')).fixturePath('07-scanned-image-only.pdf'));
  await expectPageRendered(page, 1);
  const panel = page.getByTestId('suggestions-panel');
  await expect(panel.getByTestId('findings-summary')).not.toContainText('0 found', { timeout: 60_000 });
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await context.setOffline(false);
});

test('a whole journey sends nothing anywhere, and breaks no security rule', async ({ page, baseURL }) => {
  // Open, detect, read images, redact, export, preview, download and share:
  // every request must be a plain GET to the site itself, with no body.
  const requests: Request[] = [];
  page.on('request', (r) => requests.push(r));
  const csp = collectCspViolations(page);
  // Also listen in the page itself, which catches style rules the console may not show.
  await page.addInitScript(() => {
    (window as unknown as { cspv: string[] }).cspv = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as unknown as { cspv: string[] }).cspv.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  await page.addInitScript(() => {
    window.open = () => null;
  });

  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await page.getByTestId('suggestions-panel').getByRole('button', { name: 'Redact all 7' }).click();
  await openExport(page);
  await page.getByTestId('export-start').click();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
  await Promise.all([page.waitForEvent('download'), page.getByTestId('download').click()]);
  await page.getByRole('button', { name: 'Send it' }).click();
  await page.getByTestId('share').getByRole('button', { name: 'Gmail' }).click();

  const origin = new URL(baseURL!).origin;
  for (const r of requests) {
    const url = new URL(r.url());
    if (url.protocol === 'blob:' || url.protocol === 'data:') continue;
    expect(url.origin, `unexpected request to ${r.url()}`).toBe(origin);
    expect(['GET', 'HEAD'], `unexpected ${r.method()} to ${r.url()}`).toContain(r.method());
    expect(r.postData() ?? '', `body sent to ${r.url()}`).toBe('');
    // Nothing can ride along in the address either (GPT round 3): the site
    // never needs a query string, and no detail from the document or its
    // file name may appear anywhere in a URL, plain or encoded.
    expect(url.search, `query string sent to ${r.url()}`).toBe('');
    const seen = decodeURIComponent(r.url()).toLowerCase();
    for (const value of [...Object.values(FAKE).map(String), '05-fake-pii']) {
      const v = value.toLowerCase();
      expect(seen.includes(v) || seen.includes(v.replace(/\s+/g, '')), `"${value}" in ${r.url()}`).toBe(false);
    }
  }
  expect(requests.length, 'the journey made requests (or this check proves nothing)').toBeGreaterThan(3);
  expect(csp).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { cspv: string[] }).cspv)).toEqual([]);
});

test('React sets style values in a way the security policy allows (the export bar really moves)', async ({ page }) => {
  // The policy forbids inline style attributes in the HTML. React writes styles
  // through the style object instead, which the policy permits; this checks it.
  await page.goto('/');
  const result = await page.evaluate(() => {
    const viaObject = document.createElement('div');
    viaObject.style.width = '37px';
    document.body.append(viaObject);
    const viaAttribute = document.createElement('div');
    viaAttribute.setAttribute('style', 'width: 37px');
    document.body.append(viaAttribute);
    return [viaObject.getBoundingClientRect().width, viaAttribute.getBoundingClientRect().width];
  });
  expect(result[0]).toBe(37);
  // If the second were 37 too, the policy would not be enforced at all.
  expect(result[1]).not.toBe(37);
});

/** Everything the page holds in memory, after the browser has cleared out what nothing uses any more. */
async function memory(page: Page): Promise<string> {
  const devtools = await page.context().newCDPSession(page);
  const parts: string[] = [];
  devtools.on('HeapProfiler.addHeapSnapshotChunk', (e) => parts.push(e.chunk));
  await devtools.send('HeapProfiler.collectGarbage');
  await devtools.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
  await devtools.detach();
  return parts.join('');
}

test('a closed file is gone from memory: its text, and what was found in it', async ({ page }) => {
  test.setTimeout(120_000);
  // The start of the page's text as one piece, and a detail found in it.
  const pageText = 'Synthetic payslip (fake data)';
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('suggestions-panel').locator('[data-testid=suggestion]', { hasText: FAKE.email }).first()).toBeVisible();
  expect(await memory(page)).toContain(FAKE.email);

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByTestId('suggestions-panel')).toHaveCount(0);
  // A page the image reader is halfway through is let go of when it's done with it.
  await expect
    .poll(async () => {
      const held = await memory(page);
      return [pageText, FAKE.email].filter((s) => held.includes(s));
    }, { timeout: 90_000, intervals: [1000, 5000] })
    .toEqual([]);
});
