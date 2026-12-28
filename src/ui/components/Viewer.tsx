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
import { displayedSizePt, fitWidthScale } from '../../geometry/viewport';
import { initialViewerState, viewerReducer } from '../../state/viewerReducer';
import { MAX_ZOOM, MIN_ZOOM } from '../../lib/limits';
import { PageTag } from './PageTag';
import { PageView } from './PageView';
import { TurningPage } from './TurningPage';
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
import { Thumbnails } from './Thumbnails';
import { ReviewCarousel } from './ReviewCarousel';
import { ReviewShade } from './ReviewShade';
import { Backdrop } from './Backdrop';
import { gesture } from '../gesture';
import { ConfirmDialog } from './ConfirmDialog';
import { btn } from '../kit';
import { Icon, type IconName } from '../Icon';
import { Wordmark } from '../brand/Wordmark';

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
  /** With one file open, the button to add more is here; with several, it's in the previews. */
  onAdd?: () => void;
  /** Sent back from the Export screen to look at this page. */
  check: { page: number } | null;
  /** The Review column on larger screens. Kept outside, so it stays as it was left from file to file. */
  reviewOpen: boolean;
  onReviewOpen: (open: boolean) => void;
  /** Only with several files. */
  files?: FilesControls;
  /** The Saved Layouts tool. */
  layouts: ReactNode;
}

/** What the editor needs to know about the other files. */
export interface FilesControls {
  open: boolean;
  /** Where this file's pages go, in the previews panel. */
  slot: HTMLElement | null;
  /** The arrows and messages over the pages. */
  stage: ReactNode;
  /** Phones: the way on to the next file, after the last page. */
  next: ReactNode;
}

type Sheet = 'findings' | 'review' | null;

/** Widest a page gets at 100% zoom on large screens, in CSS pixels. */
const MAX_FIT_WIDTH = 880;
const SIDE_PADDING = 16;
/** Room beside the page for the arrows to the other files. */
const ARROW_PADDING = 72;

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
  // Side panels start open where there's room. On phones they are bottom sheets.
  const [thumbsOpen, setThumbsOpen] = useState(() => window.innerWidth >= 1024);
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

  const toolStrip = useScrollHint();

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

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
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

  const sidePadding = files && availableWidth > 720 ? ARROW_PADDING : SIDE_PADDING;
  const columnWidth = Math.max(0, Math.min(availableWidth - sidePadding * 2, MAX_FIT_WIDTH));
  const boxCount = redactions.present.boxes.length;
  const currentRemoved = isRemoved(viewer.currentPage);

  const thumbnails = (
    <Thumbnails
      proxy={proxy}
      pages={pages}
      boxes={redactions.present.boxes}
      removed={isRemoved}
      current={viewer.currentPage}
      inline={!!files}
      onGo={(p) => {
        goTo(p);
        setSheet(null);
      }}
    />
  );

  return (
    // Phones: the bars join the desk around them, so the strip of files (which
    // outlives any one file) can sit between the pages and the tools.
    <div className="flex min-h-0 flex-1 flex-col bg-paper max-ed:contents">
      {/* Top bar: which file, which page, and the way out. Export is the
          main action, so it sits where the eye ends; Close is a separate X at
          the far edge. */}
      <div className="ed-dark flex h-13 shrink-0 items-center gap-1 border-b border-black/40 bg-night px-2 sm:gap-2 sm:px-3">
        {/* Phones: undo and redo top left, the way most phone editors do it. */}
        <div role="group" aria-label="Undo and redo" className="flex shrink-0 items-center ed:hidden">
          <ToolbarButton icon="undo" label="Undo" disabled={!canUndo(redactions)} onClick={() => edit({ type: 'undo' })} />
          <ToolbarButton icon="redo" label="Redo" disabled={!canRedo(redactions)} onClick={() => edit({ type: 'redo' })} />
        </div>
        {/* The logo goes home, like on any site. With unsaved work it asks first
            (the same question as Close), so a stray click can't lose boxes. */}
        <button
          type="button"
          onClick={() => onClose()}
          aria-label="Redacty home page"
          data-tip="Home"
          data-tip-align="start"
          className={`hidden shrink-0 rounded-sm bg-cream px-2 py-0.5 text-case-ink ${files?.open ? '' : 'lg:block'}`}
        >
          <Wordmark />
        </button>
        <p className="min-w-0 flex-1 truncate pl-1 font-mono text-[14px]" title={info.fileName}>
          {info.fileName}
        </p>
        <nav aria-label="Page navigation" className="flex shrink-0 items-center max-ed:hidden">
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
        {onAdd && <ToolbarButton icon="addFile" label="Add files" onClick={onAdd} />}
        <button type="button" onClick={onExport} className={`${btn.gold} max-ed:hidden`}>
          <Icon name="download" className="size-[18px]" />
          Export
        </button>
        {/* Phones: Review and Export (download) top right. */}
        <span className="flex shrink-0 items-center gap-1 ed:hidden">
          <button
            type="button"
            onClick={() => {
              // Suggestions left: go through them one by one on the page.
              // Otherwise (still checking, nothing found, all done): the full list.
              if (sheet === 'findings' || sheet === 'review') {
                setSheet(null);
                setHighlightId(null);
              } else setSheet(scan.status === 'done' && pendingCount > 0 ? 'review' : 'findings');
            }}
            aria-pressed={sheet === 'findings' || sheet === 'review'}
            className={`${btn.icon} relative`}
          >
            <Icon name="review" className="size-5" />
            {/* Spoken as "Review 7 left", so voice control users can say what they see. */}
            <span className="sr-only">Review</span>
            {scan.status === 'done' && pendingCount > 0 && (
              <>
                {' '}
                <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-stamp px-1 text-center text-[11px] leading-4 font-semibold text-white tabular-nums">
                  {pendingCount}
                </span>
                <span className="sr-only"> left</span>
              </>
            )}
            {scan.status === 'done' && candidates.length > 0 && pendingCount === 0 && <span className="sr-only"> (all done)</span>}
          </button>
          <button
            type="button"
            onClick={onExport}
            className="relative inline-flex size-10 items-center justify-center rounded-[var(--radius-ctl)] bg-gold text-case-ink"
          >
            <Icon name="download" className="size-5" />
            <span className="sr-only">Export</span>
            {/* The box count, here instead of at the cut-off end of the bottom bar. */}
            {boxCount > 0 && (
              <>
                {' '}
                <span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-case-ink px-1 text-center text-[11px] leading-4 font-semibold text-cream tabular-nums">
                  {boxCount}
                </span>
                <span className="sr-only"> {boxCount === 1 ? 'box' : 'boxes'}</span>
              </>
            )}
          </button>
        </span>
        <span aria-hidden className="mx-0.5 h-6 w-px bg-rule" />
        <button type="button" onClick={() => onClose()} aria-label="Close" data-tip="Close this file" data-tip-align="end" className={`${btn.icon} shrink-0`}>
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
        className={[
          'flex shrink-0 items-center gap-1 overflow-x-auto border-t border-manila-edge bg-manila px-2 py-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] text-sm max-ed:order-3 sm:px-3 ed:h-12 ed:overflow-visible ed:border-t-0 ed:border-b ed:py-0',
          sheet === 'review' ? 'max-ed:hidden' : '',
        ].join(' ')}
      >
        <div role="group" aria-label="Pointer mode" className="hidden rounded-[var(--radius-ctl)] p-0.5 ring-1 ring-rule-strong ring-inset ed:flex">
          <SegmentButton pressed={!drawMode} onClick={() => {
              setDrawMode(false);
              if (drawMode) setSelectFrom(viewer.currentPage);
            }}
            title="Drag across text to redact it, or click a box to move or resize it"
            icon="pointer"
            compact={!!files}
          >
            Select
          </SegmentButton>
          <SegmentButton pressed={drawMode} onClick={() => setDrawMode(true)} title="Drag on a page to draw a black box" icon="draw" compact={!!files}>
            Draw boxes
          </SegmentButton>
        </div>
        {/* Boxes first: what people do most. Page changes come after. */}
        <div role="group" aria-label="Boxes" className="flex items-center gap-0.5">
          <ToolDivider className="hidden ed:block" />
          <ToolButton icon="addBox" short="Add box" label="Add box" tip="Add a box (move it with the arrow keys)" onClick={addBoxWithKeyboard} />
          <ToolButton icon="search" short="Find" label="Find" tip="Find a word and redact it everywhere" onClick={openFind} />
          <ToolButton icon="clearAll" short="Clear all" label="Clear all boxes" tip="Remove every box (asks first)" disabled={boxCount === 0} onClick={() => setConfirmClear(true)} />
        </div>
        {layouts}
        <ToolDivider className="ed:hidden" />
        <div role="group" aria-label="History" className="hidden items-center ed:flex">
          <ToolDivider />
          <ToolButton icon="undo" label="Undo" tip="Undo (Ctrl+Z)" disabled={!canUndo(redactions)} onClick={() => edit({ type: 'undo' })} />
          <ToolButton icon="redo" label="Redo" tip="Redo (Ctrl+Shift+Z)" disabled={!canRedo(redactions)} onClick={() => edit({ type: 'redo' })} />
        </div>
        <ToolDivider className="hidden ed:block" />
        <div role="group" aria-label={`Page ${viewer.currentPage + 1} tools`} className="flex items-center gap-0.5">
          <span className={`hidden px-1 font-mono text-[12px] tracking-[0.14em] whitespace-nowrap text-ink-2 uppercase ${files ? '2xl:inline' : 'lg:inline'}`}>Page {viewer.currentPage + 1}</span>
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
          {/* Phones have Clear all, which is enough next to Undo. */}
          <span className="max-ed:hidden ed:contents">
          <ToolButton
            icon="eraser"
            short="Clear page"
            label={`Clear page ${viewer.currentPage + 1}`}
            tip="Remove the boxes on this page"
            disabled={boxesOnPage(redactions, viewer.currentPage).length === 0}
            onClick={() => edit({ type: 'clearPage', page: viewer.currentPage })}
          />
          </span>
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
        <span className={`ml-auto shrink-0 px-2 text-[13px] whitespace-nowrap text-ink-2 tabular-nums max-ed:sr-only ${files ? 'max-xl:sr-only' : ''}`} aria-live="polite" data-testid="box-count">
          {boxCount === 1 ? '1 box' : `${boxCount} boxes`}
        </span>
        <div className={`hidden items-center ed:flex ${files ? 'max-xl:ml-auto' : ''}`} role="group" aria-label="Zoom">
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
      </div>

      <div className="relative flex min-h-0 flex-1">
        <ZoomChip
          zoom={viewer.zoom}
          onZoom={(z) => dispatch({ type: 'setZoom', zoom: z })}
          onIn={() => dispatch({ type: 'zoomIn' })}
          onOut={() => dispatch({ type: 'zoomOut' })}
        />
        {/* Page thumbnails: a side column on larger screens; on phones the
            pages simply scroll. With several files, the pages
            are listed under this file in the previews panel instead. */}
        {files?.slot && info.pageCount > 1 && createPortal(thumbnails, files.slot)}
        {!files && (
          <aside
            aria-label="Page thumbnails"
            className={`hidden shrink-0 flex-col border-r border-rule bg-paper ed:flex ${thumbsOpen ? 'ed:w-40' : FOLDED}`}
          >
            <PanelBar
              side="left"
              name="Pages"
              open={thumbsOpen}
              onToggle={() => {
                setThumbsOpen((o) => !o);
                setUsedPanels(true);
              }}
              controls="pages-list"
            />
            <div id="pages-list" className={thumbsOpen ? `min-h-0 flex-1 ${usedPanels ? 'from-left' : ''}` : 'hidden'}>
              {thumbnails}
            </div>
          </aside>
        )}

        <div className="relative flex min-h-0 min-w-0 flex-1">
        <div
          ref={scroller}
          className="relative min-h-0 min-w-0 flex-1 overflow-auto bg-desk focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link"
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
            <div ref={column} className={`relative flex w-max min-w-full flex-col overflow-x-clip items-center gap-6 py-6 ${reveal ? 'come-into-focus' : ''}`} style={{ paddingInline: sidePadding }}>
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
                    <p className="mb-1.5 font-mono text-[12px] tracking-[0.14em] text-chalk-dim uppercase">
                      Page {page.index + 1}
                      {info.pageCount > 1 && <span className="ed:hidden"> of {info.pageCount}</span>}
                    </p>
                    <TurningPage rotation={page.rotation} width={size.width * scale} height={size.height * scale}>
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
              {files?.next && <div className="ed:hidden" style={{ width: columnWidth }}>{files.next}</div>}
              {sheet === 'review' && <ReviewShade column={column} current={pendingCount > 0 ? highlightId : null} onClose={endReview} />}
            </div>
          )}
        </div>
        {info.pageCount > 1 && laidOut && <PageTag scroller={scroller} current={viewer.currentPage} total={info.pageCount} endRoom={!!files?.next} onGo={goTo} />}
        {files?.stage}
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

function SegmentButton(props: { pressed: boolean; onClick: () => void; title: string; icon: IconName; /** Only the icon on narrower screens, where the previews take some of the room. */ compact?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={props.pressed}
      data-tip={props.title}
      data-tip-align="start"
      onClick={props.onClick}
      className={[
        'inline-flex h-7 items-center gap-1.5 rounded-[3px] px-2.5 text-[13px] font-medium whitespace-nowrap',
        props.pressed ? 'bg-ink text-paper' : 'text-ink hover:bg-shade',
      ].join(' ')}
    >
      <Icon name={props.icon} className="size-4" />
      <span className={props.compact ? 'max-xl:sr-only' : ''}>{props.children}</span>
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

/** Phones: zoom out / how far / zoom in, top right, with a few presets behind the number. Pinch for anything in between. */
function ZoomChip({ zoom, onZoom, onIn, onOut }: { zoom: number; onZoom: (zoom: number) => void; onIn: () => void; onOut: () => void }) {
  const [open, setOpen] = useState(false);
  const presets = [
    { zoom: 1, label: 'Fit width' },
    { zoom: 1.5, label: '150%' },
    { zoom: 2, label: '200%' },
    { zoom: 3, label: '300%' },
  ];
  return (
    <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-1.5 ed:hidden">
      <div className="flex h-9 items-center rounded-full bg-night/85 text-chalk shadow-[0_4px_12px_rgb(0_0_0/0.35)] backdrop-blur-sm">
        <button type="button" aria-label="Zoom out" disabled={zoom <= MIN_ZOOM} onClick={onOut} className="grid h-9 w-9 place-items-center rounded-l-full disabled:opacity-40">
          <Icon name="zoomOut" className="size-[18px]" />
        </button>
        <button
          type="button"
          data-testid="zoom-chip"
          aria-expanded={open}
          aria-label={`Zoom ${Math.round(zoom * 100)}%. Pick a size`}
          onClick={() => setOpen((o) => !o)}
          className="h-9 min-w-12 px-1 font-mono text-[13px] tabular-nums"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={onIn} className="grid h-9 w-9 place-items-center rounded-r-full disabled:opacity-40">
          <Icon name="zoomIn" className="size-[18px]" />
        </button>
      </div>
      {open && <Backdrop onClose={() => setOpen(false)} className="-z-1" />}
      {open && (
        <div role="group" aria-label="Zoom presets" className="fade-in flex flex-col overflow-hidden rounded-lg bg-paper shadow-[0_8px_24px_rgb(0_0_0/0.4)]">
          {presets.map((p) => (
            <button
              key={p.zoom}
              type="button"
              aria-pressed={Math.abs(zoom - p.zoom) < 0.01}
              onClick={() => {
                onZoom(p.zoom);
                setOpen(false);
              }}
              className="h-11 px-4 text-left text-[14px] hover:bg-shade aria-pressed:font-semibold"
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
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

/** An icon tool: hover label on desktop, a short text label under it on phones. */
export function ToolButton(props: { icon: IconName; label: string; tip?: string; short?: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      data-tip={props.tip ?? props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="flex h-12 min-w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-ctl)] px-1.5 text-ink hover:bg-shade disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent ed:size-9 ed:min-w-0 ed:px-0"
    >
      <Icon name={props.icon} className="size-5" />
      <span className="text-[10.5px] leading-none whitespace-nowrap ed:hidden">{props.short ?? props.label}</span>
    </button>
  );
}

function ToolDivider({ className = '' }: { className?: string }) {
  return <span aria-hidden className={`mx-1 h-6 w-px shrink-0 bg-manila-edge ${className}`} />;
}
