// Copies PDF.js runtime assets (character maps, standard fonts, WebAssembly
// decoders, ICC colour profiles) from node_modules into public/pdfjs/.
//
// Why: by default PDF.js may try to fetch these from a CDN. Redacty must never
// make third-party requests, so we serve them from our own origin instead.
// They are copied (not committed) so they always match the installed version.
import { cpSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'pdfjs-dist');
const dest = join(root, 'public', 'pdfjs');

if (!existsSync(src)) {
  console.error('pdfjs-dist is not installed. Run npm install first.');
  process.exit(1);
}

rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(join(src, dir), join(dest, dir), { recursive: true });
}
console.log('Copied PDF.js assets to public/pdfjs/');
