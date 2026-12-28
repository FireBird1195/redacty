# Case study: Redacty

*A privacy-first PDF redaction tool, built as a product exercise.*

## The problem

People share sensitive PDFs every day: payslips for rent applications, bank statements for loans, ID cards for
KYC, investment statements for advisors. Usually only part of the page is needed, so they try to hide the rest.

Two things go wrong:

1. **Fake redaction.** A black rectangle drawn in a PDF editor hides the text visually, but the text is still in the
   file. Anyone can select it, copy it or search it. This has exposed court filings and government documents for years.
2. **Uploading to redact.** Most free online tools upload the file to a server to process it. The user is sending
   their most sensitive document to a stranger in order to protect it.

## Who it's for

- Individuals sharing documents for rentals, loans, jobs and KYC, especially in India, where PAN, Aadhaar and demat
  details appear everywhere.
- Small teams (HR, finance, legal) who need something quick, free and safe, without installing software.

## Principles (from the spec)

- Never transmit PDF contents anywhere. Enforced by the browser, not by a promise.
- Never make a redaction look successful unless the exported file actually has it.
- Never redact automatically: suggest, and let the person decide.
- Never claim more than we can verify. Every privacy claim has a "check it yourself" step.

## Key product decisions

| Decision | Options considered | Chosen | Why |
| --- | --- | --- | --- |
| How to remove information | Edit the PDF's text; draw boxes; rebuild pages as images | Rebuild as images | The only approach where *nothing* hidden can survive. Loses selectable text, which is acceptable for a redacted copy. |
| Automatic detection | None; AI model; patterns + checksums | Patterns + checksums, user approves | Works offline, explainable ("Format + checksum", "Next to a label"), testable. Honest about misses. |
| Box style | Semi-transparent; solid black | Solid black | Users trust what they see; a see-through box makes them doubt it works. |
| Scanned pages | Ignore; always OCR; OCR on request | First OCR on request, then automatic | Scans are where people miss things, and most never pressed the button. It reads on the device and says which pages it read. |
| Saving work | Never; save the PDF; save box positions | Positions only, opt-in, 7 days | Recovery without ever storing the document. |
| Learning from misses | Collect documents; collect anonymous stats; user-sent category report | Category report via GitHub issue | Improves the rules with zero document data. |
| Hosting | GitHub Pages; Cloudflare Pages | Cloudflare Pages | Real security headers on the free plan. |

## What was built

- Viewer for PDFs up to 100 pages on desktop and phones, with lazy page rendering to keep memory flat.
- Drawing, moving and resizing boxes with mouse, touch, pen or keyboard; full undo/redo.
- Find: type a word, name or number and redact it everywhere in the file.
- 29 kinds of suggestions, including Indian, US, UK and Canadian IDs, bank and demat details, medical record numbers, QR codes,
  barcodes and photos.
- PDFs, Word files and photos, one or up to 100 together. A photo comes back as a photo, without its location.
- "Redact all files", and Saved Layouts: hide the details in one payslip, and the same spots are suggested in the rest.
- OCR for scans and images, run on the device.
- Page editing: turn, remove, black out.
- One Export screen: join files into one PDF or keep them apart, page sizes, quality, an optional password.
- Destructive export with a 6-point automatic verification and a preview of the actual output file.
- A phone layout of its own: scroll for pages, every open file one tap away.
- Privacy page with verification steps; opt-in "Remember my boxes"; a "What did we miss?" loop.

## How quality was checked

- Synthetic test documents only (fake names and numbers), including adversarial ones: white text, text under a black
  box, invisible text, text outside the page, tiny text, orphaned objects and hidden metadata.
- Automated tests at two levels: unit tests for rules, checksums and geometry; browser tests that open real PDFs,
  click through the app on desktop and phone sizes, download the output, and inspect it with a second, independent
  PDF engine (poppler).
- Network recording in tests to prove no third-party requests, plus an offline end-to-end run.

## What I'd measure after launch (privacy-safe)

- Hosting-level page views and country (no cookies, no per-user tracking).
- "What did we miss?" reports by category, to decide which rules to add next.
- GitHub stars, issues and forks as interest signals.

## What's next

- Peek: press and hold to see under a box before exporting.
- Smarter address and name detection with an on-device model, if it can stay offline and explainable.
