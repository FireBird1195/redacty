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
  await finish(page);
  const share = page.getByTestId('share');
  await expect(share.getByRole('heading', { name: 'Send it' })).toBeVisible();

  const [dl] = await Promise.all([page.waitForEvent('download'), share.getByRole('button', { name: 'WhatsApp' }).click()]);
  expect(dl.suggestedFilename()).toBe('05-fake-pii-redacted.pdf');
  await expect(share.getByRole('status')).toContainText('In WhatsApp, open a chat');

  // Already saved: Gmail opens without saving a second copy.
  let second = false;
  page.on('download', () => (second = true));
  await share.getByRole('button', { name: 'Gmail' }).click();
  await expect(share.getByRole('status')).toContainText('In the Gmail draft');
  const opened = await page.evaluate(() => (window as unknown as { opened: string[] }).opened);
  expect(opened[0]).toBe('https://web.whatsapp.com/');
  expect(opened[1]).toMatch(/^https:\/\/mail\.google\.com\/mail\/\?view=cm/);
  expect(second).toBe(false);

  // The links carry no file name or document details.
  const email = share.getByRole('link', { name: 'Email' });
  const href = (await email.getAttribute('href'))!;
  expect(href).toMatch(/^mailto:\?subject=/);
  for (const url of [...opened, href]) expect(decodeURIComponent(url)).not.toContain('fake-pii');
  // Opening the mail app doesn't trip the "leave this page?" warning.
  await email.click();
  await expect(share.getByRole('status')).toContainText('Attach it to the email');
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
