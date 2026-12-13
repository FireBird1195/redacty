# Security policy

Redacty exists to keep private details private, so security bugs are the most important bugs.

## What counts

- Any way text, metadata or hidden content from the original file survives into the exported PDF.
- Any network request that carries file contents, or any request to a site other than Redacty's own.
- A box that ends up in a different place in the export than on screen.
- Anything stored in the browser that the app says it doesn't store.
- Script injection through a file, file name or PDF content.

## How to report

Please don't open a public issue for these. Use GitHub's
[private vulnerability reporting](https://github.com/firebird1195/redacty/security/advisories/new) instead.

Include the steps, the browser, and a test file built from fake data. You'll get a reply within a few days, and
credit in the fix if you want it.

## How it's defended

The threat model is in [docs/phase-1-spec.md](docs/phase-1-spec.md) and summarised in
[docs/architecture.md](docs/architecture.md#threat-model-summary).
