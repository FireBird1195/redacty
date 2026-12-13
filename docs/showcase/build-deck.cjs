/**
 * Builds the LinkedIn showcase deck (4:5 portrait, the shape LinkedIn
 * document posts show best on phones) in Redacty's case-file look.
 *
 *   NODE_PATH=<folder with pptxgenjs and sharp> node docs/showcase/build-deck.cjs
 *
 * Writes docs/showcase/redacty-showcase.pptx. Convert to PDF for LinkedIn with
 * PowerPoint (File > Export > PDF) or LibreOffice.
 * Every name and number on the slides and screenshots is invented.
 */
const path = require('node:path');
const pptxgen = require('pptxgenjs');
const sharp = require('sharp');

const OUT = path.join(__dirname, 'redacty-showcase.pptx');
const A = (f) => path.join(__dirname, 'assets', f);

// The live site, once it's deployed. Shown on the last slide so the PDF works
// when it's forwarded outside LinkedIn too.
const LIVE_URL = process.env.LIVE_URL ?? '';

// Case-file palette (same values as the site).
const K = {
  night: '201C19',
  night2: '2A2521',
  chalk: 'EFE7D6',
  chalkDim: 'B3A994',
  manila: 'E8D6A8',
  manilaEdge: 'D4BF8A',
  cream: 'F8F4EA',
  ink: '1D1A17',
  ink2: '5B5348',
  stamp: 'B3261E',
  teal: '1F6B66',
  sticky: 'F6D84A',
  gold: 'F2C14E',
  white: 'FFFFFF',
  rule: 'CFC5B3',
};
const SANS = 'Arial';
const TYPE = 'Courier New'; // typewriter labels, like the site's Courier Prime

const W = 7.5;
const H = 9.375;

const pres = new pptxgen();
pres.defineLayout({ name: 'PORTRAIT_4x5', width: W, height: H });
pres.layout = 'PORTRAIT_4x5';
pres.author = 'Tejas Pande';
pres.title = 'Redacty: black it out, for real';
pres.theme = { headFontFace: SANS, bodyFontFace: SANS };

// Layouts: a dark desk, and a dark desk with a cream case sheet on it.
const footer = () => [
  { text: { text: 'REDACTY  ·  CASE FILE', options: { x: 0.6, y: H - 0.55, w: 4, h: 0.3, fontFace: TYPE, fontSize: 10, color: K.chalkDim, charSpacing: 2, margin: 0 } } },
];
pres.defineSlideMaster({
  title: 'DESK',
  background: { color: K.night },
  objects: footer(),
  slideNumber: { x: W - 1.1, y: H - 0.55, w: 0.5, h: 0.3, fontFace: TYPE, fontSize: 10, color: K.chalkDim, align: 'right' },
});
pres.defineSlideMaster({
  title: 'SHEET',
  background: { color: K.night },
  objects: [
    { rect: { x: 0.35, y: 0.4, w: W - 0.7, h: H - 1.15, fill: { color: K.cream }, line: { color: K.cream } } },
    ...footer(),
  ],
  slideNumber: { x: W - 1.1, y: H - 0.55, w: 0.5, h: 0.3, fontFace: TYPE, fontSize: 10, color: K.chalkDim, align: 'right' },
});

// ── Pieces of the case-file look ────────────────────────────────────────────
/** Label-maker tape: ink on the cream sheet, chalk on the dark desk. */
function tag(slide, text, x, y, onDark = false) {
  const w = 0.3 + text.length * 0.135;
  const fill = onDark ? K.chalk : K.ink;
  slide.addShape(pres.shapes.RECTANGLE, { x, y, w, h: 0.36, fill: { color: fill }, line: { color: fill }, objectName: `Tag ${text}` });
  slide.addText(text, { x, y, w, h: 0.36, fontFace: TYPE, fontSize: 11, bold: true, color: onDark ? K.ink : K.white, charSpacing: 3, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
}
function stamp(slide, text, x, y, w, h, color, rotate, size = 17) {
  slide.addText(text, {
    x, y, w, h, rotate,
    fontFace: TYPE, fontSize: size, bold: true, color, charSpacing: 3, align: 'center', valign: 'middle',
    line: { color, width: 3 }, margin: 0.05, isTextBox: true, objectName: `Stamp ${text}`,
  });
}
function sticky(slide, text, x, y, w, h, rotate = -2) {
  slide.addText(text, {
    x, y, w, h, rotate,
    fontFace: SANS, fontSize: 15, bold: true, color: K.ink, fill: { color: K.sticky }, valign: 'middle', margin: 0.15,
    shadow: { type: 'outer', color: '000000', opacity: 0.35, blur: 8, offset: 3, angle: 90 }, isTextBox: true, objectName: 'Sticky note',
  });
}
function title(slide, text, opts = {}) {
  slide.addText(text, { x: 0.75, y: opts.y ?? 1.25, w: W - 1.5, h: opts.h ?? 1.3, fontFace: SANS, fontSize: opts.size ?? 34, bold: true, color: opts.color ?? K.ink, valign: 'top', margin: 0, isTextBox: true, objectName: 'Title' });
}
function body(slide, text, x, y, w, h, opts = {}) {
  slide.addText(text, { x, y, w, h, fontFace: SANS, fontSize: opts.size ?? 17, color: opts.color ?? K.ink2, valign: 'top', margin: 0, isTextBox: true, ...opts.extra });
}
function wordmark(slide, x, y, scale = 1) {
  const h = 0.62 * scale;
  slide.addShape(pres.shapes.RECTANGLE, { x, y, w: 2.05 * scale, h, fill: { color: K.cream }, line: { color: K.cream }, objectName: 'Logo chip' });
  slide.addText('Red', { x: x + 0.12 * scale, y, w: 0.72 * scale, h, fontFace: SANS, fontSize: 24 * scale, bold: true, color: K.ink, valign: 'middle', margin: 0, isTextBox: true });
  slide.addShape(pres.shapes.RECTANGLE, { x: x + 0.82 * scale, y: y + 0.08 * scale, w: 1.13 * scale, h: h - 0.16 * scale, fill: { color: '000000' }, line: { color: '000000' } });
  slide.addText('acty', {
    x: x + 0.87 * scale, y: y + 0.13 * scale, w: 1.03 * scale, h: h - 0.26 * scale,
    fontFace: SANS, fontSize: 24 * scale, bold: true, color: K.white, align: 'center', valign: 'middle', margin: 0,
    line: { color: K.white, width: 1, dashType: 'dash' }, isTextBox: true,
  });
}
/** A page drawing: white sheet with grey lines; returns where to put a bar. */
function page(slide, x, y, w, h) {
  slide.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { color: K.white }, line: { color: K.ink, width: 1.5 }, objectName: 'Page drawing' });
  const lines = [0.18, 0.3, 0.42, 0.72, 0.84];
  lines.forEach((f, i) => slide.addShape(pres.shapes.RECTANGLE, { x: x + 0.2, y: y + h * f, w: (w - 0.4) * (i % 2 ? 0.8 : 1), h: 0.07, fill: { color: K.rule }, line: { color: K.rule } }));
  return { barX: x + 0.2, barY: y + h * 0.55, barW: (w - 0.4) * 0.85 };
}

async function icon(svgInner, color = K.ink, size = 256) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="#${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${svgInner}</svg>`;
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return 'image/png;base64,' + buf.toString('base64');
}
const ICONS = {
  home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>',
  bank: '<path d="M3 9h18L12 4 3 9Z"/><path d="M5 9v9M9.5 9v9M14.5 9v9M19 9v9M3 20h18"/>',
  job: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18"/>',
  tax: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6"/>',
  shield: '<path d="M12 3 5 6v6c0 4.2 3 7.5 7 9 4-1.5 7-4.8 7-9V6l-7-3Z"/><path d="m9 12 2 2 4-4"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  offline: '<path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/><path d="M3 3l18 18"/>',
  laptop: '<rect x="4" y="5" width="16" height="11" rx="1"/><path d="M2 19h20"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9H7Z"/>',
};

(async () => {
  const ic = {};
  for (const [k, v] of Object.entries(ICONS)) ic[k] = await icon(v);
  const icChalk = {};
  for (const k of ['laptop', 'cloud']) icChalk[k] = await icon(ICONS[k], K.ink2);

  // 1. Cover ────────────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'DESK' });
    tag(s, 'CASE #001', 0.6, 0.6, true);
    wordmark(s, 0.6, 1.35, 1.25);
    s.addText("Share what's needed.\nNothing more.", { x: 0.6, y: 2.75, w: 6.4, h: 2.4, fontFace: SANS, fontSize: 46, bold: true, color: K.chalk, valign: 'top', margin: 0, paraSpaceAfter: 0, isTextBox: true, objectName: 'Title' });
    body(s, 'A free PDF redaction tool that never uploads your file.', 0.6, 5.25, 5.9, 1.0, { size: 22, color: K.chalkDim });
    stamp(s, 'NOTHING\nUPLOADED', 3.9, 6.55, 2.6, 1.15, K.gold, -8);
    s.addText('Swipe  →', { x: 0.6, y: 7.2, w: 2.5, h: 0.4, fontFace: TYPE, fontSize: 15, bold: true, color: K.chalk, charSpacing: 2, margin: 0, isTextBox: true });
    s.addNotes('Cover. One promise: redaction that actually removes the data, and the file never leaves your device.');
  }

  // 2. The problem ──────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'SHEET' });
    tag(s, '01 · THE PROBLEM', 0.75, 0.75);
    title(s, 'Most “redacted” PDFs aren’t');
    body(s, 'Many apps just lay a black box on top. Your confidential info sits right underneath, and anyone can copy it out.', 0.75, 2.6, 6.0, 1.1, { size: 17 });

    const colW = 2.85;
    const cols = [
      { x: 0.75, label: 'Most tools', ok: false },
      { x: 0.75 + colW + 0.3, label: 'Redacty', ok: true },
    ];
    for (const c of cols) {
      s.addShape(pres.shapes.RECTANGLE, { x: c.x, y: 3.75, w: colW, h: 4.3, fill: { color: c.ok ? 'E6ECE6' : 'F3E3DE' }, line: { color: c.ok ? K.teal : K.stamp, width: 2 }, objectName: `${c.label} column` });
      s.addText(c.label, { x: c.x + 0.2, y: 3.9, w: colW - 0.4, h: 0.45, fontFace: SANS, fontSize: 18, bold: true, color: K.ink, margin: 0, isTextBox: true });
      const p = page(s, c.x + 0.45, 4.5, colW - 0.9, 2.0);
      if (c.ok) {
        s.addShape(pres.shapes.RECTANGLE, { x: p.barX, y: p.barY, w: p.barW, h: 0.2, fill: { color: '000000' }, line: { color: '000000' } });
      } else {
        // Looks covered, but select the line and the PAN is still there:
        // a selection highlight peeks out round the box, the cursor drags across.
        s.addShape(pres.shapes.RECTANGLE, { x: p.barX - 0.08, y: p.barY - 0.06, w: p.barW + 0.16, h: 0.32, fill: { color: '9CC3F5' }, line: { color: '9CC3F5' }, objectName: 'Text selection' });
        s.addText('ABCPM1234Q', { x: p.barX, y: p.barY - 0.04, w: p.barW, h: 0.28, fontFace: TYPE, fontSize: 12, bold: true, color: K.stamp, margin: 0, isTextBox: true });
        s.addShape(pres.shapes.RECTANGLE, { x: p.barX, y: p.barY, w: p.barW, h: 0.2, fill: { color: '000000' }, line: { color: '000000' }, objectName: 'Black box on top' });
        s.addText('I', { x: p.barX + p.barW + 0.02, y: p.barY - 0.12, w: 0.2, h: 0.42, fontFace: 'Times New Roman', fontSize: 20, color: K.ink, margin: 0, isTextBox: true, objectName: 'Text cursor' });
      }
      s.addText(c.ok ? [{ text: 'Copied text: ', options: { bold: true } }, { text: '(nothing)' }] : [{ text: 'Copied text: ', options: { bold: true } }, { text: 'ABCPM1234Q' }], {
        x: c.x + 0.2, y: 6.7, w: colW - 0.4, h: 0.4, fontFace: TYPE, fontSize: 12, color: c.ok ? K.teal : K.stamp, margin: 0, isTextBox: true,
      });
      stamp(s, c.ok ? 'GONE FOR GOOD' : 'STILL READABLE', c.x + 0.2, 7.25, colW - 0.4, 0.55, c.ok ? K.teal : K.stamp, c.ok ? 3 : -3, 13);
    }
    s.addNotes('The problem: a black rectangle drawn over text is a sticker, not a redaction. The text stays in the file.');
  }

  // 3. Who it's for ─────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'SHEET' });
    tag(s, '02 · WHO IT’S FOR', 0.75, 0.75);
    title(s, 'Anyone who’s been asked for “just a copy”');
    const cards = [
      ['home', 'Renting a flat', 'Send ID proof without your whole life story.'],
      ['bank', 'Getting a loan', 'Share statements. Hide what they don’t need.'],
      ['job', 'Starting a job', 'HR wants proof, not your bank balance.'],
      ['tax', 'Doing your taxes', 'Send the CA what’s needed. Black out the rest.'],
    ];
    const cw = 2.85;
    const ch = 2.2;
    cards.forEach(([icn, t, d], i) => {
      const x = 0.75 + (i % 2) * (cw + 0.3);
      const y = 2.8 + Math.floor(i / 2) * (ch + 0.3);
      s.addShape(pres.shapes.RECTANGLE, { x, y, w: cw, h: ch, fill: { color: K.manila }, line: { color: K.manilaEdge, width: 1 }, objectName: `Card ${t}` });
      s.addImage({ data: ic[icn], x: x + 0.25, y: y + 0.2, w: 0.5, h: 0.5, altText: t });
      s.addText(t, { x: x + 0.25, y: y + 0.8, w: cw - 0.5, h: 0.45, fontFace: SANS, fontSize: 18, bold: true, color: K.ink, margin: 0, isTextBox: true });
      s.addText(d, { x: x + 0.25, y: y + 1.25, w: cw - 0.5, h: 0.95, fontFace: SANS, fontSize: 15, color: K.ink2, valign: 'top', margin: 0, isTextBox: true });
    });
    sticky(s, 'Landlords, banks, HR, your CA: they need a copy, not everything on it.', 0.9, 7.7, 5.7, 0.62, -1.5);
    s.addNotes('Personas: the four most common reasons people send ID and financial documents in India.');
  }

  // 4. How it works ─────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'SHEET' });
    tag(s, '03 · HOW IT WORKS', 0.75, 0.75);
    title(s, 'Three steps. That’s the whole thing.');
    const steps = [
      ['Open your PDF', 'It opens right here, in your browser tab. Nothing is uploaded.'],
      ['Tap what to hide', 'It highlights PAN, Aadhaar, account numbers and more. One tap turns them black.'],
      ['Save the clean copy', 'It checks the new file before you download it.'],
    ];
    steps.forEach(([t, d], i) => {
      const y = 2.9 + i * 1.75;
      s.addShape(pres.shapes.OVAL, { x: 0.75, y, w: 0.7, h: 0.7, fill: { color: K.ink }, line: { color: K.ink }, objectName: `Step ${i + 1}` });
      s.addText(String(i + 1), { x: 0.75, y, w: 0.7, h: 0.7, fontFace: SANS, fontSize: 22, bold: true, color: K.cream, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
      s.addText(t, { x: 1.65, y: y - 0.02, w: 2.6, h: 0.45, fontFace: SANS, fontSize: 18, bold: true, color: K.ink, margin: 0, isTextBox: true });
      s.addText(d, { x: 1.65, y: y + 0.45, w: 2.55, h: 1.1, fontFace: SANS, fontSize: 14, color: K.ink2, valign: 'top', margin: 0, isTextBox: true });
    });
    // Phone screenshot.
    const pw = 2.35;
    const ph = pw * (1688 / 780);
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 4.45, y: 2.75, w: pw + 0.2, h: ph + 0.2, rectRadius: 0.18, fill: { color: K.ink }, line: { color: K.ink }, objectName: 'Phone frame' });
    s.addImage({ path: A('phone-editor.jpg'), x: 4.55, y: 2.85, w: pw, h: ph, altText: 'Redacty on a phone, with a payslip and its private details blacked out (all made up)' });
    s.addNotes('How it works: open, tap, save. The phone screenshot shows a made-up payslip with every private detail marked.');
  }

  // 5. The workspace ────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'DESK' });
    tag(s, '04 · THE WORKSPACE', 0.6, 0.6, true);
    title(s, 'It suggests.\nYou decide.', { color: K.chalk, y: 1.2, h: 1.8, size: 40 });
    const iw = 6.3;
    const ih = iw * (1000 / 1600);
    s.addImage({ path: A('editor.jpg'), x: 0.6, y: 3.2, w: iw, h: ih, altText: 'The Redacty editor: a made-up payslip with ten details blacked out and a review list on the right', shadow: { type: 'outer', color: '000000', opacity: 0.5, blur: 12, offset: 4, angle: 90 } });
    sticky(s, 'Nothing turns black until you say so.', 3.85, 2.75, 3.0, 0.7, 2);
    body(s, 'Spots PAN, Aadhaar, bank and card numbers, UPI IDs, phone numbers, emails, names, addresses, QR codes and photos. It reads text inside scans too, on your device.', 0.6, 7.3, 6.3, 1.4, { size: 16, color: K.chalk });
    s.addNotes('The workspace: suggestions are highlighted, never applied automatically. The person reviews each one.');
  }

  // 6. Why it's safe ────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'SHEET' });
    tag(s, '05 · WHY IT’S SAFE', 0.75, 0.75);
    title(s, 'Your file stays home');
    // Flow comparison.
    const fy = 2.45;
    const rows = [
      { label: 'Most PDF websites', note: 'Your file goes to their computer.', bad: true },
      { label: 'Redacty', note: 'Everything happens on your device.', bad: false },
    ];
    rows.forEach((r, i) => {
      const y = fy + i * 1.55;
      s.addShape(pres.shapes.RECTANGLE, { x: 0.75, y, w: 6.0, h: 1.35, fill: { color: r.bad ? 'F3E3DE' : 'E6ECE6' }, line: { color: r.bad ? K.stamp : K.teal, width: 1.5 }, objectName: r.label });
      s.addText(r.label, { x: 0.95, y: y + 0.15, w: 3.0, h: 0.4, fontFace: SANS, fontSize: 16, bold: true, color: K.ink, margin: 0, isTextBox: true });
      s.addText(r.note, { x: 0.95, y: y + 0.6, w: 3.0, h: 0.6, fontFace: SANS, fontSize: 14, color: K.ink2, valign: 'top', margin: 0, isTextBox: true });
      s.addImage({ data: icChalk.laptop, x: 4.25, y: y + 0.3, w: 0.75, h: 0.75, altText: 'Your device' });
      if (r.bad) {
        s.addShape(pres.shapes.LINE, { x: 5.05, y: y + 0.68, w: 0.6, h: 0, line: { color: K.stamp, width: 2, dashType: 'dash', endArrowType: 'triangle' } });
        s.addImage({ data: icChalk.cloud, x: 5.75, y: y + 0.3, w: 0.75, h: 0.75, altText: 'A server' });
      } else {
        s.addText('✓ stays here', { x: 5.05, y: y + 0.45, w: 1.6, h: 0.45, fontFace: TYPE, fontSize: 13, bold: true, color: K.teal, margin: 0, isTextBox: true });
      }
    });
    const points = [
      ['lock', 'No upload, by design', 'The site has no server code that could receive a file.'],
      ['shield', 'Talks to no one else', 'Browser rules block it from contacting any other site. Check it in DevTools.'],
      ['offline', 'Works offline once loaded', 'Turn off Wi-Fi after the page opens and it keeps working.'],
    ];
    points.forEach(([icn, t, d], i) => {
      const y = 5.75 + i * 0.95;
      s.addImage({ data: ic[icn], x: 0.8, y: y + 0.05, w: 0.5, h: 0.5, altText: t });
      s.addText([{ text: t + '. ', options: { bold: true, color: K.ink } }, { text: d, options: { color: K.ink2 } }], { x: 1.5, y, w: 5.25, h: 0.85, fontFace: SANS, fontSize: 14, valign: 'top', margin: 0, isTextBox: true });
    });
    s.addNotes('Privacy: there is no backend. The Content-Security-Policy limits network requests to the site itself, and the app works offline once loaded.');
  }

  // 7. Proof ────────────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'SHEET' });
    tag(s, '06 · PROOF, NOT PROMISES', 0.75, 0.75);
    title(s, 'Checked before you can download it', { h: 1.3 });
    const rx = 1.05;
    const ry = 3.3;
    const rw = 5.4;
    s.addShape(pres.shapes.RECTANGLE, { x: rx, y: ry, w: rw, h: 4.55, fill: { color: K.white }, line: { color: 'E2DBCC', width: 1 }, shadow: { type: 'outer', color: '000000', opacity: 0.18, blur: 10, offset: 3, angle: 90 }, objectName: 'Receipt' });
    s.addText('CHECKED BEFORE YOU DOWNLOAD', { x: rx, y: ry + 0.3, w: rw, h: 0.35, fontFace: TYPE, fontSize: 13, bold: true, color: K.ink, align: 'center', charSpacing: 2, margin: 0, isTextBox: true });
    const checks = ['Opens like a normal PDF', 'Same number of pages', 'Pages are the right size', 'No hidden text left behind', 'No author name or dates inside', 'No hidden attachments or links'];
    checks.forEach((c, i) => {
      const y = ry + 0.95 + i * 0.44;
      s.addText(c, { x: rx + 0.35, y, w: rw - 1.3, h: 0.36, fontFace: TYPE, fontSize: 13, color: K.ink, margin: 0, isTextBox: true });
      s.addText('OK', { x: rx + rw - 0.85, y, w: 0.5, h: 0.36, fontFace: TYPE, fontSize: 13, bold: true, color: K.teal, align: 'right', margin: 0, isTextBox: true });
    });
    s.addShape(pres.shapes.LINE, { x: rx + 0.35, y: ry + 3.7, w: rw - 0.7, h: 0, line: { color: K.ink2, width: 1, dashType: 'dash' } });
    s.addText('TOTAL', { x: rx + 0.35, y: ry + 3.85, w: 2, h: 0.36, fontFace: TYPE, fontSize: 14, bold: true, color: K.ink, margin: 0, isTextBox: true });
    s.addText('6 / 6', { x: rx + rw - 1.35, y: ry + 3.85, w: 1.0, h: 0.36, fontFace: TYPE, fontSize: 14, bold: true, color: K.ink, align: 'right', margin: 0, isTextBox: true });
    stamp(s, 'PASSED', rx + rw - 1.6, ry - 0.5, 1.75, 0.6, K.teal, -10);
    body(s, 'Every page becomes an image, so there’s no text underneath to copy. If any check fails, there’s no download button.', 0.75, 8.0, 6.0, 0.6, { size: 14 });
    s.addNotes('Verification: the exported file is reopened in the browser and tested (page count, sizes, no text layer, no metadata, no annotations, attachments or scripts) before the download button appears.');
  }

  // 8. How it was built ─────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'DESK' });
    tag(s, '07 · HOW IT WAS BUILT', 0.6, 0.6, true);
    title(s, 'Built like a product, not a demo', { color: K.chalk, y: 1.2, h: 1.5, size: 36 });
    const stats = [
      ['0', 'files uploaded, ever'],
      ['6', 'safety checks on every export'],
      ['320', 'automated tests'],
      ['AA', 'colour contrast (WCAG)'],
    ];
    stats.forEach(([n, l], i) => {
      const x = 0.6 + (i % 2) * 3.2;
      const y = 3.0 + Math.floor(i / 2) * 1.75;
      s.addText(n, { x, y, w: 3.0, h: 0.95, fontFace: SANS, fontSize: 54, bold: true, color: K.gold, margin: 0, isTextBox: true });
      s.addText(l, { x, y: y + 0.95, w: 3.0, h: 0.5, fontFace: SANS, fontSize: 15, color: K.chalk, margin: 0, isTextBox: true });
    });
    const notes = [
      'Case-file design: manila folders, rubber stamps, receipts.',
      'Waiting is designed: say what’s next, show real progress, end on a receipt.',
      'Every security claim has a test that proves it.',
    ];
    s.addText(notes.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < notes.length - 1 } })), { x: 0.6, y: 6.55, w: 6.3, h: 1.55, fontFace: SANS, fontSize: 14, color: K.chalk, paraSpaceAfter: 6, valign: 'top', margin: 0, isTextBox: true });
    s.addText('React · TypeScript · PDF.js · pdf-lib · Tesseract OCR · Playwright', { x: 0.6, y: 8.15, w: 6.3, h: 0.35, fontFace: TYPE, fontSize: 11, color: K.chalkDim, margin: 0, isTextBox: true });
    s.addNotes('Craft: 225 unit tests and 95 browser tests at the time of writing. Contrast checked against WCAG AA.');
  }

  // 9. Close ────────────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'DESK' });
    stamp(s, 'CASE CLOSED', 0.6, 0.9, 3.2, 0.75, K.gold, -6);
    s.addText('Try it on your next “just a copy”.', { x: 0.6, y: 2.4, w: 6.3, h: 2.4, fontFace: SANS, fontSize: 44, bold: true, color: K.chalk, valign: 'top', margin: 0, isTextBox: true, objectName: 'Title' });
    body(s, 'Free. No sign-up. Nothing uploaded.', 0.6, 4.9, 6.3, 0.6, { size: 22, color: K.chalkDim });
    s.addText(LIVE_URL ? `${LIVE_URL.replace(/^https?:\/\//, '')}  ·  link in the comments` : 'Link in the comments  ↓', { x: 0.6, y: 5.8, w: 6.3, h: 0.5, fontFace: TYPE, fontSize: 18, bold: true, color: K.gold, charSpacing: 1, margin: 0, isTextBox: true });
    wordmark(s, 0.6, 7.0, 1.0);
    s.addText('Cooked up by Tejas Pande', { x: 2.85, y: 7.0, w: 4.0, h: 0.62, fontFace: SANS, fontSize: 16, bold: true, color: K.chalk, valign: 'middle', margin: 0, isTextBox: true });
    s.addText('Every name and number in these screenshots is made up.', { x: 0.6, y: 7.9, w: 6.3, h: 0.35, fontFace: SANS, fontSize: 11, color: K.chalkDim, margin: 0, isTextBox: true });
    s.addNotes('Close: one call to action, and the maker.');
  }

  await pres.writeFile({ fileName: OUT });
  console.log('wrote', OUT);
})();
