# Deploying Redacty

The build is static files. `npm run build` puts everything in `dist/` (about 220 files, 22 MB, largest file 3.9 MB).

## Recommended: Cloudflare Pages (free)

Why: it sends the security headers in `dist/_headers` as real HTTP headers (CSP with `frame-ancestors`, HSTS,
no-referrer, nosniff). GitHub Pages can't send custom headers, so it only gets the CSP meta tag.

Free plan limits that matter (checked December 2026, https://developers.cloudflare.com/pages/platform/limits/):
20,000 files per site, 25 MiB per file, 500 builds a month, 1 build at a time. Redacty is well inside all of them.

Steps (needs your Cloudflare account):

1. Cloudflare dashboard > **Workers & Pages** > **Create application**. At the bottom, choose **Continue to Pages** (or
   **Get started** under Pages), then **Import an existing Git repository**. Steps checked December 2026:
   https://developers.cloudflare.com/pages/get-started/git-integration/
2. Choose GitHub, allow Cloudflare to see `FireBird1195/redacty`, pick it, **Begin setup**.
3. Production branch: `main`. Framework preset: None. Build command: `npm run build`. Build output directory: `dist`.
4. Environment variable: `NODE_VERSION` = `24` (the same as CI).
5. **Save and Deploy**. You get `https://<project>.pages.dev`. Every push to `main` redeploys. A custom domain is optional.

The repository has no `functions/` folder, so Pages runs no server code for this site. Keep it that way.

If Cloudflare opens the newer **Workers** setup instead of Pages, that works too: the repository has a
`wrangler.jsonc` that serves `dist/` as static files with no server code, and Workers apply `dist/_headers` the
same way (https://developers.cloudflare.com/workers/static-assets/headers/). Use build command `npm run build`,
deploy command `npx wrangler deploy`, variable `NODE_VERSION` = `24`, and leave Cloudflare Access off (it would
put a sign-in in front of the public site). Checked with `npx wrangler deploy --dry-run`: 248 files, no bindings.

After deploying, check:

- https://securityheaders.com with your URL: expect CSP (with `frame-ancestors`), HSTS, X-Content-Type-Options, Referrer-Policy and more.
- In the Pages project, Settings > Functions should show no functions.
- Open the site, DevTools > Network, redact a file: only requests to your own domain.
- Turn off Wi-Fi after the start screen loads: opening, redacting and exporting still work.

## Not for the public launch: GitHub Pages

The public site must be on a host that sends `dist/_headers` (Cloudflare Pages or Netlify), and must not have any
server functions turned on: the privacy promise relies on the site being plain files. GitHub Pages is fine for a
private preview only. It works because the build uses relative paths. You lose the header-based protections (framing protection, HSTS
settings); the CSP still applies through the meta tag.
