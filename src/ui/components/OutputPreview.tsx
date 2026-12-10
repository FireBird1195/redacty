import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { displayedSizePt, fitWidthScale } from '../../geometry/viewport';
import { openPdf, type OpenedPdf } from '../../pdf/load';
import type { ExportResult } from '../../types/export';
import { PageView } from './PageView';
import { btn } from '../kit';
import { BRAND } from '../../brand';
import { Icon } from '../Icon';
import type { VerificationCheck } from '../../types/export';
import { ShareBar } from './ShareBar';
import { useFocusTrap } from '../useFocusTrap';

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
  const [previewFailed, setPreviewFailed] = useState(false);
  // On phones the report folds away, so the preview of the actual file gets the room.
  const [reportOpen, setReportOpen] = useState(() => window.matchMedia('(min-width: 768px)').matches);
  const [width, setWidth] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useFocusTrap(root, { onEscape: onBack });

  useEffect(() => {
    let live = true;
    let opened: OpenedPdf | null = null;
    openPdf(result.bytes, { fileName: result.fileName }).then(
      (d) => {
        opened = d;
        if (live) setDoc(d);
        else void d.close();
      },
      () => live && setPreviewFailed(true),
    );
    return () => {
      live = false;
      void opened?.close();
    };
  }, [result]);

  /**
   * Saves the file. A fresh in-memory link is made for each click and released
   * a minute later. (A link made once and released when the screen closes
   * broke in development, where React mounts screens twice: the link was dead
   * before the click, and the browser saved nothing.)
   */
  function download() {
    const url = URL.createObjectURL(new Blob([result.bytes as BlobPart], { type: 'application/pdf' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = result.fileName;
    a.rel = 'noopener';
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setSaved(true);
  }

  // Export means "give me the file": once every check has passed, it goes
  // straight to the downloads, without a second press. (Once only, even when
  // React runs effects twice in development.)
  const autoSaved = useRef(false);
  useEffect(() => {
    if (autoSaved.current || !result.verification.passed) return;
    autoSaved.current = true;
    download();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  /** The same bytes as a named file, for the device's share menu. */
  const file = useMemo(() => new File([result.bytes as BlobPart], result.fileName, { type: 'application/pdf' }), [result]);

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
    <div ref={root} className="fixed inset-0 z-40 flex flex-col bg-paper" role="dialog" aria-modal="true" aria-label="Redacted PDF preview">
      <div className="ed-dark flex flex-wrap items-center gap-3 border-b border-black/40 bg-night px-4 py-3 sm:px-6">
        <div className="mr-auto min-w-0">
          {passed && <p className="tw-label text-gold">{saved ? 'Saved' : 'Case closed'}</p>}
          <h2 className="text-lg font-bold tracking-[-0.012em]">{passed ? 'Your document is ready to share.' : 'This file failed a safety check'}</h2>
          <p className="truncate font-mono text-[13px] text-ink-2">
            {result.fileName}, {result.pageCount} {result.pageCount === 1 ? 'page' : 'pages'}, {sizeLabel}
          </p>
          {saved && (
            <p role="status" className="fade-in mt-1 text-[14px] text-ink">
              Sent to your browser&apos;s downloads as <span className="font-semibold">{result.fileName}</span>. Can&apos;t find it? Open your
              browser&apos;s downloads list<span className="max-md:hidden"> (Ctrl+J, or ⌘⇧J on a Mac)</span>.
            </p>
          )}
        </div>
        <button type="button" onClick={onBack} className={btn.quiet}>
          Back to editing
        </button>
        {passed && (
          <button type="button" onClick={download} data-testid="download" className={`${btn.gold} h-10 px-5`}>
            <Icon name={saved ? 'check' : 'download'} className="size-[18px]" />
            {saved ? 'Download again' : 'Download'}
          </button>
        )}
        {passed && <ShareBar file={file} onSave={() => !saved && download()} />}
      </div>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* The verification report reads like a receipt: what was checked, and what was found. */}
        <section
          aria-labelledby="report-title"
          className="max-h-[60vh] shrink-0 overflow-y-auto border-b border-manila-edge bg-manila px-4 py-2.5 sm:px-6 md:max-h-none md:w-[400px] md:border-r md:border-b-0 md:py-6"
          data-testid="verification"
        >
          <button
            type="button"
            onClick={() => setReportOpen((o) => !o)}
            aria-expanded={reportOpen}
            aria-controls="report-body"
            className="flex w-full items-center justify-between gap-3 py-1 text-left font-mono text-[14px] font-bold md:hidden"
          >
            <span className={passed ? 'text-pass' : 'text-error'}>
              {passedCount} of {checks.length} checks passed
            </span>
            <span className="font-sans text-[13px] font-medium text-ink underline underline-offset-4">{reportOpen ? 'Hide report' : 'See report'}</span>
          </button>
          <div id="report-body" className={reportOpen ? 'mt-2 md:mt-0' : 'hidden md:block'}>
          {/* The report is a till receipt: each check prints in turn, then the stamp lands (peak-end). */}
          <div className="receipt relative bg-white px-4 pt-5 pb-7 font-mono text-[14px] shadow-[0_6px_16px_rgb(0_0_0/0.15)]">
            <h3 id="report-title" className="text-[13px] font-bold tracking-[0.16em] uppercase">
              Verification report
            </h3>
            <div className="mt-1 flex items-center justify-between gap-3">
              <p className={['font-bold', passed ? 'text-pass' : 'text-error'].join(' ')}>
                {passedCount} of {checks.length} checks passed
              </p>
              {passed && (
                <span
                  aria-hidden
                  className="stamp stamp-in pointer-events-none inline-block shrink-0 text-[14px] !text-teal select-none"
                  style={{ animationDelay: `${checks.length * 110 + 150}ms` }}
                >
                  Passed
                </span>
              )}
            </div>
            <p className="mt-1 font-sans text-[13px] text-ink-2">The new file was reopened in this tab and tested before you could download it.</p>
            <ul className="mt-3 border-t border-dashed border-ink/40">
              {checks.map((c, i) => (
                <li
                  key={c.id}
                  className="rise-in flex gap-3 border-b border-dashed border-ink/25 py-2.5"
                  style={{ '--i': i } as CSSProperties}
                  data-check={c.id}
                  data-passed={c.passed}
                >
                  <span className={['mt-0.5 shrink-0', c.passed ? 'text-pass' : 'text-error'].join(' ')}>
                    <Icon name={c.passed ? 'check' : 'cross'} className="size-[18px]" />
                    <span className="sr-only">{c.passed ? 'Passed' : 'Failed'}</span>
                  </span>
                  <div className="min-w-0">
                    <p className="font-bold">{CHECK_NAMES[c.id] ?? c.label}</p>
                    <p className={['font-sans text-[14px]', c.passed ? 'text-ink-2' : 'text-error'].join(' ')}>{resultText(c)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <button type="button" onClick={copyReport} className={`${btn.secondary} ${btn.small} bg-cream`}>
              Copy report
            </button>
            <span role="status" className="text-[13px] text-ink-2">
              {copied ? <span className="fade-in inline-block font-semibold text-pass">✓ Copied</span> : ''}
            </span>
          </div>
          <p className="mt-4 text-[14px] text-ink-2">
            These checks prove the file has no original text or hidden data. They can't tell whether you boxed everything
            sensitive. Look through every page of the preview before sharing.
          </p>
          {result.minDpi < 140 && (
            <p className="mt-2 text-[13px]">Some large pages were saved at {result.minDpi} DPI to fit your device's memory.</p>
          )}
          </div>
        </section>
        <div ref={scroller} className="min-h-0 flex-1 overflow-auto bg-desk max-md:snap-x max-md:snap-mandatory" data-testid="preview-scroller" tabIndex={0} role="region" aria-label="Preview of the redacted file, every page">
          {previewFailed && (
            <p role="alert" className="m-6 max-w-md bg-paper p-4 text-[14px]">
              The preview couldn't be drawn on this device, but the file passed every check above. Open it after downloading
              and look through each page before you share it.
            </p>
          )}
          {doc && column > 0 && (
            // Phones: a carousel, one page at a time, swiped sideways. Larger screens: a column.
            <div className="flex flex-col items-center gap-6 py-6 max-md:w-max max-md:flex-row max-md:items-start max-md:px-6 max-md:pt-3">
              {doc.info.pages.map((p) => {
                const scale = fitWidthScale(p, column);
                const s = displayedSizePt(p);
                return (
                  <div key={p.index} className="max-md:shrink-0 max-md:snap-center">
                    {doc.info.pages.length > 1 && (
                      <p className="mb-1.5 font-mono text-[12px] tracking-[0.14em] text-chalk-dim uppercase md:hidden">
                        Page {p.index + 1} of {doc.info.pages.length}
                        {p.index === 0 && <span className="normal-case tracking-normal"> · swipe for more</span>}
                      </p>
                    )}
                    <div data-testid={`preview-page-${p.index + 1}`} className="shadow-[0_2px_4px_rgb(0_0_0/0.3),0_14px_32px_rgb(0_0_0/0.4)]">
                      <PageView proxy={doc.proxy} page={p} cssWidth={s.width * scale} cssHeight={s.height * scale} scale={scale} scrollRoot={scroller} />
                    </div>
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
