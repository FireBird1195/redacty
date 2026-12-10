# Usability test plan

Five short sessions, one person each, about 20 minutes. Use only the invented documents in `public/sample/` and
`tests/fixtures/`. Never ask anyone to bring a real document.

The main question: **can people hide what they should and keep what the recipient needs?** Knowing what *not* to
redact matters as much as knowing what to redact.

## Who

People who have recently been asked for "just a copy" of something: renting a flat, a new job, a loan, a visa. At
least two of the five should mainly use a phone.

## Tasks

Read the scenario aloud, hand over the device, and don't help. Note where they hesitate.

| # | Scenario | Document | What we learn |
| --- | --- | --- | --- |
| 1 | "A landlord wants proof you're paid. Share your payslip, but nothing they don't need." | sample payslip | Can a first-timer finish without help? |
| 2 | "HR needs your name and PAN, but not your address or bank details." | sample payslip | Do they understand suggestions aren't instructions? Do they keep the name and PAN? |
| 3 | "This is a scanned ID. Send it with the number hidden." | `07-scanned-image-only.pdf` | Do they notice the scan warning and check the page themselves? |
| 4 | "Hide the account number on every page, and black out page 3 completely." | `02-multi-page.pdf` | Can they work across pages and draw their own boxes? |
| 5 | "Send the result to yourself on WhatsApp." Then: "What did the check at the end tell you?" | any | Do they find Send it? Do they understand the report proves the file is clean, not that they boxed everything? |

## What to measure

- Finished without help (yes or no) for each task
- Time to the first box
- Details that should have been hidden but weren't (misses)
- Details the recipient needed that were hidden anyway (over-redaction)
- Whether the exported file was downloaded or shared
- In their own words: what the 6 checks mean

## After each session

Ask: "What would make you trust this more?" and "Was anything confusing?" Write down quotes, not interpretations.

## Done when

All five sessions are written up in `docs/usability-results.md`, with each problem rated (blocks the task, slows
it down, or cosmetic) and a decision for each.
