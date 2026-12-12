# Redacty

Privacy-first PDF redaction that runs entirely in your browser. Your file is never uploaded.

Most "redaction" tools draw a black rectangle on top of the text and leave the text underneath, where anyone can
copy it out. Redacty rebuilds every page as a picture with the boxes burned in, then checks the new file before you
download it.

> Status: feature-complete, in final testing before public launch. 253 unit tests and 116 browser tests pass.

![Redacty workspace: page thumbnails, a sample payslip with suggested redactions highlighted, and the Review list](docs/screenshots/1440-2-workspace.png)

## What it does

- **Open** any PDF up to 50 MB and 100 pages, including password-protected ones. Nothing is uploaded.
- **Word files** (.docx) open too: the browser lays them out and they become a PDF on the device (real text, tables, pictures, Hindi and other scripts). Fonts can differ from Word's. Comments, tracked changes and hidden text are left out.
- **Photos** (JPG, PNG, WebP, HEIC) open too: they become a PDF on the device, one page each, upright, with the photo's location and camera details left out. Pick several at once (front and back of a card) for one file.
- **Suggest** what to hide, for you to accept or ignore. Nothing is removed until you say so.
  - Indian IDs: PAN, Aadhaar (with checksum), passport, voter ID, driving licence, GSTIN (with checksum), ABHA,
    vehicle numbers
  - Money: card numbers (with checksum), bank, folio, policy and demat account numbers, DP and client IDs, UPI IDs,
    IBAN (with checksum), partly hidden IDs
  - Personal: names and dates of birth next to their labels; Indian names anywhere, from a bundled list of common
    names backed up by a tiny on-device name model (32 KB, trained only on public lists; see
    `scripts/name-model/train.py`); addresses next to their label, or with no label when they end in a real PIN
    code (India Post's list is bundled; see `scripts/address-data/build.py`); phone numbers, emails, US SSNs, other
    long numbers
  - Images: QR codes and barcodes (decoded so you can see what's inside), photos, and text inside images and scans (OCR,
    runs by itself after opening; "Missed something?" runs a deeper pass)
- **Edit**: draw, move, resize and delete boxes (mouse, touch, pen or keyboard), black out a page, turn pages,
  remove pages, undo and redo everything, page thumbnails.
- **Export** a new PDF made of images only, then **verify** it: opens correctly, right page count and sizes, no text
  layer, no metadata, no scripts, attachments, forms or links.
- **Send it**: share the redacted copy to WhatsApp, Gmail or email. Phones use their own share menu with the file
  attached; computers save the file and open the app.
- **Remember my boxes** (optional, off by default): keeps box positions on this device for 7 days. Never the PDF.
- **Try it without your own file**: the home page has a sample payslip and bank statement with invented details.
- The brand name and headline live in [`src/brand.ts`](src/brand.ts).

## Privacy, and how to check it yourself

- There is no server that receives files, no account and no analytics.
- A strict Content Security Policy (`connect-src 'self'`) makes the browser block any request to another site.
- Every helper (PDF engine, fonts, OCR, barcode reader) is served from Redacty's own site, never a CDN.
- Automated tests record every network request while fake sensitive PDFs are processed, and fail on any third-party
  request or upload. Another test turns the network off and redacts a file end to end.
- Check it yourself: open DevTools, Network tab, and redact a file. Or load the page, switch off Wi-Fi, and use it.

The in-app privacy page ("How privacy works") lists every claim with a way to verify it.

## How it works

```mermaid
flowchart LR
  F[Your PDF file] -->|File API, in memory| L[PDF.js: open and render]
  L --> T[Text and positions]
  L --> I[Page pictures]
  T --> D[Pattern rules + checksums]
  I --> Q[QR/barcode reader]
  I -->|automatically| O[OCR]
  D & Q & O --> S[Suggestions you review]
  S --> B[Boxes, stored as page fractions]
  B --> X[Export: render page to pixels, paint boxes, JPEG]
  X --> N[New PDF of images only]
  N --> V[Re-open and verify]
  V --> DL[Download]
```

More detail: [docs/architecture.md](docs/architecture.md).

## Limits, honestly

- Suggestions come from patterns. They can miss things (unusual names, unlabelled addresses, handwriting) and can
  flag harmless things. Always review every page.
- OCR can misread blurry text, small print and handwriting. It runs by itself on scans and pictures, and says so
  when it's done; check those pages yourself.
- The exported file has no selectable text (on purpose) and is usually larger than the original.

## Run it locally (Windows, macOS or Linux)

Requires Node.js 22.22.2 or newer (or 24.15+). Older 22.x releases fail to install some test tools.

```bash
npm install          # also copies PDF.js, OCR and barcode assets into public/
npm run dev          # open the URL it prints, e.g. http://localhost:5173
```

## Tests

```bash
npm test                         # unit + integration tests (Vitest)
npx playwright install chromium  # once
npm run test:e2e                 # builds, then runs browser tests (Playwright)
npm run fixtures                 # regenerate the synthetic test PDFs (fake data only)
python3 scripts/make-photo-fixtures.py  # photo fixtures (needs Pillow, pillow-heif)
python3 scripts/make-docx-fixture.py    # Word fixture (needs python-docx)
```

Manual end-to-end checklist: [docs/test-checklist.md](docs/test-checklist.md).

## Deploy

Any static host works: the build is plain files in `dist/`. Cloudflare Pages is recommended because it sends the
security headers from `dist/_headers`. Steps: [docs/deploy.md](docs/deploy.md).

## Docs

- [Product spec and threat model](docs/phase-1-spec.md)
- [Architecture](docs/architecture.md)
- [Build reports](docs/) (phases 2 to 7)
- [Case study](docs/case-study.md) and [launch kit](docs/launch-kit.md)
- [Testing on your phone](docs/phone-testing.md)
- [Review brief for outside reviewers](REVIEW-BRIEF.md)
- [UI redesign plan](docs/ui-redesign-plan.md) and [screenshots](docs/screenshots/) (`node scripts/screenshots.mjs` retakes them)

## License

MIT
