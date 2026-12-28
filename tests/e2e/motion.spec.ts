/** Small animations explain a change. They never delay it, replay old work, or run for people who ask for less motion. */
import { expect, test, type Page } from '@playwright/test';
import { makePayslip } from '../scorecard/payslips.ts';
import { boxRelativeToPage, drawBox, expectPageRendered, openFixture } from './helpers.ts';

/** Holds animations still (0) or lets them run (1), to look at what is there in between. */
async function playback(page: Page, playbackRate: 0 | 1) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Animation.enable');
  await cdp.send('Animation.setPlaybackRate', { playbackRate });
}
const traces = (page: Page, kind: 'box' | 'suggestion') => page.getByTestId(`trace-${kind}`);

test('undo uncovers the text at once and leaves a fading trace of where the box was', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  await drawBox(page, 1, { x: 0.2, y: 0.2 }, { x: 0.5, y: 0.25 });
  await expect(page.getByTestId('redaction-box')).toHaveCount(1);
  const box = (await page.getByTestId('redaction-box').boundingBox())!;

  await playback(page, 0);
  await page.getByRole('button', { name: 'Undo' }).last().click();
  await expect(page.getByTestId('redaction-box')).toHaveCount(0);
  await expect(traces(page, 'box')).toHaveCount(1);
  const trace = (await traces(page, 'box').boundingBox())!;
  expect(Math.abs(trace.x - box.x) + Math.abs(trace.y - box.y) + Math.abs(trace.width - box.width)).toBeLessThan(2);
  await expect(traces(page, 'box')).toHaveAttribute('aria-hidden', 'true');

  await playback(page, 1);
  await expect(traces(page, 'box')).toHaveCount(0);
});

test('a redacted suggestion turns from yellow to black on the page and in the list', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('suggestion-outline')).toHaveCount(7);
  await playback(page, 0);
  const row = page.getByTestId('suggestion').first();
  await row.getByRole('button', { name: /^Redact/ }).click();
  await expect(page.getByTestId('redaction-box')).toHaveCount(1);
  // On the page, and on the small picture of it in the files panel.
  await expect(page.getByTestId('page-1').locator('.ink-wipe')).toHaveCount(1);
  await expect(page.getByTestId('file-preview').locator('.ink-wipe')).toHaveCount(1);
  await expect(traces(page, 'suggestion')).toHaveCount(1);
  await expect(row.locator('.strike-in')).toHaveCount(1);
  await playback(page, 1);
  await expect(traces(page, 'suggestion')).toHaveCount(0);
});

test('a page that is turned ends up where it should, with its boxes on the same words', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  await drawBox(page, 1, { x: 0.2, y: 0.2 }, { x: 0.5, y: 0.25 });
  const before = (await page.getByTestId('page-1').boundingBox())!;

  // The first moment of the turn looks exactly like the page did before it.
  await playback(page, 0);
  await page.getByRole('button', { name: /^Rotate right/ }).click();
  await expect.poll(() => page.evaluate(() => document.getAnimations().some((a) => a.playState === 'running'))).toBe(true);
  const start = (await page.getByTestId('page-1').boundingBox())!;
  for (const k of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(start[k] - before[k]), k).toBeLessThan(2);

  await playback(page, 1);
  await expect.poll(async () => (await boxRelativeToPage(page, 1)).x).toBeCloseTo(0.75, 2);
  const after = await boxRelativeToPage(page, 1);
  expect(after.y).toBeCloseTo(0.2, 2);
  // And it can be drawn on again.
  await drawBox(page, 1, { x: 0.2, y: 0.4 }, { x: 0.5, y: 0.5 });
  await expect(page.getByTestId('redaction-box')).toHaveCount(2);
});

test('coming back to a file does not replay its boxes as if they were new', async ({ page }) => {
  const slips = await Promise.all([0, 1].map((n) => makePayslip('columns', n)));
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(slips.map((s) => ({ name: s.name, mimeType: 'application/pdf', buffer: Buffer.from(s.bytes) })));
  await expectPageRendered(page, 1);
  await drawBox(page, 1, { x: 0.2, y: 0.2 }, { x: 0.5, y: 0.25 });
  const stage = page.getByTestId('page-scroller');
  await expect(stage.locator('.ink-wipe')).toHaveCount(1);
  await page.getByRole('button', { name: /^Next file/ }).click();
  await expect(page.getByText(/^File 2 of 2:/)).toBeAttached();
  await page.getByRole('button', { name: 'Previous file' }).click();
  await expect(stage.getByTestId('redaction-box')).toHaveCount(1);
  await expect(stage.locator('.ink-wipe')).toHaveCount(0);
});

test('with reduced motion, changes simply happen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('suggestion-outline')).toHaveCount(7);
  await playback(page, 0); // anything that did start would stay
  const moving = () => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
  await page.getByTestId('suggestion').first().getByRole('button', { name: /^Redact/ }).click();
  await expect(page.getByTestId('redaction-box')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).last().click();
  await expect(page.getByTestId('redaction-box')).toHaveCount(0);
  await page.getByTestId('suggestion').nth(2).getByRole('button').first().click();
  await expect(page.locator('.is-target')).toHaveCount(1);
  await page.getByRole('button', { name: /^Rotate right/ }).click();
  await expect(page.locator('.trace')).toHaveCount(0);
  expect(await moving()).toBe(0);
});
