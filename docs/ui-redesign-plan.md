# Redacty UI: paper and ink

The first redesign (a dark theme with a pixel mascot) was dropped because it read as generic and didn't earn trust.
This is the design that replaced it. The aim is a tool that looks like it was made by someone who cares about
documents, and that never claims more than it does.

## Principles

- **Paper and ink.** White paper, near-black ink, grey rules. Black is used only for redaction.
- **Colour always means state.** Highlighter yellow = a suggestion waiting for you. Green = a check passed.
  Red = an error. Blue = links and keyboard focus. Nothing is coloured for decoration.
- **Type.** Public Sans (self-hosted) for everything; IBM Plex Mono only for detected values, so digits are easy
  to compare. Sentence case, no all-caps labels.
- **Shape.** 4 px corners on controls. The only shadow is under the page.
- **One primary button per screen** (ink fill): Open PDF, Export redacted PDF, Create redacted PDF, Download.
- **Motion only answers you.** No loops or idle animation; a 120 ms fade on sheets, off under reduced motion.
- **Wordmark.** "Red" followed by a black bar: the product's one job, shown rather than described.

## Screens

| Screen | What it has |
|---|---|
| Home (case-file, Dec 2026) | Centred "Share what's needed. Nothing more.", one manila drop box, two parody samples, four pitch-deck slides with drawn infographics, FAQ, quirky footer with "Contact me" |
| Workspace top bar | Wordmark, Close, file name, page navigation, undo/redo, "How privacy works", "Export redacted PDF" |
| Tools bar | Select / Draw boxes, More tools (Add box, Clear page, Clear all), box count, zoom, Pages and Review toggles |
| Review list | Values in full, grouped by type with the reason ("checksum valid", "next to its label", "format matches"); checkboxes, Redact selected / Redact all, Next finding, Scan again (keeps your decisions) |
| Export dialog | Says exactly what will happen, warns about unreviewed suggestions with a "Review them" link, black-bar progress |
| Result | Verification report like a receipt: "N of 6 checks passed", each check with its result, Copy report. Download appears only when every check passes |
| Phone | Bottom bar (Pages, Draw, Undo, Review, Export); pages and review open as full-screen sheets |

## How it was checked

- Unit and browser tests (`npm test`, `npm run test:e2e`).
- The [avoid-ai-design](https://github.com/funboy322/avoid-ai-design) scanner (`detect.mjs`) on `src` and
  `index.html`: 0 findings.
- WCAG AA contrast for every text colour on every background it sits on (lowest: 5.3:1), and 3:1 for control
  outlines and the suggestion outline.
- Screenshots in [`screenshots/`](screenshots/). `node scripts/screenshots.mjs` retakes the full set at 1440, 1280, 768 and 390 px.

## Case-file round 2: micro-interactions

Each animation maps to one growth.design idea; all are off under reduced motion.

| Where | What moves | Idea |
| --- | --- | --- |
| Home drop box | Hovering previews a line going black | Feedforward |
| Home receipt | Checks tick in as it scrolls into view, then a "Passed" stamp lands | Labour illusion, peak-end |
| Opening a file | A page with a scanning line: "Reading it on this device" | Labour illusion |
| Drag a file anywhere | Gold marching-dash card | Feedback |
| New redaction box | Drawn left to right like a marker | Feedback loop |
| Review panel | Bar fills as findings are decided, turns teal at 100% | Goal gradient |
| Export | The three real stages tick off in order | Labour illusion (honest: real stages only) |
| Verification report | Rows print in turn, "Passed" stamp lands last; "Copied" confirms | Peak-end, feedback |
