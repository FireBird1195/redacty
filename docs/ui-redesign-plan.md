# UI redesign: audit and plan

Response to the "Senior product designer" brief (10 December 2026). Status: **proposed, waiting for go-ahead on the
open decisions below.**

## Verdict

Yes: the brief makes sense and is viable without touching the PDF engine. The codebase already keeps the PDF logic
(`src/pdf`, `src/detect`, `src/export`, `src/geometry`, `src/state`) separate from the screens (`src/ui`, 15
components, about 2,000 lines). The redesign is a new visual layer and a new layout on top of the same state and
the same functions. No backend, no new coordinate model, no change to export or verification.

## Audit (Phase 1 of the brief)

| Area | Today | Fit with brief |
| --- | --- | --- |
| Stack | React 19, Vite 8, TypeScript, Tailwind 4, PDF.js 6 (legacy build), @cantoo/pdf-lib, Tesseract.js, zxing-wasm, Vitest, Playwright | Matches the brief's stack |
| Screens | Start (upload), password, editor, export dialog, output preview, privacy page | Same journey; needs restyle and a 3-panel layout |
| State | Reducers: viewer (page, zoom), editor (boxes + page edits, one undo history), document lifecycle, scans | Reused as is; UI reads real state only |
| Detection | Runs automatically on open; 23 categories; OCR on request; QR/barcodes after the text scan | Brief wants a "Scan" button; see decision 1 |
| Manual redaction | Draw, move, resize, keyboard; boxes stored as page fractions | Reused; only the look of boxes and handles changes |
| Export | Rasterize, burn, rebuild, 6 checks, preview of the real output, download | Reused; becomes the "Export → Verify" stages |
| Tests | 183 unit, 72 browser tests; browser tests find things by role, label and test id | Kept passing; new tests for new interactions |
| Fonts | System fonts | Space Grotesk, IBM Plex Mono and Press Start 2P are open-licence; they'd be **self-hosted** (the security policy blocks Google Fonts), about 150–250 KB |

## Where I'd adjust the brief

1. **Mascot shape.** A yellow circle with a wedge mouth eating dots *is* Pac-Man's silhouette, even if redrawn. I'll
   design BYTE to be clearly its own character: a chunky pixel blob with eyes and a horizontal "chomp" mouth with
   teeth, eating black redaction bars (our own visual language) rather than dots. No maze, no ghosts.
2. **"Proposed" vs "applied".** Nothing is truly removed until export (that's the point of the architecture), so the
   honest states are: *Found* (amber outline) → *Marked* (solid black, on screen) → *Removed* (in the exported file,
   after checks pass). The UI will use those words.
3. **Preview.** We already preview the *actual exported file*, which is stronger than previewing the editor. Before
   export there will be a "Review" step: thumbnails, unresolved-findings count, and a clear "ready / not ready" line.
4. **Masked values.** Findings will show `ABC•••••4Q` with a tap-to-reveal, as the brief suggests (good for shoulder
   surfing).
5. **Name.** Brand name, logo and mascot name move to one config file. "Redacty" stays the default until you pick.

## Open decisions

1. **Scanning: automatic or on a button?** Recommended: keep it automatic on open (it's local and takes seconds), with
   a visible status and a "Scan again" button. Nobody is forced through it: manual drawing works immediately.
2. **Dark workspace.** The brief's palette makes the app dark with white pages (like design tools). Fine by me;
   confirm you want dark for the start screen too.

## Plan (the brief's phases)

| Phase | Deliverable |
| --- | --- |
| 0 | OCR fix for photocopied ID cards (functionality before visuals) |
| 2 | Design tokens, fonts (self-hosted), brand config, BYTE component with 7 states and reduced-motion support |
| 3 | Upload-first home page |
| 4 | Workspace: top bar, left thumbnails, centre document, right findings, collapsible panels |
| 5 | Findings: grouped, masked, jump-to-location with highlight, next finding, BYTE states tied to real events |
| 6 | Review, export, verify screens; confirmations for Clear all and closing with work |
| 7 | Mobile (bottom bar, bottom sheets), tablet; screenshots at 1440, 1280, 768, 390; all tests green |

## Status (built)

All phases above are built. Decisions taken: scanning is automatic with "Scan again" (your choice); the start screen
is dark too (my assumption, easy to flip). Tests: 193 unit, 76 browser, all passing.

| Area | What changed |
| --- | --- |
| Design system | Tokens in `src/index.css` (`@theme`), shared classes in `src/ui/kit.ts`, fonts self-hosted via @fontsource, never inlined (CSP `font-src 'self'`) |
| BYTE | `src/ui/brand/Mascot.tsx`: 16x16 SVG pixel art, states idle, scanning, detecting, eating, thinking, success, error. Decorative (`aria-hidden`); all motion off under reduced motion |
| Workspace | Top bar (close, file, local-processing note, pages, undo/redo, Export redacted PDF), tools bar (Select / Draw boxes, Add box, Clear page, Clear all, zoom, panel toggles), left thumbnails, right findings |
| Findings | Masked values with Show values, Found / Marked / Ignored chips, Next finding, jump with pulse highlight, Scan again keeps decisions (finding ids are now stable) |
| Guardrails | Confirm before Clear all and before closing with unsaved work (logo too); browser warns on reload; success screen and Download only when every check passed |
| Phones | Bottom bar (Pages, Draw, Undo, Findings, Export) and bottom sheets; tablets start with panels closed |

Known issues: on phones the tools row scrolls sideways, so zoom can be off-screen at first; the box count is hidden
between 768 and 1023 px wide; icons are still text symbols.
