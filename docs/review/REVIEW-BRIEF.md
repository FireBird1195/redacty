# Redacty: brief for outside reviewers

> **Round 4.** Earlier findings and what was done about each are in `REVIEW-LOG.md`. Please re-check the "Fixed"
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
| The PDF never leaves the device | CSP `connect-src 'self'` blocks other sites (set in `vite.config.ts`, also sent as a header from `dist/_headers` on Cloudflare Pages; production must use a host that honours `_headers`). It doesn't block the site's own origin, so the other half is that the origin is static files with no server code or functions | `privacy.spec.ts` records every request in a full journey and fails on anything but a body-less GET to the site itself; other tests run offline |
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
  unit/       Vitest (225 tests)
  e2e/        Playwright (95 tests, including axe-core accessibility scans), fixtures are generated fake PDFs
docs/         spec + threat model, architecture, build reports, phone testing, manual checklist
docs/showcase/ LinkedIn carousel (pptx + pdf) and post text; not part of the app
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
