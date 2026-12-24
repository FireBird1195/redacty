// Draws public/og-image.png, the picture shown when someone shares a link to
// Redacty. Run `npm run og-image` after changing the look or the headline.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const font = (path) => `data:font/woff2;base64,${readFileSync(join(root, 'node_modules', path)).toString('base64')}`;

const line = (y, w) => `<rect x="34" y="${y}" width="${w}" height="8" rx="2" fill="#cfc5b3"/>`;
const label = (y, t) => `<text x="34" y="${y}" font-family="CP" font-size="15" fill="#5b5348">${t}</text>`;
const bar = (y, w) => `<rect x="130" y="${y}" width="${w}" height="24" fill="#000"/>`;
const html = `<!doctype html><style>
@font-face{font-family:IT;src:url(${font('@fontsource-variable/inter-tight/files/inter-tight-latin-wght-normal.woff2')});font-weight:100 900}
@font-face{font-family:CP;src:url(${font('@fontsource/courier-prime/files/courier-prime-latin-700-normal.woff2')});font-weight:700}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;position:relative;overflow:hidden;font-family:IT;color:#efe7d6;background:radial-gradient(ellipse at top,#2f2925,transparent 60%) #201c19}
.logo{position:absolute;left:72px;top:64px;background:#f8f4ea;color:#1d1a17;border-radius:7px;padding:12px 15px;font-size:36px;font-weight:800;line-height:1;letter-spacing:-.01em;display:flex;align-items:center}
.logo b{background:#000;color:#fff;border-radius:4px;padding:6px;margin-left:2px;font-weight:800}
.logo i{display:block;font-style:normal;border:2px dashed rgb(255 255 255/.8);border-radius:2px;padding:3px 6px 5px}
h1{position:absolute;left:72px;top:196px;font-size:88px;line-height:.98;font-weight:800;letter-spacing:-.025em}
p{position:absolute;left:72px;top:500px;width:560px;font-size:29px;line-height:1.35;color:#d6cebf}
.folder{position:absolute;left:772px;top:86px;width:356px;height:470px;background:#e8d6a8;border-radius:16px;transform:rotate(3deg);box-shadow:0 24px 60px rgb(0 0 0/.45)}
.tab{position:absolute;left:24px;top:-38px;height:44px;padding:9px 18px;border-radius:12px 12px 0 0;background:#e8d6a8;color:#1d1a17;font-size:20px;font-weight:650;display:flex;gap:10px;white-space:nowrap}
.tab::before{content:"";width:11px;height:11px;border-radius:50%;background:#1f6b66;margin-top:7px}
svg{position:absolute;left:18px;top:18px;width:320px;height:434px;background:#f8f4ea;border-radius:8px}
.stamp{position:absolute;right:-26px;bottom:38px;transform:rotate(-10deg);font:700 27px CP;letter-spacing:.12em;color:#1f6b66;background:#f8f4ea;border:4px solid;border-radius:8px;padding:9px 16px 5px;box-shadow:inset 0 0 0 3px #f8f4ea,inset 0 0 0 5px}
</style><div class="logo">Red<b><i>acty</i></b></div>
<h1>Share what's<br>needed.<br>Nothing more.</h1>
<p>Redact PDFs, Word files and photos. Your file never leaves your device.</p>
<div class="folder"><span class="tab">Stays on your device</span>
<svg viewBox="0 0 320 434"><rect x="34" y="34" width="120" height="14" rx="2" fill="#1d1a17"/>${line(66, 220)}${line(84, 180)}
${label(134, 'NAME')}${bar(117, 146)}${label(176, 'PAN')}${bar(159, 112)}${label(218, 'PHONE')}${bar(201, 128)}
${line(258, 246)}${line(278, 210)}${line(298, 236)}${line(318, 170)}</svg>
<span class="stamp">CHECKED</span></div>`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: join(root, 'public', 'og-image.png') });
await browser.close();
console.log('Wrote public/og-image.png');
