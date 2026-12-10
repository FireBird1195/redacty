import { useEffect, useRef, useState } from 'react';
import { displayedSizePt, fitWidthScale } from '../../geometry/viewport';
import { openPdf, type OpenedPdf } from '../../pdf/load';
import type { ExportResult } from '../../types/export';
import { PageView } from './PageView';
import { Mascot } from '../brand/Mascot';
import { btn } from '../kit';

interface Props {
  result: ExportResult;
  onBack: () => void;
}

/**
 * Final preview. It renders the OUTPUT file, not the editor overlay, so the
 * user sees exactly what the recipient will see.
 */
export function OutputPreview({ result, onBack }: Props) {
  const [doc, setDoc] = useState<OpenedPdf | null>(null);
  const [width, setWidth] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const [url] = useState(() => URL.createObjectURL(new Blob([result.bytes as BlobPart], { type: 'application/pdf' })));

  useEffect(() => {
    let live = true;
    let opened: OpenedPdf | null = null;
    openPdf(result.bytes, { fileName: result.fileName }).then((d) => {
      opened = d;
      if (live) setDoc(d);
      else void d.close();
    });
    return () => {
      live = false;
      void opened?.close();
    };
  }, [result]);

  // The download link points at an in-memory copy. Release it when leaving.
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const sizeKb = result.bytes.length / 1024;
  const sizeLabel = sizeKb > 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(sizeKb))} KB`;
  const column = Math.max(0, Math.min(width - 32, 760));
  // The pipeline refuses to hand back a file that fails a check, but the
  // screen never celebrates or offers a download unless every check passed.
  const passed = result.verification.passed && result.verification.checks.every((c) => c.passed);

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-void" role="dialog" aria-modal="true" aria-label="Redacted PDF preview">
      <div className="flex flex-wrap items-center gap-3 border-b border-line bg-navy px-4 py-3">
        <Mascot state={passed ? 'success' : 'error'} size={44} className="shrink-0" />
        <div className="mr-auto min-w-0">
          <h2 className="font-semibold">{passed ? 'Your document is ready to share.' : 'This file failed a safety check'}</h2>
          <p className="truncate font-mono text-xs text-muted">
            {result.fileName} · {result.pageCount} {result.pageCount === 1 ? 'page' : 'pages'} · {sizeLabel}
          </p>
        </div>
        <button type="button" onClick={onBack} className={btn.ghost}>
          Back to editing
        </button>
        {passed && (
          <a href={url} download={result.fileName} data-testid="download" className={btn.primary}>
            Download
          </a>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <section
          aria-label="Safety checks"
          className="max-h-[40vh] overflow-y-auto border-b border-line bg-navy p-4 text-sm md:max-h-none md:w-80 md:shrink-0 md:border-r md:border-b-0"
          data-testid="verification"
        >
          <h3 className="font-semibold">Checks on the new file</h3>
          <ul className="mt-3 space-y-2.5">
            {result.verification.checks.map((c) => (
              <li key={c.id} className="flex gap-2" data-check={c.id} data-passed={c.passed}>
                <span aria-hidden className={['font-mono', c.passed ? 'text-ok' : 'text-danger'].join(' ')}>
                  {c.passed ? '✓' : '✗'}
                </span>
                <span>
                  {c.label}
                  {c.detail && <span className="block text-xs text-muted">{c.detail}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs leading-relaxed text-muted">
            These checks confirm the file has no original text or hidden data. They can't tell whether you boxed
            everything sensitive. Look through every page before sharing.
          </p>
          {result.minDpi < 140 && (
            <p className="mt-2 text-xs text-byte">Some large pages were saved at {result.minDpi} DPI to fit your device's memory.</p>
          )}
        </section>
        <div ref={scroller} className="min-h-0 flex-1 overflow-auto bg-canvas" data-testid="preview-scroller">
          {doc && column > 0 && (
            <div className="flex flex-col items-center gap-5 py-5">
              {doc.info.pages.map((p) => {
                const scale = fitWidthScale(p, column);
                const s = displayedSizePt(p);
                return (
                  <div key={p.index} data-testid={`preview-page-${p.index + 1}`} className="shadow-[0_8px_30px_rgb(0_0_0/0.45)]">
                    <PageView proxy={doc.proxy} page={p} cssWidth={s.width * scale} cssHeight={s.height * scale} scale={scale} scrollRoot={scroller} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
