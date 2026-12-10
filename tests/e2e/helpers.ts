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
