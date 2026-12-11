import { useRef, useState, type DragEvent } from 'react';
import { btn } from '../kit';

interface Props {
  onFile: (files: File[]) => void;
  /** A short version, for under an error message. */
  compact?: boolean;
}

/**
 * The drop target is drawn as a blank sheet of paper with one line already
 * redacted: the empty state shows what the tool does.
 * The real <input type="file"> stays in the page (visually hidden) so keyboard
 * and screen-reader users, and mobile browsers, get the native picker.
 * Either way the browser's File API reads the file locally; nothing is sent.
 */
export function DropZone({ onFile, compact = false }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) onFile(files);
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      data-dragging={dragging}
      className={[
        'relative flex flex-col bg-paper shadow-[0_1px_2px_rgb(0_0_0/0.08),0_8px_24px_rgb(0_0_0/0.08)] ring-1 transition-[box-shadow]',
        compact ? 'items-start gap-3 p-5' : 'aspect-[1/1.2] justify-between p-8 sm:aspect-[1/1.3] sm:p-10',
        dragging ? 'ring-2 ring-link' : 'ring-rule',
      ].join(' ')}
    >
      {!compact && (
        // A few lines of "document", one of them already blacked out.
        <div aria-hidden className="flex flex-col gap-2.5">
          <span className="h-2 w-2/5 bg-rule" />
          <span className="mt-3 h-1.5 w-11/12 bg-desk" />
          <span className="h-1.5 w-4/5 bg-desk" />
          <span className="flex gap-2">
            <span className="h-1.5 w-1/4 bg-desk" />
            <span className="-my-1 h-3.5 w-2/5 bg-redact" />
          </span>
          <span className="h-1.5 w-3/4 bg-desk" />
        </div>
      )}
      <div className={compact ? '' : 'flex flex-col items-start gap-3'}>
        {!compact && <p className="text-lg font-semibold">{dragging ? 'Drop it to open' : 'Drop a PDF, photo or Word file'}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => input.current?.click()} className={btn.primary}>
            {compact ? 'Open another PDF' : 'Open PDF'}
          </button>
          <span className="text-sm text-ink-2">PDF, Word or photos, up to 50 MB and 100 pages</span>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx,image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif"
        multiple
        className="sr-only"
        aria-label="Choose a PDF, Word file or photos"
        data-testid="file-input"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) onFile(files);
          e.target.value = ''; // allow choosing the same file again
        }}
      />
    </div>
  );
}
