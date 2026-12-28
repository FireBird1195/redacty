/** The editor keeps its shape: one file or many, and while the next one opens. */
import { expect, test, type Page } from '@playwright/test';
import { expectPageRendered, fixturePath } from './helpers.ts';

// Scrollbars that take up room, as on Windows: they mustn't change the page's size either.
test.use({ launchOptions: { executablePath: process.env.CHROME_PATH || undefined, ignoreDefaultArgs: ['--hide-scrollbars'] } });

const place = (page: Page) =>
  page.evaluate(() => {
    const at = (selector: string) => {
      const b = [...document.querySelectorAll(selector)].map((e) => e.getBoundingClientRect()).find((r) => r.width > 0);
      return b ? [Math.round(b.x), Math.round(b.width)] : null;
    };
    return {
      page: at('[data-testid=page-1], [data-testid=page-stand-in]'),
      files: at('[data-testid=files-panel]'),
      review: at('aside[aria-label="Suggested redactions"]'),
      find: at('[role=toolbar] button[aria-label=Find]'),
      removePage: at('[role=toolbar] button[aria-label^="Remove page"]'),
      addFiles: at('[data-testid=add-files] svg'),
    };
  });

for (const width of [1024, 1280, 1440, 820]) {
  test(`${width} px wide: adding a file and moving between files move nothing`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await page.getByTestId('file-input').setInputFiles(fixturePath('01-one-page-text.pdf'));
    await expectPageRendered(page, 1);
    const one = await place(page);
    expect(one.page).not.toBeNull();
    await page.getByTestId('more-files').setInputFiles(['28-word-letter.docx', '31-hindi-id-card.jpg'].map(fixturePath));
    const larger = width >= 1024;
    const files = larger ? page.getByTestId('files-panel').getByTestId('file-preview') : page.getByTestId('file-tab');
    await expect(files).toHaveCount(3);
    expect(await place(page)).toEqual(one);

    // Every frame, from one file to the next: a page is always there, and always as wide.
    await page.evaluate(() => {
      const seen = new Set<string>();
      Object.assign(window, { seen });
      const look = () => {
        const b = document.querySelector('[data-testid=page-1], [data-testid=page-stand-in]')?.getBoundingClientRect();
        const review = [...document.querySelectorAll('aside[aria-label="Suggested redactions"]')].some((e) => e.getBoundingClientRect().width > 0);
        seen.add(b ? `${Math.round(b.x)} ${Math.round(b.width)} ${review}` : 'no page');
        requestAnimationFrame(look);
      };
      look();
    });
    await page.emulateMedia({ reducedMotion: 'reduce' }); // the page slides in otherwise
    for (const n of [1, 2]) {
      await (larger ? files.nth(n).getByRole('button').first() : files.nth(n)).click();
      await expect(page.getByText(`File ${n + 1} of 3:`)).toBeAttached();
      await expectPageRendered(page, 1);
      expect(await place(page)).toEqual(one);
    }
    const seen = await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen]);
    expect(seen).toEqual([`${one.page!.join(' ')} ${larger}`]);
  });
}
