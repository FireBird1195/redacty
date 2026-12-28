/** Working on several files: previews, arrows, Redact all, Saved Layouts and downloading them all. */
import { readFileSync } from 'node:fs';
import { expect, test, type Page, type Request } from '@playwright/test';
import { FIXTURE_PASSWORD } from '../../scripts/fixture-values.ts';
import { makePayslip, type Payslip } from '../scorecard/payslips.ts';
import { scan } from './a11y-scan.ts';
import { encodings, openExport, structureOf } from './exportHelpers.ts';
import { collectCspViolations, drawBox, expectPageRendered, fixturePath } from './helpers.ts';

test.setTimeout(90_000);

let slips: Payslip[];
test.beforeAll(async () => {
  slips = await Promise.all([0, 1, 2, 3, 4, 5].map((n) => makePayslip('columns', n)));
});
const pdf = (s: Payslip) => ({ name: s.name, mimeType: 'application/pdf', buffer: Buffer.from(s.bytes) });
const fixture = (name: string) => ({ name, mimeType: '', buffer: readFileSync(fixturePath(name)) });

async function open(page: Page, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(files);
}
const previews = (page: Page) => page.getByTestId('files-panel').getByTestId('file-preview');
const readyAt = (page: Page, n: number) => expect(previews(page).nth(n)).not.toHaveAttribute('data-status', 'Reading…', { timeout: 30_000 });
const here = (page: Page) => page.locator('[data-testid=files-panel] [aria-current=true]');

/** Every open file, from the button over the previews. */
async function redactAll(page: Page) {
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('suggestions-panel').getByTestId('suggestion').first()).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('redact-all-files').click();
}

/** Only the file on screen, from the Review list. */
async function redactHere(page: Page) {
  await expectPageRendered(page, 1);
  await page.getByTestId('suggestions-panel').getByRole('button', { name: /^Redact All/ }).click({ timeout: 20_000 });
}

test('folded side panels stay folded from file to file', async ({ page }) => {
  await open(page, slips.slice(0, 2).map(pdf));
  await expectPageRendered(page, 1);
  const filesToggle = page.getByTestId('files-panel').getByRole('button', { name: 'Files', exact: true });
  const review = page.getByRole('complementary', { name: 'Suggested redactions' }).getByRole('button', { name: /^Review/ });
  await filesToggle.click();
  await review.click();
  await expect(previews(page)).toHaveCount(0);
  await page.getByRole('button', { name: /^Next file/ }).click();
  await expect(page.getByText(/^File 2 of 2:/)).toBeAttached();
  await expectPageRendered(page, 1);
  await expect(review).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('suggestions-panel')).toBeHidden();
  await filesToggle.click();
  await expect(previews(page)).toHaveCount(2);
});

test('the whole journey: redact one, redact them all, save the layout, check, download a zip', async ({ page, baseURL }) => {
  const requests: Request[] = [];
  page.on('request', (r) => requests.push(r));
  const violations = collectCspViolations(page);
  await open(page, slips.map(pdf));
  await expect(previews(page)).toHaveCount(6);
  await expect(here(page)).toContainText(slips[0].name);
  for (let i = 0; i < 6; i++) await readyAt(page, i);
  // Nothing is redacted until the person says so.
  await expect(page.getByTestId('redaction-box')).toHaveCount(0);
  await expect(previews(page).nth(1)).toHaveAttribute('data-status', /suggestion/);

  await redactAll(page);
  const note = page.getByTestId('sweep-note');
  await expect(note).toContainText('6 files redacted');
  for (let i = 0; i < 6; i++) await expect(previews(page).nth(i)).toHaveAttribute('data-status', /boxes|look/);

  // Undo for all files, in one press; then again.
  await note.getByRole('button', { name: 'Undo all' }).click();
  await expect(page.getByTestId('redaction-box')).toHaveCount(0);
  await expect(previews(page).nth(3)).toHaveAttribute('data-status', /suggestion/);
  await redactAll(page);

  // The layout note comes by itself, doesn't take the keyboard, and names the layout.
  const layout = page.getByTestId('layouts-note');
  await expect(layout).toContainText('Same boxes next time?');
  await expect(layout).toContainText('It keeps the positions, never your file.');
  await scan(page, 'The layout note', ['[data-testid=layouts-note]', '[role=toolbar]', '[data-testid=files-panel]', '[data-testid=sweep-note]']);
  await layout.getByRole('button', { name: 'Save layout' }).click();
  await layout.getByLabel('Name it').fill('Acme payslip');
  await layout.getByRole('button', { name: 'Save layout' }).click();
  await expect(layout).toContainText('Saved "Acme payslip"');
  await layout.getByRole('button', { name: 'Done' }).click();
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(stored).toContain('Acme payslip');
  for (const d of slips.flatMap((s) => s.secret)) expect(stored).not.toContain(d.text);

  // Export says there are files nobody looked at, and offers to go there.
  const dialog = await openExport(page);
  await expect(dialog.getByTestId('export-summary')).toHaveText(/^6 files, .*, in one zip$/);
  await expect(dialog.getByTestId('export-notice')).toContainText("You haven't looked at 5 files since boxes were added.");
  await scan(page, 'The Export screen with several files', ['[data-testid=export-screen]']);
  await dialog.getByRole('button', { name: 'Check now' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(here(page)).toContainText(slips[1].name);

  await openExport(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-start').click()]);
  await expect(page.getByRole('heading', { name: '6 files ready to share' })).toBeVisible({ timeout: 60_000 });
  await scan(page, 'All files downloaded', ['[data-testid=export-screen]', '[data-testid=files-panel]']);
  expect(dl.suggestedFilename()).toBe('redacted-files.zip');
  const zip = readFileSync(await dl.path());
  const raw = zip.toString('latin1');
  for (let i = 1; i <= 6; i++) expect(raw).toContain(`redacted-0${i}.pdf`);
  // The zip stores each PDF as it is, so its bytes can be checked directly.
  expect(raw.match(/%PDF-/g)).toHaveLength(6);
  const structure = structureOf(zip);
  expect(structure).not.toContain('/Font');
  for (const s of slips) {
    expect(raw).not.toContain(s.name);
    for (const d of s.secret) for (const e of encodings(d.text)) if (e.length > 5) expect(structure, d.field).not.toContain(e);
  }
  await expect(previews(page).nth(5)).toHaveAttribute('data-status', 'Downloaded');

  const origin = new URL(baseURL!).origin;
  for (const r of requests) if (!/^(blob|data):/.test(r.url())) expect(new URL(r.url()).origin, r.url()).toBe(origin);
  for (const r of requests) expect(r.postData()).toBeNull();
  expect(violations).toEqual([]);
});

test('a saved layout is offered next time, suggests in every similar file, and can be renamed and deleted', async ({ page }) => {
  await open(page, slips.slice(0, 2).map(pdf));
  await readyAt(page, 1);
  await redactHere(page);
  await expect(page.getByTestId('redaction-box').first()).toBeVisible();
  await expect(previews(page).nth(1)).toHaveAttribute('data-status', /suggestion/);
  const note = page.getByTestId('layouts-note');
  await note.getByRole('button', { name: 'Save layout' }).click();
  await note.getByLabel('Name it').fill('Acme payslip');
  await page.keyboard.press('Enter');
  await expect(note).toContainText('Saved');

  await open(page, slips.slice(2, 5).map(pdf));
  for (let i = 0; i < 3; i++) await readyAt(page, i);
  const button = page.getByTestId('layouts-button');
  await expect(button).toHaveAttribute('aria-label', /Acme payslip fits this file/, { timeout: 20_000 });
  await button.click();
  await scan(page, 'The Saved Layouts list');
  await note.getByRole('button', { name: 'Use Acme payslip' }).click();
  await expect(note).toContainText('Suggesting in 3 files');
  await expect(page.getByTestId('redaction-box')).toHaveCount(0);

  await note.getByRole('button', { name: 'Rename Acme payslip' }).click();
  await note.getByLabel('New name').fill('Salary slip');
  await page.keyboard.press('Enter');
  await expect(note.getByTestId('saved-layout')).toContainText('Salary slip');
  await note.getByRole('button', { name: 'Delete Salary slip' }).click();
  await note.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(note.getByTestId('saved-layout')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(note).toBeHidden();
  await expect(button).toBeFocused();
});

test('"Redact All" in the list covers the open file only, and "Undo All" takes it back there', async ({ page }) => {
  await open(page, slips.slice(0, 3).map(pdf));
  for (let i = 0; i < 3; i++) await readyAt(page, i);
  const panel = page.getByTestId('suggestions-panel');
  await redactHere(page);
  await expect(previews(page).first()).toHaveAttribute('data-status', /boxes/);
  await expect(page.getByTestId('sweep-note')).toHaveCount(0);
  for (const n of [1, 2]) await expect(previews(page).nth(n)).toHaveAttribute('data-status', /suggestion/);
  await expect(panel.getByRole('button', { name: /^Redact All/ })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Undo All' }).click();
  await expect(page.getByTestId('redaction-box')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: /^Redact All/ })).toBeVisible();
});

test('"Not now" puts the note away for good, and the icon still works', async ({ page }) => {
  await open(page, slips.slice(0, 3).map(pdf));
  await redactHere(page);
  const note = page.getByTestId('layouts-note');
  await note.getByRole('button', { name: 'Not now' }).click();
  await page.getByRole('button', { name: 'Next file' }).click();
  await expect(here(page)).toContainText(slips[1].name);
  await redactHere(page);
  await expect(page.getByTestId('redaction-box').first()).toBeVisible();
  await page.waitForTimeout(1800);
  await expect(note).toBeHidden();
  await page.getByTestId('layouts-button').click();
  await expect(note).toContainText('Same boxes next time?');
});

test('the arrow keys and buttons change file, and stay out of the way while typing or moving a box', async ({ page }) => {
  await open(page, [fixture('01-one-page-text.pdf'), fixture('02-multi-page.pdf'), pdf(slips[0])]);
  await expectPageRendered(page, 1);
  await expect(page.getByRole('button', { name: 'Previous file' })).toBeDisabled();
  await page.keyboard.press('ArrowRight');
  await expect(here(page)).toContainText('02-multi-page.pdf');
  await expectPageRendered(page, 1);
  // The open file shows its own pages in the panel.
  await expect(page.getByTestId('file-pages').getByRole('button', { name: /Go to page 5/ })).toBeAttached();

  // A selected box moves instead.
  await drawBox(page, 1, { x: 0.3, y: 0.3 }, { x: 0.5, y: 0.35 });
  const box = page.getByTestId('redaction-box').first();
  const before = await box.getAttribute('data-rect');
  await box.focus();
  await page.keyboard.press('ArrowRight');
  await expect(box).not.toHaveAttribute('data-rect', before!);
  await expect(here(page)).toContainText('02-multi-page.pdf');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Next file' }).click();
  await expect(here(page)).toContainText(slips[0].name);
  await expect(page.getByRole('button', { name: 'Next file' })).toBeDisabled();
  await page.getByRole('button', { name: 'Previous file' }).click();
  await expect(here(page)).toContainText('02-multi-page.pdf');
  // The box is still there.
  await expect(page.getByTestId('redaction-box')).toHaveCount(1);
  await previews(page).first().getByRole('button').first().click();
  await expect(here(page)).toContainText('01-one-page-text.pdf');
});

test('"Only the open file" exports the one on screen, and Next file carries on', async ({ page }) => {
  await open(page, slips.slice(0, 2).map(pdf));
  await readyAt(page, 1);
  await redactAll(page);
  await expect(previews(page).nth(1)).toHaveAttribute('data-status', /boxes|look/);
  const dialog = await openExport(page);
  const all = dialog.getByRole('radio', { name: 'All 2 files' });
  const only = dialog.getByRole('radio', { name: 'Only the open file' });
  await expect(all).toBeChecked();
  await only.check();
  await expect(all).not.toBeChecked();
  // Ticking a file by hand moves the switch too.
  await dialog.getByRole('checkbox').nth(1).check();
  await expect(all).toBeChecked();
  await only.check();
  await expect(dialog.getByTestId('export-summary')).toContainText('1 file,');
  await expect(dialog.getByRole('textbox', { name: 'File name' })).toHaveValue('redacted-01.pdf');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-start').click()]);
  expect(dl.suggestedFilename()).toBe('redacted-01.pdf');
  await page.getByTestId('next-after-download').click();
  await expect(here(page)).toContainText(slips[1].name);
  await expect(previews(page).first()).toHaveAttribute('data-status', 'Downloaded');
});

test('a few files download as separate PDFs, and files with nothing hidden start unticked', async ({ page }) => {
  await open(page, [pdf(slips[0]), pdf(slips[1]), fixture('02-multi-page.pdf')]);
  for (let i = 0; i < 3; i++) await readyAt(page, i);
  await redactAll(page);
  await expect(page.getByTestId('sweep-note')).toContainText('nothing found in 1');
  await expect(previews(page).nth(2)).toHaveAttribute('data-status', 'Ready');
  const dialog = await openExport(page);
  await expect(dialog.getByTestId('export-summary')).toContainText('2 files');
  const last = dialog.getByRole('checkbox', { name: /02-multi-page\.pdf/ });
  await expect(last).not.toBeChecked();
  await expect(dialog.getByTestId('export-file').nth(2)).toContainText('Left out');
  await last.check();
  await expect(dialog.getByTestId('export-notice')).toContainText('Nothing is blacked out in 1 file.');
  await last.uncheck();
  await dialog.getByRole('button', { name: 'More options' }).click();
  await dialog.getByLabel('Keep the original names').check();
  await expect(dialog.getByTestId('export-names')).toContainText('Names often hold private details');
  await dialog.getByLabel('Keep the original names').uncheck();
  const names: string[] = [];
  page.on('download', (d) => names.push(d.suggestedFilename()));
  await page.getByTestId('export-start').click();
  await expect(page.getByRole('heading', { name: '2 files ready to share' })).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => names).toEqual(['redacted-01.pdf', 'redacted-02.pdf']);
});

test('files can be added at any time: by button, by dropping and by pasting', async ({ page }) => {
  await open(page, [fixture('02-multi-page.pdf')]);
  await expectPageRendered(page, 1);
  await drawBox(page, 1, { x: 0.3, y: 0.3 }, { x: 0.5, y: 0.35 });
  const add = async (file: { name: string; mimeType: string; buffer: Buffer }) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Add files' }).first().click()]);
    await chooser.setFiles(file);
  };
  await add(pdf(slips[0]));
  // Still on the first file, with its box.
  await expect(page.getByTestId('files-added')).toContainText('1 file added.');
  await expect(previews(page)).toHaveCount(2);
  await expect(here(page)).toContainText('02-multi-page.pdf');
  await expect(page.getByTestId('redaction-box')).toHaveCount(1);
  await add(pdf(slips[1]));
  await expect(previews(page)).toHaveCount(3);

  const send = (type: 'drop' | 'paste', s: Payslip) =>
    page.evaluate(
      ({ type, name, data }) => {
        const files = new DataTransfer();
        files.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name, { type: 'application/pdf' }));
        if (type === 'drop') {
          window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: files, bubbles: true }));
          window.dispatchEvent(new DragEvent('drop', { dataTransfer: files, bubbles: true, cancelable: true }));
        } else document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: files, bubbles: true }));
      },
      { type, name: s.name, data: Buffer.from(s.bytes).toString('base64') },
    );
  await send('drop', slips[2]);
  await expect(previews(page)).toHaveCount(4);
  await send('paste', slips[3]);
  await expect(previews(page)).toHaveCount(5);
  await expect(here(page)).toContainText('02-multi-page.pdf');

  // From the Export screen too, without losing what was chosen.
  const dialog = await openExport(page);
  await dialog.getByRole('radio', { name: 'One PDF' }).check();
  await expect(dialog.getByRole('button', { name: /^Page \d+$/ })).toHaveCount(9);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), dialog.getByRole('button', { name: 'Add files' }).click()]);
  await chooser.setFiles(pdf(slips[4]));
  await expect(dialog.getByRole('button', { name: /^Page \d+$/ })).toHaveCount(10, { timeout: 20_000 });
  await expect(dialog.getByRole('radio', { name: 'One PDF' })).toBeChecked();
});

test('the dropdown works from the keyboard, and Escape closes only the list', async ({ page }) => {
  await open(page, [fixture('01-one-page-text.pdf')]);
  await expectPageRendered(page, 1);
  const dialog = await openExport(page);
  const size = dialog.getByRole('combobox', { name: 'Page size' });
  await size.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('option')).toHaveCount(10);
  // Tab goes to the unit switch at the bottom, and back.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('radio', { name: 'mm' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(size).toBeFocused();
  await scan(page, 'An open dropdown');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(size).toBeFocused();
  await page.keyboard.type('us le');
  await page.keyboard.press('Enter');
  await expect(size).toHaveText('US Letter');
  await expect(dialog).toContainText('216 × 279 mm');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  // Kept for the visit.
  await openExport(page);
  await expect(size).toHaveText('US Letter');
});

test('locked and damaged files are dealt with in place, and never block the others', async ({ page }) => {
  await open(page, [fixture('11-password-protected.pdf'), fixture('15-corrupt.pdf'), pdf(slips[0]), { ...fixture('11-password-protected.pdf'), name: 'second.pdf' }]);
  const unlock = page.getByRole('dialog', { name: /password/i });
  await expect(unlock).toBeVisible();
  await expect(previews(page).nth(1)).toHaveAttribute('data-status', "Can't open");
  await expect(previews(page).nth(3)).toHaveAttribute('data-status', 'Locked');
  await scan(page, 'A locked file');
  // Skip it, and the damaged one, and reach a good file.
  await unlock.getByRole('button', { name: 'Skip for now' }).click();
  const damaged = page.getByRole('alertdialog');
  await expect(damaged).toContainText('15-corrupt.pdf');
  await scan(page, 'A damaged file');
  await damaged.getByRole('button', { name: 'Remove from list' }).click();
  await expect(previews(page)).toHaveCount(3);
  await expect(here(page)).toContainText(slips[0].name);
  await expectPageRendered(page, 1);

  await page.getByRole('button', { name: 'Previous file' }).click();
  await unlock.getByRole('textbox', { name: 'Password' }).fill('wrong');
  await page.keyboard.press('Enter');
  await expect(unlock.getByRole('alert')).toBeVisible();
  await unlock.getByRole('textbox', { name: 'Password' }).fill(FIXTURE_PASSWORD);
  await page.keyboard.press('Enter');
  await expectPageRendered(page, 1);
  await expect(unlock).toBeHidden();
  // The other file with the same password opens by itself.
  await expect(previews(page).nth(2)).not.toHaveAttribute('data-status', 'Locked');
});

test('closing with work in several files asks first', async ({ page }) => {
  await open(page, slips.slice(0, 2).map(pdf));
  await redactHere(page);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Close all 2 files?' })).toBeVisible();
  await page.getByRole('button', { name: 'Discard and close' }).click();
  await expect(page.getByTestId('file-input')).toBeAttached();
});

test('with reduced motion, everything works and nothing moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, slips.slice(0, 3).map(pdf));
  for (let i = 0; i < 3; i++) await readyAt(page, i);
  await redactAll(page);
  await expect(page.getByTestId('sweep-note')).toContainText('3 files redacted');
  await expect(previews(page).nth(2)).toHaveAttribute('data-status', /boxes|look/);
  const moving = await page.evaluate(
    () => document.getAnimations().filter((a) => a.playState === 'running' && Number(a.effect?.getComputedTiming().duration) > 50).map((a) => (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty),
  );
  expect(moving).toEqual([]);
});
