# Redacty: end-to-end test checklist

Use this before launch. Every test file named here is in `tests/fixtures/` and contains **fake data only**. Never
test with a real ID or statement you wouldn't want on a stranger's screen.

How to mark results: tick the box when it behaves as **Expected**. If not, write what happened next to it and take a
screenshot. "Decision" notes are things to decide, not bugs.

---

## 0. Setup

- [ ] **Desktop:** in the project folder run `npm install`, then `npm run build`, then `npx vite preview --port 4173`.
  Open http://localhost:4173. (Test the built version, not `npm run dev`; only the build has the security policy.)
- [ ] **Phone on the same Wi-Fi:** run `npx vite preview --port 4173 --host`, note the `Network:` address it prints
  (like `http://192.168.1.20:4173`) and open it on the phone. Copy a few fixtures to the phone first (email them to
  yourself or use a cloud drive).
  - Note: over a plain `http://192.168...` address, "Remember my boxes" can't recognise files (browsers only allow
    the fingerprint on secure sites). Test that feature on desktop `localhost` or after deploying.
- [ ] Automated suites still pass: `npm test` and `npm run test:e2e` (Chromium).

## 1. Start screen and opening files

| # | Do this | Expected |
|---|---|---|
| 1.1 | Open the site | Heading "Share what's needed. Nothing more.", one big "Drop a file" box, then four short sections (the problem, how it works, why it's safe, who it's for), FAQ and a "Contact me" footer |
| 1.1b | Click "sample payslip" | The invented payslip opens and 13 suggestions appear (name, company, two addresses, DOB, PAN, Aadhaar, phone, email, employee ID, UAN, bank account, IFSC) |
| 1.1c | Click "bank statement" | The invented statement opens and 21 suggestions appear: names, companies, address, PAN, phone, email, UPI IDs, account and customer numbers, and IFSC |
| 1.2 | Drag `01-one-page-text.pdf` onto the drop area | Opens the editor with the page shown |
| 1.3 | Click the drop area and pick `02-multi-page.pdf` | Opens; "Page 1 of 5" |
| 1.4 | Open `14-not-a-pdf.pdf` | "This doesn't look like a PDF" with a hint; you can pick another file |
| 1.5 | Open `15-corrupt.pdf` | "This PDF can't be read" |
| 1.6 | Open `16-empty.pdf` | "This file is empty" |
| 1.7 | Open `13-too-many-pages-101.pdf` | "Too many pages" (limit 100) |
| 1.8 | Open `12-large-100-pages.pdf` | Opens; scrolling stays smooth; pages load as you reach them |
| 1.9 | Open any real PDF bigger than 50 MB (not sensitive) | "This file is too large" before anything loads |
| 1.10 | Open `11-password-protected.pdf`, type a wrong password | "That password is incorrect" |
| 1.11 | Type `redacty-test` | Opens |
| 1.12 | On the password screen press Cancel | Back to the start screen |
| 1.13 | Open a file, then click the Redacty wordmark (wide screens) or Close | Back to the start screen, file closed |

## 2. Viewing

| # | Do this | Expected |
|---|---|---|
| 2.1 | `02-multi-page.pdf`: use ‹ and › | Page indicator and scroll position follow |
| 2.2 | Scroll with the mouse or finger | "Page X of 5" updates to the page mostly on screen |
| 2.3 | Zoom − and + through all steps (50% to 400%) | Page scales; text stays sharp after a moment |
| 2.4 | Click the % number | Back to fit-width (100%) |
| 2.5 | Resize the window narrow and wide | Pages refit; nothing overflows sideways at 100% |
| 2.6 | `03-rotated-pages.pdf` | Pages show at 0°, 90°, 180°, 270° as stored; the red bar is the same on each, rotated |
| 2.7 | `04-mixed-page-sizes.pdf` | Each page keeps its own shape (A4, Letter, A3 landscape, receipt) |
| 2.8 | Phone: rotate the phone while a file is open | Page refits; boxes stay on the same words |

## 3. Drawing and editing boxes

| # | Do this | Expected |
|---|---|---|
| 3.1 | Desktop: drag on the page | Dashed preview while dragging, solid black box after; "1 box" |
| 3.2 | Tiny accidental drag (under ~4 px) | No box |
| 3.3 | Draw boxes, then zoom in and out | Boxes stay exactly over the same content |
| 3.4 | Click a box | Blue outline, 4 round handles, × above it |
| 3.5 | Drag a selected box | It moves; it can't leave the page |
| 3.6 | Drag a corner handle | It resizes; can't turn inside out or shrink to nothing |
| 3.7 | With a box selected: Delete or Backspace, or click × | Box removed |
| 3.8 | Escape, or click empty page with drawing off | Deselects |
| 3.9 | Undo / Redo buttons, Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y | Steps back and forward through every add, move, resize, delete, clear, page turn and page removal |
| 3.10 | More tools > Clear page; More tools > Clear all | Clear page removes this page's boxes. Clear all first asks "Remove all N boxes?" ("Keep working" changes nothing). Both undoable |
| 3.11 | Desktop: pick "Select" in the Select / Draw boxes switch, drag on the page | Nothing drawn |
| 3.12 | Phone: there is no Select / Draw switch | A finger swipe up or down on a page scrolls; a drag that starts sideways draws a box; tapping a box selects it |
| 3.13 | Phone: tap a box, then drag it / its handles | Moves / resizes without scrolling the page |
| 3.14 | Keyboard only: Tab to "More tools", Enter, then "Add box" | Box appears mid-page with focus |
| 3.15 | Arrow keys / Shift+arrows / Alt+arrows on the focused box | Moves a little / moves more / resizes |

## 4. Page tools

| # | Do this | Expected |
|---|---|---|
| 4.1 | Click ⟳ above a page, then ⟲ | Page turns right then back; existing boxes turn with the content |
| 4.2 | "Black out" | One box covering the whole page |
| 4.3 | `02-multi-page.pdf`: Remove page 2 | Page greys out with "Removed from the export" and "Put page 2 back" |
| 4.4 | `01-one-page-text.pdf`: try to Remove | Button disabled (an export needs at least one page) |
| 4.5 | Desktop: the file's first page, its name and then its other pages are open on the left ("Files" hides/shows them). Phone: no thumbnails; the page pill (top right) shows "2 / 5" and jumps to a page by number | Boxes show as black on thumbnails; removed pages faded; clicking jumps |

## 5. Suggestions (automatic detection)

The Review list is on the right on wide screens ("Review (N)" hides/shows it; on tablets it starts hidden). On phones tap "Review" in the bottom bar. Values are shown in full. Tick rows and press "Redact selected", or use "Redact all".

| # | File | Expected |
|---|---|---|
| 5.1 | `05-fake-pii.pdf` | 7 suggestions: name Asha Testuser, email, PAN ABCPT1234Q, Aadhaar 2345 6789 0124, phone, card 4111 1111 1111 1111, SSN. **Not** suggested: the card ending 1112 (bad checksum) or 1234 5678 9012 (Aadhaar can't start with 1) |
| 5.2 | Same, pointing at a value | Aadhaar and card say "checksum valid"; PAN, email, phone say "format matches"; name says "next to its label" |
| 5.3 | Same | Every suggestion shows a dashed yellow outline on the page, over the value only (never the label). Tapping an outline redacts it |
| 5.4 | Click a finding's value, or "Next finding" | Jumps to it on the page and a blue ring marks it |
| 5.5 | Redact one; Ignore one; then "Ignored. Restore" | Box appears / row greys out / back to pending |
| 5.6 | Redact a suggestion, then Undo | Box gone and the suggestion is pending again |
| 5.7 | "Redact All" and "Redact these" | Adds boxes for all pending (or that category) in one undo step. Only the open file changes. "Undo All" takes the button's place and takes back what it did |
| 5.8 | `06-split-identifiers.pdf` | Numbers split across text pieces or lines are still found and fully covered |
| 5.9 | `17-other-fonts.pdf` | Found in Times, Courier and bold fonts; boxes cover the whole value |
| 5.10 | `21-investment-statement.pdf` | Masked PAN (ABXXXXXX4Q), both DP IDs, both client IDs, folio, bank account, GSTIN, UPI ID, address, the long reference number, and the name. Labels like "DP ID" and "Folio No" are not covered. IFSC is not suggested (it identifies a bank branch, not a person) |
| 5.11 | `20-codes-and-photos.pdf` | After a moment: 3 "QR code or barcode" suggestions (two QR codes showing their content, one Code 128) and 1 "Photo or image". The rotated page 2's QR is covered correctly |
| 5.12 | `07-scanned-image-only.pdf` | "Page 1 is a scan, so we can't check it. Please box sensitive areas yourself." plus the OCR button |
| 5.13 | `18-scanned-payslip.pdf` → "Read text in images (OCR)" | Progress, then PAN, email and card found and marked "Read from image"; the 1112 decoy is not |
| 5.14 | `19-mixed-text-and-card-image.pdf` | Before OCR: PAN from the text, the card image outlined "Image: not checked", and a photo suggestion. After OCR: PAN, ASHA TESTUSER and 14/08/1995 from inside the image |
| 5.15 | `02-multi-page.pdf` | "No sensitive data detected. Please box anything we missed." |
| 5.16 | Any file: "Did we miss something?" link | Opens a GitHub issue form in a new tab with tick boxes only. Nothing from your file is in it |
| 5.17 | Any file on a computer, once the checks are done | "Scanning deeper. You can export any time." shows under the count, and goes when it finds nothing new. What you redacted stays redacted, nothing is listed twice, and Export works meanwhile |
| 5.18 | Redact one, then "Show" beside it | The page goes to the spot and its box turns see-through, so the text can be read. "Hide", or a click on the box, makes it black again. The exported file has it black either way |
| 5.19 | Redact one, then "Undo" beside it | Its box goes and it is a suggestion again. The other boxes stay |

## 6. Export and verification (the most important section)

| # | Do this | Expected |
|---|---|---|
| 6.1 | Export with pending suggestions | A note says N suggestions aren't reviewed. "Check now" goes to the first one |
| 6.2 | Quality Standard, then Print | The exact DPI and pixels show under the field. Print gives a sharper, larger file |
| 6.3 | Cancel during export (use `12-large-100-pages.pdf`) | Stops; back to editing; boxes intact |
| 6.4 | After export | "Your document is ready to share.", a preview **of the new file** and a verification report: "6 of 6 checks passed" (opens, page count, page sizes, text layer, document details, hidden content). "Copy report" copies it as text. Download appears only when all 6 pass |
| 6.5 | Download and open in Chrome, Edge, Adobe Reader, phone viewer | Looks like the preview; black boxes where you put them |
| 6.6 | In the downloaded file: Ctrl+A, Ctrl+F for a redacted value, drag-select under a box | No text at all; search finds nothing |
| 6.7 | File > Properties in Adobe Reader | No title, author, subject or keywords. Producer "Redacty" |
| 6.8 | `22-hidden-text-tricks.pdf`: export without drawing anything | In the output: no white text, no text under the black box, no invisible text, no off-page text, nothing. (Open the original and Ctrl+A to see what was hiding) |
| 6.9 | `08-annotations-and-javascript.pdf` | Output has no comments, links or scripts; their look is kept as pixels |
| 6.10 | `09-form-fields.pdf` with a box over the PAN field | Output: field is flat, PAN covered, nothing to type into |
| 6.11 | `10-metadata-and-attachment.pdf` | Output has no attachments (paperclip panel empty) and no metadata |
| 6.12 | Turned and removed pages, then export | Output pages turned, removed ones missing, count matches the check |
| 6.13 | Rename a fixture to `Asha_PAN_ABCPT1234Q.pdf` and export | Download is called `redacted-document.pdf`. A normal name like `payslip.pdf` becomes `payslip-redacted.pdf` |
| 6.14 | "Back to editing" | Your boxes are all still there |
| 6.15 | `11-password-protected.pdf` export | Output opens **without** a password, and the Export screen says so, unless a new one is set (10.17) |

## 7. Privacy guardrails

| # | Do this | Expected |
|---|---|---|
| 7.1 | DevTools (F12) > Network > tick "Preserve log". Open `05-fake-pii.pdf`, run OCR, export, download | Every request goes to your own address (localhost or your domain). No request contains the file or its text |
| 7.2 | Load the start screen, wait 5 seconds, switch off Wi-Fi, then open, redact and export a file | Everything works. (QR reader and OCR need to have downloaded once, so on a first visit they may say they failed) |
| 7.3 | DevTools > Application > Local storage, Session storage, IndexedDB, Cookies, after using a file | Empty (with "Remember my boxes" off) |
| 7.4 | Tick "Remember my boxes", draw 2 boxes, Close, reopen the same file | Banner "Bring back your 2 boxes?" → Restore works. Local storage has an entry with numbers only, no text |
| 7.5 | Open a different file | No banner |
| 7.6 | "Forget all saved boxes"; untick the setting | Entries deleted; unticking deletes everything too |
| 7.7 | Click "How privacy works" | Privacy page with "Check it yourself" steps; Escape closes it |
| 7.8 | After deploying: run the URL through securityheaders.com | CSP, X-Frame-Options, HSTS, Referrer-Policy, nosniff present |

## 8. Phones and browsers

Run sections 1.2, 3.1–3.13, 5.1, 5.13, 6.4–6.6 on each:

- [ ] Android, Chrome
- [ ] Android, Samsung Internet
- [ ] iPhone, Safari
- [ ] Desktop Chrome
- [ ] Desktop Edge
- [ ] Desktop Firefox
- [ ] Desktop Safari (Mac, if available)
- [ ] An older or low-memory phone with `12-large-100-pages.pdf`: no crash; export completes

## 9. Accessibility

- [ ] Whole flow with keyboard only: open file (Enter on the drop area), Add box, move it, accept a suggestion,
  export, download. Focus is always visible.
- [ ] Browser zoom 200%: nothing overlaps or gets cut off.
- [ ] Screen reader (NVDA on Windows, TalkBack on Android): buttons have names ("Rotate right, page 1", "Redact
  ABCPT1234Q"); progress is announced.

## 10. UI review (your design pass)

For each screen, note what feels off: start, password, editor (desktop), editor (phone), suggestions panel, export
dialog, output preview, privacy page. Questions to ask yourself:

- Is it obvious what to do first? Is the primary action the most visible thing?
- Do labels use everyday words? ("Black out", "Put back", "format matches", "checksum valid": do they make sense to a non-technical user?)
- Phone: is the bottom bar (Undo, Review, Export) easy to reach? Is the Review sheet easy to open and close (Done, tap outside, Escape)?
- Suggestions list: with 12+ items, is it scannable? Should categories collapse?
- "Remember my boxes" now sits at the bottom of the Review list. Is it findable there?
- "More tools" holds Add box, Clear page and Clear all. Is that where you'd look for them?
- The highlighter yellow marks suggestions only; black means redacted. Does that read clearly?
- Do the warnings feel trustworthy without being scary?
- Colours, spacing, font sizes, icons.

### Closing and discarding

| # | Action | Expected |
|---|---|---|
| 10.1 | Add a box, press Close (or the wordmark) | "Close without exporting?" Keep working / Discard and close. Escape = keep working |
| 10.2 | Same with "Remember my boxes" on | Closes straight away (your boxes are saved on this device) |
| 10.3 | Add a box, then reload the tab | The browser asks before leaving |

### Several files

| # | Action | Expected |
|---|---|---|
| 10.4 | Pick 3 similar PDFs together | The first opens. The rest show on the left, with suggestions as they're read. Arrows sit beside the file name, and nothing else on the screen moves |
| 10.5 | "Redact all files" above the file list | No question: black bars go from file to file, whatever kind of document each is, and a small message says "3 files redacted". "Undo" takes it back. "Redact All" in the Review list leaves the other files alone |
| 10.6 | Wait a moment | The Saved Layouts icon lights up with a small note. Save layout, name it. Close, open a similar file: "fits this file" |
| 10.7 | Left and right arrow keys | Change file. Not while typing, or with a box selected |
| 10.8 | Export, Separate files | Up to 5 files come separately, more as one zip. Files you haven't looked at are counted first |
| 10.9 | Export > More options > "Save into a folder I pick" (Chrome or Edge on a computer) | The browser asks for a folder, then the files are in it. Files already there aren't replaced |
| 10.10 | Open one file, then add more: the Add files button, dropping, and pasting | You stay on the same file, with its boxes. A short note says how many were added |
| 10.11 | Redact one JPG and export | It comes back as a JPG of the same size. File details show no location or camera. PNG stays PNG; HEIC and WebP become JPG. "PDF" on the Export screen gives a PDF instead |
| 10.12 | Pick 2 photos of a card, then Export | No question on opening. Both on one A4 page, front above back. Page size, direction and number per page change the preview at once. Drag a photo, or tap it, to move it or leave it out |
| 10.13 | Pick a PDF, a Word file and a photo > Export > One PDF | One PDF with every page, each its own size unless you pick a paper |
| 10.14 | Page size, on a computer and on a phone | Name on the left, dimensions on the right, a line underneath, a tick on the chosen one. Arrow keys, typing "us", Enter and Escape work. On a phone it's a sheet from the bottom |
| 10.15 | More options: pages "1-3, 5", 6 on each page, margins, Actual size, Greyscale | The preview follows each one at once. A range or custom size that can't be used says why, and Export waits |
| 10.16 | One JPG > Photo size | Full, medium and small, each with its pixels. Small photos only offer what makes them smaller |
| 10.17 | More options > Lock the PDF with a password | Export waits for a password. The report has a Password line. The saved file asks for it in Acrobat, Preview, Chrome and on a phone, opens with it, and prints. Photos that stay photos aren't locked, and the screen says so |

## 11. Known limits (not bugs)

- Suggestions can miss things without a pattern or label (unusual names, free-form addresses, handwriting, amounts).
- OCR is slower on phones and can misread blurry text.
- The exported PDF has no selectable text and is usually larger than the original.
- Only Chromium is covered by the automated browser tests; the other browsers rely on section 8.
- A file name containing code (like `<img onerror=...>`) is covered by an automated test only, because Windows
  doesn't allow those characters in file names.
