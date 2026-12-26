import { useRef, useState } from 'react';
import { useFocusTrap } from '../useFocusTrap';
import { FORMATS, type ExportProgress, type ExportQuality, type OutputFormat } from '../../types/export';
import { btn, link, notice } from '../kit';
import { nameLooksPrivate, tidyFileName } from '../../export/outputName';
import { ExportSteps } from './ExportSteps';

interface Props {
  /** The suggested name, when it has a place in a set ("redacted-03.pdf"). */
  defaultName?: string;
  /** The file was a Word file: say the copy comes back as a PDF. */
  fromWord?: boolean;
  /** The file is a photo: it comes back as this kind of photo, or as a PDF if they'd rather. */
  photo?: { format: 'jpg' | 'png'; name: string };
  pageCount: number;
  boxCount: number;
  pendingSuggestions: number;
  progress: ExportProgress | null;
  error: string | null;
  onStart: (quality: ExportQuality, outputName: string, format: OutputFormat) => void;
  onCancel: () => void;
  onClose: () => void;
  /** Close the dialog and open the review list. */
  onReview: () => void;
}

/** Photos that come back as a JPG although they weren't one. */
const UNUSUAL = /\.(hei[cf]|webp)$/i;

/**
 * Says exactly what export will do, then shows real progress (the bar only
 * moves when a page has been redacted), then any error.
 */
export function ExportDialog({ defaultName, fromWord, photo, pageCount, boxCount, pendingSuggestions, progress, error, onStart, onCancel, onClose, onReview }: Props) {
  const [quality, setQuality] = useState<ExportQuality>('balanced');
  const [format, setFormat] = useState<OutputFormat>(photo?.format ?? 'pdf');
  const [name, setName] = useState(() => defaultName ?? tidyFileName('', photo?.format));
  const thing = format === 'pdf' ? 'PDF' : 'photo';
  const namePrivate = nameLooksPrivate(name);
  const box = useRef<HTMLDivElement>(null);
  const running = progress !== null && !error;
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
          Create redacted {thing}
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
          <ExportSteps progress={progress} what={format === 'pdf' ? 'pdf' : 'photo'} onCancel={onCancel} />
        ) : (
          <>
            {fromWord && (
              <p className="mt-2 font-semibold" data-testid="export-format-note">
                You'll get a PDF back, not a Word file.
              </p>
            )}
            <p className="mt-2">
              {boxCount === 0
                ? `Nothing is marked, so ${photo ? 'the photo' : pages(pageCount)} will be copied with nothing hidden.`
                : `${boxCount} ${boxCount === 1 ? 'box' : 'boxes'} will be burned into ${photo ? 'the photo' : pages(pageCount)}.`}{' '}
              {photo ? 'Its location, camera details and date are left out.' : 'Every page becomes an image, so the new PDF has no text to copy or search.'}
            </p>
            {!photo && (
              <p className="mt-2 text-[14px] text-ink-2" data-testid="export-tradeoffs">
                It also won't have a password or a digital signature, even if this file does. If someone needs to check a
                signature, they'll need the original.
              </p>
            )}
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
            {photo && (
              <Options
                legend="Save as"
                name="format"
                value={format}
                onPick={(f) => {
                  setFormat(f);
                  setName((n) => tidyFileName(n, f));
                }}
                options={[
                  [photo.format, `Photo (${FORMATS[photo.format].name})`, `Same size as your photo.${UNUSUAL.test(photo.name) ? ' JPG opens everywhere.' : ''}`],
                  ['pdf', 'PDF', 'For forms and offices that ask for one.'],
                ]}
              />
            )}
            {format === 'pdf' && (
              <Options
                legend="Quality"
                name="quality"
                value={quality}
                onPick={setQuality}
                options={[
                  ['balanced', 'Balanced', '150 DPI. Smaller file, fine for email and WhatsApp.'],
                  ['high', 'High resolution', '300 DPI. Sharper for printing, larger file.'],
                ]}
              />
            )}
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
              <button type="button" onClick={() => onStart(quality, name, format)} className={btn.gold}>
                Create redacted {thing}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

interface OptionsProps<T extends string> {
  legend: string;
  name: string;
  value: T;
  options: [value: T, label: string, hint: string][];
  onPick: (value: T) => void;
}

function Options<T extends string>({ legend, name, value: picked, options, onPick }: OptionsProps<T>) {
  return (
    <fieldset className="mt-5">
      <legend className="font-semibold">{legend}</legend>
      {options.map(([value, label, hint]) => (
        <label key={value} className="mt-2 flex cursor-pointer gap-3 rounded-[var(--radius-ctl)] p-2.5 ring-1 ring-rule ring-inset has-checked:ring-2 has-checked:ring-ink">
          <input type="radio" name={name} value={value} checked={picked === value} onChange={() => onPick(value)} className="mt-1 accent-ink" />
          <span>
            <span className="block font-medium">{label}</span>
            <span className="block text-[13px] text-ink-2">{hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
