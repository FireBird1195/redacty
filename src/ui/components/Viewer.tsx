import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { OpenedPdf } from '../../pdf/load';
import { displayedSizePt, fitWidthScale } from '../../geometry/viewport';
import { initialViewerState, viewerReducer } from '../../state/viewerReducer';
import { MAX_ZOOM, MIN_ZOOM } from '../../lib/limits';
import { PageView } from './PageView';
import { RedactionLayer } from './RedactionLayer';
import { SuggestionsPanel, type CandidateStatus, type OcrState } from './SuggestionsPanel';
import { ocrDetect, type OcrTarget } from '../../detect/ocrScan';
import { getOcrWorker } from '../../ocr/ocr';
import { useScan } from '../../state/useScan';
import { useBarcodeScan } from '../../state/useBarcodeScan';
import { imageCandidates } from '../../detect/imageCandidates';
import { ExportDialog } from './ExportDialog';
import { OutputPreview } from './OutputPreview';
import type { ExportProgress, ExportQuality, ExportResult } from '../../types/export';
import type { DetectionCandidate } from '../../types/detection';
import {
  boxesOnPage,
  canRedo,
  canUndo,
  effectiveRotation,
  initialRedactionState,
  NO_EDIT,
  redactionReducer,
} from '../../state/redactionReducer';
import { PageActions } from './PageActions';
import { RememberSetting } from './RememberSetting';
import { loadWork, purgeExpired, rememberEnabled, saveWork, type SavedWork } from '../../state/rememberBoxes';
import { Thumbnails } from './Thumbnails';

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
  const [redactions, edit] = useReducer(redactionReducer, initialRedactionState);
  // Mouse users start in draw mode. Touch users start in scroll mode, because
  // in draw mode a finger drag draws instead of scrolling.
  const [drawMode, setDrawMode] = useState(() => window.matchMedia?.('(pointer: fine)').matches ?? true);
  const [thumbsOpen, setThumbsOpen] = useState(false);

  // "Remember my boxes" (opt-in): offer to bring back earlier work on this file.
  const [remember, setRemember] = useState(() => rememberEnabled());
  const [savedWork, setSavedWork] = useState<SavedWork | null>(() => {
    purgeExpired();
    return rememberEnabled() && info.fingerprint ? loadWork(info.fingerprint, info.pageCount) : null;
  });
  useEffect(() => {
    if (!remember || !info.fingerprint || savedWork) return;
    saveWork(info.fingerprint, { pageCount: info.pageCount, boxes: redactions.present.boxes, pages: { ...redactions.present.pages } });
  }, [remember, info.fingerprint, info.pageCount, redactions.present, savedWork]);

  // Pages as shown and exported: the user's turns are added to each page's
  // own rotation. Boxes are stored unrotated, so turning never moves them
  // relative to the content underneath.
  const pageEdits = redactions.present.pages;
  const pages = useMemo(
    () => info.pages.map((p) => ({ ...p, rotation: effectiveRotation(p.rotation, pageEdits[p.index] ?? NO_EDIT) })),
    [info.pages, pageEdits],
  );
  const isRemoved = (i: number) => (pageEdits[i] ?? NO_EDIT).removed;
  const keptPages = pages.filter((p) => !isRemoved(p.index));

  // Automatic suggestions. A suggestion counts as accepted while any box made
  // from it exists, so undo/redo and deleting boxes keep the panel in sync.
  const scan = useScan(proxy);
  const [rejected, setRejected] = useState<Set<string>>(() => new Set());
  const [panelOpen, setPanelOpen] = useState(false);
  const acceptedIds = new Set(redactions.present.boxes.flatMap((b) => (b.detectionId ? [b.detectionId] : [])));
  const statusOf = (c: DetectionCandidate): CandidateStatus =>
    acceptedIds.has(c.id) ? 'accepted' : rejected.has(c.id) ? 'rejected' : 'pending';
  const [ocr, setOcr] = useState<OcrState>({ status: 'idle' });
  const [ocrCandidates, setOcrCandidates] = useState<DetectionCandidate[]>([]);
  const barcodes = useBarcodeScan(proxy, info.pages, scan.status === 'done');
  const barcodeCandidates = barcodes.status === 'waiting' ? [] : barcodes.found;
  const candidates =
    scan.status === 'done'
      ? [
          ...scan.result.candidates,
          ...ocrCandidates,
          ...barcodeCandidates,
          ...(barcodes.status === 'done' || barcodes.status === 'error'
            ? imageCandidates(scan.result.pageText, scan.result.imageRegions, barcodeCandidates)
            : []),
        ]
      : [];
  const uncheckedImages = (pageIndex: number) =>
    scan.status === 'done' && ocr.status !== 'done' && scan.result.pageText[pageIndex] === 'has-text'
      ? scan.result.imageRegions[pageIndex] ?? []
      : [];

  async function runOcr() {
    if (scan.status !== 'done') return;
    const targets: OcrTarget[] = [];
    scan.result.pageText.forEach((status, i) => {
      if (status !== 'has-text') targets.push({ page: info.pages[i] });
      else if (scan.result.imageRegions[i]?.length) targets.push({ page: info.pages[i], regions: scan.result.imageRegions[i] });
    });
    const areas = targets.reduce((n, t) => n + (t.regions?.length ?? 1), 0);
    try {
      setOcr({ status: 'running', done: 0, total: targets.length, loadingEngine: true });
      await getOcrWorker();
      const found = await ocrDetect(proxy, targets, {
        onProgress: (done, total) => setOcr({ status: 'running', done, total, loadingEngine: false }),
      });
      setOcrCandidates(found);
      setOcr({ status: 'done', found: found.length, areas });
    } catch (err) {
      setOcr({ status: 'error', message: err instanceof Error ? err.message : 'unknown error' });
    }
  }
  const pendingCount = candidates.filter((c) => statusOf(c) === 'pending').length;

  // Export state. The result lives only in memory until the user downloads it.
  const [exportOpen, setExportOpen] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const exportAbort = useRef<AbortController | null>(null);

  async function startExport(quality: ExportQuality) {
    const controller = new AbortController();
    exportAbort.current = controller;
    setExportError(null);
    setExportProgress({ phase: 'rendering', done: 0, total: info.pageCount });
    try {
      // The PDF writer is only needed at export, so it's downloaded then.
      const { exportRedactedPdf } = await import('../../export/exportPipeline');
      const result = await exportRedactedPdf({
        proxy,
        sourcePages: info.pages,
        pages: keptPages.map((p) => ({ index: p.index, rotation: p.rotation })),
        boxes: redactions.present.boxes,
        quality,
        fileName: info.fileName,
        signal: controller.signal,
        onProgress: setExportProgress,
      });
      setExportResult(result);
      setExportOpen(false);
      setExportProgress(null);
    } catch (err) {
      if ((err as { kind?: string } | null)?.kind === 'cancelled') {
        setExportProgress(null);
        setExportOpen(false);
        return;
      }
      setExportError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      exportAbort.current = null;
    }
  }

  function closeExport() {
    exportAbort.current?.abort();
    setExportOpen(false);
    setExportProgress(null);
    setExportError(null);
  }

  // Keyboard and switch users can't drag, so "Add box" places a box they can
  // then move with the arrow keys. Focus goes to the new box.
  const focusBox = useRef<string | null>(null);
  function addBoxWithKeyboard() {
    const id = crypto.randomUUID();
    focusBox.current = id;
    edit({ type: 'add', rect: { id, page: viewer.currentPage, rect: { x: 0.35, y: 0.45, width: 0.3, height: 0.05 }, source: 'manual' } });
    edit({ type: 'select', id });
  }
  useEffect(() => {
    const id = focusBox.current;
    if (!id) return;
    const el = document.querySelector<HTMLElement>(`[data-box-id="${id}"]`);
    if (el) {
      el.focus();
      focusBox.current = null;
    }
  }, [redactions]);

  function accept(list: DetectionCandidate[]) {
    // One undo step for the whole batch.
    edit({
      type: 'addMany',
      rects: list.flatMap((c) =>
        c.rects.map((rect) => ({ id: crypto.randomUUID(), page: c.page, rect, source: 'detection' as const, detectionId: c.id })),
      ),
    });
    setRejected((prev) => {
      const next = new Set(prev);
      list.forEach((c) => next.delete(c.id));
      return next;
    });
  }

  // Keyboard shortcuts: Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z or Ctrl+Y redo,
  // Delete/Backspace removes the selected box, Escape deselects.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') {
        e.preventDefault();
        edit({ type: e.shiftKey ? 'redo' : 'undo' });
      } else if (mod && key === 'y') {
        e.preventDefault();
        edit({ type: 'redo' });
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && redactions.selectedId) {
        e.preventDefault();
        edit({ type: 'delete', id: redactions.selectedId });
      } else if (e.key === 'Escape') {
        edit({ type: 'select', id: null });
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [redactions.selectedId]);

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
        <button
          type="button"
          onClick={() => setExportOpen(true)}
          className="rounded-md bg-stone-900 px-3 py-1.5 font-medium text-white hover:bg-stone-700"
        >
          Export
        </button>
      </div>

      <div
        role="toolbar"
        aria-label="Redaction tools"
        className="flex flex-wrap items-center gap-1 border-b border-stone-200 bg-white px-3 py-1.5 text-sm"
      >
        <button
          type="button"
          aria-pressed={drawMode}
          onClick={() => setDrawMode((d) => !d)}
          className={[
            'flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium',
            drawMode ? 'bg-stone-900 text-white' : 'text-stone-800 ring-1 ring-stone-300 hover:bg-stone-100',
          ].join(' ')}
        >
          <span aria-hidden className="inline-block h-3 w-4 rounded-sm bg-current" />
          {drawMode ? 'Drawing boxes' : 'Draw boxes'}
        </button>
        <button
          type="button"
          aria-pressed={thumbsOpen}
          onClick={() => setThumbsOpen((o) => !o)}
          className="hidden rounded-md px-2 py-1.5 text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100 md:block"
        >
          Pages
        </button>
        <button
          type="button"
          onClick={addBoxWithKeyboard}
          title="Adds a box in the middle of the current page. Move it with the arrow keys, resize with Alt + arrows."
          className="rounded-md px-2 py-1.5 text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100"
        >
          Add box
        </button>
        <span className="mx-1 h-5 w-px bg-stone-200" aria-hidden />
        <ToolbarButton label="Undo" disabled={!canUndo(redactions)} onClick={() => edit({ type: 'undo' })}>
          ↶
        </ToolbarButton>
        <ToolbarButton label="Redo" disabled={!canRedo(redactions)} onClick={() => edit({ type: 'redo' })}>
          ↷
        </ToolbarButton>
        <button
          type="button"
          disabled={boxesOnPage(redactions, viewer.currentPage).length === 0}
          onClick={() => edit({ type: 'clearPage', page: viewer.currentPage })}
          className="rounded-md px-2 py-1.5 text-stone-700 hover:bg-stone-100 disabled:opacity-30 disabled:hover:bg-transparent"
        >
          Clear page
        </button>
        <button
          type="button"
          disabled={redactions.present.boxes.length === 0}
          onClick={() => edit({ type: 'clearAll' })}
          className="rounded-md px-2 py-1.5 text-stone-700 hover:bg-stone-100 disabled:opacity-30 disabled:hover:bg-transparent"
        >
          Clear all
        </button>
        <button
          type="button"
          onClick={() => setPanelOpen((o) => !o)}
          aria-expanded={panelOpen}
          aria-controls="suggestions"
          className="rounded-md px-2 py-1.5 font-medium text-stone-800 ring-1 ring-amber-300 hover:bg-amber-50 md:hidden"
        >
          Suggestions{scan.status === 'done' ? ` (${pendingCount})` : '…'}
        </button>
        <span className="ml-auto text-stone-500 tabular-nums" aria-live="polite" data-testid="box-count">
          {redactions.present.boxes.length === 1 ? '1 box' : `${redactions.present.boxes.length} boxes`}
        </span>
      </div>

      <div className="relative flex min-h-0 flex-1">
      {thumbsOpen && (
        <aside aria-label="Page thumbnails" className="hidden w-32 shrink-0 border-r border-stone-200 bg-stone-100 md:block">
          <Thumbnails
            proxy={proxy}
            pages={pages}
            boxes={redactions.present.boxes}
            removed={isRemoved}
            current={viewer.currentPage}
            onGo={goTo}
          />
        </aside>
      )}
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto bg-stone-200/70" data-testid="page-scroller">
        {columnWidth > 0 && (
          <div className="flex w-max min-w-full flex-col items-center gap-4 py-4" style={{ paddingInline: SIDE_PADDING }}>
            {savedWork && (
              <div
                role="region"
                aria-label="Earlier work on this file"
                data-testid="restore-banner"
                className="flex w-full max-w-xl flex-wrap items-center gap-2 rounded-lg bg-white p-3 text-sm shadow-sm ring-1 ring-sky-200"
              >
                <p className="mr-auto">
                  You worked on this file here on {new Date(savedWork.savedAt).toLocaleDateString()}. Bring back your{' '}
                  {savedWork.boxes.length} {savedWork.boxes.length === 1 ? 'box' : 'boxes'}?
                </p>
                <button
                  type="button"
                  onClick={() => {
                    edit({ type: 'restore', snapshot: { boxes: savedWork.boxes, pages: savedWork.pages } });
                    setSavedWork(null);
                  }}
                  className="rounded-md bg-stone-900 px-3 py-1.5 font-medium text-white hover:bg-stone-700"
                >
                  Restore
                </button>
                <button type="button" onClick={() => setSavedWork(null)} className="rounded-md px-3 py-1.5 ring-1 ring-stone-300 hover:bg-stone-100">
                  Start fresh
                </button>
              </div>
            )}
            {pages.map((page) => {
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
                  <PageActions
                    pageNumber={page.index + 1}
                    removed={isRemoved(page.index)}
                    canRemove={keptPages.length > 1}
                    onTurn={(by) => edit({ type: 'turnPage', page: page.index, by })}
                    onBlackOut={() =>
                      edit({
                        type: 'add',
                        rect: { id: crypto.randomUUID(), page: page.index, rect: { x: 0, y: 0, width: 1, height: 1 }, source: 'manual' },
                      })
                    }
                    onSetRemoved={(removed) => edit({ type: 'setRemoved', page: page.index, removed })}
                  />
                  <div className="relative">
                  <PageView
                    proxy={proxy}
                    page={page}
                    cssWidth={size.width * scale}
                    cssHeight={size.height * scale}
                    scale={scale}
                    scrollRoot={scroller}
                  >
                    <RedactionLayer
                      page={page}
                      boxes={boxesOnPage(redactions, page.index)}
                      selectedId={redactions.selectedId}
                      drawMode={drawMode}
                      suggestions={candidates.filter((c) => c.page === page.index && statusOf(c) === 'pending')}
                      imageRegions={uncheckedImages(page.index)}
                      onAdd={(rect) =>
                        edit({ type: 'add', rect: { id: crypto.randomUUID(), page: page.index, rect, source: 'manual' } })
                      }
                      onSelect={(id) => edit({ type: 'select', id })}
                      onDelete={(id) => edit({ type: 'delete', id })}
                      onUpdate={(id, rect) => edit({ type: 'update', id, rect })}
                      onAcceptSuggestion={(c) => accept([c])}
                    />
                  </PageView>
                  {isRemoved(page.index) && (
                    <div
                      data-testid={`removed-${page.index + 1}`}
                      className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-stone-100/90 text-sm text-stone-700"
                    >
                      <p className="font-medium">Removed from the export</p>
                      <button
                        type="button"
                        onClick={() => edit({ type: 'setRemoved', page: page.index, removed: false })}
                        className="rounded-md bg-white px-3 py-1.5 ring-1 ring-stone-300 hover:bg-stone-50"
                      >
                        Put page {page.index + 1} back
                      </button>
                    </div>
                  )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <aside
        id="suggestions"
        aria-label="Suggested redactions"
        className={[
          'overflow-y-auto border-stone-200 bg-stone-50',
          'md:static md:block md:w-80 md:shrink-0 md:border-l',
          panelOpen
            ? 'fixed inset-x-0 bottom-0 z-30 block max-h-[65vh] rounded-t-2xl border-t shadow-2xl'
            : 'hidden',
        ].join(' ')}
      >
        <div className="sticky top-0 flex justify-end bg-stone-50 md:hidden">
          <button type="button" onClick={() => setPanelOpen(false)} className="px-4 py-2 text-sm text-stone-600">
            Close
          </button>
        </div>
        <RememberSetting enabled={remember} onChange={setRemember} />
        <SuggestionsPanel
          scan={scan}
          barcodes={barcodes}
          candidates={candidates}
          ocr={ocr}
          onRunOcr={runOcr}
          statusOf={statusOf}
          onAccept={accept}
          onReject={(c) => setRejected((prev) => new Set(prev).add(c.id))}
          onRestore={(c) =>
            setRejected((prev) => {
              const next = new Set(prev);
              next.delete(c.id);
              return next;
            })
          }
          onShow={(c) => {
            goTo(c.page);
            setPanelOpen(false);
          }}
        />
      </aside>
      </div>
      {exportOpen && (
        <ExportDialog
          pageCount={keptPages.length}
          boxCount={redactions.present.boxes.length}
          pendingSuggestions={pendingCount}
          progress={exportProgress}
          error={exportError}
          onStart={startExport}
          onCancel={() => exportAbort.current?.abort()}
          onClose={closeExport}
        />
      )}
      {exportResult && <OutputPreview result={exportResult} onBack={() => setExportResult(null)} />}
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
