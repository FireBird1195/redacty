# Redacty: Phase 1 Product and Architecture Spec

Status: Draft for approval. No application code has been written.
Owner: Aashay. Prepared by Claude as tech lead.

---

## 1. Product summary

**Redacty** is a free, browser-based PDF redaction tool. It permanently removes sensitive information by rebuilding the PDF from sanitized page images, and the document never leaves the user's device.

**One-line pitch:** "Black boxes in most PDF editors hide text. Redacty removes it, and your file never leaves your browser."

**Positioning:** trust, simplicity, reliability. India-first detection (PAN, Aadhaar, Indian phone numbers), with general detection for emails, cards and US SSNs.

**Distribution:** a public GitHub repository, deployed on GitHub Pages, shared via LinkedIn, indexable by search engines.

### What we will never claim
- "100% secure" or "detects all sensitive data".
- That an offline test alone proves privacy.
- That a detected identifier is a real, valid identifier.

---

## 2. Personas

| Persona | Situation | What they need | What scares them |
|---|---|---|---|
| **Priya, job switcher** (primary) | Must send payslips and an offer letter to a new employer or a loan agent. | Hide salary components, PAN, bank account, in under 2 minutes, on her phone. | Uploading her payslip to a random "free PDF" site. |
| **Rahul, freelancer / small agency** | Shares invoices and contracts that contain client details. | Remove client names, phones, emails, GSTIN before sharing samples. | Looking unprofessional if a redaction is reversible. |
| **Meera, HR / operations coordinator** | Handles employee documents (Aadhaar copies, bank forms) daily. | Reliable, repeatable redaction she can explain to compliance. | A leak traced back to her process. |

Secondary: students and job seekers sharing documents with institutions, journalists or researchers sharing source documents.

**Primary persona for design decisions: Priya on a mid-range Android phone.** If it works for her, it works on desktop.

---

## 3. Primary user journey

1. Opens the LinkedIn link. Sees the tool immediately, with a one-line privacy promise and a "How do we know?" link.
2. Drops or picks a PDF.
3. File is validated. Pages render progressively.
4. Redacty scans the text layer and shows a "Suggestions" panel: "7 possible items found on 3 of 3 pages".
5. She reviews each suggestion (accept / reject, or accept all in a category).
6. She draws extra boxes manually for anything missed (for example, the salary table).
7. Clicks "Preview redacted PDF". Sees the actual rasterized output, not the editing overlay.
8. Clicks "Download". A verification summary confirms: page count matches, no text layer, no original metadata.
9. Closes the tab. Nothing is stored.

---

## 4. UX wireflow

```
[Home / Drop zone]
   | file selected
   v
[Validating...] --error--> [Error state: why + what to do]
   | ok (password? -> [Password prompt] -> retry)
   v
[Editor]
   - Left (desktop) / bottom sheet (mobile): page thumbnails
   - Center: page viewer with redaction overlay, zoom, page nav
   - Right (desktop) / tab (mobile): Suggestions panel
       - Coverage banner ("Text found on 2 of 3 pages. Page 3 looks scanned: redact it manually.")
       - Grouped by category, each with Accept / Reject
   - Toolbar: Draw box, Undo, Redo, Clear page, Clear all, Export
   | Export
   v
[Export settings modal: Balanced (default) / High]
   v
[Exporting: page 3 of 12, Cancel]
   v
[Preview + Verification summary] --> [Download] / [Back to editing]
```

Empty state for the home page: drop zone, a three-step explanation ("Upload, review, download"), and the privacy line. No marketing sections above the tool.

---

## 5. Prioritization

### P0 (MVP: must pass acceptance criteria before P1)
1. Upload (drag/drop, picker, validation, states)
2. Viewer (multi-page, nav, zoom, rotation, responsive)
3. Manual redaction (mouse, touch, create, select, delete, undo/redo, clear page/all)
4. Automatic PII suggestions (email, PAN, Aadhaar, Indian phone, card + Luhn, US SSN) with review UI and scanned-page warning
5. Destructive export (rasterize, burn in, fresh pdf-lib document, Balanced/High, progress, cancel)
6. Output verification (page count, opens, no text layer, no original metadata)
7. Privacy architecture (CSP, no third-party requests, privacy page with DevTools verification guide)
8. Deployment to GitHub Pages

### P1 (after P0 passes)
- Custom keyword redaction across all pages (proposed first P1, as it reuses text extraction)
- Remember my boxes (opt-in): store box positions plus a file fingerprint (hash) on the device, offer to restore them when the same PDF is reopened, Forget button, 7-day expiry. The document itself is never stored.
- Offline support via service worker (installable PWA)
- Verification test mode (load a built-in synthetic PDF and watch it get redacted)
- More identifiers: GSTIN, IFSC + bank account, passport, voter ID
- OCR for scanned documents (local, Tesseract.js-style; large download, needs care)
- Batch processing
- Hindi and other language support

### Explicitly out of scope
Accounts, backend, database, AI APIs, analytics that see document data, editing PDF content other than redaction.

---

## 6. Technical architecture

### 6.1 Stack (versions verified at the start of Phase 2)
- React + TypeScript + Vite
- Tailwind CSS
- `pdfjs-dist`: parse, render, extract text (worker bundled through Vite, cmaps and standard fonts bundled locally)
- `pdf-lib`: create a brand-new PDF and embed page images. Maintenance status to be checked in Phase 2; a maintained fork is the fallback.
- Vitest (unit/integration), Playwright (end-to-end, including network assertions)
- Node 24 (Aashay has v24.22.3, which is fine)

### 6.2 Modules

| # | Module | Responsibility |
|---|---|---|
| 1 | `pdf/load` | Read File, check signature, size, page limits, password handling |
| 2 | `state/document` | Loaded document, pages, status |
| 3 | `pdf/render` | Render a page to a canvas at a given scale, with cancellation |
| 4 | `pdf/text` | Extract text items with positions per page |
| 5 | `detect/` | Normalization, regex rules, checksum validators, multi-token matching |
| 6 | `geometry/` | Transform between PDF space, normalized space, screen space, export pixel space |
| 7 | `state/redactions` | Redaction rectangles (reducer) |
| 8 | `state/history` | Undo/redo (snapshot stack over the redaction reducer) |
| 9 | `export/burn` | Fill redaction rectangles into canvas pixels |
| 10 | `export/build` | Assemble a fresh PDF with pdf-lib |
| 11 | `export/verify` | Reopen output, check page count, text layer, metadata |
| 12 | `lib/resources` | Canvas pool/cleanup, object URL lifecycle, memory budgets per device |
| 13 | `ui/` | Components |

### 6.3 Proposed folder structure

```
redacty/
  index.html                  # includes CSP meta tag
  public/
    pdfjs/cmaps/ ...          # bundled locally, never fetched from a CDN
    pdfjs/standard_fonts/ ...
  src/
    main.tsx
    App.tsx
    types/                    # core TypeScript models (section 8)
    pdf/
      load.ts
      worker.ts               # PDF.js worker setup for Vite
      render.ts
      text.ts
    geometry/
      transforms.ts
      transforms.test.ts
    detect/
      normalize.ts
      rules.ts
      validators.ts           # luhn, verhoeff, pan structure
      match.ts                # multi-token matching + coordinate mapping
      *.test.ts
    state/
      documentReducer.ts
      redactionReducer.ts
      history.ts
      *.test.ts
    export/
      burn.ts
      build.ts
      verify.ts
      exportPipeline.ts       # sequential, cancellable orchestrator
      *.test.ts
    lib/
      resources.ts
      limits.ts
    ui/
      components/ ...
      pages/ (Home, Editor, Privacy)
  tests/
    fixtures/                 # synthetic PDFs (generated by script, committed)
    e2e/                      # Playwright specs, including network privacy test
  scripts/
    make-fixtures.ts          # generates all synthetic test PDFs
  docs/
    phase-1-spec.md
```

---

## 7. Data flow

```
File (from picker or drop)
  -> ArrayBuffer in memory
  -> validate (signature %PDF-, size, password)
  -> PDF.js worker: PDFDocumentProxy
        |-> render(page, viewport) -> canvas (on screen, visible pages only)
        |-> getTextContent(page) -> TextItem[] with transforms
                 -> normalize -> detect -> DetectionCandidate[] (normalized rects)
  -> user accepts candidates / draws boxes -> RedactionRect[] (normalized, unrotated page space)
  -> export pipeline, for each page sequentially:
        render at export scale -> offscreen canvas
        burn rects (padded, snapped outward, opaque black)
        encode image -> pdf-lib: new page (original size and orientation) + drawImage
        release canvas
  -> pdf-lib save() -> Uint8Array
  -> verify: reopen with PDF.js -> page count, text items === 0, metadata check
  -> Blob -> object URL -> preview + download -> revoke URL
```

Nothing in this flow calls `fetch`, `XMLHttpRequest`, `WebSocket` or `sendBeacon`. The CSP blocks them anyway.

### Coordinate model (the most important design decision)

- **Source of truth:** rectangles in **normalized unrotated page space**. `x, y, width, height` are fractions from 0 to 1, with origin at the top-left of the page as it is stored in the PDF, before applying `/Rotate`.
- **Why normalized:** the same rectangle works at any zoom, any device pixel ratio and any export DPI. You only multiply by the target size.
- **Why unrotated:** rotation becomes a pure display transform. PDF.js viewports already handle `/Rotate`, so we convert at the edges only.
- **Screen pixels are never stored.** Pointer events are converted into normalized space immediately.

---

## 8. Core TypeScript models (draft)

```ts
type PageIndex = number; // 0-based

interface LoadedDocument {
  id: string;                 // random per session, never derived from content
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  pages: PageInfo[];
  hasTextLayer: boolean;      // true if any page has extractable text
}

interface PageInfo {
  index: PageIndex;
  widthPt: number;            // unrotated width in PDF points (1/72 inch)
  heightPt: number;
  rotation: 0 | 90 | 180 | 270;
  textStatus: 'pending' | 'has-text' | 'no-text' | 'error';
}

interface NormalizedRect {   // all values 0..1, unrotated page space, top-left origin
  x: number; y: number; width: number; height: number;
}

interface RedactionRect {
  id: string;
  page: PageIndex;
  rect: NormalizedRect;
  source: 'manual' | 'detection';
  detectionId?: string;
}

type DetectionCategory =
  | 'email' | 'pan' | 'aadhaar' | 'phone_in' | 'credit_card' | 'ssn_us';

type ValidationLevel = 'format-only' | 'format-and-checksum';

interface DetectionCandidate {
  id: string;
  page: PageIndex;
  category: DetectionCategory;
  matchedText: string;        // kept in memory only, never logged
  rects: NormalizedRect[];    // one identifier may span several text items or lines
  validation: ValidationLevel;
  status: 'pending' | 'accepted' | 'rejected';
}

type ExportQuality = 'balanced' | 'high'; // about 150 DPI vs about 300 DPI, clamped per device

interface ExportSettings {
  quality: ExportQuality;
  imageFormat: 'png' | 'jpeg';  // decided in Phase 5 after size tests
}

interface ProcessingProgress {
  phase: 'loading' | 'scanning' | 'exporting' | 'verifying';
  current: number;
  total: number;
  cancellable: boolean;
}

interface VerificationResult {
  opened: boolean;
  expectedPages: number;
  actualPages: number;
  textItemsFound: number;     // must be 0
  originalMetadataFound: string[]; // must be empty
  passed: boolean;
}
```

---

## 9. Threat model

### Assets
The original PDF bytes, extracted text, rendered page images, detected identifiers, and the output PDF.

### Trust boundaries
1. **Browser tab vs the network.** Document data must never cross this.
2. **Our code vs PDF.js parsing untrusted input.** The input file is hostile until proven otherwise.
3. **Our code vs dependencies.** Supply chain risk.
4. **Output PDF vs its recipient.** The recipient is assumed to be adversarial and will try to recover redacted content.

### Threats, mitigations and how we verify each one

| Threat | Mitigation | Verification |
|---|---|---|
| Document uploaded by our code or a dependency | No network code. CSP `default-src 'self'; connect-src 'self'` via meta tag. No analytics, fonts or CDNs. | Playwright test records all requests during the full flow and fails on anything except same-origin static assets. Manual DevTools guide. |
| Redacted text recoverable from output | Rasterize. Output contains only images. Never copy original objects. | Reopen output, assert 0 text items. Search raw bytes for known fixture strings. Check with external tools (`pdftotext`, `qpdf --show-object`). |
| Partial glyphs visible at box edges | Pad boxes, snap outward to whole pixels, opaque fill, no anti-aliasing at box edges. | Pixel test: every pixel inside a box is exactly black. Visual diff on fixtures. |
| Box in the wrong place (rotation/zoom bug) | Single transform module, normalized storage. | Unit tests per rotation, plus fixtures with known text positions checked at multiple zoom levels. |
| Original metadata carried over | Fresh document. Explicitly set or clear Title, Author, Producer, Creator, dates. No XMP. | Verify step plus `exiftool`/`qpdf` inspection of fixtures with rich metadata. |
| Annotations, forms, attachments, JavaScript, outlines carried over | None are copied (fresh document). Annotations are flattened visually only if rendered. | Fixtures with each feature: assert none exist in output object tree. |
| Malicious PDF exploits PDF.js | Pinned patched version, `isEvalSupported: false`, worker isolation, size and page limits, timeouts and cancellation. | Dependency audit, fixture with a malformed file, oversized file test. |
| Memory exhaustion (browser crash, blank pages) | Sequential export, canvas cleanup, per-device scale clamp, blank page detection. | Large fixture test, memory profiling in DevTools, mobile manual test. |
| User trusts detection too much | Coverage banner, "format only" labels, scanned page warning, no "all clear" message. | UX review against copy rules. Tests for scanned fixtures. |
| Data lingers after use | Memory only. No IndexedDB or localStorage for document data. Revoke object URLs. | Code review checklist. DevTools Application tab is empty after the session. |
| Compromised dependency on GitHub Pages | Lockfile, minimal dependencies, Dependabot alerts, CSP limits damage. | `npm audit` in CI. |

### Four distinct guarantees (never mixed in copy)
1. **No original text in the output:** guaranteed by rasterization, verified automatically on each export.
2. **Redacted areas are not visually readable:** depends on the user boxing the right areas. We verify that boxes are solid black, but we can't know whether the user missed something.
3. **No hidden metadata:** guaranteed by a fresh document, verified on each export.
4. **No transmission:** enforced by CSP and code, verifiable by the user in DevTools. Offline mode is a supporting test, not proof.

---

## 10. Technical risks (ranked)

1. Coordinate mapping errors (rotation, CropBox offsets, zoom, DPR)
2. Partial glyph leakage at box edges
3. Canvas memory limits on mobile Safari
4. Malicious or malformed PDFs
5. Users over-trusting detection
6. pdf-lib maintenance status
7. GitHub Pages limits: no custom HTTP headers (so CSP must be a meta tag, and some directives such as `frame-ancestors` won't apply), and the site must work under a `/redacty/` subpath

---

## 11. Acceptance criteria (P0, summary)

- A synthetic PDF with known PII loads, renders all pages, and respects rotation.
- All fixture identifiers are detected. Known false-positive fixtures are flagged as "format only" or not flagged.
- Users can accept or reject individually and per category.
- Manual boxes stay within 1 CSS pixel of their position across zoom levels 50% to 300%, all four rotations, and window resize.
- Undo and redo restore exact states.
- Exported PDF: same page count, same page sizes and orientation, zero text items, no original metadata, no annotations, forms, attachments or JavaScript.
- Raw output bytes do not contain any fixture's sensitive strings.
- Pixels inside every redaction box are solid black.
- Export can be cancelled. No partial file is offered for download.
- Zero cross-origin requests during the full Playwright flow.
- Works on the latest Chrome, Firefox, Safari (desktop), and Chrome Android and iOS Safari (manual).
- Production build deploys to GitHub Pages and passes the same checks.

---

## 12. Open decisions (need Aashay's input or confirmation)

| Decision | Recommendation |
|---|---|
| File size limit | 50 MB |
| Page limit | 100 pages (export warning above 50 on mobile) |
| Default quality | Balanced (about 150 DPI) |
| Offline/PWA in P0 or P1 | P1 (keeps P0 smaller. Privacy is already enforced by CSP.) |
| Keyword redaction in P0 or P1 | First item of P1 |
| Image format in output | Decide in Phase 5 after measuring. PNG is sharper for text, JPEG is smaller. |
| Search engine indexing | Yes: page title, description, Open Graph image for LinkedIn previews. No tracking scripts. |
| Repository license | MIT |

---

## 13. Decisions log

- 2026-12-10: Detection messaging uses two messages by page type. Text pages with no matches: "No sensitive data detected. Please box anything we missed." Scanned pages: "Page N is a scan, so we can't check it. Please box sensitive areas yourself."
- 2026-12-10: No collection of user document data. Learning loop is an optional "What did we miss?" category report with no content.
- 2026-12-10: Hosting is open. Leaning Cloudflare Pages (supports real security headers); confirm in Phase 6.
- 2026-12-10: pdf-lib replaced by its maintained fork @cantoo/pdf-lib (upstream's last release was 2022).
- 2026-12-10: Reopen support = save boxes only (opt-in, P1). Never store the PDF itself.
- 2026-12-10: Editing features planned for Phase 6: rotate pages, remove pages from output, black out whole page, move/resize boxes, page thumbnails. Out of scope: merge, reorder, text editing, signatures, highlights.
