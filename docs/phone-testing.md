# Testing Redacty on your phone

## Quickest: your own Wi-Fi (5 minutes)

Use the **production build**, not `npm run dev`. The dev server behaves differently: it runs some code twice, and it
was behind the "download does nothing" bug.

1. On your computer, in the project folder:
   ```
   npm run build
   npx vite preview --host --port 4173
   ```
2. It prints a `Network:` address such as `http://192.168.31.110:4173`. Open that on your phone (same Wi-Fi).
3. If the phone can't reach it, allow Node through your computer's firewall for private networks.

Two things behave differently over a plain `http://192.168…` address, because browsers switch off some features on
pages that aren't https:
- "Copy report" can't use the clipboard.
- "Remember my boxes" can't recognise the same file again.

Everything else, including opening, redacting, reading scans, exporting and downloading, works.

## Best: a real https link (15 minutes, free)

It is live at https://redacty.tejaspande1195.workers.dev/ (Cloudflare Workers; steps in `docs/deploy.md`). It works on any phone,
on mobile data too, with every feature on. Share it with friends for testing before you announce.

## Phone checklist (10 minutes)

Use only the samples or the fake files in `tests/fixtures/`, never a real document.

| # | Do this | You should see |
|---|---------|----------------|
| 1 | Open the site | "Share what's needed. Nothing more.", one big "Choose a PDF" box, no sideways scrolling |
| 2 | Tap "sample payslip" | The payslip opens. Top bar: Undo and Redo on the left; Review (red 10) and the gold download icon on the right. Tools at the bottom |
| 3 | Tap Review | The page scrolls to the first suggestion and outlines it; a card at the bottom says what it is, "1 of 10" |
| 3b | Tap "Black it out", then "Keep visible", then swipe the card sideways | Each choice moves to the next one; the page follows the card. Then tap "Redact all" and the tick |
| 4 | Drag a finger sideways across "Senior Associate" (no mode to switch on) | A new box appears |
| 4b | Swipe up and down on the page itself | The pages scroll; nothing is drawn |
| 4c | Tap the new box, then tap an empty part of the page | The box gets handles and a ×; the tap elsewhere lets it go |
| 5 | Tap Undo (top left), then Redo | The box disappears, then comes back |
| 6 | Swipe the tool strip at the bottom | Add box and Clear all, then Rotate left/right and Black out page. One remove choice only |
| 6b | Open a PDF with several pages and tap "Page 1 of N" above the tools | Pages slide up: "Go to page" box, the pages in a row, and "Remove page 1". Type a number and Go |
| 7 | Tap the gold download icon, then "Create redacted PDF" | Three steps tick off, then "Ready to share" |
| 8 | Nothing to tap: the file saves itself. Scroll down the pages; tap the 6/6 shield, then the share icon | The file is in Downloads; the pages scroll down; the report opens full screen; share opens the phone's share menu |
| 9 | Open a scan (Adobe Scan or a photo PDF of a fake document) | "Reading text in images" progress, then suggestions marked "read from an image" |
| 10 | Turn on airplane mode after the page loads, then repeat 2 to 8 | Everything still works |
| 11 | Rotate the phone | The page re-fits the screen |

If something fails, note the step number, the phone and browser, and a screenshot of the screen (not of a real
document).
