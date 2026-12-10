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
import { ConfirmDialog } from './ConfirmDialog';
import { btn } from '../kit';

interface Props {
  doc: OpenedPdf;
  onClose: () => void;
  /** Bumped by the app (for example the logo) to ask to close, with the same "discard?" check as Close. */
  closeRequest?: number;
}

type Confirm = 'clearAll' | 'close' | null;
type Sheet = 'pages' | 'findings' | null;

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
export function Viewer({ doc, onClose, closeRequest = 0 }: Props) {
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
  // Side panels start open where there's room. On phones they are bottom sheets.
  const [thumbsOpen, setThumbsOpen] = useState(() => window.innerWidth >= 1024);
  const [panelOpen, setPanelOpen] = useState(() => window.innerWidth >= 1024);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);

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
  const [scanRun, setScanRun] = useState(0);
  const scan = useScan(proxy, scanRun);
  const [rejected, setRejected] = useState<Set<string>>(() => new Set());
  // BYTE "eats" for a moment after a box is added from a finding.
  const [eating, setEating] = useState(false);
  const eatTimer = useRef<number | undefined>(undefined);
  // The finding the user just jumped to pulses so it's easy to spot.
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const highlightTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => {
    window.clearTimeout(eatTimer.current);
    window.clearTimeout(highlightTimer.current);
  }, []);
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
    if (list.length > 0) {
      setEating(true);
      window.clearTimeout(eatTimer.current);
      eatTimer.current = window.setTimeout(() => setEating(false), 700);
    }
  }

  /** Scrolls to a finding (its outline, or its box once marked) and makes it pulse. */
  function showFinding(c: DetectionCandidate) {
    setSheet(null);
    goTo(c.page);
    setHighlightId(c.id);
    window.clearTimeout(highlightTimer.current);
    highlightTimer.current = window.setTimeout(() => setHighlightId(null), 2000);
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-candidate-id="${CSS.escape(c.id)}"], [data-detection-id="${CSS.escape(c.id)}"]`);
      el?.scrollIntoView({ block: 'center', inline: 'center' });
    });
  }

  // Closing throws away boxes that only live in memory, so ask first.
  // With "Remember my boxes" on they are already saved, so no need.
  const hasWork =
    redactions.present.boxes.length > 0 || Object.values(redactions.present.pages).some((p) => p.turn !== 0 || p.removed);
  const mustConfirmClose = hasWork && !remember;
  function requestClose() {
    if (mustConfirmClose) setConfirm('close');
    else onClose();
  }
  const lastCloseRequest = useRef(closeRequest);
  useEffect(() => {
    if (closeRequest === lastCloseRequest.current) return;
    lastCloseRequest.current = closeRequest;
    requestClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closeRequest]);
  // Reloading or closing the tab would lose the same work.
  useEffect(() => {
    if (!mustConfirmClose) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [mustConfirmClose]);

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
        setSheet(null);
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
  const boxCount = redactions.present.boxes.length;
  const scanLabel = scan.status === 'done' ? `Findings (${pendingCount})` : 'Findings…';

  const thumbnails = (
    <Thumbnails
      proxy={proxy}
      pages={pages}
      boxes={redactions.present.boxes}
      removed={isRemoved}
      current={viewer.currentPage}
      onGo={(p) => {
        goTo(p);
        setSheet(null);
      }}
    />
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-void">
      {/* Top bar: what file this is, where you are, and the one main action. */}
      <div className="flex items-center gap-2 border-b border-line bg-navy px-2 py-2 text-sm sm:px-3">
        <button type="button" onClick={requestClose} className={`${btn.ghost} shrink-0`} title="Close this document">
          <span aria-hidden>←</span> Close
        </button>
        <div className="mr-auto min-w-0">
          <p className="truncate font-medium" title={info.fileName}>
            {info.fileName}
          </p>
          <p className="hidden items-center gap-1.5 font-mono text-[11px] text-cyan lg:flex">
            <span aria-hidden className="inline-block size-1.5 bg-cyan" />
            Processed locally · nothing uploaded
          </p>
        </div>
        <nav aria-label="Page navigation" className="flex shrink-0 items-center">
          <ToolbarButton label="Previous page" disabled={viewer.currentPage === 0} onClick={() => goTo(viewer.currentPage - 1)}>
            ‹
          </ToolbarButton>
          <span className="min-w-16 text-center font-mono text-xs tabular-nums sm:min-w-24" aria-live="polite" data-testid="page-indicator">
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
        <div className="hidden items-center md:flex" role="group" aria-label="History">
          <ToolbarButton label="Undo" disabled={!canUndo(redactions)} onClick={() => edit({ type: 'undo' })}>
            ↶
          </ToolbarButton>
          <ToolbarButton label="Redo" disabled={!canRedo(redactions)} onClick={() => edit({ type: 'redo' })}>
            ↷
          </ToolbarButton>
        </div>
        <span className="hidden shrink-0 md:contents">
          <button type="button" onClick={() => setExportOpen(true)} className={btn.primary}>
            Export redacted PDF
          </button>
        </span>
      </div>

      {/* Tools bar: how pointer drags behave, and bulk edits. */}
      <div
        role="toolbar"
        aria-label="Redaction tools"
        className="flex items-center gap-1 overflow-x-auto border-b border-line bg-navy/60 px-2 py-1.5 text-sm whitespace-nowrap sm:px-3"
      >
        <div role="group" aria-label="Pointer mode" className="hidden rounded-lg bg-void p-0.5 ring-1 ring-line md:flex">
          <SegmentButton pressed={!drawMode} onClick={() => setDrawMode(false)} title="Click boxes to select, move and resize them">
            Select
          </SegmentButton>
          <SegmentButton pressed={drawMode} onClick={() => setDrawMode(true)} title="Drag on a page to draw a black box" label="Draw boxes">
            <span aria-hidden className="inline-block h-2.5 w-3.5 bg-current" />
            <span className="lg:hidden">Draw</span>
            <span className="hidden lg:inline">Draw boxes</span>
          </SegmentButton>
        </div>
        <button
          type="button"
          onClick={addBoxWithKeyboard}
          title="Adds a box in the middle of the current page. Move it with the arrow keys, resize with Alt + arrows."
          className={btn.ghost}
        >
          Add box
        </button>
        <span className="md:hidden">
          <ToolbarButton label="Redo" disabled={!canRedo(redactions)} onClick={() => edit({ type: 'redo' })}>
            ↷
          </ToolbarButton>
        </span>
        <span className="mx-1 h-5 w-px shrink-0 bg-line" aria-hidden />
        <button
          type="button"
          disabled={boxesOnPage(redactions, viewer.currentPage).length === 0}
          onClick={() => edit({ type: 'clearPage', page: viewer.currentPage })}
          className={btn.ghost}
        >
          Clear page
        </button>
        <button type="button" disabled={boxCount === 0} onClick={() => setConfirm('clearAll')} className={btn.ghost}>
          Clear all
        </button>
        <span className="ml-auto px-2 font-mono text-xs text-muted tabular-nums md:hidden lg:inline" aria-live="polite" data-testid="box-count">
          {boxCount === 1 ? '1 box' : `${boxCount} boxes`}
        </span>
        <div className="flex items-center" role="group" aria-label="Zoom">
          <ToolbarButton label="Zoom out" disabled={viewer.zoom <= MIN_ZOOM} onClick={() => dispatch({ type: 'zoomOut' })}>
            −
          </ToolbarButton>
          <button
            type="button"
            onClick={() => dispatch({ type: 'zoomFit' })}
            className="min-w-14 rounded-md px-2 py-1 font-mono text-xs text-muted tabular-nums hover:bg-navy-3 hover:text-ink"
            aria-label="Fit page to width"
            data-testid="zoom-level"
          >
            {Math.round(viewer.zoom * 100)}%
          </button>
          <ToolbarButton label="Zoom in" disabled={viewer.zoom >= MAX_ZOOM} onClick={() => dispatch({ type: 'zoomIn' })}>
            +
          </ToolbarButton>
        </div>
        <span className="mx-1 hidden h-5 w-px shrink-0 bg-line md:block" aria-hidden />
        {/* Wrapped, because a button's own display class would beat "hidden". */}
        <span className="hidden md:contents">
          <button type="button" aria-pressed={thumbsOpen} onClick={() => setThumbsOpen((o) => !o)} className={`${btn.ghost} aria-pressed:text-cyan`}>
            Pages
          </button>
          <button type="button" aria-pressed={panelOpen} onClick={() => setPanelOpen((o) => !o)} className={`${btn.ghost} aria-pressed:text-cyan`}>
            {scanLabel}
          </button>
        </span>
      </div>

      <div className="relative flex min-h-0 flex-1">
        {/* Page thumbnails: a side column on larger screens, a bottom sheet on phones. */}
        <aside
          aria-label="Page thumbnails"
          className={[
            'border-line bg-navy',
            thumbsOpen ? 'md:static md:flex md:h-auto md:w-36 md:shrink-0 md:flex-col md:border-r md:rounded-none md:shadow-none' : 'md:hidden',
            sheet === 'pages' ? 'fixed inset-x-0 bottom-0 z-30 flex h-[55vh] flex-col rounded-t-2xl border-t shadow-2xl' : 'hidden',
          ].join(' ')}
        >
          <SheetHeader title="Pages" onClose={() => setSheet(null)} />
          <div className="min-h-0 flex-1">{thumbnails}</div>
        </aside>

        <div ref={scroller} className="min-h-0 flex-1 overflow-auto bg-canvas" data-testid="page-scroller">
          {columnWidth > 0 && (
            <div className="flex w-max min-w-full flex-col items-center gap-5 py-5" style={{ paddingInline: SIDE_PADDING }}>
              {savedWork && (
                <div
                  role="region"
                  aria-label="Earlier work on this file"
                  data-testid="restore-banner"
                  className="flex w-full max-w-xl flex-wrap items-center gap-2 rounded-xl bg-navy p-3 text-sm ring-1 ring-cyan/40"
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
                    className={btn.primary}
                  >
                    Restore
                  </button>
                  <button type="button" onClick={() => setSavedWork(null)} className={btn.secondary}>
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
                    <div className="relative shadow-[0_8px_30px_rgb(0_0_0/0.45)]">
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
                          highlightId={highlightId}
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
                          className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-navy/90 text-sm text-ink"
                        >
                          <p className="font-medium">Removed from the export</p>
                          <button
                            type="button"
                            onClick={() => edit({ type: 'setRemoved', page: page.index, removed: false })}
                            className={btn.secondary}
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

        {/* Findings: a side column on larger screens, a bottom sheet on phones. */}
        <aside
          id="suggestions"
          aria-label="Suggested redactions"
          className={[
            'overflow-y-auto border-line bg-navy',
            panelOpen ? 'md:static md:block md:w-80 md:shrink-0 lg:w-[22rem] md:border-l md:max-h-none md:rounded-none md:shadow-none' : 'md:hidden',
            sheet === 'findings' ? 'fixed inset-x-0 bottom-0 z-30 block max-h-[70vh] rounded-t-2xl border-t shadow-2xl' : 'hidden',
          ].join(' ')}
        >
          <SheetHeader title="Findings" onClose={() => setSheet(null)} />
          <SuggestionsPanel
            scan={scan}
            barcodes={barcodes}
            candidates={candidates}
            ocr={ocr}
            eating={eating}
            onRunOcr={runOcr}
            onRescan={() => setScanRun((n) => n + 1)}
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
            onShow={showFinding}
          />
          <RememberSetting enabled={remember} onChange={setRemember} />
        </aside>
        {sheet && (
          <button
            type="button"
            aria-label="Close panel"
            tabIndex={-1}
            onClick={() => setSheet(null)}
            className="fixed inset-0 z-20 bg-void/60 md:hidden"
          />
        )}
      </div>

      {/* Phone action bar: the main actions sit where thumbs can reach them. */}
      <nav aria-label="Main actions" className="grid grid-cols-5 border-t border-line bg-navy pb-[env(safe-area-inset-bottom)] md:hidden">
        <BottomButton icon="▤" onClick={() => setSheet((s) => (s === 'pages' ? null : 'pages'))} pressed={sheet === 'pages'}>
          Pages
        </BottomButton>
        <BottomButton icon="■" onClick={() => setDrawMode((d) => !d)} pressed={drawMode} label="Draw boxes">
          {drawMode ? 'Drawing' : 'Draw'}
        </BottomButton>
        <BottomButton icon="↶" onClick={() => edit({ type: 'undo' })} disabled={!canUndo(redactions)}>
          Undo
        </BottomButton>
        <BottomButton
          icon="◎"
          onClick={() => setSheet((s) => (s === 'findings' ? null : 'findings'))}
          pressed={sheet === 'findings'}
          label={scanLabel}
          badge={scan.status === 'done' && pendingCount > 0 ? pendingCount : undefined}
        >
          Findings
        </BottomButton>
        <BottomButton icon="⇩" onClick={() => setExportOpen(true)} primary label="Export redacted PDF">
          Export
        </BottomButton>
      </nav>

      {exportOpen && (
        <ExportDialog
          pageCount={keptPages.length}
          boxCount={boxCount}
          pendingSuggestions={pendingCount}
          progress={exportProgress}
          error={exportError}
          onStart={startExport}
          onCancel={() => exportAbort.current?.abort()}
          onClose={closeExport}
        />
      )}
      {exportResult && <OutputPreview result={exportResult} onBack={() => setExportResult(null)} />}
      {confirm === 'clearAll' && (
        <ConfirmDialog
          title={`Remove all ${boxCount} ${boxCount === 1 ? 'box' : 'boxes'}?`}
          body="Every box on every page will be removed. You can bring them back with Undo."
          confirmLabel="Remove all boxes"
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            edit({ type: 'clearAll' });
            setConfirm(null);
          }}
        />
      )}
      {confirm === 'close' && (
        <ConfirmDialog
          title="Close without exporting?"
          body={`Your ${boxCount === 1 ? 'box' : `${boxCount} boxes`} and page changes will be lost. Nothing has been saved or uploaded.`}
          confirmLabel="Discard and close"
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            onClose();
          }}
        />
      )}
    </div>
  );
}

function ToolbarButton(props: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={props.label} title={props.label} disabled={props.disabled} onClick={props.onClick} className={btn.icon}>
      {props.children}
    </button>
  );
}

function SegmentButton(props: { pressed: boolean; onClick: () => void; title: string; label?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={props.pressed}
      aria-label={props.label}
      title={props.title}
      onClick={props.onClick}
      className={[
        'inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-medium transition-colors',
        props.pressed ? 'bg-byte text-void' : 'text-muted hover:text-ink',
      ].join(' ')}
    >
      {props.children}
    </button>
  );
}

function SheetHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-navy px-4 py-2 md:hidden">
      <span aria-hidden className="absolute top-1.5 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-line" />
      <h2 className="pt-1 font-semibold">{title}</h2>
      <button type="button" onClick={onClose} className={`${btn.ghost} ${btn.small}`}>
        Done
      </button>
    </div>
  );
}

function BottomButton(props: {
  icon: string;
  onClick: () => void;
  children: React.ReactNode;
  label?: string;
  pressed?: boolean;
  disabled?: boolean;
  primary?: boolean;
  badge?: number;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      aria-pressed={props.pressed}
      aria-label={props.label}
      className={[
        'relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium disabled:opacity-40',
        props.primary ? 'bg-byte text-void' : props.pressed ? 'text-byte' : 'text-muted',
      ].join(' ')}
    >
      <span aria-hidden className="text-lg leading-none">
        {props.icon}
      </span>
      {props.children}
      {props.badge !== undefined && (
        <span aria-hidden className="absolute top-1.5 right-[calc(50%-1.4rem)] min-w-4 rounded-full bg-byte px-1 font-mono text-[10px] text-void">
          {props.badge}
        </span>
      )}
    </button>
  );
}
