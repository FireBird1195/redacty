/**
 * The editor for the file on screen: pages, boxes, suggestions and export.
 *
 * The boxes, undo history and suggestions belong to the set of files (Batch),
 * so they are still there when the person comes back to this file. This
 * component owns what is only about looking at it: zoom, the page in view and
 * open panels.
 */
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { newId } from '../../lib/newId';
import { fingerprintOf, type OpenedPdf } from '../../pdf/load';
import { displayedSizePt } from '../../geometry/viewport';
import { initialViewerState, viewerReducer } from '../../state/viewerReducer';
import { MAX_ZOOM, MIN_ZOOM } from '../../lib/limits';
import { PageTag } from './PageTag';
import { PageView } from './PageView';
import { TurningPage } from './TurningPage';
import { MAX_FIT_WIDTH, pageWidth, photoAcross, SIDE_PADDING } from './pageRoom';
import { FOLDED, PanelBar } from './PanelBar';
import { RedactionLayer } from './RedactionLayer';
import { extractPageText } from '../../pdf/text';
import { pageWords, type SelectableWord } from '../../geometry/textSelect';
import { DrawHint } from './DrawHint';
import { SelectHint } from './SelectHint';
import { markHintSeen } from '../hintsSeen';
import { FindText } from './FindText';
import { useFinder } from './useFinder';
import { SuggestionsPanel, type CandidateStatus } from './SuggestionsPanel';
import type { Batch } from '../../batch/Batch';
import type { BatchFile } from '../../batch/types';
import { acceptedIds, readableImages } from '../../batch/combine';
import { shownPages } from '../../batch/same';
import type { DetectionCandidate } from '../../types/detection';
import { boxesOnPage, canRedo, canUndo, NO_EDIT, type RedactionAction } from '../../state/redactionReducer';
import { RememberSetting } from './RememberSetting';
import { loadWork, purgeExpired, saveWork, type SavedWork } from '../../state/rememberBoxes';
import { CoverPage, Thumbnails } from './Thumbnails';
import { ReviewCarousel } from './ReviewCarousel';
import { ReviewShade } from './ReviewShade';
import { Backdrop } from './Backdrop';
import { gesture } from '../gesture';
import { ConfirmDialog } from './ConfirmDialog';
import { btn } from '../kit';
import { Icon } from '../Icon';
import { ToolBar, TopBar, ZoomChip, type Tool } from './EditorBars';

interface Props {
  batch: Batch;
  file: BatchFile;
  doc: OpenedPdf;
  /** "Remember my boxes" is on. */
  remember: boolean;
  onRemember: (on: boolean) => void;
  /** Asks first if there is work to lose. */
  onClose: (saved?: boolean) => void;
  onPrivacy: () => void;
  /** Redact everything suggested in this file. */
  onRedactAll: () => void;
  /** The file was just unlocked: its pages come into focus. */
  reveal: boolean;
  /** Opens the Export screen. */
  onExport: () => void;
  /** Phones: with one file open, the button to add more is in the top bar; with several, it's in the list of files. */
  onAdd?: () => void;
  /** Sent back from the Export screen to look at this page. */
  check: { page: number } | null;
  /** The Review column on larger screens. Kept outside, so it stays as it was left from file to file. */
  reviewOpen: boolean;
  onReviewOpen: (open: boolean) => void;
  files: FilesControls;
  /** The Saved Layouts tool. */
  layouts: ReactNode;
}

/** What the editor needs to know about the set of files it's in. */
export interface FilesControls {
  open: boolean;
  /** Where this file's pages go, in the previews panel. */
  slot: HTMLElement | null;
  /** Its first page is the picture over its name, and the way back to that page. */
  cover: { slot: HTMLElement | null; picture: ReactNode };
  /** The arrows to the other files, for the top bar. */
  arrows?: ReactNode;
  /** Messages over the pages. */
  stage?: ReactNode;
  /** Phones: the way on to the next file, after the last page. */
  next?: ReactNode;
}

type Sheet = 'findings' | 'review' | null;

/**
 * Scrollable, zoomable column of pages.
 *
 * Responsive sizing: a ResizeObserver measures the available width; "fit width"
 * is recomputed on every resize, and zoom is applied on top of it. Page sizes are
 * derived, never stored, so rotating a phone just re-lays-out the pages.
 */
export function Viewer({ batch, file, doc, remember, onRemember, onClose, onPrivacy, onRedactAll, reveal, onExport, onAdd, check, reviewOpen, onReviewOpen, files, layouts }: Props) {
  const { info, proxy } = doc;
  const [viewer, dispatch] = useReducer(viewerReducer, null, () => {
    const { page, zoom } = batch.viewOf(file.id);
    return { ...initialViewerState, pageCount: info.pageCount, currentPage: page, zoom };
  });
  const scroller = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const scrollingToPage = useRef(false);
  const { redactions, reading } = file;
  const { scan, barcodes, ocr } = reading;
  const edit = (action: RedactionAction) => batch.edit(file.id, action);
  // Everyone starts in draw mode. Phones never leave it (there is no Select
  // switch there): a swipe up or down still scrolls, a sideways drag draws,
  // and a tap on a box selects it. Larger screens can switch to Select.
  const [drawMode, setDrawMode] = useState(true);
  /** The page that was in view when Select was turned on: the prompt shows there. */
  const [selectFrom, setSelectFrom] = useState(0);
  // A panel the person opens slides out from its edge. Ones already open just sit there.
  const [usedPanels, setUsedPanels] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  // "Remember my boxes" (opt-in): offer to bring back earlier work on this file.
  const [savedWork, setSavedWork] = useState<SavedWork | null>(() => {
    purgeExpired();
    // Coming back to a file in the set: its boxes are still here.
    if (redactions.past.length > 0) return null;
    return remember && info.fingerprint ? loadWork(info.fingerprint, info.pageCount) : null;
  });
  // The fingerprint is only worked out when Remember is on. If it's switched
  // on after opening, work it out from the open file now.
  const [fingerprint, setFingerprint] = useState(info.fingerprint);
  useEffect(() => {
    if (!remember || fingerprint) return;
    let live = true;
    void doc.proxy
      .getData()
      .then(fingerprintOf)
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
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pages = useMemo(() => shownPages(file), [info.pages, pageEdits]);
  const isRemoved = (i: number) => (pageEdits[i] ?? NO_EDIT).removed;
  const keptPages = pages.filter((p) => !isRemoved(p.index));

  // Select mode redacts text dragged across. Each page's words are read once,
  // the first time that page is shown in Select mode, and kept for this file.
  const wordsOf = useMemo(() => wordLoaders(proxy), [proxy]);
  // The finding the user just jumped to gets a ring so it's easy to spot.
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const highlightTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(highlightTimer.current), []);
  // A suggestion counts as accepted while any box made from it exists, so
  // undo/redo and deleting boxes keep the panel in sync.
  const accepted = acceptedIds(file);
  const finder = useFinder({ pageCount: info.pageCount, wordsOf, ocrWords: reading.ocrWords, boxes: redactions.present.boxes, isRemoved });
  /** Opens the list where the Find field is, and puts the cursor in it. */
  function openFind() {
    if (window.innerWidth < 1024) setSheet('findings');
    else onReviewOpen(true);
    requestAnimationFrame(() => document.getElementById('find-text')?.focus());
  }
  const statusOf = (c: DetectionCandidate): CandidateStatus =>
    accepted.has(c.id) ? 'accepted' : file.rejected.has(c.id) ? 'rejected' : 'pending';
  const candidates = batch.suggestions(file).list;
  // Details brought back with "Show", in the list and on the page. On screen
  // only: the export never looks at this. One that is undone starts hidden again.
  const [shown, setShown] = useState<ReadonlySet<string>>(NONE_SHOWN);
  if ([...shown].some((id) => !accepted.has(id))) setShown(new Set([...shown].filter((id) => accepted.has(id))));
  function toggleShown(c: DetectionCandidate) {
    if (shown.has(c.id)) return setShown(without(shown, c.id));
    setShown(new Set([...shown, c.id]));
    showFinding(c);
  }
  const uncheckedImages = (pageIndex: number) =>
    scan.status === 'done' && ocr.status !== 'done' && scan.result.pageText[pageIndex] === 'has-text' ? readableImages(reading, pageIndex) : [];

  const pendingCount = candidates.filter((c) => statusOf(c) === 'pending').length;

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

  const accept = (list: DetectionCandidate[]) => batch.accept(file.id, list);
  const reject = (c: DetectionCandidate) => batch.reject(file.id, c);

  /** Scrolls to a finding (its outline, or its box once marked) and outlines it for a moment. */
  function showFinding(c: DetectionCandidate) {
    setSheet(null);
    revealFinding(c);
    highlightTimer.current = window.setTimeout(() => setHighlightId(null), 2000);
  }

  /** Scrolls to a finding and outlines it until something else is shown. */
  function revealFinding(c: DetectionCandidate) {
    goTo(c.page);
    setHighlightId(c.id);
    window.clearTimeout(highlightTimer.current);
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-candidate-id="${CSS.escape(c.id)}"], [data-detection-id="${CSS.escape(c.id)}"]`);
      el?.scrollIntoView({ block: 'center', inline: 'center' });
    });
  }

  function endReview() {
    setHighlightId(null);
    setSheet(null);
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
        setSheet(null);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // `edit` always goes to the same file: each file gets its own editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [redactions.selectedId]);

  // Measured before the first paint, so the desk is never seen without a page on it.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    setAvailableWidth(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => setAvailableWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Phones: two fingers pinch to zoom. While the fingers move, the pages are
  // only stretched (cheap); when they lift, the zoom is applied for real and
  // the spot between the fingers is kept in place.
  const column = useRef<HTMLDivElement>(null);
  const zoomNow = useRef(viewer.zoom);
  useEffect(() => {
    zoomNow.current = viewer.zoom;
  });
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let pinch: { dist: number; zoom: number; x: number; y: number; left: number; top: number } | null = null;
    let ratio = 1;
    const spread = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      gesture.pinching = true;
      const box = el.getBoundingClientRect();
      pinch = {
        dist: spread(e.touches) || 1,
        zoom: zoomNow.current,
        x: (e.touches[0].clientX + e.touches[1].clientX) / 2 - box.left,
        y: (e.touches[0].clientY + e.touches[1].clientY) / 2 - box.top,
        left: el.scrollLeft,
        top: el.scrollTop,
      };
      ratio = 1;
      const c = column.current;
      if (c) c.style.transformOrigin = `${pinch.left + pinch.x}px ${pinch.top + pinch.y}px`;
    };
    const onMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length < 2) return;
      e.preventDefault();
      ratio = Math.min(MAX_ZOOM / pinch.zoom, Math.max(MIN_ZOOM / pinch.zoom, spread(e.touches) / pinch.dist));
      if (column.current) column.current.style.transform = `scale(${ratio})`;
    };
    const onEnd = (e: TouchEvent) => {
      if (e.touches.length === 0) gesture.pinching = false;
      if (!pinch || e.touches.length >= 2) return;
      const p = pinch;
      pinch = null;
      if (column.current) column.current.style.transform = '';
      dispatch({ type: 'setZoom', zoom: p.zoom * ratio });
      // After the pages are re-laid out at the new size, keep the pinched spot under the fingers.
      const applied = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, p.zoom * ratio)) / p.zoom;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          el.scrollLeft = (p.left + p.x) * applied - p.x;
          el.scrollTop = (p.top + p.y) * applied - p.y;
        }),
      );
    };
    // Safari's own pinch gesture would zoom the whole site instead.
    const stopSafari = (e: Event) => e.preventDefault();
    el.addEventListener('touchstart', onStart, { passive: false });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    el.addEventListener('gesturestart', stopSafari);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      el.removeEventListener('gesturestart', stopSafari);
      gesture.pinching = false;
    };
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

  // Coming back to a file: at the page and zoom it was left at.
  const cameBackTo = useRef(viewer.currentPage);
  useLayoutEffect(() => {
    // Until the pages have a size there is nothing to scroll to: keep the page for then.
    if (!laidOut) return;
    if (cameBackTo.current > 0) goTo(cameBackTo.current);
    cameBackTo.current = 0;
    // Once, when the pages first have a size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [laidOut]);
  useEffect(() => {
    if (laidOut && cameBackTo.current === 0) batch.keepView(file.id, { page: viewer.currentPage, zoom: viewer.zoom });
  }, [batch, file.id, laidOut, viewer.currentPage, viewer.zoom]);

  function goTo(page: number) {
    const target = Math.max(0, Math.min(info.pageCount - 1, page));
    dispatch({ type: 'goto', page: target });
    scrollingToPage.current = true;
    pageRefs.current[target]?.scrollIntoView({ block: 'start' });
    window.setTimeout(() => (scrollingToPage.current = false), 150);
  }

  // Back from the Export screen: straight to the page, with its suggestions open.
  useEffect(() => {
    if (!check || !laidOut) return;
    const frame = requestAnimationFrame(() => {
      goTo(check.page);
      if (window.innerWidth < 1024) setSheet(pendingCount > 0 ? 'review' : null);
      else onReviewOpen(true);
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [check, laidOut]);

  const columnWidth = Math.max(0, Math.min(availableWidth - SIDE_PADDING * 2, MAX_FIT_WIDTH));
  const boxCount = redactions.present.boxes.length;
  const currentRemoved = isRemoved(viewer.currentPage);

  function runTool(tool: Tool) {
    const page = viewer.currentPage;
    switch (tool) {
      case 'addBox':
        return addBoxWithKeyboard();
      case 'find':
        return openFind();
      case 'clearAll':
        return setConfirmClear(true);
      case 'undo':
      case 'redo':
        return edit({ type: tool });
      case 'turnLeft':
        return edit({ type: 'turnPage', page, by: -90 });
      case 'turnRight':
        return edit({ type: 'turnPage', page, by: 90 });
      case 'blackOut':
        return edit({ type: 'add', rect: { id: newId(), page, rect: { x: 0, y: 0, width: 1, height: 1 }, source: 'manual' } });
      case 'clearPage':
        return edit({ type: 'clearPage', page });
      case 'removePage':
        return edit({ type: 'setRemoved', page, removed: true });
      case 'putBack':
        return edit({ type: 'setRemoved', page, removed: false });
      default:
        return dispatch({ type: tool });
    }
  }

  const jump = (p: number) => {
    goTo(p);
    setSheet(null);
  };
  const inList = { boxes: redactions.present.boxes, removed: isRemoved, current: viewer.currentPage, onGo: jump };

  return (
    // Phones: the bars join the desk around them, so the strip of files (which
    // outlives any one file) can sit between the pages and the tools.
    <div className="flex min-h-0 flex-1 flex-col bg-paper max-ed:contents">
      <TopBar
        name={file.name}
        filesOpen={files.open}
        arrows={files.arrows}
        page={viewer.currentPage}
        pageCount={info.pageCount}
        onPage={goTo}
        canUndo={canUndo(redactions)}
        canRedo={canRedo(redactions)}
        onUndo={() => edit({ type: 'undo' })}
        onRedo={() => edit({ type: 'redo' })}
        onPrivacy={onPrivacy}
        onAdd={onAdd}
        onExport={onExport}
        review={{
          open: sheet === 'findings' || sheet === 'review',
          left: scan.status === 'done' ? pendingCount : 0,
          done: scan.status === 'done' && candidates.length > 0 && pendingCount === 0,
          onPress: () => {
            // Suggestions left: go through them one by one on the page.
            // Otherwise (still checking, nothing found, all done): the full list.
            if (sheet === 'findings' || sheet === 'review') {
              setSheet(null);
              setHighlightId(null);
            } else setSheet(scan.status === 'done' && pendingCount > 0 ? 'review' : 'findings');
          },
        }}
        boxCount={boxCount}
        onClose={() => onClose()}
      />
      <ToolBar
        reviewing={sheet === 'review'}
        drawMode={drawMode}
        onDrawMode={(on) => {
          setDrawMode(on);
          if (!on && drawMode) setSelectFrom(viewer.currentPage);
        }}
        page={viewer.currentPage}
        removed={currentRemoved}
        canRemove={keptPages.length > 1}
        pageHasBoxes={boxesOnPage(redactions, viewer.currentPage).length > 0}
        boxCount={boxCount}
        canUndo={canUndo(redactions)}
        canRedo={canRedo(redactions)}
        zoom={viewer.zoom}
        onTool={runTool}
        layouts={layouts}
      />

      <div className="relative flex min-h-0 flex-1">
        <ZoomChip
          zoom={viewer.zoom}
          onZoom={(z) => dispatch({ type: 'setZoom', zoom: z })}
          onIn={() => dispatch({ type: 'zoomIn' })}
          onOut={() => dispatch({ type: 'zoomOut' })}
        />
        {/* Larger screens: this file's pages are listed under it in the files
            panel. On phones the pages simply scroll. */}
        {files.slot && info.pageCount > 1 && createPortal(<Thumbnails proxy={proxy} pages={pages.slice(1)} {...inList} />, files.slot)}
        {files.cover.slot && info.pageCount > 1 && createPortal(<CoverPage {...inList}>{files.cover.picture}</CoverPage>, files.cover.slot)}
        <div className="relative flex min-h-0 min-w-0 flex-1">
        <div
          ref={scroller}
          className="relative min-h-0 min-w-0 flex-1 overflow-auto bg-desk [scrollbar-gutter:stable] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link"
          data-testid="page-scroller"
          // Reachable by keyboard so the arrow keys scroll the pages.
          tabIndex={0}
          // Fingers scroll; a pinch is ours (zooms the pages, not the whole site).
          style={{ touchAction: 'pan-x pan-y' }}
          role="region"
          aria-label="Document pages"
          onClick={(e) => {
            // A tap on the desk around the pages lets go of the selected box.
            if (!(e.target as HTMLElement).closest('[data-page]') && redactions.selectedId) edit({ type: 'select', id: null });
          }}
        >
          {columnWidth > 0 && (
            <div ref={column} className={`relative flex w-max min-w-full flex-col overflow-x-clip items-center gap-6 py-6 ${reveal ? 'come-into-focus' : ''}`} style={{ paddingInline: SIDE_PADDING }}>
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
                const size = displayedSizePt(page);
                const across = pageWidth(size, columnWidth, photoAcross(file.pixels, page.rotation)) * viewer.zoom;
                const sideways = pageWidth({ width: size.height, height: size.width }, columnWidth, photoAcross(file.pixels, page.rotation + 90)) * viewer.zoom;
                const scale = across / size.width;
                return (
                  <div
                    key={page.index}
                    ref={(el) => {
                      pageRefs.current[page.index] = el;
                    }}
                    data-page={page.index}
                    className="scroll-mt-4"
                  >
                    <p className="mb-1.5 font-mono text-[12px] tracking-[0.14em] text-chalk-dim uppercase">
                      Page {page.index + 1}
                      {info.pageCount > 1 && <span className="ed:hidden"> of {info.pageCount}</span>}
                    </p>
                    <TurningPage rotation={page.rotation} width={size.width * scale} height={size.height * scale} sideways={sideways}>
                      <PageView
                        proxy={proxy}
                        page={page}
                        cssWidth={size.width * scale}
                        cssHeight={size.height * scale}
                        scale={scale}
                        scrollRoot={scroller}
                        picture={page.index === 0 && file.preview?.rotation === page.rotation ? file.preview.url : undefined}
                      >
                        <RedactionLayer
                          page={page}
                          boxes={boxesOnPage(redactions, page.index)}
                          selectedId={redactions.selectedId}
                          drawMode={drawMode}
                          suggestions={[...candidates.filter((c) => c.page === page.index && statusOf(c) === 'pending'), ...finder.places.filter((p) => p.page === page.index)]}
                          imageRegions={uncheckedImages(page.index)}
                          highlightId={highlightId}
                          seeThrough={shown}
                          onBlackAgain={(id) => setShown((s) => without(s, id))}
                          onAdd={(rect) => {
                            markHintSeen('draw');
                            edit({ type: 'add', rect: { id: newId(), page: page.index, rect, source: 'manual' } });
                          }}
                          loadWords={wordsOf(page.index)}
                          onAddMany={(rects) => {
                            markHintSeen('draw');
                            edit({ type: 'addMany', rects: rects.map((rect) => ({ id: newId(), page: page.index, rect, source: 'manual' })) });
                          }}
                          onSelect={(id) => edit({ type: 'select', id })}
                          onDelete={(id) => edit({ type: 'delete', id })}
                          onUpdate={(id, rect) => edit({ type: 'update', id, rect })}
                          onAcceptSuggestion={(c) => {
                            markHintSeen('draw');
                            // Only the box that was tapped; other places of the same detail stay suggested.
                            if (c.category === 'found') batch.acceptFound(file.id, [c]);
                            else accept([c]);
                          }}
                        />
                      </PageView>
                      {/* Shows how to drag a box and tap a suggestion, on the first page, once. */}
                      {page.index === keptPages[0]?.index && drawMode && <DrawHint scanDone={scan.status === 'done'} />}
                      {!drawMode && page.index === selectFrom && !isRemoved(page.index) && <SelectHint page={page} loadWords={wordsOf(page.index)} />}
                      {isRemoved(page.index) && (
                        <div
                          data-testid={`removed-${page.index + 1}`}
                          className="fade-in absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-paper/95 text-sm"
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
                    </TurningPage>
                  </div>
                );
              })}
              {files.next && <div className="ed:hidden" style={{ width: columnWidth }}>{files.next}</div>}
              {sheet === 'review' && <ReviewShade column={column} current={pendingCount > 0 ? highlightId : null} onClose={endReview} />}
            </div>
          )}
        </div>
        {info.pageCount > 1 && laidOut && <PageTag scroller={scroller} current={viewer.currentPage} total={info.pageCount} endRoom={!!files.next} onGo={goTo} />}
        {files.stage}
        </div>

        {/* Review: a side column on larger screens, a sheet on phones. */}
        {sheet === 'findings' && <Backdrop onClose={() => setSheet(null)} />}
        <aside
          id="suggestions"
          aria-label="Suggested redactions"
          className={[
            'flex-col border-rule bg-paper ed:static ed:flex ed:shrink-0 ed:border-l',
            reviewOpen ? 'ed:w-[380px]' : FOLDED,
            sheet === 'findings' ? 'slide-up fixed inset-x-0 top-14 bottom-0 z-30 flex overflow-hidden max-ed:rounded-t-xl max-ed:short:top-9' : 'hidden',
          ].join(' ')}
        >
          <SheetHeader title="Review" onClose={() => setSheet(null)} />
          <PanelBar
            side="right"
            name="Review"
            open={reviewOpen}
            onToggle={() => {
              onReviewOpen(!reviewOpen);
              setUsedPanels(true);
            }}
            controls="review-list"
            left={scan.status === 'done' ? pendingCount : 0}
            done={scan.status === 'done' && candidates.length > 0 && pendingCount === 0}
          />
          <div id="review-list" className={`min-h-0 flex-1 overflow-y-auto ${reviewOpen ? (usedPanels ? 'from-right' : '') : 'ed:hidden'}`}>
          <SuggestionsPanel
            scan={scan}
            barcodes={barcodes}
            candidates={candidates}
            ocr={ocr}
            onRunOcr={() => batch.readImagesNow()}
            deep={reading.finished ? reading.deep : undefined}
            onDeepScan={batch.scansDeeper(file) ? undefined : () => batch.scanDeeperNow()}
            statusOf={statusOf}
            onAccept={accept}
            onAcceptAll={onRedactAll}
            onUndoAll={batch.allBoxes(file).length > 0 ? () => batch.undoAll() : undefined}
            onUndo={(c) => batch.unaccept(file.id, c)}
            shown={shown}
            onToggleShown={toggleShown}
            onReject={reject}
            onRestore={(c) => batch.unreject(file.id, c)}
            onShow={showFinding}
            find={<FindText finder={finder} reading={ocr.status === 'running' || !reading.finished} onRedact={(places) => batch.acceptFound(file.id, places)} onShow={showFinding} />}
            unread={reading.unread.filter((p) => !isRemoved(p))}
          />
          <RememberSetting enabled={remember} onChange={onRemember} />
          </div>
        </aside>
      </div>

      {sheet === 'review' && (
        <ReviewCarousel
          items={candidates.filter((c) => statusOf(c) === 'pending').sort(readingOrder)}
          onFocus={revealFinding}
          onRedact={accept}
          onSkip={reject}
          onRedactAll={onRedactAll}
          onShowList={() => {
            setHighlightId(null);
            setSheet('findings');
          }}
          onClose={endReview}
        />
      )}
      {confirmClear && (
        <ConfirmDialog
          title={`Remove all ${boxCount} ${boxCount === 1 ? 'box' : 'boxes'}?`}
          body="Every box on every page will be removed. You can bring them back with Undo."
          confirmLabel="Remove all boxes"
          onCancel={() => setConfirmClear(false)}
          onConfirm={() => {
            edit({ type: 'clearAll' });
            setConfirmClear(false);
          }}
        />
      )}
    </div>
  );
}

const NONE_SHOWN: ReadonlySet<string> = new Set();
const without = (ids: ReadonlySet<string>, id: string) => new Set([...ids].filter((x) => x !== id));

/** One stable loader per page, each reading that page's words at most once. */
function wordLoaders(proxy: OpenedPdf['proxy']) {
  const loaders = new Map<number, () => Promise<SelectableWord[]>>();
  return (index: number) => {
    let load = loaders.get(index);
    if (!load) {
      let words: Promise<SelectableWord[]> | null = null;
      load = () => (words ??= extractPageText(proxy, index).then((t) => pageWords(t.runs, t.view)));
      loaders.set(index, load);
    }
    return load;
  };
}

/** Page by page, then top to bottom and left to right, the way the page is read. */
function readingOrder(a: DetectionCandidate, b: DetectionCandidate): number {
  const ra = a.rects[0];
  const rb = b.rects[0];
  if (a.page !== b.page || !ra || !rb) return a.page - b.page;
  return Math.round(ra.y * 100) - Math.round(rb.y * 100) || ra.x - rb.x;
}

function SheetHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex h-12 shrink-0 items-center justify-between border-b border-rule bg-paper px-4 ed:hidden">
      <h2 className="font-semibold">{title}</h2>
      <button type="button" onClick={onClose} aria-label="Done" className={`${btn.secondary} ${btn.small} w-11 justify-center`}>
        <Icon name="check" className="size-5" />
      </button>
    </div>
  );
}
