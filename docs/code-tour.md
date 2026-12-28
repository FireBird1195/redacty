# Code tour

About 20,000 lines of TypeScript, a few thousand of them name lists. You don't need to read them all. These ten files, in this order, explain how
Redacty works. Give it an hour.

| # | File | Why read it |
| --- | --- | --- |
| 1 | [`src/batch/Batch.ts`](../src/batch/Batch.ts) | The files being worked on, one or many: opening, reading in the background, redacting them all, and where their bytes live (memory only). |
| 2 | [`src/pdf/load.ts`](../src/pdf/load.ts) | How a file is checked and opened. [`pdfjs.ts`](../src/pdf/pdfjs.ts) shows the hardened PDF.js setup (worker, no scripting). |
| 3 | [`src/geometry/coords.ts`](../src/geometry/coords.ts) | The most safety-critical maths in the app: every conversion between screen, page fractions, PDF points and pixels. |
| 4 | [`src/detect/rules.ts`](../src/detect/rules.ts) | Every detection rule. Pair it with [`validators.ts`](../src/detect/validators.ts) for the checksums. |
| 5 | [`src/detect/match.ts`](../src/detect/match.ts) | How a regex match on text becomes a box on the page. |
| 6 | [`src/detect/ocrScan.ts`](../src/detect/ocrScan.ts) | Reading text out of scans and photos, then running the same rules on it. |
| 7 | [`src/state/redactionReducer.ts`](../src/state/redactionReducer.ts) | Boxes and page edits with one undo history. Pure functions, easy to test. |
| 8 | [`src/export/combinedPdf.ts`](../src/export/combinedPdf.ts) | Render, burn, encode, build, one page at a time, from any mix of files. The memory budget and the "is it really black" check are in [`exportPipeline.ts`](../src/export/exportPipeline.ts). |
| 9 | [`src/export/burn.ts`](../src/export/burn.ts) and [`build.ts`](../src/export/build.ts) | Why boxes round outward, and why the output starts from an empty PDF. |
| 10 | [`src/export/verify.ts`](../src/export/verify.ts) | The six checks that run on the finished file before anyone can download it. |

For Saved Layouts, read [`learn.ts`](../src/layouts/learn.ts) and [`match.ts`](../src/layouts/match.ts): how a box is
tied to the words beside it, and how the same spot is found in another file.

For photos, read [`photo.ts`](../src/export/photo.ts) (a photo back as a photo) and
[`pageSetup.ts`](../src/export/pageSetup.ts) (several photos laid out on paper).

Then skim [`src/ui/components/Viewer.tsx`](../src/ui/components/Viewer.tsx). It's the biggest file because it wires
everything above together, not because it holds much logic.

## The tests that matter most

- [`tests/e2e/privacy.spec.ts`](../tests/e2e/privacy.spec.ts): records network traffic and fails on any upload or
  third-party request. Also runs offline.
- [`tests/e2e/security.spec.ts`](../tests/e2e/security.spec.ts): hidden-text tricks that must not survive export.
- [`tests/unit/coords.test.ts`](../tests/unit/coords.test.ts): every rotation and zoom combination for box positions.
- [`tests/unit/scorecard.test.ts`](../tests/unit/scorecard.test.ts): detection recall and precision against a
  synthetic corpus. Fails if either drops.
- [`tests/unit/layoutScorecard.test.ts`](../tests/unit/layoutScorecard.test.ts): redact one payslip, and check the same
  details are covered in the rest. Fails below 95%, or if any miss isn't flagged.

## Conventions

- **Boxes are fractions of the unrotated page** (`0..1`). Convert only through `geometry/coords.ts`.
- **Suggestions are never applied automatically.** The user taps each one, or "Redact all".
- **Nothing leaves the tab.** No network calls besides the app's own files. The CSP enforces it and the tests check it.
- **All personal-looking data in this repo is invented.** Fixtures come from `scripts/make-fixtures.ts`.
