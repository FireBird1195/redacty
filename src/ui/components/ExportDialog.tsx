import { useState } from 'react';
import type { ExportProgress, ExportQuality } from '../../types/export';
import { Mascot } from '../brand/Mascot';
import { btn, card, notice } from '../kit';

interface Props {
  pageCount: number;
  boxCount: number;
  pendingSuggestions: number;
  progress: ExportProgress | null;
  error: string | null;
  onStart: (quality: ExportQuality) => void;
  onCancel: () => void;
  onClose: () => void;
}

/**
 * Pre-export review, then real progress, then errors, in one modal.
 * Progress only moves when a page has actually been redacted: no fake bars.
 */
export function ExportDialog({ pageCount, boxCount, pendingSuggestions, progress, error, onStart, onCancel, onClose }: Props) {
  const [quality, setQuality] = useState<ExportQuality>('balanced');
  const running = progress !== null && !error;
  const fraction = progress ? (progress.phase === 'rendering' ? progress.done : progress.total) / Math.max(1, progress.total) : 0;

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-void/75 sm:items-center sm:p-4" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-title"
        className={`${card} max-h-[92vh] w-full max-w-md overflow-y-auto rounded-b-none p-5 shadow-2xl sm:rounded-b-[var(--radius-card)]`}
      >
        <div className="flex items-center gap-3">
          <Mascot state={error ? 'error' : running ? 'eating' : 'idle'} size={40} />
          <h2 id="export-title" className="text-lg font-semibold">
            Create redacted PDF
          </h2>
        </div>

        {error ? (
          <>
            <p role="alert" className={`${notice.danger} mt-4`}>
              {error}
            </p>
            <p className="mt-2 text-sm text-muted">No file was created. Your boxes are unchanged.</p>
            <div className="mt-5 flex justify-end">
              <button type="button" onClick={onClose} className={btn.secondary}>
                Back to editing
              </button>
            </div>
          </>
        ) : running ? (
          <div className="mt-4" role="status" aria-live="polite">
            <p className="text-sm" data-testid="export-progress">
              {progress.phase === 'rendering'
                ? `Redacting page ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…`
                : progress.phase === 'building'
                  ? 'Building the new PDF…'
                  : 'Checking the result…'}
            </p>
            <div className="mt-3 h-3 overflow-hidden bg-void ring-1 ring-line">
              <div className="h-full bg-byte transition-[width]" style={{ width: `${fraction * 100}%` }} />
            </div>
            <p className="mt-2 font-mono text-xs text-faint">
              {progress.phase === 'rendering' ? `${progress.done}/${progress.total} pages` : progress.phase}
            </p>
            <div className="mt-5 flex justify-end">
              <button type="button" onClick={onCancel} className={btn.secondary}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Review before export: what will and won't be removed. */}
            <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-lg bg-void p-3 ring-1 ring-line">
                <dt className="text-xs text-muted">Boxes to burn in</dt>
                <dd className="font-mono text-xl text-ink">{boxCount}</dd>
              </div>
              <div className="rounded-lg bg-void p-3 ring-1 ring-line">
                <dt className="text-xs text-muted">Pages in the file</dt>
                <dd className="font-mono text-xl text-ink">{pageCount}</dd>
              </div>
            </dl>
            <ul className="mt-3 space-y-2 text-sm">
              {pendingSuggestions > 0 && (
                <li className={notice.warn}>
                  {pendingSuggestions} {pendingSuggestions === 1 ? 'suggestion has' : 'suggestions have'} not been reviewed and
                  will not be redacted
                </li>
              )}
              {boxCount === 0 && <li className={notice.warn}>You haven't redacted anything yet</li>}
            </ul>
            <fieldset className="mt-4">
              <legend className="text-sm font-medium">Quality</legend>
              {(
                [
                  ['balanced', 'Balanced', '150 DPI. Smaller file, good for email and WhatsApp.'],
                  ['high', 'High resolution', '300 DPI. Sharper for printing, larger file.'],
                ] as const
              ).map(([value, label, hint]) => (
                <label
                  key={value}
                  className="mt-2 flex cursor-pointer gap-3 rounded-lg p-2.5 ring-1 ring-line has-checked:bg-byte/5 has-checked:ring-2 has-checked:ring-byte"
                >
                  <input type="radio" name="quality" value={value} checked={quality === value} onChange={() => setQuality(value)} className="mt-1 accent-byte" />
                  <span>
                    <span className="block text-sm font-medium">{label}</span>
                    <span className="block text-xs text-muted">{hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <p className="mt-3 text-xs leading-relaxed text-muted">
              Every page becomes an image with your boxes burned in. The new PDF won't contain the original text, so it
              can't be searched or copied.
            </p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={onClose} className={btn.ghost}>
                Cancel
              </button>
              <button type="button" onClick={() => onStart(quality)} className={btn.primary}>
                Create redacted PDF
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
