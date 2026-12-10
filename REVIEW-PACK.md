# Redacty review pack

Everything a reviewer needs in one file: the brief, what happened in earlier review rounds, the architecture, the
source behind each claim, and every test by name. All personal-looking data in this project is invented.

---

<!-- REVIEW-BRIEF.md -->

# Redacty: brief for outside reviewers

> **Round 2.** Round 1 findings and what was done about each are in `REVIEW-LOG.md`. Please re-check the "Fixed"
> items against the code, challenge anything under "Checked, no change needed" or "Later", then give a clear
> verdict: **approve for launch**, or **not yet** with the blocking items. Launch waits for every reviewer's approval.
>
> If you can't open the zip's files, read `REVIEW-PACK.md`: the same brief plus the source that matters, in one file.

You are reviewing **Redacty**, a free web app that removes private details from PDFs entirely inside the browser.
This brief tells you what it promises, where the code for each promise lives, how to run it, and what kind of
feedback is most useful. Please be blunt. A confident "this is fine" is less useful than a specific "this breaks
when…".

Everything in this repository that looks like personal data (names, PAN, Aadhaar, account numbers, emails, UPI IDs)
is **invented**. Please don't test with real ID documents.

## 1. What it is

People "redact" PDFs by drawing a black box on top. The text underneath usually survives and can be copied out.
Redacty:

1. Opens the PDF in the browser tab (no upload).
2. Suggests what looks private, using pattern rules with checksums, a QR/barcode reader and OCR on scans.
3. Lets the user accept, ignore or draw boxes. Nothing is redacted without the user's approval.
4. Exports by rendering every page to pixels, painting the boxes, and building a new image-only PDF.
5. Re-opens that new PDF and runs 6 checks before offering the download.

## 2. The promises (please try to break these)

| Promise | Where it lives | How it's checked today |
| --- | --- | --- |
| The PDF never leaves the device | CSP `connect-src 'self'` (set in `vite.config.ts`, written to `dist/_headers`), no backend | `tests/e2e/privacy.spec.ts` and `security.spec.ts` record all requests; another test runs offline |
| Nothing hidden survives export | `src/export/burn.ts`, `src/export/build.ts` | `tests/unit` export tests; `tests/e2e/redaction.spec.ts` |
| A redaction never looks done unless it is | `src/export/verify.ts`, `src/ui/components/OutputPreview.tsx` | Download is only offered when all 6 checks pass |
| Nothing is redacted automatically | `src/ui/components/SuggestionsPanel.tsx`, `src/state/` | e2e: suggestions start un-applied |
| Detection claims are honest | `src/detect/rules.ts`, `src/detect/validators.ts`, UI copy | Unit tests per rule; UI warns on scans and images |
| The original isn't kept after the session | `src/state/` (in memory), optional "Remember my boxes" stores box positions only, 7 days | Unit + e2e tests on storage |

The 6 export checks (`src/export/verify.ts`): opens correctly, page count matches, page sizes and orientation match,
no text layer, no metadata, no active content (scripts, attachments, forms, links).

## 3. Map of the code

```
src/
  pdf/        open PDFs with PDF.js, password handling, load errors
  detect/     rules.ts (patterns), validators.ts (checksums), scan.ts (per page), barcodes.ts,
              imageCandidates.ts, ocrScan.ts (OCR orchestration), dedupe.ts
  ocr/        tesseract.js wrapper, image preparation
  geometry/   box coordinates stored as fractions of the unrotated page; rotation maths
  export/     burn.ts (paint boxes into pixels), build.ts (new PDF), verify.ts (6 checks), exportPipeline.ts
  state/      editor state, undo/redo, optional "remember my boxes"
  ui/         React components: home/, components/ (Viewer, SuggestionsPanel, OutputPreview), brand/
  lib/        small helpers (e.g. newId.ts: UUIDs that also work on plain http)
tests/
  unit/       Vitest (195 tests)
  e2e/        Playwright (85 tests), fixtures are generated fake PDFs
docs/         spec + threat model, architecture, build reports, phone testing, manual checklist
showcase/     LinkedIn carousel (pptx + pdf) and post text; not part of the app
```

Start with `docs/architecture.md` (data flow and key decisions with trade-offs) and `docs/phase-1-spec.md` (threat
model).

## 4. Run it

Needs Node.js 22.22.2+ (or 24.15+). On older 22.x, `npm ci` fails on jsdom and undici.

```bash
npm install
npm run dev              # http://localhost:5173
npm test                 # unit tests
npx playwright install chromium
npm run test:e2e         # builds, then browser tests
npm run lint && npm run typecheck
```

Fake documents to try: `public/sample/sample-payslip.pdf`, `public/sample/sample-bank-statement.pdf`, and the
fixtures under `tests/fixtures/`.

## 5. What to review

1. **Security and privacy.** Any path where file bytes, text or findings could leave the tab (fetches, workers,
   service workers, error reporting, analytics, fonts). Any way hidden content survives export (annotations,
   form fields, optional content, embedded files, incremental updates, XMP). Weak spots in the CSP.
2. **Export verification.** Can a broken export pass all 6 checks? Are the checks actually independent of the code
   that built the file?
3. **Detection.** False negatives and false positives in `src/detect/rules.ts`, especially Indian IDs (PAN, Aadhaar
   with Verhoeff, UPI, IFSC, GSTIN) and name/address heuristics. Suggest concrete test strings.
4. **Geometry.** Rotated pages, mixed page sizes, cropped pages, zoom: can a box land somewhere other than where it
   was drawn?
5. **UX and copy.** Is anything confusing, over-promising or scary? Does the flow make it obvious that suggestions
   need review?
6. **Accessibility.** Keyboard-only use, screen readers, focus order, contrast (target WCAG 2.2 AA), touch targets.
7. **Performance.** Large PDFs (100+ pages), low-memory phones, OCR on many pages.

## 6. Known limitations (already accepted, but challenge them if you disagree)

- The exported file has no selectable text and is usually larger than the original. This is the price of
  rasterising.
- A password-protected input produces an **unprotected** output, and digital signatures don't survive. The export
  dialog says so before the file is made.
- OCR (tesseract.js, English) misreads blurry text, small print and handwriting. The UI says so and asks for review.
- Names and addresses are found from labels and patterns, not a language model, so unlabelled names are missed.
- On plain `http://` over a local network (testing on a phone), some browser features are unavailable: the copy
  button may not work, and "Remember my boxes" is skipped. Production is served over https.

## 7. How to report back

Please group findings by severity and use this format for each:

```
[Critical | High | Medium | Low] Short title
Where: file:line or screen
What happens: …
Why it matters: …
How to reproduce: steps or a test string (fake data only)
Suggested fix: …
Confidence: high / medium / low
```

End with: the three changes you'd make first, and anything in this brief you think is wrong.

---

<!-- REVIEW-LOG.md -->

# Review log

Redacty ships only when every outside reviewer (GPT, Gemini, and any other we add) approves it. This file records
each review, what was decided about every finding, and why. Reviewers: please check the "Fixed" items in the code and
say whether you agree with the "Declined" and "Later" decisions.

Status: **round 1 done, round 2 needed** (both reviewers to re-check against the current code).

| Reviewer | Round 1 verdict | Round 2 verdict |
| --- | --- | --- |
| Gemini | Strong, with UX defects and E2E blind spots | pending |
| GPT | Not launch-ready yet; freeze features, fix reliability | pending |

## Round 1 (10 Dec 2026)

### Fixed

| # | Finding | From | What changed | Where | Test |
| --- | --- | --- | --- | --- | --- |
| 1 | Privacy page said OCR runs "only when you ask" | GPT | Copy now says it runs automatically, on the device; architecture doc updated | `PrivacyPage.tsx`, `docs/architecture.md` | n/a (copy) |
| 2 | Opening a file could race an earlier one | GPT | Every open starts a new operation, cancels the previous one, shows loading at once, ignores stale results. (No UI path reaches it today, because the picker disappears once loading starts, but it's now safe anyway.) | `src/state/useDocument.ts` | full e2e suite |
| 3 | Bulk redaction lacked context | GPT | Note under the actions: "These are suggestions, not instructions. Keep anything the person you're sending it to needs to check." | `SuggestionsPanel.tsx` | `review-fixes.spec.ts` |
| 4 | Partial barcode failure looked like a clean scan | GPT | Scan records failed pages and names them in an alert | `useBarcodeScan.ts`, `SuggestionsPanel.tsx` | type-checked; no fixture forces a page failure |
| 5 | No export warning about passwords and digital signatures | GPT, Gemini | Export dialog says the new file has no password or digital signature, and to send the original if a signature must be checked | `ExportDialog.tsx` | `review-fixes.spec.ts` |
| 6 | OCR not cancelled when the file closes | GPT | OCR stops between pages when the file closes or a new pass starts; stale results are ignored | `Viewer.tsx` | full e2e suite |
| 7 | Marked values still visible in the Review list | GPT | Marked values show as a black bar; "Show" reveals one at a time | `SuggestionsPanel.tsx` | `ocr.spec.ts`, `review-fixes.spec.ts` |
| 8 | Dialogs lacked focus trap and focus return | GPT | Shared `useFocusTrap`: focus stays inside, Escape closes, focus returns to the opener. Used by export, finished screen, privacy, policy and confirm dialogs | `src/ui/useFocusTrap.ts` | `review-fixes.spec.ts` |
| 9 | Cold offline OCR/barcodes failed | Gemini, GPT | Barcode reader (1 MB) preloads on every visit; OCR engine (7 MB) preloads on computers that haven't asked to save data. Phones get a plain "you seem to be offline, reconnect and Try again" message. Slides and post now say "offline once loaded" | `src/main.tsx`, `SuggestionsPanel.tsx` | `privacy.spec.ts` (new cold-offline OCR test) |
| 10 | Output file name could leak details | GPT | File name is editable in the export dialog, and warns if it looks like it holds a PAN, phone number and so on | `ExportDialog.tsx`, `src/export/outputName.ts` | `review-fixes.spec.ts` |
| 11 | Fingerprint computed even with Remember off | GPT | Only computed when Remember is on (or when it's switched on later) | `src/pdf/load.ts`, `Viewer.tsx` | `rememberBoxes` and privacy tests |
| 12 | "Gone from memory" overclaimed | GPT | Now: the app lets go of it and the browser frees the memory | `PrivacyPage.tsx`, `InfoDoc.tsx` | n/a (copy) |
| 13 | Node engine lower than locked dev tools need | GPT | `engines` is now `^22.22.2 \|\| ^24.15.0 \|\| >=26.0.0`; README and brief updated. `npm audit`: 0 vulnerabilities | `package.json` | n/a |
| 14 | Test count mismatch | GPT | Counts taken from the reporters: 195 unit, 85 browser, 280 total, all passing | README, deck, post | n/a |
| 15 | IFSC left visible on the sample | Gemini | IFSC codes are suggested (format `AAAA0XXXXXX`) | `src/detect/rules.ts` | `idRules.test.ts` |
| 16 | "Review (0)" read as "nothing found" | Gemini | "Review (3 left)" or "Review (all done)" | `Viewer.tsx` | `mobile.spec.ts`, `review-fixes.spec.ts` |
| 17 | Phone tool strip looked clipped | Gemini | The edge with more tools fades, so it reads as "swipe for more". Clear all already asks first; Clear page is undoable | `Viewer.tsx` | screenshot check |
| 18 | Deck: "labour illusion" wording, slide 2 bar, slide 6 claim, no URL on slide 9 | Gemini | Removed the jargon; slide 2 shows the box sitting squarely on the PAN with the text selection peeking out; slide 6 says "works offline once loaded" and "check it in DevTools"; slide 9 prints the live URL once there is one (`LIVE_URL`) | `showcase/build-deck.cjs` | visual QA |
| 19 | Close buttons as text | Owner | Icon buttons with "Close" as their accessible name | privacy, policy, "Missed something?" | existing e2e |

### Checked, no change needed

| Finding | From | Why |
| --- | --- | --- |
| Address box bleeds into the next column | Gemini | The sample's address is one long line that really does run that far; the box matches the text. |
| Remember-boxes storage leaks | Gemini | Off by default; stores box positions and a one-way fingerprint only, never the PDF or text. Tested in `rememberBoxes.test.ts` and `privacy.spec.ts`. |
| Forensic leftovers after export | Gemini | `export.spec.ts` checks raw bytes, structure and pixels, and uses poppler (`pdftotext`, `pdfinfo`, `pdfdetach`) when installed. |
| Download reachable after a failed check | Gemini | The pipeline throws on any failed check, so no file reaches the finished screen; the Download button is also only rendered when all 6 pass. |
| Bulk action for repeated details across pages | Gemini | "Redact all N" and each category's "Redact these N" already cover every page. |
| File size on portals | Gemini | Pages are JPEG at 150 DPI by default (the sample payslip exports at about 110 KB); size is shown before download. |

### Later (feature freeze until approval)

GPT recommended freezing features until reliability is approved. These are good ideas, parked until then:

- "Keep last 4 digits" for Aadhaar, PAN and cards (Gemini). Masked Aadhaar is common in India.
- Images in (JPG, PNG, screenshots) as well as PDFs (Gemini).
- A "For rental KYC only, Dec 2026" stamp across the page (Gemini).
- Hindi and other Indian scripts in OCR (Gemini). Today the app warns that scans can be misread.
- Detecting signed PDFs specifically. Today the export dialog warns everyone.
- An overall memory budget for very large, image-heavy exports (GPT). Pages are already rendered one at a time and freed.
- Five task-based usability sessions (GPT): plan in `docs/usability-test-plan.md`.
- A first-use "pinch to zoom" hint on phones (GPT).

---

<!-- docs/architecture.md -->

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
  App->>App: render each page, read QR/barcodes (zxing-wasm)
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
| OCR runs automatically, locally | Scans are where people miss things; asking first meant most never ran it | 7 MB engine: preloaded on computers, downloaded on first scan on phones; "Missed something?" runs a slower, deeper pass |
| Self-host every asset, strict CSP | The browser itself enforces "never sends your file" | We ship 22 MB of static files |
| Lazy-load editor, engine, writer | Start screen is 75 KB gzipped | They are fetched in the background right after |
| One undo history for boxes and page edits | Ctrl+Z always undoes the last thing you did | Snapshots, capped at 200 |

## Modules

| Folder | What it does |
| --- | --- |
| `src/pdf` | Open (validation, passwords, limits), render, extract text, find image areas |
| `src/geometry` | Coordinate conversions between screen, stored, PDF points and export pixels; move/resize maths |
| `src/detect` | Text normalisation, rules, checksums, matching to boxes, OCR and barcode scanning, image suggestions |
| `src/ocr` | Lazy Tesseract worker, self-hosted |
| `src/export` | Burn boxes, build output, verify output, safe file name |
| `src/state` | Reducers (viewer, boxes + page edits with undo), document lifecycle, scans, "Remember my boxes" |
| `src/ui` | Components |
| `scripts` | Asset copy, synthetic fixture generator (fake data only) |
| `tests/unit`, `tests/e2e` | Vitest and Playwright suites |

## Threat model (summary)

Full version in [phase-1-spec.md](phase-1-spec.md).

- **Leak through the network**: no server; CSP `connect-src 'self'`; tests fail on any third-party request.
- **Leak through the output file**: output is images only; verification rejects text, fonts, metadata, XMP,
  annotations, forms, JavaScript, attachments, outlines, open actions. Fixture 22 plants seven kinds of hidden text and
  the test checks none survives, byte by byte and with poppler.
- **Leak at box edges**: boxes are snapped outward to whole pixels plus a 1 px margin, then every box pixel is checked.
- **Leak through the file name**: if the name contains an identifier, the download is called `redacted-document.pdf`.
- **Leak through storage**: nothing stored by default. "Remember my boxes" stores positions only, 7-day expiry, Forget.
- **Malicious PDF**: PDF.js runs in a worker with scripting and XFA off; annotations render as pixels only.
- **Clickjacking / framing**: `frame-ancestors 'none'` and `X-Frame-Options: DENY` via `_headers` (host-dependent).

---

# Source

## `vite.config.ts`

```ts
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

/**
 * Content Security Policy: the browser-enforced version of "your file never
 * leaves your device".
 *
 * connect-src 'self' means scripts on this page can only talk to our own
 * origin, and our origin only serves static files. Even if a dependency tried
 * to upload something, the browser would block it.
 *
 * It is injected only into the production build, because Vite's dev server
 * needs inline scripts and a WebSocket for hot reloading.
 * (A host that supports response headers can send the same policy as a
 * header too, which is stronger; see docs.)
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  // 'wasm-unsafe-eval' lets PDF.js run its bundled WebAssembly image decoders.
  // It does NOT allow eval() of JavaScript.
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "connect-src 'self'",
  "img-src 'self' blob: data:",
  "style-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'redacty-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<!-- CSP -->',
        `<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}" />`,
      );
    },
    // Hosts like Cloudflare Pages and Netlify read a _headers file and send
    // these as real HTTP headers, which are stronger than the meta tag: they
    // also stop other sites from framing Redacty (clickjacking).
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: HEADERS_FILE });
    },
  };
}

export const HEADERS_FILE = `/*
  Content-Security-Policy: ${CONTENT_SECURITY_POLICY}; frame-ancestors 'none'
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()
  Cross-Origin-Opener-Policy: same-origin
  Strict-Transport-Security: max-age=31536000

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;

export default defineConfig({
  // Relative base so the same build works at a domain root or a sub-path
  // (e.g. username.github.io/redacty/) without reconfiguration.
  base: './',
  plugins: [react(), tailwindcss(), contentSecurityPolicy()],
  build: {
    // Keep the source maps out of production; they are not needed by users.
    sourcemap: false,
    // Never inline fonts as data: URLs; the security policy only allows
    // fonts from our own site.
    assetsInlineLimit: (file) => (/\.(woff2?|ttf)$/.test(file) ? false : undefined),
  },
});
```

## `src/main.tsx`

```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// The start screen shows first; then, while the user picks a file, the editor,
// PDF engine and PDF writer download in the background from our own site.
// This keeps Redacty working if the connection drops after the page loads.
const warmUp = () => {
  void import('./ui/components/Viewer');
  void import('./pdf/load');
  // Start the PDF engine's background worker too, so its file is fetched now.
  void import('./pdf/pdfjs').then((m) => m.getSharedWorker());
  void import('./export/exportPipeline');
  // The QR code reader runs on every file, so fetch it now too.
  void import('./detect/barcodes').then((m) => m.warmBarcodeReader()).catch(() => {});
  // The image reader (OCR) is about 7 MB, so it is fetched early only on a
  // computer that hasn't asked browsers to save data. Phones get it the first
  // time a scan is opened, and the app says so if that happens offline.
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (!conn?.saveData && window.matchMedia('(pointer: fine)').matches) {
    void import('./ocr/ocr').then((m) => m.getOcrWorker()).catch(() => {});
  }
};
if ('requestIdleCallback' in window) window.requestIdleCallback(warmUp, { timeout: 2000 });
else setTimeout(warmUp, 500);
```

## `src/pdf/load.ts`

```ts
import { MAX_PAGES } from '../lib/limits';
import { newId } from '../lib/newId';
import { LoadError, type LoadedDocument, type PageInfo, type Rotation } from '../types/pdf';
import { documentOptions, pdfjs, type PDFDocumentProxy } from './pdfjs';
import { validatePdfBytes } from './validate';

export interface OpenedPdf {
  info: LoadedDocument;
  /** Live PDF.js handle. Call close() when finished to release memory. */
  proxy: PDFDocumentProxy;
  close: () => Promise<void>;
}

export interface OpenPdfOptions {
  fileName: string;
  password?: string;
  maxPages?: number;
  signal?: AbortSignal;
  /** Work out the file's fingerprint now. Only "Remember my boxes" needs it, so it's skipped when that is off. */
  fingerprint?: boolean;
}

function normaliseRotation(rotate: number): Rotation {
  const r = ((rotate % 360) + 360) % 360;
  return (r === 90 || r === 180 || r === 270 ? r : 0) as Rotation;
}

/**
 * Turns PDF.js's error types into our own small set of error kinds.
 * PDF.js signals password problems with a PasswordException whose code says
 * whether a password is needed or the one given was wrong.
 */
function toLoadError(err: unknown): LoadError {
  if (err instanceof LoadError) return err;
  const e = err as { name?: string; code?: number };
  if (e?.name === 'PasswordException') {
    return new LoadError(
      e.code === pdfjs.PasswordResponses.INCORRECT_PASSWORD ? 'password-incorrect' : 'password-required',
    );
  }
  if (e?.name === 'InvalidPDFException' || e?.name === 'FormatError') return new LoadError('corrupt');
  return new LoadError('unknown', err instanceof Error ? err.message : String(err));
}

/**
 * Opens a PDF entirely in memory. Nothing here touches the network:
 * the bytes come from the user's File, and PDF.js reads them in a worker.
 */
export async function openPdf(bytes: Uint8Array, options: OpenPdfOptions): Promise<OpenedPdf> {
  validatePdfBytes(bytes);
  if (options.signal?.aborted) throw new LoadError('cancelled');

  // PDF.js transfers the buffer to its worker (which empties ours), so we
  // give it a copy. The caller keeps the original for a password retry and,
  // later, for export.
  const task = pdfjs.getDocument(documentOptions(bytes.slice(), options.password));
  const onAbort = () => void task.destroy();
  options.signal?.addEventListener('abort', onAbort, { once: true });

  let proxy: PDFDocumentProxy;
  try {
    proxy = await task.promise;
  } catch (err) {
    await task.destroy();
    if (options.signal?.aborted) throw new LoadError('cancelled');
    throw toLoadError(err);
  } finally {
    options.signal?.removeEventListener('abort', onAbort);
  }

  const close = () => task.destroy();

  try {
    const maxPages = options.maxPages ?? MAX_PAGES;
    if (proxy.numPages > maxPages) throw new LoadError('too-many-pages');

    const pages: PageInfo[] = [];
    for (let i = 1; i <= proxy.numPages; i++) {
      if (options.signal?.aborted) throw new LoadError('cancelled');
      const page = await proxy.getPage(i);
      // view = [x1, y1, x2, y2] of the visible page area (the CropBox),
      // in unrotated PDF points.
      const [x1, y1, x2, y2] = page.view;
      pages.push({
        index: i - 1,
        widthPt: Math.abs(x2 - x1),
        heightPt: Math.abs(y2 - y1),
        rotation: normaliseRotation(page.rotate),
      });
      page.cleanup();
    }

    return {
      info: {
        id: newId(),
        fingerprint: options.fingerprint === false ? undefined : await fingerprintOf(bytes),
        fileName: options.fileName,
        fileSizeBytes: bytes.length,
        pageCount: proxy.numPages,
        pages,
      },
      proxy,
      close,
    };
  } catch (err) {
    await close();
    throw toLoadError(err);
  }
}

export { describeLoadError } from './loadErrors';

/**
 * SHA-256 of the file, used only to recognise the same file again on this
 * device if the user turned on "Remember my boxes". Never sent anywhere.
 * Returns undefined where the browser has no Web Crypto (non-HTTPS pages).
 */
export async function fingerprintOf(bytes: Uint8Array): Promise<string | undefined> {
  if (!globalThis.crypto?.subtle) return undefined;
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
```

## `src/state/useDocument.ts`

```ts
import { useCallback, useEffect, useRef, useState } from 'react';
import type { OpenedPdf } from '../pdf/load';
import { validateFileSize } from '../pdf/validate';
import { rememberEnabled } from './rememberBoxes';
import { LoadError, type LoadErrorKind } from '../types/pdf';

/**
 * The document lifecycle as a small state machine:
 *
 *   idle -> loading -> ready
 *                   -> needs-password -> loading -> ...
 *                   -> error
 *
 * Privacy note: the file's bytes live only in this hook's memory. Choosing a
 * new file or closing the document drops every reference and tells PDF.js to
 * free its worker memory. Nothing is written to localStorage, IndexedDB or
 * cookies.
 */
export type DocumentState =
  | { status: 'idle' }
  | { status: 'loading'; fileName: string }
  | { status: 'needs-password'; fileName: string; incorrect: boolean }
  | { status: 'ready'; doc: OpenedPdf }
  | { status: 'error'; fileName: string; kind: LoadErrorKind };

export function useDocument() {
  const [state, setState] = useState<DocumentState>({ status: 'idle' });
  const pending = useRef<{ bytes: Uint8Array; fileName: string } | null>(null);
  const current = useRef<OpenedPdf | null>(null);
  const abort = useRef<AbortController | null>(null);

  const release = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    const doc = current.current;
    current.current = null;
    if (doc) void doc.close();
  }, []);

  /** Starts a new open operation and cancels any earlier one, so a slow earlier file can never win. */
  const begin = useCallback((fileName: string) => {
    release();
    const controller = new AbortController();
    abort.current = controller;
    setState({ status: 'loading', fileName });
    return controller;
  }, [release]);

  const attempt = useCallback(async (bytes: Uint8Array, fileName: string, controller: AbortController, password?: string) => {
    try {
      // The PDF engine is downloaded on first use, so the start screen is quick.
      const { openPdf } = await import('../pdf/load');
      const doc = await openPdf(bytes, { fileName, password, signal: controller.signal, fingerprint: rememberEnabled() });
      if (controller.signal.aborted) {
        void doc.close();
        return;
      }
      pending.current = null;
      current.current = doc;
      setState({ status: 'ready', doc });
    } catch (err) {
      if (controller.signal.aborted) return;
      const kind = err instanceof LoadError ? err.kind : 'unknown';
      if (kind === 'password-required' || kind === 'password-incorrect') {
        pending.current = { bytes, fileName };
        setState({ status: 'needs-password', fileName, incorrect: kind === 'password-incorrect' });
      } else {
        pending.current = null;
        setState({ status: 'error', fileName, kind });
      }
    }
  }, []);

  const openFile = useCallback(
    async (file: File) => {
      // Loading shows at once, and picking another file or closing while this
      // one is still being read cancels it.
      const controller = begin(file.name);
      try {
        // Check the size before reading, so a huge file is never loaded.
        validateFileSize(file.size);
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (controller.signal.aborted) return;
        await attempt(bytes, file.name, controller);
      } catch (err) {
        if (controller.signal.aborted) return;
        const kind = err instanceof LoadError ? err.kind : 'unknown';
        setState({ status: 'error', fileName: file.name, kind });
      }
    },
    [attempt, begin],
  );

  const submitPassword = useCallback(
    (password: string) => {
      const p = pending.current;
      if (p) void attempt(p.bytes, p.fileName, begin(p.fileName), password);
    },
    [attempt, begin],
  );

  const reset = useCallback(() => {
    release();
    pending.current = null;
    setState({ status: 'idle' });
  }, [release]);

  // Free everything if the component unmounts (e.g. tab navigation in tests).
  useEffect(() => release, [release]);

  return { state, openFile, submitPassword, reset };
}
```

## `src/state/rememberBoxes.ts`

```ts
import type { PageEdit } from './redactionReducer';
import type { RedactionRect } from '../types/redaction';

/**
 * "Remember my boxes": opt-in, this device only.
 *
 * What is stored: box positions (numbers), page turns/removals, a SHA-256
 * fingerprint of the file so we know when the same file is opened again, and
 * the date. What is NEVER stored: the PDF, its text, file name, or what the
 * boxes cover. Entries expire after 7 days, and "Forget" deletes them all.
 */
export const REMEMBER_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const SETTING_KEY = 'redacty:remember';
const PREFIX = 'redacty:boxes:';

export interface SavedWork {
  savedAt: number;
  pageCount: number;
  boxes: RedactionRect[];
  pages: Record<number, PageEdit>;
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // blocked by the browser (private mode, policy)
  }
}

export function rememberEnabled(s = storage()): boolean {
  return s?.getItem(SETTING_KEY) === '1';
}

export function setRememberEnabled(on: boolean, s = storage()) {
  if (!s) return;
  if (on) s.setItem(SETTING_KEY, '1');
  else {
    s.removeItem(SETTING_KEY);
    forgetAll(s);
  }
}

/** Deletes expired entries; call on start-up. */
export function purgeExpired(now = Date.now(), s = storage()) {
  if (!s) return;
  for (const key of keys(s)) {
    const saved = parse(s.getItem(key));
    if (!saved || now - saved.savedAt > REMEMBER_DAYS * DAY_MS) s.removeItem(key);
  }
}

export function loadWork(fingerprint: string, pageCount: number, now = Date.now(), s = storage()): SavedWork | null {
  if (!s) return null;
  const saved = parse(s.getItem(PREFIX + fingerprint));
  if (!saved || saved.pageCount !== pageCount || now - saved.savedAt > REMEMBER_DAYS * DAY_MS) return null;
  return saved;
}

export function saveWork(fingerprint: string, work: Omit<SavedWork, 'savedAt'>, now = Date.now(), s = storage()) {
  if (!s) return;
  const key = PREFIX + fingerprint;
  if (work.boxes.length === 0 && Object.keys(work.pages).length === 0) {
    s.removeItem(key);
    return;
  }
  // Keep only what's needed: ids, page, position, source. No matched text.
  const boxes = work.boxes.map(({ id, page, rect, source, detectionId }) => ({ id, page, rect, source, detectionId }));
  try {
    s.setItem(key, JSON.stringify({ savedAt: now, pageCount: work.pageCount, boxes, pages: work.pages }));
  } catch {
    /* storage full: remembering is best-effort */
  }
}

export function forgetAll(s = storage()) {
  if (!s) return;
  for (const key of keys(s)) s.removeItem(key);
}

function keys(s: Storage): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (k?.startsWith(PREFIX)) out.push(k);
  }
  return out;
}

function parse(raw: string | null): SavedWork | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as SavedWork;
    return typeof v.savedAt === 'number' && Array.isArray(v.boxes) ? v : null;
  } catch {
    return null;
  }
}
```

## `src/state/useBarcodeScan.ts`

```ts
import { useEffect, useState } from 'react';
import { findBarcodesOnPage } from '../detect/barcodes';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { DetectionCandidate } from '../types/detection';
import type { PageInfo } from '../types/pdf';

export type BarcodeScanState =
  | { status: 'waiting' }
  | { status: 'scanning'; done: number; total: number; found: DetectionCandidate[] }
  /** failedPages: 0-based indexes of pages that couldn't be checked. Never reported as a clean scan. */
  | { status: 'done'; found: DetectionCandidate[]; failedPages: number[] }
  | { status: 'error'; found: DetectionCandidate[]; failedPages: number[] };

/**
 * Looks for QR codes and barcodes after the text check finishes, so text
 * suggestions show up first. Each page is rendered and read on this device.
 */
export function useBarcodeScan(proxy: PDFDocumentProxy, pages: PageInfo[], start: boolean): BarcodeScanState {
  const [state, setState] = useState<BarcodeScanState>({ status: 'waiting' });
  useEffect(() => {
    if (!start) return;
    let cancelled = false;
    (async () => {
      const found: DetectionCandidate[] = [];
      const failedPages: number[] = [];
      for (let i = 0; i < pages.length; i++) {
        if (cancelled) return;
        setState({ status: 'scanning', done: i, total: pages.length, found: [...found] });
        try {
          found.push(...(await findBarcodesOnPage(proxy, pages[i])));
        } catch {
          failedPages.push(i);
        }
      }
      if (cancelled) return;
      setState({ status: failedPages.length === pages.length ? 'error' : 'done', found, failedPages });
    })();
    return () => {
      cancelled = true;
    };
  }, [proxy, pages, start]);
  return state;
}
```

## `src/detect/rules.ts`

```ts
import type { DetectionCategory, ValidationLevel } from '../types/detection';
import { aadhaarValid, gstinValid, hasDigits, ibanValid, luhnValid, PAN_HOLDER_TYPES } from './validators';

/**
 * OCR confuses letters and digits that look alike. Where the format says a
 * position must be a digit (or a letter), we read the look-alike as such.
 */
const AS_DIGIT: Record<string, string> = { O: '0', o: '0', D: '0', Q: '0', I: '1', l: '1', i: '1', '|': '1', L: '1', Z: '2', z: '2', S: '5', s: '5', B: '8', G: '6', b: '6', T: '7', g: '9', q: '9' };
const AS_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '8': 'B', '6': 'G', '7': 'T', '4': 'A', '|': 'I' };
const toDigit = (c: string) => AS_DIGIT[c] ?? c;
const toLetter = (c: string) => (AS_LETTER[c] ?? c).toUpperCase();

/** Reads a 10-character OCR token as a PAN, fixing look-alikes by position. */
export function ocrPan(token: string): string | null {
  const t = token.replace(/\s/g, '');
  if (t.length !== 10) return null;
  const fixed = [...t].map((c, i) => (i >= 5 && i <= 8 ? toDigit(c) : toLetter(c))).join('');
  return new RegExp(`^[A-Z]{3}[${PAN_HOLDER_TYPES}][A-Z]\\d{4}[A-Z]$`).test(fixed) ? fixed : null;
}

/** Reads a 12-digit OCR token as an Aadhaar number, fixing look-alikes. */
export function ocrAadhaar(token: string): string | null {
  const fixed = [...token.replace(/[\s-]/g, '')].map(toDigit).join('');
  return /^\d{12}$/.test(fixed) && aadhaarValid(fixed) ? fixed : null;
}

/** Values that a more specific rule (PAN, GSTIN, Aadhaar) should claim, even when they follow an "Account" label. */
function isSpecificId(m: string): boolean {
  const t = m.replace(/\s/g, '');
  return new RegExp(`^[A-Z]{3}[${PAN_HOLDER_TYPES}][A-Z]\\d{4}[A-Z]$`).test(t) || gstinValid(t) || (/^\d{12}$/.test(t) && aadhaarValid(t));
}

/**
 * Detection rules: deterministic patterns plus validation, run locally.
 *
 * Regex in one line: a pattern language for text. \d is a digit, [A-Z] an
 * uppercase letter, {4} "exactly four", ? "optional", (?<!\d) "not preceded
 * by a digit". We use those lookarounds so a 12-digit Aadhaar isn't found
 * inside a longer number, for example.
 *
 * Priority decides overlaps: a 16-digit card number also contains things that
 * look like phone numbers, so card wins and the phone match is dropped.
 */
export interface Rule {
  category: DetectionCategory;
  pattern: RegExp;
  /** Returns the evidence level, or null to reject the match. */
  validate: (match: string) => ValidationLevel | null;
  priority: number;
  /**
   * For context rules: which capture group is the sensitive value. The rest of
   * the match is the label ("Date of Birth:") that must NOT be redacted.
   */
  group?: number;
  /** Only for text read by OCR, where letters are often misread (O/0, S/5, I/1). */
  ocrOnly?: boolean;
  /** Short evidence label shown on the suggestion, when the category's default would be wrong. */
  evidence?: string;
}

const MONTHS = 'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
const DATE = `\\d{1,2}[/.-]\\d{1,2}[/.-](?:\\d{4}|\\d{2})|\\d{1,2}(?:st|nd|rd|th)?[ -](?:${MONTHS})\\.?,?[ -]\\d{4}|(?:${MONTHS})\\.? \\d{1,2},? \\d{4}|\\d{4}-\\d{2}-\\d{2}`;
// Spaces between the words are optional because OCR often merges them ("Dateof Birth").
const DOB_LABEL = `(?:D\\.? ?O\\.? ?B\\.?|(?:[Dd]ate|DATE|[Yy]ear|YEAR) ?(?:of|OF) ?(?:[Bb][il1]rth|BIRTH)|[Bb]irth ?[Dd]ate|[Bb]orn(?: on)?|जन्म ?(?:तिथि|की ?तारीख))`;

/** A plausible calendar date: day 1-31, month 1-12, year 1900-2100 (numeric forms). */
export function plausibleDate(s: string): boolean {
  const numeric = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
  if (numeric) {
    const [a, b] = [Number(numeric[1]), Number(numeric[2])];
    const year = numeric[3].length === 2 ? 2000 : Number(numeric[3]);
    // Accept day/month or month/day order.
    const ok = (d: number, m: number) => d >= 1 && d <= 31 && m >= 1 && m <= 12;
    return (ok(a, b) || ok(b, a)) && year >= 1900 && year <= 2100;
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso) return Number(iso[1]) >= 1900 && Number(iso[1]) <= 2100 && Number(iso[2]) <= 12 && Number(iso[3]) <= 31;
  const year = /(\d{4})$/.exec(s);
  return !!year && Number(year[1]) >= 1900 && Number(year[1]) <= 2100;
}

/** Words that follow a "Name" label but are labels themselves, not names. */
const NOT_NAME_WORDS = new Set(
  'name date birth father mother spouse signature permanent account number income tax department government india card address gender male female dob of the and'.split(' '),
);
const NAME_LABEL = `(?:(?:[Ff]ull|[Ee]mployee|[Cc]andidate|[Aa]pplicant|[Cc]ustomer|[Aa]ccount [Hh]older(?:'s)?|[Ff]ather'?s|[Mm]other'?s|[Ss]pouse|[Gg]uardian'?s) )?(?:[Nn]ame|NAME|[Nn][ae](?:m|rn)e)|पिता का नाम|नाम`;
// A word, or an initial like "A." — so a full stop ends the name instead of
// pulling in the next sentence.
const NAME_WORD = `[A-Z](?:\\.|[A-Za-z'-]*)`;
// In two-column forms the next label follows the name on the same line
// ("Employee name Asha Testuser Employee ID ..."), so a name stops before
// a word that is usually a label.
const LABEL_WORDS = 'employee id department designation date pan aadhaar email mobile phone dob code no number gender address account bank uan ifsc pay emp grade location joining branch customer client member policy folio ref reference nominee relation status statement period type'.split(' ');
const ci = (w: string) => w.replace(/[a-z]/g, (c) => `[${c.toUpperCase()}${c}]`);
const NOT_A_LABEL = `(?!(?:${LABEL_WORDS.map(ci).join('|')})(?![A-Za-z]))`;
const NAME_VALUE = `${NAME_WORD}(?: ${NOT_A_LABEL}${NAME_WORD}){1,4}(?![A-Za-z0-9-])`;

const SEP = '[ -]?';

/** Words printed on ID cards and forms that are not people's names. */
const CARD_WORDS = new Set(
  'INCOME TAX DEPARTMENT GOVT GOVERNMENT OF INDIA PERMANENT ACCOUNT NUMBER CARD REPUBLIC ELECTION COMMISSION UNIQUE IDENTIFICATION AUTHORITY MALE FEMALE DRIVING LICENCE LICENSE PASSPORT SIGNATURE DATE BIRTH NAME FATHER FATHERS MOTHER ADDRESS THE AND DOB YEAR VALID TILL ISSUE ISSUED BANK STATEMENT TOTAL BALANCE PAN QR CODE AADHAAR VID ENROLMENT HELP CONTACT SECURITIES LIMITED LTD PVT PRIVATE NSDL CDSL DEMAT ACCOUNTS INSURANCE NONE WITH NATIONAL MUTUAL FUND FOLIOS FOLIO DETAILS TYPE POLICY POLICIES SINGLE'.split(' '),
);

/** Edges: not glued to other letters or digits. */
const L = '(?<![A-Za-z0-9])';
const R = '(?![A-Za-z0-9])';

/**
 * Labelled values: "<label> [No./Number] [:] <value>", value on the same
 * line or the next. Only the value is boxed. Used for numbers that have no
 * fixed format of their own, like bank account or folio numbers.
 */
function labelled(labels: string, value: string): RegExp {
  return new RegExp(
    `(?<![A-Za-z])(?:${labels})(?![A-Za-z])\\.?[ \t]*(?:[Nn]o\\.?|NO\\.?|[Nn]umber|NUMBER|#)?[ \t]*[:.#-]?[ \t]*\n?[ \t]*(${value})${R}`,
    'gd',
  );
}

const ACCOUNT_LABELS = [
  '[Aa](?:ccount|CCOUNT|/[Cc]|cct\\.?)',
  '[Ff]olio',
  'FOLIO',
  '[Pp]olicy',
  'POLICY',
  '[Cc]ustomer ?(?:ID|Id|[Nn]o)',
  'CUSTOMER ?ID',
  'CIF',
  'CRN',
  '[Ll]oan (?:[Aa]ccount|A/[Cc])',
  'UAN',
  'PRAN',
  'CKYC',
  'KIN',
  '[Mm]ember ?(?:ID|Id)',
  '[Ee]mp(?:loyee)?\\.? ?(?:ID|Id|[Cc]ode)',
  '[Rr]oll',
  '[Rr]egistration',
  '[Aa]pplication',
  '[Cc]onsumer',
  '[Cc]ertificate',
  '[Ss]ubscriber ?ID',
  '[Pp]atient ?ID',
  'MRN',
  'UHID',
].join('|');
const ID_VALUE = '[A-Za-z0-9][A-Za-z0-9/-]{2,24}[A-Za-z0-9]';

const DP_LABELS = 'DP ?ID|D\\.P\\. ?ID|[Dd]epository [Pp]articipant ?ID';
const CLIENT_LABELS = '[Cc]lient ?(?:ID|Id|[Cc]ode)|CLIENT ?ID|BO ?ID|[Bb]eneficiary (?:[Oo]wner )?ID|[Dd]emat (?:[Aa]ccount|A/[Cc])';

const VEHICLE_STATES =
  'AN|AP|AR|AS|BR|CG|CH|DD|DL|DN|GA|GJ|HP|HR|JH|JK|KA|KL|LA|LD|MH|ML|MN|MP|MZ|NL|OD|OR|PB|PY|RJ|SK|TN|TR|TS|UK|UP|WB';
const ADDRESS_LABEL = '(?:(?:[Rr]esidential|[Pp]ermanent|[Cc]orrespondence|[Cc]urrent|[Mm]ailing|[Bb]illing|[Ss]hipping|[Hh]ome) )?(?:[Aa]ddress|ADDRESS)|पता';

export const RULES: Rule[] = [
  {
    // CDSL demat account (BO ID): 16 digits, DP part starts 12 or 13. Card
    // numbers never start with 12/13 at 16 digits, so this goes first.
    category: 'demat',
    pattern: new RegExp(`(?<![\\d-])1[23]\\d{6}${SEP}\\d{8}(?![\\d-])`, 'g'),
    validate: () => 'format-only',
    priority: 0.5,
  },
  {
    // NSDL demat account: "IN" + 6-digit DP ID + 8-digit client ID.
    category: 'demat',
    pattern: new RegExp(`${L}IN ?\\d{6}${SEP}\\d{8}${R}`, 'g'),
    validate: () => 'format-only',
    priority: 0.5,
  },
  {
    category: 'credit_card',
    // 13 to 19 digits, optionally grouped with spaces or hyphens.
    pattern: new RegExp(`(?<![\\d-])\\d(?:${SEP}\\d){12,18}(?![\\d-])`, 'g'),
    validate: (m) => (luhnValid(m) && !/^(\d)\1+$/.test(m.replace(/\D/g, '')) ? 'format-and-checksum' : null),
    priority: 1,
  },
  {
    category: 'aadhaar',
    pattern: new RegExp(`(?<![\\d-])[2-9]\\d{3}${SEP}\\d{4}${SEP}\\d{4}(?![\\d-])`, 'g'),
    validate: (m) => (aadhaarValid(m) ? 'format-and-checksum' : null),
    priority: 2,
  },
  {
    // Contains a PAN inside it, so it must win over the PAN rule.
    category: 'gstin',
    pattern: new RegExp(`${L}\\d{2}[A-Z]{5}\\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]${R}`, 'g'),
    validate: (m) => (gstinValid(m) ? 'format-and-checksum' : null),
    priority: 2.5,
  },
  {
    category: 'pan',
    pattern: new RegExp(`(?<![A-Za-z0-9])[A-Z]{3}[${PAN_HOLDER_TYPES}][A-Z] ?\\d{4} ?[A-Z](?![A-Za-z0-9])`, 'g'),
    validate: () => 'format-only',
    priority: 3,
  },
  {
    category: 'email',
    // Allows a line break right after "@" or a dot, because long emails wrap.
    pattern: /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@\n?(?:[A-Za-z0-9-]+\.\n?)+[A-Za-z]{2,}(?![A-Za-z0-9-])/g,
    validate: () => 'format-only',
    priority: 4,
  },
  {
    category: 'phone_in',
    // Optional +91 / 0091 / 0 prefix, then a 10-digit mobile starting 6-9,
    // with any single spaces or hyphens between digits: 9876543210,
    // 98765 43210, 98765-43210, 987 654 3210.
    pattern: /(?<![\d+])(?:(?:\+|00)?91[ -]?|0)?[6-9](?:[ -]?\d){9}(?![\d-])/g,
    validate: (m) => {
      const d = m.replace(/\D/g, '').replace(/^(0091|91|0)(?=[6-9]\d{9}$)/, '');
      return d.length === 10 && !/^(\d)\1{9}$/.test(d) ? 'format-only' : null;
    },
    priority: 5,
  },
  {
    category: 'ssn_us',
    // Requires the AAA-GG-SSSS hyphen form; excludes ranges never issued.
    pattern: /(?<![\d-])(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}(?![\d-])/g,
    validate: () => 'format-only',
    priority: 6,
  },
  {
    category: 'dob',
    // Only dates next to a birth-date label (same line or the next line).
    // Dates on their own are everywhere in documents and mostly harmless.
    pattern: new RegExp(`(?<![A-Za-z])${DOB_LABEL}[^\\d\\n]{0,40}\\n?[^\\d\\n]{0,20}?(${DATE})(?!\\d)`, 'gd'),
    group: 1,
    validate: (m) => (plausibleDate(m) ? 'format-only' : null),
    priority: 7,
  },
  {
    category: 'name',
    // A capitalised name right after a "Name" label, e.g. "Employee name: Asha
    // Testuser" or a bilingual card label "नाम / Name" with the name below it.
    // A short junk line between label and value (OCR reads card borders as "|") is allowed.
    pattern: new RegExp(`(?<![A-Za-z])(?:${NAME_LABEL})(?![A-Za-z])[^\\n:]{0,20}?:?[ \\t]*(?:\\n[^A-Za-z\\n]{0,4})?\\n?[ \\t]*(${NAME_VALUE})`, 'gd'),
    group: 1,
    validate: (m) => {
      const words = m.toLowerCase().split(/\s+/);
      if (words.some((w) => NOT_NAME_WORDS.has(w.replace(/[^a-z]/g, '')))) return null;
      return 'format-only';
    },
    priority: 8,
  },
  {
    category: 'passport',
    // Indian passport: a letter (not Q, X or Z), then 7 digits, first and last not 0.
    pattern: new RegExp(`${L}[A-PR-WY][1-9]\\d ?\\d{4}[1-9]${R}`, 'g'),
    validate: () => 'format-only',
    priority: 9,
  },
  {
    category: 'voter_id',
    // EPIC number: 3 letters + 7 digits.
    pattern: new RegExp(`${L}[A-Z]{3}\\d{7}${R}`, 'g'),
    validate: () => 'format-only',
    priority: 9,
  },
  {
    category: 'driving_licence',
    // State code, RTO code, year of issue (19xx/20xx), 7-digit serial.
    pattern: new RegExp(`${L}[A-Z]{2}[ -]?\\d{2}[ -]?(?:19|20)\\d{2}[ -]?\\d{7}${R}`, 'g'),
    validate: () => 'format-only',
    priority: 9,
  },
  {
    category: 'vehicle',
    pattern: new RegExp(`${L}(?:(?:${VEHICLE_STATES})[ -]?\\d{1,2}[ -]?[A-Z]{1,3}[ -]?\\d{4}|\\d{2} ?BH ?\\d{4} ?[A-Z]{1,2})${R}`, 'g'),
    validate: () => 'format-only',
    priority: 10,
  },
  {
    category: 'abha',
    // Ayushman Bharat Health Account: 14 digits as 2-4-4-4.
    pattern: /(?<![\d-])\d{2}-\d{4}-\d{4}-\d{4}(?![\d-])/g,
    validate: () => 'format-only',
    priority: 10,
  },
  {
    category: 'iban',
    pattern: new RegExp(`${L}[A-Z]{2}\\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?${R}`, 'g'),
    validate: (m) => (ibanValid(m) ? 'format-and-checksum' : null),
    priority: 2.6,
  },
  {
    category: 'upi',
    // handle@bank, with no dot after the @ (that would be an email).
    pattern: /(?<![\w.@-])[A-Za-z0-9._-]{2,64}@[A-Za-z]{2,32}(?![\w.@-])/g,
    validate: () => 'format-only',
    priority: 4.5,
  },
  {
    category: 'ifsc',
    // Bank branch code: 4 letters, a zero, then 6 letters or digits. Not secret
    // by itself, but next to an account number it names the exact branch.
    pattern: new RegExp(`${L}[A-Z]{4}0[A-Z0-9]{6}${R}`, 'g'),
    validate: () => 'format-only',
    priority: 4.6,
  },
  {
    category: 'demat',
    pattern: labelled(DP_LABELS, 'IN ?\\d{6}|\\d{8}'),
    group: 1,
    validate: () => 'format-only',
    priority: 0.8,
  },
  {
    category: 'demat',
    pattern: labelled(CLIENT_LABELS, ID_VALUE),
    group: 1,
    validate: (m) => (hasDigits(m, 4) && !isSpecificId(m) ? 'format-only' : null),
    // A label is stronger evidence than a shape, so labelled numbers win over
    // shape-only rules like cards (a bank account can pass the card checksum).
    priority: 0.8,
  },
  {
    category: 'account_id',
    pattern: labelled(ACCOUNT_LABELS, ID_VALUE),
    group: 1,
    validate: (m) => (hasDigits(m, 4) && !isSpecificId(m) ? 'format-only' : null),
    priority: 0.9,
  },
  {
    category: 'address',
    // Rest of the line after an "Address" label; if the label ends its line, the next line.
    pattern: new RegExp(`(?<![A-Za-z])(?:${ADDRESS_LABEL})(?![A-Za-z])[ \\t]*[:.-]?[ \\t]*\\n?[ \\t]*([^\\n]{8,160})`, 'gd'),
    group: 1,
    validate: (m) => (/[A-Za-z]{3}/.test(m) && /\\d|,/.test(m) ? 'format-only' : null),
    priority: 13,
  },
  {
    category: 'address',
    // Indian PIN code next to its label.
    pattern: labelled('PIN ?[Cc]ode|PIN|Pincode|PINCODE|[Pp]in ?[Cc]ode|[Pp]ostal [Cc]ode', '[1-9]\\d{2} ?\\d{3}'),
    group: 1,
    validate: () => 'format-only',
    priority: 13,
  },
  {
    category: 'masked_id',
    // Partly hidden IDs like HBXXXXXX6H or ****1234 still identify people when combined.
    pattern: /(?<![A-Za-z0-9*•])(?=[A-Za-z0-9*•]*[0-9])(?=[A-Za-z0-9*•]*(?:[Xx]{4}|[*•]{4}))[A-Za-z0-9]{0,8}(?:[Xx*•]{4,})[A-Za-z0-9]{0,8}(?![A-Za-z0-9*•])/g,
    validate: (m) => (m.length >= 6 && m.length <= 24 ? 'format-only' : null),
    priority: 14,
  },
  {
    category: 'long_number',
    // Any other run of 9 or more digits: account numbers without a label,
    // reference numbers. Last priority, so every named rule wins first.
    pattern: /(?<![\d.,/-])\d{9,18}(?![\d.,/-])/g,
    validate: (m) => (/^(\d)\1+$/.test(m) ? null : 'format-only'),
    priority: 20,
  },
  {
    category: 'pan',
    // OCR only: a 10-character token that is a PAN once look-alikes are fixed.
    pattern: /(?<![A-Za-z0-9|])[A-Za-z0-9|]{5} ?[A-Za-z0-9|]{4} ?[A-Za-z0-9|](?![A-Za-z0-9|])/g,
    validate: (m) => (ocrPan(m) && !/^[A-Z]{3}[A-Z]{2}\d{4}[A-Z]$/.test(m.replace(/\s/g, '')) ? 'format-only' : null),
    priority: 3.1,
    ocrOnly: true,
  },
  {
    category: 'aadhaar',
    // OCR only: 12 digits in 4-4-4 groups, with look-alike letters read as digits.
    pattern: /(?<![A-Za-z0-9|])[0-9OoDQIl|ZSBG]{4}[ -]?[0-9OoDQIl|ZSBG]{4}[ -]?[0-9OoDQIl|ZSBG]{4}(?![A-Za-z0-9|])/g,
    validate: (m) => (ocrAadhaar(m) ? 'format-and-checksum' : null),
    priority: 2.1,
    ocrOnly: true,
  },
  {
    category: 'name',
    // OCR only: on ID cards the "Name" label is often unreadable (small,
    // bilingual, patterned background), but the name itself is a line of 2-4
    // capitalised words. Card headings are excluded.
    pattern: /(?<=^|\n)[ \t]*([A-Z]{2,}(?: [A-Z]{1,}\.?){1,3})[ \t]*[^A-Za-z\n]{0,3}(?=\n|$)/gd,
    group: 1,
    validate: (m) => {
      const words = m.replace(/\./g, '').split(' ');
      if (words.some((w) => CARD_WORDS.has(w))) return null;
      return words.filter((w) => w.length >= 2).length >= 2 ? 'format-only' : null;
    },
    priority: 8.5,
    ocrOnly: true,
    evidence: 'Capitals on a card',
  },
];
```

## `src/detect/validators.ts`

```ts
/**
 * Checksum validators. A checksum is a digit calculated from the other digits,
 * built into some identifiers so typos can be caught. If the maths doesn't
 * work out, the number is almost certainly not a real identifier of that type.
 * If it does work out, that's evidence, not proof: random numbers pass by chance
 * (1 in 10 for both checks here).
 */

const digitsOnly = (s: string) => s.replace(/\D/g, '');

/** Luhn check, used by payment card numbers. */
export function luhnValid(input: string): boolean {
  const digits = digitsOnly(input);
  if (digits.length < 12) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (double) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    double = !double;
  }
  return sum % 10 === 0;
}

// Verhoeff algorithm tables (dihedral group D5), used by Aadhaar.
const D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

/** Verhoeff check over a full number including its check digit. */
export function verhoeffValid(input: string): boolean {
  const digits = digitsOnly(input);
  if (digits.length === 0) return false;
  let c = 0;
  const rev = digits.split('').reverse();
  for (let i = 0; i < rev.length; i++) c = D[c][P[i % 8][Number(rev[i])]];
  return c === 0;
}

/**
 * Aadhaar: 12 digits, first digit 2-9, valid Verhoeff check digit.
 * Also rejects all-same digits (like 2222 2222 2222), which are placeholders.
 */
export function aadhaarValid(input: string): boolean {
  const d = digitsOnly(input);
  return d.length === 12 && /^[2-9]/.test(d) && !/^(\d)\1{11}$/.test(d) && verhoeffValid(d);
}

/**
 * PAN structure: AAAAA9999A. The 4th letter is the holder type:
 * P person, C company, H Hindu undivided family, F firm, A association,
 * T trust, B body of individuals, L local authority, J artificial juridical
 * person, G government. PAN has no public checksum.
 */
export const PAN_HOLDER_TYPES = 'PCHFATBLJG';

const BASE36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * GSTIN check character (the 15th). Each of the first 14 characters is
 * turned into a number 0-35, alternately multiplied by 1 and 2, and the
 * base-36 digits of each product are added up. Published by GSTN.
 */
export function gstinValid(input: string): boolean {
  const s = input.replace(/\s/g, '').toUpperCase();
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(s)) return false;
  const state = Number(s.slice(0, 2));
  if (!((state >= 1 && state <= 38) || state === 97 || state === 99)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = BASE36.indexOf(s[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return BASE36[(36 - (sum % 36)) % 36] === s[14];
}

/** IBAN check (ISO 13616): move the first four characters to the end, letters become 10-35, mod 97 must be 1. */
export function ibanValid(input: string): boolean {
  const s = input.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const moved = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of moved) {
    const v = BASE36.indexOf(ch);
    for (const d of String(v)) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
}

/** At least this many digits, so labels followed by words ("Account Type") are skipped. */
export const hasDigits = (s: string, n: number) => (s.match(/\d/g)?.length ?? 0) >= n;
```

## `src/detect/ocrScan.ts`

```ts
import { toUnrotatedRect, toDisplayedRect } from '../geometry/coords';
import { recognizeWords, type OcrWord } from '../ocr/ocr';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { RENDER_ANNOTATIONS } from '../pdf/render';
import type { TextRun } from '../pdf/text';
import type { DetectionCandidate } from '../types/detection';
import type { PageInfo } from '../types/pdf';
import type { NormalizedRect } from '../types/redaction';
import { detectOnPage } from './match';
import { prepareForOcr } from '../ocr/prepare';

/** OCR works best around 300 DPI; we cap the image size to protect memory. */
const OCR_DPI = 300;
const OCR_MAX_SIDE = 4000;
/**
 * Phones get a smaller cap. A 4000-pixel page is about 60 MB of pixels, and
 * with the copies OCR makes, a phone browser can run out of memory and reload
 * the tab (which looks like being thrown back to the start).
 */
const OCR_MAX_SIDE_LOW_MEMORY = 2600;

function maxSide(): number {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return phone || (memory !== undefined && memory <= 4) ? OCR_MAX_SIDE_LOW_MEMORY : OCR_MAX_SIDE;
}

/**
 * Converts OCR words (pixel boxes in an image of the displayed page) into the
 * same TextRun shape that PDF text uses, so the SAME detection rules run on
 * both. We pretend the image is a "page" with y pointing up, which is what
 * the rules' coordinate helper expects.
 */
export function wordsToRuns(words: OcrWord[], imageHeight: number, offsetX = 0, offsetY = 0): TextRun[] {
  return words.map((w) => ({
    str: w.text,
    box: { left: w.x0 + offsetX, right: w.x1 + offsetX, bottom: imageHeight - (w.y1 + offsetY), top: imageHeight - (w.y0 + offsetY) },
    size: Math.max(1, w.y1 - w.y0),
    hasEOL: w.endOfLine,
    isWord: true,
  }));
}

export interface OcrTarget {
  page: PageInfo;
  /** Areas to read, in stored page fractions. Undefined = the whole page. */
  regions?: NormalizedRect[];
}

/**
 * Renders each target page, reads it with OCR (whole page, or just its image
 * areas), and runs the normal detection rules on the result.
 */
export async function ocrDetect(
  doc: PDFDocumentProxy,
  targets: OcrTarget[],
  opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void; deep?: boolean } = {},
): Promise<DetectionCandidate[]> {
  const out: DetectionCandidate[] = [];
  for (let t = 0; t < targets.length; t++) {
    if (opts.signal?.aborted) throw new DOMException('OCR cancelled', 'AbortError');
    opts.onProgress?.(t, targets.length);
    const { page, regions } = targets[t];
    const sideways = page.rotation === 90 || page.rotation === 270;
    const [wPt, hPt] = sideways ? [page.heightPt, page.widthPt] : [page.widthPt, page.heightPt];
    const scale = Math.min(OCR_DPI / 72, maxSide() / Math.max(wPt, hPt));

    const pdfPage = await doc.getPage(page.index + 1);
    const canvas = document.createElement('canvas');
    try {
      const viewport = pdfPage.getViewport({ scale, rotation: page.rotation });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await pdfPage.render({ canvas, canvasContext: ctx, viewport, annotationMode: RENDER_ANNOTATIONS }).promise;

      const W = canvas.width;
      const H = canvas.height;
      const areas = (regions ?? [{ x: 0, y: 0, width: 1, height: 1 }]).map((r) => toDisplayedRect(r, page.rotation));
      const runs: TextRun[] = [];
      for (const a of areas) {
        const sx = Math.max(0, Math.floor(a.x * W));
        const sy = Math.max(0, Math.floor(a.y * H));
        const sw = Math.min(W - sx, Math.ceil(a.width * W));
        const sh = Math.min(H - sy, Math.ceil(a.height * H));
        if (sw < 20 || sh < 20) continue;
        // The whole page is read as it is; only smaller areas are copied out.
        const whole = sx === 0 && sy === 0 && sw === W && sh === H;
        const crop = whole ? canvas : document.createElement('canvas');
        if (!whole) {
          crop.width = sw;
          crop.height = sh;
          crop.getContext('2d')!.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
        }
        const prepared = prepareForOcr(crop);
        try {
          const raw = await recognizeWords(prepared.canvas, { sparse: opts.deep });
          // Back to the crop's own pixels if it was enlarged.
          const k = prepared.scale;
          const words = raw.map((w) => ({ ...w, x0: w.x0 / k, x1: w.x1 / k, y0: w.y0 / k, y1: w.y1 / k }));
          runs.push(...wordsToRuns(words, H, sx, sy));
          if (runs.length) runs[runs.length - 1].hasEOL = true;
        } finally {
          if (!whole) {
            crop.width = 0;
            crop.height = 0;
          }
          if (prepared.canvas !== crop) {
            prepared.canvas.width = 0;
            prepared.canvas.height = 0;
          }
        }
      }
      const view: [number, number, number, number] = [0, 0, W, H];
      for (const c of detectOnPage(runs, view, page.index, opts.deep ? 'deep' : 'ocr')) {
        // detectOnPage returns rects in displayed-image fractions; store them unrotated.
        out.push({ ...c, rects: c.rects.map((r) => toUnrotatedRect(r, page.rotation)), fromImage: true });
      }
    } finally {
      canvas.width = 0;
      canvas.height = 0;
      pdfPage.cleanup();
    }
  }
  opts.onProgress?.(targets.length, targets.length);
  return out;
}
```

## `src/detect/barcodes.ts`

```ts
import { clampRect, toUnrotatedRect } from '../geometry/coords';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { RENDER_ANNOTATIONS } from '../pdf/render';
import type { DetectionCandidate } from '../types/detection';
import type { PageInfo, Rotation } from '../types/pdf';
import type { NormalizedRect } from '../types/redaction';

/** About 144 DPI: enough for printed QR codes, small enough to be quick. */
const BARCODE_SCALE = 2;
const BARCODE_MAX_SIDE = 3000;

/** 2D codes can hold a lot (an Aadhaar QR holds the whole card), so we name them apart. */
const TWO_D = new Set(['QRCode', 'MicroQRCode', 'rMQRCode', 'DataMatrix', 'Aztec', 'PDF417', 'MaxiCode']);

export function describeFormat(format: string): string {
  if (format === 'QRCode' || format === 'MicroQRCode' || format === 'rMQRCode') return 'QR code';
  if (TWO_D.has(format)) return `2D code (${format})`;
  return `Barcode (${format})`;
}

export interface Pt {
  x: number;
  y: number;
}

/**
 * Turns the four corner points zxing reports (pixels of the displayed page
 * image) into a padded box in stored page fractions. Corners can be skewed or
 * rotated, so we take their bounding box, then pad by 8% of the code's size
 * plus 4 pixels, so the box always covers the whole symbol.
 */
export function cornersToRect(points: Pt[], imageW: number, imageH: number, rotation: Rotation): NormalizedRect {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pad = Math.max(x1 - x0, y1 - y0) * 0.08 + 4;
  const displayed = clampRect({
    x: (x0 - pad) / imageW,
    y: (y0 - pad) / imageH,
    width: (x1 - x0 + 2 * pad) / imageW,
    height: (y1 - y0 + 2 * pad) / imageH,
  });
  return toUnrotatedRect(displayed, rotation);
}

/** Short, local-only preview of what the code contains, so the user can judge it. */
export function previewContent(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return '';
  return flat.length > 40 ? `${flat.slice(0, 40)}…` : flat;
}

type Reader = typeof import('zxing-wasm/reader');
let readerPromise: Promise<Reader> | null = null;

/**
 * Loads the barcode reader on first use. Its WebAssembly file is served from
 * our own site (public/barcode); the library's default is a CDN, which we
 * must never contact.
 */
function getReader(): Promise<Reader> {
  readerPromise ??= import('zxing-wasm/reader').then((mod) => {
    mod.prepareZXingModule({
      overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? new URL('barcode/zxing_reader.wasm', document.baseURI).href : prefix + path) },
      fireImmediately: false,
    });
    return mod;
  });
  return readerPromise;
}

/** Downloads and starts the reader early (small: about 1 MB), so it also works if the connection drops later. */
export async function warmBarcodeReader(): Promise<void> {
  const reader = await getReader();
  await reader.readBarcodes(new ImageData(1, 1), {});
}

/** Renders one page and looks for any QR code or barcode on it. */
export async function findBarcodesOnPage(doc: PDFDocumentProxy, page: PageInfo): Promise<DetectionCandidate[]> {
  const reader = await getReader();
  const sideways = page.rotation === 90 || page.rotation === 270;
  const [wPt, hPt] = sideways ? [page.heightPt, page.widthPt] : [page.widthPt, page.heightPt];
  const scale = Math.min(BARCODE_SCALE, BARCODE_MAX_SIDE / Math.max(wPt, hPt));
  const pdfPage = await doc.getPage(page.index + 1);
  const canvas = document.createElement('canvas');
  try {
    const viewport = pdfPage.getViewport({ scale, rotation: page.rotation });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await pdfPage.render({ canvas, canvasContext: ctx, viewport, annotationMode: RENDER_ANNOTATIONS }).promise;
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const results = await reader.readBarcodes(image, { tryHarder: true, maxNumberOfSymbols: 32 });
    return results
      .filter((r) => r.isValid)
      .map((r, k) => {
        const { topLeft, topRight, bottomLeft, bottomRight } = r.position;
        const preview = previewContent(r.text);
        return {
          id: `barcode-${page.index}-${k}`,
          page: page.index,
          category: 'barcode' as const,
          matchedText: preview ? `${describeFormat(r.format)}: ${preview}` : describeFormat(r.format),
          rects: [cornersToRect([topLeft, topRight, bottomLeft, bottomRight], canvas.width, canvas.height, page.rotation)],
          validation: 'format-and-checksum' as const,
        };
      });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    pdfPage.cleanup();
  }
}
```

## `src/ocr/ocr.ts`

```ts
/**
 * Local OCR (optical character recognition): reading text out of pixels.
 *
 * Uses Tesseract, an open-source OCR engine, compiled to WebAssembly so it
 * runs inside the browser. Its files (about 7 MB) are served from Redacty's
 * own site. On computers they are fetched in the background after the page
 * loads (see main.tsx); on phones, the first time a scan is opened. Nothing is
 * cached in browser storage (cacheMethod: 'none'), and no image leaves
 * the device.
 */
export interface OcrWord {
  text: string;
  /** Box in the image's pixels. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** True for the last word on a line. */
  endOfLine: boolean;
  confidence: number;
}

type TesseractWorker = Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>;

let workerPromise: Promise<TesseractWorker> | null = null;

function assetUrl(path: string) {
  return new URL(`ocr/${path}`, document.baseURI).href;
}

export function getOcrWorker(onProgress?: (p: number) => void): Promise<TesseractWorker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      // Loaded on demand, so users who never need OCR never download it.
      const { createWorker, OEM } = await import('tesseract.js');
      return createWorker('eng', OEM.LSTM_ONLY, {
        workerPath: assetUrl('worker.min.js'),
        corePath: assetUrl('core'),
        langPath: assetUrl('lang'),
        cacheMethod: 'none',
        workerBlobURL: false,
        gzip: true,
        logger: (m) => {
          if (m.status === 'loading language traineddata' || m.status === 'loading tesseract core') onProgress?.(m.progress);
        },
      });
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

export async function terminateOcr() {
  const w = workerPromise;
  workerPromise = null;
  if (w) await (await w).terminate();
}

/**
 * Reads the words in an image. `sparse` switches the engine to "find as much
 * text as possible in no particular order" (page segmentation mode 11), which
 * suits ID cards, forms and stamps better than its default column layout.
 */
export async function recognizeWords(canvas: HTMLCanvasElement, opts: { sparse?: boolean } = {}): Promise<OcrWord[]> {
  const worker = await getOcrWorker();
  await worker.setParameters({ tessedit_pageseg_mode: (opts.sparse ? '11' : '3') as never });
  const { data } = await worker.recognize(canvas, {}, { blocks: true, text: false });
  const words: OcrWord[] = [];
  for (const block of data.blocks ?? []) {
    for (const para of block.paragraphs) {
      for (const line of para.lines) {
        line.words.forEach((w, i) => {
          if (!w.text.trim()) return;
          words.push({
            text: w.text,
            x0: w.bbox.x0,
            y0: w.bbox.y0,
            x1: w.bbox.x1,
            y1: w.bbox.y1,
            endOfLine: i === line.words.length - 1,
            confidence: w.confidence,
          });
        });
      }
    }
  }
  return words;
}
```

## `src/export/exportPipeline.ts`

```ts
import { toCanvasPixels } from '../geometry/coords';
import { RENDER_ANNOTATIONS } from '../pdf/render';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { PageInfo } from '../types/pdf';
import type { RedactionRect } from '../types/redaction';
import { QUALITY_DPI, QUALITY_JPEG, type ExportPage, type ExportProgress, type ExportQuality, type ExportResult } from '../types/export';
import { addImagePage, createOutputDocument, saveOutput } from './build';
import { burnRedactions, verifyBurned } from './burn';
import { verifyOutput } from './verify';
import { safeOutputName, tidyFileName } from './outputName';

export { safeOutputName } from './outputName';

/**
 * The largest canvas we create during export. iOS Safari refuses canvases
 * above ~16.7 million pixels and returns a blank image instead of an error,
 * so we stay below it and lower the resolution for very large pages.
 */
export const MAX_EXPORT_PIXELS = 16_000_000;

export type ExportErrorKind = 'cancelled' | 'render-failed' | 'burn-failed' | 'verification-failed' | 'unknown';

export class ExportError extends Error {
  readonly kind: ExportErrorKind;
  constructor(message: string, kind: ExportErrorKind) {
    super(message);
    this.name = 'ExportError';
    this.kind = kind;
  }
}

/** Points-per-inch is 72, so scale = dpi / 72, reduced if the canvas would be too large. */
export function exportScale(widthPt: number, heightPt: number, dpi: number, maxPixels = MAX_EXPORT_PIXELS): number {
  const scale = dpi / 72;
  const pixels = widthPt * scale * heightPt * scale;
  return pixels <= maxPixels ? scale : Math.sqrt(maxPixels / (widthPt * heightPt));
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject) : reject(new Error('Could not encode page image'))),
      'image/jpeg',
      quality,
    );
  });
}

export interface ExportOptions {
  proxy: PDFDocumentProxy;
  sourcePages: PageInfo[];
  pages: ExportPage[];
  boxes: RedactionRect[];
  quality: ExportQuality;
  fileName: string;
  /** The name the person chose in the export dialog, if any. */
  outputName?: string;
  signal?: AbortSignal;
  onProgress?: (p: ExportProgress) => void;
}

/**
 * Destructive export, one page at a time:
 *   render page to pixels -> paint boxes black -> check they're black ->
 *   encode as JPEG -> add to a brand-new PDF -> free the canvas.
 * Then reopen the result and verify it. Any failure stops the export; we
 * never hand over a partial or unverified file.
 */
export async function exportRedactedPdf(o: ExportOptions): Promise<ExportResult> {
  const check = () => {
    if (o.signal?.aborted) throw new ExportError('Export cancelled', 'cancelled');
  };
  const out = await createOutputDocument();
  let minDpi = Infinity;

  for (let i = 0; i < o.pages.length; i++) {
    check();
    o.onProgress?.({ phase: 'rendering', done: i, total: o.pages.length });
    const { index, rotation } = o.pages[i];
    const info = o.sourcePages[index];
    const sideways = rotation === 90 || rotation === 270;
    const [wPt, hPt] = sideways ? [info.heightPt, info.widthPt] : [info.widthPt, info.heightPt];
    const scale = exportScale(wPt, hPt, QUALITY_DPI[o.quality]);
    minDpi = Math.min(minDpi, Math.round(scale * 72));

    const canvas = document.createElement('canvas');
    try {
      const page = await o.proxy.getPage(index + 1);
      const viewport = page.getViewport({ scale, rotation });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx || canvas.width === 0 || canvas.height === 0) {
        throw new ExportError(`Your device could not create an image for page ${index + 1}`, 'render-failed');
      }
      // White background first: PDF pages without a background would
      // otherwise become black when encoded as JPEG.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      try {
        await page.render({ canvas, canvasContext: ctx, viewport, annotationMode: RENDER_ANNOTATIONS, background: 'rgb(255,255,255)' }).promise;
      } catch (err) {
        throw new ExportError(`Page ${index + 1} could not be drawn: ${(err as Error).message}`, 'render-failed');
      } finally {
        page.cleanup();
      }
      check();

      const pageInfo = { ...info, rotation };
      const pixelRects = o.boxes.filter((b) => b.page === index).map((b) => toCanvasPixels(b.rect, pageInfo, scale * (canvas.width / viewport.width)));
      burnRedactions(ctx, pixelRects);
      if (!verifyBurned(ctx, pixelRects)) {
        throw new ExportError(`Redaction on page ${index + 1} could not be confirmed`, 'burn-failed');
      }

      const jpeg = await canvasToJpeg(canvas, QUALITY_JPEG[o.quality]);
      check();
      await addImagePage(out, jpeg, wPt, hPt);
    } finally {
      // Release pixel memory immediately; on phones this is what keeps
      // a 50-page export from crashing the tab.
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  o.onProgress?.({ phase: 'building', done: o.pages.length, total: o.pages.length });
  const bytes = await saveOutput(out);
  check();

  o.onProgress?.({ phase: 'verifying', done: o.pages.length, total: o.pages.length });
  const verification = await verifyOutput(bytes, o.pages, o.sourcePages);
  if (!verification.passed) {
    const failed = verification.checks.filter((c) => !c.passed).map((c) => c.label).join('; ');
    throw new ExportError(`The redacted file failed its safety checks: ${failed}`, 'verification-failed');
  }

  return {
    bytes,
    fileName: o.outputName ? tidyFileName(o.outputName) : safeOutputName(o.fileName),
    pageCount: o.pages.length,
    minDpi: Number.isFinite(minDpi) ? minDpi : 0,
    verification,
  };
}
```

## `src/export/burn.ts`

```ts
import type { NormalizedRect } from '../types/redaction';

/**
 * Turns a box (in canvas pixels, possibly fractional) into whole pixels,
 * rounding OUTWARD and adding a safety margin.
 *
 * Why: if a box edge falls at pixel 103.4 and we filled from 103, pixel 103
 * would be only partly covered and anti-aliased text in it could stay faintly
 * visible. Rounding outward means every pixel the box touches becomes black.
 */
export function snapOutward(r: NormalizedRect, canvasWidth: number, canvasHeight: number, marginPx = 1) {
  const x1 = Math.max(0, Math.floor(r.x - marginPx));
  const y1 = Math.max(0, Math.floor(r.y - marginPx));
  const x2 = Math.min(canvasWidth, Math.ceil(r.x + r.width + marginPx));
  const y2 = Math.min(canvasHeight, Math.ceil(r.y + r.height + marginPx));
  return { x: x1, y: y1, width: Math.max(0, x2 - x1), height: Math.max(0, y2 - y1) };
}

/**
 * Paints boxes into the page image. This is the moment information is
 * destroyed: the pixels underneath are overwritten, not hidden.
 */
export function burnRedactions(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, pixelRects: NormalizedRect[]) {
  const { width, height } = ctx.canvas;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000000';
  for (const r of pixelRects) {
    const s = snapOutward(r, width, height);
    if (s.width > 0 && s.height > 0) ctx.fillRect(s.x, s.y, s.width, s.height);
  }
  ctx.restore();
}

/** Confirms every pixel inside each box is pure black (used right after burning). */
export function verifyBurned(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, pixelRects: NormalizedRect[]): boolean {
  const { width, height } = ctx.canvas;
  for (const r of pixelRects) {
    const s = snapOutward(r, width, height);
    if (s.width === 0 || s.height === 0) continue;
    const data = ctx.getImageData(s.x, s.y, s.width, s.height).data;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] !== 0 || data[i + 1] !== 0 || data[i + 2] !== 0 || data[i + 3] !== 255) return false;
    }
  }
  return true;
}
```

## `src/export/build.ts`

```ts
import { PDFDict, PDFDocument, PDFName } from '@cantoo/pdf-lib';

/**
 * Builds the output PDF from scratch.
 *
 * The new document is created empty. We never load or copy the original
 * PDF into it, so none of its text, fonts, metadata, annotations, form
 * fields, attachments, bookmarks or scripts can come along.
 * Each page is a single image the same size as the original page.
 */
export async function createOutputDocument() {
  // updateMetadata: false stops pdf-lib from writing its own Producer,
  // Creator and timestamps. We set only a neutral Producer below.
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.setProducer('Redacty');
  return doc;
}

export async function addImagePage(doc: PDFDocument, jpegBytes: Uint8Array, widthPt: number, heightPt: number) {
  const image = await doc.embedJpg(jpegBytes);
  const page = doc.addPage([widthPt, heightPt]);
  page.drawImage(image, { x: 0, y: 0, width: widthPt, height: heightPt });
}

/**
 * pdf-lib adds an empty font list and an empty annotation list to every page
 * it creates. They're harmless, but removing them keeps the output minimal and
 * lets our checks be strict: the final file must contain no /Font and no
 * /Annots at all.
 */
function stripEmptyPageEntries(doc: PDFDocument) {
  for (const page of doc.getPages()) {
    page.node.delete(PDFName.of('Annots'));
    const resources = page.node.Resources();
    if (resources instanceof PDFDict) {
      for (const key of ['Font', 'ExtGState']) {
        const entry = resources.get(PDFName.of(key));
        if (entry instanceof PDFDict && entry.keys().length === 0) resources.delete(PDFName.of(key));
      }
    }
  }
}

export async function saveOutput(doc: PDFDocument): Promise<Uint8Array> {
  stripEmptyPageEntries(doc);
  // Object streams off: a plainer file structure that is easy to inspect
  // with any tool, which helps users and testers audit the output.
  return doc.save({ useObjectStreams: false });
}
```

## `src/export/verify.ts`

```ts
import { openPdf } from '../pdf/load';
import type { ExportPage, VerificationCheck, VerificationResult } from '../types/export';
import type { PageInfo } from '../types/pdf';

/**
 * Independent checks on the finished file. "Export succeeded" is not proof
 * that redaction worked, so we reopen the output as a stranger would and
 * inspect it.
 */
const FORBIDDEN_STRUCTURES: [string, string][] = [
  ['/Annots', 'annotations'],
  ['/AcroForm', 'form fields'],
  ['/JavaScript', 'JavaScript'],
  ['/JS', 'JavaScript'],
  ['/EmbeddedFile', 'attachments'],
  ['/Outlines', 'bookmarks'],
  ['/Metadata', 'XMP metadata'],
  ['/OpenAction', 'automatic actions'],
  ['/Font', 'fonts (text)'],
];

/** Removes the contents of every stream...endstream block (image data). */
export function withoutStreams(raw: string): string {
  return raw.replace(/stream\r?\n[\s\S]*?\r?\nendstream/g, 'stream endstream');
}

const ALLOWED_INFO_KEYS = new Set(['Producer']);

export async function verifyOutput(bytes: Uint8Array, pages: ExportPage[], sourcePages: PageInfo[]): Promise<VerificationResult> {
  const checks: VerificationCheck[] = [];
  let opened;
  try {
    opened = await openPdf(bytes, { fileName: 'output.pdf' });
    checks.push({ id: 'opens', label: 'The redacted PDF opens correctly', passed: true });
  } catch (err) {
    checks.push({ id: 'opens', label: 'The redacted PDF opens correctly', passed: false, detail: String(err) });
    return { passed: false, checks };
  }

  try {
    const proxy = opened.proxy;
    checks.push({
      id: 'page-count',
      label: `It has the expected ${pages.length} ${pages.length === 1 ? 'page' : 'pages'}`,
      passed: proxy.numPages === pages.length,
      detail: proxy.numPages === pages.length ? undefined : `Found ${proxy.numPages}`,
    });

    // Same size and orientation as each original page (as displayed).
    let sizesOk = proxy.numPages === pages.length;
    for (let i = 0; sizesOk && i < pages.length; i++) {
      const src = sourcePages[pages[i].index];
      const sideways = pages[i].rotation === 90 || pages[i].rotation === 270;
      const [ew, eh] = sideways ? [src.heightPt, src.widthPt] : [src.widthPt, src.heightPt];
      const out = opened.info.pages[i];
      sizesOk = Math.abs(out.widthPt - ew) < 0.5 && Math.abs(out.heightPt - eh) < 0.5 && out.rotation === 0;
    }
    checks.push({ id: 'page-sizes', label: 'Page sizes and orientation match the original', passed: sizesOk });

    let textChars = 0;
    for (let i = 1; i <= proxy.numPages; i++) {
      const page = await proxy.getPage(i);
      const content = await page.getTextContent();
      for (const item of content.items) if ('str' in item) textChars += item.str.replace(/\s/g, '').length;
      page.cleanup();
    }
    checks.push({
      id: 'no-text',
      label: 'No searchable or copyable text remains',
      passed: textChars === 0,
      detail: textChars ? `${textChars} characters of text found` : undefined,
    });

    const { info, metadata } = (await proxy.getMetadata()) as { info: Record<string, unknown>; metadata: unknown };
    const extraKeys = Object.keys(info).filter(
      (k) => !ALLOWED_INFO_KEYS.has(k) && !['PDFFormatVersion', 'Language', 'EncryptFilterName', 'IsLinearized', 'IsAcroFormPresent', 'IsXFAPresent', 'IsCollectionPresent', 'IsSignaturesPresent'].includes(k),
    );
    const metaOk = extraKeys.length === 0 && !metadata && info.Producer === 'Redacty';
    checks.push({
      id: 'no-metadata',
      label: 'Original document details (title, author, dates, XMP) were not carried over',
      passed: metaOk,
      detail: metaOk ? undefined : `Unexpected: ${extraKeys.join(', ') || 'XMP metadata'}`,
    });

    // Look only at the PDF's structure, not inside image data: compressed
    // image bytes are random and can contain "/JS" by pure chance.
    const raw = withoutStreams(new TextDecoder('latin1').decode(bytes));
    const found = FORBIDDEN_STRUCTURES.filter(([key]) => new RegExp(`${key.replace('/', '\\/')}(?![A-Za-z])`).test(raw)).map(([, label]) => label);
    checks.push({
      id: 'no-active-content',
      label: 'No annotations, form fields, attachments, scripts, bookmarks or fonts',
      passed: found.length === 0,
      detail: found.length ? `Found: ${[...new Set(found)].join(', ')}` : undefined,
    });
  } finally {
    await opened.close();
  }
  return { passed: checks.every((c) => c.passed), checks };
}
```

## `src/export/outputName.ts`

```ts
import { findMatches } from '../detect/match';

/**
 * The output file's name. File names often carry the very details being
 * redacted ("Asha_PAN_ABCPT1234Q.pdf"), so if the same detection rules find
 * anything in the name, we use a neutral name instead.
 */
export function safeOutputName(original: string): string {
  const base = original.replace(/\.pdf$/i, '');
  const spaced = base.replace(/[_]+/g, ' ');
  if (findMatches(spaced).length > 0 || findMatches(base).length > 0) return 'redacted-document.pdf';
  return `${plain(base) || 'document'}-redacted.pdf`;
}

/** Keeps it a plain, portable file name. */
function plain(name: string): string {
  // oxlint-disable-next-line no-control-regex -- control characters are exactly what we strip
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[-\s.]+|[-\s]+$/g, '').slice(0, 120);
}

/** A name typed by the person: made safe for every system, always ending in .pdf. */
export function tidyFileName(typed: string): string {
  const base = plain(typed.trim().replace(/\.pdf$/i, ''));
  return `${base || 'redacted-document'}.pdf`;
}

/** True if the name seems to contain a detail the rules would flag (a PAN, a phone number…). */
export function nameLooksPrivate(name: string): boolean {
  const base = name.replace(/\.pdf$/i, '');
  return findMatches(base).length > 0 || findMatches(base.replace(/_+/g, ' ')).length > 0;
}
```

## `src/ui/components/ExportDialog.tsx`

```tsx
import { useRef, useState } from 'react';
import { useFocusTrap } from '../useFocusTrap';
import type { ExportProgress, ExportQuality } from '../../types/export';
import { btn, link, notice } from '../kit';
import { nameLooksPrivate, safeOutputName } from '../../export/outputName';

interface Props {
  /** The original file's name; the suggested output name is made from it. */
  fileName: string;
  pageCount: number;
  boxCount: number;
  pendingSuggestions: number;
  progress: ExportProgress | null;
  error: string | null;
  onStart: (quality: ExportQuality, outputName: string) => void;
  onCancel: () => void;
  onClose: () => void;
  /** Close the dialog and open the review list. */
  onReview: () => void;
}

/**
 * Says exactly what export will do, then shows real progress (the bar only
 * moves when a page has been redacted), then any error.
 */
export function ExportDialog({ fileName, pageCount, boxCount, pendingSuggestions, progress, error, onStart, onCancel, onClose, onReview }: Props) {
  const [quality, setQuality] = useState<ExportQuality>('balanced');
  const [name, setName] = useState(() => safeOutputName(fileName));
  const namePrivate = nameLooksPrivate(name);
  const box = useRef<HTMLDivElement>(null);
  const running = progress !== null && !error;
  const fraction = progress ? (progress.phase === 'rendering' ? progress.done : progress.total) / Math.max(1, progress.total) : 0;
  useFocusTrap(box, { onEscape: running ? undefined : onClose });
  const pages = (n: number) => `${n} ${n === 1 ? 'page' : 'pages'}`;

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-night/80 sm:items-center sm:p-4" role="presentation">
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-title"
        className="fade-in max-h-[92vh] w-full max-w-md overflow-y-auto border-t-[6px] border-manila bg-paper p-6 shadow-[0_20px_48px_rgb(0_0_0/0.45)]"
      >
        <p className="tw-label text-ink-2">Final step</p>
        <h2 id="export-title" className="mt-1 text-[22px] font-bold tracking-[-0.012em]">
          Create redacted PDF
        </h2>

        {error ? (
          <>
            <p role="alert" className={`${notice.error} mt-4`}>
              {error}
            </p>
            <p className="mt-3 text-ink-2">No file was created. Your boxes are unchanged.</p>
            <div className="mt-6 flex justify-end">
              <button type="button" onClick={onClose} className={btn.secondary}>
                Back to editing
              </button>
            </div>
          </>
        ) : running ? (
          <div className="mt-4" role="status" aria-live="polite">
            <p data-testid="export-progress" className="sr-only">
              {progress.phase === 'rendering'
                ? `Redacting page ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…`
                : progress.phase === 'building'
                  ? 'Building the new PDF…'
                  : 'Checking the new file…'}
            </p>
            {/* Labour illusion, honestly: the three real stages, ticked off as they finish. */}
            <ol aria-hidden className="space-y-2.5">
              {(
                [
                  ['rendering', `Burning boxes into page ${Math.min(progress.done + 1, progress.total)} of ${progress.total}`, 'Boxes burned into every page'],
                  ['building', 'Building the new PDF', 'New PDF built'],
                  ['verifying', 'Checking the new file', 'Checked'],
                ] as const
              ).map(([phase, doing, done], i) => {
                const order = ['rendering', 'building', 'verifying'];
                const at = order.indexOf(progress.phase);
                const state = i < at ? 'done' : i === at ? 'doing' : 'todo';
                return (
                  <li key={phase} className={`flex items-center gap-3 ${state === 'todo' ? 'text-ink-2/70' : ''}`}>
                    <span
                      className={[
                        'flex size-6 shrink-0 items-center justify-center rounded-full border-2 text-[13px] font-bold',
                        state === 'done' ? 'stamp-in border-teal bg-teal text-white [--stamp-rot:0deg]' : state === 'doing' ? 'border-ink' : 'border-rule',
                      ].join(' ')}
                    >
                      {state === 'done' ? '✓' : state === 'doing' ? <span className="size-2 rounded-full bg-ink" /> : ''}
                    </span>
                    <span className={state === 'doing' ? 'font-semibold' : ''}>{state === 'done' ? done : `${doing}…`}</span>
                  </li>
                );
              })}
            </ol>
            {/* The progress bar is a redaction bar being drawn. */}
            <div className="mt-4 h-3 bg-shade">
              <div className="h-full bg-redact transition-[width] duration-150" style={{ width: `${fraction * 100}%` }} />
            </div>
            <div className="mt-6 flex justify-end">
              <button type="button" onClick={onCancel} className={btn.secondary}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="mt-2">
              {boxCount === 0
                ? `Nothing is marked, so ${pages(pageCount)} will be copied with nothing hidden.`
                : `${boxCount} ${boxCount === 1 ? 'box' : 'boxes'} will be burned into ${pages(pageCount)}.`}{' '}
              Every page becomes an image, so the new PDF has no text to copy or search.
            </p>
            <p className="mt-2 text-[14px] text-ink-2" data-testid="export-tradeoffs">
              It also won't have a password or a digital signature, even if this file does. If someone needs to check a
              signature, they'll need the original.
            </p>
            {pendingSuggestions > 0 && (
              <p className={`${notice.warn} mt-4`}>
                {pendingSuggestions} {pendingSuggestions === 1 ? 'suggestion has' : 'suggestions have'} not been reviewed and
                will not be redacted.{' '}
                <button type="button" onClick={onReview} className={link}>
                  Review them
                </button>
              </p>
            )}
            {boxCount === 0 && pendingSuggestions === 0 && (
              <p className={`${notice.warn} mt-4`}>You haven't redacted anything yet</p>
            )}
            <fieldset className="mt-5">
              <legend className="font-semibold">Quality</legend>
              {(
                [
                  ['balanced', 'Balanced', '150 DPI. Smaller file, fine for email and WhatsApp.'],
                  ['high', 'High resolution', '300 DPI. Sharper for printing, larger file.'],
                ] as const
              ).map(([value, label, hint]) => (
                <label key={value} className="mt-2 flex cursor-pointer gap-3 rounded-[var(--radius-ctl)] p-2.5 ring-1 ring-rule ring-inset has-checked:ring-2 has-checked:ring-ink">
                  <input type="radio" name="quality" value={value} checked={quality === value} onChange={() => setQuality(value)} className="mt-1 accent-ink" />
                  <span>
                    <span className="block font-medium">{label}</span>
                    <span className="block text-[13px] text-ink-2">{hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="mt-5 block">
              <span className="font-semibold">File name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                spellCheck={false}
                autoComplete="off"
                aria-describedby="file-name-hint"
                className="mt-1.5 block h-10 w-full rounded-[var(--radius-ctl)] bg-paper px-3 font-mono text-[14px] ring-1 ring-rule-strong ring-inset focus:ring-2 focus:ring-ink focus:outline-none"
              />
              <span id="file-name-hint" className={`mt-1 block text-[13px] ${namePrivate ? 'font-semibold text-error' : 'text-ink-2'}`}>
                {namePrivate
                  ? 'This name seems to contain a private detail. Change it before you share.'
                  : 'The name travels with the file. Take out anything private.'}
              </span>
            </label>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={onClose} className={btn.quiet}>
                Cancel
              </button>
              <button type="button" onClick={() => onStart(quality, name)} className={btn.gold}>
                Create redacted PDF
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
```

## `src/ui/components/OutputPreview.tsx`

```tsx
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { displayedSizePt, fitWidthScale } from '../../geometry/viewport';
import { openPdf, type OpenedPdf } from '../../pdf/load';
import type { ExportResult } from '../../types/export';
import { PageView } from './PageView';
import { btn } from '../kit';
import { BRAND } from '../../brand';
import { Icon } from '../Icon';
import type { VerificationCheck } from '../../types/export';
import { ShareBar } from './ShareBar';
import { useFocusTrap } from '../useFocusTrap';

interface Props {
  result: ExportResult;
  onBack: () => void;
}

/**
 * Final preview. It renders the OUTPUT file, not the editor overlay, so the
 * user sees exactly what the recipient will see.
 */
export function OutputPreview({ result, onBack }: Props) {
  const [doc, setDoc] = useState<OpenedPdf | null>(null);
  const [width, setWidth] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useFocusTrap(root, { onEscape: onBack });

  useEffect(() => {
    let live = true;
    let opened: OpenedPdf | null = null;
    openPdf(result.bytes, { fileName: result.fileName }).then((d) => {
      opened = d;
      if (live) setDoc(d);
      else void d.close();
    });
    return () => {
      live = false;
      void opened?.close();
    };
  }, [result]);

  /**
   * Saves the file. A fresh in-memory link is made for each click and released
   * a minute later. (A link made once and released when the screen closes
   * broke in development, where React mounts screens twice: the link was dead
   * before the click, and the browser saved nothing.)
   */
  function download() {
    const url = URL.createObjectURL(new Blob([result.bytes as BlobPart], { type: 'application/pdf' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = result.fileName;
    a.rel = 'noopener';
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setSaved(true);
  }

  /** The same bytes as a named file, for the device's share menu. */
  const file = useMemo(() => new File([result.bytes as BlobPart], result.fileName, { type: 'application/pdf' }), [result]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const sizeKb = result.bytes.length / 1024;
  const sizeLabel = sizeKb > 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(sizeKb))} KB`;
  const column = Math.max(0, Math.min(width - 48, 760));
  // The pipeline refuses to hand back a file that fails a check, but this
  // screen never offers a download unless every check passed.
  const checks = result.verification.checks;
  const passedCount = checks.filter((c) => c.passed).length;
  const passed = result.verification.passed && passedCount === checks.length;
  const [copied, setCopied] = useState(false);

  async function copyReport() {
    const text = [
      `Verification report for ${result.fileName}`,
      `${result.pageCount} ${result.pageCount === 1 ? 'page' : 'pages'}, ${sizeLabel}, checked ${new Date().toLocaleString()}`,
      ...checks.map((c) => `${c.passed ? 'PASS' : 'FAIL'}  ${CHECK_NAMES[c.id] ?? c.label}: ${resultText(c)}`),
      `${passedCount} of ${checks.length} checks passed. Checked in the browser by ${BRAND.name}.`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div ref={root} className="fixed inset-0 z-40 flex flex-col bg-paper" role="dialog" aria-modal="true" aria-label="Redacted PDF preview">
      <div className="ed-dark flex flex-wrap items-center gap-3 border-b border-black/40 bg-night px-4 py-3 sm:px-6">
        <div className="mr-auto min-w-0">
          {passed && <p className="tw-label text-gold">{saved ? 'Saved' : 'Case closed'}</p>}
          <h2 className="text-lg font-bold tracking-[-0.012em]">{passed ? 'Your document is ready to share.' : 'This file failed a safety check'}</h2>
          <p className="truncate font-mono text-[13px] text-ink-2">
            {result.fileName}, {result.pageCount} {result.pageCount === 1 ? 'page' : 'pages'}, {sizeLabel}
          </p>
          {saved && (
            <p role="status" className="fade-in mt-1 text-[14px] text-ink">
              Sent to your browser&apos;s downloads as <span className="font-semibold">{result.fileName}</span>. Can&apos;t find it? Open your
              browser&apos;s downloads list (Ctrl+J, or ⌘⇧J on a Mac).
            </p>
          )}
        </div>
        <button type="button" onClick={onBack} className={btn.quiet}>
          Back to editing
        </button>
        {passed && (
          <button type="button" onClick={download} data-testid="download" className={`${btn.gold} h-10 px-5`}>
            <Icon name={saved ? 'check' : 'download'} className="size-[18px]" />
            {saved ? 'Download again' : 'Download'}
          </button>
        )}
        {passed && <ShareBar file={file} onSave={() => !saved && download()} />}
      </div>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* The verification report reads like a receipt: what was checked, and what was found. */}
        <section
          aria-labelledby="report-title"
          className="max-h-[45vh] shrink-0 overflow-y-auto border-b border-manila-edge bg-manila p-4 sm:p-6 md:max-h-none md:w-[400px] md:border-r md:border-b-0"
          data-testid="verification"
        >
          {/* The report is a till receipt: each check prints in turn, then the stamp lands (peak-end). */}
          <div className="receipt relative bg-white px-4 pt-5 pb-7 font-mono text-[14px] shadow-[0_6px_16px_rgb(0_0_0/0.15)]">
            <h3 id="report-title" className="text-[13px] font-bold tracking-[0.16em] uppercase">
              Verification report
            </h3>
            <div className="mt-1 flex items-center justify-between gap-3">
              <p className={['font-bold', passed ? 'text-pass' : 'text-error'].join(' ')}>
                {passedCount} of {checks.length} checks passed
              </p>
              {passed && (
                <span
                  aria-hidden
                  className="stamp stamp-in pointer-events-none inline-block shrink-0 text-[14px] !text-teal select-none"
                  style={{ animationDelay: `${checks.length * 110 + 150}ms` }}
                >
                  Passed
                </span>
              )}
            </div>
            <p className="mt-1 font-sans text-[13px] text-ink-2">The new file was reopened in this tab and tested before you could download it.</p>
            <dl className="mt-3 border-t border-dashed border-ink/40">
              {checks.map((c, i) => (
                <div
                  key={c.id}
                  className="rise-in flex gap-3 border-b border-dashed border-ink/25 py-2.5"
                  style={{ '--i': i } as CSSProperties}
                  data-check={c.id}
                  data-passed={c.passed}
                >
                  <span className={['mt-0.5 shrink-0', c.passed ? 'text-pass' : 'text-error'].join(' ')}>
                    <Icon name={c.passed ? 'check' : 'cross'} className="size-[18px]" />
                    <span className="sr-only">{c.passed ? 'Passed' : 'Failed'}</span>
                  </span>
                  <div className="min-w-0">
                    <dt className="font-bold">{CHECK_NAMES[c.id] ?? c.label}</dt>
                    <dd className={['font-sans text-[14px]', c.passed ? 'text-ink-2' : 'text-error'].join(' ')}>{resultText(c)}</dd>
                  </div>
                </div>
              ))}
            </dl>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <button type="button" onClick={copyReport} className={`${btn.secondary} ${btn.small} bg-cream`}>
              Copy report
            </button>
            <span role="status" className="text-[13px] text-ink-2">
              {copied ? <span className="fade-in inline-block font-semibold text-pass">✓ Copied</span> : ''}
            </span>
          </div>
          <p className="mt-4 text-[14px] text-ink-2">
            These checks prove the file has no original text or hidden data. They can't tell whether you boxed everything
            sensitive. Look through every page on the right before sharing.
          </p>
          {result.minDpi < 140 && (
            <p className="mt-2 text-[13px]">Some large pages were saved at {result.minDpi} DPI to fit your device's memory.</p>
          )}
        </section>
        <div ref={scroller} className="min-h-0 flex-1 overflow-auto bg-desk" data-testid="preview-scroller">
          {doc && column > 0 && (
            <div className="flex flex-col items-center gap-6 py-6">
              {doc.info.pages.map((p) => {
                const scale = fitWidthScale(p, column);
                const s = displayedSizePt(p);
                return (
                  <div key={p.index} data-testid={`preview-page-${p.index + 1}`} className="shadow-[0_2px_4px_rgb(0_0_0/0.3),0_14px_32px_rgb(0_0_0/0.4)]">
                    <PageView proxy={doc.proxy} page={p} cssWidth={s.width * scale} cssHeight={s.height * scale} scale={scale} scrollRoot={scroller} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}



/** Short names for the report; the full sentence stays in the check's label. */
const CHECK_NAMES: Record<string, string> = {
  opens: 'Opens as a PDF',
  'page-count': 'Page count',
  'page-sizes': 'Page sizes and orientation',
  'no-text': 'Text layer',
  'no-metadata': 'Document details',
  'no-active-content': 'Hidden content',
};

/** What was found, in words. Failed checks show the detail the check reported. */
function resultText(c: VerificationCheck): string {
  if (!c.passed) return c.detail ?? 'Failed';
  switch (c.id) {
    case 'opens':
      return 'Opens without errors';
    case 'page-count':
      return c.label.replace('It has the expected ', '') + ', as expected';
    case 'page-sizes':
      return 'Match the original';
    case 'no-text':
      return '0 characters: nothing to copy or search';
    case 'no-metadata':
      return 'Title, author, dates and XMP not carried over';
    case 'no-active-content':
      return 'No annotations, forms, attachments, scripts, bookmarks or fonts';
    default:
      return c.label;
  }
}
```

## `src/ui/components/ShareBar.tsx`

```tsx
import { useMemo, useState, type ReactNode } from 'react';
import { Icon } from '../Icon';
import { openingExternalApp } from '../../lib/leaveGuard';

type App = 'whatsapp' | 'gmail' | 'email';

interface Props {
  /** The redacted output, already verified. Never the original. */
  file: File;
  /** Saves the file to the browser's downloads (the parent's Download button does the same). */
  onSave: () => void;
}

const SUBJECT = 'Document (private details blacked out)';
const BODY = "Hi,\n\nI've attached the document. Private details have been blacked out.\n";

/**
 * "Send it" row on the finished screen.
 *
 * A web page can't drop a file straight into WhatsApp or Gmail. The only way
 * that carries the file is the device's own share menu (Web Share), which
 * phones have. So:
 *  - on a phone that can share files, one big Share button opens that menu
 *    with the redacted PDF attached, and WhatsApp, Gmail and the rest are
 *    listed there;
 *  - elsewhere, each app button saves the file and opens the app, then says
 *    where to attach it from. "More" appears whenever the device menu exists.
 *
 * Redacty itself sends nothing: opening WhatsApp or Gmail is a normal link,
 * and the address and message carry no file details.
 */
export function ShareBar({ file, onSave }: Props) {
  const canShareFiles = useMemo(() => {
    try {
      return typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
    } catch {
      return false;
    }
  }, [file]);
  const phone = useMemo(() => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches, []);
  const [hint, setHint] = useState<ReactNode>(null);
  const [menuFailed, setMenuFailed] = useState(false);

  async function openShareMenu() {
    try {
      await navigator.share({ files: [file], title: file.name });
      setHint('Shared. Only the redacted copy went out.');
    } catch (err) {
      // Closing the menu without picking an app is not an error.
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setMenuFailed(true);
      setHint("Your device's share menu didn't open. Use one of the buttons above instead.");
    }
  }

  function openApp(app: App) {
    onSave();
    const where = <span className="font-semibold">{file.name}</span>;
    if (app === 'whatsapp') {
      window.open(phone ? 'https://api.whatsapp.com/send' : 'https://web.whatsapp.com/', '_blank', 'noopener,noreferrer');
      setHint(<>Saved {where} to your downloads. In WhatsApp, open a chat, tap the + or paperclip, choose Document and pick it.</>);
    } else if (app === 'gmail') {
      const q = new URLSearchParams({ view: 'cm', fs: '1', su: SUBJECT, body: BODY });
      window.open(`https://mail.google.com/mail/?${q}`, '_blank', 'noopener,noreferrer');
      setHint(<>Saved {where} to your downloads. In the Gmail draft, click the paperclip and pick it.</>);
    } else {
      openingExternalApp();
      setHint(<>Saved {where} to your downloads. Attach it to the email that just opened.</>);
    }
  }

  const useMenu = phone && canShareFiles && !menuFailed;

  return (
    <section aria-labelledby="share-title" className="w-full border-t border-chalk/15 pt-3" data-testid="share">
      <h3 id="share-title" className="tw-label text-ink-2">
        Send it
      </h3>
      {useMenu ? (
        <button
          type="button"
          onClick={openShareMenu}
          className="mt-2 flex w-full items-center gap-3 rounded-xl bg-chalk/10 px-4 py-3 text-left ring-1 ring-chalk/20 ring-inset hover:bg-chalk/15 active:translate-y-px"
          data-testid="share-menu"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-gold text-case-ink">
            <Icon name="share" className="size-[22px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold">Share the redacted PDF</span>
            <span className="block text-[13px] text-ink-2">WhatsApp, Gmail, Messages and more, with the file attached</span>
          </span>
          <span aria-hidden className="flex -space-x-2">
            <Mark app="whatsapp" className="size-8 ring-2 ring-night" />
            <Mark app="gmail" className="size-8 ring-2 ring-night" />
          </span>
        </button>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-3">
          <li>
            <Tile label="WhatsApp" onClick={() => openApp('whatsapp')} mark={<Mark app="whatsapp" className="size-12" />} />
          </li>
          <li>
            <Tile label="Gmail" onClick={() => openApp('gmail')} mark={<Mark app="gmail" className="size-12" />} />
          </li>
          <li>
            <a
              href={`mailto:?subject=${encodeURIComponent(SUBJECT)}&body=${encodeURIComponent(BODY)}`}
              onClick={() => openApp('email')}
              className={tileClass}
            >
              <Mark app="email" className="size-12" />
              <span>Email</span>
            </a>
          </li>
          {canShareFiles && !menuFailed && (
            <li>
              <Tile
                label="More"
                onClick={openShareMenu}
                mark={
                  <span className="grid size-12 place-items-center rounded-full bg-chalk/15 text-ink">
                    <Icon name="share" className="size-[22px]" />
                  </span>
                }
              />
            </li>
          )}
        </ul>
      )}
      <p role="status" className="mt-2 min-h-5 text-[14px] text-ink">
        {hint && <span className="fade-in inline-block">{hint}</span>}
      </p>
    </section>
  );
}

const tileClass =
  'flex w-16 flex-col items-center gap-1.5 rounded-lg text-[13px] font-medium text-ink outline-offset-4 hover:[&>span:first-child]:brightness-110 active:translate-y-px';

function Tile({ label, onClick, mark }: { label: string; onClick: () => void; mark: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={tileClass}>
      {mark}
      <span>{label}</span>
    </button>
  );
}

/** App marks, from Simple Icons (CC0). */
const WHATSAPP =
  'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z';
const GMAIL =
  'M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.91 1.528-1.145C21.69 2.28 24 3.434 24 5.457z';

function Mark({ app, className }: { app: App; className: string }) {
  if (app === 'email') {
    return (
      <span className={`grid place-items-center rounded-full bg-cream text-case-ink ${className}`}>
        <Icon name="mail" className="size-[55%]" />
      </span>
    );
  }
  const whatsapp = app === 'whatsapp';
  return (
    <span className={`grid place-items-center rounded-full ${whatsapp ? 'bg-[#25d366] text-white' : 'bg-white text-[#ea4335]'} ${className}`}>
      <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className="size-[52%]">
        <path d={whatsapp ? WHATSAPP : GMAIL} />
      </svg>
    </span>
  );
}
```

## `src/ui/components/PrivacyPage.tsx`

```tsx
import { useRef } from 'react';
import { useFocusTrap } from '../useFocusTrap';
import { Tag } from '../home/caseKit';
import { BRAND } from '../../brand';
import { Icon } from '../Icon';

/**
 * The privacy centre: what Redacty does with your file, what it loads, what
 * it keeps, its limits, and how to check every claim yourself.
 * Rule for this page: every claim has a way to verify it.
 */
export function PrivacyPage({ onClose }: { onClose: () => void }) {
  const closeBtn = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  useFocusTrap(root, { onEscape: onClose, initial: closeBtn });

  return (
    <div ref={root} role="dialog" aria-modal="true" aria-labelledby="privacy-title" className="on-dark fade-in fixed inset-0 z-50 overflow-y-auto bg-night" data-testid="privacy-page">
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-8 sm:py-12">
       <div className="bg-cream px-6 py-8 text-[16px] leading-relaxed text-case-ink shadow-[0_20px_40px_rgb(0_0_0/0.35)] sm:px-10 sm:py-10">
        <div className="mb-8 flex items-start justify-between gap-4">
          <div>
            <Tag>Case notes · Privacy</Tag>
            <h1 id="privacy-title" className="mt-3 text-[30px] leading-tight font-extrabold tracking-[-0.02em] sm:text-[36px]">
              How {BRAND.name} keeps your file private
            </h1>
          </div>
          <button
            ref={closeBtn}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-11 shrink-0 place-items-center rounded-full border-2 border-case-ink hover:bg-case-ink hover:text-cream"
          >
            <Icon name="close" className="size-5" />
          </button>
        </div>

        <Section title="Your file never leaves this device">
          <p>
            {BRAND.name} is a web page that does all its work inside your browser tab. There is no {BRAND.name} server that receives
            files, no account, and no analytics. The page's security policy only lets it talk to the site it came from,
            and the only things it fetches from there are its own program files.
          </p>
          <Check>
            Open your browser's developer tools (F12), choose the Network tab, then open a PDF and redact it. You'll see
            the page's own files load. You won't see your PDF, its text, or anything about it being sent.
          </Check>
          <Check>
            Load {BRAND.name}, then turn off Wi-Fi or mobile data. Open a PDF, redact it and export it. Everything still works,
            because nothing needs the internet. (The readers for QR codes and for text in images come from {BRAND.name}'s own site. On a computer they download in the background as soon as the page opens. On a phone the image reader downloads the first time you open a scan, so that first time needs a connection, and the app tells you if it couldn't.)
          </Check>
        </Section>

        <Section title="Redaction removes the information, not just hides it">
          <p>
            Many tools draw a black rectangle over text but leave the text underneath, where anyone can copy it. {BRAND.name}{' '}
            instead turns every page into a picture, paints the boxes into that picture, and builds a new PDF from the
            pictures. The original text, hidden layers, form fields, comments, attachments, scripts and metadata are not
            copied into the new file.
          </p>
          <p>Before you download, {BRAND.name} re-opens the new file and checks it: no text, no metadata, no scripts or attachments, the right pages at the right sizes.</p>
          <Check>
            Open the exported PDF in any reader and try to select or search for text. There is none. Try copying from
            under a black box: nothing comes out.
          </Check>
        </Section>

        <Section title={`What ${BRAND.name} stores on your device`}>
          <p>
            By default, nothing. When you close the file, the app lets go of it and of everything it worked out from it, and your browser frees that memory. If you turn on "Remember my boxes", the
            browser keeps the positions of your boxes and a fingerprint of the file (a code that can't be turned back into
            the file) for 7 days, so you can pick up where you left off. Never the PDF or its text. "Forget all saved
            boxes" deletes them at once.
          </p>
        </Section>

        <Section title="What automatic suggestions can and can't do">
          <p>
            {BRAND.name} looks for patterns like PAN, Aadhaar, phone numbers, account numbers, names and dates of birth next to
            their labels, QR codes, barcodes and photos. It suggests; you decide. Nothing is removed until you accept it.
          </p>
          <p>
            Patterns can miss things (an unusual name, an address without a label, handwriting) and can flag things that
            aren't sensitive. Text inside images and scans is read automatically on your device after the file opens, and that reading can make mistakes. Always
            look over every page yourself before exporting.
          </p>
        </Section>

        <Section title="Trade-offs, honestly">
          <ul className="list-disc space-y-1 pl-5">
            <li>The exported file has no selectable text, because the text was removed on purpose.</li>
            <li>It's usually larger than the original, because pages become pictures.</li>
            <li>Form fields and links stop being interactive; their visible appearance is kept.</li>
          </ul>
        </Section>

       </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-7">
      <h2 className="mb-2 text-[20px] font-bold">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function Check({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-3 rounded-md border-2 border-teal/60 bg-teal/5 px-4 py-3">
      <span aria-hidden className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-teal text-[13px] font-bold text-cream">✓</span>
      <span>
        <span className="font-bold">Check it yourself: </span>
        {children}
      </span>
    </p>
  );
}
```

## `src/ui/useFocusTrap.ts`

```ts
import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keeps keyboard focus inside a dialog while it's open, closes it on Escape
 * (when `onEscape` is given), and puts focus back where it was afterwards.
 * Focus starts on `initial` if given, else on the dialog's first control.
 */
export function useFocusTrap(box: RefObject<HTMLElement | null>, opts: { onEscape?: () => void; initial?: RefObject<HTMLElement | null> } = {}) {
  // Read through a ref, so the listener is added once per dialog.
  const escape = useRef(opts.onEscape);
  useEffect(() => {
    escape.current = opts.onEscape;
  });
  const initial = opts.initial;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const before = document.activeElement as HTMLElement | null;
    const first = initial?.current ?? el.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? el).focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && escape.current) {
        e.stopPropagation();
        escape.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null || n === document.activeElement);
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const head = items[0];
      const tail = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === head || !el.contains(document.activeElement))) {
        e.preventDefault();
        tail.focus();
      } else if (!e.shiftKey && (document.activeElement === tail || !el.contains(document.activeElement))) {
        e.preventDefault();
        head.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      if (before && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [box, initial]);
}
```

## `src/lib/leaveGuard.ts`

```ts
/**
 * Following a mailto: link hands off to the mail app and the page stays open,
 * but browsers still fire "beforeunload", so the "leave this page? your boxes
 * will be lost" warning would pop up for nothing. Call this in the link's
 * click handler; the warning stays quiet for the next second only.
 */
let quietUntil = 0;

export function openingExternalApp(): void {
  quietUntil = Date.now() + 1000;
}

export function isOpeningExternalApp(): boolean {
  return Date.now() < quietUntil;
}
```

## `src/lib/newId.ts`

```ts
/**
 * A random id for boxes and documents. `crypto.randomUUID` only exists on
 * secure pages (https or localhost); opened over a home network address
 * (http://192.168…) it is missing, and every file failed to open. Random
 * bytes are available everywhere, so fall back to building the UUID from them.
 */
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // variant
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
```

---

# Every test, by name

Tests generated in a loop appear once here. The runners report 195 unit and 85 browser cases, all passing.

## `tests/unit/barcodes.test.ts` (9)

- pads the code on every side and converts to fractions
- covers a tilted code by its bounding box
- maps a code on a 90 degree page back to stored coordinates
- never goes outside the page
- names QR codes, other 2D codes and linear barcodes
- shortens long content for the preview
- suggests photos on text pages
- skips full-page backgrounds and scanned pages
- skips an image that is a QR code already suggested

## `tests/unit/contextRules.test.ts` (11)

- leaves other dates alone
- rejects impossible dates
- stops before the next label in a two-column form
- redacts the value, not the label
- a name at the end of a sentence does not include the full stop
- fixes letters and digits by their position in a PAN
- fixes look-alikes in an Aadhaar number and still checks its checksum
- only applies to text read from images
- finds a capitalised name line on a card when the label is unreadable, but not card headings
- accepts labels with words run together by OCR
- a PAN after "Permanent Account Number" is a PAN, not an account number

## `tests/unit/coords.test.ts` (14)

- points at ${r} degrees
- rects at ${r} degrees
- a wide box on a 90 degree page is stored tall
- works whichever direction the user drags
- clips boxes that extend off the page
- is independent of zoom and scroll because it uses the element box
- flips the y axis (PDF origin is bottom-left)
- handles a visible area that does not start at 0,0
- unrotated page at 2x
- 90 degree page: canvas is landscape and the box turns with it
- the same stored box gives proportional pixels at any export scale
- moves without changing size and stays on the page
- resizes from a corner and never turns inside out
- clamps resizing to the page edge

## `tests/unit/dedupe.test.ts` (2)

- drops a finding sitting on an existing one, keeps new ones
- drops repeats within the new batch too

## `tests/unit/detect.fixtures.test.ts` (10)

- finds every planted identifier and none of the decoys
- labels evidence honestly
- each box covers exactly where the identifier was drawn (with margin)
- finds the split PAN, split Aadhaar and wrapped email
- reports an image-only page as having no text
- a document with no identifiers yields no candidates
- finds text on rotated pages
- scans 100 pages in reasonable time
- every identifier is found and fully covered
- finds every account and ID number, and never a label

## `tests/unit/detect.test.ts` (8)

- a valid card number is not also reported as a phone number
- several identifiers on one line are all found
- turns full-width digits, odd dashes and non-breaking spaces into plain ones
- finds a phone number typed with full-width digits
- joins touching pieces without inserting a space
- inserts a space for a visible gap
- inserts a line break between lines, and an email wrapped after @ is still found
- keeps a source for every real character

## `tests/unit/export.test.ts` (8)

- rounds outward and adds a 1px margin, so partly covered pixels become black
- never goes outside the canvas
- uses the requested DPI for normal pages
- reduces resolution for huge pages to stay under the device canvas limit
- removes stream contents
- keeps ordinary names
- drops names that carry an identifier
- removes characters that are not allowed in file names

## `tests/unit/idRules.test.ts` (14)

- GSTIN check character
- IBAN mod 97
- finds DP IDs and client IDs next to their labels, not the labels
- finds full NSDL and CDSL account numbers, and a CDSL BO ID is not mistaken for a card
- finds a partly hidden PAN
- ignores labels with no number after them
- GSTIN wins over the PAN inside it
- passport, voter ID, driving licence, vehicle, ABHA
- rejects passport-like codes with a Q, X or Z first
- UPI IDs, but not emails
- IFSC branch codes
- IBAN with checksum
- takes the text after an Address label, and labelled PIN codes
- catches unlabelled long numbers but not amounts or dates

## `tests/unit/leaveGuard.test.ts` (1)

- is quiet for one second after a mailto click, then warns again

## `tests/unit/load.integration.test.ts` (15)

- reads a one-page document
- reads every page of a multi-page document
- records each page rotation
- keeps different page sizes
- opens a 100-page document (at the limit)
- opens a scanned (image-only) PDF
- opens PDFs with annotations, JavaScript, forms, metadata and attachments
- asks for a password
- reports a wrong password
- opens with the right password
- over the page limit
- not a PDF
- corrupt PDF
- empty file
- can be cancelled

## `tests/unit/newId.test.ts` (1)

- makes a v4 UUID even where randomUUID is missing (http pages)

## `tests/unit/redactionReducer.test.ts` (14)

- adds boxes and undoes them one by one
- redo restores exactly what was undone
- a new action after undo discards the redo branch
- undo and redo do nothing at the ends
- caps history length
- deletes one box and clears its selection
- clear page removes only that page, and is undoable
- clear all is a single undoable step
- no-op actions do not pollute history
- selection is not part of undo history
- turns a page both ways and wraps around
- removes and restores a page, with undo in the same history as boxes
- moves a box as one undo step and keeps it selected
- effective rotation adds the user turn to the page own rotation

## `tests/unit/rememberBoxes.test.ts` (5)

- is off by default and turning it off forgets everything
- stores positions only, never text
- expires after 7 days and ignores a different page count
- forget removes saved work but not the setting
- an empty document removes its entry

## `tests/unit/validate.test.ts` (9)

- accepts a header at the start
- accepts a header after a few junk bytes (real-world generators)
- rejects a header beyond the first 1024 bytes
- rejects other formats
- empty file
- too large
- not a PDF
- valid
- rejects oversize files before reading them

## `tests/unit/validators.test.ts` (6)

- accepts well-known test card numbers
- rejects a single changed digit
- rejects short numbers
- validates check digits
- catches swapped adjacent digits (what Verhoeff is designed for)
- rejects numbers starting with 0 or 1, wrong lengths, and placeholders

## `tests/unit/viewerReducer.test.ts` (4)

- starts on the first page at fit width
- does not go before the first or after the last page
- steps zoom through fixed levels and clamps at the ends
- a new document resets page and zoom

## `tests/unit/viewport.test.ts` (8)

- keeps portrait for 0 and 180 degrees
- swaps width and height for 90 and 270 degrees
- fills the available width
- uses the rotated width for sideways pages
- never returns zero or NaN for a hidden container
- uses the device pixel ratio when the canvas is small enough
- reduces density so the canvas stays under the pixel budget
- treats missing devicePixelRatio as 1

## `tests/e2e/barcodes.spec.ts` (2)

- finds QR codes, barcodes and photos, and the export leaves no readable code
- the original fixture really has readable codes (so the test above means something)

## `tests/e2e/detection.spec.ts` (9)

- finds fake identifiers and shows them for review, without redacting anything yet
- accept one, reject one, restore it, and undo an accept
- redact all creates boxes for every pending suggestion in one undo step
- deleting a box made from a suggestion returns it to the review list
- accepted box lands on the identifier as rendered by PDF.js
- scanned PDF: clear message and no false comfort
- text PDF with nothing found: says so, and asks the user to check
- split and wrapped identifiers are found
- tapping a dashed suggestion on the page redacts it

## `tests/e2e/editing.spec.ts` (6)

- turning a page changes its shape, keeps boxes on the content, and undo turns it back
- a turned page exports turned
- removed pages are left out of the export, and the last page cannot be removed
- black out page covers the whole page in the export
- a selected box can be moved, resized and nudged with the keyboard, each as one undo step
- thumbnails jump to a page and show removed pages

## `tests/e2e/export.spec.ts` (11)

- fake payslip: redacted values are gone from every layer of the file
- metadata, XMP and attachments are not carried over
- annotations, hidden notes and JavaScript are removed
- form fields: values are visible in the editor, redactable, and flattened to pixels
- page count, sizes and orientation are preserved (rotated and mixed sizes)
- rotated page: the red marker lands in the same displayed spot in the output
- a box drawn on a rotated page is burned at the right place
- high resolution produces a larger, sharper file
- export can be cancelled, and no file is offered
- 100-page export completes and keeps every page
- export makes no network requests beyond our own static files

## `tests/e2e/mobile.spec.ts` (6)

- on a phone, pages fit the screen width and navigation works
- no horizontal scrolling on the start screen
- drawing a box with a finger (real touch events)
- in scroll mode a finger drag scrolls instead of drawing
- findings open as a bottom sheet on phones
- on a phone, Share hands the redacted PDF to the phone share menu

## `tests/e2e/ocr.spec.ts` (4)

- mixed page: reads the image by itself and finds the PAN, name and DOB inside it
- scanned payslip: OCR runs by itself and finds identifiers on a page with no text layer
- photocopied ID card with bilingual labels: OCR finds the PAN, name and date of birth
- "Missed something?" scans deeper without listing anything twice and keeps decisions

## `tests/e2e/polish.spec.ts` (7)

- privacy page opens from the footer link and closes with Escape
- keyboard only: add a box, move and resize it with arrow keys
- "What did we miss?" opens an email that contains nothing from the document
- remember my boxes: off by default; when on, the same file offers to restore; forget clears it
- closing with unsaved boxes asks first, and the logo does too
- next finding jumps to it and highlights it
- with no work yet, the logo goes straight to the home page

## `tests/e2e/privacy.spec.ts` (6)

- viewing a PDF with sensitive data makes no third-party or upload requests
- the Content Security Policy blocks connections to other servers
- the app keeps working offline once loaded
- nothing about the document is stored in the browser
- works offline even if the connection drops before the first file is opened
- on a computer, reading scans works even if the connection drops before the first file

## `tests/e2e/redaction.spec.ts` (8)

- drawing a box with the mouse stores page fractions
- dragging up and to the left also works
- a tiny accidental drag does not create a box
- boxes stay on the same spot of the page at every zoom level
- boxes stay aligned when the window is resized
- undo, redo, clear page and clear all
- select a box and delete it with the button or the keyboard
- with drawing off, dragging does not create boxes

## `tests/e2e/review-fixes.spec.ts` (3)

- export says what the new file loses and lets you rename it
- dialogs keep keyboard focus inside, close on Escape and hand focus back
- the Review count says what it counts

## `tests/e2e/rotation.spec.ts` (3)

- page ${pageNumber}: our rotation maths matches PDF.js rendering
- a box drawn on a 90 degree page is stored in unrotated coordinates
- a box over the red bar on every rotated page covers red pixels

## `tests/e2e/security.spec.ts` (3)

- hidden text (white, under a box, invisible, off-page, tiny, orphaned, in metadata) never reaches the export
- a file name that contains an identifier is not reused for the download
- a hostile file name is shown as plain text, never run as code

## `tests/e2e/share.spec.ts` (2)

- WhatsApp and Gmail save the redacted file, open the app and say where to attach it
- Send it belongs to the finished screen only

## `tests/e2e/viewer.spec.ts` (8)

- opens a multi-page PDF and navigates between pages
- the rendered canvas actually contains the page drawing
- respects page rotation
- zoom changes page size proportionally and fit resets it
- pages resize with the window
- mixed page sizes all render
- password-protected PDF: wrong then right password
- closing returns to the start screen
