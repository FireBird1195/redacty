# Redacty: Phase 4 Report (Automatic Detection)

## 1. What we built
When you open a PDF, Redacty reads its text on your device and suggests likely sensitive details: **PAN, Aadhaar, Indian phone numbers, emails, card numbers and US SSNs**. Each one is outlined in amber on the page and listed in a review panel (a side panel on desktop, a bottom sheet on phones). Nothing is blacked out until you press **Redact**. You can ignore suggestions, restore them, redact a whole category or redact everything, and Undo works for all of it. Scanned pages and "nothing found" each get their own honest message, as you chose.

## 2. How it works

**Step 1: read the text.** A PDF stores drawing instructions like "write 'ABCPT' at (85, 700) in Helvetica 12". PDF.js hands those pieces back with positions. A scan has no such pieces, only a picture, which is how we know a page is a scan.

**Step 2: stitch the pieces into lines, and remember where every letter came from.** A PAN may be stored as "ABCPT" + "1234" + "Q". We join pieces that touch, add a space where there's a visible gap, and add a line break between lines. For every character we keep a note of which piece and position it came from. That note is what later turns a match into a box.

**Step 3: normalise.** Look-alike characters become plain ones: full-width digits "９８７" become "987", fancy dashes become "-", non-breaking spaces become spaces. Otherwise real identifiers slip past.

**Step 4: match patterns (regex) and check them.**

| Category | Pattern | Extra check | Label shown |
|---|---|---|---|
| PAN | 5 letters, 4 digits, 1 letter. The 4th letter must be a valid holder type (P, C, H, F, A, T, B, L, J, G) | None exists publicly | Format match |
| Aadhaar | 12 digits starting 2-9, spaces or hyphens allowed | **Verhoeff** check digit, plus no placeholders like 2222… | Format + checksum |
| Card | 13-19 digits | **Luhn** check digit | Format + checksum |
| Indian phone | optional +91 / 0, then 10 digits starting 6-9 | Not all-same digits | Format match |
| Email | name@domain.tld, even if it wraps after "@" | None | Format match |
| US SSN | AAA-GG-SSSS with hyphens | Excludes number ranges never issued (000, 666, 9xx…) | Format match |

A **checksum** is a digit calculated from the others, built in to catch typos. If it doesn't add up, the number almost certainly isn't that kind of ID. If it does, that's evidence, not proof: random numbers pass by chance 1 time in 10. That's why the label says "Format + checksum", never "verified".

When matches overlap (a card number contains things that look like phone numbers), the stronger category wins.

**Step 5: turn the match into a box.** Using the character notes, we find which pieces the match covers. PDF.js gives the width of a whole piece but not each letter, so we estimate letter positions. **Our tests caught a real leak risk here:** splitting the width equally put a box 4 points too far right, which would have left part of the first letter showing. Fix: we estimate twice, once with typical letter widths and once assuming equal widths, take the union of both, and add a safety margin. We tested it in 4 fonts (Helvetica, Times, Courier, bold) and the box covered the identifier fully every time.

**Step 6: review.** Suggestions are just outlines. **Redact** creates normal redaction boxes tagged with the suggestion they came from. A suggestion counts as "accepted" while any of its boxes exist, so Undo and deleting a box automatically return it to the list.

## 3. Important files

| File | Purpose |
|---|---|
| `src/pdf/text.ts` | Reads text pieces and their boxes from PDF.js (handles rotated text) |
| `src/detect/normalize.ts` | Stitches pieces into lines, normalises characters, tracks where each came from, spots scanned pages |
| `src/detect/rules.ts` | The six patterns, their checks and priorities |
| `src/detect/validators.ts` | Luhn, Verhoeff, Aadhaar and PAN rules |
| `src/detect/charWidths.ts` | Letter-width estimate (the fix described above) |
| `src/detect/match.ts` | Finds matches, resolves overlaps, converts them to page boxes |
| `src/detect/scan.ts`, `src/state/useScan.ts` | Scans page by page in the background, with progress |
| `src/ui/components/SuggestionsPanel.tsx` | Review list, messages and honest footnote |
| `src/types/detection.ts` | Candidate, category and evidence types |
| `scripts/make-fixtures.ts` | New fixture `17-other-fonts.pdf` |

## 4. Tests executed (actual results, 10 Dec 2026, Chrome on Linux, production build)
- **Vitest: 114 of 114 passed** (47 new):
  - Checksums: known test card numbers, one changed digit rejected, the textbook Verhoeff example, swapped digits caught.
  - **12 true positives** across all six categories and formats.
  - **12 deliberate false positives rejected**: bad Luhn, Aadhaar starting with 1, bad Aadhaar checksum, invalid PAN holder letter, PAN inside a longer word, lowercase, phone starting 5, all-same digits, never-issued SSN ranges, SSN without hyphens, dates and amounts, email without a domain.
  - Overlap resolution, full-width digits, split pieces joined, wrapped email, character tracking.
  - **Real PDFs through PDF.js:** all 6 planted identifiers found in fixture 05 and neither decoy. Split PAN, split Aadhaar and wrapped email found in fixture 06. Scan detected as "no text". No false hits in a plain document. Rotated pages readable. 100 pages scanned well within the time limit.
  - **Box coverage checked against the fonts' own measurements:** every box covers the identifier's ink with margin, in Helvetica and in Times, Courier, Helvetica Bold and Times Bold at 10-16 pt (12 identifiers).
- **Playwright: 43 of 43 passed, twice** (9 new): suggestions listed and outlined, with nothing redacted automatically; accept, ignore, restore; Undo of an accept; Redact all as one undo step; deleting a box returns its suggestion; the accepted box sits on the PAN's actual rendered pixels; scanned-page message; "No sensitive data detected" message; split identifiers; phone bottom sheet.
- Bugs found by tests and fixed: the letter-position leak (above); Indian numbers written as 09876-543210 weren't matched (pattern loosened); a button-label clash between "Undo" and "Ignored. Undo" (renamed to "Restore").

**Not verified:** real-world PDFs from banks and employers (their fonts and layouts vary), Firefox, Safari and real phones.

## 5. Known limitations
- **Not detected:** names, addresses, salaries and amounts, dates of birth, bank account numbers, IFSC, GSTIN, passport and voter ID numbers. P1 can add some of these, but names and addresses can't be found reliably with patterns.
- **Scanned pages** can't be checked at all (OCR is P1).
- Letter positions are estimated, so boxes are deliberately a bit wider than the text.
- Text drawn as shapes or images, unusual font encodings, or right-to-left and vertical text may be missed.
- PAN has no checksum, so any well-formed code (like a product code) is suggested.
- Suggestions are found once, when the file opens.

## 6. Product vs engineering trade-offs
- **Catching more vs fewer false alarms:** we show anything well-formed (PAN, phone, email) and require checksums only where one exists (Aadhaar, card). A wrong suggestion costs one tap on Ignore; a miss can cost someone their identity.
- **Requiring hyphens for SSNs:** misses "123456789", but avoids flagging every 9-digit number. SSNs matter less for an India-first product.
- **Wider boxes:** slightly untidy, never leaky.
- **Suggestions, not auto-redaction:** an extra step, but the user stays in control and understands what's happening (Principle 5).

## 7. What you should be able to explain in an interview
- Why an identifier split into pieces is still found (stitching plus the character map).
- What a checksum is, why Aadhaar and cards have one and PAN doesn't, and why "passes checksum" isn't proof.
- How you chose between catching more and fewer false alarms, and why for this product.
- The letter-width bug: how a test caught a potential leak before any user saw it.
- Why the app never says "your document is clean".

## 8. Your test checklist
1. `git pull`, then `npm install`, then `npm run dev`.
2. Open `05-fake-pii.pdf`: 6 suggestions, amber outlines, decoys not flagged.
3. Redact the PAN, Ignore the email, Restore it, then Undo.
4. Click **Redact all**, then Undo.
5. Open `07-scanned-image-only.pdf` and read the scan message. Open `02-multi-page.pdf` and read the "nothing detected" message.
6. Open `06-split-identifiers.pdf`: the split PAN and the wrapped email are found.
7. On your phone, tap **Suggestions (6)**.
8. Try one of *your own* PDFs that has no real sensitive data (for example a brochure) and see whether anything is wrongly suggested.

## 9. Interview questions
1. **Technical:** Aadhaar suggestions say "Format + checksum" but PAN says "Format match". Explain why, and what a checksum can and can't prove.
2. **PM:** A user says "Redacty missed my bank account number." Was that a bug? How would you decide whether to add bank account detection, given what you know about false positives?
