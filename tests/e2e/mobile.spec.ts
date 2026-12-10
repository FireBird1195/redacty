import { expect, test } from '@playwright/test';
import { scan } from './a11y-scan.ts';
import { expectPageRendered, fixturePath, openFixture } from './helpers.ts';

test('on a phone, pages fit the screen width and navigation works', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  const box = (await (await expectPageRendered(page, 1)).boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.width).toBeGreaterThan(viewport.width * 0.8);
  // Phones have no prev/next buttons: the page pill says where you are and jumps.
  await expect(page.getByRole('button', { name: 'Next page' })).toBeHidden();
  const pill = page.getByTestId('page-jump');
  await expect(pill).toHaveText('1 / 5');
  await pill.tap();
  await page.getByRole('spinbutton', { name: 'Go to page' }).fill('4');
  await page.getByRole('button', { name: 'Go', exact: true }).tap();
  await expect(pill).toHaveText('4 / 5');
  await expect(page.getByRole('spinbutton', { name: 'Go to page' })).toBeHidden();
});

test('on a phone, scrolling the pages moves the page pill', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  await page.getByTestId('page-scroller').evaluate((e) => {
    const third = e.querySelector('[data-page="2"]') as HTMLElement;
    e.scrollTop = third.offsetTop;
  });
  await expect(page.getByTestId('page-jump')).toHaveText('3 / 5');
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

test('the bottom bar is Undo, Review, Export, with Undo first', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  const names = await page.getByRole('navigation', { name: 'Main actions' }).getByRole('button').allInnerTexts();
  expect(names.map((n) => n.trim())).toEqual(['Undo', 'Review', 'Export']);
});

test('findings open as a bottom sheet on phones', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  const toggle = page.getByRole('button', { name: /^Review 7 left/ });
  await expect(toggle).toBeVisible();
  await toggle.tap();
  const panel = page.getByTestId('suggestions-panel');
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: 'Redact all 7' }).tap();
  await expect(page.getByTestId('box-count')).toHaveText('7 boxes');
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
  await page.getByRole('button', { name: 'Export redacted PDF' }).tap();
  await page.getByRole('button', { name: 'Create redacted PDF' }).tap();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });

  await page.getByTestId('share-menu').tap();
  await expect(page.getByTestId('share').getByRole('status')).toContainText('Only the redacted copy went out');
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
  await page.getByRole('button', { name: 'Export redacted PDF' }).tap();
  await page.getByRole('button', { name: 'Create redacted PDF' }).tap();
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
  await expect(page.getByTestId('suggestions-panel')).toBeVisible();
  await scan(page, 'The phone review sheet');
  await page.getByTestId('suggestions-panel').getByRole('button', { name: 'Redact all 7' }).tap();
});

test('on a phone, the finished preview is a swipeable row of pages, and the file saves itself', async ({ page }) => {
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Black out page 1' }).tap();
  await page.getByRole('button', { name: 'Export redacted PDF' }).tap();
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Create redacted PDF' }).tap();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
  expect((await saved).suggestedFilename()).toBe('redacted-document.pdf');
  const one = (await page.getByTestId('preview-page-1').boundingBox())!;
  const two = (await page.getByTestId('preview-page-2').boundingBox())!;
  // Side by side, not stacked: page 2 waits off to the right.
  expect(two.x).toBeGreaterThan(one.x + one.width - 1);
  expect(Math.abs(two.y - one.y)).toBeLessThan(2);
  await expect(page.getByText('swipe for more')).toBeVisible();
});
