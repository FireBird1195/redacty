/**
 * Draws the two Hindi test files in tests/fixtures/ with Chromium, which
 * shapes Devanagari properly (pdf-lib, used for the other fixtures, does not).
 *
 *   31-hindi-id-card.jpg       a phone photo of a card, Hindi and English
 *   32-hindi-certificate.pdf   a PDF with Hindi text
 *
 * Run:  node scripts/make-hindi-fixtures.mjs   (needs a Devanagari font)
 *
 * Everything on them is invented. The card is not a copy of any real card.
 */
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const OUT = join(import.meta.dirname, '..', 'tests', 'fixtures');
const executablePath = process.env.CHROME_PATH || undefined;
const browser = await chromium.launch({ executablePath });
const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1.5 });
const css = '<meta charset="utf-8"><style>body{margin:0;font-family:"Noto Sans Devanagari",FreeSans,sans-serif;background:#fff;color:#222}</style>';

await page.setContent(`${css}
<div id="photo" style="width:960px;height:640px;background:#8d8478;display:grid;place-items:center">
 <div style="width:820px;padding:28px 32px;box-sizing:border-box;background:linear-gradient(90deg,#fdf3e0,#fff,#eaf6ea);border-radius:18px;font-size:27px;line-height:1.55;transform:rotate(-0.6deg)">
  <div style="text-align:center;font-size:30px">नमूना पहचान पत्र<br>SAMPLE IDENTITY CARD</div>
  <div>सुनीता गहलोत</div>
  <div>Sunita Gehlot</div>
  <div>जन्म तिथि / DOB: 17/07/1972</div>
  <div>महिला / FEMALE</div>
  <div>पता: मकान 107, नेहरू मार्ग, लखनऊ, उत्तर प्रदेश 226010</div>
  <div>नामांकन क्रम / Enrollment No.: 1234/56789/01234</div>
 </div>
</div>`);
await page.locator('#photo').screenshot({ path: join(OUT, '31-hindi-id-card.jpg'), type: 'jpeg', quality: 72 });

await page.setContent(`${css}
<div style="padding:60px;font-size:20px;line-height:1.9">
 <h1 style="text-align:center;font-size:30px">निवास प्रमाण पत्र</h1>
 <p>प्रमाणित किया जाता है कि श्री लोकेश त्रिपाठी पुत्र श्री रमेश त्रिपाठी, निवासी मकान 291, गांधी नगर, इंदौर, मध्य प्रदेश 452001, इस तहसील के स्थायी निवासी हैं।</p>
 <p>जन्म तिथि: १४/०८/१९७५</p>
 <p>जारी करने की तिथि: 12/11/2026</p>
</div>`);
await page.pdf({ path: join(OUT, '32-hindi-certificate.pdf'), format: 'A4' });
await browser.close();
