# Deploying Redacty

The build is static files. `npm run build` puts everything in `dist/` (about 220 files, 22 MB, largest file 3.9 MB).

## Recommended: Cloudflare Pages (free)

Why: it sends the security headers in `dist/_headers` as real HTTP headers (CSP with `frame-ancestors`, HSTS,
no-referrer, nosniff). GitHub Pages can't send custom headers, so it only gets the CSP meta tag.

Free plan limits that matter (checked December 2026, https://developers.cloudflare.com/pages/platform/limits/):
20,000 files per site, 25 MiB per file, 500 builds a month, 1 build at a time. Redacty is well inside all of them.

Steps (needs your Cloudflare account):

1. Cloudflare dashboard > Workers & Pages > Create > Pages > Connect to Git > pick `FireBird1195/redacty`.
2. Framework preset: None. Build command: `npm run build`. Output directory: `dist`.
3. Environment variable: `NODE_VERSION` = `22`.
4. Deploy. You get `https://<project>.pages.dev`. A custom domain is optional.

After deploying, check:

- https://securityheaders.com with your URL: expect CSP, X-Frame-Options, HSTS, Referrer-Policy and more.
- Open the site, DevTools > Network, redact a file: only requests to your own domain.
- Turn off Wi-Fi after the start screen loads: opening, redacting and exporting still work.

## Not for the public launch: GitHub Pages

The public site must be on a host that sends `dist/_headers` (Cloudflare Pages or Netlify), and must not have any
server functions turned on: the privacy promise relies on the site being plain files. GitHub Pages is fine for a
private preview only. It works because the build uses relative paths. You lose the header-based protections (framing protection, HSTS
settings); the CSP still applies through the meta tag.
