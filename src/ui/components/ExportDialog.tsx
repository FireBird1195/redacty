import { useRef, useState } from 'react';
import { useFocusTrap } from '../useFocusTrap';
import type { ExportProgress, ExportQuality } from '../../types/export';
import { btn, link, notice } from '../kit';
import { DEFAULT_OUTPUT_NAME, nameLooksPrivate } from '../../export/outputName';

interface Props {
  /** The suggested name, when it has a place in a set ("redacted-03.pdf"). */
  defaultName?: string;
  /** The file was a photo or Word file: say the copy comes back as a PDF. */
  convertedFrom?: 'photo' | 'word';
  pageCount: number;
  boxCount: number;
  pendingSuggestions: number;
  progress: ExportProgress | null;
  error: string | null;
  onStart: (quality: ExportQuality, outputName: string) => void;
  onCancel: () => void;
  onClose: () => void;
  /** Close the dialog and open the review list. */
  onReview: () => void;
}

/**
 * Says exactly what export will do, then shows real progress (the bar only
 * moves when a page has been redacted), then any error.
 */
export function ExportDialog({ defaultName = DEFAULT_OUTPUT_NAME, convertedFrom, pageCount, boxCount, pendingSuggestions, progress, error, onStart, onCancel, onClose, onReview }: Props) {
  const [quality, setQuality] = useState<ExportQuality>('balanced');
  const [name, setName] = useState(defaultName);
  const namePrivate = nameLooksPrivate(name);
  const box = useRef<HTMLDivElement>(null);
  const running = progress !== null && !error;
  const fraction = progress ? (progress.phase === 'rendering' ? progress.done : progress.total) / Math.max(1, progress.total) : 0;
  useFocusTrap(box, { onEscape: running ? undefined : onClose });
  const pages = (n: number) => `${n} ${n === 1 ? 'page' : 'pages'}`;

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-night/80 sm:items-center sm:p-4" role="presentation">
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-title"
        className="fade-in max-h-[92vh] w-full max-w-md overflow-y-auto border-t-[6px] border-manila bg-paper p-6 shadow-[0_20px_48px_rgb(0_0_0/0.45)]"
      >
        <p className="tw-label text-ink-2">Final step</p>
        <h2 id="export-title" className="mt-1 text-[22px] font-bold tracking-[-0.012em]">
          Create redacted PDF
        </h2>

        {error ? (
          <>
            <p role="alert" className={`${notice.error} mt-4`}>
              {error}
            </p>
            <p className="mt-3 text-ink-2">No file was created. Your boxes are unchanged.</p>
            <div className="mt-6 flex justify-end">
              <button type="button" onClick={onClose} className={btn.secondary}>
                Back to editing
              </button>
            </div>
          </>
        ) : running ? (
          <div className="mt-4" role="status" aria-live="polite">
            <p data-testid="export-progress" className="sr-only">
              {progress.phase === 'rendering'
                ? `Redacting page ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…`
                : progress.phase === 'building'
                  ? 'Building the new PDF…'
                  : 'Checking the new file…'}
            </p>
            {/* Labour illusion, honestly: the three real stages, ticked off as they finish. */}
            <ol aria-hidden className="space-y-2.5">
              {(
                [
                  ['rendering', `Burning boxes into page ${Math.min(progress.done + 1, progress.total)} of ${progress.total}`, 'Boxes burned into every page'],
                  ['building', 'Building the new PDF', 'New PDF built'],
                  ['verifying', 'Checking the new file', 'Checked'],
                ] as const
              ).map(([phase, doing, done], i) => {
                const order = ['rendering', 'building', 'verifying'];
                const at = order.indexOf(progress.phase);
                const state = i < at ? 'done' : i === at ? 'doing' : 'todo';
                return (
                  <li key={phase} className={`flex items-center gap-3 ${state === 'todo' ? 'text-ink-2/70' : ''}`}>
                    <span
                      className={[
                        'flex size-6 shrink-0 items-center justify-center rounded-full border-2 text-[13px] font-bold',
                        state === 'done' ? 'stamp-in border-teal bg-teal text-white [--stamp-rot:0deg]' : state === 'doing' ? 'border-ink' : 'border-rule',
                      ].join(' ')}
                    >
                      {state === 'done' ? '✓' : state === 'doing' ? <span className="size-2 rounded-full bg-ink" /> : ''}
                    </span>
                    <span className={state === 'doing' ? 'font-semibold' : ''}>{state === 'done' ? done : `${doing}…`}</span>
                  </li>
                );
              })}
            </ol>
            {/* The progress bar is a redaction bar being drawn. */}
            <div className="mt-4 h-3 bg-shade">
              <div className="h-full bg-redact transition-[width] motion-reduce:transition-none duration-150" style={{ width: `${fraction * 100}%` }} />
            </div>
            <div className="mt-6 flex justify-end">
              <button type="button" onClick={onCancel} className={btn.secondary}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            {convertedFrom && (
              <p className="mt-2 font-semibold" data-testid="export-format-note">
                You'll get a PDF back, not a {convertedFrom === 'photo' ? 'photo' : 'Word file'}.
              </p>
            )}
            <p className="mt-2">
              {boxCount === 0
                ? `Nothing is marked, so ${pages(pageCount)} will be copied with nothing hidden.`
                : `${boxCount} ${boxCount === 1 ? 'box' : 'boxes'} will be burned into ${pages(pageCount)}.`}{' '}
              Every page becomes an image, so the new PDF has no text to copy or search.
            </p>
            <p className="mt-2 text-[14px] text-ink-2" data-testid="export-tradeoffs">
              It also won't have a password or a digital signature, even if this file does. If someone needs to check a
              signature, they'll need the original.
            </p>
            {pendingSuggestions > 0 && (
              <p className={`${notice.warn} mt-4`}>
                {pendingSuggestions} {pendingSuggestions === 1 ? 'suggestion has' : 'suggestions have'} not been reviewed and
                will not be redacted.{' '}
                <button type="button" onClick={onReview} className={link}>
                  Review them
                </button>
              </p>
            )}
            {boxCount === 0 && pendingSuggestions === 0 && (
              <p className={`${notice.warn} mt-4`}>You haven't redacted anything yet</p>
            )}
            <fieldset className="mt-5">
              <legend className="font-semibold">Quality</legend>
              {(
                [
                  ['balanced', 'Balanced', '150 DPI. Smaller file, fine for email and WhatsApp.'],
                  ['high', 'High resolution', '300 DPI. Sharper for printing, larger file.'],
                ] as const
              ).map(([value, label, hint]) => (
                <label key={value} className="mt-2 flex cursor-pointer gap-3 rounded-[var(--radius-ctl)] p-2.5 ring-1 ring-rule ring-inset has-checked:ring-2 has-checked:ring-ink">
                  <input type="radio" name="quality" value={value} checked={quality === value} onChange={() => setQuality(value)} className="mt-1 accent-ink" />
                  <span>
                    <span className="block font-medium">{label}</span>
                    <span className="block text-[13px] text-ink-2">{hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="mt-5 block">
              <span className="font-semibold">File name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                spellCheck={false}
                autoComplete="off"
                aria-describedby="file-name-hint"
                className="mt-1.5 block h-10 w-full rounded-[var(--radius-ctl)] bg-paper px-3 font-mono text-[14px] ring-1 ring-rule-strong ring-inset focus:ring-2 focus:ring-ink focus:outline-none"
              />
              <span id="file-name-hint" className={`mt-1 block text-[13px] ${namePrivate ? 'font-semibold text-error' : 'text-ink-2'}`}>
                {namePrivate
                  ? 'This name seems to contain a private detail. Change it before you share.'
                  : "Your file's own name isn't reused, since names often hold private details. Rename it if you like."}
              </span>
            </label>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={onClose} className={btn.quiet}>
                Cancel
              </button>
              <button type="button" onClick={() => onStart(quality, name)} className={btn.gold}>
                Create redacted PDF
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
