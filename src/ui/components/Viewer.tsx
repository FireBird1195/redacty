import { useEffect, useReducer, useRef, useState } from 'react';
import type { OpenedPdf } from '../../pdf/load';
import { displayedSizePt, fitWidthScale } from '../../geometry/viewport';
import { initialViewerState, viewerReducer } from '../../state/viewerReducer';
import { MAX_ZOOM, MIN_ZOOM } from '../../lib/limits';
import { PageView } from './PageView';

interface Props {
  doc: OpenedPdf;
  onClose: () => void;
}

/** Widest a page gets at 100% zoom on large screens, in CSS pixels. */
const MAX_FIT_WIDTH = 880;
const SIDE_PADDING = 16;

/**
 * Scrollable, zoomable column of pages.
 *
 * Responsive sizing: a ResizeObserver measures the available width; "fit width"
 * is recomputed on every resize, and zoom is applied on top of it. Page sizes are
 * derived, never stored, so rotating a phone just re-lays-out the pages.
 */
export function Viewer({ doc, onClose }: Props) {
  const { info, proxy } = doc;
  const [viewer, dispatch] = useReducer(viewerReducer, { ...initialViewerState, pageCount: info.pageCount });
  const scroller = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const scrollingToPage = useRef(false);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setAvailableWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Keep "Page X of Y" in sync with whichever page is most visible.
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const ratios = new Map<number, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) ratios.set(Number((e.target as HTMLElement).dataset.page), e.intersectionRatio);
        if (scrollingToPage.current) return;
        let best = -1;
        let bestRatio = 0;
        for (const [page, ratio] of ratios) {
          if (ratio > bestRatio) {
            best = page;
            bestRatio = ratio;
          }
        }
        if (best >= 0) dispatch({ type: 'pageVisible', page: best });
      },
      { root, threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    pageRefs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [info.pageCount]);

  function goTo(page: number) {
    const target = Math.max(0, Math.min(info.pageCount - 1, page));
    dispatch({ type: 'goto', page: target });
    scrollingToPage.current = true;
    pageRefs.current[target]?.scrollIntoView({ block: 'start' });
    window.setTimeout(() => (scrollingToPage.current = false), 150);
  }

  const columnWidth = Math.max(0, Math.min(availableWidth - SIDE_PADDING * 2, MAX_FIT_WIDTH));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-white px-3 py-2 text-sm">
        <p className="mr-auto max-w-[40vw] truncate font-medium" title={info.fileName}>
          {info.fileName}
        </p>
        <nav aria-label="Page navigation" className="flex items-center gap-1">
          <ToolbarButton label="Previous page" disabled={viewer.currentPage === 0} onClick={() => goTo(viewer.currentPage - 1)}>
            ‹
          </ToolbarButton>
          <span className="min-w-20 text-center tabular-nums" aria-live="polite" data-testid="page-indicator">
            Page {viewer.currentPage + 1} of {info.pageCount}
          </span>
          <ToolbarButton
            label="Next page"
            disabled={viewer.currentPage >= info.pageCount - 1}
            onClick={() => goTo(viewer.currentPage + 1)}
          >
            ›
          </ToolbarButton>
        </nav>
        <div className="flex items-center gap-1" role="group" aria-label="Zoom">
          <ToolbarButton label="Zoom out" disabled={viewer.zoom <= MIN_ZOOM} onClick={() => dispatch({ type: 'zoomOut' })}>
            −
          </ToolbarButton>
          <button
            type="button"
            onClick={() => dispatch({ type: 'zoomFit' })}
            className="min-w-14 rounded-md px-2 py-1 tabular-nums hover:bg-stone-100"
            aria-label="Fit page to width"
            data-testid="zoom-level"
          >
            {Math.round(viewer.zoom * 100)}%
          </button>
          <ToolbarButton label="Zoom in" disabled={viewer.zoom >= MAX_ZOOM} onClick={() => dispatch({ type: 'zoomIn' })}>
            +
          </ToolbarButton>
        </div>
        <button type="button" onClick={onClose} className="rounded-md px-3 py-1 text-stone-700 hover:bg-stone-100">
          Close
        </button>
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-auto bg-stone-200/70" data-testid="page-scroller">
        {columnWidth > 0 && (
          <div className="flex w-max min-w-full flex-col items-center gap-4 py-4" style={{ paddingInline: SIDE_PADDING }}>
            {info.pages.map((page) => {
              const scale = fitWidthScale(page, columnWidth) * viewer.zoom;
              const size = displayedSizePt(page);
              return (
                <div
                  key={page.index}
                  ref={(el) => {
                    pageRefs.current[page.index] = el;
                  }}
                  data-page={page.index}
                  className="scroll-mt-4"
                >
                  <PageView
                    proxy={proxy}
                    page={page}
                    cssWidth={size.width * scale}
                    cssHeight={size.height * scale}
                    scale={scale}
                    scrollRoot={scroller}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function ToolbarButton(props: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="flex size-9 items-center justify-center rounded-md text-lg hover:bg-stone-100 disabled:opacity-30 disabled:hover:bg-transparent"
    >
      {props.children}
    </button>
  );
}
