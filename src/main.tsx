import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// The start screen shows first; then, while the user picks a file, the editor,
// PDF engine and PDF writer download in the background from our own site.
// This keeps Redacty working if the connection drops after the page loads.
const warmUp = () => {
  void import('./ui/components/Viewer');
  void import('./pdf/load');
  // Start the PDF engine's background worker too, so its file is fetched now.
  void import('./pdf/pdfjs').then((m) => m.getSharedWorker());
  void import('./export/exportPipeline');
};
if ('requestIdleCallback' in window) window.requestIdleCallback(warmUp, { timeout: 2000 });
else setTimeout(warmUp, 500);
