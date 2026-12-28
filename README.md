<p align="center">
  <a href="https://redacty.tejaspande1195.workers.dev/">
    <img src="docs/assets/banner.png" alt="Redacty: share what's needed, nothing more. Redact PDFs, Word files and photos in your browser." width="100%">
  </a>
</p>

<p align="center">
  <a href="https://redacty.tejaspande1195.workers.dev/"><b>Try it live</b></a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#engineering-highlights">Engineering</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="docs/case-study.md">Case study</a>
</p>

<p align="center">
  <a href="https://github.com/firebird1195/redacty/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/firebird1195/redacty/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="455 unit, 176 browser and 60 phone tests" src="https://img.shields.io/badge/tests-455%20unit%20%2B%20176%20browser%20%2B%2060%20phone-1f6b66">
  <img alt="Uploads: zero" src="https://img.shields.io/badge/uploads-zero-1f6b66">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

**Redacty hides the private parts of a document before you share it, and it never uploads your file.** It spots
PAN, Aadhaar, bank details, names, addresses, QR codes and more. You decide what to black out. Then it rebuilds every
page as an image and checks its own work before you can download anything.

<p align="center">
  <img src="docs/assets/demo.gif" alt="Opening the sample payslip, redacting the suggested details, the Export screen, and the six-check verification report" width="860">
</p>

## Why this exists

Most "redacted" PDFs aren't. Someone draws a black box over an account number, saves, and sends it. The number is
still in the file. Select, copy, paste, and it's back. This has leaked court filings and government documents for
years.

The other common fix is worse. Free online tools redact by uploading your file to their server. So to protect your
most sensitive document, you hand it to a stranger.

Redacty does neither. Here's the same payslip, hidden two ways:

<p align="center">
  <img src="docs/assets/black-box-vs-redacty.png" alt="Left: black boxes drawn in a PDF editor, and pdftotext still prints the name, PAN, Aadhaar, mobile and email. Right: Redacty's export, where pdftotext finds no text at all." width="100%">
</p>

## What it does

| | |
| --- | --- |
| **Opens** | PDFs up to 50 MB and 100 pages (password-protected too), Word files (.docx), and photos (JPG, PNG, WebP, HEIC). One, or up to 100 together, and you can add more at any time. All converted on your device. |
| **Suggests** | Indian IDs with checksums (PAN, Aadhaar, GSTIN, passport, voter ID, driving licence, ABHA, vehicle numbers), international IDs (US SSN, ITIN and EIN, UK National Insurance, NHS numbers, Canadian SIN, Medicare MBI), money details (cards, IBAN, US routing and UK sort codes, bank, demat, policy and folio numbers, UPI IDs), person names (Indian and global name lists), company names, medical record numbers, dates of birth, Indian, US and UK addresses, Indian and international phones, emails, QR codes and barcodes (decoded so you see what's inside), photos, and text inside scans via on-device OCR. |
| **Lets you decide** | Nothing is blacked out until you tap it. Draw, move and resize boxes with mouse, touch, pen or keyboard. Black out or remove pages. Undo everything. |
| **Finds a word everywhere** | Type a name or a number, see every place it appears, and redact them all at once. |
| **Learns the layout** | Redact one payslip and the same spots are suggested in every similar file. Redact them all in one press, undo it in one press, and save the layout for next month. |
| **Exports safely** | Every page becomes a flat image with the boxes burned in. No text layer, no metadata, no hidden content. Photos come back as photos (JPG or PNG) without their location or camera details, or as PDFs. |
| **Joins files** | Photos, PDFs and Word files go into one PDF, in the order you drag them: with a live preview. Or each comes back on its own. |
| **Fits what you need** | Nine page sizes with their dimensions, or your own. Four quality levels with their exact DPI and pixels. One to nine pages on a sheet, margins, a page range, greyscale. A password for the finished PDF (AES-256), if you want one. |
| **Proves it** | Re-opens the new file and checks it (six checks for a PDF, five for a photo, and one more for a password). If any check fails, you don't get a file. You get the reason. |
| **Downloads together** | A few files come separately, more come as one zip, or save them straight into a folder. |
| **Shares** | Straight to WhatsApp, Gmail or email from your phone's share menu. |

Want to try it without your own documents? The home page has a sample payslip and bank statement full of made-up
details.

### On a computer

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/many-files.png" alt="Six payslips open side by side, all redacted in one press, with a button to undo it for all of them"></td>
    <td width="50%"><img src="docs/screenshots/export.png" alt="The Export screen: six files going into one PDF, with a list of page sizes and their dimensions"></td>
  </tr>
  <tr>
    <td align="center"><b>Redact one, then all of them.</b> One press undoes it.</td>
    <td align="center"><b>One Export screen.</b> See the pages before you make the file.</td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/verification-report.png" alt="The verification report: six of six checks passed next to a preview of the redacted payslip" width="860">
  <br><b>Nothing downloads until the new file passes.</b>
</p>

### On a phone

Scroll for pages. Tap for files. Every open file sits in a strip above the tools, so nothing is hidden behind a menu.

<table>
  <tr>
    <td width="25%"><img src="docs/screenshots/phone-editor.png" alt="The editor on a phone with suggestions highlighted"></td>
    <td width="25%"><img src="docs/screenshots/phone-review.png" alt="Reviewing suggestions one at a time on a phone"></td>
    <td width="25%"><img src="docs/screenshots/phone-files.png" alt="Four open files in a strip above the tools, and a card for the next file under the page"></td>
    <td width="25%"><img src="docs/screenshots/phone-export.png" alt="The Export screen on a phone, with a switch between all four files and only the open one"></td>
  </tr>
  <tr>
    <td align="center">Spot</td>
    <td align="center">Decide</td>
    <td align="center">Switch files</td>
    <td align="center">Export</td>
  </tr>
</table>

## How it works

```mermaid
flowchart LR
  F[Your file] -->|File API, in memory| L[PDF.js in a worker]
  L --> T[Text + positions]
  L --> I[Page images]
  T --> D[Pattern rules + checksums]
  I --> Q[QR / barcode reader]
  I --> O[OCR, on device]
  D & Q & O --> S[Suggestions you review]
  S --> B[Boxes, stored as page fractions]
  B --> X[Render page to pixels, burn boxes, JPEG]
  X --> N[Brand-new PDF of images only]
  N --> V[Re-open and run 6 checks]
  V --> DL[Download]
```

There is no backend. The whole app is static files. Your document lives in the browser tab's memory and is gone when
you close it.

## Engineering highlights

The interesting problems, and how they were solved. Each links to the code.

- **Redaction you can't undo.** Export never copies the original PDF. It renders each page to a canvas, paints the
  boxes, and builds a [brand-new document](src/export/build.ts) from the images. Text, fonts, metadata, annotations,
  forms, scripts and attachments have nothing to ride along on.
- **The app checks its own work.** After building the file, it [re-opens the output like a stranger would](src/export/verify.ts)
  and checks six things: it opens, page count, page sizes, zero text, no document details, no hidden content. It
  decodes escaped PDF names (`/J#53` is `/JS`) so nothing can hide behind them. A failed check blocks the download.
- **No half-covered pixels.** Boxes are [rounded outward to whole pixels plus a margin](src/export/burn.ts), then every
  box pixel is read back to confirm it's black. Anti-aliased edges can't leak a faint digit.
- **Boxes can't drift.** Boxes are stored as fractions of the unrotated page, and every conversion between screen,
  PDF points, OCR pixels and export pixels lives in [one unit-tested file](src/geometry/coords.ts). Zoom, rotation and
  phone orientation can't shift a box off its target.
- **Fewer false alarms.** IDs are checked, not just pattern-matched: [Verhoeff for Aadhaar, Luhn for cards, mod-97 for
  IBAN, GSTIN's own checksum](src/detect/validators.ts). The [rules](src/detect/rules.ts) also fix what OCR typically
  garbles, like `O` read for `0` inside an IFSC code.
- **A 32 KB name model.** Indian names don't follow a pattern. A [tiny logistic-regression model](src/detect/nameModel.ts),
  [trained only on public name lists](scripts/name-model/train.py), backs up a bundled name list. It ships as numbers,
  runs offline, and adds nothing noticeable to load time.
- **Privacy enforced by the browser, not by a promise.** A strict [Content Security Policy](vite.config.ts)
  (`connect-src 'self'`) makes the browser itself block requests to any other site. Every dependency (PDF.js,
  the image reader's networks and runtime, zxing) is self-hosted, never pulled from a CDN.
- **Privacy proved by tests.** [Browser tests](tests/e2e/privacy.spec.ts) record every network request while fake
  sensitive PDFs are processed and fail on any third-party call. Another test cuts the network and redacts a file end
  to end. A [hostile fixture](tests/e2e/security.spec.ts) plants seven kinds of hidden text (white, invisible,
  off-page, tiny, under a box, orphaned, in metadata) and checks none survives, using a second PDF engine (poppler).
- **Measured detection.** A [scorecard](tests/unit/scorecard.test.ts) runs the detector over a synthetic corpus of
  Indian documents with planted details and decoys. Current baseline: 98% recall, 100% precision. CI fails if it
  gets worse.
- **Hindi, on the device.** A [third small network](src/ocr/doctr/pipeline.ts) re-reads the words the main image reader
  can't make out, and a [64 KB model](src/detect/hindiNames.ts) finds names in Hindi. It is
  [trained on Naamapadam](scripts/name-model/train_hindi.py), a public-domain set of news sentences, never on anyone's
  files. A name found in one script is [looked for in the other](src/detect/crossScript.ts), so "त्रिलोक सिंह" also finds
  "Trilok Singh".
- **Same spots, next file.** [Saved Layouts](src/layouts/learn.ts) ties each box to the words beside it, so it finds the
  field even when rows shift or a name is longer. No training, nothing uploaded. On 20 made-up payslips in three layouts,
  hiding one of each covered [every private detail in the rest](tests/unit/layoutScorecard.test.ts).
- **Built for cheap phones.** Export runs one page at a time inside a [memory budget](src/export/exportPipeline.ts)
  sized to the device, and stays under iOS Safari's silent canvas limit. Heavy parts (editor, OCR, PDF writer) load
  lazily, so the start screen is about 105 KB of code, gzipped.

More detail, including the threat model: [architecture](docs/architecture.md) and [spec](docs/phase-1-spec.md).
New to the code? Start with the [code tour](docs/code-tour.md).

## Tech stack

| Area | Tools |
| --- | --- |
| App | React 19, TypeScript (strict), Vite, Tailwind CSS 4 |
| PDF | PDF.js (read and render), pdf-lib (write), docx-preview (Word) |
| Detection | Hand-written rules and checksums, docTR networks and a PaddleOCR Hindi reader on ONNX Runtime Web (OCR, Tesseract.js as fallback), zxing-wasm (QR and barcodes), two small custom name models |
| Testing | Vitest + jsdom, Playwright, axe-core (accessibility), poppler (independent PDF check) |
| Delivery | GitHub Actions CI, Cloudflare Workers (static files only) |

## Project structure

```text
src/
  pdf/        open, validate and render files; Word and photo conversion
  detect/     rules, checksums, name model, address and PIN data, OCR and barcode scans
  ocr/        image reader (docTR and a Hindi reader in a worker, Tesseract fallback), deskewing tilted scans
  geometry/   every coordinate conversion, in one place
  batch/      many files at once: background reading, redact all, download all
  layouts/    Saved Layouts: learn where boxes go, find the same spots again
  export/     burn boxes, build the new PDF, verify it
  state/      reducers with undo, taking turns in the background
  ui/         React components
tests/
  unit/       Vitest: rules, checksums, geometry, export, reducers, scorecard
  e2e/        Playwright: privacy, security, editing, mobile, accessibility
  phones/     the phone journey in Safari's, Chrome's and Firefox's engines
  fixtures/   32 synthetic documents, all fake data
scripts/      asset copying, fixture generators, name-model training, the pictures on this page
docs/         architecture, spec, reports, review history, screenshots
```

## Run it locally

You need Node.js 22.22.2+ or 24.15+.

```bash
git clone https://github.com/firebird1195/redacty.git
cd redacty
npm install      # also copies the PDF.js, OCR and barcode files into public/
npm run dev      # open the URL it prints
```

## Tests

```bash
npm test                          # 455 unit and integration tests (Vitest)
npx playwright install chromium   # once
npm run test:e2e                  # builds, then runs 176 browser tests (Playwright)
npm run test:phones               # 60 phone runs in Safari's, Chrome's and Firefox's engines
npm run score                     # detection scorecard
```

CI runs lint, type checks, all three suites and the scorecard on every push. A manual end-to-end checklist lives in
[docs/test-checklist.md](docs/test-checklist.md).

## Deploy

The build is plain files in `dist/`, so any static host works. Cloudflare is recommended because it serves the
security headers from `dist/_headers`. Steps: [docs/deploy.md](docs/deploy.md).

## Limits, honestly

- Suggestions come from patterns. They miss things (unusual names, handwriting) and sometimes flag harmless things.
  Review every page.
- OCR misreads blurry text and small print. It reads Latin letters, digits and Hindi, not other scripts. Browsers too
  old for the main reader (iOS 16.3 and older) get one without Hindi.
  The app tells you when it read a page from an image, so check those pages yourself.
- The image reader is about 27 MB the first time it's needed (about 16 MB over the wire), plus 4 MB for Hindi, served from this site. It
  reads a scanned page in about 1 to 3 seconds on a computer, longer on a phone.
- The exported file has no selectable text. That's the point, but it's also a trade-off. Files are usually larger
  than the original.

## Docs

- [Product spec and threat model](docs/phase-1-spec.md) · [Architecture](docs/architecture.md) · [Code tour](docs/code-tour.md)
- [Case study](docs/case-study.md) · [Build reports](docs/) (phases 2 to 7) · [UI redesign plan](docs/ui-redesign-plan.md)
- [Outside review brief](docs/review/REVIEW-BRIEF.md) and [what changed after each review round](docs/review/REVIEW-LOG.md)
- [Testing on your phone](docs/phone-testing.md) · [Usability test plan](docs/usability-test-plan.md)
- [Contributing](CONTRIBUTING.md) · [Security policy](SECURITY.md)

## About the author

<img src="docs/assets/author.jpg" alt="Photo of Tejas Pande" width="96" align="left" style="border-radius:50%; margin-right:16px">

**Tejas Pande.** Curious by default. I take technology apart to see why it works, then ask what the person using it actually needs.
I'm an aspiring product manager, and I want to spend my career on the best products in the world.

[Connect on LinkedIn](https://in.linkedin.com/in/tejaspande24)

<br clear="left">

## License

[MIT](LICENSE)
