import { expect, test, type Locator } from '@playwright/test';
import { makePayslip } from '../scorecard/payslips.ts';
import { scan } from './a11y-scan.ts';
import { openExport } from './exportHelpers.ts';
import { atRest, expectPageRendered, fixturePath, openFixture } from './helpers.ts';

test('on a phone, pages fit the screen width and navigation works', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  const box = (await (await expectPageRendered(page, 1)).boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.width).toBeGreaterThan(viewport.width * 0.8);
  // Nothing to tap for the next page: scrolling is the only way, and there are no page buttons.
  await expect(page.getByRole('button', { name: /^(Next|Previous) page$/ })).toHaveCount(0);
  await expect(page.getByTestId('file-strip')).toHaveCount(0);
  await expect(page.locator('[data-page="0"]')).toContainText('Page 1 of 5');
  await page.getByTestId('page-scroller').evaluate((e) => {
    e.scrollTop = (e.querySelector('[data-page="2"]') as HTMLElement).offsetTop;
  });
  const tag = page.getByTestId('page-tag');
  await expect(tag).toHaveText(/^3\s*\/\s*5$/);
  await expect(tag).toHaveCSS('opacity', '1');
  await scan(page, 'The phone editor with the page tag');
  // Then it gets out of the way, and touches go through to the page.
  await expect(tag).toHaveCSS('opacity', '0', { timeout: 4000 });
  await expect(tag).toHaveCSS('pointer-events', 'none');
});

test('on a phone, the drag hint and the page tag show themselves once, not on every file', async ({ page }) => {
  const names = ['02-multi-page.pdf', '12-large-100-pages.pdf'];
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(names.map(fixturePath));
  await expectPageRendered(page, 1);
  const tag = page.getByTestId('page-tag');
  const hint = page.getByTestId('draw-hint');
  await expect(tag).toHaveCSS('opacity', '1');
  await expect(hint).toContainText('Drag sideways across anything to cover it');
  await expect(hint).toHaveCount(0, { timeout: 12_000 });
  await expect(tag).toHaveCSS('opacity', '0');

  await page.getByTestId('file-tab').nth(1).tap();
  await expect(tag).toHaveText(/^1\s*\/\s*100$/);
  for (let i = 0; i < 8; i++) {
    expect(await tag.getAttribute('data-on')).toBeNull();
    await expect(hint).toHaveCount(0);
    await page.waitForTimeout(100);
  }
  // It still says where you are as soon as the pages move.
  await page.getByTestId('page-scroller').evaluate((e) => e.scrollBy(0, 40));
  await expect(tag).toHaveCSS('opacity', '1');
});

test('on a phone, the page tag is dragged to jump through a long file, and works from the keyboard', async ({ page }) => {
  await openFixture(page, '12-large-100-pages.pdf');
  await expectPageRendered(page, 1);
  const scroller = page.getByTestId('page-scroller');
  const tag = page.getByTestId('page-tag');
  await scroller.evaluate((e) => e.scrollBy(0, 40));
  await expect(tag).toHaveCSS('opacity', '1');
  const box = (await tag.boundingBox())!;
  const area = (await scroller.boundingBox())!;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + 22);
  await page.mouse.down();
  await page.mouse.move(x, area.y + area.height / 2, { steps: 4 });
  await expect.poll(async () => Number(await tag.getAttribute('aria-valuenow'))).toBeGreaterThan(35);
  await page.mouse.move(x, area.y + area.height + 40, { steps: 4 });
  await page.mouse.up();
  await expect(tag).toHaveAttribute('aria-valuetext', 'Page 100 of 100');
  await expectPageRendered(page, 100);
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
  await tag.focus();
  await page.keyboard.press('Home');
  await expect(tag).toHaveAttribute('aria-valuetext', 'Page 1 of 100');
  await page.keyboard.press('ArrowDown');
  await expect(tag).toHaveAttribute('aria-valuetext', 'Page 2 of 100');
});

test('on a phone, the page in view is removed (and put back) from the tools', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  const tools = page.getByRole('toolbar', { name: 'Redaction tools' });
  await expect(tools.getByRole('button', { name: 'Clear all boxes' })).toBeVisible();
  await expect(tools.getByRole('button', { name: /^Clear page/ })).toBeHidden();
  await page.getByTestId('page-scroller').evaluate((e) => {
    e.scrollTop = (e.querySelector('[data-page="1"]') as HTMLElement).offsetTop;
  });
  await tools.getByRole('button', { name: 'Remove page 2' }).tap();
  await expect(page.getByTestId('removed-2')).toBeVisible();
  await tools.getByRole('button', { name: 'Put back page 2' }).tap();
  await expect(page.getByTestId('removed-2')).toBeHidden();
});

test('no horizontal scrolling on the start screen', async ({ page }) => {
  await page.goto('/');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('a sideways finger drag draws a box, with no mode to switch on (real touch events)', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  // Phones are always ready to draw: there is no Select / Draw switch.
  await expect(page.getByRole('button', { name: 'Draw boxes' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Select', exact: true })).toBeHidden();

  const b = (await page.getByTestId('redaction-layer-1').boundingBox())!;
  const at = (fx: number, fy: number) => ({ x: b.x + fx * b.width, y: b.y + fy * b.height });
  const cdp = await page.context().newCDPSession(page);
  const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
  await touch('touchStart', at(0.2, 0.2));
  await touch('touchMove', at(0.4, 0.25));
  await touch('touchMove', at(0.6, 0.3));
  await touch('touchEnd');

  await expect(page.getByTestId('box-count')).toHaveText('1 box');
  const rect = await page.getByTestId('redaction-box').getAttribute('data-rect');
  const [x, y, w, h] = rect!.split(',').map(Number);
  expect(x).toBeCloseTo(0.2, 2);
  expect(y).toBeCloseTo(0.2, 2);
  expect(w).toBeCloseTo(0.4, 2);
  expect(h).toBeCloseTo(0.1, 2);
});

test('a finger swipe up the page scrolls instead of drawing', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  const scroller = page.getByTestId('page-scroller');
  const before = await scroller.evaluate((e) => e.scrollTop);
  const b = (await page.getByTestId('redaction-layer-1').boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const x = b.x + b.width / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: b.y + 400 }] });
  for (let i = 1; i <= 10; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: b.y + 400 - i * 30 }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => scroller.evaluate((e) => e.scrollTop)).toBeGreaterThan(before);
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
});

test('tapping a box selects it, and tapping the page lets it go', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  const layer = await expectPageRendered(page, 1);
  const b = (await page.getByTestId('redaction-layer-1').boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: y! }] });
  await touch('touchStart', b.x + 0.2 * b.width, b.y + 0.3 * b.height);
  await touch('touchMove', b.x + 0.5 * b.width, b.y + 0.31 * b.height);
  await touch('touchMove', b.x + 0.7 * b.width, b.y + 0.33 * b.height);
  await touch('touchEnd');
  const box = page.getByTestId('redaction-box');
  await expect(box).toHaveAttribute('aria-pressed', 'false');
  await box.tap();
  await expect(box).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('delete-box')).toBeVisible();
  // A tap elsewhere on the page lets go, and draws nothing.
  await layer.tap({ position: { x: 20, y: 20 } });
  await expect(box).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
});

test('on a phone, Undo and Redo are top left; Review and Export top right; tools at the bottom', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  const vp = page.viewportSize()!;
  const at = async (name: string | RegExp) => (await page.getByRole('button', { name }).boundingBox())!;
  const undo = await at('Undo');
  const redo = await at('Redo');
  const review = await at(/^Review/);
  const exp = await at(/^Export/);
  const add = await at('Add box');
  expect(undo.x).toBeLessThan(redo.x);
  expect(redo.x).toBeLessThan(vp.width / 2);
  expect(review.x).toBeGreaterThan(vp.width / 2);
  expect(exp.x).toBeGreaterThan(review.x);
  for (const b of [undo, redo, review, exp]) expect(b.y).toBeLessThan(60);
  expect(add.y).toBeGreaterThan(vp.height - 80);
});

test('on a phone, Review goes through suggestions one at a time, showing each on the page', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: /^Review 7 left/ }).tap();
  const carousel = page.getByTestId('review-carousel');
  await expect(carousel).toBeVisible();
  // Once it has slid up. Tapped on its way, Playwright scrolls the button into view, which swipes to another card.
  await carousel.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
  await expect(carousel.getByTestId('review-count')).toHaveText('1 of 7');
  // The one being looked at is outlined on the page and scrolled into view.
  const target = page.locator('[data-testid="suggestion-outline"].is-target').first();
  await expect(target).toBeInViewport();

  // Deciding moves on by itself.
  await carousel.getByRole('button', { name: 'Black it out' }).tap();
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
  await expect(carousel.getByTestId('review-count')).toHaveText('1 of 6');
  // Only the card that takes its place slides in.
  await expect(carousel.locator('.next-in')).toHaveCount(1);
  await expect(carousel.getByTestId('review-card').first()).toHaveClass(/next-in/);
  await carousel.getByRole('button', { name: 'Keep visible' }).tap();
  await expect(carousel.getByTestId('review-count')).toHaveText('1 of 5');
  await expect(page.getByTestId('box-count')).toHaveText('1 box');

  // Swipe to the next one: the page follows.
  const before = await page.locator('.is-target').first().getAttribute('data-candidate-id');
  await carousel.getByTestId('review-card').first().evaluate((el) => {
    const row = el.parentElement!;
    row.scrollTo({ left: row.clientWidth });
  });
  await expect(carousel.getByTestId('review-count')).toHaveText('2 of 5');
  await expect.poll(() => page.locator('.is-target').first().getAttribute('data-candidate-id')).not.toBe(before);
  await carousel.getByRole('button', { name: 'Previous suggestion' }).tap();
  await expect(carousel.getByTestId('review-count')).toHaveText('1 of 5');

  await carousel.getByRole('button', { name: 'Redact all 5' }).tap();
  await expect(page.getByTestId('box-count')).toHaveText('6 boxes');
  await expect(carousel).toContainText('All suggestions checked');
  // The full list is still there for anyone who wants it.
  await carousel.getByRole('button', { name: 'See the full list' }).tap();
  await expect(page.getByTestId('suggestions-panel')).toBeVisible();
});

test('on a phone, the pages darken during Review except the suggestion shown; they still scroll, and a tap ends it', async ({ page }) => {
  // Small enough that the page doesn't fit above the card.
  await page.setViewportSize({ width: 360, height: 560 });
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  const review = page.getByRole('button', { name: /^Review/ }).first();
  await expect(review).toContainText('7', { timeout: 30_000 });
  await review.tap();
  const carousel = page.getByTestId('review-carousel');
  await expect(carousel).toBeVisible();
  const shade = page.getByTestId('review-shade');
  await expect(shade).toHaveCSS('clip-path', /polygon/);
  // A swipe on the darkened page scrolls it and draws nothing.
  const scroller = page.getByTestId('page-scroller');
  const before = await scroller.evaluate((e) => e.scrollTop);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: 200, y }] });
  await touch('touchStart', 300);
  for (let y = 290; y >= 230; y -= 10) await touch('touchMove', y);
  await touch('touchEnd');
  await expect.poll(() => scroller.evaluate((e) => e.scrollTop)).toBeGreaterThan(before);
  await expect(carousel).toBeVisible();
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
  // The suggestion in the clear part can still be tapped to black it out.
  await page.locator('.is-target').first().tap();
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
  await expect(page.getByTestId('review-count')).toHaveText('1 of 6');
  // Anywhere else ends the review, and does nothing more.
  await page.touchscreen.tap(30, 300);
  await expect(carousel).toBeHidden();
  await expect(shade).toHaveCount(0);
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
});

test('on a phone, Share hands the redacted PDF to the phone share menu', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { shared: { name: string; type: string; size: number; head: string }[] };
    w.shared = [];
    navigator.canShare = () => true;
    navigator.share = async (data?: ShareData) => {
      for (const f of data?.files ?? []) {
        const head = new TextDecoder().decode((await f.arrayBuffer()).slice(0, 5));
        w.shared.push({ name: f.name, type: f.type, size: f.size, head });
      }
    };
  });
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: /^Review/ }).tap();
  await page.getByRole('button', { name: 'Redact all 7' }).tap();
  await page.getByRole('button', { name: 'Done', exact: true }).tap();
  await openExport(page);
  await page.getByTestId('export-start').tap();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });

  // One share icon at the top opens the phone's own share menu.
  await page.getByTestId('share-button').tap();
  await expect(page.getByTestId('share-status')).toContainText('Only the redacted copy went out');
  const shared = await page.evaluate(() => (window as unknown as { shared: unknown[] }).shared);
  expect(shared).toEqual([expect.objectContaining({ name: 'redacted-document.pdf', type: 'application/pdf', head: '%PDF-' })]);
});

test('on a phone, a first scan opened offline says why it can’t be read, and boxing still works', async ({ page, context }) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  await page.getByTestId('file-input').setInputFiles(fixturePath('07-scanned-image-only.pdf'));
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: /^Review/ }).tap();
  await expect(page.getByTestId('suggestions-panel').getByRole('alert').filter({ hasText: 'seem to be offline' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Done', exact: true }).tap();
  // Manual boxing doesn't need the reader: black out the page and export.
  await page.getByRole('button', { name: 'Black out page 1' }).tap();
  await openExport(page);
  await page.getByTestId('export-start').tap();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
  await context.setOffline(false);
});

test('on a phone, the start screen, editor and review sheet pass the accessibility scan (incl. touch target size)', async ({ page }) => {
  await page.goto('/');
  await scan(page, 'The phone start screen');
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await scan(page, 'The phone editor');
  await page.getByRole('button', { name: /^Review 7 left/ }).tap();
  await expect(page.getByTestId('review-carousel')).toBeVisible();
  await scan(page, 'The phone review cards');
  await page.getByTestId('review-carousel').getByRole('button', { name: 'List' }).tap();
  await expect(page.getByTestId('suggestions-panel')).toBeVisible();
  await scan(page, 'The phone review sheet');
  await page.getByTestId('suggestions-panel').getByRole('button', { name: 'Redact all 7' }).tap();
});

test('on a phone, the finished screen is one compact bar and the pages scroll down; the report is an icon', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Black out page 1' }).tap();
  await openExport(page);
  const saved = page.waitForEvent('download');
  await page.getByTestId('export-start').tap();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
  // The file saves itself once its checks pass.
  expect((await saved).suggestedFilename()).toBe('redacted-document.pdf');

  // Back, report, send and download all sit in one row at the top.
  const tops = await Promise.all(
    [page.getByRole('button', { name: 'Back to editing' }), page.getByTestId('report-button'), page.getByTestId('share-button'), page.getByTestId('download')].map(
      async (l) => (await l.boundingBox())!.y,
    ),
  );
  for (const y of tops) expect(y).toBeLessThan(40);

  // Pages one under the other, scrolling down like any document.
  const one = (await page.getByTestId('preview-page-1').boundingBox())!;
  const two = (await page.getByTestId('preview-page-2').boundingBox())!;
  expect(two.y).toBeGreaterThan(one.y + one.height - 1);
  expect(Math.abs(two.x - one.x)).toBeLessThan(2);

  // The report waits behind its icon, and opens full screen.
  const report = page.getByTestId('verification');
  await expect(report).toBeHidden();
  await expect(page.getByTestId('report-button')).toHaveText('6/6');
  await page.getByTestId('report-button').tap();
  await expect(report).toBeVisible();
  await expect(report.locator('[data-check]')).toHaveCount(6);
  await scan(page, 'The phone report');
  await report.getByRole('button', { name: 'Done' }).tap();
  await expect(report).toBeHidden();
});

test('on a phone, pinching zooms the pages (not the site) and draws nothing; the top-right chip has presets', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  const pageOne = await expectPageRendered(page, 1);
  const chip = page.getByTestId('zoom-chip');
  await expect(chip).toHaveText('100%');
  const before = (await pageOne.boundingBox())!;
  const b = (await page.getByTestId('redaction-layer-1').boundingBox())!;
  const cx = b.x + b.width / 2;
  const cy = b.y + 200;
  const cdp = await page.context().newCDPSession(page);
  const fingers = (gap: number) => [
    { x: cx - gap, y: cy, id: 1 },
    { x: cx + gap, y: cy, id: 2 },
  ];
  // The first finger lands a moment before the second, as real fingers do.
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx - 40, y: cy, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(40) });
  for (let gap = 50; gap <= 100; gap += 10) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(gap) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

  await expect(chip).toHaveText('250%');
  await expect.poll(async () => (await pageOne.boundingBox())!.width).toBeGreaterThan(before.width * 2.3);
  await expect(page.getByTestId('box-count')).toHaveText('0 boxes');
  // The site itself didn't zoom.
  expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);

  await chip.tap();
  await page.getByRole('button', { name: 'Fit width' }).tap();
  await expect(chip).toHaveText('100%');
  await expect.poll(async () => Math.round((await pageOne.boundingBox())!.width)).toBe(Math.round(before.width));
  await chip.tap();
  await page.getByRole('button', { name: '200%' }).tap();
  await expect(chip).toHaveText('200%');
  // And + / − either side step through the sizes.
  await page.getByRole('button', { name: 'Zoom in' }).tap();
  await expect(chip).toHaveText('300%');
  await page.getByRole('button', { name: 'Zoom out' }).tap();
  await page.getByRole('button', { name: 'Zoom out' }).tap();
  await expect(chip).toHaveText('150%');
});

test('on a phone, several files: every one is a tap away, the list has them all, and Redact all reaches every file', async ({ page }) => {
  const slips = await Promise.all([0, 1, 2].map((n) => makePayslip('columns', n)));
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(slips.map((s) => ({ name: s.name, mimeType: 'application/pdf', buffer: Buffer.from(s.bytes) })));
  await expectPageRendered(page, 1);
  // No arrows over the page: they looked like "next page".
  await expect(page.getByRole('button', { name: 'Next file', exact: true })).toBeHidden();
  const tabs = page.getByTestId('file-tab');
  await expect(tabs).toHaveCount(3);
  await tabs.nth(1).tap();
  await expect(tabs.nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(tabs.nth(1)).toBeInViewport({ ratio: 1 });
  await expectPageRendered(page, 1);
  // After the last page, the next file is offered by name. After the last file, nothing is.
  await page.getByTestId('page-scroller').evaluate((e) => e.scrollTo(0, e.scrollHeight));
  await expect(page.getByTestId('next-file')).toContainText(slips[2].name);
  await page.getByTestId('next-file').tap();
  await expect(tabs.nth(2)).toHaveAttribute('aria-current', 'true');
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('next-file')).toHaveCount(0);
  await tabs.first().tap();
  await expect(tabs.first()).toHaveAttribute('aria-current', 'true');
  await expectPageRendered(page, 1);
  await scan(page, 'The phone file strip');

  await page.getByTestId('all-files').tap();
  const row = page.getByTestId('files-row');
  await expect(row.getByTestId('file-preview')).toHaveCount(3);
  for (let i = 0; i < 3; i++) await expect(row.getByTestId('file-preview').nth(i)).toHaveAttribute('data-status', /suggestion/, { timeout: 30_000 });
  await scan(page, 'The phone file list');
  await row.getByTestId('redact-all-files').tap();
  for (let i = 0; i < 3; i++) await expect(row.getByTestId('file-preview').nth(i)).toHaveAttribute('data-status', /boxes|look/);
  // One note at a time: the layout note waits until the previews are put away.
  await expect(page.getByTestId('layouts-note')).toBeHidden();
  await row.getByTestId('file-preview').nth(1).getByRole('button').tap();
  await expect(row).toBeHidden();
  await expect(tabs.nth(1)).toHaveAttribute('aria-current', 'true');
  await expect(page.getByTestId('sweep-note')).toContainText('3 files redacted');
  const note = page.getByTestId('layouts-note');
  await expect(note).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('sweep-note')).toBeHidden();
  await scan(page, 'The phone layout note', ['[data-testid=layouts-note]', '[role=toolbar]', '[data-testid=file-strip]']);
  // It leaves the other files in reach.
  await expect.poll(async () => (await note.boundingBox())!.y + (await note.boundingBox())!.height).toBeLessThanOrEqual((await page.getByTestId('file-strip').boundingBox())!.y);
  await note.getByRole('button', { name: 'Not now' }).tap();
  await expect(page.getByTestId('sweep-note')).toBeVisible();
  // One row: what happened, Undo, and the cross, side by side.
  await expect.poll(async () => (await page.getByTestId('sweep-note').boundingBox())!.height).toBeLessThanOrEqual(60);

  const dialog = await openExport(page);
  await expect(dialog.getByTestId('export-summary')).toContainText('3 files');
  await page.getByTestId('export-start').tap();
  await expect(page.getByRole('heading', { name: '3 files ready to share' })).toBeVisible({ timeout: 60_000 });
  // Nothing makes the page wider than the screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('both sides of a card go on one A4 page on a phone', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles([fixturePath('25-card-photo-sideways.jpg'), fixturePath('26-card-photo.heic')]);
  await expectPageRendered(page, 1);
  const dialog = await openExport(page);
  // Two wide photos: front above back, without choosing anything.
  await expect(dialog.getByRole('radio', { name: 'One PDF' })).toBeChecked();
  await expect(dialog.getByTestId('export-page')).toHaveCount(1);
  await expect(dialog.getByTestId('export-summary')).toContainText('1 page,');
  await scan(page, 'The Export screen on a phone');
  await expect(page.getByTestId('export-start')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);

  // The dropdown is a sheet from the bottom, the width of the screen.
  await dialog.getByRole('combobox', { name: 'Page size' }).tap();
  await expect(page.getByRole('option', { name: 'US Letter' })).toBeVisible();
  await atRest(page); // it slides up, so wait for it to stop before measuring
  const row = (await page.getByRole('option', { name: 'US Letter' }).boundingBox())!;
  expect(row.height).toBeGreaterThanOrEqual(44);
  const foot = (await page.getByRole('group', { name: 'Show sizes in' }).boundingBox())!;
  expect(foot.y + foot.height).toBeGreaterThan(page.viewportSize()!.height - 60);
  expect(foot.y + foot.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  await scan(page, 'The dropdown on a phone');
  await page.getByRole('option', { name: 'US Letter' }).tap();
  await expect(dialog.getByRole('combobox', { name: 'Page size' })).toHaveText('US Letter');

  await page.getByTestId('export-start').tap();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
});

test('on a phone, files are added from the top bar, then from the file row', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  const add = async (from: Locator, name: string) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), from.tap()]);
    await chooser.setFiles(fixturePath(name));
  };
  await add(page.getByRole('button', { name: 'Add files' }), '01-one-page-text.pdf');
  await expect(page.getByTestId('file-tab')).toHaveCount(2);
  await page.getByTestId('all-files').tap();
  await add(page.getByTestId('files-row').getByRole('button', { name: 'Add files' }), '27-payslip-screenshot.png');
  await expect(page.getByTestId('files-row').getByTestId('file-preview')).toHaveCount(3);
});

test("on a phone, Back puts the file list away instead of leaving, and so do the cross and a tap outside", async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles([fixturePath('01-one-page-text.pdf'), fixturePath('02-multi-page.pdf')]);
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Add box' }).tap();
  const list = page.getByTestId('files-row');
  const open = async () => {
    await page.getByTestId('all-files').tap();
    await expect(list).toBeVisible();
  };
  await open();
  await page.goBack();
  await expect(list).toBeHidden();
  await open();
  await list.getByRole('button', { name: 'Close files' }).tap();
  await expect(list).toBeHidden();
  await open();
  await page.getByTestId('backdrop').tap({ position: { x: 100, y: 40 } });
  await expect(list).toBeHidden();
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
  // Nothing extra is left in the history.
  await expect.poll(() => page.evaluate(() => history.state)).toBeNull();
});

test('on a phone, boxes, page and zoom are kept for each file while going back and forth', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles([fixturePath('02-multi-page.pdf'), fixturePath('01-one-page-text.pdf')]);
  await expectPageRendered(page, 1);
  await page.getByTestId('page-scroller').evaluate((e) => {
    e.scrollTop = (e.querySelector('[data-page="3"]') as HTMLElement).offsetTop;
  });
  await expect(page.getByTestId('page-tag')).toHaveAttribute('aria-valuenow', '4');
  await page.getByRole('button', { name: 'Add box' }).tap();
  await page.getByRole('button', { name: 'Zoom in' }).tap();
  await expect(page.getByTestId('zoom-chip')).toHaveText('125%');
  const tabs = page.getByTestId('file-tab');
  await tabs.nth(1).tap();
  await expect(tabs.nth(1)).toHaveAttribute('aria-current', 'true');
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('zoom-chip')).toHaveText('100%');
  await tabs.first().tap();
  // The page itself is on screen, not only its number on the tag.
  await expect(page.locator('[data-page="3"]')).toBeInViewport({ ratio: 0.5 });
  await expectPageRendered(page, 4);
  await expect(page.getByTestId('page-tag')).toHaveAttribute('aria-valuenow', '4');
  await expect(page.getByTestId('zoom-chip')).toHaveText('125%');
  await expect(page.getByTestId('box-count')).toHaveText('1 box');
});
