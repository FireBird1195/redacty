import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Icon } from '../Icon';
import { gesture } from '../gesture';
import { clampRect, clientToDisplayed, rectFromPoints, toDisplayedRect, toUnrotatedRect, type Point } from '../../geometry/coords';
import { adjustRect, type Handle } from '../../geometry/adjust';
import type { PageInfo } from '../../types/pdf';
import type { NormalizedRect, RedactionRect } from '../../types/redaction';
import type { DetectionCandidate } from '../../types/detection';
import { CATEGORY_LABELS } from '../../types/detection';

interface Props {
  page: PageInfo;
  boxes: RedactionRect[];
  selectedId: string | null;
  drawMode: boolean;
  /** Pending suggestions, shown as dashed outlines so the user can see what was found. */
  suggestions?: DetectionCandidate[];
  /** Image areas whose text hasn't been read, shown so users know to check them. */
  imageRegions?: NormalizedRect[];
  onAdd: (rect: NormalizedRect) => void;
  onSelect: (id: string | null) => void;
  onDelete: (id: string) => void;
  /** Tapping a dashed suggestion on the page redacts it. */
  onAcceptSuggestion?: (c: DetectionCandidate) => void;
  /** Called once when a move or resize ends, with the new stored rect. */
  onUpdate: (id: string, rect: NormalizedRect) => void;
  /** A finding the user just jumped to: its outline or box pulses briefly. */
  highlightId?: string | null;
}

/** Drags smaller than this (in CSS pixels) count as a tap, not a box. */
const MIN_BOX_CSS_PX = 4;

/**
 * Transparent layer on top of a rendered page, where boxes are drawn.
 *
 * Why boxes use percentages: each box is positioned with CSS like
 * left: 12.5%; width: 30%. The browser scales it with the page, so zoom,
 * window resizing and phone rotation can never shift a box relative to the
 * text under it. Pixels are only computed at the moment of a pointer event.
 *
 * Pointer events cover mouse, touch and pen with one code path.
 * In draw mode we set `touch-action: pan-y`. On a touch screen that splits
 * one finger's gestures by direction: a swipe up or down scrolls the pages as
 * usual, and a drag that starts sideways (across a line of text) draws a box.
 * Once a drag has started sideways it can go down too, to cover a block.
 */
export function RedactionLayer({ page, boxes, selectedId, drawMode, suggestions = [], imageRegions = [], onAdd, onSelect, onDelete, onUpdate, onAcceptSuggestion, highlightId }: Props) {
  const layer = useRef<HTMLDivElement>(null);
  const start = useRef<Point | null>(null);
  const [draft, setDraft] = useState<NormalizedRect | null>(null);
  // Move/resize in progress: which box, which handle, where it started.
  const drag = useRef<{ id: string; handle: Handle; from: Point; rect: NormalizedRect; pointerId: number } | null>(null);
  const [dragRect, setDragRect] = useState<{ id: string; rect: NormalizedRect } | null>(null);
  function beginDrag(e: PointerEvent<HTMLElement>, id: string, handle: Handle, displayed: NormalizedRect) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* drag still works without capture */
    }
    drag.current = { id, handle, from: pointFrom(e), rect: displayed, pointerId: e.pointerId };
  }

  function moveDrag(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const p = pointFrom(e);
    setDragRect({ id: d.id, rect: adjustRect(d.rect, d.handle, p.x - d.from.x, p.y - d.from.y) });
  }

  function endDrag(e: PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    const p = pointFrom(e);
    const next = adjustRect(d.rect, d.handle, p.x - d.from.x, p.y - d.from.y);
    setDragRect(null);
    if (next.x !== d.rect.x || next.y !== d.rect.y || next.width !== d.rect.width || next.height !== d.rect.height) {
      onUpdate(d.id, clampRect(toUnrotatedRect(next, page.rotation)));
    }
  }

  /** Arrow keys move the selected box; with Shift they move it further; with Alt they resize it. */
  function keyAdjust(e: KeyboardEvent, id: string, displayed: NormalizedRect): boolean {
    const step = e.shiftKey ? 0.02 : 0.005;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const dxy = delta[e.key];
    if (!dxy) return false;
    const next = adjustRect(displayed, e.altKey ? 'se' : 'move', dxy[0], dxy[1]);
    onUpdate(id, clampRect(toUnrotatedRect(next, page.rotation)));
    return true;
  }

  function pointFrom(e: PointerEvent<HTMLElement>): Point {
    const p = clientToDisplayed(e.clientX, e.clientY, layer.current!.getBoundingClientRect());
    return { x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)) };
  }

  function handleDown(e: PointerEvent<HTMLDivElement>) {
    if (!drawMode || e.button !== 0 || e.target !== layer.current || gesture.pinching) return;
    e.preventDefault();
    // Keep receiving moves even if the finger/mouse leaves the page mid-drag.
    try {
      layer.current.setPointerCapture(e.pointerId);
    } catch {
      /* some synthetic or already-released pointers can't be captured; drawing still works */
    }
    start.current = pointFrom(e);
    setDraft(rectFromPoints(start.current, start.current));
  }

  function handleMove(e: PointerEvent<HTMLDivElement>) {
    if (!start.current) return;
    // A second finger came down: this is a pinch, not a box.
    if (gesture.pinching) return handleCancel();
    setDraft(rectFromPoints(start.current, pointFrom(e)));
  }

  function handleUp(e: PointerEvent<HTMLDivElement>) {
    if (!start.current) return;
    if (gesture.pinching) return handleCancel();
    const displayed = rectFromPoints(start.current, pointFrom(e));
    start.current = null;
    setDraft(null);
    const box = layer.current!.getBoundingClientRect();
    // Lets go of any selected box (a tap on the page does only that).
    onSelect(null);
    if (displayed.width * box.width < MIN_BOX_CSS_PX || displayed.height * box.height < MIN_BOX_CSS_PX) return;
    // Convert what the user saw into the stored, rotation-independent form.
    onAdd(clampRect(toUnrotatedRect(displayed, page.rotation)));
  }

  /** The browser took the gesture (a swipe up or down scrolls): drop the draft. */
  function handleCancel() {
    start.current = null;
    setDraft(null);
  }

  return (
    <div
      ref={layer}
      data-testid={`redaction-layer-${page.index + 1}`}
      className={['absolute inset-0 z-10 select-none', drawMode ? 'cursor-crosshair' : ''].join(' ')}
      style={{ touchAction: drawMode ? 'pan-y' : 'auto' }}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleCancel}
      onClick={(e) => {
        if (!drawMode && e.target === layer.current) onSelect(null);
      }}
    >
      {imageRegions.map((rect, i) => {
        const d = toDisplayedRect(rect, page.rotation);
        return (
          <div
            key={`img-${i}`}
            data-testid="image-region"
            className="pointer-events-none absolute border-2 border-dashed border-link"
            style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, width: `${d.width * 100}%`, height: `${d.height * 100}%` }}
          >
            <span className="absolute top-0 left-0 bg-link px-1 text-[11px] font-medium text-paper">Image: not checked</span>
          </div>
        );
      })}
      {suggestions.flatMap((c) =>
        c.rects.map((rect, i) => {
          const d = toDisplayedRect(rect, page.rotation);
          return (
            <button
              type="button"
              key={`${c.id}-${i}`}
              data-testid="suggestion-outline"
              data-candidate-id={c.id}
              title={`${CATEGORY_LABELS[c.category]}: tap to redact`}
              aria-label={`Redact suggested ${CATEGORY_LABELS[c.category]} on page ${page.index + 1}`}
              // Tapping a suggestion is the user's explicit choice to redact it.
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onAcceptSuggestion?.(c);
              }}
              className={[
                'absolute cursor-pointer border border-dashed border-hl-edge bg-hl/50 mix-blend-multiply hover:bg-black/70 hover:mix-blend-normal focus-visible:outline-2 focus-visible:outline-link',
                highlightId === c.id ? 'is-target' : '',
              ].join(' ')}
              style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, width: `${d.width * 100}%`, height: `${d.height * 100}%` }}
            />
          );
        }),
      )}
      {boxes.map((b, i) => {
        const stored = toDisplayedRect(b.rect, page.rotation);
        const d = dragRect?.id === b.id ? dragRect.rect : stored;
        const selected = b.id === selectedId;
        return (
          <div
            key={b.id}
            className={['absolute', b.detectionId && highlightId === b.detectionId ? 'is-target' : ''].join(' ')}
            data-detection-id={b.detectionId}
            style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, width: `${d.width * 100}%`, height: `${d.height * 100}%` }}
          >
            <button
              type="button"
              data-testid="redaction-box"
              data-box-id={b.id}
              data-rect={[b.rect.x, b.rect.y, b.rect.width, b.rect.height].map((n) => n.toFixed(5)).join(',')}
              aria-label={`Redaction box ${i + 1} on page ${page.index + 1}`}
              aria-pressed={selected}
              style={{ touchAction: selected ? 'none' : undefined }}
              onPointerDown={(e) => {
                e.stopPropagation();
                // A press selects (at once, as some phones drop the click of a quick
                // second tap); dragging an already-selected box moves it.
                if (selected) beginDrag(e, b.id, 'move', stored);
                else if (e.button === 0) onSelect(b.id);
              }}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={() => {
                drag.current = null;
                setDragRect(null);
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (!selected) onSelect(b.id);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Delete' || e.key === 'Backspace') {
                  e.preventDefault();
                  onDelete(b.id);
                } else if (keyAdjust(e, b.id, stored)) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }}
              className={[
                // ink-wipe: a new box is drawn like a marker stroke (feedback that it took).
                selected ? 'ink-wipe block h-full w-full cursor-move bg-black' : 'ink-wipe block h-full w-full cursor-pointer bg-black',
                'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-link',
                selected ? 'outline-2 outline-offset-1 outline-link' : '',
              ].join(' ')}
            />
            {selected &&
              (['nw', 'ne', 'sw', 'se'] as const).map((h) => (
                <span
                  key={h}
                  data-testid={`resize-${h}`}
                  aria-hidden
                  onPointerDown={(e) => beginDrag(e, b.id, h, stored)}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  style={{ touchAction: 'none' }}
                  className={[
                    'absolute size-4 rounded-full border-2 border-link bg-white',
                    h === 'nw' ? '-top-2 -left-2 cursor-nwse-resize' : '',
                    h === 'ne' ? '-top-2 -right-2 cursor-nesw-resize' : '',
                    h === 'sw' ? '-bottom-2 -left-2 cursor-nesw-resize' : '',
                    h === 'se' ? '-right-2 -bottom-2 cursor-nwse-resize' : '',
                  ].join(' ')}
                />
              ))}
            {selected && (
              <button
                type="button"
                aria-label={`Delete redaction box ${i + 1}`}
                data-testid="delete-box"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(b.id);
                }}
                className="absolute -top-10 right-0 flex size-8 items-center justify-center rounded-full bg-paper text-ink shadow ring-1 ring-rule-strong hover:text-error"
              >
                <Icon name="close" className="size-4" />
              </button>
            )}
          </div>
        );
      })}
      {draft && (() => {
        return (
          <div
            data-testid="draft-box"
            className="pointer-events-none absolute border-2 border-dashed border-link bg-black/50"
            style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, width: `${draft.width * 100}%`, height: `${draft.height * 100}%` }}
          />
        );
      })()}
    </div>
  );
}
