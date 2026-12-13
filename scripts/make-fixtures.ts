/**
 * Generates the synthetic PDF test suite in tests/fixtures/.
 * Run with:  npm run fixtures
 *
 * Every file is built from scratch with pdf-lib, so we know exactly what is
 * inside each one (text, positions, metadata, annotations...). That is what
 * lets automated tests make precise claims like "this string must not appear
 * in the output".
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import {
  PDFDocument,
  PDFName,
  PDFString,
  StandardFonts,
  degrees,
  rgb,
  type PDFFont,
  type PDFPage,
} from '@cantoo/pdf-lib';
import { FAKE, FIXTURE_PASSWORD } from './fixture-values.ts';
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures');
mkdirSync(OUT, { recursive: true });

const A4: [number, number] = [595.28, 841.89];
const LETTER: [number, number] = [612, 792];
const A3_LANDSCAPE: [number, number] = [1190.55, 841.89];
const RECEIPT: [number, number] = [226.77, 566.93]; // 80 x 200 mm

// Fixed dates so the generated files are identical on every run.
const FIXED_DATE = new Date('2026-01-01T00:00:00Z');

async function newDoc() {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  return { doc, font, bold };
}

async function save(doc: PDFDocument, name: string) {
  const bytes = await doc.save({ useObjectStreams: false });
  writeFileSync(join(OUT, name), bytes);
  console.log(`  ${name.padEnd(30)} ${(bytes.length / 1024).toFixed(1)} KB`);
}

function heading(page: PDFPage, text: string, bold: PDFFont) {
  page.drawText(text, { x: 50, y: page.getHeight() - 70, size: 20, font: bold });
}

/** Verhoeff check digit (used by Aadhaar) so the fake number is well-formed. */
function verhoeffCheckDigit(digits: string): string {
  const d = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
    [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
    [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
    [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
  ];
  const p = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
    [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
    [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
  ];
  const inv = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];
  let c = 0;
  const rev = digits.split('').reverse();
  for (let i = 0; i < rev.length; i++) c = d[c][p[(i + 1) % 8][Number(rev[i])]];
  return String(inv[c]);
}
const aadhaarBase = FAKE.aadhaar.replace(/\s/g, '').slice(0, 11);
const aadhaarDigits = aadhaarBase + verhoeffCheckDigit(aadhaarBase);
const AADHAAR = `${aadhaarDigits.slice(0, 4)} ${aadhaarDigits.slice(4, 8)} ${aadhaarDigits.slice(8)}`;

/** Minimal greyscale PNG encoder, so the "scanned" fixture needs no image library. */
function makePng(width: number, height: number, pixel: (x: number, y: number) => number): Uint8Array {
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width + 1)] = 0;
    for (let x = 0; x < width; x++) raw[y * (width + 1) + 1 + x] = pixel(x, y);
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // greyscale
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function piiLines(): string[] {
  return [
    `Employee name: ${FAKE.name}`,
    `Email: ${FAKE.email}`,
    `PAN: ${FAKE.pan}`,
    `Aadhaar: ${AADHAAR}`,
    `Mobile: ${FAKE.phoneIndia}`,
    `Card on file: ${FAKE.creditCard}`,
    `US SSN: ${FAKE.ssnUs}`,
    `Annual CTC: ${FAKE.salary}`,
    '',
    'Decoys (should not be treated as valid):',
    `Reference no: ${FAKE.creditCardBadLuhn}`,
    `Order id: ${FAKE.aadhaarStartsWith1}`,
  ];
}

/** Lines used by fixture 17 (exported for the tests). Wide letters before the IDs on purpose. */
export const OTHER_FONT_LINES = [
  `Mmmm Wwww Permanent Account Number: ${FAKE.pan}`,
  `iiii llll Aadhaar: AADHAAR_PLACEHOLDER`,
  `WWWW MMMM mail me at ${FAKE.email} please`,
];

async function main() {
  console.log(`Writing fixtures to ${OUT}`);

  // 1. One page of plain text
  {
    const { doc, font, bold } = await newDoc();
    const page = doc.addPage(A4);
    heading(page, 'Redacty test: one page', bold);
    page.drawText('The quick brown fox jumps over the lazy dog.', { x: 50, y: 720, size: 12, font });
    await save(doc, '01-one-page-text.pdf');
  }

  // 2. Multi-page
  {
    const { doc, bold } = await newDoc();
    for (let i = 1; i <= 5; i++) {
      const page = doc.addPage(A4);
      heading(page, `Page ${i} of 5`, bold);
      page.drawText(String(i), { x: 240, y: 380, size: 160, font: bold, color: rgb(0.85, 0.85, 0.85) });
    }
    await save(doc, '02-multi-page.pdf');
  }

  // 3. Rotated pages. Each says "TOP" at the top of the page as stored; the
  //    /Rotate value tells viewers to turn the page when displaying it.
  {
    const { doc, bold } = await newDoc();
    for (const r of [0, 90, 180, 270]) {
      const page = doc.addPage(A4);
      page.setRotation(degrees(r));
      page.drawText(`TOP (stored), /Rotate ${r}`, { x: 50, y: A4[1] - 60, size: 18, font: bold });
      page.drawRectangle({ x: 40, y: A4[1] - 80, width: 120, height: 8, color: rgb(0.8, 0.1, 0.1) });
    }
    await save(doc, '03-rotated-pages.pdf');
  }

  // 4. Different page sizes in one document
  {
    const { doc, bold, font } = await newDoc();
    for (const [label, size] of [['A4 portrait', A4], ['US Letter', LETTER], ['A3 landscape', A3_LANDSCAPE], ['Receipt 80x200mm', RECEIPT]] as const) {
      const page = doc.addPage([...size]);
      page.drawText(label, { x: 20, y: page.getHeight() - 40, size: 16, font: bold });
      page.drawText(`${size[0]} x ${size[1]} pt`, { x: 20, y: page.getHeight() - 60, size: 10, font });
    }
    await save(doc, '04-mixed-page-sizes.pdf');
  }

  // 5. Fake PII, one identifier per line
  {
    const { doc, font, bold } = await newDoc();
    const page = doc.addPage(A4);
    heading(page, 'Synthetic payslip (fake data)', bold);
    piiLines().forEach((line, i) => page.drawText(line, { x: 50, y: 720 - i * 22, size: 12, font }));
    await save(doc, '05-fake-pii.pdf');
  }

  // 6. Identifiers split across several text items (as many real PDFs do)
  {
    const { doc, font, bold } = await newDoc();
    const page = doc.addPage(A4);
    heading(page, 'Split identifiers (fake data)', bold);
    let x = 50;
    page.drawText('PAN:', { x, y: 700, size: 12, font });
    for (const part of [FAKE.pan.slice(0, 5), FAKE.pan.slice(5, 9), FAKE.pan.slice(9)]) {
      x = x === 50 ? 85 : x;
      page.drawText(part, { x, y: 700, size: 12, font });
      x += font.widthOfTextAtSize(part, 12);
    }
    x = 120;
    page.drawText('Aadhaar:', { x: 50, y: 670, size: 12, font });
    for (const part of AADHAAR.split(' ')) {
      page.drawText(part, { x, y: 670, size: 12, font });
      x += font.widthOfTextAtSize(part + ' ', 12);
    }
    // Email broken across two lines
    page.drawText('Email: asha.testuser@', { x: 50, y: 640, size: 12, font });
    page.drawText('example.com', { x: 50, y: 624, size: 12, font });
    await save(doc, '06-split-identifiers.pdf');
  }

  // 7. "Scanned" page: an image of text-like marks, with no text layer at all
  {
    const { doc } = await newDoc();
    const w = 600;
    const h = 840;
    const png = makePng(w, h, (px, py) => {
      const inLine = py > 100 && py % 40 < 14 && py < 700;
      const inWord = px > 60 && px < 540 && (px >> 4) % 5 !== 0;
      return inLine && inWord ? 40 : 245;
    });
    const img = await doc.embedPng(png);
    const page = doc.addPage(A4);
    page.drawImage(img, { x: 0, y: 0, width: A4[0], height: A4[1] });
    await save(doc, '07-scanned-image-only.pdf');
  }

  // 8. Annotations (a sticky note and a link) plus a JavaScript open action
  {
    const { doc, font, bold } = await newDoc();
    const page = doc.addPage(A4);
    heading(page, 'Annotations and active content', bold);
    page.drawText(`PAN: ${FAKE.pan}`, { x: 50, y: 700, size: 12, font });
    const ctx = doc.context;
    const note = ctx.obj({
      Type: 'Annot',
      Subtype: 'Text',
      Rect: [300, 690, 320, 710],
      Contents: PDFString.of(`Reviewer note: Aadhaar ${AADHAAR}`),
      T: PDFString.of('Reviewer'),
    });
    const link = ctx.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [50, 650, 250, 665],
      Border: [0, 0, 0],
      A: { S: 'URI', URI: PDFString.of('https://example.com/tracking') },
    });
    page.drawText('Link to example.com', { x: 50, y: 653, size: 12, font, color: rgb(0, 0, 0.8) });
    page.node.set(PDFName.of('Annots'), ctx.obj([ctx.register(note), ctx.register(link)]));
    const js = ctx.obj({ S: 'JavaScript', JS: PDFString.of("app.alert('fixture javascript');") });
    doc.catalog.set(PDFName.of('OpenAction'), ctx.register(js));
    await save(doc, '08-annotations-and-javascript.pdf');
  }

  // 9. Interactive form fields holding sensitive values
  {
    const { doc, font, bold } = await newDoc();
    const page = doc.addPage(A4);
    heading(page, 'Form fields (fake data)', bold);
    const form = doc.getForm();
    page.drawText('PAN', { x: 50, y: 705, size: 12, font });
    const pan = form.createTextField('pan');
    pan.setText(FAKE.pan);
    pan.addToPage(page, { x: 150, y: 695, width: 200, height: 24 });
    page.drawText('Email', { x: 50, y: 665, size: 12, font });
    const email = form.createTextField('email');
    email.setText(FAKE.email);
    email.addToPage(page, { x: 150, y: 655, width: 250, height: 24 });
    page.drawText('I agree', { x: 50, y: 625, size: 12, font });
    const agree = form.createCheckBox('agree');
    agree.check();
    agree.addToPage(page, { x: 150, y: 620, width: 16, height: 16 });
    await save(doc, '09-form-fields.pdf');
  }

  // 10. Rich metadata: Info dictionary, XMP, and an attached file
  {
    const { doc, font, bold } = await newDoc();
    const page = doc.addPage(A4);
    heading(page, 'Metadata and attachments', bold);
    page.drawText('This page looks harmless. The secrets are in the metadata.', { x: 50, y: 700, size: 12, font });
    doc.setTitle(`Payslip for ${FAKE.name}`);
    doc.setAuthor(FAKE.name);
    doc.setSubject(`PAN ${FAKE.pan}`);
    doc.setKeywords(['salary', FAKE.email]);
    doc.setCreator('Fixture HR System 9.1');
    doc.setProducer('Fixture PDF Producer');
    doc.setCreationDate(FIXED_DATE);
    doc.setModificationDate(FIXED_DATE);
    const xmp = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:creator><rdf:Seq><rdf:li>${FAKE.name}</rdf:li></rdf:Seq></dc:creator>
<dc:description><rdf:Alt><rdf:li xml:lang="x-default">Contact ${FAKE.email}</rdf:li></rdf:Alt></dc:description>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`;
    const stream = doc.context.stream(xmp, { Type: 'Metadata', Subtype: 'XML' });
    doc.catalog.set(PDFName.of('Metadata'), doc.context.register(stream));
    await doc.attach(new TextEncoder().encode(`Bank account for ${FAKE.name}: 000123456789`), 'bank-details.txt', {
      mimeType: 'text/plain',
      description: 'Attached bank details',
      creationDate: FIXED_DATE,
      modificationDate: FIXED_DATE,
    });
    await save(doc, '10-metadata-and-attachment.pdf');
  }

  // 11. Password-protected
  {
    const { doc, font, bold } = await newDoc();
    const page = doc.addPage(A4);
    heading(page, 'Password-protected (fake data)', bold);
    page.drawText(`PAN: ${FAKE.pan}`, { x: 50, y: 700, size: 12, font });
    doc.encrypt({ userPassword: FIXTURE_PASSWORD, ownerPassword: `${FIXTURE_PASSWORD}-owner` });
    await save(doc, '11-password-protected.pdf');
  }

  // 12. Large documents: exactly at the page limit, and one over it
  for (const [count, name] of [[100, '12-large-100-pages.pdf'], [101, '13-too-many-pages-101.pdf']] as const) {
    const { doc, font, bold } = await newDoc();
    for (let i = 1; i <= count; i++) {
      const page = doc.addPage(A4);
      heading(page, `Large document, page ${i} of ${count}`, bold);
      for (let l = 0; l < 30; l++) {
        page.drawText(`Line ${l + 1}: Lorem ipsum dolor sit amet, consectetur adipiscing elit.`, {
          x: 50,
          y: 720 - l * 20,
          size: 10,
          font,
        });
      }
    }
    await save(doc, name);
  }

  // 17. Other fonts and sizes: checks that detection boxes still cover the
  //     identifier when the font isn't Helvetica (letter widths differ).
  {
    const doc = await PDFDocument.create({ updateMetadata: false });
    const page = doc.addPage(A4);
    const fonts = [
      [StandardFonts.TimesRoman, 11],
      [StandardFonts.Courier, 10],
      [StandardFonts.HelveticaBold, 14],
      [StandardFonts.TimesRomanBold, 16],
    ] as const;
    let y = 760;
    for (const [name, size] of fonts) {
      const font = await doc.embedFont(name);
      for (const line of OTHER_FONT_LINES) {
        page.drawText(line.replace('AADHAAR_PLACEHOLDER', AADHAAR), { x: 60, y, size, font });
        y -= size * 1.8;
      }
    }
    await save(doc, '17-other-fonts.pdf');
  }

  // 18. Scanned payslip: the fake-PII page as a picture (real letter shapes,
  //     no text layer). For OCR tests.
  // 19. Mixed page, like an e-PAN: real text on top, and a PHOTO of a fake ID
  //     card below with a PAN, name and date of birth inside the image.
  {
    const assets = join(dirname(fileURLToPath(import.meta.url)), 'assets');
    const scan = await PDFDocument.create({ updateMetadata: false });
    const scanImg = await scan.embedPng(readFileSync(join(assets, 'scanned-payslip.png')));
    scan.addPage(A4).drawImage(scanImg, { x: 0, y: 0, width: A4[0], height: A4[1] });
    await save(scan, '18-scanned-payslip.pdf');

    const { doc, font, bold } = await newDoc();
    const page = doc.addPage(A4);
    heading(page, 'e-PAN style document (fake data)', bold);
    page.drawText(`PAN: ${FAKE.pan}`, { x: 50, y: 720, size: 12, font });
    page.drawText('The card below is an image. Its text is not selectable.', { x: 50, y: 700, size: 10, font });
    const card = await doc.embedPng(readFileSync(join(assets, 'fake-id-card.png')));
    page.drawImage(card, { x: 50, y: 300, width: 495, height: 307 });
    await save(doc, '19-mixed-text-and-card-image.pdf');
  }

  // 20. Codes and photos: a QR code holding fake personal details, a Code 128
  //     barcode, and a small photo, on a normal page; then the same QR code
  //     on a page stored with /Rotate 90 (tests the rotation maths).
  {
    const nm = join(dirname(fileURLToPath(import.meta.url)), '..', 'node_modules');
    prepareZXingModule({
      overrides: { wasmBinary: readFileSync(join(nm, 'zxing-wasm', 'dist', 'writer', 'zxing_writer.wasm')).buffer as ArrayBuffer },
    });
    const png = async (text: string, format: 'QRCode' | 'Code128') => {
      const out = await writeBarcode(text, { format, scale: 4 });
      if (!out.image) throw new Error(`Could not make ${format}: ${out.error}`);
      return new Uint8Array(await out.image.arrayBuffer());
    };
    const qrBytes = await png(`${FAKE.name}|${FAKE.pan}|14/08/1995`, 'QRCode');
    const barBytes = await png('INV-2026-000123', 'Code128');
    const assets = join(dirname(fileURLToPath(import.meta.url)), 'assets');

    const { doc, font, bold } = await newDoc();
    const page = doc.addPage(A4);
    heading(page, 'Codes and photos (fake data)', bold);
    page.drawText('A QR code, a barcode and a photo are drawn below as images.', { x: 50, y: 720, size: 11, font });
    const qr = await doc.embedPng(qrBytes);
    page.drawImage(qr, { x: 60, y: 480, width: 160, height: 160 });
    const bar = await doc.embedPng(barBytes);
    page.drawImage(bar, { x: 300, y: 540, width: 240, height: 80 });
    const photo = await doc.embedPng(readFileSync(join(assets, 'fake-id-card.png')));
    page.drawImage(photo, { x: 60, y: 150, width: 240, height: 149 });

    const turned = doc.addPage(A4);
    turned.setRotation(degrees(90));
    turned.drawText('Rotated page with a QR code (fake data).', { x: 50, y: 790, size: 12, font });
    turned.drawImage(qr, { x: 100, y: 300, width: 160, height: 160 });
    await save(doc, '20-codes-and-photos.pdf');
  }

  // 21. Investment statement (like a CAS): demat DP and client IDs, a
  //     partly hidden PAN, folio, bank account, GSTIN, UPI, address.
  {
    const { doc, font, bold } = await newDoc();
    const page = doc.addPage(A4);
    heading(page, 'Consolidated Account Statement (fake data)', bold);
    const lines = [
      `Your Demat Account and Mutual Fund Folios in the Single Name of ${FAKE.name.toUpperCase()}. [ABXXXXXX4Q]`,
      'Account Type            Account Details',
      'NSDL Demat Account      EXAMPLE SECURITIES LIMITED',
      '                        DP ID:IN300000 Client ID:12345678',
      'CDSL Demat Account      SAMPLE BROKING LIMITED',
      '                        DP ID:12000000 Client ID:87654321',
      'Mutual Fund Folios      Folio No: 1234567/89',
      'Bank A/c No. 50100123456789   IFSC EXMP0001234',
      'GSTIN: 27ABCPT1234Q1Z9',
      'UPI: asha.testuser@okexample',
      'Address: 12, Example Road, Pune 411001',
      'Statement period 01-Nov-2026 to 30-Nov-2026. Ref 9876501234567',
    ];
    let y = 720;
    for (const line of lines) {
      page.drawText(line, { x: 50, y, size: 10, font });
      y -= 20;
    }
    await save(doc, '21-investment-statement.pdf');
  }

  // 22. Hidden-text tricks: secrets a viewer doesn't show but a copy/paste or
  //     a text extractor would find. The export must remove every one, even
  //     though the user never drew a box over them (they can't see them).
  {
    const { doc, font, bold } = await newDoc();
    const page = doc.addPage(A4);
    heading(page, 'Hidden text tricks (fake data)', bold);
    page.drawText('This page looks almost empty. It is not.', { x: 50, y: 720, size: 12, font });
    // a) White text on a white page.
    page.drawText(`HIDDEN-WHITE ${FAKE.pan}`, { x: 50, y: 600, size: 12, font, color: rgb(1, 1, 1) });
    // b) Text covered by a black rectangle (the classic failed redaction).
    page.drawText(`HIDDEN-UNDER-BOX ${FAKE.aadhaar}`, { x: 50, y: 560, size: 12, font });
    page.drawRectangle({ x: 45, y: 552, width: 260, height: 22, color: rgb(0, 0, 0) });
    // c) Text with rendering mode 3 (invisible), as OCR layers use.
    const fontKey = page.node.newFontDictionary(font.name, font.ref);
    const raw = doc.context.flateStream(`BT /${fontKey.asString().slice(1)} 12 Tf 3 Tr 50 520 Td (HIDDEN-INVISIBLE ${FAKE.email}) Tj ET`);
    page.node.addContentStream(doc.context.register(raw));
    // d) Text placed outside the visible page (CropBox).
    page.drawText(`HIDDEN-OFFPAGE ${FAKE.phoneIndia}`, { x: 50, y: 900, size: 12, font });
    // e) Tiny 0.5 pt text.
    page.drawText(`HIDDEN-TINY ${FAKE.creditCard}`, { x: 50, y: 480, size: 0.5, font });
    // f) An orphan object nobody points to (like an old revision left by an incremental save).
    doc.context.register(doc.context.obj({ Leftover: PDFString.of(`HIDDEN-ORPHAN ${FAKE.ssnUs}`) }));
    // g) Custom document info entry.
    (doc as unknown as { getInfoDict(): { set(k: PDFName, v: PDFString): void } }).getInfoDict().set(PDFName.of('Secret'), PDFString.of(`HIDDEN-INFO ${FAKE.name}`));
    await save(doc, '22-hidden-text-tricks.pdf');
  }

  // 23. Photocopied ID card on a scanned page: greyscale, patterned
  //     background, noise, blur, small on the page, bilingual labels.
  //     Built by scripts/make-photocopied-card.py. For OCR robustness tests.
  {
    const assets = join(dirname(fileURLToPath(import.meta.url)), 'assets');
    const doc = await PDFDocument.create({ updateMetadata: false });
    const img = await doc.embedPng(readFileSync(join(assets, 'photocopied-id-card-page.png')));
    doc.addPage(A4).drawImage(img, { x: 0, y: 0, width: A4[0], height: A4[1] });
    await save(doc, '23-photocopied-id-card.pdf');
  }

  // 24. Tilted scan: the scanned payslip from 18, placed on the page turned
  //     4 degrees, like a sheet that went into the scanner crooked. For the
  //     straightening step before OCR.
  {
    const assets = join(dirname(fileURLToPath(import.meta.url)), 'assets');
    const doc = await PDFDocument.create({ updateMetadata: false });
    const img = await doc.embedPng(readFileSync(join(assets, 'scanned-payslip.png')));
    const w = A4[0] * 0.85;
    const h = A4[1] * 0.85;
    doc.addPage(A4).drawImage(img, { x: 15, y: 50, width: w, height: h, rotate: degrees(-4) });
    await save(doc, '24-tilted-scan.pdf');
  }

  // 29. Courier note: an address with no "Address" label, over three lines,
  //     found by its PIN code. The street and person are made up; 411038 is
  //     Kothrud, Pune in India Post's public list. Two other six-digit
  //     numbers are real PIN codes too but are an order and a batch number,
  //     and must not be flagged.
  {
    const { doc, font, bold } = await newDoc();
    const page = doc.addPage(A4);
    heading(page, 'Example Couriers consignment note (fake data)', bold);
    const lines = [
      'Date: 4 December 2026',
      'Order no 560034',
      'To,',
      FAKE.name,
      'Flat 12, Example Residency,',
      'Lane 4, Kothrud,',
      'Pune, Maharashtra 411038',
      'Batch 411001 cleared checks on 3 December.',
    ];
    let y = 720;
    for (const line of lines) {
      page.drawText(line, { x: 50, y, size: 11, font });
      y -= 18;
    }
    await save(doc, '29-courier-note.pdf');
  }

  // 30. Demat account summary: a coloured table of labels with values under
  //     them, laid over a picture (the coloured panel), as account statements
  //     are. The text check and the picture reader both see these values; each
  //     must be suggested once, and "NOT REGISTERED" must not be suggested.
  {
    const { doc, font, bold } = await newDoc();
    const page = doc.addPage(A4);
    const panel = await doc.embedPng(makePng(40, 12, () => 236));
    page.drawRectangle({ x: 30, y: 760, width: 535, height: 26, color: rgb(0.89, 0.64, 0.24) });
    page.drawText('EXAMPLE DEMAT ACCOUNT (fake data)', { x: 38, y: 768, size: 13, font: bold, color: rgb(1, 1, 1) });
    page.drawImage(panel, { x: 30, y: 640, width: 535, height: 120 });
    const cells: [string[], string[]][] = [
      [['SOLE HOLDER'], [FAKE.name]],
      [['DATE OF BIRTH', '(DD/MM/YYYY)'], ['24/04/1999']],
      [['REGISTERED EMAIL'], [FAKE.email]],
      [['AADHAAR NUMBER'], ['Not Registered']],
      [['REGISTERED MOBILE'], ['9876543210']],
      [['DEMAT ACCOUNT WITH', 'EXAMPLE SECURITIES LIMITED'], ['IN300999']],
      [['CLIENT ID'], ['10234567']],
      [['NOMINEE'], ['NOT REGISTERED']],
      [['LINKED BANK ACCOUNT', 'STATE BANK OF INDIA (IFSC:'], ['SBIN0001234)']],
      [['BANK ACCOUNT NUMBER'], ['30123456789']],
    ];
    cells.forEach(([label, value], i) => {
      const x = 38 + (i % 5) * 106;
      let y = i < 5 ? 740 : 690;
      for (const l of label) {
        page.drawText(l, { x, y, size: 7, font });
        y -= 9;
      }
      for (const v of value) {
        page.drawText(v, { x, y, size: 7, font });
        y -= 9;
      }
    });
    await save(doc, '30-demat-summary.pdf');
  }

  // 14. Invalid inputs
  writeFileSync(join(OUT, '14-not-a-pdf.pdf'), 'This is a plain text file pretending to be a PDF.\n');
  writeFileSync(join(OUT, '15-corrupt.pdf'), '%PDF-1.7\n' + 'garbage '.repeat(200));
  writeFileSync(join(OUT, '16-empty.pdf'), '');
  console.log('  14-not-a-pdf.pdf, 15-corrupt.pdf, 16-empty.pdf');
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()!)) await main();
