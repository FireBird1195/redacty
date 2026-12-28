// Takes every picture of the app in README.md, from the built app, using only
// made-up documents. Run it after changing how the app looks:
//   npm run build && npm run readme-images
// To redo some of them, name them: npm run readme-images -- phones demo
// Parts: desktop, files, phones, demo (about 15 seconds), banner. Needs ffmpeg.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from '@playwright/test';
import { preview } from 'vite';
import { makePayslip } from '../tests/scorecard/payslips.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const shots = join(root, 'docs/screenshots');
const assets = join(root, 'docs/assets');
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

const only = process.argv.slice(2);
const wants = (part: string) => !only.length || only.includes(part);

const server = await preview({ root, preview: { port: 4188 }, logLevel: 'error' });
const url = server.resolvedUrls!.local[0];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });

/** A new tab. The "drag across anything" hint and the one-time layout offer stay out of still pictures. */
async function open(size: { width: number; height: number }, still = true): Promise<Page> {
  const phone = size.width < 500;
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: still ? 2 : 1,
    isMobile: phone,
    hasTouch: phone,
    bypassCSP: true, // only so the style below is allowed in
    reducedMotion: still ? 'reduce' : 'no-preference',
  });
  const page = await context.newPage();
  await page.goto(url);
  await page.addStyleTag({ content: '[data-testid=draw-hint],[data-testid=layouts-note]{display:none!important}' });
  await page.evaluate(() => document.fonts.ready);
  return page;
}

/** Writes a PNG with 256 colours: a third of the size, and no difference to see. */
function writePng(png: Buffer, path: string) {
  const smaller = 'split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=sierra2_4a';
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'png_pipe', '-i', '-', '-vf', smaller, path], { input: png });
  console.log(path.slice(root.length));
}

const save = async (page: Page, name: string) => {
  await page.waitForTimeout(900);
  writePng(await page.screenshot(), join(shots, `${name}.png`));
};

const sample = async (page: Page) => {
  await page.getByRole('button', { name: 'sample payslip' }).click();
  await page.getByTestId('suggestion-outline').first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1500);
};

const finish = async (page: Page) => {
  await page.getByTestId('export-start').click();
  await page.getByRole('heading', { name: 'Your document is ready to share.' }).waitFor({ timeout: 60_000 });
};

async function openPayslips(page: Page, count: number) {
  const slips = await Promise.all(Array.from({ length: count }, (_, n) => makePayslip('columns', n)));
  await page.getByTestId('file-input').setInputFiles(
    slips.map((s, n) => ({ name: `payslip-${String(n + 1).padStart(2, '0')}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(s.bytes) })),
  );
  await page.getByTestId('suggestion-outline').first().waitFor({ timeout: 30_000 });
  // Every file is read in the background.
  const listed = page.locator('[data-testid=file-preview], [data-testid=file-tab]');
  while ((await listed.filter({ hasText: 'Reading…' }).count()) > 0) await page.waitForTimeout(200);
  await page.waitForTimeout(500);
}

if (wants('desktop')) {
  const page = await open(DESKTOP);
  await save(page, 'home');
  await sample(page);
  await save(page, 'editor-suggestions');
  await page.getByRole('button', { name: /^Redact all \d+/ }).click();
  await page.getByRole('button', { name: /^Export/ }).first().click();
  await finish(page);
  await save(page, 'verification-report');
  await page.context().close();
}

if (wants('files')) {
  const page = await open(DESKTOP);
  await openPayslips(page, 6);
  await page.getByTestId('suggestions-panel').getByRole('button', { name: /^Redact all/ }).click();
  await page.getByRole('button', { name: 'All 6 files' }).click();
  await page.getByTestId('sweep-note').waitFor();
  await save(page, 'many-files');
  await page.getByRole('button', { name: /^Export/ }).first().click();
  await page.getByRole('radio', { name: 'One PDF' }).check({ force: true });
  await page.getByRole('combobox', { name: 'Page size' }).click();
  await save(page, 'export');
  await page.context().close();
}

if (wants('phones')) {
  const page = await open(PHONE);
  await sample(page);
  await save(page, 'phone-editor');
  await page.getByRole('button', { name: /^Review/ }).click();
  await save(page, 'phone-review');
  await page.context().close();

  const many = await open(PHONE);
  await openPayslips(many, 4);
  await many.getByRole('button', { name: /^Review/ }).click();
  await many.getByRole('button', { name: /^Redact all \d+/ }).click();
  const all = many.getByRole('button', { name: 'All 4 files' });
  await all.click();
  await many.getByRole('button', { name: 'Done', exact: true }).click();
  await many.getByTestId('sweep-note').getByRole('button', { name: 'Dismiss' }).click();
  await save(many, 'phone-files');
  await many.getByRole('button', { name: /^Export/ }).first().click();
  await save(many, 'phone-export');
  await many.context().close();
}

if (wants('demo')) {
  // The film is the real app at its own speed, with a drawn pointer.
  const page = await open(DESKTOP, false);
  await page.evaluate(() => {
    const p = document.createElement('div');
    p.innerHTML =
      '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2l15 11-7 1.2 4 7-3 1.5-4-7-5 5z" fill="#fff" stroke="#000" stroke-width="1.5"/></svg>';
    p.style.cssText = 'position:fixed;left:760px;top:640px;z-index:2147483647;pointer-events:none;transition:left .45s ease,top .45s ease';
    document.documentElement.append(p);
    addEventListener('mousemove', (e) => Object.assign(p.style, { left: `${e.clientX - 4}px`, top: `${e.clientY - 2}px` }), true);
  });
  const dir = mkdtempSync(join(tmpdir(), 'redacty-demo-'));
  const frames: { file: string; at: number }[] = [];
  const cdp = await page.context().newCDPSession(page);
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const file = join(dir, `${frames.length}.jpg`);
    writeFileSync(file, Buffer.from(data, 'base64'));
    frames.push({ file, at: metadata.timestamp ?? 0 });
    void cdp.send('Page.screencastFrameAck', { sessionId });
  });
  const press = async (target: ReturnType<Page['getByRole']>, look = 500) => {
    const box = (await target.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(look + 200);
    await target.click();
  };
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92 });
  await page.waitForTimeout(900);
  await press(page.getByRole('button', { name: 'sample payslip' }));
  await page.getByTestId('suggestion-outline').first().waitFor();
  await page.waitForTimeout(1600);
  const panel = page.getByTestId('suggestions-panel');
  await press(panel.getByTestId('category-name').getByRole('button', { name: /^Redact/ }).first());
  await page.waitForTimeout(700);
  await press(panel.getByRole('button', { name: /^Redact all \d+/ }));
  await page.waitForTimeout(1300);
  await press(page.getByRole('button', { name: /^Export/ }).first());
  await page.waitForTimeout(1500);
  await press(page.getByTestId('export-start'));
  await page.getByRole('heading', { name: 'Your document is ready to share.' }).waitFor({ timeout: 60_000 });
  await page.waitForTimeout(3500);
  await cdp.send('Page.stopScreencast');
  const end = frames.at(-1)!.at + 1.5;
  const list = frames.map((f, i) => `file '${f.file}'\nduration ${((frames[i + 1]?.at ?? end) - f.at).toFixed(3)}`).join('\n');
  writeFileSync(join(dir, 'list.txt'), `${list}\nfile '${frames.at(-1)!.file}'\n`);
  const look = 'fps=12,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle';
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-vf', look, join(assets, 'demo.gif')]);
  rmSync(dir, { recursive: true });
  console.log('docs/assets/demo.gif');
  await page.context().close();
}

if (wants('banner')) {
  // The editor halfway through a review, beside the headline.
  const editor = await open(DESKTOP);
  await sample(editor);
  for (const kind of ['name', 'company', 'dob', 'pan', 'address']) {
    const button = editor.getByTestId(`category-${kind}`).getByRole('button', { name: /^Redact/ }).first();
    if (await button.count()) await button.click();
  }
  await editor.mouse.move(700, 880);
  await editor.waitForTimeout(900);
  const shot = (await editor.screenshot()).toString('base64');
  await editor.context().close();
  const font = (path: string) => `data:font/woff2;base64,${readFileSync(join(root, 'node_modules', path)).toString('base64')}`;
  const html = `<!doctype html><style>
@font-face{font-family:IT;src:url(${font('@fontsource-variable/inter-tight/files/inter-tight-latin-wght-normal.woff2')});font-weight:100 900}
@font-face{font-family:CP;src:url(${font('@fontsource/courier-prime/files/courier-prime-latin-700-normal.woff2')});font-weight:700}
*{margin:0;box-sizing:border-box}
body{width:1280px;height:640px;position:relative;overflow:hidden;font-family:IT;color:#efe7d6;background:radial-gradient(ellipse at top,#352b26,transparent 60%) #201c19}
.logo{position:absolute;left:80px;top:71px;background:#f8f4ea;color:#1d1a17;border-radius:7px;padding:10px 14px;font-size:35px;font-weight:800;line-height:1;letter-spacing:-.01em;display:flex;align-items:center}
.logo b{background:#000;color:#fff;border-radius:4px;padding:5px;margin-left:2px}
.logo i{display:block;font-style:normal;border:1.5px dashed rgb(255 255 255/.8);border-radius:2px;padding:7px 9px 9px}
h1{position:absolute;left:80px;top:184px;font-size:75px;line-height:.97;font-weight:800;letter-spacing:-.03em}
p{position:absolute;left:80px;top:421px;width:560px;font-size:23.5px;line-height:1.4;color:#b9b0a0}
small{position:absolute;left:80px;top:552px;font:700 15px CP;letter-spacing:.3em;color:#f3bf4b}
img{position:absolute;left:696px;top:80px;width:1150px;border-radius:12px 0 0 12px;box-shadow:0 0 0 1px rgb(255 255 255/.12),0 24px 80px rgb(0 0 0/.6)}
</style><div class="logo">Red<b><i>acty</i></b></div>
<h1>Share what's<br>needed.<br>Nothing more.</h1>
<p>Redact PDFs, Word files and photos in your browser. Your file never leaves your device, and every export is checked before you get it.</p>
<small>FREE · NO SIGN-UP · NO UPLOADS</small><img src="data:image/png;base64,${shot}">`;
  for (const [name, scale] of [['banner', 2], ['social-preview', 1]] as const) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: scale });
    await page.setContent(html);
    await page.evaluate(() => document.fonts.ready);
    writePng(await page.screenshot(), join(assets, `${name}.png`));
    await page.close();
  }
}

await browser.close();
await server.close();
