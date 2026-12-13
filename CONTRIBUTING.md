# Contributing

Thanks for taking a look. Bug reports, missed detections and small fixes are all welcome.

## Setup

```bash
npm install
npm run dev
```

Node.js 22.22.2+ or 24.15+ (see `engines` in package.json). New to the code? Read the [code tour](docs/code-tour.md) first.

## Before you open a pull request

```bash
npm run lint
npm run typecheck
npm test
npm run test:e2e   # needs: npx playwright install chromium
```

CI runs the same steps. A pull request should pass all of them.

## Ground rules

1. **Never use real documents or real personal data**, not in tests, issues or screenshots. Generate fake data with
   `npm run fixtures` or the scripts in `scripts/`.
2. **No network calls.** Don't add analytics, CDNs, fonts from other sites or anything that phones home. The privacy
   tests will fail, and they're right to.
3. **Suggestions stay suggestions.** Nothing gets redacted without the user choosing it.
4. **New detection rules need tests**, including decoys that must not match (amounts, dates, invoice numbers). Run
   `npm run score` and make sure recall and precision don't drop.
5. **Write copy for normal people.** Short sentences, no jargon, no blame.

## Reporting a missed detection

Open an issue with the kind of detail that was missed and a made-up example in the same format. Never paste the real
value.
