import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, type Locator, type Page } from '@playwright/test';

/** The gold Export button in the editor. */
export const exportButton = (page: Page) => page.getByRole('button', { name: /^Export/ }).first();
export const exportDialog = (page: Page) => page.getByRole('dialog', { name: 'Export' });

/** Opens the Export screen. */
export async function openExport(page: Page): Promise<Locator> {
  await exportButton(page).click();
  const dialog = exportDialog(page);
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Picks from one of the dropdowns. */
export async function choose(page: Page, field: string, option: string) {
  await page.getByRole('combobox', { name: field }).click();
  await page.getByRole('option', { name: new RegExp(`^${option}`) }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
}

/** Opens the Export screen, exports at the given quality, waits for the preview. */
export async function exportAndPreview(page: Page, quality: 'Standard' | 'Print' = 'Standard') {
  await openExport(page);
  if (quality !== 'Standard') await choose(page, 'Quality', quality);
  await page.getByTestId('export-start').click();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
}

/** Exports an open photo, as a photo unless told otherwise. */
export async function exportPhoto(page: Page, as: 'photo' | 'PDF' = 'photo') {
  await openExport(page);
  if (as === 'PDF') await page.getByRole('radio', { name: 'PDF', exact: true }).check();
  await page.getByTestId('export-start').click();
  await expect(page.getByRole('heading', { name: /^Your (photo|document) is ready to share\.$/ })).toBeVisible({ timeout: 60_000 });
}

/** Clicks Download and returns the saved file's bytes. */
export async function downloadOutput(page: Page): Promise<{ bytes: Buffer; path: string; name: string }> {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download').click()]);
  const path = await dl.path();
  return { bytes: readFileSync(path), path, name: dl.suggestedFilename() };
}

/** True if a command-line tool is installed (poppler-utils gives a second, independent opinion). */
export function hasTool(name: string): boolean {
  try {
    execFileSync(name, ['-v'], { stdio: 'ignore' });
    return true;
  } catch (e) {
    return (e as { status?: number }).status !== undefined && (e as { code?: string }).code !== 'ENOENT';
  }
}

export function run(cmd: string, args: string[]): string {
  return execFileSync(cmd, args, { encoding: 'latin1' });
}

/** Every common way a string could be stored inside a PDF. */
export function encodings(s: string): string[] {
  const utf16be = Buffer.from(s, 'utf16le').swap16().toString('latin1');
  const hex = Buffer.from(s, 'latin1').toString('hex');
  return [s, s.replace(/\s/g, ''), utf16be, hex, hex.toUpperCase()];
}

/** PDF structure without binary stream contents (image bytes can contain anything). */
export function structureOf(bytes: Buffer): string {
  return bytes.toString('latin1').replace(/stream\r?\n[\s\S]*?\r?\nendstream/g, 'stream endstream');
}
