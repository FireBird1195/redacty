import { useRef, useState, type DragEvent } from 'react';
import { btn } from '../kit';

interface Props {
  onFile: (file: File) => void;
  compact?: boolean;
}

/**
 * File input via drag and drop or the system file picker.
 * Both use the browser's File API: the file is read locally, never uploaded.
 * The real <input type="file"> stays in the page (visually hidden) so keyboard
 * and screen-reader users, and mobile browsers, get the native picker.
 */
export function DropZone({ onFile, compact = false }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) onFile(file);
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
        'flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed text-center transition-colors',
        compact ? 'px-6 py-7' : 'px-6 py-12',
        dragging ? 'border-byte bg-byte/10' : 'border-line bg-navy/70 hover:border-navy-3',
      ].join(' ')}
    >
      {!compact && (
        <svg aria-hidden viewBox="0 0 24 24" className="size-10 stroke-cyan" fill="none" strokeWidth="1.5">
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
          <path d="M14 3v5h5M12 18v-6M9.5 14.5 12 12l2.5 2.5" />
        </svg>
      )}
      <button type="button" onClick={() => input.current?.click()} className={`${btn.primary} px-6 py-3 text-base`}>
        Upload PDF
      </button>
      <p className="text-sm text-muted">
        <span className="hidden sm:inline">or drag and drop it here · </span>up to 50 MB and 100 pages
      </p>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        aria-label="Choose a PDF file"
        data-testid="file-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
          e.target.value = ''; // allow choosing the same file again
        }}
      />
    </div>
  );
}
