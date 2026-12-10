import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

/**
 * Content Security Policy: the browser-enforced version of "your file never
 * leaves your device".
 *
 * connect-src 'self' means scripts on this page can only talk to our own
 * origin, and our origin only serves static files. Even if a dependency tried
 * to upload something, the browser would block it.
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
  };
}

export default defineConfig({
  // Relative base so the same build works at a domain root or a sub-path
  // (e.g. username.github.io/redacty/) without reconfiguration.
  base: './',
  plugins: [react(), tailwindcss(), contentSecurityPolicy()],
  build: {
    // Keep the source maps out of production; they are not needed by users.
    sourcemap: false,
  },
});
