import { StrictMode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { CrashGuard } from './ui/components/CrashGuard';

// The built page already holds the start screen as plain HTML (see
// scripts/prerender.mjs). This swaps in the working one, in one go, so there
// is never a moment where the buttons on screen are the ones that do nothing.
const root = createRoot(document.getElementById('root')!);
flushSync(() =>
  root.render(
    <StrictMode>
      <CrashGuard>
        <App />
      </CrashGuard>
    </StrictMode>,
  ),
);

// The start screen shows first; then, while the user picks a file, the editor,
// PDF engine and PDF writer download in the background from our own site.
// This keeps Redacty working if the connection drops after the page loads.
const warmUp = () => {
  void import('./ui/files/Workspace');
  void import('./pdf/load');
  // Start the PDF engine's background worker too, so its file is fetched now.
  void import('./pdf/pdfjs').then((m) => m.getSharedWorker());
  void import('./export/combinedPdf');
  // The QR code reader runs on every file, so fetch it now too.
  void import('./detect/barcodes').then((m) => m.warmBarcodeReader()).catch(() => {});
  // The image reader (OCR) is about 31 MB with its Hindi part, so it is fetched early only on a
  // computer that hasn't asked browsers to save data. Phones get it the first
  // time an image needs reading, and the app says so if that happens offline.
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (!conn?.saveData && window.matchMedia('(pointer: fine)').matches) {
    void import('./ocr/ocr').then((m) => m.prepareHindiReader()).catch(() => {});
  }
};
if ('requestIdleCallback' in window) window.requestIdleCallback(warmUp, { timeout: 2000 });
else setTimeout(warmUp, 500);
