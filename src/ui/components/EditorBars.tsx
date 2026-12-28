/**
 * The two bars over the pages: which file and page, and the tools. They are
 * here rather than in the editor so that the screen shown while a file opens
 * has the very same bars, and nothing moves when the editor takes over.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MAX_ZOOM, MIN_ZOOM } from '../../lib/limits';
import { btn } from '../kit';
import { Icon, type IconName } from '../Icon';
import { Wordmark } from '../brand/Wordmark';
import { Backdrop } from './Backdrop';

/**
 * Set while there is no file to work on. "opening": the bars look as they will
 * in a moment, but do nothing. "off": it's taking a while or needs something
 * from the person, so the tools are faded.
 */
export type Idle = 'opening' | 'off';

const FADED = 'opacity-40';
const resting = (idle?: Idle) => (idle ? { inert: true, 'aria-hidden': true } : {});

interface TopBarProps {
  idle?: Idle;
  name: string;
  /** The files panel is open, with the logo at its top. */
  filesOpen: boolean;
  /** The arrows to the other files, with several open. */
  arrows?: ReactNode;
  /** From 0. */
  page: number;
  /** Not known until the file has been opened once. */
  pageCount?: number;
  onPage?: (page: number) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onPrivacy: () => void;
  /** Phones, with one file: adds more. With several, that's in the list of files. */
  onAdd?: () => void;
  onExport?: () => void;
  /** Phones: the button to the suggestions. */
  review?: { open: boolean; left: number; done: boolean; onPress: () => void };
  boxCount: number;
  onClose: () => void;
}

/** Which file, which page, and the way out. Export is the main action, so it sits where the eye ends; Close is a separate X at the far edge. */
export function TopBar({ idle, name, filesOpen, arrows, page, pageCount = 1, onPage, canUndo = false, canRedo = false, onUndo, onRedo, onPrivacy, onAdd, onExport, review, boxCount, onClose }: TopBarProps) {
  const rest = resting(idle);
  const faded = idle === 'off' ? FADED : '';
  const left = review?.left ?? 0;
  return (
    <div className="ed-dark flex h-13 shrink-0 items-center gap-1 border-b border-black/40 bg-night px-2 sm:gap-2 sm:px-3">
      {/* Phones: undo and redo top left, the way most phone editors do it. */}
      <div role="group" aria-label="Undo and redo" {...rest} className={`flex shrink-0 items-center ed:hidden ${faded}`}>
        <ToolbarButton icon="undo" label="Undo" disabled={!canUndo} onClick={onUndo} />
        <ToolbarButton icon="redo" label="Redo" disabled={!canRedo} onClick={onRedo} />
      </div>
      {/* The logo goes home, like on any site. With unsaved work it asks first
          (the same question as Close), so a stray click can't lose boxes. */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Redacty home page"
        data-tip="Home"
        data-tip-align="start"
        className={`hidden shrink-0 rounded-sm bg-cream px-2 py-0.5 text-case-ink ${filesOpen ? '' : 'lg:block'}`}
      >
        <Wordmark />
      </button>
      {arrows}
      <p className="min-w-0 flex-1 truncate pl-1 font-mono text-[14px]" title={name}>
        {name}
      </p>
      <nav aria-label="Page navigation" {...rest} className={`flex shrink-0 items-center max-ed:hidden ${faded}`}>
        <ToolbarButton icon="chevronLeft" label="Previous page" disabled={page === 0} onClick={() => onPage?.(page - 1)} />
        <span className="min-w-[5.5rem] text-center text-sm tabular-nums" aria-live="polite" data-testid={idle ? undefined : 'page-indicator'}>
          Page {page + 1} of {pageCount}
        </span>
        <ToolbarButton icon="chevronRight" label="Next page" disabled={page >= pageCount - 1} onClick={() => onPage?.(page + 1)} />
      </nav>
      <span className="hidden xl:contents">
        <button type="button" onClick={onPrivacy} className={`${btn.quiet} text-ink-2`}>
          How privacy works
        </button>
      </span>
      {onAdd && (
        <span {...rest} className={`contents ed:hidden ${faded}`}>
          <ToolbarButton icon="addFile" label="Add files" onClick={onAdd} />
        </span>
      )}
      <button type="button" onClick={onExport} {...rest} className={`${btn.gold} max-ed:hidden ${faded}`}>
        <Icon name="download" className="size-[18px]" />
        Export
      </button>
      {/* Phones: Review and Export (download) top right. */}
      <span {...rest} className={`flex shrink-0 items-center gap-1 ed:hidden ${faded}`}>
        <button type="button" onClick={review?.onPress} aria-pressed={!!review?.open} className={`${btn.icon} relative`}>
          <Icon name="review" className="size-5" />
          {/* Spoken as "Review 7 left", so voice control users can say what they see. */}
          <span className="sr-only">Review</span>
          {left > 0 && (
            <>
              {' '}
              <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-stamp px-1 text-center text-[11px] leading-4 font-semibold text-white tabular-nums">{left}</span>
              <span className="sr-only"> left</span>
            </>
          )}
          {review?.done && <span className="sr-only"> (all done)</span>}
        </button>
        <button type="button" onClick={onExport} className="relative inline-flex size-10 items-center justify-center rounded-[var(--radius-ctl)] bg-gold text-case-ink">
          <Icon name="download" className="size-5" />
          <span className="sr-only">Export</span>
          {/* The box count, here instead of at the cut-off end of the bottom bar. */}
          {boxCount > 0 && (
            <>
              {' '}
              <span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-case-ink px-1 text-center text-[11px] leading-4 font-semibold text-cream tabular-nums">{boxCount}</span>
              <span className="sr-only"> {boxCount === 1 ? 'box' : 'boxes'}</span>
            </>
          )}
        </button>
      </span>
      <span aria-hidden className="mx-0.5 h-6 w-px bg-rule" />
      <button type="button" onClick={onClose} aria-label="Close" data-tip="Close this file" data-tip-align="end" className={`${btn.icon} shrink-0`}>
        <Icon name="close" className="size-5" />
      </button>
    </div>
  );
}

export type Tool = 'addBox' | 'find' | 'clearAll' | 'undo' | 'redo' | 'turnLeft' | 'turnRight' | 'blackOut' | 'clearPage' | 'removePage' | 'putBack' | 'zoomIn' | 'zoomOut' | 'zoomFit';

interface ToolBarProps {
  idle?: Idle;
  /** Phones: the suggestions, one at a time, take the tools' place. */
  reviewing?: boolean;
  drawMode: boolean;
  onDrawMode?: (on: boolean) => void;
  /** The page in view, from 0. */
  page: number;
  /** That page is left out of the export. */
  removed?: boolean;
  canRemove?: boolean;
  pageHasBoxes?: boolean;
  boxCount: number;
  canUndo?: boolean;
  canRedo?: boolean;
  zoom: number;
  onTool?: (tool: Tool) => void;
  /** The Saved Layouts tool. */
  layouts: ReactNode;
}

/**
 * Tools. Left to right: how a drag behaves, the box tools people use most (add,
 * clear), undo and redo, then one-time actions for the page you're on, then view
 * controls. Icons explain themselves on hover; on phones each has a label
 * underneath, and the strip sits at the bottom, where a thumb reaches.
 */
export function ToolBar({ idle, reviewing = false, drawMode, onDrawMode, page, removed = false, canRemove = false, pageHasBoxes = false, boxCount, canUndo = false, canRedo = false, zoom, onTool, layouts }: ToolBarProps) {
  const strip = useScrollHint();
  const on = (tool: Tool) => () => onTool?.(tool);
  const n = page + 1;
  return (
    <div
      ref={strip.ref}
      onScroll={strip.update}
      style={strip.style}
      role="toolbar"
      aria-label="Redaction tools"
      {...resting(idle)}
      className={[
        'flex shrink-0 items-center gap-1 overflow-x-auto border-t border-manila-edge bg-manila px-2 py-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] text-sm max-ed:order-3 sm:px-3 ed:h-12 ed:overflow-visible ed:border-t-0 ed:border-b ed:py-0',
        reviewing ? 'max-ed:hidden' : '',
        idle === 'off' ? '*:opacity-40' : '',
      ].join(' ')}
    >
      <div role="group" aria-label="Pointer mode" className="hidden rounded-[var(--radius-ctl)] p-0.5 ring-1 ring-rule-strong ring-inset ed:flex">
        <SegmentButton pressed={!drawMode} onClick={() => onDrawMode?.(false)} title="Drag across text to redact it, or click a box to move or resize it" icon="pointer">
          Select
        </SegmentButton>
        <SegmentButton pressed={drawMode} onClick={() => onDrawMode?.(true)} title="Drag on a page to draw a black box" icon="draw">
          Draw boxes
        </SegmentButton>
      </div>
      {/* Boxes first: what people do most. Page changes come after. */}
      <div role="group" aria-label="Boxes" className="flex items-center gap-0.5">
        <ToolDivider className="hidden ed:block" />
        <ToolButton icon="addBox" short="Add box" label="Add box" tip="Add a box (move it with the arrow keys)" onClick={on('addBox')} />
        <ToolButton icon="search" short="Find" label="Find" tip="Find a word and redact it everywhere" onClick={on('find')} />
        <ToolButton icon="clearAll" short="Clear all" label="Clear all boxes" tip="Remove every box (asks first)" disabled={boxCount === 0} onClick={on('clearAll')} />
      </div>
      {layouts}
      <ToolDivider className="ed:hidden" />
      <div role="group" aria-label="History" className="hidden items-center ed:flex">
        <ToolDivider />
        <ToolButton icon="undo" label="Undo" tip="Undo (Ctrl+Z)" disabled={!canUndo} onClick={on('undo')} />
        <ToolButton icon="redo" label="Redo" tip="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={on('redo')} />
      </div>
      <ToolDivider className="hidden ed:block" />
      <div role="group" aria-label={`Page ${n} tools`} className="flex items-center gap-0.5">
        <span className="hidden px-1 font-mono text-[12px] tracking-[0.14em] whitespace-nowrap text-ink-2 uppercase xl:inline">Page {n}</span>
        <ToolButton icon="rotateLeft" short="Rotate left" label={`Rotate left, page ${n}`} tip="Rotate this page left" disabled={removed} onClick={on('turnLeft')} />
        <ToolButton icon="rotateRight" short="Rotate right" label={`Rotate right, page ${n}`} tip="Rotate this page right" disabled={removed} onClick={on('turnRight')} />
        <ToolButton icon="blackOutPage" short="Black out page" label={`Black out page ${n}`} tip="Black out this whole page" disabled={removed} onClick={on('blackOut')} />
        {/* Phones have Clear all, which is enough next to Undo. */}
        <span className="max-ed:hidden ed:contents">
          <ToolButton icon="eraser" short="Clear page" label={`Clear page ${n}`} tip="Remove the boxes on this page" disabled={!pageHasBoxes} onClick={on('clearPage')} />
        </span>
        {removed ? (
          <ToolButton icon="restorePage" short="Put back" label={`Put back page ${n}`} tip="Put this page back in the export" onClick={on('putBack')} />
        ) : (
          <ToolButton
            icon="removePage"
            short="Remove page"
            label={`Remove page ${n}`}
            tip={canRemove ? 'Remove this page from the export (you can put it back)' : "Can't remove the only page"}
            disabled={!canRemove}
            onClick={on('removePage')}
          />
        )}
      </div>
      <span className="ml-auto shrink-0 px-2 text-[13px] whitespace-nowrap text-ink-2 tabular-nums max-xl:sr-only" aria-live="polite" data-testid={idle ? undefined : 'box-count'}>
        {boxCount === 1 ? '1 box' : `${boxCount} boxes`}
      </span>
      <div className="hidden items-center max-xl:ml-auto ed:flex" role="group" aria-label="Zoom">
        <ToolbarButton icon="zoomOut" label="Zoom out" disabled={zoom <= MIN_ZOOM} onClick={on('zoomOut')} small />
        <button
          type="button"
          onClick={on('zoomFit')}
          className="h-8 min-w-12 rounded-[var(--radius-ctl)] px-1.5 text-[13px] tabular-nums hover:bg-shade"
          aria-label={`${Math.round(zoom * 100)}%, fit page to width`}
          data-tip="Fit page to width"
          data-testid={idle ? undefined : 'zoom-level'}
        >
          {Math.round(zoom * 100)}%
        </button>
        <ToolbarButton icon="zoomIn" label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={on('zoomIn')} small />
      </div>
    </div>
  );
}

function ToolbarButton(props: { icon: IconName; label: string; disabled?: boolean; onClick?: () => void; small?: boolean }) {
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

function SegmentButton(props: { pressed: boolean; onClick: () => void; title: string; icon: IconName; children: ReactNode }) {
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
      {/* Only the icon on narrower screens, where the files take some of the room. */}
      <span className="max-xl:sr-only">{props.children}</span>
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
export function ZoomChip({ idle, zoom, onZoom, onIn, onOut }: { idle?: Idle; zoom: number; onZoom?: (zoom: number) => void; onIn?: () => void; onOut?: () => void }) {
  const [open, setOpen] = useState(false);
  const presets = [
    { zoom: 1, label: 'Fit width' },
    { zoom: 1.5, label: '150%' },
    { zoom: 2, label: '200%' },
    { zoom: 3, label: '300%' },
  ];
  return (
    <div {...resting(idle)} className={`absolute top-3 right-3 z-20 flex flex-col items-end gap-1.5 ed:hidden ${idle === 'off' ? FADED : ''}`}>
      <div className="flex h-9 items-center rounded-full bg-night/85 text-chalk shadow-[0_4px_12px_rgb(0_0_0/0.35)] backdrop-blur-sm">
        <button type="button" aria-label="Zoom out" disabled={zoom <= MIN_ZOOM} onClick={onOut} className="grid h-9 w-9 place-items-center rounded-l-full disabled:opacity-40">
          <Icon name="zoomOut" className="size-[18px]" />
        </button>
        <button
          type="button"
          data-testid={idle ? undefined : 'zoom-chip'}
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
                onZoom?.(p.zoom);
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

/** An icon tool: hover label on desktop, a short text label under it on phones. */
function ToolButton(props: { icon: IconName; label: string; tip?: string; short?: string; disabled?: boolean; onClick: () => void }) {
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
