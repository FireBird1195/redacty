/**
 * What visitors, search engines and link previews get when things are not
 * the usual: no script yet, a wrong address, or a crash.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { scan } from './a11y-scan.ts';
import { collectCspViolations, fixturePath } from './helpers.ts';

test('the words on the start screen are there before any script runs', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const violations = collectCspViolations(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("Share what's needed. Nothing more.");
  await expect(page.getByText('Does my file get uploaded anywhere?')).toBeVisible();
  // Read from the file: Playwright's script-off mode doesn't draw <noscript>.
  expect(await (await page.request.get('/')).text()).toMatch(/<noscript[^>]*>[^<]*needs JavaScript switched on/);
  expect(violations).toEqual([]);
  await context.close();
});

test('the app replaces the plain start screen, once, without breaking the security policy', async ({ page }) => {
  const violations = collectCspViolations(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await page.getByRole('button', { name: 'Privacy' }).first().click();
  await expect(page.getByTestId('privacy-page')).toBeVisible();
  expect(violations).toEqual([]);
});

test('link previews and search engines are told what Redacty is', async ({ page, request }) => {
  await page.goto('/');
  const content = (selector: string) => page.locator(selector).getAttribute('content');
  const site = (await page.locator('link[rel="canonical"]').getAttribute('href'))!;
  expect(site).toMatch(/^https:\/\/.+\/$/);
  expect(await content('meta[property="og:url"]')).toBe(site);
  expect(await content('meta[property="og:title"]')).toBeTruthy();

  // The picture is at the address given, and is the size given.
  const image = (await content('meta[property="og:image"]'))!;
  expect(image).toBe(`${site}og-image.png`);
  const png = await (await request.get('/og-image.png')).body();
  expect(String(png.readUInt32BE(16))).toBe(await content('meta[property="og:image:width"]'));
  expect(String(png.readUInt32BE(20))).toBe(await content('meta[property="og:image:height"]'));

  const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  const faq = data['@graph'].find((x: { '@type': string }) => x['@type'] === 'FAQPage');
  expect(faq.mainEntity).toHaveLength(await page.locator('#faq details').count());

  expect(await (await request.get('/robots.txt')).text()).toContain(`Sitemap: ${site}sitemap.xml`);
  expect(await (await request.get('/sitemap.xml')).text()).toContain(`<loc>${site}</loc>`);
});

test('the 404 page works at any address, needs no script, and leads home', async ({ page }) => {
  // The test server has no 404 handling of its own, so stand in for the host.
  const html = readFileSync(fileURLToPath(new URL('../../dist/404.html', import.meta.url)), 'utf8');
  await page.route('**/some/lost/page', (route) => route.fulfill({ status: 404, contentType: 'text/html', body: html }));
  const violations = collectCspViolations(page);
  await page.goto('/some/lost/page');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This page has been redacted.');
  await expect(page.locator('main')).toHaveCSS('max-width', '896px'); // the stylesheet was found
  expect(await page.locator('script').count()).toBe(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  expect(violations).toEqual([]);
  await scan(page, 'The 404 page');
  await page.getByRole('link', { name: 'Back to the start' }).click();
  await expect(page.getByTestId('file-input')).toBeAttached();
});

test('if the editor cannot load, a crash screen shows and starting again works', async ({ page }) => {
  // What an open tab meets when the site was updated underneath it.
  await page.route(/assets\/Workspace.*\.js/, (route) => route.fulfill({ status: 404, body: '' }));
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(fixturePath('05-fake-pii.pdf'));
  const crash = page.getByTestId('crash-screen');
  await expect(crash.getByRole('heading', { level: 1 })).toHaveText("Well, that wasn't supposed to vanish.");
  await expect(crash.getByRole('link', { name: 'Tell us what happened' })).toHaveAttribute('href', /^mailto:/);
  await scan(page, 'The crash screen');

  await page.unroute(/assets\/Workspace.*\.js/);
  // The button reloads the page. Wait for that to finish: the start screen is
  // in the page's HTML, so it shows before the app can take a file.
  await Promise.all([page.waitForEvent('load'), crash.getByRole('button', { name: 'Start again' }).click()]);
  await expect(crash).toHaveCount(0);
  await page.getByTestId('file-input').setInputFiles(fixturePath('05-fake-pii.pdf'));
  await expect(page.getByTestId('page-1')).toHaveAttribute('data-status', 'done', { timeout: 15_000 });
});
