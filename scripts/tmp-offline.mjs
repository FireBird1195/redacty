import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
await p.goto('http://localhost:4173/');
await p.waitForLoadState('networkidle');
await ctx.setOffline(true);
await p.getByTestId('file-input').setInputFiles('tests/fixtures/07-scanned-image-only.pdf');
await p.waitForTimeout(20000);
const panel = await p.getByTestId('suggestions-panel').innerText();
console.log(panel.slice(0, 800));
for (const f of ['public/sample/sample-payslip.pdf', 'public/sample/sample-bank-statement.pdf']) {
  await ctx.setOffline(false);
  await p.goto('http://localhost:4173/');
  await p.getByTestId('file-input').setInputFiles(f);
  await p.getByTestId('findings-summary').waitFor();
  await p.waitForTimeout(6000);
  console.log(f, await p.getByTestId('findings-summary').innerText());
}
await b.close();
