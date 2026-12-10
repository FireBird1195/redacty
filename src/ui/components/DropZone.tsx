import { useRef, useState, type DragEvent } from 'react';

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
      className={[
        'flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed bg-white text-center transition-colors',
        compact ? 'px-6 py-8' : 'px-6 py-14',
        dragging ? 'border-stone-900 bg-stone-50' : 'border-stone-300',
      ].join(' ')}
    >
      {!compact && (
        <svg aria-hidden viewBox="0 0 24 24" className="size-10 stroke-stone-400" fill="none" strokeWidth="1.5">
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
          <path d="M14 3v5h5M8 13h8M8 17h5" />
        </svg>
      )}
      <p className="text-stone-700">
        <span className="hidden sm:inline">Drag a PDF here, or </span>
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="rounded-lg bg-stone-900 px-4 py-2 font-medium text-white hover:bg-stone-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
        >
          Choose a PDF
        </button>
      </p>
      <p className="text-xs text-stone-500">Up to 50 MB and 100 pages</p>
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
