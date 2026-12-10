# Redacty

Privacy-first PDF redaction that runs entirely in your browser. Your file is never uploaded.

> Status: in development (Phase 4 of 7: manual boxes and automatic suggestions). Export of redacted PDFs is not built yet.

## Run it locally (Windows, macOS or Linux)

Requires Node.js 22.13 or newer.

```bash
npm install          # also copies PDF.js assets into public/pdfjs
npm run dev          # open the URL it prints, e.g. http://localhost:5173
```

## Tests

```bash
npm test                         # unit + integration tests (Vitest)
npx playwright install chromium  # once
npm run test:e2e                 # builds, then runs browser tests (Playwright)
npm run fixtures                 # regenerate the synthetic test PDFs
```

## How privacy is enforced

- PDFs are read with the browser File API and processed in memory, in this tab.
- There is no backend. The production build ships a Content Security Policy with
  `connect-src 'self'`, so the browser blocks requests to any other server.
- PDF.js assets (worker, fonts, character maps) are served from our own origin, never a CDN.
- Automated tests record every network request while a PDF containing fake sensitive data is
  opened, and fail on any third-party request or upload.

Design and threat model: [docs/phase-1-spec.md](docs/phase-1-spec.md).

## License

MIT
