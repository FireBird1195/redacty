import { listPages } from '../../detect/scan';
import type { ScanState } from '../../state/useScan';
import type { BarcodeScanState } from '../../state/useBarcodeScan';
import { CATEGORY_LABELS, CATEGORY_ORDER, type DetectionCandidate } from '../../types/detection';

/**
 * "What did we miss?" opens a pre-filled GitHub issue in a new tab. Nothing
 * from the document is included: the user only ticks what KIND of detail was
 * missed. This is the only learning loop, and it's fully voluntary.
 */
const MISSED_BODY = `Which kind of detail did Redacty miss? Tick any that apply. Please do NOT paste the actual details.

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
const MISSED_URL = `https://github.com/FireBird1195/redacty/issues/new?labels=missed-detection&title=${encodeURIComponent('Missed detection: ')}&body=${encodeURIComponent(MISSED_BODY)}`;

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
  onRunOcr: () => void;
  statusOf: (c: DetectionCandidate) => CandidateStatus;
  onAccept: (candidates: DetectionCandidate[]) => void;
  onReject: (c: DetectionCandidate) => void;
  onRestore: (c: DetectionCandidate) => void;
  onShow: (c: DetectionCandidate) => void;
}

/**
 * Review panel for automatic suggestions. Nothing is redacted until the user
 * accepts it (Principle 5), and the copy never claims the document is clean.
 */
export function SuggestionsPanel({ scan, barcodes, candidates, ocr, onRunOcr, statusOf, onAccept, onReject, onRestore, onShow }: Props) {
  if (scan.status === 'scanning') {
    return (
      <div role="status" aria-live="polite" className="flex items-center gap-3 p-4 text-sm text-stone-600">
        <span className="size-4 animate-spin rounded-full border-2 border-stone-300 border-t-stone-900" />
        Checking page {Math.min(scan.done + 1, scan.total)} of {scan.total} for sensitive details…
      </div>
    );
  }
  if (scan.status === 'error') {
    return (
      <p role="alert" className="m-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
        Automatic checking failed for this file. Please box sensitive areas yourself.
      </p>
    );
  }

  const { pageText, imageRegions } = scan.result;
  const scanned = pageText.flatMap((s, i) => (s === 'has-text' ? [] : [i]));
  const mixed = pageText.flatMap((s, i) => (s === 'has-text' && imageRegions[i]?.length ? [i] : []));
  const needsOcr = scanned.length > 0 || mixed.length > 0;
  const textPages = pageText.length - scanned.length;
  const pending = candidates.filter((c) => statusOf(c) === 'pending');

  return (
    <div className="flex flex-col gap-3 p-4 text-sm" data-testid="suggestions-panel">
      {scanned.length > 0 && (
        <p className="rounded-lg bg-amber-50 p-3 text-amber-900 ring-1 ring-amber-200" data-testid="scan-warning">
          {scanned.length === 1 ? 'Page' : 'Pages'} {listPages(scanned)} {scanned.length === 1 ? 'is a scan' : 'are scans'}, so
          we can't check {scanned.length === 1 ? 'it' : 'them'}. Please box sensitive areas yourself.
        </p>
      )}
      {mixed.length > 0 && ocr.status !== 'done' && (
        <p className="rounded-lg bg-sky-50 p-3 text-sky-900 ring-1 ring-sky-200" data-testid="image-warning">
          {mixed.length === 1 ? 'Page' : 'Pages'} {listPages(mixed)} also {mixed.length === 1 ? 'has' : 'have'} images (photos,
          scanned cards or QR codes). Text inside images isn't checked automatically.
        </p>
      )}
      {barcodes.status === 'scanning' && (
        <p role="status" aria-live="polite" className="flex items-center gap-2 text-stone-600" data-testid="barcode-progress">
          <span className="size-3.5 animate-spin rounded-full border-2 border-stone-300 border-t-stone-900" />
          Looking for QR codes, barcodes and photos: page {barcodes.done + 1} of {barcodes.total}…
        </p>
      )}
      {barcodes.status === 'error' && (
        <p role="alert" className="rounded-lg bg-amber-50 p-3 text-amber-900 ring-1 ring-amber-200">
          Checking for QR codes and barcodes failed. Please box any you see yourself.
        </p>
      )}
      {needsOcr && <OcrCard ocr={ocr} onRun={onRunOcr} />}
      {textPages > 0 && candidates.length === 0 && (
        <p className="rounded-lg bg-stone-100 p-3 text-stone-800" data-testid="no-detections">
          No sensitive data detected. Please box anything we missed.
        </p>
      )}

      {candidates.length > 0 && (
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">
            {candidates.length} {candidates.length === 1 ? 'suggestion' : 'suggestions'}
          </h2>
          {pending.length > 1 && (
            <button
              type="button"
              onClick={() => onAccept(pending)}
              className="rounded-md bg-stone-900 px-3 py-1.5 font-medium text-white hover:bg-stone-700"
            >
              Redact all {pending.length}
            </button>
          )}
        </div>
      )}

      {CATEGORY_ORDER.map((category) => {
        const items = candidates.filter((c) => c.category === category);
        if (items.length === 0) return null;
        const pendingHere = items.filter((c) => statusOf(c) === 'pending');
        return (
          <section key={category} aria-label={CATEGORY_LABELS[category]} data-testid={`category-${category}`}>
            <div className="mb-1 flex items-center justify-between">
              <h3 className="font-medium text-stone-700">
                {CATEGORY_LABELS[category]} <span className="text-stone-400">({items.length})</span>
              </h3>
              {pendingHere.length > 1 && (
                <button type="button" onClick={() => onAccept(pendingHere)} className="text-xs font-medium text-stone-700 underline">
                  Redact these {pendingHere.length}
                </button>
              )}
            </div>
            <ul className="flex flex-col gap-1.5">
              {items.map((c) => (
                <SuggestionRow
                  key={c.id}
                  c={c}
                  status={statusOf(c)}
                  onAccept={() => onAccept([c])}
                  onReject={() => onReject(c)}
                  onRestore={() => onRestore(c)}
                  onShow={() => onShow(c)}
                />
              ))}
            </ul>
          </section>
        );
      })}

      <p className="text-xs leading-relaxed text-stone-500">
        Suggestions come from patterns checked on this device. Matching a format doesn't prove a number is real, and
        some details can be missed, especially names, addresses and amounts. Review every page before exporting.
      </p>
      <a
        href={MISSED_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="text-xs text-stone-600 underline"
        data-testid="report-missed"
      >
        Did we miss something? Tell us what kind (never the details)
      </a>
    </div>
  );
}

function OcrCard({ ocr, onRun }: { ocr: OcrState; onRun: () => void }) {
  if (ocr.status === 'running') {
    return (
      <div role="status" aria-live="polite" className="rounded-lg bg-white p-3 ring-1 ring-stone-200" data-testid="ocr-progress">
        <p className="flex items-center gap-2">
          <span className="size-4 animate-spin rounded-full border-2 border-stone-300 border-t-stone-900" />
          {ocr.loadingEngine ? 'Loading the text reader…' : `Reading images: ${ocr.done + 1} of ${ocr.total}…`}
        </p>
      </div>
    );
  }
  if (ocr.status === 'done') {
    return (
      <p className="rounded-lg bg-white p-3 text-stone-700 ring-1 ring-stone-200" data-testid="ocr-done">
        Read text in {ocr.areas} image {ocr.areas === 1 ? 'area' : 'areas'}: {ocr.found}{' '}
        {ocr.found === 1 ? 'suggestion' : 'suggestions'} added. Reading images is less reliable than reading text, so check
        those areas yourself too.
      </p>
    );
  }
  return (
    <div className="rounded-lg bg-white p-3 ring-1 ring-stone-200">
      {ocr.status === 'error' && (
        <p role="alert" className="mb-2 text-red-800">
          Reading images failed: {ocr.message}
        </p>
      )}
      <button type="button" onClick={onRun} className="rounded-md bg-stone-900 px-3 py-1.5 font-medium text-white hover:bg-stone-700">
        Read text in images (OCR)
      </button>
      <p className="mt-2 text-xs leading-relaxed text-stone-500">
        Runs on this device. The first time, it loads about 7 MB from Redacty's own site. It can take a minute and may
        misread blurry text.
      </p>
    </div>
  );
}

function SuggestionRow(props: {
  c: DetectionCandidate;
  status: CandidateStatus;
  onAccept: () => void;
  onReject: () => void;
  onRestore: () => void;
  onShow: () => void;
}) {
  const { c, status } = props;
  return (
    <li
      data-testid="suggestion"
      data-status={status}
      data-category={c.category}
      className={[
        'rounded-lg p-2.5 ring-1',
        status === 'accepted' ? 'bg-stone-900/5 ring-stone-300' : status === 'rejected' ? 'bg-white ring-stone-200 opacity-60' : 'bg-white ring-amber-300',
      ].join(' ')}
    >
      <button type="button" onClick={props.onShow} className="block w-full text-left" aria-label={`Show on page ${c.page + 1}`}>
        <span className={['block truncate font-mono text-[13px]', status === 'rejected' ? 'line-through' : ''].join(' ')}>
          {c.matchedText}
        </span>
        <span className="mt-0.5 flex items-center gap-2 text-xs text-stone-500">
          Page {c.page + 1}
          <span
            className="rounded bg-stone-100 px-1.5 py-0.5"
            title={badgeTitle(c)}
          >
            {badgeText(c)}
          </span>
          {c.fromImage && <span className="rounded bg-sky-50 px-1.5 py-0.5 text-sky-800">Read from image</span>}
        </span>
      </button>
      <div className="mt-2 flex gap-2">
        {status === 'pending' && (
          <>
            <button
              type="button"
              onClick={props.onAccept}
              className="rounded-md bg-stone-900 px-3 py-1 text-xs font-medium text-white hover:bg-stone-700"
              aria-label={`Redact ${c.matchedText}`}
            >
              Redact
            </button>
            <button
              type="button"
              onClick={props.onReject}
              className="rounded-md px-3 py-1 text-xs text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100"
              aria-label={`Ignore ${c.matchedText}`}
            >
              Ignore
            </button>
          </>
        )}
        {status === 'accepted' && <span className="text-xs font-medium text-stone-700">✓ Redaction box added</span>}
        {status === 'rejected' && (
          <button type="button" onClick={props.onRestore} className="text-xs text-stone-700 underline">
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
