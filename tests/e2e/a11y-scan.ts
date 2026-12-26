/** Runs axe-core against the WCAG A/AA rules it can check by machine, and fails with a readable list. */
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** `only`: check these parts of the page instead of all of it. */
export async function scan(page: Page, what: string, only: string[] = []) {
  // Let fade-ins finish first, or colours are measured mid-fade.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished)));
  const { violations: all } = await only.reduce((axe, part) => axe.include(part), new AxeBuilder({ page }).withTags(TAGS)).analyze();
  // One documented exception. The highlights drawn over the page's own text
  // (data-candidate-id) are as small as the text they cover. WCAG 2.5.8 allows
  // that when an equivalent control meets the size: every highlight has the
  // same Redact / Keep buttons, full size, in the review list.
  const violations = all
    .map((v) => (v.id === 'target-size' ? { ...v, nodes: v.nodes.filter((n) => !(n.target.join(' ') + n.html).includes('data-candidate-id')) } : v))
    .filter((v) => v.nodes.length > 0);
  const summary = violations.map((v) => `${v.id} (${v.impact}): ${v.help} — ${v.nodes.length} element(s): ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} ${process.env.AXE_DETAIL ? n.failureSummary : ''}`).join(', ')}`);
  expect(summary, `${what} has accessibility problems`).toEqual([]);
}
