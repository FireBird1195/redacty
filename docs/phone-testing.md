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

Deploy to Cloudflare Pages (steps in `docs/deploy.md`). You get an `https://…pages.dev` link that works on any phone,
on mobile data too, with every feature on. Share it with friends for testing before you announce.

## Phone checklist (10 minutes)

Use only the samples or the fake files in `tests/fixtures/`, never a real document.

| # | Do this | You should see |
|---|---------|----------------|
| 1 | Open the site | "Share what's needed. Nothing more.", one big "Choose a PDF" box, no sideways scrolling |
| 2 | Tap "sample payslip" | The payslip opens; "Review" at the bottom shows a red 10 |
| 3 | Tap Review, then "Redact all 10", then Done | 10 black boxes on the page |
| 4 | Tap Draw, then drag a finger across "Senior Associate" | A new box appears; the count goes to 11 |
| 5 | Tap Undo | The box you drew disappears |
| 6 | Swipe the tool strip under the top bar | Turn left/right, Black out, Clear page, Leave out, Add box, Clear all, each with a label |
| 7 | Tap Export, then "Create redacted PDF" | Three steps tick off, then "Case closed" with 6 of 6 checks passed |
| 8 | Tap Download | The file lands in your phone's Downloads; open it and try to select text: nothing |
| 9 | Open a scan (Adobe Scan or a photo PDF of a fake document) | "Reading text in images" progress, then suggestions marked "read from an image" |
| 10 | Turn on airplane mode after the page loads, then repeat 2 to 8 | Everything still works |
| 11 | Rotate the phone | The page re-fits the screen |

If something fails, note the step number, the phone and browser, and a screenshot of the screen (not of a real
document).
