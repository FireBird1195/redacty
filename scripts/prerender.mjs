// Last step of the build. Writes the start screen into dist/index.html as
// plain HTML, and makes dist/404.html from the same shell.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bundle = join(root, 'node_modules', '.tmp', 'prerender');
const { home, notFound, structuredData } = await import(pathToFileURL(join(bundle, 'prerender.js')).href);

const shell = readFileSync(join(root, 'dist', 'index.html'), 'utf8');
const EMPTY = '<div id="root"></div>';

/** Replaces exactly one match, and stops the build if the shell no longer has it. */
function swap(html, find, replacement) {
  const parts = html.split(find);
  if (parts.length !== 2) throw new Error(`prerender: expected one ${find} in dist/index.html, found ${parts.length - 1}`);
  return parts.join(replacement);
}

const description = shell.match(/<meta\s+name="description"\s+content="([^"]+)"/)[1];
// "<" is escaped so no text can ever close the script tag early.
const json = JSON.stringify(structuredData(description)).replaceAll('<', '\\u003c');
let index = swap(shell, EMPTY, `<div id="root">${home()}</div>`);
index = swap(index, '</head>', `  <script type="application/ld+json">${json}</script>\n  </head>`);
writeFileSync(join(root, 'dist', 'index.html'), index);

// The 404 page needs no script, and must not be indexed or previewed as the
// home page. It is shown at any address, however deep, so its own links start
// from the top of the site.
const missing = swap(shell, EMPTY, `<div id="root">${notFound()}</div>`)
  .replace(/<title>[^<]*<\/title>/, '<title>Page not found | Redacty</title>')
  .replace(/\s*<!-- share:start -->[\s\S]*<!-- share:end -->/, '\n    <meta name="robots" content="noindex" />')
  .replace(/\s*<meta\s+name="description"[^>]*>/, '')
  .replace(/\s*<noscript>[\s\S]*?<\/noscript>/, '')
  .replace(/\s*<script type="module"[^>]*><\/script>/, '')
  .replace(/\s*<link rel="modulepreload"[^>]*>/g, '')
  .replace(/(href|src)="\.\//g, '$1="/');
if (/<script|og:|canonical/.test(missing)) throw new Error('prerender: the 404 page still holds something meant for the home page');
writeFileSync(join(root, 'dist', '404.html'), missing);

rmSync(bundle, { recursive: true, force: true });
console.log('Wrote the start screen into index.html, and 404.html');
