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
