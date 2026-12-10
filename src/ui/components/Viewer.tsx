import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { newId } from '../../lib/newId';
import { isOpeningExternalApp } from '../../lib/leaveGuard';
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
import { withoutDuplicates } from '../../detect/dedupe';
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
import { RememberSetting } from './RememberSetting';
import { loadWork, purgeExpired, rememberEnabled, saveWork, type SavedWork } from '../../state/rememberBoxes';
import { Thumbnails } from './Thumbnails';
import { ConfirmDialog } from './ConfirmDialog';
import { btn } from '../kit';
import { Icon, type IconName } from '../Icon';
import { Wordmark } from '../brand/Wordmark';

interface Props {
  doc: OpenedPdf;
  onClose: () => void;
  onPrivacy: () => void;
}

type Confirm = 'clearAll' | 'close' | null;
type Sheet = 'findings' | null;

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
export function Viewer({ doc, onClose, onPrivacy }: Props) {
  const { info, proxy } = doc;
  const [viewer, dispatch] = useReducer(viewerReducer, { ...initialViewerState, pageCount: info.pageCount });
  const scroller = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const scrollingToPage = useRef(false);
  const [redactions, edit] = useReducer(redactionReducer, initialRedactionState);
  // Everyone starts in draw mode. Phones never leave it (there is no Select
  // switch there): a swipe up or down still scrolls, a sideways drag draws,
  // and a tap on a box selects it. Larger screens can switch to Select.
  const [drawMode, setDrawMode] = useState(true);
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
  // The fingerprint is only worked out when Remember is on. If it's switched
  // on after opening, work it out from the open file now.
  const [fingerprint, setFingerprint] = useState(info.fingerprint);
  useEffect(() => {
    if (!remember || fingerprint) return;
    let live = true;
    void doc.proxy
      .getData()
      .then((bytes) => import('../../pdf/load').then((m) => m.fingerprintOf(bytes)))
      .then((fp) => live && setFingerprint(fp));
    return () => {
      live = false;
    };
  }, [remember, fingerprint, doc.proxy]);
  useEffect(() => {
    if (!remember || !fingerprint || savedWork) return;
    saveWork(fingerprint, { pageCount: info.pageCount, boxes: redactions.present.boxes, pages: { ...redactions.present.pages } });
  }, [remember, fingerprint, info.pageCount, redactions.present, savedWork]);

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
  // The finding the user just jumped to pulses so it's easy to spot.
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const highlightTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(highlightTimer.current), []);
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
          ...(barcodes.status === 'done' || barcodes.status === 'partial' || barcodes.status === 'error'
            ? imageCandidates(scan.result.pageText, scan.result.imageRegions, barcodeCandidates)
            : []),
        ]
      : [];
  const uncheckedImages = (pageIndex: number) =>
    scan.status === 'done' && ocr.status !== 'done' && scan.result.pageText[pageIndex] === 'has-text'
      ? scan.result.imageRegions[pageIndex] ?? []
      : [];

  // Latest finds, for de-duplicating results that arrive after an await.
  const known = useRef<DetectionCandidate[]>([]);
  useEffect(() => {
    known.current = candidates;
  });

  /**
   * Reads text inside images. Runs by itself once the quick text check is done
   * (only for pages that are scans or have images). `deep` is the "Missed
   * something?" pass: every page, read as a picture, in the engine's sparse
   * mode that suits cards and forms. Anything already listed is skipped.
   */
  // Closing the file stops any reading still in progress (between pages).
  const ocrAbort = useRef<AbortController | null>(null);
  useEffect(() => () => ocrAbort.current?.abort(), []);

  async function runOcr(deep = false) {
    if (scan.status !== 'done') return;
    const targets: OcrTarget[] = [];
    scan.result.pageText.forEach((status, i) => {
      // Pages as turned by the person, so turning a sideways scan upright helps the reader.
      if (deep || status !== 'has-text') targets.push({ page: pages[i] });
      else if (scan.result.imageRegions[i]?.length) targets.push({ page: pages[i], regions: scan.result.imageRegions[i] });
    });
    if (targets.length === 0) return;
    const areas = targets.reduce((n, t) => n + (t.regions?.length ?? 1), 0);
    ocrAbort.current?.abort();
    const controller = new AbortController();
    ocrAbort.current = controller;
    try {
      setOcr({ status: 'running', done: 0, total: targets.length, loadingEngine: true, deep });
      await getOcrWorker();
      const found = await ocrDetect(proxy, targets, {
        deep,
        signal: controller.signal,
        onProgress: (done, total) => setOcr({ status: 'running', done, total, loadingEngine: false, deep }),
      });
      // Whole-image suggestions are left out of the comparison: the details
      // found inside an image are what replaces them.
      if (controller.signal.aborted) return; // a newer scan replaced this one: keep none of its results
      const fresh = withoutDuplicates(found, known.current.filter((c) => c.category !== 'image'));
      setOcrCandidates((prev) => [...prev, ...fresh]);
      setOcr({ status: 'done', found: fresh.length, areas, deep });
    } catch (err) {
      if (controller.signal.aborted) return;
      const message = err instanceof Error ? err.message : 'unknown error';
      // A reader that never downloaded can't load offline; say that plainly.
      const offline = !navigator.onLine || /fetch|network|import/i.test(message);
      setOcr({ status: 'error', message, offline, deep });
    }
  }

  // The first image pass starts on its own, after the text check and the QR
  // code check, so the person doesn't have to ask (and doesn't box by hand
  // what the reader would have found).
  const autoOcrStarted = useRef(false);
  const barcodesSettled = barcodes.status === 'done' || barcodes.status === 'partial' || barcodes.status === 'error';
  useEffect(() => {
    if (autoOcrStarted.current || scan.status !== 'done' || !barcodesSettled) return;
    autoOcrStarted.current = true;
    void runOcr();
    // runOcr reads the latest scan through its closure; it should only fire once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scan.status, barcodesSettled]);

  const pendingCount = candidates.filter((c) => statusOf(c) === 'pending').length;

  // Export state. The result lives only in memory until the user downloads it.
  const [exportOpen, setExportOpen] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const exportAbort = useRef<AbortController | null>(null);

  async function startExport(quality: ExportQuality, outputName?: string) {
    const controller = new AbortController();
    exportAbort.current = controller;
    setExportError(null);
    setExportProgress({ phase: 'rendering', done: 0, total: keptPages.length });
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
        outputName,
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
    const id = newId();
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
        c.rects.map((rect) => ({ id: newId(), page: c.page, rect, source: 'detection' as const, detectionId: c.id })),
      ),
    });
    setRejected((prev) => {
      const next = new Set(prev);
      list.forEach((c) => next.delete(c.id));
      return next;
    });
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
  const toolStrip = useScrollHint();
  const mustConfirmClose = hasWork && !remember;
  function requestClose() {
    if (mustConfirmClose) setConfirm('close');
    else onClose();
  }
  // Reloading or closing the tab would lose the same work.
  useEffect(() => {
    if (!mustConfirmClose) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (!isOpeningExternalApp()) e.preventDefault();
    };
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
  // Pages are only in the DOM once the width is known, so watch them from then.
  const laidOut = availableWidth > 0;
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
  }, [info.pageCount, laidOut]);

  function goTo(page: number) {
    const target = Math.max(0, Math.min(info.pageCount - 1, page));
    dispatch({ type: 'goto', page: target });
    scrollingToPage.current = true;
    pageRefs.current[target]?.scrollIntoView({ block: 'start' });
    window.setTimeout(() => (scrollingToPage.current = false), 150);
  }

  const columnWidth = Math.max(0, Math.min(availableWidth - SIDE_PADDING * 2, MAX_FIT_WIDTH));
  const boxCount = redactions.present.boxes.length;
  // "Review (0)" read like "nothing found", so say what the number means.
  const reviewLabel =
    scan.status !== 'done' || candidates.length === 0 ? 'Review' : pendingCount > 0 ? `Review (${pendingCount} left)` : 'Review (all done)';
  const currentRemoved = isRemoved(viewer.currentPage);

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
    <div className="flex min-h-0 flex-1 flex-col bg-paper">
      {/* Top bar: which file, which page, and the way out. Export is the
          main action, so it sits where the eye ends; Close is a separate X at
          the far edge. */}
      <div className="ed-dark flex h-13 shrink-0 items-center gap-1 border-b border-black/40 bg-night px-2 sm:gap-2 sm:px-3">
        {/* The logo goes home, like on any site. With unsaved work it asks first
            (the same question as Close), so a stray click can't lose boxes. */}
        <button
          type="button"
          onClick={requestClose}
          aria-label="Redacty home page"
          data-tip="Home"
          data-tip-align="start"
          className="hidden shrink-0 rounded-sm bg-cream px-2 py-0.5 text-case-ink lg:block"
        >
          <Wordmark />
        </button>
        <p className="min-w-0 flex-1 truncate pl-1 font-mono text-[14px]" title={info.fileName}>
          {info.fileName}
        </p>
        <nav aria-label="Page navigation" className="flex shrink-0 items-center max-md:hidden">
          <ToolbarButton icon="chevronLeft" label="Previous page" disabled={viewer.currentPage === 0} onClick={() => goTo(viewer.currentPage - 1)} />
          <span className="min-w-[5.5rem] text-center text-sm tabular-nums" aria-live="polite" data-testid="page-indicator">
            Page {viewer.currentPage + 1} of {info.pageCount}
          </span>
          <ToolbarButton
            icon="chevronRight"
            label="Next page"
            disabled={viewer.currentPage >= info.pageCount - 1}
            onClick={() => goTo(viewer.currentPage + 1)}
          />
        </nav>
        <span className="hidden xl:contents">
          <button type="button" onClick={onPrivacy} className={`${btn.quiet} text-ink-2`}>
            How privacy works
          </button>
        </span>
        <span className="hidden shrink-0 md:contents">
          <button type="button" onClick={() => setExportOpen(true)} className={btn.gold}>
            <Icon name="download" className="size-[18px]" />
            Export redacted PDF
          </button>
        </span>
        <span aria-hidden className="mx-0.5 h-6 w-px bg-rule" />
        <button type="button" onClick={requestClose} aria-label="Close" data-tip="Close this PDF" data-tip-align="end" className={`${btn.icon} shrink-0`}>
          <Icon name="close" className="size-5" />
        </button>
      </div>

      {/* Tools. Left to right: how a drag behaves, the box tools people use
          most (add, clear), undo and redo, then one-time actions for the page
          you're on, then view controls. Icons explain themselves on hover; on
          phones each has a label underneath, and the strip sits at the bottom,
          just above the main actions, where a thumb reaches. */}
      <div
        ref={toolStrip.ref}
        onScroll={toolStrip.update}
        style={toolStrip.style}
        role="toolbar"
        aria-label="Redaction tools"
        className="flex shrink-0 items-center gap-1 overflow-x-auto border-t border-manila-edge bg-manila px-2 py-1 text-sm max-md:order-1 sm:px-3 md:h-12 md:overflow-visible md:border-t-0 md:border-b md:py-0"
      >
        <div role="group" aria-label="Pointer mode" className="hidden rounded-[var(--radius-ctl)] p-0.5 ring-1 ring-rule-strong ring-inset md:flex">
          <SegmentButton pressed={!drawMode} onClick={() => setDrawMode(false)} title="Click boxes to select, move and resize them" icon="pointer">
            Select
          </SegmentButton>
          <SegmentButton pressed={drawMode} onClick={() => setDrawMode(true)} title="Drag on a page to draw a black box" icon="draw">
            Draw boxes
          </SegmentButton>
        </div>
        {/* Boxes first: what people do most. Page changes come after. */}
        <div role="group" aria-label="Boxes" className="flex items-center gap-0.5">
          <ToolDivider className="hidden md:block" />
          <ToolButton icon="addBox" short="Add box" label="Add box" tip="Add a box (move it with the arrow keys)" onClick={addBoxWithKeyboard} />
          <ToolButton icon="clearAll" short="Clear all" label="Clear all boxes" tip="Remove every box (asks first)" disabled={boxCount === 0} onClick={() => setConfirm('clearAll')} />
        </div>
        <ToolDivider className="md:hidden" />
        <div role="group" aria-label="History" className="hidden items-center md:flex">
          <ToolDivider />
          <ToolButton icon="undo" label="Undo" tip="Undo (Ctrl+Z)" disabled={!canUndo(redactions)} onClick={() => edit({ type: 'undo' })} />
          <ToolButton icon="redo" label="Redo" tip="Redo (Ctrl+Shift+Z)" disabled={!canRedo(redactions)} onClick={() => edit({ type: 'redo' })} />
        </div>
        <ToolDivider className="hidden md:block" />
        <div role="group" aria-label={`Page ${viewer.currentPage + 1} tools`} className="flex items-center gap-0.5">
          <span className="hidden px-1 font-mono text-[12px] tracking-[0.14em] whitespace-nowrap text-ink-2 uppercase lg:inline">Page {viewer.currentPage + 1}</span>
          <ToolButton
            icon="rotateLeft"
            short="Rotate left"
            label={`Rotate left, page ${viewer.currentPage + 1}`}
            tip="Rotate this page left"
            disabled={currentRemoved}
            onClick={() => edit({ type: 'turnPage', page: viewer.currentPage, by: -90 })}
          />
          <ToolButton
            icon="rotateRight"
            short="Rotate right"
            label={`Rotate right, page ${viewer.currentPage + 1}`}
            tip="Rotate this page right"
            disabled={currentRemoved}
            onClick={() => edit({ type: 'turnPage', page: viewer.currentPage, by: 90 })}
          />
          <ToolButton
            icon="blackOutPage"
            short="Black out page"
            label={`Black out page ${viewer.currentPage + 1}`}
            tip="Black out this whole page"
            disabled={currentRemoved}
            onClick={() =>
              edit({ type: 'add', rect: { id: newId(), page: viewer.currentPage, rect: { x: 0, y: 0, width: 1, height: 1 }, source: 'manual' } })
            }
          />
          <ToolButton
            icon="eraser"
            short="Clear page"
            label={`Clear page ${viewer.currentPage + 1}`}
            tip="Remove the boxes on this page"
            disabled={boxesOnPage(redactions, viewer.currentPage).length === 0}
            onClick={() => edit({ type: 'clearPage', page: viewer.currentPage })}
          />
          {currentRemoved ? (
            <ToolButton
              icon="restorePage"
              short="Put back"
              label={`Put back page ${viewer.currentPage + 1}`}
              tip="Put this page back in the export"
              onClick={() => edit({ type: 'setRemoved', page: viewer.currentPage, removed: false })}
            />
          ) : (
            <ToolButton
              icon="removePage"
              short="Remove page"
              label={`Remove page ${viewer.currentPage + 1}`}
              tip={keptPages.length > 1 ? 'Remove this page from the export (you can put it back)' : "Can't remove the only page"}
              disabled={keptPages.length <= 1}
              onClick={() => edit({ type: 'setRemoved', page: viewer.currentPage, removed: true })}
            />
          )}
        </div>
        <span className="md:hidden">
          <ToolButton icon="redo" short="Redo" label="Redo" disabled={!canRedo(redactions)} onClick={() => edit({ type: 'redo' })} />
        </span>
        <span className="ml-auto shrink-0 px-2 text-[13px] whitespace-nowrap text-ink-2 tabular-nums" aria-live="polite" data-testid="box-count">
          {boxCount === 1 ? '1 box' : `${boxCount} boxes`}
        </span>
        <div className="hidden items-center md:flex" role="group" aria-label="Zoom">
          <ToolbarButton icon="zoomOut" label="Zoom out" disabled={viewer.zoom <= MIN_ZOOM} onClick={() => dispatch({ type: 'zoomOut' })} small />
          <button
            type="button"
            onClick={() => dispatch({ type: 'zoomFit' })}
            className="h-8 min-w-12 rounded-[var(--radius-ctl)] px-1.5 text-[13px] tabular-nums hover:bg-shade"
            aria-label={`${Math.round(viewer.zoom * 100)}%, fit page to width`}
            data-tip="Fit page to width"
            data-testid="zoom-level"
          >
            {Math.round(viewer.zoom * 100)}%
          </button>
          <ToolbarButton icon="zoomIn" label="Zoom in" disabled={viewer.zoom >= MAX_ZOOM} onClick={() => dispatch({ type: 'zoomIn' })} small />
        </div>
        <span className="hidden md:contents">
          <ToolDivider />
          <PanelToggle pressed={thumbsOpen} onClick={() => setThumbsOpen((o) => !o)}>
            Pages
          </PanelToggle>
          <PanelToggle pressed={panelOpen} onClick={() => setPanelOpen((o) => !o)}>
            {reviewLabel}
          </PanelToggle>
        </span>
      </div>

      <div className="relative flex min-h-0 flex-1">
        {info.pageCount > 1 && sheet === null && (
          <PageJump current={viewer.currentPage} total={info.pageCount} onGo={goTo} />
        )}
        {/* Page thumbnails: a side column on larger screens. Phones scroll the
            pages themselves and use the page number pill to jump. */}
        <aside
          aria-label="Page thumbnails"
          className={['hidden border-rule bg-paper', thumbsOpen ? 'md:flex md:w-40 md:shrink-0 md:flex-col md:border-r' : ''].join(' ')}
        >
          <div className="min-h-0 flex-1">{thumbnails}</div>
        </aside>

        <div
          ref={scroller}
          className="relative min-h-0 flex-1 overflow-auto bg-desk"
          data-testid="page-scroller"
          onClick={(e) => {
            // A tap on the desk around the pages lets go of the selected box.
            if (!(e.target as HTMLElement).closest('[data-page]') && redactions.selectedId) edit({ type: 'select', id: null });
          }}
        >
          {columnWidth > 0 && (
            <div className="flex w-max min-w-full flex-col items-center gap-6 py-6" style={{ paddingInline: SIDE_PADDING }}>
              {savedWork && (
                <div
                  role="region"
                  aria-label="Earlier work on this file"
                  data-testid="restore-banner"
                  className="fade-in flex w-full max-w-xl flex-wrap items-center gap-3 bg-sticky p-3 text-sm text-case-ink shadow-[0_6px_16px_rgb(0_0_0/0.35)] -rotate-[0.4deg]"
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
                    className={`${btn.secondary} ${btn.small}`}
                  >
                    Restore
                  </button>
                  <button type="button" onClick={() => setSavedWork(null)} className={`${btn.quiet} ${btn.small}`}>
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
                    <p className="mb-1.5 font-mono text-[12px] tracking-[0.14em] text-chalk-dim uppercase">Page {page.index + 1}</p>
                    <div className="relative shadow-[0_2px_4px_rgb(0_0_0/0.3),0_14px_32px_rgb(0_0_0/0.4)]">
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
                          onAdd={(rect) => edit({ type: 'add', rect: { id: newId(), page: page.index, rect, source: 'manual' } })}
                          onSelect={(id) => edit({ type: 'select', id })}
                          onDelete={(id) => edit({ type: 'delete', id })}
                          onUpdate={(id, rect) => edit({ type: 'update', id, rect })}
                          onAcceptSuggestion={(c) => accept([c])}
                        />
                      </PageView>
                      {isRemoved(page.index) && (
                        <div
                          data-testid={`removed-${page.index + 1}`}
                          className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-paper/95 text-sm"
                        >
                          <p className="font-semibold">Removed from the export</p>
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

        {/* Review: a side column on larger screens, full screen on phones. */}
        <aside
          id="suggestions"
          aria-label="Suggested redactions"
          className={[
            'overflow-y-auto border-rule bg-paper',
            panelOpen ? 'md:static md:block md:w-[340px] md:shrink-0 md:border-l lg:w-[380px]' : 'md:hidden',
            sheet === 'findings' ? 'fade-in fixed inset-0 z-30 block' : 'hidden',
          ].join(' ')}
        >
          <SheetHeader title="Review" onClose={() => setSheet(null)} />
          <SuggestionsPanel
            scan={scan}
            barcodes={barcodes}
            candidates={candidates}
            ocr={ocr}
            onRunOcr={() => void runOcr(ocr.status === 'error' && ocr.deep)}
            onDeepScan={() => void runOcr(true)}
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
      </div>

      {/* Phone action bar: the main steps, where a thumb can reach them. */}
      <nav aria-label="Main actions" className="ed-dark grid grid-cols-3 border-t border-black/40 bg-night pb-[env(safe-area-inset-bottom)] max-md:order-2 md:hidden">
        <BottomButton icon="undo" onClick={() => edit({ type: 'undo' })} disabled={!canUndo(redactions)}>
          Undo
        </BottomButton>
        <BottomButton
          icon="review"
          onClick={() => setSheet((s) => (s === 'findings' ? null : 'findings'))}
          pressed={sheet === 'findings'}
          badge={scan.status === 'done' && pendingCount > 0 ? pendingCount : undefined}
          badgeSuffix=" left"
        >
          {/* Spoken as what's on screen: "Review 7 left", so voice control users can say what they see. */}
          Review
          {scan.status === 'done' && candidates.length > 0 && pendingCount === 0 && <span className="sr-only"> (all done)</span>}
        </BottomButton>
        <BottomButton icon="download" onClick={() => setExportOpen(true)} primary label="Export redacted PDF">
          Export
        </BottomButton>
      </nav>

      {exportOpen && (
        <ExportDialog
          fileName={info.fileName}
          pageCount={keptPages.length}
          boxCount={boxCount}
          pendingSuggestions={pendingCount}
          progress={exportProgress}
          error={exportError}
          onStart={startExport}
          onCancel={() => exportAbort.current?.abort()}
          onClose={closeExport}
          onReview={() => {
            closeExport();
            setPanelOpen(true);
            if (window.innerWidth < 768) setSheet('findings');
          }}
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

function ToolbarButton(props: { icon: IconName; label: string; disabled?: boolean; onClick: () => void; small?: boolean }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      data-tip={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className={props.small ? `${btn.icon} size-8` : btn.icon}
    >
      <Icon name={props.icon} className={props.small ? 'size-[18px]' : 'size-5'} />
    </button>
  );
}

function SegmentButton(props: { pressed: boolean; onClick: () => void; title: string; icon: IconName; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={props.pressed}
      data-tip={props.title}
      data-tip-align="start"
      onClick={props.onClick}
      className={[
        'inline-flex h-7 items-center gap-1.5 rounded-[3px] px-2.5 text-[13px] font-medium',
        props.pressed ? 'bg-ink text-paper' : 'text-ink hover:bg-shade',
      ].join(' ')}
    >
      <Icon name={props.icon} className="size-4" />
      {props.children}
    </button>
  );
}

function PanelToggle(props: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={props.pressed}
      onClick={props.onClick}
      className={[
        'h-8 rounded-[var(--radius-ctl)] px-2.5 text-[13px] font-medium',
        props.pressed ? 'bg-shade text-ink ring-1 ring-rule ring-inset' : 'text-ink-2 hover:bg-shade',
      ].join(' ')}
    >
      {props.children}
    </button>
  );
}

/**
 * On phones the tool strip scrolls sideways. Fade whichever edge has more
 * tools behind it, so a cut-off button reads as "swipe for more", not as a
 * layout bug.
 */
function useScrollHint() {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const update = () => {
    const el = ref.current;
    if (!el) return;
    const start = el.scrollLeft > 4;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setEdges((e) => (e.start === start && e.end === end ? e : { start, end }));
  };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fade = `linear-gradient(to right, ${edges.start ? 'transparent, black 40px' : 'black'}, ${edges.end ? 'black calc(100% - 48px), transparent' : 'black'})`;
  const style = edges.start || edges.end ? { maskImage: fade, WebkitMaskImage: fade } : undefined;
  return { ref, update, style, edges };
}

/**
 * Phones: which page you're on, always in view at the side, and a quick way
 * to jump to any page by number.
 */
function PageJump({ current, total, onGo }: { current: number; total: number; onGo: (page: number) => void }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const n = Number(value);
  const valid = Number.isInteger(n) && n >= 1 && n <= total;

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  function go() {
    if (!valid) return;
    onGo(n - 1);
    setOpen(false);
    setValue('');
  }

  return (
    <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-2 md:hidden">
      <button
        type="button"
        data-testid="page-jump"
        aria-expanded={open}
        aria-label={`Page ${current + 1} of ${total}. Go to a page`}
        onClick={() => setOpen((o) => !o)}
        className="rounded-full bg-night/85 px-3 py-1.5 font-mono text-[13px] text-chalk tabular-nums shadow-[0_4px_12px_rgb(0_0_0/0.35)] backdrop-blur-sm"
      >
        {current + 1} / {total}
      </button>
      {open && (
        <form
          className="fade-in flex items-center gap-2 rounded-lg bg-paper p-2 shadow-[0_8px_24px_rgb(0_0_0/0.4)]"
          onSubmit={(e) => {
            e.preventDefault();
            go();
          }}
        >
          <label className="text-[14px] font-semibold whitespace-nowrap" htmlFor="page-jump">
            Go to page
          </label>
          <input
            ref={input}
            id="page-jump"
            type="number"
            inputMode="numeric"
            min={1}
            max={total}
            placeholder={`1–${total}`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
            className="h-10 w-20 rounded-[var(--radius-ctl)] border border-rule-strong bg-white px-2 text-[16px] tabular-nums"
          />
          <button type="submit" disabled={!valid} className={`${btn.primary} ${btn.small}`}>
            Go
          </button>
        </form>
      )}
    </div>
  );
}


function SheetHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="sticky top-0 z-20 flex h-12 items-center justify-between border-b border-rule bg-paper px-4 md:hidden">
      <h2 className="font-semibold">{title}</h2>
      <button type="button" onClick={onClose} aria-label="Done" className={`${btn.secondary} ${btn.small} w-11 justify-center`}>
        <Icon name="check" className="size-5" />
      </button>
    </div>
  );
}

function BottomButton(props: {
  icon: IconName;
  onClick: () => void;
  children: React.ReactNode;
  label?: string;
  pressed?: boolean;
  disabled?: boolean;
  primary?: boolean;
  badge?: number;
  /** Words read after the count by screen readers, e.g. " left". */
  badgeSuffix?: string;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      aria-pressed={props.pressed}
      aria-label={props.label}
      className={[
        'relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[12px] font-medium disabled:opacity-40',
        props.primary ? 'bg-gold font-semibold text-case-ink' : props.pressed ? 'bg-shade text-ink' : 'text-ink-2',
      ].join(' ')}
    >
      <Icon name={props.icon} className="size-5" />
      {props.children}
      {props.badge !== undefined && ' '}
      {props.badge !== undefined && (
        <span className="absolute top-1.5 right-[calc(50%-1.5rem)] min-w-4 rounded-full bg-stamp px-1 text-[11px] font-semibold text-white tabular-nums">
          {props.badge}
        </span>
      )}
      {props.badge !== undefined && props.badgeSuffix && <span className="sr-only">{props.badgeSuffix}</span>}
    </button>
  );
}

/** An icon tool: hover label on desktop, a short text label under it on phones. */
function ToolButton(props: { icon: IconName; label: string; tip?: string; short?: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      data-tip={props.tip ?? props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="flex h-12 min-w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-ctl)] px-1.5 text-ink hover:bg-shade disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent md:size-9 md:min-w-0 md:px-0"
    >
      <Icon name={props.icon} className="size-5" />
      <span className="text-[10.5px] leading-none whitespace-nowrap md:hidden">{props.short ?? props.label}</span>
    </button>
  );
}

function ToolDivider({ className = '' }: { className?: string }) {
  return <span aria-hidden className={`mx-1 h-6 w-px shrink-0 bg-manila-edge ${className}`} />;
}
