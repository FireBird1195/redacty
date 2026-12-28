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
   - Plain `http://` answers 200 instead of redirecting, which only tools like `curl` see. Browsers go to `https://` before loading anything, first visit included, because all of `.dev` is on the HSTS preload list (https://www.registry.google/domains/dev/). Checked 27 Dec 2026: a fresh Chromium switched by itself, and `.dev` is on Chrome's and Firefox's lists; Safari not tested. A redirect script was left out on purpose: it would add server code. A move to a domain outside `.dev` needs Cloudflare's "Always Use HTTPS" turned on.
2. Export a 50 to 100 page scanned PDF on a low-memory Android phone and on an iPhone.
3. Desktop Safari: export, then Email, and confirm both the download and the mail app open.
4. A short VoiceOver or NVDA pass through open, review, export, download.
5. The five usability sessions in `docs/usability-test-plan.md`.


## Phone redesign (11 Dec 2026)

Maker's feedback after using the live site on a phone (inspired by how Adobe Scan handles pages, not copied).

- Phones are always ready to draw. No Select / Draw switch, no first-time hint, no long press. One finger: a swipe up or down scrolls the pages, a drag that starts sideways draws a box (CSS `touch-action: pan-y` on the page layer), a tap on a box selects it, a tap on the page lets go.
- Bottom bar: Undo (first, bottom left), Review, Export. The Pages button and the top prev/next buttons are gone on phones; a page pill at the top right shows "2 / 5" and jumps to a page by number.
- Tool strip sits just above the bottom bar: Add box and Clear all first, then Rotate left, Rotate right, Black out page, Clear page, Remove page (desktop toolbar has the same order).
- The finished file saves itself once all 6 checks pass ("Download again" stays). On phones the preview is a sideways swipe row of pages.
- Review sheet closes with a tick; Contact me is a mail icon in the header; header and footer logos now match.
- A small cookie note on the home page says there's no cookie banner because there are no cookies. Closing it is remembered in memory only.
- Fix found on the way: the current-page tracker never started watching pages on first load (it ran before the pages existed), so scrolling didn't update the page number until something else re-rendered. It now starts once the pages are laid out.
- Tests: new browser tests for the sideways draw, swipe to scroll, tap to select and let go, the page pill (jump and follow scroll), the bottom bar order, the swipeable preview and auto-save, and the cookie note (shows on scroll, sets no cookie, stores nothing).

### Phone redesign, part 2 (11 Dec 2026)

- Top bar on phones: Undo and Redo top left; Review and Export (download icon) top right. The bottom bar is gone; the tools sit at the bottom, by the thumb.
- Page picker above the tools ("Page 2 of 5", arrows either side). Tapping it slides up a "Go to page" box, the pages in a row, and the one Remove page / Put back button. Clear page and Remove page left the phone tool strip, so it has one remove choice (Clear all).
- Review on phones goes one suggestion at a time: the page scrolls to it and outlines it, a card says what it is with "Keep visible" and "Black it out", and the card swipes to the next. "Redact all" and the full list are still one tap away.
- Finished screen on phones: one compact row (back, "Ready to share", a 6/6 shield that opens the report full screen, a share icon, a download icon); the pages scroll down. Send it is now one share icon everywhere: the phone's own share menu, or on computers a small menu of WhatsApp, Gmail, Email.
- Cookie note: closes with a tap anywhere and has a full-width button. It stays closed after a refresh using `sessionStorage` (this tab only, cleared when the tab closes, never sent); a new tab shows it again. Nothing is kept on the device. The privacy page and policy say so, and the test checks localStorage stays empty and there are no cookies.
- Footer: mail and LinkedIn icons only. Tab icon now matches the logo (Red + the dashed black bar), with PNG and Apple touch icons.
- Pinch to zoom on phones: two fingers zoom the pages (not the whole site) and never draw a box. A zoom control sits top right: − , the current size (tap for Fit width, 150%, 200%, 300%), +.
- Cookie note: back to the earlier wording ("…once the tab is gone. That would need a cookie."). Closing it is remembered in `sessionStorage` for this tab only, so a refresh doesn't bring it back; localStorage stays empty and nothing outlives the tab.
- Names without a label: a bundled list of common Indian first names and surnames (all regions and communities, common spelling variants) lets the scan suggest names anywhere on a page, such as "Rohan Suresh Mehta", "R. Venkatesh", "K S Ramesh" or "Gurpreet Kaur". It needs at least one known first name, words on one line, and skips places and businesses ("Gandhi Nagar", "Kiran Kumar Motors"). It's a list, not a model, so unusual names or spellings are still only found next to a label. The suggestion says "Common Indian name". New unit tests cover it; no new hits on any existing fixture or sample.

## Detection plan (11 Dec 2026)

Six ideas from the outside review, checked one by one.

1. Number checks (Verhoeff for Aadhaar, Luhn for cards, strict PAN, numbers split across lines): already in place, no change.
2. Values after labels (Name:, A/c No, DOB, पिता का नाम): already in place. Added PF/EPF No, ESIC No, PPO, ration card, student ID, enrolment, nominee, husband's name and S/O D/O W/O C/O.
3. Form fields: Aadhaar Virtual ID (16 digits), the labels above, and addresses written in a sentence ("residing at … 411038"). Driving licence numbers now win over a card-number match on the same digits (before, the "MH" prefix could be left visible).
4. Big name-spotting model (NER): skipped. Small ones are 60 MB or more, slow on phones, and are trained mostly on Western text, so they miss Indian names. A tiny character-level name model is being built instead (see below).
5. Scans: tilted pages are straightened before OCR (`src/ocr/deskew.ts`: tries -10° to 10°, keeps the angle where the dark pixels line up into the sharpest rows; under 0.5° is left alone). Word boxes are mapped back onto the tilted page. New fixture `24-tilted-scan.pdf` (the scanned payslip turned 4°): without straightening the PAN, email and card are not found; with it, all three are, and the boxes land on them. Hindi OCR skipped for now: every rule matches Latin letters and digits, so Hindi text would add about 10 MB to the download without adding finds.
6. Scorecard: `npm run score` builds 60 fake Indian documents (payslips, bank statements, rent agreements, offer letters, KYC forms) from a fixed seed, with 408 planted details and look-alike decoys, and reports recall and precision per document type. The numbers are saved in `tests/scorecard/baseline.json`; the unit tests fail if either drops. Today: 100% recall and 100% precision. This measures known patterns on generated text, not accuracy on real documents.

### Small fixes (11 Dec 2026)

- Clicking text or the logo with the browser's caret browsing on (F7) left a blinking cursor in it. The page now hides the cursor everywhere except where you can type (`caret-color`). Caret browsing still moves through the text; the cursor just isn't drawn.
- Home tagline: "Free · No sign-up · Nothing stored".

## Photos (11 Dec 2026)

- JPG, PNG, WebP and HEIC photos open like PDFs. They're checked by their first bytes, not the file name. Each one is decoded by the browser, turned upright from its EXIF orientation, redrawn on a canvas (capped at 3508 px, A4 at 300 dpi) and saved as JPEG into a new PDF, one page each. Redrawing drops the EXIF block: GPS, camera, date.
- HEIC: Safari decodes it natively. Other browsers lazy-load libheif (LGPL-3.0, about 2 MB, about 730 KB gzipped) from this site, only when a HEIC file is opened. It's listed in Credits.
- Several photos at once become one PDF in the order picked. A PDF mixed with photos gets a clear message. Paste and drag-and-drop work the same way.
- The scan pass then runs as on any scanned page.
- New fixtures (made by `scripts/make-photo-fixtures.py`, fake data):
  - a sideways JPG with EXIF orientation 6, a fake GPS position and a fake camera name;
  - a HEIC;
  - a PNG.
- New browser tests check that:
  - the page comes out upright and the PAN, name and DOB are found;
  - the exported file has no "FAKECAM" and no "Exif";
  - HEIC works in Chrome, and every request stays on this site;
  - two photos give two pages;
  - a PDF plus a photo is refused.

## Word files (11 Dec 2026)

- .docx files open as well: sniffed as a zip file whose name ends in .docx. Old .doc files get a clear message.
- Layout is done by docx-preview (Apache-2.0) inside a shadow root that sits hidden off screen. The site's security policy blocks inline styles, so its element builder is swapped for one that sets styles through the CSS object model (allowed) and gathers its `<style>` text into one constructed stylesheet for the shadow root. The CSP was not loosened.
- Fonts embedded in the file are not loaded: CSP allows fonts from this site only. Office fonts that aren't installed (Calibri, Cambria and others) fall back to look-alikes of the same family (Carlito/Arial, Caladea/Times) through `local()` font rules. The device's own fonts are used; nothing is fetched.
- Each laid-out page is copied into a PDF page:
  - every word is real PDF text, placed at the browser's position and size in the nearest standard PDF font (Helvetica, Times or Courier, bold and italic);
  - cell backgrounds, table lines and underlines are drawn under the text, and pictures are copied in;
  - words the standard fonts can't write (Hindi and other scripts) are drawn by the browser as small pictures, so they look right.
- Word decides where pages end while you type, and the file doesn't always say. A section taller than the paper is split between lines, and the page margins are kept on every page.
- Comments, tracked changes and hidden text are not rendered, so they never reach the PDF. Neither do the file's author or dates.
- New fixture `28-word-letter.docx` (fake data, made by `scripts/make-docx-fixture.py`): text, bold, a table, a Hindi label, a picture, a page break, and a long section with a detail on its last line.
- New browser tests check that:
  - the PAN, email, account number, IFSC, card and Aadhaar are found as text, and the decoy card number isn't;
  - the last line lands on page 4 to 6;
  - the export works and every request stays on this site;
  - no stylesheet is left on the app and there are no CSP errors;
  - a broken .docx gets a clear message.

### Upload box (11 Dec 2026)

- The box now says "Drop a file" ("Pick a file" on phones), the button says "Choose file", and the accepted formats are listed under it. "Stays on your device" moved onto a folder tab at the top of the manila case file.
- A Buy Me a Coffee cup icon is ready for the top bar, matching the LinkedIn and mail icons. It's hidden until `BRAND.coffee` has a link.

## Tiny name model (11 Dec 2026)

Approved: a small character-level name model on the device, beside the name list, trained only on public lists.

- Model: logistic regression over the 2 to 5 letter pieces of one word, hashed into 32,768 buckets and stored as signed bytes. That's 32 KB of weights (about 46 KB as text in the bundle). It runs in the browser, needs no download, and learns nothing from your files. The parity test checks the browser code gives the same scores as Python.
- Training data (`scripts/name-model/train.py`, which downloads them from npm and PyPI):
  - Names: npm `indian-names` (ISC), single words only; the Census 2011 surnames in PyPI `outkast` (MIT), only published where 100+ people share them; the site's own list.
  - Not names: npm `popular-english-words` (top 50,000, ISC); city, town, district and post-office names from `india-cities-towns`, `indian-cities-database` and `india-pincode` (MIT/ISC).
  - 15% of every list was held out from training.
- On held-out words, at the 0.9 cut-off: 43% of unseen names pass, 4.6% of non-names do (7.7% of place words, about 5% of English words). A single word is hard: Indian names and Indian place names sound alike, and the public name list is noisy. Training with 8 times the buckets, with shorter pieces, or with fewer place words didn't help (tried; numbers within a few points).
- So it's never used alone:
  - Next to a name on the list, a word scoring 0.9 or more counts ("Arjun Chellamuthu", "Bhumika Sharma").
  - A name with no listed word needs every word at 0.98 or more.
  - These suggestions say "Looks like an Indian name" (listed ones say "Common Indian name").
- Measured:
  - Scorecard: new "minutes" documents plant 4 names each (48 in all) with no label, none fully on the list, among place and company names. Found: 0% before, 40% after. Precision stays 100%, and every other document type stays at 100%.
  - By shape, using held-out words: known first name + new surname 43% found; new first name + known surname 48%; both new 10%.
  - False alarms: pairs of held-out place words, 3 in 3,000 flagged; pairs of English words, 3 in 3,000; no new hits on any test fixture or sample.
- Not done (as agreed): the distilled context tagger. If this model earns its keep, that's next.

## Indian address data (11 Dec 2026)

Approved: bundle India Post's PIN code list so addresses are found without an "Address" label.

- Data (`scripts/address-data/build.py` downloads it from npm and writes `src/detect/pinData.ts`):
  - India Post's All India Pincode Directory (data.gov.in, Government Open Data Licence - India), via npm `india-pincode` 2.5.9 (MIT): all 19,586 PIN codes, the 745 districts and 36 states they serve, and about 24,650 head and sub post office names. The 140,000 branch (village) office names are left out; they would make it several times bigger.
  - Towns and cities with their states from `india-cities-towns` (MIT) and `indian-cities-database` (ISC), plus old and everyday names (Bangalore, Bombay, Gurgaon, Calcutta, Madras, Trivandrum, Cochin and a few more).
  - Size: 481 KB as text, 158 KB gzipped. It sits in the detection chunk, which already downloads in the background after the start screen shows, and is decoded the first time a six-digit number turns up (about 35 ms).
- New rule (`src/detect/addresses.ts`): a six-digit number is an address only if
  - India Post lists it (about 2% of random six-digit numbers are real PIN codes), and
  - it isn't an amount, part of a longer number or phone number, or labelled as something else ("Order no", "Invoice", "Rs"), and
  - its own town, district, post office or state is written next to it ("PIN code matches the town"), or, without the town, capitalised address words, a house number and a comma are ("Real PIN code in an address").
  - Lines above are taken in while they read like address lines. A name, a heading, a greeting or a label ends the block. In a two-column layout only its own column is taken.
- Labelled PIN codes say "Real PIN code" when India Post lists them. Unlisted ones are still flagged next to their label (new codes, OCR misreads).
- Names: a name the model guessed that is exactly a place name in the list is dropped ("Rani Bagh", "Haji Ali"). Of 7,266 two- and three-word place names, 42 were flagged as names before and 8 after; the 8 are fully on the name list ("Tara Devi", "Krishna Puri") and stay, since they are people's names too. 40,000 random name pairs: none are place names.
- Measured:
  - Scorecard: new "letter" documents (courier notes) with an unlabelled address as a block, on one line, or without the town, plus an order number and a batch number that are real PIN codes. Letter documents 67% found before, 100% after (addresses 0 of 12 to 12 of 12). Precision stays 100%; overall recall 93.6% to 94.1%.
  - False alarms: 5,000 lines of random common English words with a real PIN code in each: 0 flagged. The same in Title Case with commas and small numbers mixed in (built to trip it): 95 of 5,000 (1.9%).
- New fixture `29-courier-note.pdf` and browser test: the three lines are one suggestion, accepting it makes three boxes, the two decoy numbers are left alone.
- Privacy page now says addresses ending in a real PIN code are suggested, and that an address with no label or PIN code can be missed. Credits list the directory.

## UI audit (12 Dec 2026)

Approved list, all done:

- Headings balance their lines and paragraphs avoid a lone last word ("…the whole / thing.").
- The PASSED stamp keeps its place but now sits outside the receipt's torn-edge clip, so its edges aren't cut off. Receipt lines shortened to fit a phone.
- "Stays on your device" laptop redrawn: a smaller page inside a centred ring, with room between them. The Redacty card shows the same route as the other card, stopped before the crossed-out cloud.
- Copy no longer assumes a PDF: hero ("Hide your private details before you share"), step 1 ("Open your file", plain page drawing), "Most online tools", one "Which files can I open?" FAQ, editor ("Open file", "Close this file"), privacy wording, page title and description. The export screen says "You'll get a PDF back, not a photo / Word file" when that's what was opened.
- The editor uses its phone layout below 1024px, so a tablet held upright gets the bottom toolbar instead of a cramped desktop one. On phones the box count is a badge on the save button instead of being cut off at the end of the bottom bar.

## Drag and tap hint (12 Dec 2026, revised 13 Dec)

Testers didn't find drag-to-draw and used "Add box" instead. Now a short demo plays over page 1 when a file opens:

1. A pointer (a finger on touch screens) drags across the lower part of the visible page, drawing a dashed box that turns black: "Drag across anything to cover it" ("Drag sideways" on phones, where an up-down swipe scrolls).
2. It then moves to the first yellow suggestion on screen and taps it twice, with a ripple: "Or click a yellow box to black it out" ("tap" on phones).

Both captions sit in the same lower spot, so they don't cover rows of yellow boxes at the top. Nothing on the page changes; the shapes are ghosts. A touch, click or key press ends it, and that click still does what it normally does. Scrolling does not end it.

Why it sometimes didn't show (fixed 13 Dec): it played only once per visit, so a second file showed nothing; it waited for the scan to finish; and the first scroll-wheel tick ended it. It now shows for every file until the person has drawn a box or accepted a suggestion once (remembered in memory only, nothing stored), and it starts when the scan finishes or after 2.5 seconds, whichever comes first. With reduced motion on, only the captions show. Browser test: drag caption first and in the lower half, then the yellow-box caption; clicking a suggestion ends it and redacts as usual; a second file after that shows no hint.

## QR code and barcode reading (13 Dec 2026)

People saw codes found on one file and missed on another. We measured why with a made-up test set (no real documents): 351 A4 pages holding 432 codes of 9 kinds (QR short, vCard and long 900-digit QR, Code 128, Code 39, EAN-13, PDF417, Data Matrix, Aztec), under 13 conditions: clean at several sizes, blurred, tilted 15 to 45 degrees, a simulated phone photo, faint print, heavy JPEG, and four codes on one page.

Readers compared on the same pages (Node and OpenCV, page images at the app's old 144 DPI):

| Reader | All codes found | QR only | Notes |
|---|---|---|---|
| zxing-wasm (what we use) | 75% | 83% | Best single reader; no wrong reads |
| zbar (zbar-wasm) | 43% | 54% | Reads no Data Matrix, Aztec or PDF417 |
| jsQR | QR only | 55% | Slowest; one wrong read |
| OpenCV WeChat QR (neural network) | QR only | 65% | Fails on small QR codes on a full page |
| OpenCV QR (Aruco) | QR only | 48% | |
| zxing-wasm, other binarizer or denoise | 63% / 75% | | No gain |

No other reader beat zxing-wasm, and adding WeChat to it found 2 more QR codes out of 141, at the cost of its 1 MB models plus a browser build of OpenCV (several MB). The misses came from two things: codes whose smallest square or bar was under about 1.5 pixels at 144 DPI, and bar codes tilted between quarter turns, which zxing reads only at 0, 90, 180 and 270 degrees.

Change: each page is now read at about 288 DPI (capped at 4096 pixels a side), again at half that, and twice more turned by 30 and 60 degrees for bar codes and PDF417 only. Reads of the same code, or of mostly the same spot, are merged, earlier reads first, so a garbled tilted read can't add a second suggestion. zxing-wasm went from 3.1.8 to 3.1.9.

Measured in Chrome on the same 432 codes, stored as 288 DPI PDFs and read by the app's own page reader (old and new code side by side):

| | Before | After |
|---|---|---|
| All codes | 304 (70%) | 373 (86%) |
| QR codes | 79% | 89% |
| Other 2D codes | 61% | 80% |
| Bar codes | 71% | 90% |
| Wrong contents shown | 2 | 0 |
| Time per page (desktop) | about 0.2 s | about 0.65 s |

Still missed: heavy blur (7%), and phone photos where the code is tiny (30%). Chrome's built-in BarcodeDetector (Android, macOS and ChromeOS only; not iPhone, Windows or Firefox) could be tried as an extra pass on those devices; it can't be tested here. Unit tests cover the merge; the browser tests still find every code in the fixtures.

## One suggestion per detail (13 Dec 2026)

On an account statement with a coloured panel behind its text, the same details got two or three overlapping yellow boxes, labels like "REGISTERED EMAIL" were suggested as names, "NOT REGISTERED" was suggested, and the panel itself was suggested as a photo. Rebuilt with fake data as fixture 30-demat-summary.pdf. Causes and fixes:

- The image reader read the panel, including the page's own text drawn over it. Now, before reading pictures on a page with real text, the page's own text is painted out, so only what is inside the picture is read. A picture with page text over it (a panel, a letterhead) is a background: it isn't read automatically or suggested as a photo, unless it covers nearly the whole page (a scanned form typed onto).
- Duplicates were only caught when the new box sat mostly on the old one, so a bigger box from the image reader got through. Now two findings are the same when their boxes cover more than half of the smaller one, and the final list keeps one per spot (page text first, then QR codes, then the image reader).
- Empty-field words (NOT REGISTERED, NA, N/A, NIL, None, Not available and similar) are never suggested.
- "Sole holder", "First holder", "Joint holder" and "Account holder" now count as name labels.
- The tick boxes are gone (each row has its own Redact button, and each section has "Redact these"). Same-text details are still listed and decided one place at a time: tapping a yellow box blacks out only that box. Grouping the same name into one row, and redacting every place with one tap, was tried and taken back the same day at the owner's request: nothing should be blacked out that the person didn't tap.

Tests: unit tests for the merge, empty fields and holder labels; a browser test checks that tapping one of two identical QR codes redacts only that one; a browser test on the fixture checks six details, six outlines, no labels, no "NOT REGISTERED", no photo suggestion and nothing read from the panel.

## Window scrolled past the editor (13 Dec 2026)

After scrolling to the end of a file, the whole window could keep scrolling and show an empty area below the editor. The review list's hidden screen-reader labels are positioned elements; the list's scroll area wasn't a positioning container, so labels far down the list stretched the window itself (by 168 px on a test file with a few suggestions, more on long lists). The review column, the page strip and the finished screen's side column are now positioning containers, so their contents stay inside them. Browser test: on a file with suggestions, and on the finished screen, the window is no taller than the screen and wheel scrolling never moves it (the test fails without the fix: 65 px of overflow at 1440×800).

Follow-up, same day: a screen recording still showed the window drifting, but on a version of the site from before the fix (its review list still had the grouped rows removed earlier that day), so the browser was likely showing a cached copy. Rather than rely on finding every element that could stick out, the window is now locked while a file is open: the page gets `overflow: hidden` and `overscroll-behavior: none`, and the app's frame clips anything that sticks out (`overflow: clip`), so a scroll that runs past the end of the pages or the list stops there. Closing the file unlocks it. Checked on 4 files (including the 100-page one) at 1912×900, 1440×800, 1280×700, 1024×700 and 390×844: no overflow, and 40 hard wheel turns over the pages and the list plus End and Page Down never move the window. Browser tests: a box placed 6,000 px down inside the editor no longer moves the window (without the lock it adds 5,210 px of scroll), and closing the file gives the home page its scrolling back.

## Image reader (OCR) comparison (13 Dec 2026)

Made-up test set: 90 images (ID-style cards on patterned colour, bank-style statements, letters) under 5 conditions (clean 300 DPI, half resolution, about a third, simulated phone photo, photocopy), holding 660 values: names, father's names, dates of birth, PAN, Aadhaar, mobile, email, account number, IFSC, PIN. Each engine read the images as the app prepares them (small images doubled). Scored two ways: is the value in the text read, and would the app's own rules suggest it. Aadhaar is left out of the second score, because the test numbers don't pass the Aadhaar checksum and the app rightly ignores them.

Values the app would suggest (after the rule fixes below):

| Engine | All | Photocopy | Stray suggestions | Size | Time per image (server CPU) |
|---|---|---|---|---|---|
| Tesseract, as used now | 88% | 59% | 16 | about 7 MB | 0.47 s |
| PaddleOCR v5 mobile, cut to Latin letters | 94% | 90% | 4 | 12.4 MB + runtime | 0.58 s |
| docTR mobile (db_mobilenet_v3_large + crnn_mobilenet_v3_small) | 95% | 90% | 2 | 24 MB + runtime | 0.20 s |
| docTR mobile, 8-bit | 88% | 86% | 2 | 10 MB + runtime | 0.32 s |
| PaddleOCR v4 | 81% | 72% | 17 | 15.6 MB + runtime | |

PaddleOCR's recogniser knows 18,383 characters (mostly Chinese). Cutting its last layer to the 97 Latin letters, digits and signs we need took it from 16.5 MB to 7.7 MB and made it 3 times faster, with identical results. In a real browser (Chrome, one thread, through an off-the-shelf wrapper) it took 1.7 to 2.9 s per image, so a browser version needs its own, leaner pipeline before it can replace Tesseract. The ONNX runtime it needs is about 15 MB (about 4 MB compressed).

Rule fixes found by reading the misses (help every engine): a blank line between "Date of Birth" and the date, and "Date.of'Birth" punctuation; in text read from images only, a space next to the "@" of an email, and a branch code whose zero was read as the letter O. Tesseract went from 85% to 88%, docTR from 89% to 95%.

## Image reader switched to docTR (13 Dec 2026)

Asked for: "Shift everything to it and give me a report on the differences observed after testing both scenarios, like if it's slow, how slow?", then "test it thoroughly so it is verified on most of the devices and covers all edgecases and guardrails".

What changed:
- Text in images is now read by docTR's text finder (DBNet, MobileNetV3-Large) and word reader (CRNN, MobileNetV3-Small), as exported to ONNX by OnnxTR, run by ONNX Runtime Web in its own thread (`src/ocr/doctr/`). The pre- and post-processing is a TypeScript port of OnnxTR's (resize, padding, box finding, splitting wide words and merging the parts, CTC decoding); on the 90-image set it gives the same text as OnnxTR's Python on the first image checked, and the same score overall.
- The networks' weights are stored at half precision (16-bit) and turned back to 32-bit when loaded: 24 MB down to 12 MB, with no change in the score.
- Two boxes on one line that overlap are also read as one box, and that reading is kept only if the seam holds "@ . / - _": the finder sometimes cuts an email in two ("name@e example.com"), while two real words on a noisy photocopy must keep their space. Email suggestions 68% to 78%; overall 95% to 96%.
- "Scan deeper" also looks at big images in overlapping tiles near full resolution; tiles only add words where the whole-image view found nothing, so it never finds less.
- The site is now cross-origin isolated (Cross-Origin-Embedder-Policy: require-corp, next to the existing same-origin opener policy), which lets the reader use up to 4 processor cores: a 10-page scan went from 47 s to 27 s on the test machine. Every file the site uses is its own, so nothing else is affected (all browser tests pass).
- Browsers without WebAssembly vector instructions (iOS 16.3 and older) get Tesseract, as before. So does any browser where the new reader fails to load while online (a failed download, too little memory); offline, the app says it couldn't download, as before.
- The wait: a real download bar in megabytes the first time (about 27 MB, about 16 MB over the wire as the runtime compresses well; Tesseract was about 7 MB), finds from each page shown as soon as that page is read, and an estimate of time left once a page has been timed.
- Found while testing, also on the live site: exporting a 100-page file right after opening it crawled while the QR code check was still going through the pages (69 s). Background checks now pause while the PDF is made (17 s).
- Rule fix: a garbled first word of "Date of Birth" (a bilingual card read as "DMe of Birth") is still a date-of-birth label.

Accuracy, values the app would suggest, 90 made-up images (Node, the app's own code):

| | All | Clean | Low resolution | Tiny | Phone photo | Photocopy | Stray suggestions |
|---|---|---|---|---|---|---|---|
| Tesseract (before) | 88% | 98% | 97% | 93% | 94% | 59% | 16 |
| docTR (now) | 96% | 99% | 98% | 96% | 97% | 89% | 2 |

Speed in the app (Chrome; this test machine has 4 slow cores; phones are emulated by slowing the processor 4 and 6 times, not real devices). Seconds from choosing the file:

| File | Profile | Tesseract: done | docTR: first find | docTR: done |
|---|---|---|---|---|
| Card on a text page | Computer | 3.1 | | 4.3 |
| Scanned payslip | Computer | 3.4 | | 4.3 |
| 10-page scan | Computer | 20.8 | 9.6 | 27.0 |
| Card on a text page | Mid phone (4x slower) | 8.5 | | 9.9 |
| 10-page scan | Mid phone | 42.7 (all at the end) | 30.8 | 52.6 |
| 10-page scan | Low-end phone (6x slower, 2 GB) | 60.5 (all at the end) | 50.6 | 75.1 |

On the 10-page scan, docTR suggested 67 values; Tesseract suggested 55 on the computer and 66 on the phone profiles (phones read pages at a smaller size).

Checked on: Chrome (desktop, mid and low-end phone profiles), Safari's engine (WebKitGTK 2.52 MiniBrowser through WebDriver: 8 image files, cross-origin isolated, plus the forced Tesseract fallback). Firefox could not be installed here (its download host is blocked), so it is untested; the features used (module workers, WebAssembly vector instructions, cross-origin isolation) are in Firefox 114 and later.

New browser tests (`tests/e2e/reader.spec.ts`): the page is cross-origin isolated; a browser without vector instructions gets Tesseract and still finds the name and date; a failed download falls back to Tesseract; the download bar shows megabytes; closing a file mid-read then opening another shows only the new file's finds; a page of marks adds nothing; reading images stores nothing (no IndexedDB, Cache Storage or local storage), sends nothing (only GETs to the site), and marks nothing by itself. Unit tests for the pause during export.

## Hindi names and text (27 Dec 2026)

Asked for: names and text in Hindi and English found reliably. An Aadhaar card kept its Hindi name and enrolment number after "Redact all".

- Why it was missed: the image reader knows only Latin letters, so a Hindi word came out as nonsense, and no rule looked for Hindi names.
- Reading Hindi (`src/ocr/doctr/`): PaddleOCR's PP-OCRv5 Devanagari word reader (Apache-2.0) runs beside docTR in the same worker. It re-reads only the words docTR was unsure of (below 0.6: 95% of Hindi words, 1% of English ones), then the rest of any Hindi line. Its numbers are stored in half precision: 4.0 MB instead of 7.9. It is fetched early on computers, and on phones only when a page seems to have Hindi. If it can't download, everything else on the page is still listed, and the panel says which pages' Hindi was not read, with "Try again".
- Compared with Tesseract's Hindi data on made-up documents, names read exactly: 75 of 90 against 87 on clean pages, 47 of 60 against 46 on bad photos. PaddleOCR was chosen: it is as good on photos, keeps docTR's word boxes, and needs no second engine.
- Finding Hindi names (`src/detect/hindiNames.ts`): labels ("आवेदक का नाम"), titles ("श्री") and a 64 KB model over each word's letters and the two words either side. Trained on Naamapadam (AI4Bharat, CC0-1.0), nothing from users. On its human-checked part: 94% of names alone on a line pass, 0.6% of other short phrases do. Rare names kept out of training: 81%.
- Also new: Hindi addresses, birth dates, account and phone labels, Hindi digits, Aadhaar enrolment numbers, and Aadhaar numbers next to their label when one digit was misread.
- The same name in the other script (`crossScript.ts`), by its consonants: "त्रिलोक सिंह" finds "Trilok Singh".
- Later mentions (`nameMentions.ts`): once "Eleanor Whitcombe" or "Ms Whitcombe" is found, so are "Eleanor's", "E. Whitcombe" and "Whitcombe, E.", on every page of the file.
- Hindi PDFs often store the wrong letters or none, so a page with Hindi, unexplained letters or an old Hindi font (Kruti Dev) is read from its text and also as a picture.
- English and European: a clear first name with an unlisted surname, a person and a company joined by "and", "Bank HDFC Bank", UK addresses broken over two lines, and Spanish, French, German, Italian and Portuguese labels.

Private details fully covered on 180 made-up images with names not used while building it (letters, cards, forms and certificates; clean, low resolution, phone photo, photocopy):

| | All details | Hindi names | English names | Hindi addresses | Birth dates | Stray suggestions |
|---|---|---|---|---|---|---|
| Before | 61% | 11% | 87% | 19% | 67% | 12 of 605 |
| Now | 99% | 99% | 100% | 100% | 100% | 0 of 965 |

Scorecard: names 83% to 93%, all details 95.2% to 98.0%, precision 100%. Checked for false alarms on 6.7 million characters of package documentation: the new unlisted-surname rule flagged one thing that wasn't a person ("Claude Desktop").

Limits: the images are drawn by a computer, so real photos will do somewhat worse. Handwriting, other Indian scripts, and browsers too old for the main reader are not covered.

## Eleven people try Redacty (27 Dec 2026)

Asked for: "make up multiple personas who will use this website and make each persona test this product to ensure, ease of use, covering most scenarios that are doable".

How: eleven made-up people (a renter on a phone, a job seeker with card photos, HR with 24 payslips, a retiree at 200% zoom with a locked statement, an accountant with 54 pages, a paralegal with a Word contract, a hospital researcher with a scan on a tablet, someone who only uses the keyboard, a journalist working offline, a student with awkward files, a visa applicant with Hindi and Spanish papers). Each did one real job from opening the file to the finished download, driven through a real browser with invented documents. Every finished file was checked for what had to go (as pixels, as text and inside the file) and for what had to stay readable. These are simulated people: they find what breaks and what takes too many steps, not what a real person feels.

Nothing that was boxed ever survived in a finished file. What went wrong, and what changed:

- A page scanned upside down was read as nonsense, nothing was suggested and nothing said so. A page that reads badly is now read again the other ways up (`src/ocr/wayUp.ts`), and the new reading is used only when it is clearly better. Pages with writing that still can't be read are named in the Review list and on the Export screen.
- "Redact all files" also hid the names HR had left visible on purpose, and did so even with a saved layout in use. It now asks: only the spots chosen here, or the other suggestions too.
- A name all through a contract had to be hidden one press at a time, and the places the checks missed had to be boxed by hand. **Find** hides a word, name or number everywhere in the file, and a detail found in several places can be redacted in all of them at once.
- Word files: hyphens added by the browser squeezed words out of place. They are off, and a word cut over two lines keeps both halves at their size.
- With the keyboard, each decision sent the focus back to the top of the page. It now moves to the next suggestion (92 key presses down to 80 for the same bill).
- Offering to save a layout now waits until another open file looks like the one just done. Saving one no longer asks for the name again in the next file.
- After "Redact all files", kinds left visible on purpose are no longer counted as "not reviewed". A kind that was both hidden and kept (a staff number and a bank account are both account numbers) still is.
- Old `.doc` files and Word files with a password get their own message.


## Redact all, and a calmer Review list (28 Dec 2026)

Asked for: with four different files open, "Redact all" should redact all four, without stopping to ask. The button that hides the file list sat beside the logo, and the Review list said the same things several times.

- "Redact all files" skipped every file that didn't look like the one on screen, so four different documents meant one was redacted. It now covers everything suggested in every open file, including what turns up in a file still being read. Details the person ignored stay visible.
- The two questions before it are gone. A small message says how many files were redacted and which still need a look, with Undo beside it. Where someone had already hidden a few spots, the message also offers to hide only those (the HR case from the round above). "Just this file" is a button of its own.
- The file count is now the heading of the file list, and the button that hides the list sits in the same corner, at the same height, as the one on the Review panel.
- Review list: one notice about scans instead of two, one line of advice at the end instead of three in different places, and "Missed something?" beside it. Each row is the detail, Redact and a cross to ignore it. Why it was suggested shows when pointed at, is read out by screen readers, and is still on the phone's cards.

## One Redact All, undo in place, and a deeper scan by itself (28 Dec 2026)

Asked for: one "Redact All" button in the Review list, for the open file only. A way to undo a redaction right there. "Show" should show the detail on the document. The deeper scan shouldn't be tucked away inside "Missed something?": it should run in the background until nothing new is found, without holding up the export.

- The Review list has one button, "Redact All", for the file on screen. Every open file at once stays where the files are: "Redact all files", above the file list (on phones, under it).
- Once pressed, "Undo All" is in the same place, and takes back only what that button did. Each redacted row has an Undo of its own.
- "Show" now goes to the spot and makes its box see-through on the page, with a black edge and faint stripes so it still reads as a box. The row says it is still hidden in the export. The export draws every box solid black, whatever is shown on screen, and stops if one doesn't read back as black.
- The deeper scan starts once every open file has been read, with the file on screen first. A page where it finds something is looked at again at another size (reading the same picture twice gives the same answer), until a look finds nothing new, four at most. It stops for anything more useful and carries on from the same page.
- What it finds is only suggested, even after "Redact All". A file that was redacted or downloaded by then says "2 more found" in the file list.
- On 11 sample files it found nothing the other checks had missed and suggested nothing wrong. It took about 8 seconds a page on a computer.
- Phones run it only when the image reader is there already, so nobody downloads 16 MB for it unasked. "Missed something?" offers it there.
