import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { displayedSizePt, fitWidthScale } from '../../geometry/viewport';
import { openPdf, type OpenedPdf } from '../../pdf/load';
import { FORMATS, type ExportResult } from '../../types/export';
import { PageView } from './PageView';
import { btn } from '../kit';
import { BRAND } from '../../brand';
import { Icon } from '../Icon';
import type { VerificationCheck } from '../../types/export';
import { ShareBar } from './ShareBar';
import { useFocusTrap } from '../useFocusTrap';
import { Backdrop } from './Backdrop';
import { Wordmark } from '../brand/Wordmark';

interface Props {
  result: ExportResult;
  onBack: () => void;
  /** The logo: home, like everywhere else. Says whether the file was saved, so the editor can ask first if it wasn't. */
  onHome: (saved: boolean) => void;
  /** The file reached their downloads. */
  onSaved: () => void;
  /** With several files: what comes next, so the work carries on from here. */
  next?: { label: string; onNext: () => void };
}

/**
 * Final preview. It renders the OUTPUT file, not the editor overlay, so the
 * user sees exactly what the recipient will see.
 */
export function OutputPreview({ result, onBack, onHome, onSaved, next }: Props) {
  const [doc, setDoc] = useState<OpenedPdf | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  // On phones the report is behind an icon, so the preview of the actual file
  // gets the screen. It opens by itself only when a check failed.
  const [reportOpen, setReportOpen] = useState(() => !result.verification.passed);
  const [width, setWidth] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useState(false);
  // The last thing Send it did, and a counter so the same message shows again freshly.
  const [shareHint, setShareHint] = useState<ReactNode>(null);
  const [shareKey, setShareKey] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  useFocusTrap(root, { onEscape: () => (reportOpen && window.innerWidth < 1024 ? setReportOpen(false) : onBack()) });

  const isPdf = result.format === 'pdf';
  const { mime, name: kind } = FORMATS[result.format];
  /** A finished photo is shown as it is; only PDFs need opening. */
  const showPhoto = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img) return;
      const url = URL.createObjectURL(new Blob([result.bytes as BlobPart], { type: mime }));
      img.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [result, mime],
  );

  useEffect(() => {
    if (!isPdf) return;
    let live = true;
    let opened: OpenedPdf | null = null;
    openPdf(result.bytes, { fileName: result.fileName, maxBytes: Infinity, password: result.password }).then(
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
  }, [result, isPdf]);

  /**
   * Saves the file. A fresh in-memory link is made for each click and released
   * a minute later. (A link made once and released when the screen closes
   * broke in development, where React mounts screens twice: the link was dead
   * before the click, and the browser saved nothing.)
   */
  function download() {
    const url = URL.createObjectURL(new Blob([result.bytes as BlobPart], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = result.fileName;
    a.rel = 'noopener';
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setSaved(true);
    onSaved();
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
  const file = useMemo(() => new File([result.bytes as BlobPart], result.fileName, { type: mime }), [result, mime]);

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

  const thing = isPdf ? 'document' : 'photo';
  const contents = isPdf ? `${result.pageCount} ${result.pageCount === 1 ? 'page' : 'pages'}${result.paper ? ` of ${result.paper}` : ''}` : kind;
  // The report's words for a photo are its own: it has no pages or text layer.
  const checkName = (c: VerificationCheck) => (isPdf ? CHECK_NAMES : PHOTO_CHECKS)[c.id]?.[0] ?? c.label;
  const resultText = (c: VerificationCheck) => (c.passed ? isPdf ? pdfResult(c, result.paper) : (PHOTO_CHECKS[c.id]?.[1] ?? c.label) : (c.detail ?? 'Failed'));

  async function copyReport() {
    const text = [
      `Verification report for ${result.fileName}`,
      `${contents}, ${sizeLabel}, checked ${new Date().toLocaleString()}`,
      ...checks.map((c) => `${c.passed ? 'PASS' : 'FAIL'}  ${checkName(c)}: ${resultText(c)}`),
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
    <div ref={root} className="fixed inset-0 z-40 flex flex-col bg-paper" role="dialog" aria-modal="true" aria-label={isPdf ? 'Redacted PDF preview' : 'Redacted photo preview'}>
      {/* Phones: one compact row (back, title, report, send, download), then
          the pages, scrolling down. "Next file" gets a row of its own there,
          because beside the rest it left no room for the title. Larger screens: the same, with words. */}
      <div
        className={`ed-dark flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-black/40 bg-night px-4 py-3 max-ed:gap-x-1.5 max-ed:px-2 max-ed:py-2 sm:px-6 sm:max-ed:flex-nowrap ${next ? 'max-sm:gap-y-2' : 'max-sm:flex-nowrap'}`}
      >
        <button type="button" onClick={onBack} className={`${btn.quiet} order-first shrink-0 max-ed:size-10 max-ed:justify-center max-ed:px-0 ed:order-none`}>
          <Icon name="chevronLeft" className="size-5 ed:hidden" />
          <span className="max-ed:sr-only">Back to editing</span>
        </button>
        {/* The logo goes home, as in the editor. Computers only: phones keep one compact row. */}
        <button
          type="button"
          onClick={() => onHome(saved)}
          aria-label="Redacty home page"
          data-testid="output-home"
          className="mr-1 hidden shrink-0 rounded-sm bg-cream px-2 py-0.5 text-case-ink ed:order-first ed:block"
        >
          <Wordmark />
        </button>
        <div className="mr-auto min-w-0 max-ed:flex-1 ed:order-first">
          {passed && <p className="tw-label text-gold max-ed:hidden">{saved ? 'Saved' : 'Case closed'}</p>}
          {passed ? (
            // Phones show the short version; the heading's name stays the full sentence.
            <h2 aria-label={`Your ${thing} is ready to share.`} className="text-lg font-bold tracking-[-0.012em] max-ed:text-[16px]">
              <span className="max-ed:hidden">Your {thing} is ready to share.</span>
              <span className="ed:hidden">Ready to share</span>
            </h2>
          ) : (
            <h2 className="text-lg font-bold tracking-[-0.012em] max-ed:text-[16px] max-ed:leading-snug">This file failed a safety check</h2>
          )}
          <p className="truncate font-mono text-[13px] text-ink-2 max-ed:hidden">
            {result.fileName}, {contents}, {sizeLabel}
          </p>
          {/* What just happened: the save, or the last share. */}
          <p role="status" data-testid="share-status" className={`mt-1 text-[14px] text-ink empty:hidden max-ed:text-[13px] ${shareHint ? '' : 'ed:mt-0'}`}>
            {shareHint ? (
              <span key={shareKey} className="fade-in inline-block">
                {shareHint}
              </span>
            ) : (
              saved &&
              (result.password ? (
                <span className="fade-in inline-block">Saved and locked. Send the password separately.</span>
              ) : (
                // Shown on phones only: on a computer the "Saved" label above says it already.
                <span className="fade-in inline-block ed:sr-only">Saved to your downloads.</span>
              ))
            )}
          </p>
        </div>
        {/* Phones: the report is an icon showing the score. */}
        <button
          type="button"
          onClick={() => setReportOpen(true)}
          aria-label={`${passedCount}/${checks.length} checks passed. Open the report`}
          data-testid="report-button"
          className={[
            'inline-flex h-10 shrink-0 items-center gap-1 rounded-full px-2.5 text-[13px] font-semibold tabular-nums ring-1 ring-inset ed:hidden',
            passed ? 'text-gold ring-chalk/25' : 'bg-error text-paper ring-error',
          ].join(' ')}
        >
          <Icon name="shieldCheck" className="size-5" />
          {passedCount}/{checks.length}
        </button>
        {passed && (
          <ShareBar
            file={file}
            onSave={() => !saved && download()}
            onHint={(h) => {
              setShareHint(h);
              setShareKey((k) => k + 1);
            }}
          />
        )}
        {passed && (
          <button type="button" onClick={download} data-testid="download" className={`${next ? btn.secondary : btn.gold} h-10 shrink-0 px-5 max-ed:w-10 max-ed:px-0`}>
            <Icon name="download" className="size-[18px]" />
            <span className="max-ed:sr-only">{saved ? 'Download again' : 'Download'}</span>
          </button>
        )}
        {next && (
          <button type="button" onClick={next.onNext} data-testid="next-after-download" className={`${btn.gold} h-10 shrink-0 px-5 max-ed:px-3 max-sm:h-11 max-sm:basis-full`}>
            {next.label}
            <Icon name="chevronRight" className="size-[18px]" />
          </button>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col ed:flex-row">
        {/* The verification report reads like a receipt: what was checked, and what was found. */}
        {reportOpen && <Backdrop onClose={() => setReportOpen(false)} className="z-50" />}
        <section
          aria-labelledby="report-title"
          className={[
            'overflow-y-auto bg-manila ed:relative ed:block ed:w-[400px] ed:shrink-0 ed:border-r ed:border-manila-edge ed:px-6 ed:py-6',
            reportOpen ? 'slide-up fixed inset-x-0 bottom-0 z-50 block px-4 pb-6 max-ed:top-14 max-ed:rounded-t-xl max-ed:short:top-9' : 'hidden',
          ].join(' ')}
          data-testid="verification"
        >
          <div className="sticky top-0 z-10 -mx-4 mb-3 flex h-12 items-center justify-between border-b border-manila-edge bg-manila px-4 ed:hidden">
            <p className="font-semibold">Report</p>
            <button type="button" onClick={() => setReportOpen(false)} aria-label="Done" className={`${btn.secondary} ${btn.small} w-11 justify-center bg-cream`}>
              <Icon name="check" className="size-5" />
            </button>
          </div>
          <div>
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
                    <p className="font-bold">{checkName(c)}</p>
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
            sensitive. Look {isPdf ? 'through every page of the preview' : 'closely at the preview'} before sharing.
          </p>
          {result.askedDpi && result.minDpi < result.askedDpi * 0.93 && (
            <p className="mt-2 text-[13px]">Some large pages were saved at {result.minDpi} DPI, not {result.askedDpi}, so browsers can hold them.</p>
          )}
          {result.shrunkTo && (
            <p className="mt-2 text-[13px]" data-testid="shrunk-note">
              Your photo is bigger than browsers can safely hold, so it was saved at {result.shrunkTo.width} × {result.shrunkTo.height} pixels.
            </p>
          )}
          </div>
        </section>
        <div ref={scroller} className="min-h-0 flex-1 overflow-auto bg-desk" data-testid="preview-scroller" tabIndex={0} role="region" aria-label="Preview of the redacted file, every page">
          {!isPdf && !previewFailed && column > 0 && (
            <div className="flex justify-center py-6 max-ed:py-4">
              <img
                ref={showPhoto}
                alt="The redacted photo"
                data-testid="preview-photo"
                className="h-auto bg-white shadow-[0_2px_4px_rgb(0_0_0/0.3),0_14px_32px_rgb(0_0_0/0.4)]"
                style={{ maxWidth: column }}
                onError={() => setPreviewFailed(true)}
              />
            </div>
          )}
          {previewFailed && (
            <p role="alert" className="m-6 max-w-md bg-paper p-4 text-[14px]">
              The preview couldn't be drawn on this device, but the file passed every check above. Open it after downloading
              and look through each page before you share it.
            </p>
          )}
          {doc && column > 0 && (
            // Every page, one under the other, exactly as the recipient will see it.
            <div className="flex flex-col items-center gap-6 py-6 max-ed:gap-4 max-ed:py-4">
              {doc.info.pages.map((p) => {
                const scale = fitWidthScale(p, column);
                const s = displayedSizePt(p);
                return (
                  <div key={p.index}>
                    {doc.info.pages.length > 1 && (
                      <p className="mb-1.5 font-mono text-[12px] tracking-[0.14em] text-chalk-dim uppercase ed:hidden">
                        Page {p.index + 1} of {doc.info.pages.length}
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
const CHECK_NAMES: Partial<Record<VerificationCheck['id'], [name: string]>> = {
  opens: ['Opens as a PDF'],
  password: ['Password'],
  'page-count': ['Page count'],
  'page-sizes': ['Page sizes and orientation'],
  'no-text': ['Text layer'],
  'no-metadata': ['Document details'],
  'no-active-content': ['Hidden content'],
};

/** The same for a photo, with what is said when each passes. */
const PHOTO_CHECKS: Partial<Record<VerificationCheck['id'], [name: string, passed: string]>> = {
  opens: ['Opens as a photo', 'Opens without errors'],
  'page-sizes': ['Size and orientation', 'As expected'],
  boxes: ['Boxes', 'Solid black in the saved photo'],
  'no-metadata': ['Photo details', 'Location, camera, dates and thumbnail not carried over'],
  'no-active-content': ['Hidden content', 'Nothing attached to the photo'],
};

/** What was found in a PDF, in words. */
function pdfResult(c: VerificationCheck, paper?: string): string {
  switch (c.id) {
    case 'opens':
      return 'Opens without errors';
    case 'password':
      return "Doesn't open without it. Encrypted with AES-256";
    case 'page-count':
      return c.label.replace('It has the expected ', '') + ', as expected';
    case 'page-sizes':
      return paper ?? 'Match the original';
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
