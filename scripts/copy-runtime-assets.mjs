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

// OCR (Tesseract) runtime: worker script, the LSTM engine builds (one is
// picked per device based on its CPU features), and English language data.
// Served from our own origin, loaded only when the user asks for OCR.
const ocrDest = join(root, 'public', 'ocr');
rmSync(ocrDest, { recursive: true, force: true });
mkdirSync(join(ocrDest, 'core'), { recursive: true });
mkdirSync(join(ocrDest, 'lang'), { recursive: true });
const nm = join(root, 'node_modules');
cpSync(join(nm, 'tesseract.js', 'dist', 'worker.min.js'), join(ocrDest, 'worker.min.js'));
for (const f of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js']) {
  cpSync(join(nm, 'tesseract.js-core', f), join(ocrDest, 'core', f));
}
cpSync(join(nm, '@tesseract.js-data', 'eng', '4.0.0_best_int', 'eng.traineddata.gz'), join(ocrDest, 'lang', 'eng.traineddata.gz'));
console.log('Copied OCR assets to public/ocr/');

// Barcode and QR reader (zxing-wasm). The library would fetch this from a CDN
// by default; we serve it ourselves and point the library at it.
const barcodeDest = join(root, 'public', 'barcode');
rmSync(barcodeDest, { recursive: true, force: true });
mkdirSync(barcodeDest, { recursive: true });
cpSync(join(nm, 'zxing-wasm', 'dist', 'reader', 'zxing_reader.wasm'), join(barcodeDest, 'zxing_reader.wasm'));
console.log('Copied barcode reader to public/barcode/');
