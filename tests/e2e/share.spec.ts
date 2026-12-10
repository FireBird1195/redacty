/**
 * "Send it" on the finished screen (desktop). The phone version, which hands
 * the file to the device's share menu, is in mobile.spec.ts.
 */
import { expect, test } from '@playwright/test';
import { expectPageRendered, openFixture } from './helpers.ts';
import { exportAndPreview } from './exportHelpers.ts';

/** Records window.open instead of opening real sites. */
async function recordOpens(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    (window as unknown as { opened: string[] }).opened = [];
    window.open = (url?: string | URL) => {
      (window as unknown as { opened: string[] }).opened.push(String(url));
      return null;
    };
  });
}

async function finish(page: import('@playwright/test').Page) {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await page.getByTestId('suggestions-panel').getByRole('button', { name: 'Redact all 7' }).click();
  await exportAndPreview(page);
}

test('WhatsApp and Gmail save the redacted file, open the app and say where to attach it', async ({ page }) => {
  await recordOpens(page);
  const dialogs: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.type());
    void d.dismiss();
  });
  // The finished file saves itself once its checks pass.
  const saved = page.waitForEvent('download');
  await finish(page);
  expect((await saved).suggestedFilename()).toBe('redacted-document.pdf');
  const share = page.getByTestId('share');
  const status = page.getByTestId('share-status');
  // One icon opens the app choices.
  const open = () => share.getByRole('button', { name: 'Send it' }).click();
  await open();
  await expect(share.getByRole('heading', { name: 'Send it' })).toBeVisible();

  // Already saved: WhatsApp and Gmail open without saving a second copy.
  let second = false;
  page.on('download', () => (second = true));
  await share.getByRole('button', { name: 'WhatsApp' }).click();
  await expect(status).toContainText('In WhatsApp, open a chat');
  await open();
  await share.getByRole('button', { name: 'Gmail' }).click();
  await expect(status).toContainText('In the Gmail draft');
  const opened = await page.evaluate(() => (window as unknown as { opened: string[] }).opened);
  expect(opened[0]).toBe('https://web.whatsapp.com/');
  expect(opened[1]).toMatch(/^https:\/\/mail\.google\.com\/mail\/\?view=cm/);
  expect(second).toBe(false);

  // The links carry no file name or document details.
  for (const url of opened) expect(decodeURIComponent(url)).not.toContain('fake-pii');
  // Email saves nothing new (already saved), then opens the mail app without
  // tripping the "leave this page?" warning.
  await open();
  await share.getByRole('button', { name: 'Email' }).click();
  await expect(status).toContainText('Attach it to the email');
  await page.waitForTimeout(800);
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible();
  expect(dialogs).toEqual([]);
});

test('Send it belongs to the finished screen only', async ({ page }) => {
  // It renders only when all 6 checks passed, next to Download.
  await finish(page);
  await expect(page.getByTestId('share')).toBeVisible();
  await page.getByRole('button', { name: 'Back to editing' }).click();
  await expect(page.getByTestId('share')).toHaveCount(0);
});

test('Send it is one icon that opens the app choices, and closes again', async ({ page }) => {
  await recordOpens(page);
  await finish(page);
  const button = page.getByRole('button', { name: 'Send it' });
  await expect(page.getByRole('button', { name: 'WhatsApp' })).toHaveCount(0);
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: 'Gmail' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Gmail' })).toHaveCount(0);
  // Escape closed only the menu, not the finished screen.
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible();
});
