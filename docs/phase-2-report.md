# Redacty: Phase 2 Report (Foundation and PDF Viewer)

## 1. What we built
A working web app that opens a PDF entirely in the browser and shows every page: drag and drop or file picker, validation with clear errors, password-protected files, multi-page scrolling, page navigation, zoom, rotation, mixed page sizes, desktop and phone layouts. Plus a suite of 16 synthetic test PDFs and 54 automated tests.

Redaction itself is not built yet (Phase 3 onward).

## 2. How it works (mental model)

**The pipeline:** File → bytes in memory → quick checks (size, "%PDF-" signature) → PDF.js parses in a background worker → we read each page's size and rotation → pages are drawn into canvases only when they're near the screen.

**Key ideas:**

- **Web Worker.** A second thread in the browser. PDF parsing is heavy and the file is untrusted, so it runs off the main thread. If a nasty PDF takes 10 seconds to parse, the buttons still respond. We keep one worker alive for the whole session so the second file opens faster and works offline.
- **Canvas.** A rectangle of pixels the browser lets us paint on. PDF.js "plays back" the page's drawing instructions onto it. On a sharp phone screen (device pixel ratio 3) we paint 3x more pixels than the CSS size so text isn't blurry, but we cap the total so phones don't run out of memory.
- **Lazy rendering.** A 100-page PDF would need about 100 canvases of 10+ MB each. Instead, only pages near the screen get a canvas; far ones are empty boxes of the correct size, and their memory is released.
- **Rotation.** A PDF page has a stored size plus a /Rotate instruction ("display me turned 90°"). We store the unrotated size and let the display swap width/height. This is the first step toward the coordinate model in Phase 3.
- **Zoom is relative to "fit width".** 100% means "page fills the column", on any screen. That's why the same zoom feels right on a phone and a monitor.
- **Content Security Policy (CSP).** A rule we put in the page that the browser enforces: "this page may only connect to its own origin." Our tests prove the browser blocks a deliberate attempt to POST data to example.com.

## 3. Important files

| File | Purpose |
|---|---|
| `vite.config.ts` | Build setup, and injects the CSP into the production page |
| `scripts/copy-pdfjs-assets.mjs` | Copies PDF.js fonts, character maps and decoders into our own site so we never use a CDN |
| `src/pdf/pdfjs.ts` | The one place PDF.js is configured (worker, local assets, XFA off) |
| `src/pdf/validate.ts` | Size and file-signature checks before parsing |
| `src/pdf/load.ts` | Opens a PDF, reads page info, maps every failure to a plain-English message |
| `src/pdf/render.ts` | Draws a page into a canvas, cancellable, frees memory |
| `src/geometry/viewport.ts` | Rotation-aware page size, fit-to-width, canvas memory cap |
| `src/state/viewerReducer.ts` | Current page and zoom, as a pure tested function |
| `src/state/useDocument.ts` | Document lifecycle: idle → loading → ready / password / error |
| `src/ui/components/*` | Header, drop zone, viewer, page, password prompt, errors, privacy note |
| `scripts/make-fixtures.ts` | Generates the 16 synthetic test PDFs |
| `scripts/fixture-values.ts` | The fake PAN, Aadhaar, email etc. planted in them |
| `tests/unit/*` | Vitest unit and integration tests |
| `tests/e2e/*` | Playwright browser tests, including the privacy tests |

## 4. Tests executed (actual results)

Run on 10 Dec 2026 in my Linux environment, against the production build, Chrome.

- **Vitest: 36 of 36 passed.** File signature checks, size limits, rotation-aware sizes, fit-width, memory cap, zoom/page reducer, and loading every fixture through real PDF.js (page counts, rotations, sizes, password required/incorrect/correct, 101-page rejection, not-a-PDF, corrupt, empty, cancellation).
- **Playwright: 18 of 18 passed** (16 desktop, 2 phone-sized).
  - Multi-page navigation, canvas really contains drawn pixels, rotation (portrait/landscape per page), zoom scales exactly 1.25x, resize shrinks pages, mixed sizes, four error states, password flow, close/reset.
  - **Privacy:** every network request while viewing the fake-PII PDF was same-origin GET (no uploads, no third parties); zero CSP violations; a deliberate `fetch` POST to another site was blocked; a second PDF opened and rendered with the network switched off; nothing stored in localStorage, sessionStorage, cookies or IndexedDB.
- **One bug found and fixed by the tests:** the offline test failed at first, because PDF.js started a new worker per document and needed to re-download it. Fix: one shared worker.
- Type check (`tsc -b`) and lint (`oxlint`): clean. `npm audit`: 0 vulnerabilities.
- I also checked fixtures independently with `pdfinfo`/`pdftotext`.

**Not verified yet:** real phones (only emulated), Firefox and Safari, and running on your Windows machine.

## 5. Known limitations
- The JavaScript bundle is large (~226 KB gzipped plus a 1.3 MB worker) because we use PDF.js's "legacy" build for older phones. Optimisation is Phase 6.
- The mobile toolbar wraps onto two rows. Polish is Phase 6.
- The CSP is a meta tag. A host that sends it as an HTTP header is stronger (Phase 6).
- Offline works after the first file has been opened in the session, not on a cold reload. Full offline is the P1 service worker.
- Very complex pages may render slowly; there's no per-page timeout yet.

## 6. Product vs engineering trade-offs
- **Legacy PDF.js build:** bigger download, but works on older Android phones common in India. Reach beat bundle size.
- **Lazy rendering:** pages can flash "Loading page…" when scrolling fast, in exchange for not crashing phones on 100-page files.
- **Limits (50 MB, 100 pages):** some users will be turned away, but everyone else gets a tool that doesn't freeze.
- **Password support:** more code, but salary slips and bank statements are often password-protected in India, so it's core.

## 7. What you should be able to explain in an interview
- Why parsing happens in a Web Worker (responsiveness and isolating untrusted input).
- How the CSP turns "we don't upload" into something the browser enforces, and how a test proves it.
- Why we only render visible pages (memory on phones).
- Why tests use synthetic PDFs with planted fake values (we can make exact claims; never real IDs).
- What a test caught (the offline bug) and how it was fixed.

## 8. Your test checklist
1. Unzip the code, run `npm install`, then `npm run dev`, and open the printed URL.
2. Open `tests/fixtures/02-multi-page.pdf`: 5 pages, Next/Previous work.
3. Open `03-rotated-pages.pdf`: pages 2 and 4 are landscape.
4. Zoom in and out, then resize the window.
5. Open `11-password-protected.pdf` with the password `redacty-test`.
6. Open `14-not-a-pdf.pdf`: you see a clear error.
7. DevTools → Network tab, open `05-fake-pii.pdf`: only requests to localhost, no uploads.
8. Try it on your phone (`npm run dev -- --host`, then open the network URL it prints while on the same Wi-Fi).

## 9. Interview questions
1. **Technical:** A user on an old Android phone opens a 90-page bank statement and the browser tab crashes. Name two things in our design that prevent this, and one thing you would do if it still happened.
2. **PM:** We chose the larger "legacy" PDF.js build so older phones work. How would you decide later whether that was the right call, without tracking what's inside users' documents?
