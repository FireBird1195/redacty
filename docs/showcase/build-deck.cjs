/**
 * Builds the LinkedIn showcase deck (4:5 portrait, the shape LinkedIn
 * document posts show best on phones) in Redacty's case-file look.
 *
 *   NODE_PATH=<folder with pptxgenjs and sharp> node docs/showcase/build-deck.cjs
 *
 * Writes docs/showcase/redacty-showcase.pptx, in fonts every computer has.
 * With SITE_FONTS=1 it uses the site's own fonts (Inter Tight and Courier
 * Prime, which must be installed); that version is only for making the PDF:
 *   SITE_FONTS=1 OUT=/tmp/redacty-showcase.pptx node docs/showcase/build-deck.cjs
 *   soffice --headless --convert-to pdf --outdir docs/showcase /tmp/redacty-showcase.pptx
 * The app pictures come from take-shots.ts.
 * Every name and number on the slides and screenshots is invented.
 */
const path = require('node:path');
const pptxgen = require('pptxgenjs');
const sharp = require('sharp');

const OUT = process.env.OUT ?? path.join(__dirname, 'redacty-showcase.pptx');
const A = (f) => path.join(__dirname, 'assets', f);

// Shown on the last slide, so the PDF works when it's forwarded outside LinkedIn too.
const LIVE_URL = 'https://redacty.tejaspande1195.workers.dev';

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
const SITE_FONTS = Boolean(process.env.SITE_FONTS);
const SANS = SITE_FONTS ? 'Inter Tight' : 'Arial';
const TYPE = SITE_FONTS ? 'Courier Prime' : 'Courier New'; // typewriter labels, like the site's Courier Prime

const W = 7.5;
const H = 9.375;

const pres = new pptxgen();
pres.defineLayout({ name: 'PORTRAIT_4x5', width: W, height: H });
pres.layout = 'PORTRAIT_4x5';
pres.author = 'Tejas Pande';
pres.title = 'Redacty: share what’s needed, nothing more';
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
    line: { color, width: 3 }, margin: 0, isTextBox: true, objectName: `Stamp ${text}`,
  });
}
function sticky(slide, text, x, y, w, h, rotate = -2) {
  slide.addText(text, {
    x, y, w, h, rotate,
    fontFace: SANS, fontSize: 15, bold: true, color: K.ink, fill: { color: K.sticky }, valign: 'middle', align: 'center', margin: 4,
    shadow: { type: 'outer', color: '000000', opacity: 0.35, blur: 8, offset: 3, angle: 90 }, isTextBox: true, objectName: 'Sticky note',
  });
}
function title(slide, text, opts = {}) {
  slide.addText(text, { x: opts.x ?? 0.75, y: opts.y ?? 1.25, w: W - 2 * (opts.x ?? 0.75), h: opts.h ?? 1.3, fontFace: SANS, fontSize: opts.size ?? 34, bold: true, color: opts.color ?? K.ink, valign: 'top', margin: 0, isTextBox: true, objectName: 'Title' });
}
function body(slide, text, x, y, w, h, opts = {}) {
  slide.addText(text, { x, y, w, h, fontFace: SANS, fontSize: opts.size ?? 17, color: opts.color ?? K.ink2, valign: 'top', margin: 0, isTextBox: true, ...opts.extra });
}
function wordmark(slide, x, y, scale = 1) {
  const h = 0.62 * scale;
  slide.addShape(pres.shapes.RECTANGLE, { x, y, w: 2.05 * scale, h, fill: { color: K.cream }, line: { color: K.cream }, objectName: 'Logo chip' });
  slide.addText('Red', { x: x + 0.12 * scale, y, w: 0.7 * scale, h, fontFace: SANS, fontSize: 24 * scale, bold: true, color: K.ink, align: 'right', valign: 'middle', margin: 0, isTextBox: true });
  slide.addShape(pres.shapes.RECTANGLE, { x: x + 0.85 * scale, y: y + 0.08 * scale, w: 1.1 * scale, h: h - 0.16 * scale, fill: { color: '000000' }, line: { color: '000000' } });
  slide.addText('acty', {
    x: x + 0.9 * scale, y: y + 0.13 * scale, w: 1.0 * scale, h: h - 0.26 * scale,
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
  no: '<circle cx="12" cy="12" r="9"/><path d="M5.7 5.7l12.6 12.6"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9H7Z"/>',
};

(async () => {
  const ic = {};
  for (const [k, v] of Object.entries(ICONS)) ic[k] = await icon(v);
  const icChalk = {};
  for (const k of ['laptop', 'cloud']) icChalk[k] = await icon(ICONS[k], K.ink2);
  const icNo = await icon(ICONS.no, K.gold);

  // 1. Cover ────────────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'DESK' });
    tag(s, 'CASE #001', 0.6, 0.6, true);
    wordmark(s, 0.6, 1.35, 1.25);
    s.addText("Share what's needed.\nNothing more.", { x: 0.6, y: 2.75, w: 6.4, h: 2.4, fontFace: SANS, fontSize: SITE_FONTS ? 46 : 42, bold: true, color: K.chalk, valign: 'top', margin: 0, paraSpaceAfter: 0, isTextBox: true, objectName: 'Title' });
    body(s, 'A free tool that hides the private parts of PDFs, photos and Word files. Your file never leaves your device.', 0.6, 5.0, 6.1, 1.3, { size: 22, color: K.chalkDim });
    stamp(s, 'NOTHING\nUPLOADED', 3.9, 6.75, 2.6, 1.15, K.gold, -8);
    s.addText('Swipe  →', { x: 0.6, y: 7.2, w: 2.5, h: 0.4, fontFace: TYPE, fontSize: 15, bold: true, color: K.chalk, charSpacing: 2, margin: 0, isTextBox: true });
    s.addNotes('Cover. One promise: redaction that actually removes the data, and the file never leaves your device.');
  }

  // 2. The problem ──────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'SHEET' });
    tag(s, '01 · THE PROBLEM', 0.75, 0.75);
    title(s, 'A black box isn’t redaction', { size: 32 });
    body(s, 'Draw one over your account number and the number is often still in the file, ready to copy.', 0.75, 2.1, 6.0, 1.3, { size: 20 });

    const colW = 2.85;
    const cols = [
      { x: 0.75, label: 'Box drawn on top', ok: false },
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
      ['tax', 'Doing your taxes', 'Give your CA only what’s needed.'],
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
    sticky(s, 'They need a copy, not everything on it.', 1.2, 7.72, 5.1, 0.55, -1.5);
    s.addNotes('Personas: the four most common reasons people send ID and financial documents in India.');
  }

  // 4. How it works ─────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'SHEET' });
    tag(s, '03 · HOW IT WORKS', 0.75, 0.75);
    title(s, 'Three steps. That’s the whole thing.');
    const steps = [
      ['Open your file', 'It opens in your browser tab. Nothing is uploaded.'],
      ['Tap what to hide', 'It highlights names, IDs, bank details and more. One tap turns them black.'],
      ['Save the clean copy', 'It checks the new file before you can download it.'],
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
    s.addImage({ path: A('phone-editor.jpg'), x: 4.55, y: 2.85, w: pw, h: ph, altText: 'Redacty on a phone, with a payslip and its private details highlighted (all made up)' });
    s.addNotes('How it works: open, tap, save. The phone screenshot shows a made-up payslip with every private detail highlighted.');
  }

  // 5. The workspace ────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'DESK' });
    tag(s, '04 · THE WORKSPACE', 0.6, 0.6, true);
    title(s, 'It suggests.\nYou decide.', { x: 0.6, color: K.chalk, y: 1.2, h: 1.8, size: 40 });
    const iw = 6.3;
    const ih = iw * (1000 / 1600);
    s.addImage({ path: A('editor.jpg'), x: 0.6, y: 3.2, w: iw, h: ih, altText: 'The Redacty editor: a made-up payslip with its private details highlighted and a review list on the right', shadow: { type: 'outer', color: '000000', opacity: 0.5, blur: 12, offset: 4, angle: 90 } });
    sticky(s, 'Nothing turns black until you say so.', 3.75, 2.35, 3.15, 0.75, 2);
    body(s, 'It points out names, addresses, PAN, Aadhaar, bank details, UPI IDs, phone numbers, QR codes and photos. It can miss things, so you always have the last look.', 0.6, 7.3, 6.3, 1.4, { size: 16, color: K.chalk });
    s.addNotes('The workspace: suggestions are highlighted, never applied automatically. The person reviews each one.');
  }

  // 6. Hindi and English ─────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'SHEET' });
    tag(s, '05 · BUILT FOR INDIA', 0.75, 0.75);
    title(s, 'It reads Hindi and English');
    body(s, 'An ID card often carries your name twice, once in each script. Hiding only one gives you away.', 0.75, 2.0, 6.0, 0.8, { size: 17 });
    const cw = 4.9;
    const ch = cw * (774 / 1526);
    const cx = (W - cw) / 2;
    const top = 2.95;
    s.addImage({ path: A('hindi-found.jpg'), x: cx, y: top, w: cw, h: ch, altText: 'A made-up ID card with the name in Hindi and in English, the birth date, address and enrolment number highlighted' });
    s.addImage({ path: A('hindi-hidden.jpg'), x: cx, y: top + ch + 0.2, w: cw, h: ch, altText: 'The same card with all of those details blacked out' });
    stamp(s, 'FOUND', cx + cw * 0.62, top + ch * 0.36, 1.6, 0.5, K.stamp, 6, 15);
    stamp(s, 'HIDDEN', cx + cw * 0.62, top + ch * 1.36 + 0.2, 1.6, 0.5, K.teal, 6, 15);
    s.addNotes('Hindi and English: names, addresses and birth dates are found in both scripts, on the device. The card is made up.');
  }

  // 7. Many files ────────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'DESK' });
    tag(s, '06 · A WHOLE STACK', 0.6, 0.6, true);
    title(s, 'One file, or the whole pile', { x: 0.6, color: K.chalk, y: 1.2, h: 0.75, size: 34 });
    const iw = 4.35;
    s.addImage({ path: A('files.jpg'), x: (W - iw) / 2, y: 2.05, w: iw, h: iw, altText: 'Made-up payslips with their private details blacked out, going into one PDF' });
    const points = [
      ['Hide it once', 'Redact one payslip and the same spots are suggested in the others.'],
      ['Find it everywhere', 'Type a name or a number to see every place it appears in the file.'],
      ['Send one PDF', 'Join photos, PDFs and Word files, or keep them separate.'],
    ];
    points.forEach(([t, d], i) => {
      const y = 6.6 + i * 0.66;
      s.addText([{ text: t + '. ', options: { bold: true, color: K.gold } }, { text: d, options: { color: K.chalk } }], { x: 0.6, y, w: 6.3, h: 0.6, fontFace: SANS, fontSize: 15, valign: 'top', margin: 0, isTextBox: true });
    });
    s.addNotes('Many files: the same spots, a find tool, and one PDF at the end. The payslips are made up.');
  }

  // 8. Why it's safe ────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'SHEET' });
    tag(s, '07 · WHY IT’S SAFE', 0.75, 0.75);
    title(s, 'Your file stays home');
    // Flow comparison.
    const fy = 2.45;
    const rows = [
      { label: 'Upload-first websites', note: 'Your file goes to their computer.', bad: true },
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
      ['offline', 'Try it offline', 'Open the page, turn off Wi-Fi and redact a PDF. It still works.'],
    ];
    points.forEach(([icn, t, d], i) => {
      const y = 5.75 + i * 0.95;
      s.addImage({ data: ic[icn], x: 0.8, y: y + 0.05, w: 0.5, h: 0.5, altText: t });
      s.addText([{ text: t + '. ', options: { bold: true, color: K.ink } }, { text: d, options: { color: K.ink2 } }], { x: 1.5, y, w: 5.25, h: 0.85, fontFace: SANS, fontSize: 14, valign: 'top', margin: 0, isTextBox: true });
    });
    s.addNotes('Privacy: there is no backend. The Content-Security-Policy limits network requests to the site itself, and a PDF can be redacted with the network off once the page has loaded. (On a phone, reading text in photos needs a connection the first time.)');
  }

  // 9. Proof ────────────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'SHEET' });
    tag(s, '08 · PROOF, NOT PROMISES', 0.75, 0.75);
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
    s.addText('RESULT', { x: rx + 0.35, y: ry + 3.85, w: 2, h: 0.36, fontFace: TYPE, fontSize: 14, bold: true, color: K.ink, margin: 0, isTextBox: true });
    s.addText('READY TO SHARE', { x: rx + rw - 2.85, y: ry + 3.85, w: 2.5, h: 0.36, fontFace: TYPE, fontSize: 14, bold: true, color: K.teal, align: 'right', margin: 0, isTextBox: true });
    stamp(s, 'PASSED', rx + rw - 1.6, ry - 0.5, 1.75, 0.6, K.teal, -10);
    body(s, 'Every page becomes a picture, so there’s nothing underneath to copy. If a check fails, you get the reason instead of the file.', 0.75, 8.0, 6.0, 0.6, { size: 14 });
    s.addNotes('Verification: the exported file is reopened in the browser and tested (page count, sizes, no text layer, no metadata, no annotations, attachments or scripts) before the download button appears.');
  }

  // 10. Decisions ───────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'DESK' });
    tag(s, '09 · PRODUCT DECISIONS', 0.6, 0.6, true);
    title(s, 'Building it meant\nsaying no', { x: 0.6, color: K.chalk, y: 1.2, h: 1.4, size: 38 });
    const noes = [
      ['No to the easy fix', 'Redacty rebuilds every page as a picture. You lose selectable text and gain certainty.'],
      ['No to “trust me”', 'It checks its own work before you can download anything.'],
      ['No to autopilot', 'It suggests what looks private. A person makes the call.'],
      ['No to pretending', 'It can miss things, so it says so and asks you to look.'],
    ];
    noes.forEach(([t, d], i) => {
      const y = 2.95 + i * 1.35;
      s.addImage({ data: icNo, x: 0.6, y: y + 0.03, w: 0.5, h: 0.5, altText: '' });
      s.addText(t, { x: 1.35, y, w: 5.5, h: 0.42, fontFace: SANS, fontSize: 21, bold: true, color: K.chalk, valign: 'top', margin: 0, isTextBox: true });
      s.addText(d, { x: 1.35, y: y + 0.45, w: 5.5, h: 0.7, fontFace: SANS, fontSize: 16, color: K.chalkDim, valign: 'top', margin: 0, isTextBox: true });
    });
    s.addNotes('Four product decisions, each with its trade-off.');
  }

  // 11. Close ────────────────────────────────────────────────────────────────
  {
    const s = pres.addSlide({ masterName: 'DESK' });
    stamp(s, 'CASE CLOSED', 0.6, 0.9, 3.2, 0.75, K.gold, -6);
    s.addText('Try it on your next “just a copy”.', { x: 0.6, y: 2.4, w: 6.3, h: 2.4, fontFace: SANS, fontSize: 44, bold: true, color: K.chalk, valign: 'top', margin: 0, isTextBox: true, objectName: 'Title' });
    body(s, 'Free. No sign-up. Nothing uploaded.', 0.6, 4.9, 6.3, 0.6, { size: 22, color: K.chalkDim });
    s.addText(LIVE_URL.replace(/^https?:\/\//, ''), { x: 0.6, y: 5.8, w: 6.3, h: 0.5, fontFace: TYPE, fontSize: 17, bold: true, color: K.gold, hyperlink: { url: LIVE_URL }, margin: 0, isTextBox: true });
    wordmark(s, 0.6, 7.0, 1.0);
    s.addText('Cooked up by Tejas Pande', { x: 2.85, y: 7.0, w: 4.0, h: 0.62, fontFace: SANS, fontSize: 16, bold: true, color: K.chalk, valign: 'middle', margin: 0, isTextBox: true });
    s.addText('Every name and number in these slides is made up.', { x: 0.6, y: 7.9, w: 6.3, h: 0.35, fontFace: SANS, fontSize: 11, color: K.chalkDim, margin: 0, isTextBox: true });
    s.addNotes('Close: one call to action, and the maker.');
  }

  await pres.writeFile({ fileName: OUT });
  console.log('wrote', OUT);
})();
