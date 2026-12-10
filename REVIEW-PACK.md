# Redacty review pack

Everything a reviewer needs in one file: the brief, what happened in earlier review rounds, the architecture, the
source behind each claim, and every test by name. All personal-looking data in this project is invented.

---

<!-- REVIEW-BRIEF.md -->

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

Status: **round 3 done.** Gemini approved for launch; GPT said not yet, pending the maker's own pre-launch checks (below). Round 4 is a confirmation pass.

| Reviewer | Round 1 verdict | Round 2 verdict | Round 3 verdict |
| --- | --- | --- | --- |
| Gemini | Strong, with UX defects and E2E blind spots | Not yet | **Approve for launch** (4 low nits) |
| GPT | Not launch-ready yet; freeze features, fix reliability | Not yet | Not yet: no code blocker, but device, usability, header and accessibility checks still to do |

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
- ~~An overall memory budget for very large, image-heavy exports (GPT).~~ Done in round 2 (H2 below).
- Five task-based usability sessions (GPT): plan in `docs/usability-test-plan.md`.
- A first-use "pinch to zoom" hint on phones (GPT).

## Round 2 (11 Dec 2026)

Both reviewers said "not yet". Every finding was checked against the code before deciding. G = Gemini, P = GPT.

### Fixed

| Finding | What changed | Proof |
| --- | --- | --- |
| P-H1: Cancel ignored while the new file is checked | The final check looks at Cancel before opening the file, between every page and before the last step. A cancel there always ends as "cancelled", never as a result or a failed check. | `tests/unit/verifyFixtures.test.ts` "stops with a cancel wherever Cancel lands": presses Cancel at the 1st, 2nd, 3rd, 4th, 5th, 50th, second-to-last and last point the check looks, on the 100-page fixture. Every one must end as a cancel. |
| P-H2: no whole-document memory ceiling | The finished page images may use at most 1/16 of the device's memory (96 to 512 MB), or 150 MB on phones and 400 MB on computers when the browser doesn't say. Past that, export stops with advice (fewer pages, or Smaller file). | `tests/unit/export.test.ts` "whole-document memory ceiling" |
| P-H3: CSP wording overclaimed "same origin" | Privacy page, `vite.config.ts`, brief and deploy doc now say what is true: the page can only talk to the site it came from, and that site is plain files with nothing that could accept an upload. GitHub Pages is marked "not for the public launch" because it ignores `_headers`. | `tests/e2e/privacy.spec.ts` "a whole journey sends nothing anywhere, and breaks no security rule": only GET/HEAD, no request body, no CSP violations |
| P-M1: fingerprint computed when Remember is off | Only computed when Remember is on. | code: `src/pdf/load.ts`, `src/state/useDocument.ts` |
| P-M3, G-High: address rule needed a digit written as `\\d`; spilled into the next column | Fixed the check (a digit or a comma). Wide same-line gaps are now a column break that no rule crosses. | `tests/unit/round2Rules.test.ts`, `tests/unit/detect.test.ts` "marks a wide gap (a column break) with a tab" |
| P-M4: impossible dates (31/02) suggested | Real calendar check, leap years included; month-name dates checked too. | `round2Rules.test.ts` |
| P-M5, G-High: output name could carry the original name (hyphen names slipped past the check) | Default name is always `redacted-document.pdf`. The user can rename; a private-looking name still gets a warning, now with `-` and `_` treated as spaces. | `tests/unit/export.test.ts` "output file name" |
| P-M6: barcode scan that skipped a page said "done" | Three states: done, partial (names the pages it couldn't check), error. | `tests/unit/barcodeScan.test.ts` |
| P-M7: no phone test for a first scan opened offline | Added. | `tests/e2e/mobile.spec.ts` "a first scan opened offline" |
| G: names after Mr/Mrs/Shri/Smt not found | Titles allowed before a name. | `round2Rules.test.ts` |
| G: "15 JAN 1990" in capitals missed | Capital month names accepted. | `round2Rules.test.ts` |
| G: OCR read "DISABILITY" as a PAN | OCR PAN needs real digits where a PAN has them; OCR Aadhaar needs at least 8 real digits. | `round2Rules.test.ts` |
| G: one failed barcode load broke it for the session | A failed load is forgotten so the next try starts fresh; a failed read resets the reader once and retries. | code: `src/detect/barcodes.ts` |
| G: two OCR runs could interleave in one worker; Cancel ignored mid-page; deep scan used the original rotation | OCR calls queue; Cancel checked inside the page; deep scan uses the rotation on screen. | code: `src/ocr/ocr.ts`, `src/detect/ocrScan.ts`, `Viewer.tsx` |
| G: final check missed some structures | Also rejects `/ObjStm`, `/XFA`, `/RichMedia`, `/Launch`, `/URI`, `/GoToR`, `/SubmitForm`; decodes `#hh` name escapes; asks PDF.js for annotations, attachments, scripts, bookmarks, form fields and the AcroForm/XFA/signature/encryption flags. | `tests/unit/verifyFixtures.test.ts`: fixtures 05, 08, 09, 10 must fail |
| G: result screen cramped on phones; blank if the preview fails | Report folds away on phones ("See report"); a clear message if the preview can't be drawn. | `tests/e2e/mobile.spec.ts`, `share.spec.ts` |
| G: Email tile raced the download | The download starts first, the mail app opens a moment later. | `tests/e2e/share.spec.ts` |
| G: nested dialogs both handled Tab/Escape | Only the top dialog does. | code: `src/ui/useFocusTrap.ts` |
| G: a pending password prompt could survive opening another file | Cleared first. | code: `src/state/useDocument.ts` |
| P: independent PDF check in CI | `.github/workflows/ci.yml` installs Poppler; the export test fails in CI if it's missing instead of skipping. | `tests/e2e/export.spec.ts` |
| P, G: pack missing files and real test output | Pack now includes the extra source, every new test file, `package.json`, CI, deploy notes and the runners' own output. | this pack |

### Checked, no change needed

- P-M2 "inline styles are blocked by `style-src 'self'`": not so. React sets styles through the CSSOM, which CSP allows; only `style="…"` attributes are blocked. A test proves both halves: `tests/e2e/privacy.spec.ts` "React sets style values in a way the security policy allows (the export bar really moves)", which also checks that a `style` attribute is refused.
- P: IFSC "a product decision to revisit". Kept: it is a suggestion the user approves like every other, never applied on its own, and the "keep what they need to check" note sits above the list.

### Still open, and who owns it

- Five task-based usability sessions (P): a pre-launch gate run by the maker, plan in `docs/usability-test-plan.md`.
- Testing on real low-memory phones: needs real devices, not possible in this build environment.
- Feature freeze continues; the round 1 "Later" list stands.

## Round 3 (11 Dec 2026)

### Found by the maker while testing: export refused in Safari

Exporting the sample bank statement failed with "Redaction on page 1 could not be confirmed". Cause: Safari 26 (by default) and Brave add faint random noise to pixels a page reads back from a canvas, to stop fingerprinting. The check that every pixel inside a box is black demanded exactly 0,0,0, so the noise failed it. The boxes were burned correctly; only the check misread them.

- The check now accepts "clearly black" (each colour channel at most 48 of 255, nearly opaque). Paper, backgrounds and coloured or grey text still fail it.
- If a browser blocks pixel reading entirely (some strict privacy modes return blank pixels), the user is told exactly that, and no file is made.
- Proof: `tests/e2e/review-fixes.spec.ts` "export works in browsers that add noise to canvas read-back" and "a browser that blocks canvas read-back gets a clear reason, and no file". Both failed on the old code and pass now. Unit cases in `tests/unit/export.test.ts` "checking a burned box tolerates anti-fingerprinting noise".

### Fixed

| Finding | What changed | Proof |
| --- | --- | --- |
| G: `readWithRetry` reset the reader but didn't retry | It now really tries once more with a fresh reader before reporting the page as not checked. | code: `src/detect/barcodes.ts` |
| G: a replaced OCR run could still add its results | The abort check now comes before results are added. | code: `Viewer.tsx` `runOcr` |
| G: export progress briefly showed all pages, not the kept ones | Uses the kept page count from the start. | code: `Viewer.tsx` `startExport` |
| G: brief still said Round 2 | Updated. | `REVIEW-BRIEF.md` |
| P: no test that the memory ceiling really stops an export | Budget logic is its own function with unit tests, and a browser test makes every page image 60 MB on a "1 GB" device: export stops at page 2 with the advice, and no file. | `tests/unit/export.test.ts`, `tests/e2e/review-fixes.spec.ts` "an export too big for the device stops cleanly" |
| P: privacy test allowed same-site requests with a query string | It now fails on any query string, and on any fake document value or the file name appearing in any URL, plain or encoded. | `tests/e2e/privacy.spec.ts` "a whole journey sends nothing anywhere" |
| P: no accessibility evidence | axe-core scans (WCAG 2.0 to 2.2, A and AA rules) of the start screen, editor, export dialog, finished screen, privacy page and, on a phone, the start screen, editor and review sheet. What it found was fixed: buttons whose spoken name didn't contain their visible text (2.5.3), the suggestion list buttons that read only "Show on page 1" instead of the detail, the check list markup, and a preview that couldn't be scrolled by keyboard. | `tests/e2e/a11y.spec.ts`, `tests/e2e/mobile.spec.ts` |
| P: CI run evidence | Last push ran green on GitHub Actions: https://github.com/FireBird1195/redacty/actions/runs/48634478691 | link |

One documented exception in the accessibility scan: the highlights drawn over the page's own text are as small as that text. WCAG 2.5.8 allows this because each has a full-size equivalent (Redact / Keep in the review list).

### Checked, no change needed

- G: the 400 ms delay before opening the mail app on desktop Safari. Can't be tested here; added to the maker's launch checks below.
- G/P: the PDF.js "standardFontDataUrl" warning in unit output. It comes from Node, where tests can't fetch the font files; browsers get them from the site itself. Harmless, left as is.

### Maker's launch checks (not possible from the build environment)

1. Deploy to Cloudflare Pages (`docs/deploy.md`), then check the live headers (CSP, HSTS, frame-ancestors, nosniff, Referrer-Policy) and that the project has no Functions.
   **Done 11 Dec 2026** on Cloudflare Workers (static files only, `wrangler.jsonc` has no script): https://redacty.tejaspande1195.workers.dev/
   - securityheaders.com over HTTPS: **A+**. CSP with `frame-ancestors 'none'`, HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy and COOP all served as real headers.
   - Live run of the sample bank statement with three boxes: export passed 6 of 6 checks.
   - Cloudflare adds its own `NEL` / `Report-To` headers, which let a browser report failed requests (addresses and error types, never file contents) to Cloudflare. `_headers` asks to drop them; at the last check they were still sent.
   - Plain `http://` isn't redirected on workers.dev. Browsers that visited once over HTTPS keep using it (HSTS); a custom domain with "Always Use HTTPS" would close this.
2. Export a 50 to 100 page scanned PDF on a low-memory Android phone and on an iPhone.
3. Desktop Safari: export, then Email, and confirm both the download and the mail app open.
4. A short VoiceOver or NVDA pass through open, review, export, download.
5. The five usability sessions in `docs/usability-test-plan.md`.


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
- **Leak through the file name**: the original name is never reused; the download is called `redacted-document.pdf` unless the person renames it, and the export dialog warns if a typed name looks like it holds an identifier.
- **Leak through storage**: nothing stored by default. "Remember my boxes" stores positions only, 7-day expiry, Forget.
- **Malicious PDF**: PDF.js runs in a worker with scripting and XFA off; annotations render as pixels only.
- **Clickjacking / framing**: `frame-ancestors 'none'` and `X-Frame-Options: DENY` via `_headers` (host-dependent).

---

<!-- docs/deploy.md -->

# Deploying Redacty

The build is static files. `npm run build` puts everything in `dist/` (about 220 files, 22 MB, largest file 3.9 MB).

## Recommended: Cloudflare Pages (free)

Why: it sends the security headers in `dist/_headers` as real HTTP headers (CSP with `frame-ancestors`, HSTS,
no-referrer, nosniff). GitHub Pages can't send custom headers, so it only gets the CSP meta tag.

Free plan limits that matter (checked December 2026, https://developers.cloudflare.com/pages/platform/limits/):
20,000 files per site, 25 MiB per file, 500 builds a month, 1 build at a time. Redacty is well inside all of them.

Steps (needs your Cloudflare account):

1. Cloudflare dashboard > **Workers & Pages** > **Create application**. At the bottom, choose **Continue to Pages** (or
   **Get started** under Pages), then **Import an existing Git repository**. Steps checked December 2026:
   https://developers.cloudflare.com/pages/get-started/git-integration/
2. Choose GitHub, allow Cloudflare to see `FireBird1195/redacty`, pick it, **Begin setup**.
3. Production branch: `main`. Framework preset: None. Build command: `npm run build`. Build output directory: `dist`.
4. Environment variable: `NODE_VERSION` = `24` (the same as CI).
5. **Save and Deploy**. You get `https://<project>.pages.dev`. Every push to `main` redeploys. A custom domain is optional.

The repository has no `functions/` folder, so Pages runs no server code for this site. Keep it that way.

If Cloudflare opens the newer **Workers** setup instead of Pages, that works too: the repository has a
`wrangler.jsonc` that serves `dist/` as static files with no server code, and Workers apply `dist/_headers` the
same way (https://developers.cloudflare.com/workers/static-assets/headers/). Use build command `npm run build`,
deploy command `npx wrangler deploy`, variable `NODE_VERSION` = `24`, and leave Cloudflare Access off (it would
put a sign-in in front of the public site). Checked with `npx wrangler deploy --dry-run`: 248 files, no bindings.

After deploying, check:

- https://securityheaders.com with your URL: expect CSP (with `frame-ancestors`), HSTS, X-Content-Type-Options, Referrer-Policy and more.
- In the Pages project, Settings > Functions should show no functions.
- Open the site, DevTools > Network, redact a file: only requests to your own domain.
- Turn off Wi-Fi after the start screen loads: opening, redacting and exporting still work.

## Not for the public launch: GitHub Pages

The public site must be on a host that sends `dist/_headers` (Cloudflare Pages or Netlify), and must not have any
server functions turned on: the privacy promise relies on the site being plain files. GitHub Pages is fine for a
private preview only. It works because the build uses relative paths. You lose the header-based protections (framing protection, HSTS
settings); the CSP still applies through the meta tag.

---

# Source

## `package.json`

```json
{
  "name": "redacty",
  "private": true,
  "version": "0.2.0",
  "type": "module",
  "scripts": {
    "postinstall": "node scripts/copy-runtime-assets.mjs",
    "predev": "node scripts/copy-runtime-assets.mjs",
    "dev": "vite",
    "prebuild": "node scripts/copy-runtime-assets.mjs",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "lint": "oxlint",
    "typecheck": "tsc -b",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:e2e": "npm run build && playwright test",
    "fixtures": "node scripts/make-fixtures.ts",
    "sample": "node scripts/make-sample.ts"
  },
  "dependencies": {
    "@cantoo/pdf-lib": "2.11.1",
    "@fontsource-variable/inter-tight": "5.3.1",
    "@fontsource-variable/public-sans": "5.3.1",
    "@fontsource/courier-prime": "5.3.1",
    "@fontsource/ibm-plex-mono": "5.3.2",
    "@tesseract.js-data/eng": "1.0.0",
    "pdfjs-dist": "6.5.438",
    "react": "19.3.1",
    "react-dom": "19.3.1",
    "tesseract.js": "7.0.0",
    "zxing-wasm": "3.1.8"
  },
  "devDependencies": {
    "@axe-core/playwright": "^4.14.1",
    "@playwright/test": "1.65.2",
    "@tailwindcss/vite": "4.3.5",
    "@types/node": "^26.6.6",
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.3.0",
    "jsdom": "31.0.1",
    "oxlint": "^1.94.0",
    "tailwindcss": "4.3.5",
    "typescript": "~7.0.2",
    "vite": "^8.4.0",
    "vitest": "5.1.2"
  },
  "description": "Privacy-first PDF redaction that runs entirely in your browser.",
  "license": "MIT",
  "engines": {
    "node": "^22.22.2 || ^24.15.0 || >=26.0.0"
  }
}
```

## `.github/workflows/ci.yml`

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:

jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      # A second, independent PDF engine for the export tests.
      - run: sudo apt-get update && sudo apt-get install -y poppler-utils
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck
      - run: npm test -- --reporter=verbose
      - run: npx playwright install --with-deps chromium
      - run: npm run test:e2e -- --trace off
        env:
          CI: '1'
```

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
 * origin: the browser blocks any attempt to reach another site. It does NOT
 * stop a request to our own origin, so the second half of the promise is
 * that the origin is plain static files with nothing that accepts an upload
 * (no server code, no functions), and the browser tests fail on any request
 * that isn't a body-less GET. The policy and the static host together keep
 * the file on the device; neither alone would.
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

// "! NEL" and "! Report-To" ask Cloudflare to drop its own network-error
// reporting headers, which would let the browser send failed-request reports
// (addresses only, never file contents) to Cloudflare. Hosts that don't add
// them ignore these lines.
export const HEADERS_FILE = `/*
  Content-Security-Policy: ${CONTENT_SECURITY_POLICY}; frame-ancestors 'none'
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()
  Cross-Origin-Opener-Policy: same-origin
  Strict-Transport-Security: max-age=31536000
  ! NEL
  ! Report-To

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
  /** Work out the file's fingerprint (opt-in). Only "Remember my boxes" needs it. */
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
        fingerprint: options.fingerprint === true ? await fingerprintOf(bytes) : undefined,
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
      // A new file replaces any password-protected one still waiting for its password.
      pending.current = null;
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

/**
 * done: every page checked. partial: some pages couldn't be checked (named in
 * failedPages, 0-based) and the rest were. error: no page could be checked.
 * A scan with any failed page is never reported as done.
 */
export type BarcodeScanState =
  | { status: 'waiting' }
  | { status: 'scanning'; done: number; total: number; found: DetectionCandidate[] }
  | { status: 'done'; found: DetectionCandidate[] }
  | { status: 'partial'; found: DetectionCandidate[]; failedPages: number[] }
  | { status: 'error'; found: DetectionCandidate[]; failedPages: number[] };

export type BarcodeScanResult = Extract<BarcodeScanState, { status: 'done' | 'partial' | 'error' }>;

/** Checks each page in turn; a page that fails is recorded and the rest still run. Returns null if cancelled. */
export async function scanEveryPage(
  total: number,
  scanPage: (i: number) => Promise<DetectionCandidate[]>,
  opts: { cancelled?: () => boolean; onProgress?: (done: number, found: DetectionCandidate[]) => void } = {},
): Promise<BarcodeScanResult | null> {
  const found: DetectionCandidate[] = [];
  const failedPages: number[] = [];
  for (let i = 0; i < total; i++) {
    if (opts.cancelled?.()) return null;
    opts.onProgress?.(i, [...found]);
    try {
      found.push(...(await scanPage(i)));
    } catch {
      failedPages.push(i);
    }
  }
  if (opts.cancelled?.()) return null;
  if (failedPages.length === 0) return { status: 'done', found };
  return { status: failedPages.length === total ? 'error' : 'partial', found, failedPages };
}

/**
 * Looks for QR codes and barcodes after the text check finishes, so text
 * suggestions show up first. Each page is rendered and read on this device.
 */
export function useBarcodeScan(proxy: PDFDocumentProxy, pages: PageInfo[], start: boolean): BarcodeScanState {
  const [state, setState] = useState<BarcodeScanState>({ status: 'waiting' });
  useEffect(() => {
    if (!start) return;
    let cancelled = false;
    void scanEveryPage(pages.length, (i) => findBarcodesOnPage(proxy, pages[i]), {
      cancelled: () => cancelled,
      onProgress: (done, found) => setState({ status: 'scanning', done, total: pages.length, found }),
    }).then((result) => {
      if (result) setState(result);
    });
    return () => {
      cancelled = true;
    };
  }, [proxy, pages, start]);
  return state;
}
```

## `src/detect/normalize.ts`

```ts
import type { TextRun } from '../pdf/text';

/**
 * Rebuilds searchable page text from the pieces PDF.js gives us, while
 * remembering where every character came from.
 *
 * Why this matters: an identifier like "ABCPT1234Q" may be stored as three
 * separate pieces ("ABCPT", "1234", "Q"). If we searched each piece on its
 * own, we'd miss it. So we join pieces into one string, decide whether a gap
 * between pieces is a real space, and keep a map from each character back to
 * (piece, character position) so a match can be turned into a box on the page.
 *
 * Normalisation (NFKC) also turns look-alike characters into plain ones:
 * full-width digits "１２３" become "123", non-breaking spaces become spaces,
 * and various dashes become "-". Without this, regexes miss real identifiers.
 */
export interface CharSource {
  run: number;
  /** Character position within the run's original string. */
  index: number;
}

export interface PageText {
  text: string;
  /** For each character of `text`: its source, or null for an inserted space or line break. */
  sources: (CharSource | null)[];
}

const DASHES = /[‐-―−﹘﹣－]/g;
const SPACES = /[  -​  　]/g;

export function normalizeChar(ch: string): string {
  return ch.normalize('NFKC').replace(DASHES, '-').replace(SPACES, ' ');
}

/** Same line if their vertical centres are close relative to font size. */
function sameLine(a: TextRun, b: TextRun): boolean {
  const ca = (a.box.top + a.box.bottom) / 2;
  const cb = (b.box.top + b.box.bottom) / 2;
  return Math.abs(ca - cb) < 0.5 * Math.max(a.size, b.size);
}

export function buildPageText(runs: TextRun[]): PageText {
  let text = '';
  const sources: (CharSource | null)[] = [];
  const push = (s: string, src: CharSource | null) => {
    text += s;
    for (let i = 0; i < s.length; i++) sources.push(src);
  };

  runs.forEach((run, r) => {
    if (r > 0 && run.str.length > 0) {
      const prev = runs[r - 1];
      const lastChar = text[text.length - 1];
      if (prev.hasEOL || !sameLine(prev, run)) {
        if (lastChar !== '\n') push('\n', null);
      } else {
        // On the same line: insert a space only for a visible gap.
        const gap = run.box.left - prev.box.right;
        const size = Math.max(prev.size, run.size);
        const separate = run.isWord || gap > 0.15 * size;
        // A wide gap is a column break ("Address ...      Pay date ..."): mark
        // it with a tab, so a value never runs on into the next column.
        if (gap > 2 * size && lastChar !== '\t') {
          if (lastChar === ' ') {
            text = text.slice(0, -1);
            sources.pop();
          }
          push('\t', null);
        } else if (separate && lastChar !== ' ' && lastChar !== '\t' && run.str[0] !== ' ') push(' ', null);
      }
    }
    for (let i = 0; i < run.str.length; i++) push(normalizeChar(run.str[i]), { run: r, index: i });
    if (run.hasEOL && run.str.length > 0) push('\n', null);
  });

  return { text, sources };
}

/** True if the page has essentially no extractable text (likely a scan). */
export function looksLikeNoText(runs: TextRun[]): boolean {
  const chars = runs.reduce((n, r) => n + r.str.replace(/\s/g, '').length, 0);
  return chars < 3;
}
```

## `src/detect/match.ts`

```ts
import { clampRect, pdfRectToNormalized } from '../geometry/coords';
import type { TextRun } from '../pdf/text';
import type { DetectionCandidate } from '../types/detection';
import type { NormalizedRect } from '../types/redaction';
import { buildPageText, type CharSource } from './normalize';
import { RULES } from './rules';
import { conservativeCharSpan } from './charWidths';

/**
 * Extra margin around each match, as a fraction of font size. Covering a
 * little too much is safe; covering too little leaves part of a digit visible.
 * Horizontal margin is larger because letter positions inside a text piece
 * are estimated (see charWidths.ts).
 */
const PAD_X = 0.3;
const PAD_Y = 0.1;

interface RawMatch {
  start: number;
  end: number;
  text: string;
  rule: (typeof RULES)[number];
  validation: DetectionCandidate['validation'];
}

/** Runs every rule over the page text; resolves overlaps by rule priority. */
export function findMatches(text: string, opts: { ocr?: boolean } = {}): RawMatch[] {
  const all: RawMatch[] = [];
  for (const rule of RULES) {
    if (rule.ocrOnly && !opts.ocr) continue;
    for (const m of text.matchAll(rule.pattern)) {
      // Context rules match "label + value" but only the value is sensitive.
      const [start, rawEnd] = rule.group ? m.indices![rule.group]! : [m.index, m.index + m[0].length];
      // Sentence punctuation after a value ("… ASHA TESTUSER.") isn't part of it.
      let end = rawEnd;
      while (end > start + 1 && '.,;:'.includes(text[end - 1])) end--;
      const value = text.slice(start, end);
      const validation = rule.validate(value);
      if (validation) all.push({ start, end, text: value, rule, validation });
    }
  }
  all.sort((a, b) => a.rule.priority - b.rule.priority || a.start - b.start);
  const kept: RawMatch[] = [];
  for (const m of all) {
    if (!kept.some((k) => m.start < k.end && k.start < m.end)) kept.push(m);
  }
  return kept.sort((a, b) => a.start - b.start);
}

/**
 * Turns the characters of one match into boxes on the page.
 *
 * Characters from the same text piece become one box. Within a piece we
 * estimate letter positions from typical letter widths (PDF.js only gives the
 * width of the whole piece), then add a safety margin.
 */
export function matchToRects(
  sources: (CharSource | null)[],
  start: number,
  end: number,
  runs: TextRun[],
  view: [number, number, number, number],
): NormalizedRect[] {
  const byRun = new Map<number, { min: number; max: number }>();
  for (let i = start; i < end; i++) {
    const s = sources[i];
    if (!s) continue;
    const r = byRun.get(s.run);
    if (r) {
      r.min = Math.min(r.min, s.index);
      r.max = Math.max(r.max, s.index);
    } else byRun.set(s.run, { min: s.index, max: s.index });
  }
  const rects: NormalizedRect[] = [];
  for (const [runIndex, { min, max }] of byRun) {
    const run = runs[runIndex];
    const w = run.box.right - run.box.left;
    const span = conservativeCharSpan(run.str, min, max);
    const left = run.box.left + w * span.from - PAD_X * run.size;
    const right = run.box.left + w * span.to + PAD_X * run.size;
    const pdf = { left, right, bottom: run.box.bottom - PAD_Y * run.size, top: run.box.top + PAD_Y * run.size };
    rects.push(clampRect(pdfRectToNormalized(pdf, view)));
  }
  return mergeSameLine(rects);
}

/** Merges boxes that sit side by side on one line into a single box. */
function mergeSameLine(rects: NormalizedRect[]): NormalizedRect[] {
  const sorted = [...rects].sort((a, b) => a.y - b.y || a.x - b.x);
  const out: NormalizedRect[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    const overlapY = last && Math.min(last.y + last.height, r.y + r.height) - Math.max(last.y, r.y);
    if (last && overlapY > 0.5 * Math.min(last.height, r.height)) {
      const x1 = Math.min(last.x, r.x);
      const y1 = Math.min(last.y, r.y);
      const x2 = Math.max(last.x + last.width, r.x + r.width);
      const y2 = Math.max(last.y + last.height, r.y + r.height);
      out[out.length - 1] = { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
    } else out.push(r);
  }
  return out;
}

export function detectOnPage(
  runs: TextRun[],
  view: [number, number, number, number],
  page: number,
  /** Ids are stable across scans (same file, same match), so "Scan again" keeps decisions. */
  idPrefix = 'text',
): DetectionCandidate[] {
  const { text, sources } = buildPageText(runs);
  // Text read from images gets extra rules that forgive look-alike characters.
  const ocr = runs.some((r) => r.isWord);
  return findMatches(text, { ocr }).map((m) => ({
    id: `${idPrefix}-${page}-${m.start}-${m.end}`,
    page,
    category: m.rule.category,
    matchedText: m.text.replace(/\n/g, ''),
    rects: matchToRects(sources, m.start, m.end, runs, view),
    validation: m.validation,
    ...(m.rule.evidence ? { evidence: m.rule.evidence } : {}),
  }));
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
  // At least one real digit where the digits go, so a word like DISABILITY
  // (I, L, I, T read as 1117) is never taken for a PAN.
  if (!/\d/.test(t.slice(5, 9))) return null;
  const fixed = [...t].map((c, i) => (i >= 5 && i <= 8 ? toDigit(c) : toLetter(c))).join('');
  return new RegExp(`^[A-Z]{3}[${PAN_HOLDER_TYPES}][A-Z]\\d{4}[A-Z]$`).test(fixed) ? fixed : null;
}

/** Reads a 12-digit OCR token as an Aadhaar number, fixing look-alikes. */
export function ocrAadhaar(token: string): string | null {
  const raw = token.replace(/[\s-]/g, '');
  // Mostly real digits: look-alike letters fix a few misreads, not a whole word.
  if ((raw.match(/\d/g) ?? []).length < 8) return null;
  const fixed = [...raw].map(toDigit).join('');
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

const MONTH_NAMES = 'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
// Also in capitals ("14 AUG 1995"), as on bank statements and passports.
const MONTHS = `${MONTH_NAMES}|${MONTH_NAMES.toUpperCase()}`;
const DATE = `\\d{1,2}[/.-]\\d{1,2}[/.-](?:\\d{4}|\\d{2})|\\d{1,2}(?:st|nd|rd|th)?[ -](?:${MONTHS})\\.?,?[ -]\\d{4}|(?:${MONTHS})\\.? \\d{1,2},? \\d{4}|\\d{4}-\\d{2}-\\d{2}`;
// Spaces between the words are optional because OCR often merges them ("Dateof Birth").
const DOB_LABEL = `(?:D\\.? ?O\\.? ?B\\.?|(?:[Dd]ate|DATE|[Yy]ear|YEAR) ?(?:of|OF) ?(?:[Bb][il1]rth|BIRTH)|[Bb]irth ?[Dd]ate|[Bb]orn(?: on)?|जन्म ?(?:तिथि|की ?तारीख))`;

/** True if the day exists in that month and year (30 April, 29 February only in leap years). */
function realDay(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1) return false;
  const days = [31, y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return d <= days[m - 1];
}

const MONTH_INDEX = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** A real calendar date, year 1900-2100. Numeric dates may be day/month or month/day. */
export function plausibleDate(s: string): boolean {
  const inRange = (y: number) => y >= 1900 && y <= 2100;
  const numeric = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
  if (numeric) {
    const [a, b] = [Number(numeric[1]), Number(numeric[2])];
    const yy = Number(numeric[3]);
    // Two-digit years: 30-99 are 1900s, 00-29 are 2000s.
    const year = numeric[3].length === 2 ? (yy >= 30 ? 1900 + yy : 2000 + yy) : yy;
    return inRange(year) && (realDay(year, b, a) || realDay(year, a, b));
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso) return inRange(Number(iso[1])) && realDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const year = /(\d{4})$/.exec(s);
  if (!year || !inRange(Number(year[1]))) return false;
  // Month-name forms: "14 Aug 1995", "Aug 14, 1995".
  const month = MONTH_INDEX.findIndex((m) => s.toLowerCase().includes(m)) + 1;
  const day = /(?:^|\D)(\d{1,2})(?:st|nd|rd|th)?(?=\D)/.exec(s);
  return month > 0 && day ? realDay(Number(year[1]), month, Number(day[1])) : true;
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
// A title before the name ("Mr. Rohan Mehta", "Smt Asha Devi") is skipped:
// it isn't private, and the name after it is what gets boxed.
const TITLE = `(?:(?:Mr|Mrs|Ms|Miss|Mx|Dr|Shri|Smt|Sri|Kum|Prof|MR|MRS|MS|MISS|DR|SHRI|SMT|SRI|KUM|PROF)\\.?[ \\t]+)?`;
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
    pattern: new RegExp(`(?<![A-Za-z])(?:${NAME_LABEL})(?![A-Za-z])[^\\n:]{0,20}?:?[ \\t]*(?:\\n[^A-Za-z\\n]{0,4})?\\n?[ \\t]*${TITLE}(${NAME_VALUE})`, 'gd'),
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
    // Stops at a column break (a tab, see normalize.ts), so it never takes in
    // the next column's label and value.
    pattern: new RegExp(`(?<![A-Za-z])(?:${ADDRESS_LABEL})(?![A-Za-z])[ \\t]*[:.-]?[ \\t]*\\n?[ \\t]*([^\\n\\t]{8,160})`, 'gd'),
    group: 1,
    // A real address has letters and a number or a comma.
    validate: (m) => (/[A-Za-z]{3}/.test(m) && /\d|,/.test(m) ? 'format-only' : null),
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
        if (opts.signal?.aborted) throw new DOMException('OCR cancelled', 'AbortError');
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
  }).catch((err) => {
    // Don't keep a failed download: the next file tries again (after a dropped connection, say).
    readerPromise = null;
    throw err;
  });
  return readerPromise;
}

/** Downloads and starts the reader early (small: about 1 MB), so it also works if the connection drops later. */
export async function warmBarcodeReader(): Promise<void> {
  await readWithRetry((r) => r.readBarcodes(new ImageData(1, 1), {}));
}

/**
 * The reader's WebAssembly file is fetched on first use, and the library
 * remembers a failed fetch for good. So after a failure, throw that reader
 * away and try once more with a fresh one (a dropped connection shouldn't
 * break QR codes for the rest of the visit). If the second try fails too, the
 * page is reported as not checked.
 */
async function readWithRetry<T>(read: (r: Reader) => Promise<T>): Promise<T> {
  const attempt = async () => {
    const reader = await getReader();
    try {
      return await read(reader);
    } catch (err) {
      reader.purgeZXingModule();
      readerPromise = null;
      throw err;
    }
  };
  try {
    return await attempt();
  } catch {
    return attempt();
  }
}

/** Renders one page and looks for any QR code or barcode on it. */
export async function findBarcodesOnPage(doc: PDFDocumentProxy, page: PageInfo): Promise<DetectionCandidate[]> {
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
    const results = await readWithRetry((r) => r.readBarcodes(image, { tryHarder: true, maxNumberOfSymbols: 32 }));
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
// One engine is shared, and its reading mode is a setting on the engine, so
// jobs run one after another: a new file's pass can never pick up the mode
// of a pass that is still finishing.
let queue: Promise<unknown> = Promise.resolve();

export function recognizeWords(canvas: HTMLCanvasElement, opts: { sparse?: boolean } = {}): Promise<OcrWord[]> {
  const job = queue.then(() => recognizeNow(canvas, opts));
  queue = job.catch(() => undefined);
  return job;
}

async function recognizeNow(canvas: HTMLCanvasElement, opts: { sparse?: boolean }): Promise<OcrWord[]> {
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
import { burnRedactions, canCheckPixels, verifyBurned } from './burn';
import { verifyOutput } from './verify';
import { safeOutputName, tidyFileName } from './outputName';

export { safeOutputName } from './outputName';

/**
 * The largest canvas we create during export. iOS Safari refuses canvases
 * above ~16.7 million pixels and returns a blank image instead of an error,
 * so we stay below it and lower the resolution for very large pages.
 */
export const MAX_EXPORT_PIXELS = 16_000_000;

export type ExportErrorKind = 'cancelled' | 'too-large' | 'render-failed' | 'burn-failed' | 'verification-failed' | 'unknown';

/**
 * A ceiling for the whole document, not just one page. Freeing each canvas
 * keeps one page small, but the finished page images add up: they sit in the
 * new PDF, then in its saved bytes, then in the copy opened for checking and
 * for the preview (roughly four copies at the end). So the encoded images may
 * use at most 1/16 of the device's memory where the browser says how much
 * there is, or a cautious fixed amount where it doesn't.
 */
export function exportBudgetBytes(env: { deviceMemoryGb?: number; phone?: boolean } = deviceInfo()): number {
  const MB = 1024 * 1024;
  if (env.deviceMemoryGb) return Math.min(512, Math.max(96, (env.deviceMemoryGb * 1024) / 16)) * MB;
  return (env.phone ? 150 : 400) * MB;
}

function deviceInfo() {
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { deviceMemory?: number });
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return { deviceMemoryGb: nav?.deviceMemory, phone };
}

/**
 * Keeps count of the finished page images and stops the export, cleanly and
 * with advice, the moment they pass the budget: before the browser runs out
 * of memory and reloads the tab. Returns the function to call after each page.
 */
export function memoryBudget(budget: number, pageCount: number, quality: ExportQuality) {
  let used = 0;
  return (bytes: number, pageIndex: number) => {
    used += bytes;
    if (used <= budget) return;
    const mb = Math.round(budget / (1024 * 1024));
    throw new ExportError(
      `This document is too big to export on this device in one go (the images pass ${mb} MB by page ${pageIndex + 1} of ${pageCount}). ${quality === 'high' ? 'Try Balanced quality, or ' : 'Try '}leaving some pages out and exporting in parts.`,
      'too-large',
    );
  };
}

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
  /** Overrides the memory ceiling (for tests). */
  budgetBytes?: number;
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
  const spend = memoryBudget(o.budgetBytes ?? exportBudgetBytes(), o.pages.length, o.quality);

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
        if (!canCheckPixels()) {
          throw new ExportError(
            "This browser's privacy setting hides page images from the page itself, so the boxes can't be checked. Try another browser, or allow canvas access for this site.",
            'burn-failed',
          );
        }
        throw new ExportError(`Redaction on page ${index + 1} could not be confirmed`, 'burn-failed');
      }

      const jpeg = await canvasToJpeg(canvas, QUALITY_JPEG[o.quality]);
      check();
      spend(jpeg.length, i);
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
  let verification;
  try {
    verification = await verifyOutput(bytes, o.pages, o.sourcePages, o.signal);
  } catch (err) {
    check(); // cancelled while checking: report it as a cancel, never a result
    throw err;
  }
  check();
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

/**
 * How far from pure black a pixel may read and still count as black. Some
 * browsers add faint random noise whenever a page reads pixels back, to stop
 * fingerprinting (Safari 26 by default, Brave, and others), so a filled box
 * can read as 0-20 instead of exactly 0. Anything left unburned still fails:
 * paper and backgrounds read near 255, and coloured text well above this.
 */
export const BLACK_TOLERANCE = 48;

function nearBlack(d: Uint8ClampedArray, i: number) {
  return d[i] <= BLACK_TOLERANCE && d[i + 1] <= BLACK_TOLERANCE && d[i + 2] <= BLACK_TOLERANCE && d[i + 3] >= 255 - BLACK_TOLERANCE;
}

/** Confirms every pixel inside each box reads as black (used right after burning). */
export function verifyBurned(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, pixelRects: NormalizedRect[]): boolean {
  const { width, height } = ctx.canvas;
  for (const r of pixelRects) {
    const s = snapOutward(r, width, height);
    if (s.width === 0 || s.height === 0) continue;
    const data = ctx.getImageData(s.x, s.y, s.width, s.height).data;
    for (let i = 0; i < data.length; i += 4) if (!nearBlack(data, i)) return false;
  }
  return true;
}

/**
 * Whether this browser lets the page read back what it drew, closely enough
 * to check a box. Some privacy settings (Firefox's resist-fingerprinting mode,
 * for one) hand back blank or random pixels instead; then no box can ever be
 * confirmed, and the user deserves to be told why.
 */
export function canCheckPixels(): boolean {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return false;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 8, 8);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 4, 8);
    const d = ctx.getImageData(0, 0, 8, 8).data;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const i = (y * 8 + x) * 4;
        const black = nearBlack(d, i);
        if ((x < 4) !== black) return false;
      }
    }
    return true;
  } catch {
    return false;
  }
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
  ['/ObjStm', 'compressed object streams (could hide any of the above)'],
  ['/XFA', 'form fields'],
  ['/RichMedia', 'embedded media'],
  ['/Launch', 'actions'],
  ['/URI', 'links'],
  ['/GoToR', 'links'],
  ['/SubmitForm', 'form actions'],
];

/**
 * Removes the contents of every stream...endstream block (image data). The
 * end marker needn't follow a line break; if image bytes happen to contain
 * "endstream", the rest is scanned as structure, which can only make the
 * check stricter, never looser.
 */
export function withoutStreams(raw: string): string {
  return raw.replace(/stream\r?\n[\s\S]*?endstream/g, 'stream endstream');
}

/** Turns escaped name characters back into letters (/J#53 is /JS), so they can't hide a key. */
export function decodeNames(raw: string): string {
  return raw.replace(/#([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

const ALLOWED_INFO_KEYS = new Set(['Producer']);

export async function verifyOutput(bytes: Uint8Array, pages: ExportPage[], sourcePages: PageInfo[], signal?: AbortSignal): Promise<VerificationResult> {
  const checks: VerificationCheck[] = [];
  const stopIfCancelled = () => {
    if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
  };
  let opened;
  try {
    opened = await openPdf(bytes, { fileName: 'output.pdf', signal });
    checks.push({ id: 'opens', label: 'The redacted PDF opens correctly', passed: true });
  } catch (err) {
    stopIfCancelled(); // a cancel is a cancel, not a failed check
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
    let annotations = 0;
    for (let i = 1; i <= proxy.numPages; i++) {
      stopIfCancelled();
      const page = await proxy.getPage(i);
      const content = await page.getTextContent();
      for (const item of content.items) if ('str' in item) textChars += item.str.replace(/\s/g, '').length;
      annotations += (await page.getAnnotations()).length;
      page.cleanup();
    }
    stopIfCancelled();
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
    // PDF.js reports these flags on every file; they must all be off.
    const flagged = ['IsAcroFormPresent', 'IsXFAPresent', 'IsCollectionPresent', 'IsSignaturesPresent', 'EncryptFilterName'].filter((k) => !!info[k]);
    const metaOk = extraKeys.length === 0 && flagged.length === 0 && !metadata && info.Producer === 'Redacty';
    checks.push({
      id: 'no-metadata',
      label: 'Original document details (title, author, dates, XMP) were not carried over',
      passed: metaOk,
      detail: metaOk ? undefined : `Unexpected: ${[...extraKeys, ...flagged].join(', ') || 'XMP metadata'}`,
    });

    // Look only at the PDF's structure, not inside image data: compressed
    // image bytes are random and can contain "/JS" by pure chance.
    // Two independent looks: a scan of the file's own bytes, and PDF.js's
    // parsed view (attachments, scripts, bookmarks, annotations, forms).
    const raw = decodeNames(withoutStreams(new TextDecoder('latin1').decode(bytes)));
    const found = FORBIDDEN_STRUCTURES.filter(([key]) => new RegExp(`${key.replace('/', '\\/')}(?![A-Za-z])`).test(raw)).map(([, label]) => label);
    const attachments = await proxy.getAttachments();
    if (attachments && Object.keys(attachments).length) found.push('attachments');
    const scripts = await proxy.getJSActions();
    if (scripts && Object.keys(scripts).length) found.push('JavaScript');
    const outline = await proxy.getOutline();
    if (outline && outline.length) found.push('bookmarks');
    if (annotations) found.push('annotations');
    const fields = await proxy.getFieldObjects();
    if (fields && Object.keys(fields).length) found.push('form fields');
    stopIfCancelled();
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
 * The redacted file's name. The original's name is not reused: names often
 * carry the very details being hidden ("Asha_Mehta_PAN_ABCPT1234Q.pdf"), and
 * a plain personal name can't be spotted by pattern rules. People can rename
 * it in the export dialog, which warns if the new name looks private.
 */
export const DEFAULT_OUTPUT_NAME = 'redacted-document.pdf';

/** Kept for callers that pass the original name; it is deliberately ignored. */
export function safeOutputName(_original?: string): string {
  return DEFAULT_OUTPUT_NAME;
}

/** Keeps it a plain, portable file name. */
function plain(name: string): string {
  // oxlint-disable-next-line no-control-regex -- control characters are exactly what we strip
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^[-\s.]+|[-\s]+$/g, '').slice(0, 120);
}

/** A name typed by the person: made safe for every system, always ending in .pdf. */
export function tidyFileName(typed: string): string {
  const base = plain(typed.trim().replace(/\.pdf$/i, ''));
  return base ? `${base}.pdf` : DEFAULT_OUTPUT_NAME;
}

/**
 * True if the name seems to contain a detail the rules would flag (a PAN, a
 * phone number…). File names join words with _ and -, and many rules refuse a
 * number that touches a hyphen, so the name is also checked with both turned
 * into spaces.
 */
export function nameLooksPrivate(name: string): boolean {
  const base = name.replace(/\.pdf$/i, '');
  return [base, base.replace(/_+/g, ' '), base.replace(/[_-]+/g, ' ')].some((v) => findMatches(v).length > 0);
}
```

## `src/geometry/coords.ts`

```ts
/**
 * Coordinate transformations: the most safety-critical maths in Redacty.
 * A box that ends up a few points away from where the user drew it is a
 * silent leak, so every function here is small, pure and unit tested.
 *
 * Four coordinate spaces:
 *
 * 1. PDF user space: points (1/72 inch), origin BOTTOM-left, y grows UP,
 *    possibly offset (a page's visible area can start at e.g. x = 36).
 *    This is what PDF.js text extraction reports (Phase 4).
 * 2. Normalised unrotated (STORED): fractions 0..1, origin top-left, y down,
 *    on the page as stored, before /Rotate.
 * 3. Normalised displayed: fractions 0..1 of the page as the user sees it,
 *    after /Rotate. This is what the pointer gives us on screen.
 * 4. Pixels: displayed space multiplied by a canvas or CSS size. Never stored.
 *
 * Zoom, scrolling, window size and device pixel ratio all live in step 4 only,
 * which is why none of them can move a stored box.
 */
import type { NormalizedRect } from '../types/redaction';
import type { PageInfo, Rotation } from '../types/pdf';

export interface Point {
  x: number;
  y: number;
}

/**
 * Unrotated -> displayed, for a page rotated clockwise by `rotation` degrees
 * (PDF /Rotate is clockwise). Example for 90 degrees: the stored top-left
 * corner (0,0) ends up at the displayed top-right corner (1,0).
 */
export function toDisplayedPoint(p: Point, rotation: Rotation): Point {
  switch (rotation) {
    case 0:
      return { x: p.x, y: p.y };
    case 90:
      return { x: 1 - p.y, y: p.x };
    case 180:
      return { x: 1 - p.x, y: 1 - p.y };
    case 270:
      return { x: p.y, y: 1 - p.x };
  }
}

/** Displayed -> unrotated. The exact inverse of toDisplayedPoint. */
export function toUnrotatedPoint(p: Point, rotation: Rotation): Point {
  switch (rotation) {
    case 0:
      return { x: p.x, y: p.y };
    case 90:
      return { x: p.y, y: 1 - p.x };
    case 180:
      return { x: 1 - p.x, y: 1 - p.y };
    case 270:
      return { x: 1 - p.y, y: p.x };
  }
}

/** Builds a rect from any two opposite corners (the user may drag in any direction). */
export function rectFromPoints(a: Point, b: Point): NormalizedRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}

function mapRect(r: NormalizedRect, map: (p: Point) => Point): NormalizedRect {
  return rectFromPoints(map({ x: r.x, y: r.y }), map({ x: r.x + r.width, y: r.y + r.height }));
}

export const toDisplayedRect = (r: NormalizedRect, rotation: Rotation) => mapRect(r, (p) => toDisplayedPoint(p, rotation));
export const toUnrotatedRect = (r: NormalizedRect, rotation: Rotation) => mapRect(r, (p) => toUnrotatedPoint(p, rotation));

/** Keeps a rect inside the page (a drag can end outside it). */
export function clampRect(r: NormalizedRect): NormalizedRect {
  const x1 = Math.max(0, Math.min(1, r.x));
  const y1 = Math.max(0, Math.min(1, r.y));
  const x2 = Math.max(0, Math.min(1, r.x + r.width));
  const y2 = Math.max(0, Math.min(1, r.y + r.height));
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

/**
 * Screen pointer position -> normalised displayed point.
 * `box` is the page element's on-screen rectangle (getBoundingClientRect),
 * which already accounts for zoom and scrolling. Device pixel ratio does not
 * matter here because both values are in CSS pixels.
 */
export function clientToDisplayed(clientX: number, clientY: number, box: { left: number; top: number; width: number; height: number }): Point {
  return { x: (clientX - box.left) / box.width, y: (clientY - box.top) / box.height };
}

/**
 * PDF user-space rectangle (as reported by PDF.js for text, origin bottom-left)
 * -> normalised unrotated rect. `view` is the page's visible box [x1, y1, x2, y2].
 */
export function pdfRectToNormalized(
  pdf: { left: number; bottom: number; right: number; top: number },
  view: [number, number, number, number],
): NormalizedRect {
  const [vx1, vy1, vx2, vy2] = view;
  const w = vx2 - vx1;
  const h = vy2 - vy1;
  return rectFromPoints(
    { x: (pdf.left - vx1) / w, y: (vy2 - pdf.top) / h },
    { x: (pdf.right - vx1) / w, y: (vy2 - pdf.bottom) / h },
  );
}

/**
 * Stored rect -> pixel rect on a canvas rendered with the page's rotation
 * applied, `scale` canvas pixels per PDF point. This is how export (Phase 5)
 * will know exactly which pixels to paint black.
 */
export function toCanvasPixels(r: NormalizedRect, page: PageInfo, scale: number): NormalizedRect {
  const sideways = page.rotation === 90 || page.rotation === 270;
  const w = (sideways ? page.heightPt : page.widthPt) * scale;
  const h = (sideways ? page.widthPt : page.heightPt) * scale;
  const d = toDisplayedRect(r, page.rotation);
  return { x: d.x * w, y: d.y * h, width: d.width * w, height: d.height * h };
}
```

## `src/ui/components/Viewer.tsx`

```tsx
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { newId } from '../../lib/newId';
import { isOpeningExternalApp } from '../../lib/leaveGuard';
import type { OpenedPdf } from '../../pdf/load';
import { displayedSizePt, fitWidthScale } from '../../geometry/viewport';
import { initialViewerState, viewerReducer } from '../../state/viewerReducer';
import { MAX_ZOOM, MIN_ZOOM } from '../../lib/limits';
import { PageView } from './PageView';
import { RedactionLayer } from './RedactionLayer';
import { SuggestionsPanel, type CandidateStatus, type OcrState } from './SuggestionsPanel';
import { ocrDetect, type OcrTarget } from '../../detect/ocrScan';
import { getOcrWorker } from '../../ocr/ocr';
import { useScan } from '../../state/useScan';
import { useBarcodeScan } from '../../state/useBarcodeScan';
import { imageCandidates } from '../../detect/imageCandidates';
import { withoutDuplicates } from '../../detect/dedupe';
import { ExportDialog } from './ExportDialog';
import { OutputPreview } from './OutputPreview';
import type { ExportProgress, ExportQuality, ExportResult } from '../../types/export';
import type { DetectionCandidate } from '../../types/detection';
import {
  boxesOnPage,
  canRedo,
  canUndo,
  effectiveRotation,
  initialRedactionState,
  NO_EDIT,
  redactionReducer,
} from '../../state/redactionReducer';
import { RememberSetting } from './RememberSetting';
import { loadWork, purgeExpired, rememberEnabled, saveWork, type SavedWork } from '../../state/rememberBoxes';
import { Thumbnails } from './Thumbnails';
import { ConfirmDialog } from './ConfirmDialog';
import { btn } from '../kit';
import { Icon, type IconName } from '../Icon';
import { Wordmark } from '../brand/Wordmark';

interface Props {
  doc: OpenedPdf;
  onClose: () => void;
  onPrivacy: () => void;
}

type Confirm = 'clearAll' | 'close' | null;
type Sheet = 'pages' | 'findings' | null;

/** Widest a page gets at 100% zoom on large screens, in CSS pixels. */
const MAX_FIT_WIDTH = 880;
const SIDE_PADDING = 16;

/**
 * Scrollable, zoomable column of pages.
 *
 * Responsive sizing: a ResizeObserver measures the available width; "fit width"
 * is recomputed on every resize, and zoom is applied on top of it. Page sizes are
 * derived, never stored, so rotating a phone just re-lays-out the pages.
 */
export function Viewer({ doc, onClose, onPrivacy }: Props) {
  const { info, proxy } = doc;
  const [viewer, dispatch] = useReducer(viewerReducer, { ...initialViewerState, pageCount: info.pageCount });
  const scroller = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const scrollingToPage = useRef(false);
  const [redactions, edit] = useReducer(redactionReducer, initialRedactionState);
  // Mouse users start in draw mode. Touch users start in scroll mode, because
  // in draw mode a finger drag draws instead of scrolling.
  const [drawMode, setDrawMode] = useState(() => window.matchMedia?.('(pointer: fine)').matches ?? true);
  // Side panels start open where there's room. On phones they are bottom sheets.
  const [thumbsOpen, setThumbsOpen] = useState(() => window.innerWidth >= 1024);
  const [panelOpen, setPanelOpen] = useState(() => window.innerWidth >= 1024);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);

  // "Remember my boxes" (opt-in): offer to bring back earlier work on this file.
  const [remember, setRemember] = useState(() => rememberEnabled());
  const [savedWork, setSavedWork] = useState<SavedWork | null>(() => {
    purgeExpired();
    return rememberEnabled() && info.fingerprint ? loadWork(info.fingerprint, info.pageCount) : null;
  });
  // The fingerprint is only worked out when Remember is on. If it's switched
  // on after opening, work it out from the open file now.
  const [fingerprint, setFingerprint] = useState(info.fingerprint);
  useEffect(() => {
    if (!remember || fingerprint) return;
    let live = true;
    void doc.proxy
      .getData()
      .then((bytes) => import('../../pdf/load').then((m) => m.fingerprintOf(bytes)))
      .then((fp) => live && setFingerprint(fp));
    return () => {
      live = false;
    };
  }, [remember, fingerprint, doc.proxy]);
  useEffect(() => {
    if (!remember || !fingerprint || savedWork) return;
    saveWork(fingerprint, { pageCount: info.pageCount, boxes: redactions.present.boxes, pages: { ...redactions.present.pages } });
  }, [remember, fingerprint, info.pageCount, redactions.present, savedWork]);

  // Pages as shown and exported: the user's turns are added to each page's
  // own rotation. Boxes are stored unrotated, so turning never moves them
  // relative to the content underneath.
  const pageEdits = redactions.present.pages;
  const pages = useMemo(
    () => info.pages.map((p) => ({ ...p, rotation: effectiveRotation(p.rotation, pageEdits[p.index] ?? NO_EDIT) })),
    [info.pages, pageEdits],
  );
  const isRemoved = (i: number) => (pageEdits[i] ?? NO_EDIT).removed;
  const keptPages = pages.filter((p) => !isRemoved(p.index));

  // Automatic suggestions. A suggestion counts as accepted while any box made
  // from it exists, so undo/redo and deleting boxes keep the panel in sync.
  const scan = useScan(proxy);
  const [rejected, setRejected] = useState<Set<string>>(() => new Set());
  // The finding the user just jumped to pulses so it's easy to spot.
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const highlightTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(highlightTimer.current), []);
  const acceptedIds = new Set(redactions.present.boxes.flatMap((b) => (b.detectionId ? [b.detectionId] : [])));
  const statusOf = (c: DetectionCandidate): CandidateStatus =>
    acceptedIds.has(c.id) ? 'accepted' : rejected.has(c.id) ? 'rejected' : 'pending';
  const [ocr, setOcr] = useState<OcrState>({ status: 'idle' });
  const [ocrCandidates, setOcrCandidates] = useState<DetectionCandidate[]>([]);
  const barcodes = useBarcodeScan(proxy, info.pages, scan.status === 'done');
  const barcodeCandidates = barcodes.status === 'waiting' ? [] : barcodes.found;
  const candidates =
    scan.status === 'done'
      ? [
          ...scan.result.candidates,
          ...ocrCandidates,
          ...barcodeCandidates,
          ...(barcodes.status === 'done' || barcodes.status === 'partial' || barcodes.status === 'error'
            ? imageCandidates(scan.result.pageText, scan.result.imageRegions, barcodeCandidates)
            : []),
        ]
      : [];
  const uncheckedImages = (pageIndex: number) =>
    scan.status === 'done' && ocr.status !== 'done' && scan.result.pageText[pageIndex] === 'has-text'
      ? scan.result.imageRegions[pageIndex] ?? []
      : [];

  // Latest finds, for de-duplicating results that arrive after an await.
  const known = useRef<DetectionCandidate[]>([]);
  useEffect(() => {
    known.current = candidates;
  });

  /**
   * Reads text inside images. Runs by itself once the quick text check is done
   * (only for pages that are scans or have images). `deep` is the "Missed
   * something?" pass: every page, read as a picture, in the engine's sparse
   * mode that suits cards and forms. Anything already listed is skipped.
   */
  // Closing the file stops any reading still in progress (between pages).
  const ocrAbort = useRef<AbortController | null>(null);
  useEffect(() => () => ocrAbort.current?.abort(), []);

  async function runOcr(deep = false) {
    if (scan.status !== 'done') return;
    const targets: OcrTarget[] = [];
    scan.result.pageText.forEach((status, i) => {
      // Pages as turned by the person, so turning a sideways scan upright helps the reader.
      if (deep || status !== 'has-text') targets.push({ page: pages[i] });
      else if (scan.result.imageRegions[i]?.length) targets.push({ page: pages[i], regions: scan.result.imageRegions[i] });
    });
    if (targets.length === 0) return;
    const areas = targets.reduce((n, t) => n + (t.regions?.length ?? 1), 0);
    ocrAbort.current?.abort();
    const controller = new AbortController();
    ocrAbort.current = controller;
    try {
      setOcr({ status: 'running', done: 0, total: targets.length, loadingEngine: true, deep });
      await getOcrWorker();
      const found = await ocrDetect(proxy, targets, {
        deep,
        signal: controller.signal,
        onProgress: (done, total) => setOcr({ status: 'running', done, total, loadingEngine: false, deep }),
      });
      // Whole-image suggestions are left out of the comparison: the details
      // found inside an image are what replaces them.
      if (controller.signal.aborted) return; // a newer scan replaced this one: keep none of its results
      const fresh = withoutDuplicates(found, known.current.filter((c) => c.category !== 'image'));
      setOcrCandidates((prev) => [...prev, ...fresh]);
      setOcr({ status: 'done', found: fresh.length, areas, deep });
    } catch (err) {
      if (controller.signal.aborted) return;
      const message = err instanceof Error ? err.message : 'unknown error';
      // A reader that never downloaded can't load offline; say that plainly.
      const offline = !navigator.onLine || /fetch|network|import/i.test(message);
      setOcr({ status: 'error', message, offline, deep });
    }
  }

  // The first image pass starts on its own, after the text check and the QR
  // code check, so the person doesn't have to ask (and doesn't box by hand
  // what the reader would have found).
  const autoOcrStarted = useRef(false);
  const barcodesSettled = barcodes.status === 'done' || barcodes.status === 'partial' || barcodes.status === 'error';
  useEffect(() => {
    if (autoOcrStarted.current || scan.status !== 'done' || !barcodesSettled) return;
    autoOcrStarted.current = true;
    void runOcr();
    // runOcr reads the latest scan through its closure; it should only fire once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scan.status, barcodesSettled]);

  const pendingCount = candidates.filter((c) => statusOf(c) === 'pending').length;

  // Export state. The result lives only in memory until the user downloads it.
  const [exportOpen, setExportOpen] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const exportAbort = useRef<AbortController | null>(null);

  async function startExport(quality: ExportQuality, outputName?: string) {
    const controller = new AbortController();
    exportAbort.current = controller;
    setExportError(null);
    setExportProgress({ phase: 'rendering', done: 0, total: keptPages.length });
    try {
      // The PDF writer is only needed at export, so it's downloaded then.
      const { exportRedactedPdf } = await import('../../export/exportPipeline');
      const result = await exportRedactedPdf({
        proxy,
        sourcePages: info.pages,
        pages: keptPages.map((p) => ({ index: p.index, rotation: p.rotation })),
        boxes: redactions.present.boxes,
        quality,
        fileName: info.fileName,
        outputName,
        signal: controller.signal,
        onProgress: setExportProgress,
      });
      setExportResult(result);
      setExportOpen(false);
      setExportProgress(null);
    } catch (err) {
      if ((err as { kind?: string } | null)?.kind === 'cancelled') {
        setExportProgress(null);
        setExportOpen(false);
        return;
      }
      setExportError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      exportAbort.current = null;
    }
  }

  function closeExport() {
    exportAbort.current?.abort();
    setExportOpen(false);
    setExportProgress(null);
    setExportError(null);
  }

  // Keyboard and switch users can't drag, so "Add box" places a box they can
  // then move with the arrow keys. Focus goes to the new box.
  const focusBox = useRef<string | null>(null);
  function addBoxWithKeyboard() {
    const id = newId();
    focusBox.current = id;
    edit({ type: 'add', rect: { id, page: viewer.currentPage, rect: { x: 0.35, y: 0.45, width: 0.3, height: 0.05 }, source: 'manual' } });
    edit({ type: 'select', id });
  }
  useEffect(() => {
    const id = focusBox.current;
    if (!id) return;
    const el = document.querySelector<HTMLElement>(`[data-box-id="${id}"]`);
    if (el) {
      el.focus();
      focusBox.current = null;
    }
  }, [redactions]);

  function accept(list: DetectionCandidate[]) {
    // One undo step for the whole batch.
    edit({
      type: 'addMany',
      rects: list.flatMap((c) =>
        c.rects.map((rect) => ({ id: newId(), page: c.page, rect, source: 'detection' as const, detectionId: c.id })),
      ),
    });
    setRejected((prev) => {
      const next = new Set(prev);
      list.forEach((c) => next.delete(c.id));
      return next;
    });
  }

  /** Scrolls to a finding (its outline, or its box once marked) and makes it pulse. */
  function showFinding(c: DetectionCandidate) {
    setSheet(null);
    goTo(c.page);
    setHighlightId(c.id);
    window.clearTimeout(highlightTimer.current);
    highlightTimer.current = window.setTimeout(() => setHighlightId(null), 2000);
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-candidate-id="${CSS.escape(c.id)}"], [data-detection-id="${CSS.escape(c.id)}"]`);
      el?.scrollIntoView({ block: 'center', inline: 'center' });
    });
  }

  // Closing throws away boxes that only live in memory, so ask first.
  // With "Remember my boxes" on they are already saved, so no need.
  const hasWork =
    redactions.present.boxes.length > 0 || Object.values(redactions.present.pages).some((p) => p.turn !== 0 || p.removed);
  const toolStrip = useScrollHint();
  const mustConfirmClose = hasWork && !remember;
  function requestClose() {
    if (mustConfirmClose) setConfirm('close');
    else onClose();
  }
  // Reloading or closing the tab would lose the same work.
  useEffect(() => {
    if (!mustConfirmClose) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (!isOpeningExternalApp()) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [mustConfirmClose]);

  // Keyboard shortcuts: Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z or Ctrl+Y redo,
  // Delete/Backspace removes the selected box, Escape deselects.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') {
        e.preventDefault();
        edit({ type: e.shiftKey ? 'redo' : 'undo' });
      } else if (mod && key === 'y') {
        e.preventDefault();
        edit({ type: 'redo' });
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && redactions.selectedId) {
        e.preventDefault();
        edit({ type: 'delete', id: redactions.selectedId });
      } else if (e.key === 'Escape') {
        edit({ type: 'select', id: null });
        setSheet(null);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [redactions.selectedId]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setAvailableWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Keep "Page X of Y" in sync with whichever page is most visible.
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const ratios = new Map<number, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) ratios.set(Number((e.target as HTMLElement).dataset.page), e.intersectionRatio);
        if (scrollingToPage.current) return;
        let best = -1;
        let bestRatio = 0;
        for (const [page, ratio] of ratios) {
          if (ratio > bestRatio) {
            best = page;
            bestRatio = ratio;
          }
        }
        if (best >= 0) dispatch({ type: 'pageVisible', page: best });
      },
      { root, threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    pageRefs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [info.pageCount]);

  function goTo(page: number) {
    const target = Math.max(0, Math.min(info.pageCount - 1, page));
    dispatch({ type: 'goto', page: target });
    scrollingToPage.current = true;
    pageRefs.current[target]?.scrollIntoView({ block: 'start' });
    window.setTimeout(() => (scrollingToPage.current = false), 150);
  }

  const columnWidth = Math.max(0, Math.min(availableWidth - SIDE_PADDING * 2, MAX_FIT_WIDTH));
  const boxCount = redactions.present.boxes.length;
  // "Review (0)" read like "nothing found", so say what the number means.
  const reviewLabel =
    scan.status !== 'done' || candidates.length === 0 ? 'Review' : pendingCount > 0 ? `Review (${pendingCount} left)` : 'Review (all done)';
  const currentRemoved = isRemoved(viewer.currentPage);

  const thumbnails = (
    <Thumbnails
      proxy={proxy}
      pages={pages}
      boxes={redactions.present.boxes}
      removed={isRemoved}
      current={viewer.currentPage}
      onGo={(p) => {
        goTo(p);
        setSheet(null);
      }}
    />
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-paper">
      {/* Top bar: which file, which page, and the way out. Export is the
          main action, so it sits where the eye ends; Close is a separate X at
          the far edge. */}
      <div className="ed-dark flex h-13 shrink-0 items-center gap-1 border-b border-black/40 bg-night px-2 sm:gap-2 sm:px-3">
        {/* The logo goes home, like on any site. With unsaved work it asks first
            (the same question as Close), so a stray click can't lose boxes. */}
        <button
          type="button"
          onClick={requestClose}
          aria-label="Redacty home page"
          data-tip="Home"
          data-tip-align="start"
          className="hidden shrink-0 rounded-sm bg-cream px-2 py-0.5 text-case-ink lg:block"
        >
          <Wordmark />
        </button>
        <p className="min-w-0 flex-1 truncate pl-1 font-mono text-[14px]" title={info.fileName}>
          {info.fileName}
        </p>
        <nav aria-label="Page navigation" className="flex shrink-0 items-center">
          <ToolbarButton icon="chevronLeft" label="Previous page" disabled={viewer.currentPage === 0} onClick={() => goTo(viewer.currentPage - 1)} />
          <span className="min-w-[5.5rem] text-center text-sm tabular-nums" aria-live="polite" data-testid="page-indicator">
            Page {viewer.currentPage + 1} of {info.pageCount}
          </span>
          <ToolbarButton
            icon="chevronRight"
            label="Next page"
            disabled={viewer.currentPage >= info.pageCount - 1}
            onClick={() => goTo(viewer.currentPage + 1)}
          />
        </nav>
        <span className="hidden xl:contents">
          <button type="button" onClick={onPrivacy} className={`${btn.quiet} text-ink-2`}>
            How privacy works
          </button>
        </span>
        <span className="hidden shrink-0 md:contents">
          <button type="button" onClick={() => setExportOpen(true)} className={btn.gold}>
            <Icon name="download" className="size-[18px]" />
            Export redacted PDF
          </button>
        </span>
        <span aria-hidden className="mx-0.5 h-6 w-px bg-rule" />
        <button type="button" onClick={requestClose} aria-label="Close" data-tip="Close this PDF" data-tip-align="end" className={`${btn.icon} shrink-0`}>
          <Icon name="close" className="size-5" />
        </button>
      </div>

      {/* Tools. Left to right: how a drag behaves, the things you press often
          (undo, redo), then one-time actions for the page you're on, then
          view controls. Icons explain themselves on hover; on phones each has
          a label underneath. */}
      <div
        ref={toolStrip.ref}
        onScroll={toolStrip.update}
        style={toolStrip.style}
        role="toolbar"
        aria-label="Redaction tools"
        className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-manila-edge bg-manila px-2 py-1 text-sm sm:px-3 md:h-12 md:overflow-visible md:py-0"
      >
        <div role="group" aria-label="Pointer mode" className="hidden rounded-[var(--radius-ctl)] p-0.5 ring-1 ring-rule-strong ring-inset md:flex">
          <SegmentButton pressed={!drawMode} onClick={() => setDrawMode(false)} title="Click boxes to select, move and resize them" icon="pointer">
            Select
          </SegmentButton>
          <SegmentButton pressed={drawMode} onClick={() => setDrawMode(true)} title="Drag on a page to draw a black box" icon="draw">
            Draw boxes
          </SegmentButton>
        </div>
        <div role="group" aria-label="History" className="hidden items-center md:flex">
          <ToolDivider />
          <ToolButton icon="undo" label="Undo" tip="Undo (Ctrl+Z)" disabled={!canUndo(redactions)} onClick={() => edit({ type: 'undo' })} />
          <ToolButton icon="redo" label="Redo" tip="Redo (Ctrl+Shift+Z)" disabled={!canRedo(redactions)} onClick={() => edit({ type: 'redo' })} />
        </div>
        <ToolDivider className="hidden md:block" />
        <div role="group" aria-label={`Page ${viewer.currentPage + 1} tools`} className="flex items-center gap-0.5">
          <span className="hidden px-1 font-mono text-[12px] tracking-[0.14em] whitespace-nowrap text-ink-2 uppercase lg:inline">Page {viewer.currentPage + 1}</span>
          <ToolButton
            icon="rotateLeft"
            short="Turn left"
            label={`Turn left, page ${viewer.currentPage + 1}`}
            tip="Turn this page left"
            disabled={currentRemoved}
            onClick={() => edit({ type: 'turnPage', page: viewer.currentPage, by: -90 })}
          />
          <ToolButton
            icon="rotateRight"
            short="Turn right"
            label={`Turn right, page ${viewer.currentPage + 1}`}
            tip="Turn this page right"
            disabled={currentRemoved}
            onClick={() => edit({ type: 'turnPage', page: viewer.currentPage, by: 90 })}
          />
          <ToolButton
            icon="blackOutPage"
            short="Black out"
            label={`Black out page ${viewer.currentPage + 1}`}
            tip="Black out this whole page"
            disabled={currentRemoved}
            onClick={() =>
              edit({ type: 'add', rect: { id: newId(), page: viewer.currentPage, rect: { x: 0, y: 0, width: 1, height: 1 }, source: 'manual' } })
            }
          />
          <ToolButton
            icon="eraser"
            short="Clear page"
            label={`Clear page ${viewer.currentPage + 1}`}
            tip="Remove the boxes on this page"
            disabled={boxesOnPage(redactions, viewer.currentPage).length === 0}
            onClick={() => edit({ type: 'clearPage', page: viewer.currentPage })}
          />
          {currentRemoved ? (
            <ToolButton
              icon="restorePage"
              short="Put back"
              label={`Put back page ${viewer.currentPage + 1}`}
              tip="Put this page back in the export"
              onClick={() => edit({ type: 'setRemoved', page: viewer.currentPage, removed: false })}
            />
          ) : (
            <ToolButton
              icon="removePage"
              short="Leave out"
              label={`Leave out page ${viewer.currentPage + 1}`}
              tip={keptPages.length > 1 ? 'Leave this page out of the export' : "Can't leave out the only page"}
              disabled={keptPages.length <= 1}
              onClick={() => edit({ type: 'setRemoved', page: viewer.currentPage, removed: true })}
            />
          )}
        </div>
        <ToolDivider />
        <ToolButton icon="addBox" short="Add box" label="Add box" tip="Add a box (move it with the arrow keys)" onClick={addBoxWithKeyboard} />
        <ToolButton icon="clearAll" short="Clear all" label="Clear all" tip="Remove every box (asks first)" disabled={boxCount === 0} onClick={() => setConfirm('clearAll')} />
        <span className="md:hidden">
          <ToolButton icon="redo" short="Redo" label="Redo" disabled={!canRedo(redactions)} onClick={() => edit({ type: 'redo' })} />
        </span>
        <span className="ml-auto shrink-0 px-2 text-[13px] whitespace-nowrap text-ink-2 tabular-nums" aria-live="polite" data-testid="box-count">
          {boxCount === 1 ? '1 box' : `${boxCount} boxes`}
        </span>
        <div className="hidden items-center md:flex" role="group" aria-label="Zoom">
          <ToolbarButton icon="zoomOut" label="Zoom out" disabled={viewer.zoom <= MIN_ZOOM} onClick={() => dispatch({ type: 'zoomOut' })} small />
          <button
            type="button"
            onClick={() => dispatch({ type: 'zoomFit' })}
            className="h-8 min-w-12 rounded-[var(--radius-ctl)] px-1.5 text-[13px] tabular-nums hover:bg-shade"
            aria-label={`${Math.round(viewer.zoom * 100)}%, fit page to width`}
            data-tip="Fit page to width"
            data-testid="zoom-level"
          >
            {Math.round(viewer.zoom * 100)}%
          </button>
          <ToolbarButton icon="zoomIn" label="Zoom in" disabled={viewer.zoom >= MAX_ZOOM} onClick={() => dispatch({ type: 'zoomIn' })} small />
        </div>
        <span className="hidden md:contents">
          <ToolDivider />
          <PanelToggle pressed={thumbsOpen} onClick={() => setThumbsOpen((o) => !o)}>
            Pages
          </PanelToggle>
          <PanelToggle pressed={panelOpen} onClick={() => setPanelOpen((o) => !o)}>
            {reviewLabel}
          </PanelToggle>
        </span>
      </div>

      <div className="relative flex min-h-0 flex-1">
        {/* Page thumbnails: a side column on larger screens, a full-screen list on phones. */}
        <aside
          aria-label="Page thumbnails"
          className={[
            'border-rule bg-paper',
            thumbsOpen ? 'md:static md:flex md:w-40 md:shrink-0 md:flex-col md:border-r' : 'md:hidden',
            sheet === 'pages' ? 'fade-in fixed inset-0 z-30 flex flex-col' : 'hidden',
          ].join(' ')}
        >
          <SheetHeader title="Pages" onClose={() => setSheet(null)} />
          <div className="min-h-0 flex-1">{thumbnails}</div>
        </aside>

        <div ref={scroller} className="min-h-0 flex-1 overflow-auto bg-desk" data-testid="page-scroller">
          {columnWidth > 0 && (
            <div className="flex w-max min-w-full flex-col items-center gap-6 py-6" style={{ paddingInline: SIDE_PADDING }}>
              {savedWork && (
                <div
                  role="region"
                  aria-label="Earlier work on this file"
                  data-testid="restore-banner"
                  className="fade-in flex w-full max-w-xl flex-wrap items-center gap-3 bg-sticky p-3 text-sm text-case-ink shadow-[0_6px_16px_rgb(0_0_0/0.35)] -rotate-[0.4deg]"
                >
                  <p className="mr-auto">
                    You worked on this file here on {new Date(savedWork.savedAt).toLocaleDateString()}. Bring back your{' '}
                    {savedWork.boxes.length} {savedWork.boxes.length === 1 ? 'box' : 'boxes'}?
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      edit({ type: 'restore', snapshot: { boxes: savedWork.boxes, pages: savedWork.pages } });
                      setSavedWork(null);
                    }}
                    className={`${btn.secondary} ${btn.small}`}
                  >
                    Restore
                  </button>
                  <button type="button" onClick={() => setSavedWork(null)} className={`${btn.quiet} ${btn.small}`}>
                    Start fresh
                  </button>
                </div>
              )}
              {pages.map((page) => {
                const scale = fitWidthScale(page, columnWidth) * viewer.zoom;
                const size = displayedSizePt(page);
                return (
                  <div
                    key={page.index}
                    ref={(el) => {
                      pageRefs.current[page.index] = el;
                    }}
                    data-page={page.index}
                    className="scroll-mt-4"
                  >
                    <p className="mb-1.5 font-mono text-[12px] tracking-[0.14em] text-chalk-dim uppercase">Page {page.index + 1}</p>
                    <div className="relative shadow-[0_2px_4px_rgb(0_0_0/0.3),0_14px_32px_rgb(0_0_0/0.4)]">
                      <PageView
                        proxy={proxy}
                        page={page}
                        cssWidth={size.width * scale}
                        cssHeight={size.height * scale}
                        scale={scale}
                        scrollRoot={scroller}
                      >
                        <RedactionLayer
                          page={page}
                          boxes={boxesOnPage(redactions, page.index)}
                          selectedId={redactions.selectedId}
                          drawMode={drawMode}
                          suggestions={candidates.filter((c) => c.page === page.index && statusOf(c) === 'pending')}
                          imageRegions={uncheckedImages(page.index)}
                          highlightId={highlightId}
                          onAdd={(rect) =>
                            edit({ type: 'add', rect: { id: newId(), page: page.index, rect, source: 'manual' } })
                          }
                          onSelect={(id) => edit({ type: 'select', id })}
                          onDelete={(id) => edit({ type: 'delete', id })}
                          onUpdate={(id, rect) => edit({ type: 'update', id, rect })}
                          onAcceptSuggestion={(c) => accept([c])}
                        />
                      </PageView>
                      {isRemoved(page.index) && (
                        <div
                          data-testid={`removed-${page.index + 1}`}
                          className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-paper/95 text-sm"
                        >
                          <p className="font-semibold">Removed from the export</p>
                          <button
                            type="button"
                            onClick={() => edit({ type: 'setRemoved', page: page.index, removed: false })}
                            className={btn.secondary}
                          >
                            Put page {page.index + 1} back
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Review: a side column on larger screens, full screen on phones. */}
        <aside
          id="suggestions"
          aria-label="Suggested redactions"
          className={[
            'overflow-y-auto border-rule bg-paper',
            panelOpen ? 'md:static md:block md:w-[340px] md:shrink-0 md:border-l lg:w-[380px]' : 'md:hidden',
            sheet === 'findings' ? 'fade-in fixed inset-0 z-30 block' : 'hidden',
          ].join(' ')}
        >
          <SheetHeader title="Review" onClose={() => setSheet(null)} />
          <SuggestionsPanel
            scan={scan}
            barcodes={barcodes}
            candidates={candidates}
            ocr={ocr}
            onRunOcr={() => void runOcr(ocr.status === 'error' && ocr.deep)}
            onDeepScan={() => void runOcr(true)}
            statusOf={statusOf}
            onAccept={accept}
            onReject={(c) => setRejected((prev) => new Set(prev).add(c.id))}
            onRestore={(c) =>
              setRejected((prev) => {
                const next = new Set(prev);
                next.delete(c.id);
                return next;
              })
            }
            onShow={showFinding}
          />
          <RememberSetting enabled={remember} onChange={setRemember} />
        </aside>
      </div>

      {/* Phone action bar: the main steps, where a thumb can reach them. */}
      <nav aria-label="Main actions" className="ed-dark grid grid-cols-5 border-t border-black/40 bg-night pb-[env(safe-area-inset-bottom)] md:hidden">
        <BottomButton icon="pages" onClick={() => setSheet((s) => (s === 'pages' ? null : 'pages'))} pressed={sheet === 'pages'}>
          Pages
        </BottomButton>
        <BottomButton icon="draw" onClick={() => setDrawMode((d) => !d)} pressed={drawMode} label="Draw boxes">
          {drawMode ? 'Drawing' : 'Draw'}
        </BottomButton>
        <BottomButton icon="undo" onClick={() => edit({ type: 'undo' })} disabled={!canUndo(redactions)}>
          Undo
        </BottomButton>
        <BottomButton
          icon="review"
          onClick={() => setSheet((s) => (s === 'findings' ? null : 'findings'))}
          pressed={sheet === 'findings'}
          badge={scan.status === 'done' && pendingCount > 0 ? pendingCount : undefined}
          badgeSuffix=" left"
        >
          {/* Spoken as what's on screen: "Review 7 left", so voice control users can say what they see. */}
          Review
          {scan.status === 'done' && candidates.length > 0 && pendingCount === 0 && <span className="sr-only"> (all done)</span>}
        </BottomButton>
        <BottomButton icon="download" onClick={() => setExportOpen(true)} primary label="Export redacted PDF">
          Export
        </BottomButton>
      </nav>

      {exportOpen && (
        <ExportDialog
          fileName={info.fileName}
          pageCount={keptPages.length}
          boxCount={boxCount}
          pendingSuggestions={pendingCount}
          progress={exportProgress}
          error={exportError}
          onStart={startExport}
          onCancel={() => exportAbort.current?.abort()}
          onClose={closeExport}
          onReview={() => {
            closeExport();
            setPanelOpen(true);
            if (window.innerWidth < 768) setSheet('findings');
          }}
        />
      )}
      {exportResult && <OutputPreview result={exportResult} onBack={() => setExportResult(null)} />}
      {confirm === 'clearAll' && (
        <ConfirmDialog
          title={`Remove all ${boxCount} ${boxCount === 1 ? 'box' : 'boxes'}?`}
          body="Every box on every page will be removed. You can bring them back with Undo."
          confirmLabel="Remove all boxes"
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            edit({ type: 'clearAll' });
            setConfirm(null);
          }}
        />
      )}
      {confirm === 'close' && (
        <ConfirmDialog
          title="Close without exporting?"
          body={`Your ${boxCount === 1 ? 'box' : `${boxCount} boxes`} and page changes will be lost. Nothing has been saved or uploaded.`}
          confirmLabel="Discard and close"
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            onClose();
          }}
        />
      )}
    </div>
  );
}

function ToolbarButton(props: { icon: IconName; label: string; disabled?: boolean; onClick: () => void; small?: boolean }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      data-tip={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className={props.small ? `${btn.icon} size-8` : btn.icon}
    >
      <Icon name={props.icon} className={props.small ? 'size-[18px]' : 'size-5'} />
    </button>
  );
}

function SegmentButton(props: { pressed: boolean; onClick: () => void; title: string; icon: IconName; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={props.pressed}
      data-tip={props.title}
      data-tip-align="start"
      onClick={props.onClick}
      className={[
        'inline-flex h-7 items-center gap-1.5 rounded-[3px] px-2.5 text-[13px] font-medium',
        props.pressed ? 'bg-ink text-paper' : 'text-ink hover:bg-shade',
      ].join(' ')}
    >
      <Icon name={props.icon} className="size-4" />
      {props.children}
    </button>
  );
}

function PanelToggle(props: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={props.pressed}
      onClick={props.onClick}
      className={[
        'h-8 rounded-[var(--radius-ctl)] px-2.5 text-[13px] font-medium',
        props.pressed ? 'bg-shade text-ink ring-1 ring-rule ring-inset' : 'text-ink-2 hover:bg-shade',
      ].join(' ')}
    >
      {props.children}
    </button>
  );
}

/**
 * On phones the tool strip scrolls sideways. Fade whichever edge has more
 * tools behind it, so a cut-off button reads as "swipe for more", not as a
 * layout bug.
 */
function useScrollHint() {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const update = () => {
    const el = ref.current;
    if (!el) return;
    const start = el.scrollLeft > 4;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setEdges((e) => (e.start === start && e.end === end ? e : { start, end }));
  };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fade = `linear-gradient(to right, ${edges.start ? 'transparent, black 40px' : 'black'}, ${edges.end ? 'black calc(100% - 48px), transparent' : 'black'})`;
  const style = edges.start || edges.end ? { maskImage: fade, WebkitMaskImage: fade } : undefined;
  return { ref, update, style, edges };
}

function SheetHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="sticky top-0 z-20 flex h-12 items-center justify-between border-b border-rule bg-paper px-4 md:hidden">
      <h2 className="font-semibold">{title}</h2>
      <button type="button" onClick={onClose} className={`${btn.secondary} ${btn.small}`}>
        Done
      </button>
    </div>
  );
}

function BottomButton(props: {
  icon: IconName;
  onClick: () => void;
  children: React.ReactNode;
  label?: string;
  pressed?: boolean;
  disabled?: boolean;
  primary?: boolean;
  badge?: number;
  /** Words read after the count by screen readers, e.g. " left". */
  badgeSuffix?: string;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      aria-pressed={props.pressed}
      aria-label={props.label}
      className={[
        'relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[12px] font-medium disabled:opacity-40',
        props.primary ? 'bg-gold font-semibold text-case-ink' : props.pressed ? 'bg-shade text-ink' : 'text-ink-2',
      ].join(' ')}
    >
      <Icon name={props.icon} className="size-5" />
      {props.children}
      {props.badge !== undefined && ' '}
      {props.badge !== undefined && (
        <span className="absolute top-1.5 right-[calc(50%-1.5rem)] min-w-4 rounded-full bg-stamp px-1 text-[11px] font-semibold text-white tabular-nums">
          {props.badge}
        </span>
      )}
      {props.badge !== undefined && props.badgeSuffix && <span className="sr-only">{props.badgeSuffix}</span>}
    </button>
  );
}

/** An icon tool: hover label on desktop, a short text label under it on phones. */
function ToolButton(props: { icon: IconName; label: string; tip?: string; short?: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      data-tip={props.tip ?? props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="flex h-12 min-w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-ctl)] px-1.5 text-ink hover:bg-shade disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent md:size-9 md:min-w-0 md:px-0"
    >
      <Icon name={props.icon} className="size-5" />
      <span className="text-[10.5px] leading-none whitespace-nowrap md:hidden">{props.short ?? props.label}</span>
    </button>
  );
}

function ToolDivider({ className = '' }: { className?: string }) {
  return <span aria-hidden className={`mx-1 h-6 w-px shrink-0 bg-manila-edge ${className}`} />;
}
```

## `src/ui/components/SuggestionsPanel.tsx`

```tsx
import { useState } from 'react';
import { listPages } from '../../detect/scan';
import type { ScanState } from '../../state/useScan';
import type { BarcodeScanState } from '../../state/useBarcodeScan';
import { CATEGORY_LABELS, CATEGORY_ORDER, type DetectionCandidate } from '../../types/detection';
import { BRAND, contactHref } from '../../brand';
import { btn, link, notice } from '../kit';
import { openingExternalApp } from '../../lib/leaveGuard';
import { Icon } from '../Icon';

/**
 * "What did we miss?" opens a pre-filled email to the maker. Nothing
 * from the document is included: the user only ticks what KIND of detail was
 * missed. This is the only learning loop, and it's fully voluntary.
 */
const MISSED_BODY = `Which kind of detail did ${BRAND.name} miss? Tick any that apply. Please do NOT paste the actual details.

- [ ] Name
- [ ] Date of birth
- [ ] Address
- [ ] Phone or email
- [ ] Government ID (which one?)
- [ ] Bank, card or investment account number
- [ ] Something inside an image or scan
- [ ] Other:

What kind of document was it? (for example: payslip, bank statement, ID card)
`;
const MISSED_URL = contactHref(`${BRAND.name} missed something`, MISSED_BODY);

/** pending = Found (not decided), accepted = Marked (a box will remove it on export), rejected = Ignored. */
export type CandidateStatus = 'pending' | 'accepted' | 'rejected';

export type OcrState =
  | { status: 'idle' }
  | { status: 'running'; done: number; total: number; loadingEngine: boolean; deep?: boolean }
  | { status: 'done'; found: number; areas: number; deep?: boolean }
  | { status: 'error'; message: string; offline?: boolean; deep?: boolean };

interface Props {
  scan: ScanState;
  barcodes: BarcodeScanState;
  candidates: DetectionCandidate[];
  ocr: OcrState;
  onRunOcr: () => void;
  /** "Missed something?": read every page again as a picture, more thoroughly. */
  onDeepScan: () => void;
  statusOf: (c: DetectionCandidate) => CandidateStatus;
  onAccept: (candidates: DetectionCandidate[]) => void;
  onReject: (c: DetectionCandidate) => void;
  onRestore: (c: DetectionCandidate) => void;
  onShow: (c: DetectionCandidate) => void;
}

const STATUS_WORD: Record<CandidateStatus, string> = { pending: 'Suggested', accepted: 'Marked', rejected: 'Ignored' };

/**
 * The review list. Nothing is redacted until the user marks it (Principle 5),
 * and the copy never claims the document is clean. Values are shown in full:
 * the page next to the list shows them anyway.
 */
export function SuggestionsPanel(props: Props) {
  const { scan, barcodes, candidates, ocr, onRunOcr, onDeepScan, statusOf, onAccept, onReject, onRestore, onShow } = props;
  const [lastShown, setLastShown] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  const [missedOpen, setMissedOpen] = useState(false);

  const busy = scan.status === 'scanning' || barcodes.status === 'scanning';
  const pending = candidates.filter((c) => statusOf(c) === 'pending');
  const marked = candidates.filter((c) => statusOf(c) === 'accepted').length;
  const selectedPending = pending.filter((c) => selected.has(c.id));

  const statusLine =
    scan.status === 'scanning'
      ? `Checking page ${Math.min(scan.done + 1, scan.total)} of ${scan.total}…`
      : scan.status === 'error'
        ? 'Automatic checking failed for this file. Please box sensitive areas yourself.'
        : barcodes.status === 'scanning'
          ? `Looking for QR codes, barcodes and photos: page ${barcodes.done + 1} of ${barcodes.total}…`
          : ocr.status === 'running'
            ? ocr.deep
              ? 'Scanning deeper…'
              : 'Reading text in images…'
            : candidates.length === 0
              ? 'Check finished'
              : pending.length === 0
                ? `All ${candidates.length} reviewed`
                : `${pending.length} of ${candidates.length} still to review`;

  function showNext() {
    const order = [...pending].sort((a, b) => a.page - b.page || a.rects[0].y - b.rects[0].y);
    if (order.length === 0) return;
    const i = order.findIndex((c) => c.id === lastShown);
    const next = order[(i + 1) % order.length];
    setLastShown(next.id);
    onShow(next);
  }

  function toggle(id: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <div className="flex flex-col text-sm" data-testid="suggestions-panel">
      <div className="flex items-center gap-3 border-b border-rule px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="hidden text-[17px] font-bold tracking-[-0.012em] md:block">Review</h2>
          <p
            role={scan.status === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={scan.status === 'error' ? 'text-error' : 'text-ink-2'}
            data-testid="findings-summary"
          >
            {statusLine}
            {scan.status === 'done' && candidates.length > 0 && (
              <span className="sr-only">
                {' '}
                ({candidates.length} found, {marked} marked)
              </span>
            )}
          </p>
          {/* Goal gradient: a bar that fills as each finding is decided. The words above say the same. */}
          {scan.status === 'done' && candidates.length > 0 && (
            <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-shade" data-testid="review-progress">
              <div
                className={`h-full rounded-full transition-[width] duration-300 ease-out ${pending.length === 0 ? 'bg-pass' : 'bg-ink'}`}
                style={{ width: `${((candidates.length - pending.length) / candidates.length) * 100}%` }}
              />
            </div>
          )}
        </div>
        {scan.status === 'done' && (
          <button
            type="button"
            onClick={() => setMissedOpen((o) => !o)}
            aria-expanded={missedOpen}
            disabled={busy || ocr.status === 'running'}
            className={`${btn.quiet} ${btn.small} shrink-0 underline decoration-dotted underline-offset-4`}
          >
            Missed something?
          </button>
        )}
      </div>
      {missedOpen && scan.status === 'done' && (
        <MissedCard
          deepDone={ocr.status === 'done' && !!ocr.deep}
          onDeepScan={() => {
            setMissedOpen(false);
            onDeepScan();
          }}
          onClose={() => setMissedOpen(false)}
        />
      )}

      {scan.status === 'done' && (
        <>
          <div className="flex flex-col gap-3 px-4 pt-3 empty:hidden">
            <Notices scan={scan} barcodes={barcodes} candidates={candidates} ocr={ocr} onRunOcr={onRunOcr} />
          </div>

          {pending.length > 0 && (
            <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-rule bg-paper px-4 py-2.5">
              {selectedPending.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    onAccept(selectedPending);
                    setSelected(new Set());
                  }}
                  className={`${btn.secondary} ${btn.small}`}
                >
                  Redact selected ({selectedPending.length})
                </button>
              ) : pending.length > 1 ? (
                <button type="button" onClick={() => onAccept(pending)} className={`${btn.secondary} ${btn.small}`}>
                  Redact all {pending.length}
                </button>
              ) : null}
              <button type="button" onClick={showNext} className={`${btn.quiet} ${btn.small}`}>
                Next finding
              </button>
              <p className="basis-full text-[13px] text-ink-2" data-testid="keep-needed">
                These are suggestions, not instructions. Keep anything the person you're sending it to needs to check.
              </p>
            </div>
          )}

          {CATEGORY_ORDER.map((category) => {
            const items = candidates.filter((c) => c.category === category);
            if (items.length === 0) return null;
            const pendingHere = items.filter((c) => statusOf(c) === 'pending');
            return (
              <section key={category} aria-label={CATEGORY_LABELS[category]} data-testid={`category-${category}`} className="border-b border-rule">
                <div className="flex items-baseline justify-between px-4 pt-3 pb-1">
                  <h3 className="font-semibold">
                    {CATEGORY_LABELS[category]} <span className="font-normal text-ink-2">{items.length}</span>
                  </h3>
                  {pendingHere.length > 1 && (
                    <button type="button" onClick={() => onAccept(pendingHere)} className={`${link} text-[13px]`}>
                      Redact these {pendingHere.length}
                    </button>
                  )}
                </div>
                <ul>
                  {items.map((c) => (
                    <SuggestionRow
                      key={c.id}
                      c={c}
                      status={statusOf(c)}
                      checked={selected.has(c.id)}
                      onCheck={(on) => toggle(c.id, on)}
                      onAccept={() => onAccept([c])}
                      onReject={() => onReject(c)}
                      onRestore={() => onRestore(c)}
                      onShow={() => {
                        setLastShown(c.id);
                        onShow(c);
                      }}
                      revealed={revealed.has(c.id)}
                      onToggleReveal={() =>
                        setRevealed((r) => {
                          const next = new Set(r);
                          if (!next.delete(c.id)) next.add(c.id);
                          return next;
                        })
                      }
                    />
                  ))}
                </ul>
              </section>
            );
          })}

          <div className="flex flex-col gap-2 px-4 py-4 text-[13px] text-ink-2">
            <p>
              Suggestions come from patterns checked on this device. A match doesn't prove a number is real, and some
              details can be missed, especially names, addresses and amounts. Look over every page before exporting.
            </p>
            <a href={MISSED_URL} onClick={openingExternalApp} className={link} data-testid="report-missed">
              Did we miss something? Tell us what kind (never the details)
            </a>
          </div>
        </>
      )}
    </div>
  );
}

function Notices({
  scan,
  barcodes,
  candidates,
  ocr,
  onRunOcr,
}: {
  scan: Extract<ScanState, { status: 'done' }>;
  barcodes: BarcodeScanState;
  candidates: DetectionCandidate[];
  ocr: OcrState;
  onRunOcr: () => void;
}) {
  const { pageText, imageRegions } = scan.result;
  const scanned = pageText.flatMap((s, i) => (s === 'has-text' ? [] : [i]));
  const mixed = pageText.flatMap((s, i) => (s === 'has-text' && imageRegions[i]?.length ? [i] : []));
  const needsOcr = scanned.length > 0 || mixed.length > 0;
  const textPages = pageText.length - scanned.length;
  return (
    <>
      {scanned.length > 0 && (
        <p className={notice.warn} data-testid="scan-warning">
          {scanned.length === 1 ? 'Page' : 'Pages'} {listPages(scanned)} {scanned.length === 1 ? 'is a scan' : 'are scans'} (a
          picture of a page), so we read {scanned.length === 1 ? 'it' : 'them'} with the image reader. That can miss things.
          Please look {scanned.length === 1 ? 'it' : 'them'} over and box anything left.
        </p>
      )}
      {mixed.length > 0 && ocr.status !== 'done' && (
        <p className={notice.info} data-testid="image-warning">
          {mixed.length === 1 ? 'Page' : 'Pages'} {listPages(mixed)} also {mixed.length === 1 ? 'has' : 'have'} images (photos,
          scanned cards or QR codes). Reading the text inside them next.
        </p>
      )}
      {barcodes.status === 'scanning' && (
        <p role="status" className="text-ink-2" data-testid="barcode-progress">
          Looking for QR codes, barcodes and photos: page {barcodes.done + 1} of {barcodes.total}…
        </p>
      )}
      {barcodes.status === 'partial' && (
        <p role="alert" className={notice.error} data-testid="barcode-partial">
          QR code check finished with a gap: {barcodes.failedPages.length === 1 ? 'page' : 'pages'} {listPages(barcodes.failedPages)}{' '}
          couldn't be checked. Please look at {barcodes.failedPages.length === 1 ? 'it' : 'them'} and box any codes you see yourself.
        </p>
      )}
      {barcodes.status === 'error' && (
        <p role="alert" className={notice.error}>
          {navigator.onLine
            ? 'Checking for QR codes and barcodes failed. Please box any you see yourself.'
            : "The QR code reader couldn't download because you're offline. Box any codes you see yourself, or reconnect and open the file again."}
        </p>
      )}
      {(needsOcr || ocr.status !== 'idle') && <OcrCard ocr={ocr} onRun={onRunOcr} />}
      {textPages > 0 && candidates.length === 0 && barcodes.status !== 'scanning' && (
        <div className={notice.info} data-testid="no-detections-box">
          <p data-testid="no-detections">No sensitive data detected. Please box anything we missed.</p>
        </div>
      )}
    </>
  );
}

/**
 * The image reader's progress. It starts by itself, so this is mostly a
 * progress report: named stages and a bar that only moves when a page is
 * done (labour illusion, but honest), and a note that you can keep working.
 */
function OcrCard({ ocr, onRun }: { ocr: OcrState; onRun: () => void }) {
  if (ocr.status === 'running') {
    const fraction = ocr.loadingEngine ? 0 : ocr.done / Math.max(1, ocr.total);
    return (
      <div role="status" aria-live="polite" className={notice.info} data-testid="ocr-progress">
        <p className="font-semibold">
          {ocr.loadingEngine
            ? 'Getting the image reader ready…'
            : `${ocr.deep ? 'Scanning deeper' : 'Reading text in images'}: ${ocr.total === 1 ? 'page' : `${Math.min(ocr.done + 1, ocr.total)} of ${ocr.total}`}…`}
        </p>
        <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper">
          <div
            className={`h-full rounded-full bg-ink transition-[width] duration-500 ease-out ${ocr.loadingEngine ? 'scan-sweep w-1/4' : ''}`}
            style={ocr.loadingEngine ? undefined : { width: `${Math.max(6, fraction * 100)}%` }}
          />
        </div>
        <p className="mt-1.5 text-[13px] text-ink-2">
          {ocr.loadingEngine
            ? 'First time only: about 7 MB from this site. Nothing is uploaded.'
            : 'Takes a few seconds a page. You can start boxing meanwhile.'}
        </p>
      </div>
    );
  }
  if (ocr.status === 'done') {
    return (
      <p className={notice.info} data-testid="ocr-done">
        {ocr.deep
          ? `Deeper scan done: ${ocr.found === 0 ? 'nothing new found' : `${ocr.found} new ${ocr.found === 1 ? 'suggestion' : 'suggestions'} added`}.`
          : `Read text in ${ocr.areas} image ${ocr.areas === 1 ? 'area' : 'areas'}: ${ocr.found} ${ocr.found === 1 ? 'suggestion' : 'suggestions'} added.`}{' '}
        Reading images is less reliable than reading text, so check those areas yourself too.
      </p>
    );
  }
  if (ocr.status === 'error') {
    return (
      <div className={notice.error}>
        <p role="alert">
          {ocr.offline
            ? "The image reader couldn't download. It comes from this site the first time it's needed, and you seem to be offline. Reconnect, then tap Try again."
            : `Reading images failed: ${ocr.message}`}
        </p>
        <button type="button" onClick={onRun} className={`${btn.secondary} ${btn.small} mt-2`}>
          Try again
        </button>
      </div>
    );
  }
  return (
    <p className="text-ink-2" data-testid="ocr-queued">
      Up next: reading text inside images…
    </p>
  );
}

/** "Missed something?": what to do when a detail wasn't suggested. */
function MissedCard({ deepDone, onDeepScan, onClose }: { deepDone: boolean; onDeepScan: () => void; onClose: () => void }) {
  return (
    <div className="fade-in border-b border-rule bg-sticky/70 px-4 py-3" data-testid="missed-card">
      <div className="flex items-start justify-between gap-3">
        <p className="font-semibold">Happens to the best of us.</p>
        <button type="button" onClick={onClose} aria-label="Close" className={`${btn.icon} -mt-1.5 -mr-2 size-8`}>
          <Icon name="close" className="size-4" />
        </button>
      </div>
      <ol className="mt-1.5 list-decimal space-y-1.5 pl-5">
        <li>
          {deepDone ? 'Already scanned deeper. Try once more if the page is faint:' : 'Scan deeper. Every page is read again as a picture, which catches text in scans, stamps and odd fonts. Slower, but thorough.'}
          <div className="mt-1.5">
            <button type="button" onClick={onDeepScan} className={`${btn.primary} ${btn.small}`}>
              Scan deeper
            </button>
          </div>
        </li>
        <li>Still not there? Drag a box over it yourself. Boxes you draw are always removed.</li>
      </ol>
      <p className="mt-2">
        <a href={MISSED_URL} onClick={openingExternalApp} className={`${link} text-[13px]`}>
          Tell us what kind we missed (never the details)
        </a>
      </p>
    </div>
  );
}

function SuggestionRow(props: {
  c: DetectionCandidate;
  status: CandidateStatus;
  checked: boolean;
  onCheck: (on: boolean) => void;
  onAccept: () => void;
  onReject: () => void;
  onRestore: () => void;
  onShow: () => void;
  revealed: boolean;
  onToggleReveal: () => void;
}) {
  const { c, status } = props;
  return (
    <li
      data-testid="suggestion"
      data-status={status}
      data-category={c.category}
      className="flex items-start gap-3 px-4 py-2 hover:bg-shade"
    >
      {status === 'pending' ? (
        <input
          type="checkbox"
          checked={props.checked}
          onChange={(e) => props.onCheck(e.target.checked)}
          aria-label={`Select ${c.matchedText}`}
          className="mt-1 size-4 shrink-0 accent-ink"
        />
      ) : status === 'accepted' ? (
        <span aria-hidden className="mt-1.5 h-2.5 w-4 shrink-0 bg-redact" />
      ) : (
        <span aria-hidden className="mt-1.5 h-2.5 w-4 shrink-0" />
      )}
      <button type="button" onClick={props.onShow} className="min-w-0 flex-1 text-left">
        <span className="block font-mono text-[13px] [overflow-wrap:anywhere]">
          {status === 'accepted' && !props.revealed ? (
            // Once marked, the value is hidden here too (screen sharing, people
            // looking over a shoulder). "Show" brings it back.
            <>
              <span aria-hidden className="rounded-[1px] bg-redact text-transparent select-none">
                {c.matchedText.replace(/\S/g, 'x')}
              </span>
              <span className="sr-only">Hidden</span>
            </>
          ) : (
            <span
              className={[
                status === 'pending' ? '-mx-0.5 box-decoration-clone bg-hl/60 px-0.5' : '',
                status === 'rejected' ? 'text-ink-2 line-through' : '',
              ].join(' ')}
            >
              {c.matchedText}
            </span>
          )}
        </span>
        <span className="mt-0.5 block text-[13px] text-ink-2">
          Page {c.page + 1}, {reason(c)}
          {c.fromImage ? ', read from an image' : ''}
          <span className="sr-only">. Status: </span>
          <span className="sr-only" data-testid="finding-status">
            {STATUS_WORD[status]}
          </span>
          <span className="sr-only">. Shows it on the page.</span>
        </span>
      </button>
      <div className="flex shrink-0 items-center gap-1">
        {status === 'pending' && (
          <>
            <button type="button" onClick={props.onAccept} className={`${btn.secondary} ${btn.small}`} aria-label={`Redact ${c.matchedText}`}>
              Redact
            </button>
            <button type="button" onClick={props.onReject} className={`${btn.quiet} ${btn.small} text-ink-2`} aria-label={`Ignore ${c.matchedText}`}>
              Ignore
            </button>
          </>
        )}
        {status === 'accepted' && (
          <>
            <span className="py-1 text-[13px] text-ink-2">Marked</span>
            <button
              type="button"
              onClick={props.onToggleReveal}
              aria-pressed={props.revealed}
              aria-label={props.revealed ? 'Hide this detail' : 'Show this detail'}
              className={`${link} py-1 text-[13px]`}
            >
              {props.revealed ? 'Hide' : 'Show'}
            </button>
          </>
        )}
        {status === 'rejected' && (
          <button type="button" onClick={props.onRestore} className={`${link} py-1 text-[13px]`} aria-label="Ignored. Restore">
            Restore
          </button>
        )}
      </div>
    </li>
  );
}

/** Why this was suggested, in plain words. */
function reason(c: DetectionCandidate): string {
  if (c.evidence) return c.evidence.charAt(0).toLowerCase() + c.evidence.slice(1);
  if (c.category === 'barcode') return 'code decoded';
  if (c.category === 'image') return 'image area';
  if (c.validation === 'format-and-checksum') return 'checksum valid';
  return c.category === 'name' || c.category === 'dob' ? 'next to its label' : 'format matches';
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
                  : "Your file's own name isn't reused, since names often hold private details. Rename it if you like."}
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
  const [previewFailed, setPreviewFailed] = useState(false);
  // On phones the report folds away, so the preview of the actual file gets the room.
  const [reportOpen, setReportOpen] = useState(() => window.matchMedia('(min-width: 768px)').matches);
  const [width, setWidth] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useFocusTrap(root, { onEscape: onBack });

  useEffect(() => {
    let live = true;
    let opened: OpenedPdf | null = null;
    openPdf(result.bytes, { fileName: result.fileName }).then(
      (d) => {
        opened = d;
        if (live) setDoc(d);
        else void d.close();
      },
      () => live && setPreviewFailed(true),
    );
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
          className="max-h-[60vh] shrink-0 overflow-y-auto border-b border-manila-edge bg-manila px-4 py-2.5 sm:px-6 md:max-h-none md:w-[400px] md:border-r md:border-b-0 md:py-6"
          data-testid="verification"
        >
          <button
            type="button"
            onClick={() => setReportOpen((o) => !o)}
            aria-expanded={reportOpen}
            aria-controls="report-body"
            className="flex w-full items-center justify-between gap-3 py-1 text-left font-mono text-[14px] font-bold md:hidden"
          >
            <span className={passed ? 'text-pass' : 'text-error'}>
              {passedCount} of {checks.length} checks passed
            </span>
            <span className="font-sans text-[13px] font-medium text-ink underline underline-offset-4">{reportOpen ? 'Hide report' : 'See report'}</span>
          </button>
          <div id="report-body" className={reportOpen ? 'mt-2 md:mt-0' : 'hidden md:block'}>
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
            <ul className="mt-3 border-t border-dashed border-ink/40">
              {checks.map((c, i) => (
                <li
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
                    <p className="font-bold">{CHECK_NAMES[c.id] ?? c.label}</p>
                    <p className={['font-sans text-[14px]', c.passed ? 'text-ink-2' : 'text-error'].join(' ')}>{resultText(c)}</p>
                  </div>
                </li>
              ))}
            </ul>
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
            sensitive. Look through every page of the preview before sharing.
          </p>
          {result.minDpi < 140 && (
            <p className="mt-2 text-[13px]">Some large pages were saved at {result.minDpi} DPI to fit your device's memory.</p>
          )}
          </div>
        </section>
        <div ref={scroller} className="min-h-0 flex-1 overflow-auto bg-desk" data-testid="preview-scroller" tabIndex={0} role="region" aria-label="Preview of the redacted file, every page">
          {previewFailed && (
            <p role="alert" className="m-6 max-w-md bg-paper p-4 text-[14px]">
              The preview couldn't be drawn on this device, but the file passed every check above. Open it after downloading
              and look through each page before you share it.
            </p>
          )}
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
/** Opens the mail app with a subject and note only: no file details. */
const MAILTO = `mailto:?subject=${encodeURIComponent(SUBJECT)}&body=${encodeURIComponent(BODY)}`;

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
      // Save first, then hand over to the mail app a moment later: some
      // browsers drop one of the two if both happen in the same instant.
      openingExternalApp();
      window.setTimeout(() => {
        openingExternalApp();
        window.location.href = MAILTO;
      }, 400);
      setHint(<>Saved {where} to your downloads. Attach it to the email that opens.</>);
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
            <Tile label="Email" onClick={() => openApp('email')} mark={<Mark app="email" className="size-12" />} />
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
            files, no account, and no analytics. The page's security policy blocks it from talking to any other site, and
            the site it comes from is plain files with nothing that could accept an upload. The only things the page fetches
            from there are its own program files.
          </p>
          <Check>
            Open your browser's developer tools (F12), choose the Network tab, then open a PDF and redact it. You'll see
            the page's own files load. You won't see your PDF, its text, or anything about it being sent.
          </Check>
          <Check>
            Load {BRAND.name}, then turn off Wi-Fi or mobile data. Open a PDF, redact it and export it. Opening, boxing and exporting
            still work, because none of them needs the internet. (The readers for QR codes and for text in images come from {BRAND.name}'s own site. On a computer they download in the background as soon as the page opens. On a phone the image reader downloads the first time you open a scan, so that first time needs a connection, and the app tells you if it couldn't.)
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

/** Open dialogs, newest last. Only the top one handles keys, so a dialog over a dialog closes alone. */
const stack: HTMLElement[] = [];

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

    stack.push(el);
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== el) return;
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
      stack.splice(stack.indexOf(el), 1);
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

# Tests added in review rounds, in full

## `tests/unit/round2Rules.test.ts`

```ts
/** Regression tests for the detection bugs found in review round 2 (GPT, Gemini). */
import { describe, expect, it } from 'vitest';
import { findMatches } from '../../src/detect/match';
import { ocrAadhaar, ocrPan, plausibleDate } from '../../src/detect/rules';

const found = (text: string) => findMatches(text).map((m) => [m.rule.category, m.text]);

describe('addresses', () => {
  it('finds an address with numbers but no commas', () => {
    expect(found('Address: Flat 402 Sunshine Heights Pune 411006')).toContainEqual(['address', 'Flat 402 Sunshine Heights Pune 411006']);
    expect(found('Address: 123 MG Road Bengaluru 560001')).toContainEqual(['address', '123 MG Road Bengaluru 560001']);
  });
  it('stops at a column break instead of taking in the next column', () => {
    const hits = found('Address: 12 MG Road Pune\tPay date: 30/11/2026');
    expect(hits).toContainEqual(['address', '12 MG Road Pune']);
  });
});

describe('names after a title', () => {
  it.each([
    ['Customer Name: Mr. Rohan Mehta', 'Rohan Mehta'],
    ['Name: Smt Asha Testuser', 'Asha Testuser'],
    ['Name: DR. Neha Kulkarni', 'Neha Kulkarni'],
  ])('%s', (text, name) => {
    expect(found(text)).toContainEqual(['name', name]);
  });
});

describe('dates of birth', () => {
  it('reads months in capitals', () => {
    expect(found('DOB: 14 AUG 1995')).toEqual([['dob', '14 AUG 1995']]);
    expect(found('Date of Birth: 15-AUG-1992')).toEqual([['dob', '15-AUG-1992']]);
  });
  it('rejects days that do not exist', () => {
    for (const d of ['31/02/2020', '29/02/2019', '31/04/2024', '30 Feb 1990']) expect(plausibleDate(d), d).toBe(false);
    for (const d of ['29/02/2024', '30/04/2024', '14/08/1995', '29 Feb 2000']) expect(plausibleDate(d), d).toBe(true);
  });
});

describe('OCR look-alikes', () => {
  it('does not read ordinary words as a PAN or an Aadhaar number', () => {
    expect(ocrPan('DISABILITY')).toBeNull();
    expect(ocrAadhaar('IIOO SSBB GGZZ')).toBeNull();
  });
  it('still fixes a few misread characters', () => {
    expect(ocrPan('ABCPM1Z34Q')).toBe('ABCPM1234Q');
  });
});
```

## `tests/unit/verifyFixtures.test.ts`

```ts
/**
 * The in-browser verifier must reject files that still carry active content.
 * Here it is pointed at untouched fixtures that have annotations, scripts,
 * form fields, metadata and attachments: every one must fail.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openPdf } from '../../src/pdf/load';
import { verifyOutput } from '../../src/export/verify';

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url)));

async function verify(name: string) {
  const bytes = fixture(name);
  const doc = await openPdf(bytes.slice(), { fileName: name });
  const pages = doc.info.pages.map((p) => ({ index: p.index, rotation: p.rotation }));
  const sourcePages = doc.info.pages;
  await doc.close();
  return verifyOutput(bytes, pages, sourcePages);
}

describe('the verifier rejects files that were never redacted', () => {
  it.each([
    ['08-annotations-and-javascript.pdf', ['no-active-content']],
    ['09-form-fields.pdf', ['no-active-content']],
    ['10-metadata-and-attachment.pdf', ['no-metadata', 'no-active-content']],
    ['05-fake-pii.pdf', ['no-text']],
  ])('%s', async (name, mustFail) => {
    const result = await verify(name);
    expect(result.passed).toBe(false);
    const failed = result.checks.filter((c) => !c.passed).map((c) => c.id);
    for (const id of mustFail) expect(failed).toContain(id);
  });
});

describe('cancelling during the final check', () => {
  // GPT round 2, H1: Cancel pressed while the new file is being checked must
  // stop the export, never let it finish and offer a download. The signal
  // below "presses Cancel" the Nth time the checker looks at it, so every
  // point where it looks is covered, from opening the file to the last page.
  function cancelAfter(looks: number) {
    const real = new AbortController();
    let seen = 0;
    const signal = {
      get aborted() {
        if (++seen >= looks) real.abort();
        return real.signal.aborted;
      },
      addEventListener: (...a: Parameters<AbortSignal['addEventListener']>) => real.signal.addEventListener(...a),
      removeEventListener: (...a: Parameters<AbortSignal['removeEventListener']>) => real.signal.removeEventListener(...a),
    } as unknown as AbortSignal;
    return { signal, looks: () => seen };
  }

  it('stops with a cancel wherever Cancel lands', async () => {
    const bytes = fixture('12-large-100-pages.pdf');
    const doc = await openPdf(bytes.slice(), { fileName: 'large.pdf' });
    const pages = doc.info.pages.map((p) => ({ index: p.index, rotation: p.rotation }));
    const sourcePages = doc.info.pages;
    await doc.close();
    // How many times a full, uncancelled check looks at the signal.
    const counter = cancelAfter(Infinity);
    await verifyOutput(bytes, pages, sourcePages, counter.signal);
    const total = counter.looks();
    expect(total).toBeGreaterThan(100); // at least once per page
    for (const n of [1, 2, 3, 4, 5, 50, total - 1, total]) {
      await expect(verifyOutput(bytes, pages, sourcePages, cancelAfter(n).signal), `Cancel at look ${n}`).rejects.toMatchObject({ name: 'AbortError' });
    }
  });
});
```

## `tests/unit/barcodeScan.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { scanEveryPage } from '../../src/state/useBarcodeScan';
import type { DetectionCandidate } from '../../src/types/detection';

const code = (page: number) => ({ id: `qr-${page}`, page }) as unknown as DetectionCandidate;

describe('QR and barcode scan over all pages', () => {
  it('is done only when every page was checked', async () => {
    const r = await scanEveryPage(3, async (i) => (i === 1 ? [code(1)] : []));
    expect(r).toEqual({ status: 'done', found: [code(1)] });
  });
  it('is partial, naming the pages, when some pages fail', async () => {
    const r = await scanEveryPage(3, async (i) => {
      if (i === 2) throw new Error('reader failed');
      return i === 0 ? [code(0)] : [];
    });
    expect(r).toEqual({ status: 'partial', found: [code(0)], failedPages: [2] });
  });
  it('is an error when no page could be checked, even if nothing was found', async () => {
    const r = await scanEveryPage(2, async () => {
      throw new Error('offline');
    });
    expect(r).toEqual({ status: 'error', found: [], failedPages: [0, 1] });
  });
  it('returns nothing once cancelled', async () => {
    let stop = false;
    const r = await scanEveryPage(3, async () => ((stop = true), []), { cancelled: () => stop });
    expect(r).toBeNull();
  });
});
```

## `tests/e2e/review-fixes.spec.ts`

```ts
/**
 * Fixes from the outside reviews (Gemini, GPT): export trade-offs and file
 * name, dialogs that hold focus, review wording.
 */
import { expect, test } from '@playwright/test';
import { FAKE } from '../../scripts/fixture-values.ts';
import { expectPageRendered, openFixture } from './helpers.ts';

test('export says what the new file loses and lets you rename it', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Export redacted PDF' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create redacted PDF' });
  await expect(dialog.getByTestId('export-tradeoffs')).toContainText("won't have a password or a digital signature");

  const name = dialog.getByRole('textbox', { name: 'File name' });
  await expect(name).toHaveValue('redacted-document.pdf');
  await name.fill(`statement ${FAKE.pan}`);
  await expect(dialog).toContainText('seems to contain a private detail');
  await name.fill('march statement');
  await expect(dialog).toContainText("isn't reused");

  await dialog.getByRole('button', { name: 'Create redacted PDF' }).click();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download').click()]);
  expect(dl.suggestedFilename()).toBe('march statement.pdf');
});

test('dialogs keep keyboard focus inside, close on Escape and hand focus back', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  const opener = page.getByRole('button', { name: 'Export redacted PDF' });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Create redacted PDF' });
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('the Review count says what it counts', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await expect(page.getByRole('button', { name: 'Review (7 left)' })).toBeVisible();
  await expect(page.getByTestId('keep-needed')).toContainText('suggestions, not instructions');
  await page.getByTestId('suggestions-panel').getByRole('button', { name: 'Redact all 7' }).click();
  await expect(page.getByRole('button', { name: 'Review (all done)' })).toBeVisible();
  // Marked values are hidden in the list until asked for.
  await expect(page.getByTestId('suggestions-panel')).not.toContainText(FAKE.pan);
});

/** Makes every pixel read-back faintly noisy, as Safari 26 and Brave do against fingerprinting. */
const NOISY_READBACK = () => {
  const real = CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData = function (...args: Parameters<typeof real>) {
    const img = real.apply(this, args);
    for (let i = 0; i < img.data.length; i++) if (i % 4 !== 3) img.data[i] = Math.max(0, Math.min(255, img.data[i] + Math.round(Math.random() * 24 - 12)));
    return img;
  };
};

/** Hands back white for every pixel read, as some strict privacy modes do. */
const BLOCKED_READBACK = () => {
  const real = CanvasRenderingContext2D.prototype.getImageData;
  CanvasRenderingContext2D.prototype.getImageData = function (...args: Parameters<typeof real>) {
    const img = real.apply(this, args);
    img.data.fill(255);
    return img;
  };
};

async function redactAllAndExport(page: import('@playwright/test').Page) {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await page.getByTestId('suggestions-panel').getByRole('button', { name: 'Redact all 7' }).click();
  await page.getByRole('button', { name: 'Export redacted PDF' }).click();
  await page.getByRole('button', { name: 'Create redacted PDF' }).click();
}

test('export works in browsers that add noise to canvas read-back (Safari 26, Brave)', async ({ page }) => {
  await page.addInitScript(NOISY_READBACK);
  await redactAllAndExport(page);
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 30_000 });
});

test('a browser that blocks canvas read-back gets a clear reason, and no file', async ({ page }) => {
  await page.addInitScript(BLOCKED_READBACK);
  await redactAllAndExport(page);
  await expect(page.getByRole('dialog', { name: 'Create redacted PDF' })).toContainText("privacy setting hides page images", { timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toHaveCount(0);
});

test('an export too big for the device stops cleanly with advice, and makes no file', async ({ page }) => {
  // GPT round 3: prove the whole-document budget really stops the export.
  // The browser reports 1 GB of memory (a 96 MB budget) and every page image
  // is padded to 60 MB, so the second page passes the budget.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 1 });
    const real = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (cb, type, quality) {
      real.call(this, (blob) => cb(blob && type === 'image/jpeg' ? new Blob([blob, new Uint8Array(60 * 1024 * 1024)], { type }) : blob), type, quality);
    };
  });
  await openFixture(page, '02-multi-page.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Export redacted PDF' }).click();
  await page.getByRole('button', { name: 'Create redacted PDF' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create redacted PDF' });
  await expect(dialog).toContainText('too big to export on this device', { timeout: 30_000 });
  await expect(dialog).toContainText('96 MB by page 2');
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toHaveCount(0);
});
```

## `tests/e2e/privacy.spec.ts`

```ts
/**
 * Network privacy tests. These check the security claim directly:
 * while a user opens and views a confidential PDF, the page makes no request
 * to any other origin, never sends data (no POST/PUT), and the browser's
 * Content Security Policy blocks any attempt to do so.
 */
import { expect, test, type Request } from '@playwright/test';
import { FAKE } from '../../scripts/fixture-values.ts';
import { collectCspViolations, expectPageRendered, openFixture } from './helpers.ts';

test('viewing a PDF with sensitive data makes no third-party or upload requests', async ({ page, baseURL }) => {
  const requests: Request[] = [];
  page.on('request', (r) => requests.push(r));
  const csp = collectCspViolations(page);

  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expectPageRendered(page, 1);

  const origin = new URL(baseURL!).origin;
  for (const r of requests) {
    const url = new URL(r.url());
    // blob: and data: URLs are in-memory, not network traffic.
    if (url.protocol === 'blob:' || url.protocol === 'data:') continue;
    expect(url.origin, `unexpected request to ${r.url()}`).toBe(origin);
    expect(r.method(), `unexpected ${r.method()} to ${r.url()}`).toBe('GET');
    const body = r.postData() ?? '';
    expect(body).not.toContain(FAKE.pan);
  }
  expect(csp).toEqual([]);
});

test('the Content Security Policy blocks connections to other servers', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    try {
      await fetch('https://example.com/upload', { method: 'POST', body: 'secret' });
      return 'sent';
    } catch {
      return 'blocked';
    }
  });
  expect(result).toBe('blocked');
});

test('the app keeps working offline once loaded', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: "Share what's needed. Nothing more." })).toBeVisible();
  // Warm up the worker and PDF.js assets, as a user would by opening a first file.
  await page.getByTestId('file-input').setInputFiles(
    (await import('./helpers.ts')).fixturePath('01-one-page-text.pdf'),
  );
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Close' }).click();

  await context.setOffline(true);
  await page.getByTestId('file-input').setInputFiles((await import('./helpers.ts')).fixturePath('02-multi-page.pdf'));
  await expectPageRendered(page, 1);
  await expect(page.getByTestId('page-indicator')).toHaveText('Page 1 of 5');
  await context.setOffline(false);
});

test('nothing about the document is stored in the browser', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  const stored = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    cookies: document.cookie,
    idb: (await indexedDB.databases()).length,
  }));
  expect(stored).toEqual({ local: 0, session: 0, cookies: '', idb: 0 });
});

test('works offline even if the connection drops before the first file is opened', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: "Share what's needed. Nothing more." })).toBeVisible();
  // Background warm-up downloads the editor, PDF engine and writer.
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  await page.getByTestId('file-input').setInputFiles((await import('./helpers.ts')).fixturePath('05-fake-pii.pdf'));
  await expectPageRendered(page, 1);
  await page.getByRole('button', { name: 'Black out page 1' }).click();
  await page.getByRole('button', { name: 'Export redacted PDF' }).click();
  await page.getByRole('button', { name: 'Create redacted PDF' }).click();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-check][data-passed=false]')).toHaveCount(0);
  await context.setOffline(false);
});

test('on a computer, reading scans works even if the connection drops before the first file', async ({ page, context }) => {
  const lang = page.waitForResponse(/eng\.traineddata/, { timeout: 30_000 });
  await page.goto('/');
  await lang;
  await page.waitForTimeout(1500); // let the engine finish starting
  await context.setOffline(true);
  await page.getByTestId('file-input').setInputFiles((await import('./helpers.ts')).fixturePath('07-scanned-image-only.pdf'));
  await expectPageRendered(page, 1);
  const panel = page.getByTestId('suggestions-panel');
  await expect(panel.getByTestId('findings-summary')).not.toContainText('0 found', { timeout: 60_000 });
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await context.setOffline(false);
});

test('a whole journey sends nothing anywhere, and breaks no security rule', async ({ page, baseURL }) => {
  // Open, detect, read images, redact, export, preview, download and share:
  // every request must be a plain GET to the site itself, with no body.
  const requests: Request[] = [];
  page.on('request', (r) => requests.push(r));
  const csp = collectCspViolations(page);
  // Also listen in the page itself, which catches style rules the console may not show.
  await page.addInitScript(() => {
    (window as unknown as { cspv: string[] }).cspv = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as unknown as { cspv: string[] }).cspv.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  await page.addInitScript(() => {
    window.open = () => null;
  });

  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await page.getByTestId('suggestions-panel').getByRole('button', { name: 'Redact all 7' }).click();
  await page.getByRole('button', { name: 'Export redacted PDF' }).click();
  await page.getByRole('button', { name: 'Create redacted PDF' }).click();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
  await Promise.all([page.waitForEvent('download'), page.getByTestId('download').click()]);
  await page.getByTestId('share').getByRole('button', { name: 'Gmail' }).click();

  const origin = new URL(baseURL!).origin;
  for (const r of requests) {
    const url = new URL(r.url());
    if (url.protocol === 'blob:' || url.protocol === 'data:') continue;
    expect(url.origin, `unexpected request to ${r.url()}`).toBe(origin);
    expect(['GET', 'HEAD'], `unexpected ${r.method()} to ${r.url()}`).toContain(r.method());
    expect(r.postData() ?? '', `body sent to ${r.url()}`).toBe('');
    // Nothing can ride along in the address either (GPT round 3): the site
    // never needs a query string, and no detail from the document or its
    // file name may appear anywhere in a URL, plain or encoded.
    expect(url.search, `query string sent to ${r.url()}`).toBe('');
    const seen = decodeURIComponent(r.url()).toLowerCase();
    for (const value of [...Object.values(FAKE).map(String), '05-fake-pii']) {
      const v = value.toLowerCase();
      expect(seen.includes(v) || seen.includes(v.replace(/\s+/g, '')), `"${value}" in ${r.url()}`).toBe(false);
    }
  }
  expect(requests.length, 'the journey made requests (or this check proves nothing)').toBeGreaterThan(3);
  expect(csp).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { cspv: string[] }).cspv)).toEqual([]);
});

test('React sets style values in a way the security policy allows (the export bar really moves)', async ({ page }) => {
  // The policy forbids inline style attributes in the HTML. React writes styles
  // through the style object instead, which the policy permits; this checks it.
  await page.goto('/');
  const result = await page.evaluate(() => {
    const viaObject = document.createElement('div');
    viaObject.style.width = '37px';
    document.body.append(viaObject);
    const viaAttribute = document.createElement('div');
    viaAttribute.setAttribute('style', 'width: 37px');
    document.body.append(viaAttribute);
    return [viaObject.getBoundingClientRect().width, viaAttribute.getBoundingClientRect().width];
  });
  expect(result[0]).toBe(37);
  // If the second were 37 too, the policy would not be enforced at all.
  expect(result[1]).not.toBe(37);
});
```

## `tests/e2e/a11y.spec.ts`

```ts
/**
 * Automated accessibility scan (axe-core) of every main screen, against the
 * WCAG 2.0/2.1/2.2 A and AA rules axe can check by machine. This is not a
 * full WCAG audit: screen-reader use and judgement calls still need a person.
 */
import { expect, test } from '@playwright/test';
import { scan } from './a11y-scan.ts';
import { expectPageRendered, openFixture } from './helpers.ts';

test('start screen', async ({ page }) => {
  await page.goto('/');
  await scan(page, 'The start screen');
});

test('editor with suggestions, export dialog and finished screen', async ({ page }) => {
  await openFixture(page, '05-fake-pii.pdf');
  await expectPageRendered(page, 1);
  await scan(page, 'The editor');
  await page.getByTestId('suggestions-panel').getByRole('button', { name: 'Redact all 7' }).click();
  await page.getByRole('button', { name: 'Export redacted PDF' }).click();
  await scan(page, 'The export dialog');
  await page.getByRole('button', { name: 'Create redacted PDF' }).click();
  await expect(page.getByRole('heading', { name: 'Your document is ready to share.' })).toBeVisible({ timeout: 60_000 });
  await scan(page, 'The finished screen');
});

test('privacy page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Privacy' }).first().click();
  await scan(page, 'The privacy page');
});
```

## `tests/e2e/a11y-scan.ts`

```ts
/** Runs axe-core against the WCAG A/AA rules it can check by machine, and fails with a readable list. */
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

export async function scan(page: Page, what: string) {
  // Let fade-ins finish first, or colours are measured mid-fade.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished)));
  const { violations: all } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  // One documented exception. The highlights drawn over the page's own text
  // (data-candidate-id) are as small as the text they cover. WCAG 2.5.8 allows
  // that when an equivalent control meets the size: every highlight has the
  // same Redact / Keep buttons, full size, in the review list.
  const violations = all
    .map((v) => (v.id === 'target-size' ? { ...v, nodes: v.nodes.filter((n) => !n.target.join(' ').includes('data-candidate-id')) } : v))
    .filter((v) => v.nodes.length > 0);
  const summary = violations.map((v) => `${v.id} (${v.impact}): ${v.help} — ${v.nodes.length} element(s): ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} ${process.env.AXE_DETAIL ? n.failureSummary : ''}`).join(', ')}`);
  expect(summary, `${what} has accessibility problems`).toEqual([]);
}
```

---

# Every test, by name

Tests generated in a loop appear once here; the runner output below lists every case.

## `tests/unit/barcodeScan.test.ts` (4)

- is done only when every page was checked
- is partial, naming the pages, when some pages fail
- is an error when no page could be checked, even if nothing was found
- returns nothing once cancelled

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

## `tests/unit/detect.test.ts` (9)

- a valid card number is not also reported as a phone number
- several identifiers on one line are all found
- turns full-width digits, odd dashes and non-breaking spaces into plain ones
- finds a phone number typed with full-width digits
- joins touching pieces without inserting a space
- inserts a space for a visible gap
- inserts a line break between lines, and an email wrapped after @ is still found
- keeps a source for every real character
- marks a wide gap (a column break) with a tab

## `tests/unit/export.test.ts` (19)

- rounds outward and adds a 1px margin, so partly covered pixels become black
- never goes outside the canvas
- uses the requested DPI for normal pages
- reduces resolution for huge pages to stay under the device canvas limit
- removes stream contents
- never reuses the original name, which may hold a person\
- flags typed names that carry an identifier, with _ or - between words
- makes typed names safe for any system
- scales with the memory the browser reports, within limits
- is cautious when the browser does not say, more so on phones
- stops the export on the page that passes the budget, with advice
- lets an export that fits run to the end
- finds structure after a stream whose end marker has no line break before it
- decodes escaped names, so /J#53 is seen as /JS
- passes pure black
- passes black with small noise
- fails if any pixel is paper-white
- fails grey text left visible
- fails a see-through fill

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

## `tests/unit/round2Rules.test.ts` (6)

- finds an address with numbers but no commas
- stops at a column break instead of taking in the next column
- reads months in capitals
- rejects days that do not exist
- does not read ordinary words as a PAN or an Aadhaar number
- still fixes a few misread characters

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

## `tests/unit/verifyFixtures.test.ts` (1)

- stops with a cancel wherever Cancel lands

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

## `tests/e2e/a11y.spec.ts` (3)

- start screen
- editor with suggestions, export dialog and finished screen
- privacy page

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

## `tests/e2e/mobile.spec.ts` (8)

- on a phone, pages fit the screen width and navigation works
- no horizontal scrolling on the start screen
- drawing a box with a finger (real touch events)
- in scroll mode a finger drag scrolls instead of drawing
- findings open as a bottom sheet on phones
- on a phone, Share hands the redacted PDF to the phone share menu
- on a phone, a first scan opened offline says why it can’t be read, and boxing still works
- on a phone, the start screen, editor and review sheet pass the accessibility scan (incl. touch target size)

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

## `tests/e2e/privacy.spec.ts` (8)

- viewing a PDF with sensitive data makes no third-party or upload requests
- the Content Security Policy blocks connections to other servers
- the app keeps working offline once loaded
- nothing about the document is stored in the browser
- works offline even if the connection drops before the first file is opened
- on a computer, reading scans works even if the connection drops before the first file
- a whole journey sends nothing anywhere, and breaks no security rule
- React sets style values in a way the security policy allows (the export bar really moves)

## `tests/e2e/redaction.spec.ts` (8)

- drawing a box with the mouse stores page fractions
- dragging up and to the left also works
- a tiny accidental drag does not create a box
- boxes stay on the same spot of the page at every zoom level
- boxes stay aligned when the window is resized
- undo, redo, clear page and clear all
- select a box and delete it with the button or the keyboard
- with drawing off, dragging does not create boxes

## `tests/e2e/review-fixes.spec.ts` (6)

- export says what the new file loses and lets you rename it
- dialogs keep keyboard focus inside, close on Escape and hand focus back
- the Review count says what it counts
- export works in browsers that add noise to canvas read-back (Safari 26, Brave)
- a browser that blocks canvas read-back gets a clear reason, and no file
- an export too big for the device stops cleanly with advice, and makes no file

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

---

# Runner output, unedited (colour codes removed)

## `test-output/unit.txt`

```

 RUN  v5.1.2 /home/user/redacty

stderr | tests/unit/verifyFixtures.test.ts > the verifier rejects files that were never redacted > 08-annotations-and-javascript.pdf
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/verifyFixtures.test.ts > the verifier rejects files that were never redacted > 08-annotations-and-javascript.pdf
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

 ✓ tests/unit/verifyFixtures.test.ts > the verifier rejects files that were never redacted > 08-annotations-and-javascript.pdf 110ms
stderr | tests/unit/verifyFixtures.test.ts > the verifier rejects files that were never redacted > 09-form-fields.pdf
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/verifyFixtures.test.ts > the verifier rejects files that were never redacted > 09-form-fields.pdf
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/verifyFixtures.test.ts > the verifier rejects files that were never redacted > 09-form-fields.pdf
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

 ✓ tests/unit/load.integration.test.ts > opening valid PDFs > reads a one-page document 83ms
 ✓ tests/unit/load.integration.test.ts > opening valid PDFs > reads every page of a multi-page document 3ms
 ✓ tests/unit/load.integration.test.ts > opening valid PDFs > records each page rotation 3ms
 ✓ tests/unit/load.integration.test.ts > opening valid PDFs > keeps different page sizes 2ms
 ✓ tests/unit/load.integration.test.ts > opening valid PDFs > opens a 100-page document (at the limit) 35ms
stderr | tests/unit/verifyFixtures.test.ts > the verifier rejects files that were never redacted > 10-metadata-and-attachment.pdf
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/verifyFixtures.test.ts > the verifier rejects files that were never redacted > 10-metadata-and-attachment.pdf
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/verifyFixtures.test.ts > the verifier rejects files that were never redacted > 05-fake-pii.pdf
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/verifyFixtures.test.ts > the verifier rejects files that were never redacted > 05-fake-pii.pdf
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/detect.fixtures.test.ts > 05-fake-pii.pdf: one identifier per line > finds every planted identifier and none of the decoys
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/verifyFixtures.test.ts > cancelling during the final check > stops with a cancel wherever Cancel lands
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/verifyFixtures.test.ts > cancelling during the final check > stops with a cancel wherever Cancel lands
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/detect.fixtures.test.ts > 05-fake-pii.pdf: one identifier per line > finds every planted identifier and none of the decoys
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/detect.fixtures.test.ts > 05-fake-pii.pdf: one identifier per line > labels evidence honestly
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/detect.fixtures.test.ts > 05-fake-pii.pdf: one identifier per line > labels evidence honestly
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/detect.fixtures.test.ts > 05-fake-pii.pdf: one identifier per line > each box covers exactly where the identifier was drawn (with margin)
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/detect.fixtures.test.ts > 05-fake-pii.pdf: one identifier per line > each box covers exactly where the identifier was drawn (with margin)
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

 ✓ tests/unit/detect.fixtures.test.ts > 05-fake-pii.pdf: one identifier per line > finds every planted identifier and none of the decoys 77ms
 ✓ tests/unit/detect.fixtures.test.ts > 05-fake-pii.pdf: one identifier per line > labels evidence honestly 15ms
 ✓ tests/unit/detect.fixtures.test.ts > 05-fake-pii.pdf: one identifier per line > each box covers exactly where the identifier was drawn (with margin) 19ms
stderr | tests/unit/detect.fixtures.test.ts > 06-split-identifiers.pdf: identifiers split across pieces and lines > finds the split PAN, split Aadhaar and wrapped email
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/detect.fixtures.test.ts > 06-split-identifiers.pdf: identifiers split across pieces and lines > finds the split PAN, split Aadhaar and wrapped email
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/detect.fixtures.test.ts > scanned and other fixtures > a document with no identifiers yields no candidates
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/detect.fixtures.test.ts > scanned and other fixtures > finds text on rotated pages
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/detect.fixtures.test.ts > scanned and other fixtures > scans 100 pages in reasonable time
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/detect.fixtures.test.ts > scanned and other fixtures > scans 100 pages in reasonable time
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

 ✓ tests/unit/load.integration.test.ts > opening valid PDFs > opens a scanned (image-only) PDF 1ms
 ✓ tests/unit/load.integration.test.ts > opening valid PDFs > opens PDFs with annotations, JavaScript, forms, metadata and attachments 4ms
 ✓ tests/unit/load.integration.test.ts > password-protected PDFs > asks for a password 62ms
 ✓ tests/unit/load.integration.test.ts > password-protected PDFs > reports a wrong password 116ms
stderr | tests/unit/load.integration.test.ts > rejecting bad input > corrupt PDF
Warning: Indexing all PDF objects

 ✓ tests/unit/load.integration.test.ts > password-protected PDFs > opens with the right password 84ms
 ✓ tests/unit/load.integration.test.ts > rejecting bad input > over the page limit 11ms
 ✓ tests/unit/load.integration.test.ts > rejecting bad input > not a PDF 0ms
 ✓ tests/unit/load.integration.test.ts > rejecting bad input > corrupt PDF 3ms
 ✓ tests/unit/load.integration.test.ts > rejecting bad input > empty file 0ms
 ✓ tests/unit/load.integration.test.ts > rejecting bad input > can be cancelled 2ms
stderr | tests/unit/verifyFixtures.test.ts > cancelling during the final check > stops with a cancel wherever Cancel lands
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/verifyFixtures.test.ts > cancelling during the final check > stops with a cancel wherever Cancel lands
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

 ✓ tests/unit/detect.test.ts > true positives > PAN: ABCPT1234Q 5ms
 ✓ tests/unit/detect.test.ts > true positives > pan ABCPT 1234 Q issued 2ms
 ✓ tests/unit/detect.test.ts > true positives > Aadhaar 2345 6789 0124 0ms
 ✓ tests/unit/detect.test.ts > true positives > UID:234567890124. 0ms
 ✓ tests/unit/detect.test.ts > true positives > Mobile +91 98765 43210 0ms
 ✓ tests/unit/detect.test.ts > true positives > call 9876543210 now 0ms
 ✓ tests/unit/detect.test.ts > true positives > Tel 09876-543210 0ms
 ✓ tests/unit/detect.test.ts > true positives > mail asha.testuser@example.com today 0ms
 ✓ tests/unit/detect.test.ts > true positives > first.last+tag@sub.example.co.in 0ms
 ✓ tests/unit/detect.test.ts > true positives > Card 4111 1111 1111 1111 0ms
 ✓ tests/unit/detect.test.ts > true positives > Amex 3782-822463-10005 0ms
 ✓ tests/unit/detect.test.ts > true positives > SSN 123-45-6789 0ms
 ✓ tests/unit/detect.test.ts > false positives we deliberately avoid > card number that fails Luhn 0ms
 ✓ tests/unit/detect.test.ts > false positives we deliberately avoid > 12 digits starting with 1 (not Aadhaar) 0ms
 ✓ tests/unit/detect.test.ts > false positives we deliberately avoid > 12 digits with a bad Aadhaar checksum 0ms
 ✓ tests/unit/detect.test.ts > false positives we deliberately avoid > PAN-like code with invalid 4th letter 0ms
 ✓ tests/unit/detect.test.ts > false positives we deliberately avoid > PAN-like text inside a longer word 0ms
 ✓ tests/unit/detect.test.ts > false positives we deliberately avoid > lowercase PAN-like text 0ms
 ✓ tests/unit/detect.test.ts > false positives we deliberately avoid > all-same-digit phone 0ms
 ✓ tests/unit/detect.test.ts > false positives we deliberately avoid > SSN in a never-issued range 0ms
 ✓ tests/unit/detect.test.ts > false positives we deliberately avoid > dates and amounts 0ms
 ✓ tests/unit/detect.test.ts > false positives we deliberately avoid > Call 5876543210 is suggested only as long_number 0ms
 ✓ tests/unit/detect.test.ts > false positives we deliberately avoid > 123456789 is suggested only as long_number 2ms
 ✓ tests/unit/detect.test.ts > false positives we deliberately avoid > user@localhost is suggested only as upi 0ms
 ✓ tests/unit/detect.test.ts > overlaps resolve to the strongest category > a valid card number is not also reported as a phone number 0ms
 ✓ tests/unit/detect.test.ts > overlaps resolve to the strongest category > several identifiers on one line are all found 0ms
 ✓ tests/unit/detect.test.ts > normalisation > turns full-width digits, odd dashes and non-breaking spaces into plain ones 0ms
 ✓ tests/unit/detect.test.ts > normalisation > finds a phone number typed with full-width digits 0ms
 ✓ tests/unit/detect.test.ts > multi-token matching (identifier split across text pieces) > joins touching pieces without inserting a space 0ms
 ✓ tests/unit/detect.test.ts > multi-token matching (identifier split across text pieces) > inserts a space for a visible gap 0ms
 ✓ tests/unit/detect.test.ts > multi-token matching (identifier split across text pieces) > inserts a line break between lines, and an email wrapped after @ is still found 0ms
 ✓ tests/unit/detect.test.ts > multi-token matching (identifier split across text pieces) > keeps a source for every real character 0ms
 ✓ tests/unit/detect.test.ts > multi-token matching (identifier split across text pieces) > marks a wide gap (a column break) with a tab 1ms
stderr | tests/unit/verifyFixtures.test.ts > cancelling during the final check > stops with a cancel wherever Cancel lands
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/verifyFixtures.test.ts > cancelling during the final check > stops with a cancel wherever Cancel lands
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

 ✓ tests/unit/detect.fixtures.test.ts > 06-split-identifiers.pdf: identifiers split across pieces and lines > finds the split PAN, split Aadhaar and wrapped email 7ms
 ✓ tests/unit/detect.fixtures.test.ts > scanned and other fixtures > reports an image-only page as having no text 9ms
 ✓ tests/unit/detect.fixtures.test.ts > scanned and other fixtures > a document with no identifiers yields no candidates 8ms
 ✓ tests/unit/detect.fixtures.test.ts > scanned and other fixtures > finds text on rotated pages 5ms
 ✓ tests/unit/detect.fixtures.test.ts > scanned and other fixtures > scans 100 pages in reasonable time 368ms
stderr | tests/unit/detect.fixtures.test.ts > 17-other-fonts.pdf: boxes still cover identifiers in Times, Courier and bold fonts > every identifier is found and fully covered
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/detect.fixtures.test.ts > 17-other-fonts.pdf: boxes still cover identifiers in Times, Courier and bold fonts > every identifier is found and fully covered
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/detect.fixtures.test.ts > 17-other-fonts.pdf: boxes still cover identifiers in Times, Courier and bold fonts > every identifier is found and fully covered
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/detect.fixtures.test.ts > 17-other-fonts.pdf: boxes still cover identifiers in Times, Courier and bold fonts > every identifier is found and fully covered
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/detect.fixtures.test.ts > 21-investment-statement.pdf: IDs on a statement like a CAS > finds every account and ID number, and never a label
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

stderr | tests/unit/detect.fixtures.test.ts > 21-investment-statement.pdf: IDs on a statement like a CAS > finds every account and ID number, and never a label
Warning: UnknownErrorException: Ensure that the `standardFontDataUrl` API parameter is provided.

 ✓ tests/unit/detect.fixtures.test.ts > 17-other-fonts.pdf: boxes still cover identifiers in Times, Courier and bold fonts > every identifier is found and fully covered 41ms
 ✓ tests/unit/detect.fixtures.test.ts > 21-investment-statement.pdf: IDs on a statement like a CAS > finds every account and ID number, and never a label 5ms
 ✓ tests/unit/contextRules.test.ts > date of birth (only next to a birth-date label) > DOB: 12/03/1990 8ms
 ✓ tests/unit/contextRules.test.ts > date of birth (only next to a birth-date label) > D.O.B. 05-11-1988 2ms
 ✓ tests/unit/contextRules.test.ts > date of birth (only next to a birth-date label) > Date of Birth: 1 January 1990 1ms
 ✓ tests/unit/contextRules.test.ts > date of birth (only next to a birth-date label) > Date of Birth
14.08.1995 0ms
 ✓ tests/unit/contextRules.test.ts > date of birth (only next to a birth-date label) > जन्म तिथि / Date of Birth
12/03/1990 2ms
 ✓ tests/unit/contextRules.test.ts > date of birth (only next to a birth-date label) > Born on March 5, 1992 0ms
 ✓ tests/unit/contextRules.test.ts > date of birth (only next to a birth-date label) > DATE OF BIRTH 1990-03-12 0ms
 ✓ tests/unit/contextRules.test.ts > date of birth (only next to a birth-date label) > leaves other dates alone 0ms
 ✓ tests/unit/contextRules.test.ts > date of birth (only next to a birth-date label) > rejects impossible dates 1ms
 ✓ tests/unit/contextRules.test.ts > names (only after a name label) > Employee name: Asha Testuser 0ms
 ✓ tests/unit/contextRules.test.ts > names (only after a name label) > Father's Name
RAMESH KUMAR TESTUSER 0ms
 ✓ tests/unit/contextRules.test.ts > names (only after a name label) > नाम / Name
ASHA TESTUSER 0ms
 ✓ tests/unit/contextRules.test.ts > names (only after a name label) > Name: A. K. Testuser 0ms
 ✓ tests/unit/contextRules.test.ts > names (only after a name label) > ignores a label followed by another label 0ms
 ✓ tests/unit/contextRules.test.ts > names (only after a name label) > ignores a single word (too ambiguous) 0ms
 ✓ tests/unit/contextRules.test.ts > names (only after a name label) > ignores lowercase words 0ms
 ✓ tests/unit/contextRules.test.ts > names (only after a name label) > ignores "name" inside another word 0ms
 ✓ tests/unit/contextRules.test.ts > names (only after a name label) > stops before the next label in a two-column form 1ms
 ✓ tests/unit/contextRules.test.ts > names (only after a name label) > redacts the value, not the label 0ms
 ✓ tests/unit/contextRules.test.ts > trailing punctuation > a name at the end of a sentence does not include the full stop 0ms
 ✓ tests/unit/contextRules.test.ts > OCR look-alike characters > fixes letters and digits by their position in a PAN 2ms
 ✓ tests/unit/contextRules.test.ts > OCR look-alike characters > fixes look-alikes in an Aadhaar number and still checks its checksum 0ms
 ✓ tests/unit/contextRules.test.ts > OCR look-alike characters > only applies to text read from images 0ms
 ✓ tests/unit/contextRules.test.ts > OCR look-alike characters > finds a capitalised name line on a card when the label is unreadable, but not card headings 1ms
 ✓ tests/unit/contextRules.test.ts > OCR look-alike characters > accepts labels with words run together by OCR 0ms
 ✓ tests/unit/contextRules.test.ts > OCR look-alike characters > a PAN after "Permanent Account Number" is a PAN, not an account number 0ms
 ✓ tests/unit/verifyFixtures.test.ts > the verifier rejects files that were never redacted > 09-form-fields.pdf 16ms
 ✓ tests/unit/verifyFixtures.test.ts > the verifier rejects files that were never redacted > 10-metadata-and-attachment.pdf 10ms
 ✓ tests/unit/verifyFixtures.test.ts > the verifier rejects files that were never redacted > 05-fake-pii.pdf 7ms
 ✓ tests/unit/verifyFixtures.test.ts > cancelling during the final check > stops with a cancel wherever Cancel lands 637ms
 ✓ tests/unit/idRules.test.ts > checksums > GSTIN check character 1ms
 ✓ tests/unit/idRules.test.ts > checksums > IBAN mod 97 0ms
 ✓ tests/unit/idRules.test.ts > demat and investment IDs (like a CAS statement) > finds DP IDs and client IDs next to their labels, not the labels 5ms
 ✓ tests/unit/idRules.test.ts > demat and investment IDs (like a CAS statement) > finds full NSDL and CDSL account numbers, and a CDSL BO ID is not mistaken for a card 2ms
 ✓ tests/unit/idRules.test.ts > demat and investment IDs (like a CAS statement) > finds a partly hidden PAN 0ms
 ✓ tests/unit/idRules.test.ts > demat and investment IDs (like a CAS statement) > ignores labels with no number after them 0ms
 ✓ tests/unit/idRules.test.ts > labelled account numbers > Account No: 012345678901 0ms
 ✓ tests/unit/idRules.test.ts > labelled account numbers > A/c No. 50100123456789 0ms
 ✓ tests/unit/idRules.test.ts > labelled account numbers > Folio No: 1234567/89 0ms
 ✓ tests/unit/idRules.test.ts > labelled account numbers > Policy Number 0012345678 0ms
 ✓ tests/unit/idRules.test.ts > labelled account numbers > UAN: 100123456789 0ms
 ✓ tests/unit/idRules.test.ts > labelled account numbers > Customer ID 87654321 0ms
 ✓ tests/unit/idRules.test.ts > labelled account numbers > Employee ID: EMP00421 0ms
 ✓ tests/unit/idRules.test.ts > government IDs > GSTIN wins over the PAN inside it 0ms
 ✓ tests/unit/idRules.test.ts > government IDs > passport, voter ID, driving licence, vehicle, ABHA 0ms
 ✓ tests/unit/idRules.test.ts > government IDs > rejects passport-like codes with a Q, X or Z first 0ms
 ✓ tests/unit/idRules.test.ts > payments and contact > UPI IDs, but not emails 0ms
 ✓ tests/unit/idRules.test.ts > payments and contact > IFSC branch codes 0ms
 ✓ tests/unit/idRules.test.ts > payments and contact > IBAN with checksum 0ms
 ✓ tests/unit/idRules.test.ts > addresses > takes the text after an Address label, and labelled PIN codes 0ms
 ✓ tests/unit/idRules.test.ts > other long numbers > catches unlabelled long numbers but not amounts or dates 0ms
 ✓ tests/unit/round2Rules.test.ts > addresses > finds an address with numbers but no commas 6ms
 ✓ tests/unit/round2Rules.test.ts > addresses > stops at a column break instead of taking in the next column 0ms
 ✓ tests/unit/round2Rules.test.ts > names after a title > Customer Name: Mr. Rohan Mehta 0ms
 ✓ tests/unit/round2Rules.test.ts > names after a title > Name: Smt Asha Testuser 0ms
 ✓ tests/unit/round2Rules.test.ts > names after a title > Name: DR. Neha Kulkarni 0ms
 ✓ tests/unit/round2Rules.test.ts > dates of birth > reads months in capitals 1ms
 ✓ tests/unit/round2Rules.test.ts > dates of birth > rejects days that do not exist 0ms
 ✓ tests/unit/round2Rules.test.ts > OCR look-alikes > does not read ordinary words as a PAN or an Aadhaar number 0ms
 ✓ tests/unit/round2Rules.test.ts > OCR look-alikes > still fixes a few misread characters 0ms
 ✓ tests/unit/redactionReducer.test.ts > redaction history > adds boxes and undoes them one by one 2ms
 ✓ tests/unit/redactionReducer.test.ts > redaction history > redo restores exactly what was undone 0ms
 ✓ tests/unit/redactionReducer.test.ts > redaction history > a new action after undo discards the redo branch 0ms
 ✓ tests/unit/redactionReducer.test.ts > redaction history > undo and redo do nothing at the ends 0ms
 ✓ tests/unit/redactionReducer.test.ts > redaction history > caps history length 3ms
 ✓ tests/unit/redactionReducer.test.ts > deleting and clearing > deletes one box and clears its selection 0ms
 ✓ tests/unit/redactionReducer.test.ts > deleting and clearing > clear page removes only that page, and is undoable 0ms
 ✓ tests/unit/redactionReducer.test.ts > deleting and clearing > clear all is a single undoable step 0ms
 ✓ tests/unit/redactionReducer.test.ts > deleting and clearing > no-op actions do not pollute history 1ms
 ✓ tests/unit/redactionReducer.test.ts > deleting and clearing > selection is not part of undo history 0ms
 ✓ tests/unit/redactionReducer.test.ts > page edits and moving boxes > turns a page both ways and wraps around 0ms
 ✓ tests/unit/redactionReducer.test.ts > page edits and moving boxes > removes and restores a page, with undo in the same history as boxes 1ms
 ✓ tests/unit/redactionReducer.test.ts > page edits and moving boxes > moves a box as one undo step and keeps it selected 0ms
 ✓ tests/unit/redactionReducer.test.ts > page edits and moving boxes > effective rotation adds the user turn to the page own rotation 0ms
 ✓ tests/unit/validate.test.ts > PDF signature check > accepts a header at the start 2ms
 ✓ tests/unit/validate.test.ts > PDF signature check > accepts a header after a few junk bytes (real-world generators) 0ms
 ✓ tests/unit/validate.test.ts > PDF signature check > rejects a header beyond the first 1024 bytes 0ms
 ✓ tests/unit/validate.test.ts > PDF signature check > rejects other formats 0ms
 ✓ tests/unit/validate.test.ts > validation errors > empty file 0ms
 ✓ tests/unit/validate.test.ts > validation errors > too large 0ms
 ✓ tests/unit/validate.test.ts > validation errors > not a PDF 0ms
 ✓ tests/unit/validate.test.ts > validation errors > valid 0ms
 ✓ tests/unit/validate.test.ts > validation errors > rejects oversize files before reading them 0ms
 ✓ tests/unit/coords.test.ts > rotation: where the stored top-left corner is displayed > 0 degrees 1ms
 ✓ tests/unit/coords.test.ts > rotation: where the stored top-left corner is displayed > 90 degrees 0ms
 ✓ tests/unit/coords.test.ts > rotation: where the stored top-left corner is displayed > 180 degrees 0ms
 ✓ tests/unit/coords.test.ts > rotation: where the stored top-left corner is displayed > 270 degrees 0ms
 ✓ tests/unit/coords.test.ts > displayed <-> unrotated are exact inverses > points at 0 degrees 0ms
 ✓ tests/unit/coords.test.ts > displayed <-> unrotated are exact inverses > rects at 0 degrees 0ms
 ✓ tests/unit/coords.test.ts > displayed <-> unrotated are exact inverses > points at 90 degrees 0ms
 ✓ tests/unit/coords.test.ts > displayed <-> unrotated are exact inverses > rects at 90 degrees 0ms
 ✓ tests/unit/coords.test.ts > displayed <-> unrotated are exact inverses > points at 180 degrees 0ms
 ✓ tests/unit/coords.test.ts > displayed <-> unrotated are exact inverses > rects at 180 degrees 0ms
 ✓ tests/unit/coords.test.ts > displayed <-> unrotated are exact inverses > points at 270 degrees 0ms
 ✓ tests/unit/coords.test.ts > displayed <-> unrotated are exact inverses > rects at 270 degrees 0ms
 ✓ tests/unit/coords.test.ts > rect sizes swap for sideways pages > a wide box on a 90 degree page is stored tall 0ms
 ✓ tests/unit/coords.test.ts > building and clamping rects > works whichever direction the user drags 0ms
 ✓ tests/unit/coords.test.ts > building and clamping rects > clips boxes that extend off the page 0ms
 ✓ tests/unit/coords.test.ts > screen pointer -> page fraction > is independent of zoom and scroll because it uses the element box 0ms
 ✓ tests/unit/coords.test.ts > PDF points -> stored rect > flips the y axis (PDF origin is bottom-left) 0ms
 ✓ tests/unit/coords.test.ts > PDF points -> stored rect > handles a visible area that does not start at 0,0 0ms
 ✓ tests/unit/coords.test.ts > stored rect -> export canvas pixels > unrotated page at 2x 0ms
 ✓ tests/unit/coords.test.ts > stored rect -> export canvas pixels > 90 degree page: canvas is landscape and the box turns with it 0ms
 ✓ tests/unit/coords.test.ts > stored rect -> export canvas pixels > the same stored box gives proportional pixels at any export scale 0ms
 ✓ tests/unit/coords.test.ts > adjustRect (move and resize) > moves without changing size and stays on the page 1ms
 ✓ tests/unit/coords.test.ts > adjustRect (move and resize) > resizes from a corner and never turns inside out 0ms
 ✓ tests/unit/coords.test.ts > adjustRect (move and resize) > clamps resizing to the page edge 0ms
 ✓ tests/unit/validators.test.ts > Luhn (card numbers) > accepts well-known test card numbers 1ms
 ✓ tests/unit/validators.test.ts > Luhn (card numbers) > rejects a single changed digit 0ms
 ✓ tests/unit/validators.test.ts > Luhn (card numbers) > rejects short numbers 0ms
 ✓ tests/unit/validators.test.ts > Verhoeff (Aadhaar) > validates check digits 0ms
 ✓ tests/unit/validators.test.ts > Verhoeff (Aadhaar) > catches swapped adjacent digits (what Verhoeff is designed for) 0ms
 ✓ tests/unit/validators.test.ts > Verhoeff (Aadhaar) > rejects numbers starting with 0 or 1, wrong lengths, and placeholders 0ms
 ✓ tests/unit/barcodes.test.ts > cornersToRect > pads the code on every side and converts to fractions 2ms
 ✓ tests/unit/barcodes.test.ts > cornersToRect > covers a tilted code by its bounding box 0ms
 ✓ tests/unit/barcodes.test.ts > cornersToRect > maps a code on a 90 degree page back to stored coordinates 0ms
 ✓ tests/unit/barcodes.test.ts > cornersToRect > never goes outside the page 0ms
 ✓ tests/unit/barcodes.test.ts > labels > names QR codes, other 2D codes and linear barcodes 0ms
 ✓ tests/unit/barcodes.test.ts > labels > shortens long content for the preview 1ms
 ✓ tests/unit/barcodes.test.ts > imageCandidates > suggests photos on text pages 1ms
 ✓ tests/unit/barcodes.test.ts > imageCandidates > skips full-page backgrounds and scanned pages 0ms
 ✓ tests/unit/barcodes.test.ts > imageCandidates > skips an image that is a QR code already suggested 1ms
 ✓ tests/unit/rememberBoxes.test.ts > remember my boxes > is off by default and turning it off forgets everything 2ms
 ✓ tests/unit/rememberBoxes.test.ts > remember my boxes > stores positions only, never text 1ms
 ✓ tests/unit/rememberBoxes.test.ts > remember my boxes > expires after 7 days and ignores a different page count 0ms
 ✓ tests/unit/rememberBoxes.test.ts > remember my boxes > forget removes saved work but not the setting 0ms
 ✓ tests/unit/rememberBoxes.test.ts > remember my boxes > an empty document removes its entry 0ms
 ✓ tests/unit/newId.test.ts > newId > makes a v4 UUID even where randomUUID is missing (http pages) 4ms
 ✓ tests/unit/viewport.test.ts > displayed page size > keeps portrait for 0 and 180 degrees 2ms
 ✓ tests/unit/viewport.test.ts > displayed page size > swaps width and height for 90 and 270 degrees 0ms
 ✓ tests/unit/viewport.test.ts > fit to width > fills the available width 0ms
 ✓ tests/unit/viewport.test.ts > fit to width > uses the rotated width for sideways pages 0ms
 ✓ tests/unit/viewport.test.ts > fit to width > never returns zero or NaN for a hidden container 0ms
 ✓ tests/unit/viewport.test.ts > canvas pixel ratio (memory guard) > uses the device pixel ratio when the canvas is small enough 0ms
 ✓ tests/unit/viewport.test.ts > canvas pixel ratio (memory guard) > reduces density so the canvas stays under the pixel budget 0ms
 ✓ tests/unit/viewport.test.ts > canvas pixel ratio (memory guard) > treats missing devicePixelRatio as 1 0ms
 ✓ tests/unit/export.test.ts > snapping boxes to whole pixels > rounds outward and adds a 1px margin, so partly covered pixels become black 2ms
 ✓ tests/unit/export.test.ts > snapping boxes to whole pixels > never goes outside the canvas 0ms
 ✓ tests/unit/export.test.ts > export resolution > uses the requested DPI for normal pages 0ms
 ✓ tests/unit/export.test.ts > export resolution > reduces resolution for huge pages to stay under the device canvas limit 0ms
 ✓ tests/unit/export.test.ts > structure scan ignores binary image data > removes stream contents 0ms
 ✓ tests/unit/export.test.ts > output file name > never reuses the original name, which may hold a person's name or an ID 0ms
 ✓ tests/unit/export.test.ts > output file name > flags typed names that carry an identifier, with _ or - between words 7ms
 ✓ tests/unit/export.test.ts > output file name > makes typed names safe for any system 0ms
 ✓ tests/unit/export.test.ts > whole-document memory ceiling > scales with the memory the browser reports, within limits 0ms
 ✓ tests/unit/export.test.ts > whole-document memory ceiling > is cautious when the browser does not say, more so on phones 0ms
 ✓ tests/unit/export.test.ts > whole-document memory ceiling > stops the export on the page that passes the budget, with advice 1ms
 ✓ tests/unit/export.test.ts > whole-document memory ceiling > lets an export that fits run to the end 0ms
 ✓ tests/unit/export.test.ts > structure scan edge cases > finds structure after a stream whose end marker has no line break before it 0ms
 ✓ tests/unit/export.test.ts > structure scan edge cases > decodes escaped names, so /J#53 is seen as /JS 0ms
 ✓ tests/unit/export.test.ts > checking a burned box tolerates anti-fingerprinting noise > passes pure black 0ms
 ✓ tests/unit/export.test.ts > checking a burned box tolerates anti-fingerprinting noise > passes black with small noise 0ms
 ✓ tests/unit/export.test.ts > checking a burned box tolerates anti-fingerprinting noise > fails if any pixel is paper-white 0ms
 ✓ tests/unit/export.test.ts > checking a burned box tolerates anti-fingerprinting noise > fails grey text left visible 0ms
 ✓ tests/unit/export.test.ts > checking a burned box tolerates anti-fingerprinting noise > fails a see-through fill 0ms
 ✓ tests/unit/leaveGuard.test.ts > leave warning stays quiet only while a mail app opens > is quiet for one second after a mailto click, then warns again 3ms
 ✓ tests/unit/viewerReducer.test.ts > viewer reducer > starts on the first page at fit width 2ms
 ✓ tests/unit/viewerReducer.test.ts > viewer reducer > does not go before the first or after the last page 0ms
 ✓ tests/unit/viewerReducer.test.ts > viewer reducer > steps zoom through fixed levels and clamps at the ends 2ms
 ✓ tests/unit/viewerReducer.test.ts > viewer reducer > a new document resets page and zoom 1ms
 ✓ tests/unit/dedupe.test.ts > withoutDuplicates > drops a finding sitting on an existing one, keeps new ones 2ms
 ✓ tests/unit/dedupe.test.ts > withoutDuplicates > drops repeats within the new batch too 0ms
 ✓ tests/unit/barcodeScan.test.ts > QR and barcode scan over all pages > is done only when every page was checked 2ms
 ✓ tests/unit/barcodeScan.test.ts > QR and barcode scan over all pages > is partial, naming the pages, when some pages fail 0ms
 ✓ tests/unit/barcodeScan.test.ts > QR and barcode scan over all pages > is an error when no page could be checked, even if nothing was found 0ms
 ✓ tests/unit/barcodeScan.test.ts > QR and barcode scan over all pages > returns nothing once cancelled 0ms

 Test Files  20 passed (20)
      Tests  225 passed (225)
   Start at  20:14:38
   Duration  1.99s (tests 50%, import 30%, transform 18%, worker 2%)

    Isolate  20 workers spawned · ~91ms startup each (spawn + environment, per file)
             at least ~515ms faster with isolate: false — reuses workers across files instead of one per file
```

## `test-output/e2e.txt`

```

Running 95 tests using 2 workers

  ✓   2 [desktop] › tests/e2e/a11y.spec.ts:10:1 › start screen (1.3s)
  ✓   3 [desktop] › tests/e2e/a11y.spec.ts:27:1 › privacy page (1.2s)
  ✓   4 [desktop] › tests/e2e/barcodes.spec.ts:26:1 › finds QR codes, barcodes and photos, and the export leaves no readable code (2.8s)
  ✓   5 [desktop] › tests/e2e/barcodes.spec.ts:81:1 › the original fixture really has readable codes (so the test above means something) (332ms)
  ✓   1 [desktop] › tests/e2e/a11y.spec.ts:15:1 › editor with suggestions, export dialog and finished screen (5.8s)
  ✓   6 [desktop] › tests/e2e/detection.spec.ts:5:1 › finds fake identifiers and shows them for review, without redacting anything yet (1.3s)
  ✓   7 [desktop] › tests/e2e/detection.spec.ts:21:1 › accept one, reject one, restore it, and undo an accept (1.5s)
  ✓   8 [desktop] › tests/e2e/detection.spec.ts:44:1 › redact all creates boxes for every pending suggestion in one undo step (1.4s)
  ✓   9 [desktop] › tests/e2e/detection.spec.ts:55:1 › deleting a box made from a suggestion returns it to the review list (1.6s)
  ✓  10 [desktop] › tests/e2e/detection.spec.ts:64:1 › accepted box lands on the identifier as rendered by PDF.js (1.3s)
  ✓  11 [desktop] › tests/e2e/detection.spec.ts:93:1 › scanned PDF: clear message and no false comfort (1.2s)
  ✓  13 [desktop] › tests/e2e/detection.spec.ts:107:1 › split and wrapped identifiers are found (1.2s)
  ✓  12 [desktop] › tests/e2e/detection.spec.ts:101:1 › text PDF with nothing found: says so, and asks the user to check (1.8s)
  ✓  14 [desktop] › tests/e2e/detection.spec.ts:115:1 › tapping a dashed suggestion on the page redacts it (1.3s)
  ✓  15 [desktop] › tests/e2e/editing.spec.ts:29:1 › turning a page changes its shape, keeps boxes on the content, and undo turns it back (1.6s)
  ✓  16 [desktop] › tests/e2e/editing.spec.ts:52:1 › a turned page exports turned (1.6s)
  ✓  17 [desktop] › tests/e2e/editing.spec.ts:64:1 › removed pages are left out of the export, and the last page cannot be removed (3.4s)
  ✓  18 [desktop] › tests/e2e/editing.spec.ts:91:1 › black out page covers the whole page in the export (2.5s)
  ✓  20 [desktop] › tests/e2e/editing.spec.ts:149:1 › thumbnails jump to a page and show removed pages (1.8s)
  ✓  19 [desktop] › tests/e2e/editing.spec.ts:105:1 › a selected box can be moved, resized and nudged with the keyboard, each as one undo step (2.1s)
  ✓  21 [desktop] › tests/e2e/export.spec.ts:31:1 › fake payslip: redacted values are gone from every layer of the file (2.3s)
  ✓  22 [desktop] › tests/e2e/export.spec.ts:86:1 › metadata, XMP and attachments are not carried over (2.5s)
  ✓  23 [desktop] › tests/e2e/export.spec.ts:104:1 › annotations, hidden notes and JavaScript are removed (1.6s)
  ✓  24 [desktop] › tests/e2e/export.spec.ts:117:1 › form fields: values are visible in the editor, redactable, and flattened to pixels (1.7s)
  ✓  26 [desktop] › tests/e2e/export.spec.ts:159:1 › rotated page: the red marker lands in the same displayed spot in the output (2.4s)
  ✓  25 [desktop] › tests/e2e/export.spec.ts:138:1 › page count, sizes and orientation are preserved (rotated and mixed sizes) (4.0s)
  ✓  27 [desktop] › tests/e2e/export.spec.ts:181:1 › a box drawn on a rotated page is burned at the right place (2.1s)
  ✓  28 [desktop] › tests/e2e/export.spec.ts:207:1 › high resolution produces a larger, sharper file (2.1s)
  ✓  29 [desktop] › tests/e2e/export.spec.ts:221:1 › export can be cancelled, and no file is offered (1.7s)
  ✓  31 [desktop] › tests/e2e/export.spec.ts:242:1 › export makes no network requests beyond our own static files (1.6s)
  ✓  32 [desktop] › tests/e2e/ocr.spec.ts:7:1 › mixed page: reads the image by itself and finds the PAN, name and DOB inside it (2.1s)
  ✓  33 [desktop] › tests/e2e/ocr.spec.ts:31:1 › scanned payslip: OCR runs by itself and finds identifiers on a page with no text layer (3.0s)
  ✓  34 [desktop] › tests/e2e/ocr.spec.ts:44:1 › photocopied ID card with bilingual labels: OCR finds the PAN, name and date of birth (3.0s)
  ✓  35 [desktop] › tests/e2e/ocr.spec.ts:55:1 › "Missed something?" scans deeper without listing anything twice and keeps decisions (3.3s)
  ✓  36 [desktop] › tests/e2e/polish.spec.ts:5:1 › privacy page opens from the footer link and closes with Escape (554ms)
  ✓  30 [desktop] › tests/e2e/export.spec.ts:233:1 › 100-page export completes and keeps every page (15.8s)
  ✓  37 [desktop] › tests/e2e/polish.spec.ts:14:1 › keyboard only: add a box, move and resize it with arrow keys (1.3s)
  ✓  38 [desktop] › tests/e2e/polish.spec.ts:27:1 › "What did we miss?" opens an email that contains nothing from the document (1.3s)
  ✓  40 [desktop] › tests/e2e/polish.spec.ts:70:1 › closing with unsaved boxes asks first, and the logo does too (1.5s)
  ✓  39 [desktop] › tests/e2e/polish.spec.ts:37:1 › remember my boxes: off by default; when on, the same file offers to restore; forget clears it (3.9s)
  ✓  41 [desktop] › tests/e2e/polish.spec.ts:94:1 › next finding jumps to it and highlights it (2.2s)
  ✓  42 [desktop] › tests/e2e/polish.spec.ts:107:1 › with no work yet, the logo goes straight to the home page (1.2s)
  ✓  44 [desktop] › tests/e2e/privacy.spec.ts:34:1 › the Content Security Policy blocks connections to other servers (278ms)
  ✓  43 [desktop] › tests/e2e/privacy.spec.ts:11:1 › viewing a PDF with sensitive data makes no third-party or upload requests (1.4s)
  ✓  45 [desktop] › tests/e2e/privacy.spec.ts:47:1 › the app keeps working offline once loaded (1.7s)
  ✓  46 [desktop] › tests/e2e/privacy.spec.ts:64:1 › nothing about the document is stored in the browser (1.2s)
  ✓  47 [desktop] › tests/e2e/privacy.spec.ts:76:1 › works offline even if the connection drops before the first file is opened (2.4s)
  ✓  48 [desktop] › tests/e2e/privacy.spec.ts:92:1 › on a computer, reading scans works even if the connection drops before the first file (3.1s)
  ✓  50 [desktop] › tests/e2e/privacy.spec.ts:152:1 › React sets style values in a way the security policy allows (the export bar really moves) (196ms)
  ✓  49 [desktop] › tests/e2e/privacy.spec.ts:106:1 › a whole journey sends nothing anywhere, and breaks no security rule (1.7s)
  ✓  51 [desktop] › tests/e2e/redaction.spec.ts:21:1 › drawing a box with the mouse stores page fractions (2.0s)
  ✓  52 [desktop] › tests/e2e/redaction.spec.ts:27:1 › dragging up and to the left also works (1.6s)
  ✓  53 [desktop] › tests/e2e/redaction.spec.ts:32:1 › a tiny accidental drag does not create a box (1.6s)
  ✓  54 [desktop] › tests/e2e/redaction.spec.ts:37:1 › boxes stay on the same spot of the page at every zoom level (2.3s)
  ✓  55 [desktop] › tests/e2e/redaction.spec.ts:48:1 › boxes stay aligned when the window is resized (1.7s)
  ✓  56 [desktop] › tests/e2e/redaction.spec.ts:57:1 › undo, redo, clear page and clear all (2.6s)
  ✓  57 [desktop] › tests/e2e/redaction.spec.ts:93:1 › select a box and delete it with the button or the keyboard (2.1s)
  ✓  58 [desktop] › tests/e2e/redaction.spec.ts:105:1 › with drawing off, dragging does not create boxes (1.6s)
  ✓  59 [desktop] › tests/e2e/review-fixes.spec.ts:9:1 › export says what the new file loses and lets you rename it (1.6s)
  ✓  60 [desktop] › tests/e2e/review-fixes.spec.ts:29:1 › dialogs keep keyboard focus inside, close on Escape and hand focus back (1.5s)
  ✓  61 [desktop] › tests/e2e/review-fixes.spec.ts:44:1 › the Review count says what it counts (1.2s)
  ✓  63 [desktop] › tests/e2e/review-fixes.spec.ts:89:1 › a browser that blocks canvas read-back gets a clear reason, and no file (1.5s)
  ✓  62 [desktop] › tests/e2e/review-fixes.spec.ts:83:1 › export works in browsers that add noise to canvas read-back (Safari 26, Brave) (2.1s)
  ✓  65 [desktop] › tests/e2e/rotation.spec.ts:28:3 › page 1: our rotation maths matches PDF.js rendering (1.4s)
  ✓  64 [desktop] › tests/e2e/review-fixes.spec.ts:96:1 › an export too big for the device stops cleanly with advice, and makes no file (1.8s)
  ✓  66 [desktop] › tests/e2e/rotation.spec.ts:28:3 › page 2: our rotation maths matches PDF.js rendering (1.4s)
  ✓  67 [desktop] › tests/e2e/rotation.spec.ts:28:3 › page 3: our rotation maths matches PDF.js rendering (1.5s)
  ✓  68 [desktop] › tests/e2e/rotation.spec.ts:28:3 › page 4: our rotation maths matches PDF.js rendering (1.6s)
  ✓  69 [desktop] › tests/e2e/rotation.spec.ts:43:1 › a box drawn on a 90 degree page is stored in unrotated coordinates (1.7s)
  ✓  71 [desktop] › tests/e2e/security.spec.ts:11:1 › hidden text (white, under a box, invisible, off-page, tiny, orphaned, in metadata) never reaches the export (1.5s)
  ✓  70 [desktop] › tests/e2e/rotation.spec.ts:56:1 › a box over the red bar on every rotated page covers red pixels (2.3s)
  ✓  72 [desktop] › tests/e2e/security.spec.ts:35:1 › a file name that contains an identifier is not reused for the download (1.5s)
  ✓  73 [desktop] › tests/e2e/security.spec.ts:49:1 › a hostile file name is shown as plain text, never run as code (1.3s)
  ✓  75 [desktop] › tests/e2e/share.spec.ts:63:1 › Send it belongs to the finished screen only (1.6s)
  ✓  74 [desktop] › tests/e2e/share.spec.ts:27:1 › WhatsApp and Gmail save the redacted file, open the app and say where to attach it (2.6s)
  ✓  76 [desktop] › tests/e2e/viewer.spec.ts:5:1 › opens a multi-page PDF and navigates between pages (1.5s)
  ✓  77 [desktop] › tests/e2e/viewer.spec.ts:20:1 › the rendered canvas actually contains the page drawing (1.4s)
  ✓  78 [desktop] › tests/e2e/viewer.spec.ts:32:1 › respects page rotation (1.6s)
  ✓  79 [desktop] › tests/e2e/viewer.spec.ts:43:1 › zoom changes page size proportionally and fit resets it (1.5s)
  ✓  80 [desktop] › tests/e2e/viewer.spec.ts:56:1 › pages resize with the window (1.3s)
  ✓  82 [desktop] › tests/e2e/viewer.spec.ts:80:5 › errors are clear › 14-not-a-pdf.pdf (510ms)
  ✓  81 [desktop] › tests/e2e/viewer.spec.ts:64:1 › mixed page sizes all render (1.8s)
  ✓  83 [desktop] › tests/e2e/viewer.spec.ts:80:5 › errors are clear › 15-corrupt.pdf (620ms)
  ✓  84 [desktop] › tests/e2e/viewer.spec.ts:80:5 › errors are clear › 16-empty.pdf (520ms)
  ✓  85 [desktop] › tests/e2e/viewer.spec.ts:80:5 › errors are clear › 13-too-many-pages-101.pdf (720ms)
  ✓  87 [desktop] › tests/e2e/viewer.spec.ts:98:1 › closing returns to the start screen (1.4s)
  ✓  86 [desktop] › tests/e2e/viewer.spec.ts:87:1 › password-protected PDF: wrong then right password (1.9s)
  ✓  89 [mobile] › tests/e2e/mobile.spec.ts:15:1 › no horizontal scrolling on the start screen (333ms)
  ✓  88 [mobile] › tests/e2e/mobile.spec.ts:5:1 › on a phone, pages fit the screen width and navigation works (1.6s)
  ✓  90 [mobile] › tests/e2e/mobile.spec.ts:21:1 › drawing a box with a finger (real touch events) (1.6s)
  ✓  91 [mobile] › tests/e2e/mobile.spec.ts:49:1 › in scroll mode a finger drag scrolls instead of drawing (1.8s)
  ✓  92 [mobile] › tests/e2e/mobile.spec.ts:66:1 › findings open as a bottom sheet on phones (1.3s)
  ✓  93 [mobile] › tests/e2e/mobile.spec.ts:77:1 › on a phone, Share hands the redacted PDF to the phone share menu (1.8s)
  ✓  94 [mobile] › tests/e2e/mobile.spec.ts:104:1 › on a phone, a first scan opened offline says why it can’t be read, and boxing still works (2.5s)
  ✓  95 [mobile] › tests/e2e/mobile.spec.ts:121:1 › on a phone, the start screen, editor and review sheet pass the accessibility scan (incl. touch target size) (3.5s)

  95 passed (1.6m)
```
