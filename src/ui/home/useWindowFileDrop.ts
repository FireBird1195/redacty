import { useEffect, useRef, useState } from 'react';

/**
 * Lets people drop a PDF anywhere on the page, or paste one (Ctrl+V / Cmd+V
 * after copying a file), instead of aiming at the drop box. The file is read
 * by the browser like any other; nothing is sent anywhere.
 * Returns whether a file is being dragged over the window, for the overlay.
 */
export function useWindowFileDrop(onFile: (file: File) => void, enabled: boolean) {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  const handler = useRef(onFile);
  useEffect(() => {
    handler.current = onFile;
  });

  useEffect(() => {
    if (!enabled) return;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

    function enter(e: DragEvent) {
      if (!hasFiles(e)) return;
      depth.current += 1;
      setDragging(true);
    }
    function over(e: DragEvent) {
      if (hasFiles(e)) e.preventDefault();
    }
    function leave(e: DragEvent) {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setDragging(false);
    }
    function drop(e: DragEvent) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setDragging(false);
      const file = e.dataTransfer?.files[0];
      if (file) handler.current(file);
    }
    function paste(e: ClipboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      const file = e.clipboardData?.files[0];
      if (file) {
        e.preventDefault();
        handler.current(file);
      }
    }

    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
      window.removeEventListener('paste', paste);
      depth.current = 0;
    };
  }, [enabled]);

  return enabled && dragging;
}
