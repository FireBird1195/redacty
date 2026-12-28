# Launch kit

## LinkedIn post (draft)

> Ever "redacted" a PDF by drawing a black box over it? The text is often still there. Anyone can copy it out.
>
> I built Redacty, a free tool that removes information from PDFs properly, without uploading them anywhere.
>
> - Runs entirely in your browser. Switch off your Wi-Fi and it still works.
> - Suggests what to hide: PAN, Aadhaar, bank and demat numbers, phone, email, QR codes and more. You decide.
> - Rebuilds every page so nothing hidden survives, then checks the file before you download it.
>
> It's open source, so you can check every claim. Try it: https://redacty.tejaspande1195.workers.dev/
>
> Built as a product exercise: from the problem and principles to the spec, testing and launch. Case study in the
> comments. Feedback welcome, especially "it missed X".

## 20-second demo script (screen recording)

1. (0-3 s) Drop a fake payslip onto Redacty. Caption: "Nothing is uploaded."
2. (3-8 s) Suggestions appear with dashed outlines. Tap "Redact all". Caption: "It suggests, you decide."
3. (8-11 s) Draw one more box by hand over the salary.
4. (11-16 s) Export. The checklist ticks: no text, no metadata, no scripts. Caption: "Checked before download."
5. (16-20 s) Try to select text in the downloaded file: nothing. End card: "Redacty: free, private, open source."

Use the fake fixtures (`tests/fixtures/05-fake-pii.pdf`, `21-investment-statement.pdf`), never a real document.

## Interview prep: questions to expect

1. Why rebuild pages as images instead of deleting the text under the box?
2. How do you know the file never leaves the device? How could a user check?
3. Why not use AI to detect sensitive data?
4. How do you decide which suggestion types to add? How would you measure misses without seeing documents?
5. What does "Format + checksum" mean, and why doesn't PAN have it?
6. What did you cut, and why? (Peek, search-and-redact, AI detection.)
7. What would you change for a business customer? (Audit trail, policy presets, shared layouts. Batch files are already in.)
8. How did you test something you can't see users use? (Synthetic and adversarial fixtures, independent PDF engine.)
9. What's the biggest remaining risk? (A missed detection the user also misses; mitigated by review copy, not solved.)
10. How would you grow it? (LinkedIn launch, SEO for "redact PDF free", templates for common Indian documents.)
