# Build report: phases 5 to 7

Phases 5 to 7 were built in one pass at Aashay's request ("build the entire thing first, then teach me").

## What was added after Phase 5 (export)

| Area | Added |
| --- | --- |
| Detection | Dates of birth and names next to labels; OCR (Tesseract, self-hosted) for scans and images; QR codes and barcodes (zxing-wasm, self-hosted); photo suggestions; demat DP/client/BO IDs; labelled account, folio, policy, UAN and other IDs; partly hidden IDs; GSTIN and IBAN with checksums; passport, voter ID, driving licence, vehicle, ABHA, UPI, addresses, other long numbers |
| Editing | Turn, remove and black out pages; move, resize and nudge boxes; thumbnails; one undo history for everything |
| Polish | Privacy page; opt-in "Remember my boxes"; keyboard "Add box"; "What did we miss?" link; start screen 75 KB gzipped instead of 498 KB, with background warm-up so offline use still works |
| Security | Hidden-text adversarial fixture; output file renamed when its name carries an identifier; hostile file names tested; `_headers` with CSP, frame-ancestors, HSTS and more |
| Docs | README, architecture, deploy guide, case study, launch kit, manual test checklist |

## Test results

Run on 10 December 2026, in Chromium, from a clean build:

- Unit and integration (Vitest): 183 passed, 0 failed.
- Browser (Playwright, desktop and Pixel 7 sizes): 72 passed, 0 failed.
- Type check (`tsc -b`) and lint (oxlint): clean.

## Not done / needs a person

- Firefox, Safari and Samsung Internet runs (only Chromium can run in the build environment): see the checklist, section 8.
- Real-device phone checks and the UI pass: checklist sections 8 to 10.
- Deployment: needs your Cloudflare account (docs/deploy.md).
