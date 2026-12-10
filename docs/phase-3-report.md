# Redacty: Phase 3 Report (Manual Redaction Engine)

## 1. What we built
You can now draw black boxes over any part of any page with a mouse or a finger, select them, delete them, undo and redo, and clear a page or the whole document. Boxes stay exactly on the same words when you zoom, resize the window, rotate your phone, or view a rotated page. Every box is stored in a form that the export step (Phase 5) can turn into exact pixels.

Boxes still only exist on screen. Nothing is burned into a file yet. That's Phase 5.

## 2. How it works

### The coordinate model (the heart of this phase)
There are four ways to describe "where" something is on a page:

| Space | Example | Used for |
|---|---|---|
| PDF points | "100 pt from the left, 700 pt from the **bottom**" | What PDF.js reports for text (Phase 4) |
| **Stored: page fractions, unrotated** | "x = 0.17, y = 0.14 of the page as saved in the file" | **The one place boxes are saved** |
| Displayed fractions | Same, but after the page's rotation is applied | What the pointer gives us on screen |
| Pixels | "312 px from the left of this canvas" | Drawing on screen and export. Never saved. |

When you draw: pointer position → displayed fraction → un-rotate → **stored**.
When we show a box: stored → rotate → displayed fraction → CSS percentages (`left: 17%`).

Because boxes are positioned with **percentages**, the browser scales them along with the page. Zoom and resizing literally cannot move a box relative to the text. For export, `toCanvasPixels()` multiplies the same stored numbers by the export resolution.

**Why "unrotated"?** If a page is displayed turned 90°, a box drawn on it is stored as it would sit on the page *before* turning. Rotation becomes a display detail handled in one function, and the export can never disagree with the screen.

### Undo and redo
Think of a stack of photocopies of the box list. Every change files the current copy into "past". Undo takes the latest copy back out and puts the current one into "future". Redo does the reverse. Doing something new after an undo throws away "future", the same as in Word. Clicking a box (selection) is deliberately *not* recorded, so undo brings back boxes, not clicks. History is capped at 200 steps.

### Mouse vs touch
Pointer Events handle mouse, finger and pen with one piece of code. The tricky part on phones is that a finger drag usually *scrolls*. So there's a **Draw boxes** toggle:
- On: `touch-action: none` tells the browser "a drag here draws".
- Off: drags scroll normally, and taps still select boxes.

Mouse users start with drawing on. Touch users start with it off, so they can scroll first.

### Boxes are solid black in the editor
An early version used 80% black so you could see the text underneath. On review, that looked like the fake redaction we're trying to prevent: the text was still readable through the box. Now boxes are 100% black, so what you see is what you'll get.

## 3. Important files

| File | Purpose |
|---|---|
| `src/types/redaction.ts` | `NormalizedRect` and `RedactionRect`: the stored shape of a box |
| `src/geometry/coords.ts` | Every coordinate conversion: rotation, screen → page, PDF points → page, page → export pixels |
| `src/state/redactionReducer.ts` | Boxes plus undo/redo history, as a pure, tested function |
| `src/ui/components/RedactionLayer.tsx` | Transparent layer over each page: drawing, selecting, deleting |
| `src/ui/components/Viewer.tsx` | Adds the redaction toolbar and keyboard shortcuts |
| `src/ui/components/PageView.tsx` | Now hosts the redaction layer on top of the canvas |
| `tests/unit/coords.test.ts`, `tests/unit/redactionReducer.test.ts` | Maths and history tests |
| `tests/e2e/redaction.spec.ts`, `rotation.spec.ts`, `mobile.spec.ts` | Browser tests for drawing, zoom, resize, rotation, touch |

## 4. Tests executed (actual results, 10 Dec 2026, Chrome on Linux, production build)
- **Vitest: 67 of 67 passed** (31 new): rotation corner mapping for 0/90/180/270; rotation round-trips; size swap on sideways pages; drag in any direction; clamping to the page; screen → page independent of zoom and scroll; PDF points → page including offset page boxes; page → export pixels at any scale; undo/redo, redo branch discarded, history cap, delete, clear page, clear all, no-ops don't pollute history, selection excluded from history.
- **Playwright: 34 of 34 passed, twice in a row** (16 new):
  - Mouse drawing stores the expected fractions (within 0.4% of the page).
  - Boxes stay in place relative to the page through 8 zoom steps (50% to 200%) and a window resize from 1280 to 520 px wide.
  - **Rotation is checked against PDF.js itself.** On each of the 4 rotated fixture pages, the pixel where *our* maths says the red marker is displayed really is red on the rendered canvas. A box drawn around the marker on all 4 pages is stored at the same spot on the unrotated page.
  - Undo/redo by button and keyboard, clear page (other pages untouched), clear all and undo it, delete by × button and by the Delete key, and no boxes when drawing is off.
  - **Real touch events** (sent through Chrome's touch input): a finger drag draws a box in draw mode, and scrolls the page (no box) in scroll mode.
- Problems found and fixed by testing: a browser test couldn't draw on part of a page that was off-screen (a test bug: the helper now scrolls first), and the see-through boxes (design fix above).
- Type check, lint: clean.

**Not verified:** real phones and tablets, a stylus, Firefox, Safari.

## 5. Known limitations
- Boxes can't be moved or resized yet, only deleted and redrawn. Planned for Phase 6 polish.
- No keyboard-only way to *draw* a box (keyboard users can select and delete). An accessibility gap to address in Phase 6.
- On phones the toolbar takes two rows.
- Boxes are lost if you close the file (by design for now; the opt-in "Remember my boxes" is P1).

## 6. Product vs engineering trade-offs
- **Draw-mode toggle on touch:** one extra tap for phone users, in exchange for not hijacking scrolling. The alternative (long-press to draw) is harder to discover.
- **Solid black boxes:** harder to align precisely over text, but never misleading. Trust beat convenience. Move/resize handles will recover the precision.
- **Snapshot history instead of storing "commands":** uses a little more memory, but it's far simpler and can't get out of sync. Boxes are tiny, so memory isn't a real concern.

## 7. What you should be able to explain in an interview
- Why boxes are stored as page fractions on the unrotated page, and the one-sentence version: "positions are stored relative to the page, not the screen."
- How we *proved* the rotation maths: we compared it against the PDF.js renderer's actual pixels, using a formula written independently of the app code.
- Why touch needs a draw/scroll mode.
- How undo/redo works (past / present / future).
- The design decision to make boxes fully opaque, and why it's a trust decision.

## 8. Your test checklist
1. `git pull`, then `npm install`, then `npm run dev`.
2. Open `05-fake-pii.pdf`, draw boxes over the PAN and Aadhaar, zoom to 300% and back: the boxes don't move off the text.
3. Ctrl+Z / Ctrl+Shift+Z, Clear page, Clear all, then Undo.
4. Click a box, then press Delete or tap the ×.
5. Open `03-rotated-pages.pdf` and draw on the sideways pages.
6. On your phone (`npm run dev -- --host`): tap **Draw boxes**, draw with a finger, turn it off and scroll.

## 9. Interview questions
1. **Technical:** A user zooms to 300% on a phone, draws a box over their PAN, then rotates the phone to landscape. Walk through why the box stays on the PAN, naming the coordinate spaces involved.
2. **PM:** We made boxes fully black even though semi-transparent ones are easier to align. A user complains: "I can't see what I'm covering." How do you respond, and what would you build?
