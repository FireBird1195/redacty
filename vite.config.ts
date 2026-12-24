import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import { BRAND } from './src/brand.ts';

/**
 * Content Security Policy: the browser-enforced version of "your file never
 * leaves your device".
 *
 * connect-src 'self' means scripts on this page can only talk to our own
 * origin: the browser blocks any attempt to reach another site. It does NOT
 * stop a request to our own origin, so the second half of the promise is
 * that the origin is plain static files with nothing that accepts an upload
 * (no server code, no functions), and the browser tests fail on any request
 * that isn't a body-less GET. The policy and the static host together keep
 * the file on the device; neither alone would.
 *
 * It is injected only into the production build, because Vite's dev server
 * needs inline scripts and a WebSocket for hot reloading.
 * (A host that supports response headers can send the same policy as a
 * header too, which is stronger; see docs.)
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  // 'wasm-unsafe-eval' lets PDF.js run its bundled WebAssembly image decoders.
  // It does NOT allow eval() of JavaScript.
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "connect-src 'self'",
  "img-src 'self' blob: data:",
  "style-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'redacty-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<!-- CSP -->',
        `<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}" />`,
      );
    },
    // Hosts like Cloudflare Pages and Netlify read a _headers file and send
    // these as real HTTP headers, which are stronger than the meta tag: they
    // also stop other sites from framing Redacty (clickjacking).
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: HEADERS_FILE });
    },
  };
}

// "! NEL" and "! Report-To" ask Cloudflare to drop its own network-error
// reporting headers, which would let the browser send failed-request reports
// (addresses only, never file contents) to Cloudflare. Hosts that don't add
// them ignore these lines.
const ISOLATION_HEADERS = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };

export const HEADERS_FILE = `/*
  Content-Security-Policy: ${CONTENT_SECURITY_POLICY}; frame-ancestors 'none'
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
  Strict-Transport-Security: max-age=31536000
  ! NEL
  ! Report-To

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;

/** Puts the site's full address where search engines and link previews need it. */
function siteAddress(): Plugin {
  return {
    name: 'redacty-site-address',
    transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', BRAND.url),
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\n\nSitemap: ${BRAND.url}sitemap.xml\n` });
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${BRAND.url}</loc></url>\n</urlset>\n`,
      });
    },
  };
}

export default defineConfig(({ isSsrBuild }) => ({
  // Relative base so the same build works at a domain root or a sub-path
  // (e.g. username.github.io/redacty/) without reconfiguration.
  base: './',
  // The image reader's thread imports its runtime and models as modules.
  worker: { format: 'es' },
  // "Cross-origin isolated", as on the live site (see HEADERS_FILE): lets the
  // image reader use several processor cores. Also set here so local runs
  // and tests behave the same.
  server: { headers: ISOLATION_HEADERS },
  preview: { headers: ISOLATION_HEADERS },
  plugins: [react(), tailwindcss(), siteAddress(), contentSecurityPolicy()],
  build: {
    // The second, build-time-only pass (src/prerender.tsx) needs no public files.
    copyPublicDir: !isSsrBuild,
    // Keep the source maps out of production; they are not needed by users.
    sourcemap: false,
    // Never inline fonts as data: URLs; the security policy only allows
    // fonts from our own site.
    assetsInlineLimit: (file) => (/\.(woff2?|ttf)$/.test(file) ? false : undefined),
  },
}));
