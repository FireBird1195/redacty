import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { canvasPixelRatio } from '../../geometry/viewport';
import { MAX_CANVAS_PIXELS } from '../../lib/limits';
import { releaseCanvas, renderPageToCanvas } from '../../pdf/render';
import type { PDFDocumentProxy } from '../../pdf/pdfjs';
import type { PageInfo } from '../../types/pdf';

interface Props {
  proxy: PDFDocumentProxy;
  page: PageInfo;
  cssWidth: number;
  cssHeight: number;
  /** CSS pixels per PDF point. */
  scale: number;
  scrollRoot: RefObject<HTMLDivElement | null>;
  /** Overlay drawn on top of the page (the redaction layer). */
  children?: ReactNode;
  /** A small picture of the page, already drawn: shown until the sharp one is ready, so opening a file never flashes white. */
  picture?: string;
  /** Small preview in the thumbnails list: different test id and label, no loading text. */
  thumbnail?: boolean;
}

/** Re-render this long after the last zoom/resize, so rapid clicks don't queue work. */
const RERENDER_DELAY_MS = 120;

/**
 * One page.
 *
 * Memory strategy:
 * - Only pages near the visible area get a canvas. Far-away pages are blank
 *   placeholders of the right size, so scrolling and the scrollbar still work.
 * - When a page scrolls far away, its canvas memory is released.
 * - Each render draws into a fresh canvas, which is swapped in when complete.
 *   The old canvas stays visible (stretched by CSS) during zoom, so there is
 *   no flash of blank page.
 */
export function PageView({ proxy, page, cssWidth, cssHeight, scale, scrollRoot, children, picture, thumbnail = false }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [nearViewport, setNearViewport] = useState(false);
  const [renderStatus, setStatus] = useState<'idle' | 'rendering' | 'done' | 'error'>('idle');
  // Off-screen pages have no canvas, whatever the last render did.
  const status = nearViewport ? renderStatus : 'idle';

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setNearViewport(entry.isIntersecting), {
      root: scrollRoot.current,
      rootMargin: '100% 0px', // start rendering one screen-height ahead
    });
    io.observe(el);
    return () => io.disconnect();
  }, [scrollRoot]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    if (!nearViewport) {
      el.querySelectorAll('canvas').forEach((c) => {
        releaseCanvas(c);
        c.remove();
      });
      return;
    }

    let handle: ReturnType<typeof renderPageToCanvas> | null = null;
    let next: HTMLCanvasElement | null = null;
    const timer = window.setTimeout(() => {
      next = document.createElement('canvas');
      next.className = 'absolute inset-0 h-full w-full';
      next.setAttribute('aria-hidden', 'true');
      next.dataset.rotation = String(page.rotation);
      const ratio = canvasPixelRatio(cssWidth, cssHeight, window.devicePixelRatio, MAX_CANVAS_PIXELS);
      setStatus((s) => (s === 'done' && el.querySelector('canvas') ? s : 'rendering'));
      handle = renderPageToCanvas(proxy, page.index, next, scale, ratio, page.rotation);
      handle.promise.then(
        () => {
          if (!next || !next.width) return;
          el.querySelectorAll('canvas').forEach((old) => {
            releaseCanvas(old);
            old.remove();
          });
          el.appendChild(next);
          next = null;
          setStatus('done');
        },
        () => setStatus('error'),
      );
    }, RERENDER_DELAY_MS);

    return () => {
      window.clearTimeout(timer);
      handle?.cancel();
      releaseCanvas(next);
    };
  }, [nearViewport, proxy, page.index, page.rotation, scale, cssWidth, cssHeight]);

  // Just turned, and not drawn again yet: turn the picture there is, instead of
  // stretching it into the new shape. The next render replaces it.
  useLayoutEffect(() => {
    host.current?.querySelectorAll('canvas').forEach((c) => {
      const turned = (page.rotation - Number(c.dataset.rotation) + 360) % 360;
      if (turned === 0) return c.removeAttribute('style');
      const sideways = turned !== 180;
      c.style.cssText = `inset:auto;left:50%;top:50%;width:${sideways ? cssHeight : cssWidth}px;height:${sideways ? cssWidth : cssHeight}px;max-width:none;transform:translate(-50%,-50%) rotate(${turned}deg)`;
    });
  }, [page.rotation, cssWidth, cssHeight]);

  return (
    <div
      ref={host}
      role={thumbnail ? undefined : 'group'}
      aria-label={thumbnail ? undefined : `Page ${page.index + 1}`}
      data-testid={thumbnail ? `thumb-${page.index + 1}` : `page-${page.index + 1}`}
      data-status={status}
      className="relative overflow-hidden bg-white"
      style={{ width: cssWidth, height: cssHeight }}
    >
      {status !== 'done' && status !== 'error' && picture ? (
        <img src={picture} alt="" draggable={false} className="absolute inset-0 size-full" />
      ) : status !== 'done' && !thumbnail && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-ink-2">
          {status === 'error' ? `Page ${page.index + 1} could not be displayed` : `Loading page ${page.index + 1}…`}
        </div>
      )}
      {children}
    </div>
  );
}
