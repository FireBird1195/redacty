import { useEffect, useRef, useState } from 'react';
import { displayedSizePt, fitWidthScale } from '../../geometry/viewport';
import { openPdf, type OpenedPdf } from '../../pdf/load';
import type { ExportResult } from '../../types/export';
import { PageView } from './PageView';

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

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-stone-100" role="dialog" aria-modal="true" aria-label="Redacted PDF preview">
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-white px-4 py-3">
        <div className="mr-auto min-w-0">
          <h2 className="font-semibold">Your redacted PDF is ready</h2>
          <p className="truncate text-sm text-stone-500">
            {result.fileName} · {result.pageCount} {result.pageCount === 1 ? 'page' : 'pages'} · {sizeLabel}
          </p>
        </div>
        <button type="button" onClick={onBack} className="rounded-lg px-4 py-2 text-stone-700 hover:bg-stone-100">
          Back to editing
        </button>
        <a
          href={url}
          download={result.fileName}
          data-testid="download"
          className="rounded-lg bg-stone-900 px-4 py-2 font-medium text-white hover:bg-stone-700"
        >
          Download
        </a>
      </div>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <section aria-label="Safety checks" className="border-b border-stone-200 bg-white p-4 text-sm md:w-80 md:shrink-0 md:overflow-y-auto md:border-r md:border-b-0" data-testid="verification">
          <h3 className="font-semibold">Checks on the new file</h3>
          <ul className="mt-2 space-y-2">
            {result.verification.checks.map((c) => (
              <li key={c.id} className="flex gap-2" data-check={c.id} data-passed={c.passed}>
                <span aria-hidden className={c.passed ? 'text-emerald-700' : 'text-red-700'}>
                  {c.passed ? '✓' : '✗'}
                </span>
                <span>
                  {c.label}
                  {c.detail && <span className="block text-xs text-stone-500">{c.detail}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs leading-relaxed text-stone-500">
            These checks confirm the file has no original text or hidden data. They can't tell whether you boxed
            everything sensitive. Look through every page before sharing.
          </p>
          {result.minDpi < 140 && (
            <p className="mt-2 text-xs text-amber-800">Some large pages were saved at {result.minDpi} DPI to fit your device's memory.</p>
          )}
        </section>
        <div ref={scroller} className="min-h-0 flex-1 overflow-auto" data-testid="preview-scroller">
          {doc && column > 0 && (
            <div className="flex flex-col items-center gap-4 py-4">
              {doc.info.pages.map((p) => {
                const scale = fitWidthScale(p, column);
                const s = displayedSizePt(p);
                return (
                  <div key={p.index} data-testid={`preview-page-${p.index + 1}`}>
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
