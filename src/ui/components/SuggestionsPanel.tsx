import { useMemo, useRef, useState, type ReactNode } from 'react';
import { listPages } from '../../detect/scan';
import type { DeepState, OcrState, ScanState } from '../../batch/types';
import type { BarcodeScanState } from '../../state/barcodeScan';
import { reason } from './findingReason';
import { sameDetail } from './repeats';
import { imagesToRead } from '../../detect/imageCandidates';
import { CATEGORY_LABELS, CATEGORY_ORDER, type DetectionCandidate } from '../../types/detection';
import { BRAND, contactHref } from '../../brand';
import { btn, link, notice } from '../kit';
import { openingExternalApp } from '../../lib/leaveGuard';
import { Icon } from '../Icon';

/**
 * "What did we miss?" opens a pre-filled email to the maker. Nothing
 * from the document is included: the user only ticks what KIND of detail was
 * missed. This is the only learning loop, and it's fully voluntary.
 */
const MISSED_BODY = `Which kind of detail did ${BRAND.name} miss? Tick any that apply. Please do NOT paste the actual details.

- [ ] Name
- [ ] Date of birth
- [ ] Address
- [ ] Phone or email
- [ ] Government ID (which one?)
- [ ] Bank, card or investment account number
- [ ] Something inside an image or scan
- [ ] Other:

What kind of document was it? (for example: payslip, bank statement, ID card)
`;
const MISSED_URL = contactHref(`${BRAND.name} missed something`, MISSED_BODY);

/** pending = Found (not decided), accepted = Marked (a box will remove it on export), rejected = Ignored. */
export type CandidateStatus = 'pending' | 'accepted' | 'rejected';

interface Props {
  scan: ScanState;
  barcodes: BarcodeScanState;
  candidates: DetectionCandidate[];
  ocr: OcrState;
  onRunOcr: () => void;
  /** The deeper scan, once the other checks are done. */
  deep?: DeepState;
  /** Starts the deeper scan, where it doesn't start by itself. */
  onDeepScan?: () => void;
  statusOf: (c: DetectionCandidate) => CandidateStatus;
  onAccept: (candidates: DetectionCandidate[]) => void;
  /** Redact everything suggested in this file. */
  onAcceptAll: () => void;
  /** Takes "Redact All" back. Only while there is something of it left. */
  onUndoAll?: () => void;
  /** Takes the black box off one detail again. */
  onUndo: (c: DetectionCandidate) => void;
  /** Redacted details brought back into view, here and on the page. */
  shown: ReadonlySet<string>;
  onToggleShown: (c: DetectionCandidate) => void;
  onReject: (c: DetectionCandidate) => void;
  onRestore: (c: DetectionCandidate) => void;
  onShow: (c: DetectionCandidate) => void;
  /** The Find field, at the top of the list. */
  find: ReactNode;
  /** Pages with writing the image reader couldn't make out. */
  unread: number[];
}

const STATUS_WORD: Record<CandidateStatus, string> = { pending: 'Suggested', accepted: 'Marked', rejected: 'Ignored' };

/**
 * The review list. Nothing is redacted until the user marks it (Principle 5),
 * and the copy never claims the document is clean. Values are shown in full:
 * the page next to the list shows them anyway.
 */
export function SuggestionsPanel(props: Props) {
  const { scan, barcodes, candidates, ocr, onRunOcr, deep, onDeepScan, statusOf, onAccept, onAcceptAll, onUndoAll, onUndo, shown, onToggleShown, onReject, onRestore, onShow, find, unread } = props;
  const [lastShown, setLastShown] = useState<string | null>(null);
  const [missedOpen, setMissedOpen] = useState(false);

  const busy = scan.status === 'scanning' || barcodes.status === 'scanning';
  const pending = candidates.filter((c) => statusOf(c) === 'pending');
  const marked = candidates.filter((c) => statusOf(c) === 'accepted').length;

  // The same detail in several places, by suggestion: one press can settle them all.
  const repeats = useMemo(() => {
    const groups = new Map<string, DetectionCandidate[]>();
    for (const c of pending) {
      if (groups.has(c.id)) continue;
      const all = sameDetail(c, pending);
      if (all.length > 1) for (const x of all) groups.set(x.id, all);
    }
    return groups;
    // `pending` is a new list on every render; what's in it only changes with these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates, pending.length]);

  // The button that was pressed goes away with the decision, so the keyboard
  // moves on to the next suggestion instead of being sent back to the top of the page.
  const panel = useRef<HTMLDivElement>(null);
  function moveOn(from: HTMLElement) {
    const rows = Array.from(panel.current?.querySelectorAll<HTMLElement>('[data-testid=suggestion]') ?? []);
    const at = rows.findIndex((r) => r.contains(from) || !!(from.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING));
    window.requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return; // still somewhere useful
      const now = Array.from(panel.current?.querySelectorAll<HTMLElement>('[data-testid=suggestion]') ?? []);
      const next = [...now.slice(Math.max(0, at)), ...now.slice(0, Math.max(0, at))].find((r) => r.dataset.status === 'pending');
      (next?.querySelector<HTMLElement>('[data-decide]') ?? panel.current?.querySelector<HTMLElement>('[data-summary]'))?.focus({ preventScroll: !next });
    });
  }

  const statusLine =
    scan.status === 'scanning'
      ? `Checking page ${Math.min(scan.done + 1, scan.total)} of ${scan.total}…`
      : scan.status === 'error'
        ? 'Automatic checking failed for this file. Please box sensitive areas yourself.'
        : barcodes.status === 'scanning'
          ? `Looking for codes and photos: ${barcodes.done + 1} of ${barcodes.total}…`
          : ocr.status === 'running' && pending.length === 0
            ? 'Still checking this file…' // The notes below say what is being read.
            : candidates.length === 0
              ? 'Check finished'
              : pending.length === 0
                ? `All ${candidates.length} reviewed`
                : `${pending.length} of ${candidates.length} still to review`;

  const hasButton = pending.length > 1 || !!onUndoAll;

  function showNext() {
    const order = [...pending].sort((a, b) => a.page - b.page || a.rects[0].y - b.rects[0].y);
    if (order.length === 0) return;
    const i = order.findIndex((c) => c.id === lastShown);
    const next = order[(i + 1) % order.length];
    setLastShown(next.id);
    onShow(next);
  }

  return (
    <div ref={panel} className="flex scroll-mt-4 flex-col text-sm" data-testid="suggestions-panel">
      <div className="flex items-center gap-3 border-b border-rule px-4 py-3 ed:pt-0">
        <div className="min-h-9 min-w-0 flex-1 outline-none" tabIndex={-1} data-summary>
          <p
            role={scan.status === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={scan.status === 'error' ? 'text-error' : 'text-ink-2'}
            data-testid="findings-summary"
          >
            {statusLine}
            {scan.status === 'done' && candidates.length > 0 && (
              <span className="sr-only">
                {' '}
                ({candidates.length} found, {marked} marked)
              </span>
            )}
          </p>
          {/* Goal gradient: a bar that fills as each finding is decided. The words above say the same.
              Its place is kept from the start, so the first decision moves nothing below it. */}
          {scan.status === 'done' && (
            <div aria-hidden className={`mt-2 h-1.5 overflow-hidden rounded-full bg-shade ${candidates.length ? '' : 'invisible'}`} data-testid="review-progress">
              <div
                className={`h-full rounded-full transition-[width] motion-reduce:transition-none duration-300 ease-out ${pending.length === 0 ? 'bg-pass' : 'bg-ink'}`}
                style={{ width: `${((candidates.length - pending.length) / Math.max(1, candidates.length)) * 100}%` }}
              />
            </div>
          )}
        </div>
        {scan.status === 'done' && pending.length > 0 && (
          <button type="button" onClick={showNext} className={`${btn.quiet} ${btn.small} -mr-2.5 shrink-0`}>
            Next finding
          </button>
        )}
      </div>
      {scan.status === 'done' && (
        <>
          {find}
          {/* One button for this file. Once pressed, the way back is in the same place. */}
          {hasButton && (
            <div className="sticky top-0 z-10 flex bg-paper px-4 py-3">
              {pending.length > 1 ? (
                <button
                  type="button"
                  onClick={(e) => {
                    onAcceptAll();
                    moveOn(e.currentTarget);
                  }}
                  className={`${btn.primary} flex-1`}
                >
                  Redact All<span className="sr-only"> {pending.length}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    onUndoAll?.();
                    moveOn(e.currentTarget);
                  }}
                  className={`${btn.secondary} flex-1`}
                >
                  <Icon name="undo" className="size-[18px]" />
                  Undo All
                </button>
              )}
            </div>
          )}

          {/* Under the button, so that it is in the same place for every kind of file. */}
          <div className={`flex flex-col gap-3 px-4 has-[>:not(.sr-only)]:pb-3 ${hasButton ? '' : 'has-[>:not(.sr-only)]:pt-3'}`}>
            <Notices unread={unread} scan={scan} barcodes={barcodes} candidates={candidates} ocr={ocr} onRunOcr={onRunOcr} />
            {deep && !onDeepScan && <DeepLine deep={deep} />}
          </div>

          {CATEGORY_ORDER.map((category) => {
            const items = candidates.filter((c) => c.category === category);
            if (items.length === 0) return null;
            const pendingHere = items.filter((c) => statusOf(c) === 'pending');
            return (
              <section key={category} aria-label={CATEGORY_LABELS[category]} data-testid={`category-${category}`} className="pb-2">
                <div className="flex items-baseline justify-between px-4 pt-2 pb-0.5">
                  <h3 className="font-semibold">
                    {CATEGORY_LABELS[category]} {items.length > 1 && <span className="font-normal text-ink-2">{items.length}</span>}
                  </h3>
                  {pendingHere.length > 1 && (
                    <button type="button" onClick={(e) => {
                        onAccept(pendingHere);
                        moveOn(e.currentTarget);
                      }} className={`${link} text-[13px]`}>
                      Redact these
                    </button>
                  )}
                </div>
                <ul>
                  {items.map((c) => (
                    <SuggestionRow
                      key={c.id}
                      c={c}
                      status={statusOf(c)}
                      showPage={scan.result.pageText.length > 1}
                      onAccept={(from) => {
                        onAccept([c]);
                        moveOn(from);
                      }}
                      onReject={(from) => {
                        onReject(c);
                        moveOn(from);
                      }}
                      onRestore={(from) => {
                        onRestore(c);
                        moveOn(from);
                      }}
                      repeats={statusOf(c) === 'pending' ? (repeats.get(c.id)?.length ?? 1) : 1}
                      onAcceptRepeats={(from) => {
                        onAccept(repeats.get(c.id) ?? [c]);
                        moveOn(from);
                      }}
                      onShow={() => {
                        setLastShown(c.id);
                        onShow(c);
                      }}
                      onUndo={(from) => {
                        onUndo(c);
                        moveOn(from);
                      }}
                      shown={shown.has(c.id)}
                      onToggleShown={() => {
                        setLastShown(c.id);
                        onToggleShown(c);
                      }}
                    />
                  ))}
                </ul>
              </section>
            );
          })}

          <div className="border-t border-rule px-4 py-3 text-[13px] text-ink-2">
            <p data-testid="keep-needed">These are suggestions, and some details can be missed. Look over every page, and keep what the reader needs.</p>
            <button
              type="button"
              onClick={() => setMissedOpen((o) => !o)}
              aria-expanded={missedOpen}
              disabled={busy || ocr.status === 'running'}
              className={`${link} mt-1 py-1 disabled:cursor-not-allowed disabled:opacity-40`}
            >
              Missed something?
            </button>
          </div>
          {missedOpen && (
            <MissedCard
              onDeepScan={
                onDeepScan &&
                (() => {
                  setMissedOpen(false);
                  onDeepScan();
                  // Its progress shows at the top of the list.
                  panel.current?.scrollIntoView({ block: 'start' });
                })
              }
              onClose={() => setMissedOpen(false)}
            />
          )}
        </>
      )}
    </div>
  );
}

function Notices({
  unread: allUnread,
  scan,
  barcodes,
  candidates,
  ocr,
  onRunOcr,
}: {
  unread: number[];
  scan: Extract<ScanState, { status: 'done' }>;
  barcodes: BarcodeScanState;
  candidates: DetectionCandidate[];
  ocr: OcrState;
  onRunOcr: () => void;
}) {
  const { pageText, imageRegions, textOverImage, alsoReadAsPicture } = scan.result;
  const scanned = pageText.flatMap((s, i) => (s === 'has-text' ? [] : [i]));
  const mixed = pageText.flatMap((s, i) => (s === 'has-text' && !alsoReadAsPicture?.[i] && imagesToRead(imageRegions, textOverImage, i).length ? [i] : []));
  const pictured = pageText.flatMap((s, i) => (s === 'has-text' && alsoReadAsPicture?.[i] ? [i] : []));
  const needsOcr = scanned.length > 0 || mixed.length > 0 || pictured.length > 0;
  // Pages that only lack their Hindi have a message of their own, with "Try again".
  const unread = allUnread.filter((p) => !(ocr.status === 'error' && ocr.hindiPages?.includes(p)));
  const textPages = pageText.length - scanned.length;
  return (
    <>
      {scanned.length > 0 && (
        <p className={notice.warn} data-testid="scan-warning">
          {scanned.length === 1 ? 'Page' : 'Pages'} {listPages(scanned)} {scanned.length === 1 ? 'is a scan' : 'are scans'}, so details
          can be missed or misread. Look {scanned.length === 1 ? 'it' : 'them'} over and box anything left.
        </p>
      )}
      {pictured.length > 0 && ocr.status !== 'done' && (
        <p className={notice.info} data-testid="picture-warning">
          The text stored for {pictured.length === 1 ? 'page' : 'pages'} {listPages(pictured)} may not match what you see (common
          with Hindi), so we also read {pictured.length === 1 ? 'it' : 'them'} with the image reader.
        </p>
      )}
      {unread.length > 0 && (
        <p role="alert" className={notice.warn} data-testid="unread-warning">
          There is writing on {unread.length === 1 ? 'page' : 'pages'} {listPages(unread)} that we couldn't read. It may be handwriting, another
          language or a blurry scan. Please look for private details there and box them yourself.
        </p>
      )}
      {mixed.length > 0 && ocr.status !== 'done' && (
        <p className={notice.info} data-testid="image-warning">
          {mixed.length === 1 ? 'Page' : 'Pages'} {listPages(mixed)} also {mixed.length === 1 ? 'has' : 'have'} images (photos,
          scanned cards or QR codes). Reading the text inside them next.
        </p>
      )}
      {barcodes.status === 'partial' && (
        <p role="alert" className={notice.error} data-testid="barcode-partial">
          QR code check finished with a gap: {barcodes.failedPages.length === 1 ? 'page' : 'pages'} {listPages(barcodes.failedPages)}{' '}
          couldn't be checked. Please look at {barcodes.failedPages.length === 1 ? 'it' : 'them'} and box any codes you see yourself.
        </p>
      )}
      {barcodes.status === 'error' && (
        <p role="alert" className={notice.error}>
          {navigator.onLine
            ? 'Checking for QR codes and barcodes failed. Please box any you see yourself.'
            : "The QR code reader couldn't download because you're offline. Box any codes you see yourself, or reconnect and open the file again."}
        </p>
      )}
      {(needsOcr || ocr.status !== 'idle') && <OcrCard ocr={ocr} onRun={onRunOcr} said={scanned.length > 0} />}
      {textPages > 0 && candidates.length === 0 && barcodes.status !== 'scanning' && (
        <div className={notice.info} data-testid="no-detections-box">
          <p data-testid="no-detections">No sensitive data detected. Please box anything we missed.</p>
        </div>
      )}
    </>
  );
}

/**
 * The image reader's progress. It starts by itself, so this is mostly a
 * progress report: named stages and a bar that only moves when a page is
 * done (labour illusion, but honest), and a note that you can keep working.
 */
function OcrCard({ ocr, onRun, said }: { ocr: OcrState; onRun: () => void; /** The notice above already says to look the page over. */ said: boolean }) {
  if (ocr.status === 'running') {
    const dl = ocr.loadingEngine ? ocr.download : undefined;
    const known = dl && dl.total > 0;
    const fraction = ocr.loadingEngine
      ? known
        ? dl.loaded / dl.total
        : 0
      : (ocr.done + (ocr.within ?? 0)) / Math.max(1, ocr.total);
    const mb = (n: number) => (n / 1_000_000).toFixed(n < 10_000_000 ? 1 : 0);
    const found = ocr.foundSoFar ?? 0;
    return (
      <div role="status" aria-live="polite" className={notice.info} data-testid="ocr-progress">
        <p className="font-semibold">
          {ocr.loadingEngine
            ? 'Getting the image reader ready…'
            : `Reading text in images: ${ocr.total === 1 ? 'page' : `${Math.min(ocr.done + 1, ocr.total)} of ${ocr.total}`}…`}
        </p>
        <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper">
          <div
            className={`h-full rounded-full bg-ink transition-[width] motion-reduce:transition-none duration-500 ease-out ${ocr.loadingEngine && !known ? 'scan-sweep w-1/4' : ''}`}
            style={ocr.loadingEngine && !known ? undefined : { width: `${Math.max(6, fraction * 100)}%` }}
          />
        </div>
        <p className="mt-1.5 text-[13px] text-ink-2" data-testid="ocr-progress-note">
          {ocr.loadingEngine
            ? known
              ? `${mb(dl.loaded)} of ${mb(dl.total)} MB, from this site, first time only. Nothing is uploaded.`
              : 'From this site, first time only. Nothing is uploaded.'
            : [
                found > 0 ? `${found} ${found === 1 ? 'suggestion' : 'suggestions'} added so far.` : '',
                ocr.secondsLeft !== undefined ? `About ${ocr.secondsLeft < 60 ? `${ocr.secondsLeft} s` : `${Math.round(ocr.secondsLeft / 60)} min`} left.` : '',
                'You can review and box meanwhile.',
              ]
                .filter(Boolean)
                .join(' ')}
        </p>
      </div>
    );
  }
  if (ocr.status === 'done') {
    return (
      // Nothing found isn't news. The end of the list says to look over every page.
      <p role="status" className={said || ocr.found === 0 ? 'sr-only' : notice.info} data-testid="ocr-done">
        {ocr.found} {ocr.found === 1 ? 'suggestion' : 'suggestions'} added from images.
        {!said && ' Text in images can be missed or misread, so look those over too.'}
      </p>
    );
  }
  if (ocr.status === 'error') {
    return (
      <div className={notice.error}>
        <p role="alert">
          {ocr.hindiPages
            ? `The Hindi part of the image reader couldn't download, so Hindi on ${ocr.hindiPages.length === 1 ? 'page' : 'pages'} ${listPages(ocr.hindiPages)} was not read. Everything else was. Check your connection, then tap Try again.`
            : ocr.offline
              ? "The image reader couldn't download. It comes from this site the first time it's needed, and you seem to be offline. Reconnect, then tap Try again."
              : `Reading images failed: ${ocr.message}`}
        </p>
        <button type="button" onClick={onRun} className={`${btn.secondary} ${btn.small} mt-2`}>
          Try again
        </button>
      </div>
    );
  }
  return (
    <p className="text-ink-2" data-testid="ocr-queued">
      Up next: reading text inside images…
    </p>
  );
}

/** The deeper scan, in one quiet line: it runs by itself, and nothing waits for it. */
function DeepLine({ deep }: { deep: DeepState }) {
  const { status, left, look, found } = deep;
  if (status === 'failed') return null;
  const done = status === 'done';
  return (
    <p role="status" data-testid="deep-scan" data-status={status} data-look={look} className={done && found === 0 ? 'sr-only' : 'text-[13px] text-ink-2'}>
      {done
        ? found === 0
          ? 'Deeper scan finished, nothing new found.'
          : `The deeper scan found ${found} more.`
        : 'Scanning deeper. You can export any time.'}
      {!done && (left?.length ?? 0) > 1 && <span aria-hidden> {left!.length} pages to go.</span>}
    </p>
  );
}

/** "Missed something?": what to do when a detail wasn't suggested. */
function MissedCard({ onDeepScan, onClose }: { onDeepScan?: () => void; onClose: () => void }) {
  return (
    <div className="fade-in bg-sticky/70 px-4 py-3" data-testid="missed-card">
      <div className="flex items-start justify-between gap-3">
        <p className="font-semibold">Happens to the best of us.</p>
        <button type="button" onClick={onClose} aria-label="Close" className={`${btn.icon} -mt-1.5 -mr-2 size-8`}>
          <Icon name="close" className="size-4" />
        </button>
      </div>
      <ol className="mt-1.5 list-decimal space-y-1.5 pl-5">
        <li>Drag a box over it yourself. Boxes you draw are always removed.</li>
        <li>Written in more than one place? Type it into Find to redact it everywhere.</li>
        {onDeepScan && (
          <li>
            Scan deeper. Every page is read again as a picture, which catches text in stamps and odd fonts. This downloads the image reader first (16 MB).
            <div className="mt-1.5">
              <button type="button" onClick={onDeepScan} className={`${btn.primary} ${btn.small}`}>
                Scan deeper
              </button>
            </div>
          </li>
        )}
      </ol>
      <p className="mt-2">
        <a href={MISSED_URL} onClick={openingExternalApp} className={`${link} text-[13px]`} data-testid="report-missed">
          Tell us what kind we missed (never the details)
        </a>
      </p>
    </div>
  );
}

function SuggestionRow(props: {
  c: DetectionCandidate;
  status: CandidateStatus;
  /** Only worth saying when there is more than one. */
  showPage: boolean;
  onAccept: (from: HTMLElement) => void;
  onReject: (from: HTMLElement) => void;
  onRestore: (from: HTMLElement) => void;
  /** How many places this same detail is waiting in, with this one. */
  repeats: number;
  onAcceptRepeats: (from: HTMLElement) => void;
  onShow: () => void;
  /** Redacted, but brought back into view. */
  shown: boolean;
  onToggleShown: () => void;
  onUndo: (from: HTMLElement) => void;
}) {
  const { c, status } = props;
  // Marked while the list is open: the value is struck out here as its box is drawn on the page.
  const [first] = useState(status);
  const strike = first === 'accepted' ? '' : 'strike-in';
  return (
    <li
      data-testid="suggestion"
      data-status={status}
      data-category={c.category}
      className="flex items-center gap-3 px-4 py-1 hover:bg-shade"
    >
      <div className="min-w-0 flex-1">
      <button type="button" onClick={props.onShow} className="block w-full text-left">
        <span className="block font-mono text-[13px] [overflow-wrap:anywhere]" title={status === 'pending' ? `Suggested because: ${reason(c)}` : undefined}>
          {status === 'accepted' && !props.shown ? (
            // Once marked, the value is hidden here too (screen sharing, people
            // looking over a shoulder). "Show" brings it back.
            <>
              <span aria-hidden className={`rounded-[1px] bg-redact text-transparent select-none ${strike}`}>
                {c.matchedText.replace(/\S/g, 'x')}
              </span>
              <span className="sr-only">Hidden</span>
            </>
          ) : (
            <span
              className={[
                status === 'pending' ? '-mx-0.5 box-decoration-clone bg-hl/60 px-0.5' : '',
                status === 'rejected' ? 'text-ink-2 line-through' : '',
              ].join(' ')}
            >
              {c.matchedText}
            </span>
          )}
        </span>
        {/* Why it was suggested is the same few words over and over, so it shows when pointed at instead. */}
        <span className={props.showPage || props.shown ? 'mt-0.5 block text-[13px] text-ink-2' : 'sr-only'}>
          Page {c.page + 1}
          {props.shown && ', still hidden in the export'}
          <span className="sr-only">
            , {reason(c)}
            {c.fromImage ? ', read from an image' : ''}
          </span>
          <span className="sr-only">. Status: </span>
          <span className="sr-only" data-testid="finding-status">
            {STATUS_WORD[status]}
          </span>
          <span className="sr-only">. Shows it on the page.</span>
        </span>
      </button>
      {props.repeats > 1 && (
        <button type="button" onClick={(e) => props.onAcceptRepeats(e.currentTarget)} className={`${link} py-0.5 text-[13px]`} aria-label={`Redact in all ${props.repeats} places: ${c.matchedText}`}>
          Redact in all {props.repeats} places
        </button>
      )}
      </div>
      <div className="flex min-h-8 shrink-0 items-center gap-1">
        {status === 'pending' && (
          <>
            <button type="button" data-decide onClick={(e) => props.onAccept(e.currentTarget)} className={`${btn.secondary} ${btn.small} ed:h-8!`} aria-label={`Redact ${c.matchedText}`}>
              Redact
            </button>
            <button type="button" onClick={(e) => props.onReject(e.currentTarget)} className={`${btn.icon} text-ink-2 ed:size-8!`} aria-label={`Ignore ${c.matchedText}`} data-tip="Ignore, keep it visible" data-tip-align="end">
              <Icon name="close" className="size-4" />
            </button>
          </>
        )}
        {status === 'accepted' && (
          <span className="flex gap-3">
            <button
              type="button"
              onClick={props.onToggleShown}
              aria-label={props.shown ? 'Hide this detail' : 'Show this detail'}
              className={`${link} py-1 text-[13px] max-ed:py-2`}
            >
              {props.shown ? 'Hide' : 'Show'}
            </button>
            <button type="button" onClick={(e) => props.onUndo(e.currentTarget)} aria-label="Undo, take the black box off this detail" className={`${link} py-1 text-[13px] max-ed:py-2`}>
              Undo
            </button>
          </span>
        )}
        {status === 'rejected' && (
          <button type="button" onClick={(e) => props.onRestore(e.currentTarget)} className={`${link} py-1 text-[13px]`} aria-label="Ignored. Restore">
            Restore
          </button>
        )}
      </div>
    </li>
  );
}

/** Why this was suggested, in plain words. */
