import { useEffect, useRef, useState } from 'react';
import { displayedSizePt, fitWidthScale } from '../../geometry/viewport';
import { openPdf, type OpenedPdf } from '../../pdf/load';
import type { ExportResult } from '../../types/export';
import { PageView } from './PageView';
import { btn } from '../kit';
import { BRAND } from '../../brand';
import { Icon } from '../Icon';
import type { VerificationCheck } from '../../types/export';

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
  const column = Math.max(0, Math.min(width - 48, 760));
  // The pipeline refuses to hand back a file that fails a check, but this
  // screen never offers a download unless every check passed.
  const checks = result.verification.checks;
  const passedCount = checks.filter((c) => c.passed).length;
  const passed = result.verification.passed && passedCount === checks.length;
  const [copied, setCopied] = useState(false);

  async function copyReport() {
    const text = [
      `Verification report for ${result.fileName}`,
      `${result.pageCount} ${result.pageCount === 1 ? 'page' : 'pages'}, ${sizeLabel}, checked ${new Date().toLocaleString()}`,
      ...checks.map((c) => `${c.passed ? 'PASS' : 'FAIL'}  ${CHECK_NAMES[c.id] ?? c.label}: ${resultText(c)}`),
      `${passedCount} of ${checks.length} checks passed. Checked in the browser by ${BRAND.name}.`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-paper" role="dialog" aria-modal="true" aria-label="Redacted PDF preview">
      <div className="flex flex-wrap items-center gap-3 border-b border-rule px-4 py-3 sm:px-6">
        <div className="mr-auto min-w-0">
          <h2 className="text-lg font-semibold">{passed ? 'Your document is ready to share.' : 'This file failed a safety check'}</h2>
          <p className="truncate text-[13px] text-ink-2">
            {result.fileName}, {result.pageCount} {result.pageCount === 1 ? 'page' : 'pages'}, {sizeLabel}
          </p>
        </div>
        <button type="button" onClick={onBack} className={btn.quiet}>
          Back to editing
        </button>
        {passed && (
          <a href={url} download={result.fileName} data-testid="download" className={btn.primary}>
            <Icon name="download" className="size-[18px]" />
            Download
          </a>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* The verification report reads like a receipt: what was checked, and what was found. */}
        <section
          aria-labelledby="report-title"
          className="max-h-[45vh] shrink-0 overflow-y-auto border-b border-rule p-4 sm:p-6 md:max-h-none md:w-[380px] md:border-r md:border-b-0"
          data-testid="verification"
        >
          <h3 id="report-title" className="font-semibold">
            Verification report
          </h3>
          <p className={['mt-1', passed ? 'text-pass' : 'text-error'].join(' ')}>
            {passedCount} of {checks.length} checks passed
          </p>
          <p className="mt-1 text-[13px] text-ink-2">The new file was reopened in this tab and tested before you could download it.</p>
          <dl className="mt-4 border-t border-rule">
            {checks.map((c) => (
              <div key={c.id} className="flex gap-3 border-b border-rule py-2.5" data-check={c.id} data-passed={c.passed}>
                <span className={['mt-0.5 shrink-0', c.passed ? 'text-pass' : 'text-error'].join(' ')}>
                  <Icon name={c.passed ? 'check' : 'cross'} className="size-[18px]" />
                  <span className="sr-only">{c.passed ? 'Passed' : 'Failed'}</span>
                </span>
                <div className="min-w-0">
                  <dt className="font-medium">{CHECK_NAMES[c.id] ?? c.label}</dt>
                  <dd className={c.passed ? 'text-ink-2' : 'text-error'}>{resultText(c)}</dd>
                </div>
              </div>
            ))}
          </dl>
          <div className="mt-4 flex items-center gap-3">
            <button type="button" onClick={copyReport} className={`${btn.secondary} ${btn.small}`}>
              Copy report
            </button>
            <span role="status" className="text-[13px] text-ink-2">
              {copied ? 'Copied' : ''}
            </span>
          </div>
          <p className="mt-4 text-[13px] text-ink-2">
            These checks prove the file has no original text or hidden data. They can't tell whether you boxed everything
            sensitive. Look through every page on the right before sharing.
          </p>
          {result.minDpi < 140 && (
            <p className="mt-2 text-[13px]">Some large pages were saved at {result.minDpi} DPI to fit your device's memory.</p>
          )}
        </section>
        <div ref={scroller} className="min-h-0 flex-1 overflow-auto bg-desk" data-testid="preview-scroller">
          {doc && column > 0 && (
            <div className="flex flex-col items-center gap-6 py-6">
              {doc.info.pages.map((p) => {
                const scale = fitWidthScale(p, column);
                const s = displayedSizePt(p);
                return (
                  <div key={p.index} data-testid={`preview-page-${p.index + 1}`} className="shadow-[0_1px_2px_rgb(0_0_0/0.1),0_4px_14px_rgb(0_0_0/0.08)]">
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



/** Short names for the report; the full sentence stays in the check's label. */
const CHECK_NAMES: Record<string, string> = {
  opens: 'Opens as a PDF',
  'page-count': 'Page count',
  'page-sizes': 'Page sizes and orientation',
  'no-text': 'Text layer',
  'no-metadata': 'Document details',
  'no-active-content': 'Hidden content',
};

/** What was found, in words. Failed checks show the detail the check reported. */
function resultText(c: VerificationCheck): string {
  if (!c.passed) return c.detail ?? 'Failed';
  switch (c.id) {
    case 'opens':
      return 'Opens without errors';
    case 'page-count':
      return c.label.replace('It has the expected ', '') + ', as expected';
    case 'page-sizes':
      return 'Match the original';
    case 'no-text':
      return '0 characters: nothing to copy or search';
    case 'no-metadata':
      return 'Title, author, dates and XMP not carried over';
    case 'no-active-content':
      return 'No annotations, forms, attachments, scripts, bookmarks or fonts';
    default:
      return c.label;
  }
}
