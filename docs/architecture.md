# Architecture

Redacty is a static single-page app (React + TypeScript + Vite). There is no backend. Everything below runs in the
user's browser tab.

## Data flow

```mermaid
sequenceDiagram
  participant U as User
  participant App as Redacty (this tab)
  participant W as PDF.js worker (this tab)
  U->>App: choose file (File API)
  App->>App: check size and %PDF header, SHA-256 (only used if "Remember" is on)
  App->>W: open (copy of bytes)
  W-->>App: page sizes, rotation
  App->>W: text + positions, image areas (per page)
  App->>App: rules + checksums -> suggestions
  App->>App: render each page, read QR/barcodes (zxing-wasm, in a worker)
  U->>App: accept / ignore / draw / move boxes
  U->>App: Export
  loop each page
    App->>W: render page to canvas (with user's turn)
    App->>App: paint boxes (snapped outward), check every box pixel is black
    App->>App: JPEG encode, free canvas
  end
  App->>App: build new PDF of images (pdf-lib), strip empty entries
  App->>W: re-open the new PDF, run 6 checks
  App-->>U: preview of the OUTPUT file + Download
```

## Key decisions

| Decision | Why | Trade-off |
| --- | --- | --- |
| Rasterize every page on export | Only way to guarantee nothing hidden survives: text under boxes, invisible text, metadata, scripts, old revisions | No selectable text; bigger files |
| Boxes stored as fractions of the unrotated page | Zoom, phone rotation and page turns can never shift a box off its content | Conversions needed in 3 places (screen, OCR, export), each unit tested |
| Suggestions never auto-applied | A wrong automatic redaction is invisible to the user; review keeps them in control | One more tap |
| Patterns + checksums, not AI | Runs offline in the browser, explainable, testable, no data leaves | Misses what has no pattern; the UI says so |
| Label-based rules box the value only | "Date of birth" is not sensitive, the date is | Labels in unusual wording are missed |
| OCR runs automatically, locally | Scans are where people miss things; asking first meant most never ran it | 27 MB image reader (about 16 MB over the wire): preloaded on computers, downloaded on first scan on phones |
| A deeper scan runs by itself after the checks | People don't go looking for a "scan deeper" button; repeating until a look finds nothing new needs no decision from them | About 8 s of background work a page. It only adds suggestions, export never waits for it, and phones aren't made to download the reader for it |
| Self-host every asset, strict CSP | The browser itself enforces "never sends your file" | We ship 56 MB of static files, loaded in parts as they are needed |
| Lazy-load editor, engine, writer | Start screen is about 105 KB of code, gzipped | They are fetched in the background right after |
| One undo history for boxes and page edits | Ctrl+Z always undoes the last thing you did | Snapshots, capped at 200 |

## Modules

| Folder | What it does |
| --- | --- |
| `src/pdf` | Open (validation, passwords, limits), render, extract text, find image areas |
| `src/geometry` | Coordinate conversions between screen, stored, PDF points and export pixels; move/resize maths |
| `src/detect` | Text normalisation, rules, checksums, matching to boxes, OCR and barcode scanning, image suggestions |
| `src/ocr` | Image reader: docTR networks and a Hindi word reader on ONNX Runtime Web in a worker (Tesseract worker as fallback), self-hosted, loaded lazily |
| `src/export` | Burn boxes, build output, verify output, safe file name |
| `src/batch` | The set of open files: background reading, "Redact all files" and its undo, downloading them all |
| `src/layouts` | Saved Layouts: learning where boxes go, finding the same spots in another file, storing them |
| `src/state` | Reducers (viewer, boxes + page edits with undo), background turn-taking, barcode scan, "Remember my boxes" |
| `src/ui` | Components |
| `scripts` | Asset copy, synthetic fixture generator (fake data only) |
| `tests/unit`, `tests/e2e` | Vitest and Playwright suites |

## Threat model (summary)

Full version in [phase-1-spec.md](phase-1-spec.md).

- **Leak through the network**: no server; CSP `connect-src 'self'`; tests fail on any third-party request.
- **Leak through the output file**: output is images only; verification rejects text, fonts, metadata, XMP,
  annotations, forms, JavaScript, attachments, outlines, open actions. Fixture 22 plants seven kinds of hidden text and
  the test checks none survives, byte by byte and with poppler.
- **Leak through a photo's own details**: a photo is redrawn and saved as a new file; every part that isn't the picture (EXIF, GPS, thumbnails, comments, anything after the end) is dropped, and [the check](../src/export/pictureBytes.ts) lists the parts again.
- **Leak at box edges**: boxes are snapped outward to whole pixels plus a 1 px margin, then every box pixel is checked.
- **Leak through the file name**: the original name is never reused; the download is called `redacted-document.pdf` (`redacted-photo.jpg` for a photo, `redacted-01.pdf` and so on for several files) unless the person renames it or asks to keep the original names, and the export dialog warns if a typed name looks like it holds an identifier.
- **Leak through storage**: nothing stored by default. "Remember my boxes" stores positions only, 7-day expiry, Forget. A saved layout stores its name, positions and the form's own label words (known form words, and everyday words seen in two files), never a hidden value, an employer, a place or a name; tests check it.
- **Malicious PDF**: PDF.js runs in a worker with scripting and XFA off; annotations render as pixels only.
- **Clickjacking / framing**: `frame-ancestors 'none'` and `X-Frame-Options: DENY` via `_headers` (host-dependent).
