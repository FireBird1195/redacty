import { useState } from 'react';
import type { ExportProgress, ExportQuality } from '../../types/export';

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

/** Export settings, progress and errors, in one modal. */
export function ExportDialog({ pageCount, boxCount, pendingSuggestions, progress, error, onStart, onCancel, onClose }: Props) {
  const [quality, setQuality] = useState<ExportQuality>('balanced');
  const running = progress !== null && !error;

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center" role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="export-title" className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <h2 id="export-title" className="text-lg font-semibold">
          Create redacted PDF
        </h2>

        {error ? (
          <>
            <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-900 ring-1 ring-red-200">
              {error}
            </p>
            <p className="mt-2 text-sm text-stone-600">No file was created. Your boxes are unchanged.</p>
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-stone-700 hover:bg-stone-100">
                Back to editing
              </button>
            </div>
          </>
        ) : running ? (
          <div className="mt-4" role="status" aria-live="polite">
            <p className="text-sm text-stone-700" data-testid="export-progress">
              {progress.phase === 'rendering'
                ? `Redacting page ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…`
                : progress.phase === 'building'
                  ? 'Building the new PDF…'
                  : 'Checking the result…'}
            </p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-200">
              <div
                className="h-full bg-stone-900 transition-[width]"
                style={{ width: `${((progress.phase === 'rendering' ? progress.done : progress.total) / Math.max(1, progress.total)) * 100}%` }}
              />
            </div>
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={onCancel} className="rounded-lg px-4 py-2 text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100">
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <ul className="mt-3 space-y-1 text-sm text-stone-700">
              <li>
                {boxCount} redaction {boxCount === 1 ? 'box' : 'boxes'} across {pageCount} {pageCount === 1 ? 'page' : 'pages'}
              </li>
              {pendingSuggestions > 0 && (
                <li className="text-amber-800">
                  {pendingSuggestions} {pendingSuggestions === 1 ? 'suggestion has' : 'suggestions have'} not been reviewed and
                  will not be redacted
                </li>
              )}
              {boxCount === 0 && <li className="text-amber-800">You haven't redacted anything yet</li>}
            </ul>
            <fieldset className="mt-4">
              <legend className="text-sm font-medium">Quality</legend>
              {(
                [
                  ['balanced', 'Balanced', '150 DPI. Smaller file, good for email and WhatsApp.'],
                  ['high', 'High resolution', '300 DPI. Sharper for printing, larger file.'],
                ] as const
              ).map(([value, label, hint]) => (
                <label key={value} className="mt-2 flex cursor-pointer gap-3 rounded-lg p-2 ring-1 ring-stone-200 has-checked:ring-2 has-checked:ring-stone-900">
                  <input type="radio" name="quality" value={value} checked={quality === value} onChange={() => setQuality(value)} className="mt-1" />
                  <span>
                    <span className="block text-sm font-medium">{label}</span>
                    <span className="block text-xs text-stone-500">{hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <p className="mt-3 text-xs leading-relaxed text-stone-500">
              Every page becomes an image with your boxes burned in. The new PDF won't contain the original text, so it
              can't be searched or copied.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-stone-700 hover:bg-stone-100">
                Cancel
              </button>
              <button type="button" onClick={() => onStart(quality)} className="rounded-lg bg-stone-900 px-4 py-2 font-medium text-white hover:bg-stone-700">
                Create redacted PDF
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
