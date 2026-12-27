import { expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

export const fixturePath = (name: string) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));

export async function openFixture(page: Page, name: string) {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(fixturePath(name));
}

export async function expectPageRendered(page: Page, pageNumber: number) {
  const el = page.getByTestId(`page-${pageNumber}`);
  await expect(el).toHaveAttribute('data-status', 'done', { timeout: 15_000 });
  return el;
}

/** Fails the test if the page reports a Content Security Policy violation. */
export function collectCspViolations(page: Page): string[] {
  const violations: string[] = [];
  page.on('console', (msg) => {
    if (/Content Security Policy|Refused to/i.test(msg.text())) violations.push(msg.text());
  });
  return violations;
}

export type Frac = { x: number; y: number };

/** Page element's on-screen box. */
export async function pageBox(page: Page, pageNumber: number) {
  const box = await page.getByTestId(`redaction-layer-${pageNumber}`).boundingBox();
  if (!box) throw new Error(`page ${pageNumber} not visible`);
  return box;
}

/** Draws a box with the mouse, between two points given as fractions of the displayed page. */
export async function drawBox(page: Page, pageNumber: number, from: Frac, to: Frac) {
  await page.getByTestId(`redaction-layer-${pageNumber}`).scrollIntoViewIfNeeded();
  // Scroll so the drag happens in the middle of the screen (a real user can't
  // drag on a part of the page that is off-screen either).
  const first = await pageBox(page, pageNumber);
  const midY = first.y + ((from.y + to.y) / 2) * first.height;
  const viewportH = page.viewportSize()!.height;
  await page.getByTestId('page-scroller').evaluate((el, dy) => el.scrollBy(0, dy), midY - viewportH / 2);
  const b = await pageBox(page, pageNumber);
  await page.mouse.move(b.x + from.x * b.width, b.y + from.y * b.height);
  await page.mouse.down();
  await page.mouse.move(b.x + (from.x + to.x) / 2 * b.width, b.y + (from.y + to.y) / 2 * b.height, { steps: 3 });
  await page.mouse.move(b.x + to.x * b.width, b.y + to.y * b.height, { steps: 3 });
  await page.mouse.up();
}

/** Stored (unrotated, normalised) geometry of every box, read from the DOM. */
export async function storedRects(page: Page) {
  const attrs = await page.getByTestId('redaction-box').evaluateAll((els) => els.map((e) => e.getAttribute('data-rect')!));
  return attrs.map((a) => {
    const [x, y, width, height] = a.split(',').map(Number);
    return { x, y, width, height };
  });
}

/** A box's position as fractions of its page, measured on screen. */
export async function boxRelativeToPage(page: Page, pageNumber: number, index = 0) {
  const p = await pageBox(page, pageNumber);
  const b = (await page.getByTestId(`redaction-layer-${pageNumber}`).getByTestId('redaction-box').nth(index).boundingBox())!;
  return { x: (b.x - p.x) / p.width, y: (b.y - p.y) / p.height, width: b.width / p.width, height: b.height / p.height };
}

/** Page tools act on the page you're on, so tests go to a page first. */
export async function goToPage(page: Page, n: number) {
  const indicator = page.getByTestId('page-indicator');
  for (let i = 0; i < 20; i++) {
    const current = Number((await indicator.textContent())!.match(/Page (\d+)/)![1]);
    if (current === n) return;
    await page.getByRole('button', { name: current < n ? 'Next page' : 'Previous page' }).click();
    await expect(indicator).toContainText(`Page ${current < n ? current + 1 : current - 1} of`);
  }
}

/** Waits for a turning page (or anything else that moves once) to come to rest, so it can be measured. */
export async function atRest(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity).length))
    .toBe(0);
}
