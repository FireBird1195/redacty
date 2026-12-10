import { useState } from 'react';
import { listPages } from '../../detect/scan';
import type { ScanState } from '../../state/useScan';
import type { BarcodeScanState } from '../../state/useBarcodeScan';
import { CATEGORY_LABELS, CATEGORY_ORDER, type DetectionCandidate } from '../../types/detection';
import { BRAND } from '../../brand';
import { Mascot, type MascotState } from '../brand/Mascot';
import { badge, btn, notice } from '../kit';
import { maskValue } from '../mask';

/**
 * "What did we miss?" opens a pre-filled GitHub issue in a new tab. Nothing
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
const MISSED_URL = `${BRAND.repoUrl}/issues/new?labels=missed-detection&title=${encodeURIComponent('Missed detection: ')}&body=${encodeURIComponent(MISSED_BODY)}`;

/** pending = Found (not decided), accepted = Marked (a box will remove it on export), rejected = Ignored. */
export type CandidateStatus = 'pending' | 'accepted' | 'rejected';

export type OcrState =
  | { status: 'idle' }
  | { status: 'running'; done: number; total: number; loadingEngine: boolean }
  | { status: 'done'; found: number; areas: number }
  | { status: 'error'; message: string };

interface Props {
  scan: ScanState;
  barcodes: BarcodeScanState;
  candidates: DetectionCandidate[];
  ocr: OcrState;
  /** True for a moment after the user marks something, so BYTE can "eat" it. */
  eating: boolean;
  onRunOcr: () => void;
  onRescan: () => void;
  statusOf: (c: DetectionCandidate) => CandidateStatus;
  onAccept: (candidates: DetectionCandidate[]) => void;
  onReject: (c: DetectionCandidate) => void;
  onRestore: (c: DetectionCandidate) => void;
  onShow: (c: DetectionCandidate) => void;
}

const STATUS_WORD: Record<CandidateStatus, string> = { pending: 'Found', accepted: 'Marked', rejected: 'Ignored' };

/**
 * Findings panel. Nothing is redacted until the user marks it (Principle 5),
 * and the copy never claims the document is clean.
 */
export function SuggestionsPanel(props: Props) {
  const { scan, barcodes, candidates, ocr, eating, onRunOcr, onRescan, statusOf, onAccept, onReject, onRestore, onShow } = props;
  const [reveal, setReveal] = useState(false);
  const [lastShown, setLastShown] = useState<string | null>(null);

  const busy = scan.status === 'scanning' || barcodes.status === 'scanning';
  const pending = candidates.filter((c) => statusOf(c) === 'pending');
  const marked = candidates.filter((c) => statusOf(c) === 'accepted').length;

  const mascotState: MascotState = eating
    ? 'eating'
    : scan.status === 'error'
      ? 'error'
      : busy
        ? 'scanning'
        : ocr.status === 'running'
          ? 'thinking'
          : pending.length > 0
            ? 'detecting'
            : 'idle';

  const statusLine =
    scan.status === 'scanning'
      ? `Checking page ${Math.min(scan.done + 1, scan.total)} of ${scan.total} for sensitive details…`
      : scan.status === 'error'
        ? 'Automatic checking failed for this file. Please box sensitive areas yourself.'
        : barcodes.status === 'scanning'
          ? `Looking for QR codes, barcodes and photos: page ${barcodes.done + 1} of ${barcodes.total}…`
          : ocr.status === 'running'
            ? 'Reading text in images…'
            : pending.length > 0
              ? `${pending.length} to review`
              : candidates.length > 0
                ? 'All findings reviewed'
                : 'Check finished';

  function showNext() {
    const order = [...pending].sort((a, b) => a.page - b.page || a.rects[0].y - b.rects[0].y);
    if (order.length === 0) return;
    const i = order.findIndex((c) => c.id === lastShown);
    const next = order[(i + 1) % order.length];
    setLastShown(next.id);
    onShow(next);
  }

  return (
    <div className="flex flex-col text-sm" data-testid="suggestions-panel">
      {/* Status header: BYTE reflects what is actually happening. */}
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <Mascot state={mascotState} size={40} className="shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Sensitive information</h2>
          <p
            role={scan.status === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={['text-xs', scan.status === 'error' ? 'text-danger' : 'text-muted'].join(' ')}
          >
            {statusLine}
          </p>
        </div>
        {scan.status !== 'scanning' && (
          <button type="button" onClick={onRescan} disabled={busy} className={`${btn.ghost} ${btn.small}`}>
            Scan again
          </button>
        )}
      </div>

      {scan.status === 'done' && (
        <div className="flex flex-col gap-3 p-4">
          <Notices scan={scan} barcodes={barcodes} candidates={candidates} ocr={ocr} onRunOcr={onRunOcr} />

          {candidates.length > 0 && (
            <>
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-muted" data-testid="findings-summary">
                <span>
                  <span className="text-ink">{candidates.length}</span> found
                </span>
                <span aria-hidden>·</span>
                <span>
                  <span className="text-ink">{marked}</span> marked
                </span>
                <span aria-hidden>·</span>
                <span>
                  <span className="text-byte">{pending.length}</span> to review
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {pending.length > 1 && (
                  <button type="button" onClick={() => onAccept(pending)} className={`${btn.primary} py-1.5`}>
                    Redact all {pending.length}
                  </button>
                )}
                {pending.length > 0 && (
                  <button type="button" onClick={showNext} className={`${btn.secondary} py-1.5`}>
                    Next finding
                  </button>
                )}
                <button
                  type="button"
                  aria-pressed={reveal}
                  onClick={() => setReveal((r) => !r)}
                  className={`${btn.ghost} ml-auto ${btn.small}`}
                  title="Values are partly hidden so people near you can't read them"
                >
                  {reveal ? 'Hide values' : 'Show values'}
                </button>
              </div>
            </>
          )}

          {CATEGORY_ORDER.map((category) => {
            const items = candidates.filter((c) => c.category === category);
            if (items.length === 0) return null;
            const pendingHere = items.filter((c) => statusOf(c) === 'pending');
            return (
              <section key={category} aria-label={CATEGORY_LABELS[category]} data-testid={`category-${category}`}>
                <div className="mb-1.5 flex items-center justify-between">
                  <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">
                    {CATEGORY_LABELS[category]} <span className="font-mono text-faint">({items.length})</span>
                  </h3>
                  {pendingHere.length > 1 && (
                    <button type="button" onClick={() => onAccept(pendingHere)} className="text-xs font-medium text-cyan hover:underline">
                      Redact these {pendingHere.length}
                    </button>
                  )}
                </div>
                <ul className="flex flex-col gap-1.5">
                  {items.map((c) => (
                    <SuggestionRow
                      key={c.id}
                      c={c}
                      reveal={reveal}
                      status={statusOf(c)}
                      onAccept={() => onAccept([c])}
                      onReject={() => onReject(c)}
                      onRestore={() => onRestore(c)}
                      onShow={() => {
                        setLastShown(c.id);
                        onShow(c);
                      }}
                    />
                  ))}
                </ul>
              </section>
            );
          })}

          <p className="text-xs leading-relaxed text-faint">
            Findings come from patterns checked on this device. A match doesn't prove a number is real, and some details
            can be missed, especially names, addresses and amounts. Look over every page before exporting.
          </p>
          <a href={MISSED_URL} target="_blank" rel="noopener noreferrer" className="text-xs text-cyan hover:underline" data-testid="report-missed">
            Did we miss something? Tell us what kind (never the details)
          </a>
        </div>
      )}
    </div>
  );
}

function Notices({
  scan,
  barcodes,
  candidates,
  ocr,
  onRunOcr,
}: {
  scan: Extract<ScanState, { status: 'done' }>;
  barcodes: BarcodeScanState;
  candidates: DetectionCandidate[];
  ocr: OcrState;
  onRunOcr: () => void;
}) {
  const { pageText, imageRegions } = scan.result;
  const scanned = pageText.flatMap((s, i) => (s === 'has-text' ? [] : [i]));
  const mixed = pageText.flatMap((s, i) => (s === 'has-text' && imageRegions[i]?.length ? [i] : []));
  const needsOcr = scanned.length > 0 || mixed.length > 0;
  const textPages = pageText.length - scanned.length;
  return (
    <>
      {scanned.length > 0 && (
        <p className={notice.warn} data-testid="scan-warning">
          {scanned.length === 1 ? 'Page' : 'Pages'} {listPages(scanned)} {scanned.length === 1 ? 'is a scan' : 'are scans'}, so
          we can't check {scanned.length === 1 ? 'it' : 'them'}. Please box sensitive areas yourself.
        </p>
      )}
      {mixed.length > 0 && ocr.status !== 'done' && (
        <p className={notice.info} data-testid="image-warning">
          {mixed.length === 1 ? 'Page' : 'Pages'} {listPages(mixed)} also {mixed.length === 1 ? 'has' : 'have'} images (photos,
          scanned cards or QR codes). Text inside images isn't checked automatically.
        </p>
      )}
      {barcodes.status === 'scanning' && (
        <p role="status" className="flex items-center gap-2 text-xs text-muted" data-testid="barcode-progress">
          <span className="size-3 animate-spin rounded-full border-2 border-line border-t-cyan" />
          Looking for QR codes, barcodes and photos: page {barcodes.done + 1} of {barcodes.total}…
        </p>
      )}
      {barcodes.status === 'error' && (
        <p role="alert" className={notice.danger}>
          Checking for QR codes and barcodes failed. Please box any you see yourself.
        </p>
      )}
      {needsOcr && <OcrCard ocr={ocr} onRun={onRunOcr} />}
      {textPages > 0 && candidates.length === 0 && barcodes.status !== 'scanning' && (
        <div className="rounded-lg bg-navy-2 p-3" data-testid="no-detections-box">
          <p className="text-ink" data-testid="no-detections">
            No sensitive data detected. Please box anything we missed.
          </p>
        </div>
      )}
    </>
  );
}

function OcrCard({ ocr, onRun }: { ocr: OcrState; onRun: () => void }) {
  if (ocr.status === 'running') {
    return (
      <div role="status" aria-live="polite" className={notice.info} data-testid="ocr-progress">
        <p className="flex items-center gap-2">
          <span className="size-4 animate-spin rounded-full border-2 border-line border-t-cyan" />
          {ocr.loadingEngine ? 'Loading the text reader…' : `Reading images: ${ocr.done + 1} of ${ocr.total}…`}
        </p>
      </div>
    );
  }
  if (ocr.status === 'done') {
    return (
      <p className={notice.info} data-testid="ocr-done">
        Read text in {ocr.areas} image {ocr.areas === 1 ? 'area' : 'areas'}: {ocr.found}{' '}
        {ocr.found === 1 ? 'finding' : 'findings'} added. Reading images is less reliable than reading text, so check
        those areas yourself too.
      </p>
    );
  }
  return (
    <div className="rounded-lg bg-navy-2 p-3 ring-1 ring-line">
      {ocr.status === 'error' && (
        <p role="alert" className="mb-2 text-danger">
          Reading images failed: {ocr.message}
        </p>
      )}
      <button type="button" onClick={onRun} className={`${btn.secondary} w-full`}>
        Read text in images (OCR)
      </button>
      <p className="mt-2 text-xs leading-relaxed text-faint">
        Runs on this device. The first time, it loads about 7 MB from this site. It can take a minute and may misread
        blurry text.
      </p>
    </div>
  );
}

function SuggestionRow(props: {
  c: DetectionCandidate;
  reveal: boolean;
  status: CandidateStatus;
  onAccept: () => void;
  onReject: () => void;
  onRestore: () => void;
  onShow: () => void;
}) {
  const { c, status, reveal } = props;
  const shown = reveal ? c.matchedText : maskValue(c.matchedText, c.category);
  return (
    <li
      data-testid="suggestion"
      data-status={status}
      data-category={c.category}
      className={[
        'rounded-lg p-2.5 ring-1 transition-colors',
        status === 'accepted' ? 'bg-black ring-line' : status === 'rejected' ? 'bg-navy ring-line opacity-60' : 'bg-navy-2 ring-byte/40',
      ].join(' ')}
    >
      <button type="button" onClick={props.onShow} className="block w-full text-left" aria-label={`Show on page ${c.page + 1}`}>
        <span className={['block truncate font-mono text-[13px]', status === 'rejected' ? 'line-through' : ''].join(' ')}>
          {shown}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <span className="font-mono">p.{c.page + 1}</span>
          <span
            className={status === 'pending' ? badge.warn : status === 'accepted' ? 'inline-flex rounded bg-ink px-1.5 py-0.5 text-[11px] font-semibold text-void' : badge.neutral}
            data-testid="finding-status"
          >
            {STATUS_WORD[status]}
          </span>
          <span className={badge.neutral} title={badgeTitle(c)}>
            {badgeText(c)}
          </span>
          {c.fromImage && <span className={badge.info}>Read from image</span>}
        </span>
      </button>
      <div className="mt-2 flex gap-2">
        {status === 'pending' && (
          <>
            <button type="button" onClick={props.onAccept} className={`${btn.redact} ${btn.small}`} aria-label={`Redact ${c.matchedText}`}>
              Redact
            </button>
            <button type="button" onClick={props.onReject} className={`${btn.ghost} ${btn.small}`} aria-label={`Ignore ${c.matchedText}`}>
              Ignore
            </button>
          </>
        )}
        {status === 'accepted' && <span className="text-xs text-muted">Box added. Removed for good when you export.</span>}
        {status === 'rejected' && (
          <button type="button" onClick={props.onRestore} className="text-xs text-cyan hover:underline">
            Ignored. Restore
          </button>
        )}
      </div>
    </li>
  );
}

function badgeText(c: DetectionCandidate): string {
  if (c.evidence) return c.evidence;
  if (c.category === 'barcode') return 'Code decoded';
  if (c.category === 'image') return 'Image area';
  if (c.validation === 'format-and-checksum') return 'Format + checksum';
  return c.category === 'name' || c.category === 'dob' ? 'Next to a label' : 'Format match';
}

function badgeTitle(c: DetectionCandidate): string {
  if (c.evidence) return 'A line of capitalised words read from an image, like a name printed on an ID card. Check it.';
  if (c.category === 'barcode') return 'A code was read here. Codes can hold personal details even when the visible text is hidden.';
  if (c.category === 'image') return 'An image is drawn here. Photos, signatures and stamps often identify a person.';
  if (c.validation === 'format-and-checksum') return 'The format and built-in check digit both match. Still not proof that the number is real.';
  return c.category === 'name' || c.category === 'dob'
    ? 'Found right after a label such as "Name" or "Date of birth".'
    : 'The format matches. There is no check digit to confirm it.';
}
