import { useRef, useState, type PointerEvent } from 'react';
import { clampRect, clientToDisplayed, rectFromPoints, toDisplayedRect, toUnrotatedRect, type Point } from '../../geometry/coords';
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
 * In draw mode we set `touch-action: none`, which tells mobile browsers
 * "a finger drag here draws, it does not scroll the page".
 */
export function RedactionLayer({ page, boxes, selectedId, drawMode, suggestions = [], imageRegions = [], onAdd, onSelect, onDelete }: Props) {
  const layer = useRef<HTMLDivElement>(null);
  const start = useRef<Point | null>(null);
  const [draft, setDraft] = useState<NormalizedRect | null>(null);

  function pointFrom(e: PointerEvent): Point {
    const p = clientToDisplayed(e.clientX, e.clientY, layer.current!.getBoundingClientRect());
    return { x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)) };
  }

  function handleDown(e: PointerEvent<HTMLDivElement>) {
    if (!drawMode || e.button !== 0 || e.target !== layer.current) return;
    e.preventDefault();
    // Keep receiving moves even if the finger/mouse leaves the page mid-drag.
    try {
      layer.current.setPointerCapture(e.pointerId);
    } catch {
      /* some synthetic or already-released pointers can't be captured; drawing still works */
    }
    start.current = pointFrom(e);
    setDraft(rectFromPoints(start.current, start.current));
    onSelect(null);
  }

  function handleMove(e: PointerEvent<HTMLDivElement>) {
    if (!start.current) return;
    setDraft(rectFromPoints(start.current, pointFrom(e)));
  }

  function handleUp(e: PointerEvent<HTMLDivElement>) {
    if (!start.current) return;
    const displayed = rectFromPoints(start.current, pointFrom(e));
    start.current = null;
    setDraft(null);
    const box = layer.current!.getBoundingClientRect();
    if (displayed.width * box.width < MIN_BOX_CSS_PX || displayed.height * box.height < MIN_BOX_CSS_PX) return;
    // Convert what the user saw into the stored, rotation-independent form.
    onAdd(clampRect(toUnrotatedRect(displayed, page.rotation)));
  }

  function handleCancel() {
    start.current = null;
    setDraft(null);
  }

  return (
    <div
      ref={layer}
      data-testid={`redaction-layer-${page.index + 1}`}
      className={['absolute inset-0 z-10 select-none', drawMode ? 'cursor-crosshair' : ''].join(' ')}
      style={{ touchAction: drawMode ? 'none' : 'auto' }}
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
            className="pointer-events-none absolute border-2 border-dashed border-sky-500/70"
            style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, width: `${d.width * 100}%`, height: `${d.height * 100}%` }}
          >
            <span className="absolute top-0 left-0 bg-sky-600 px-1 text-[10px] font-medium text-white">Image: not checked</span>
          </div>
        );
      })}
      {suggestions.flatMap((c) =>
        c.rects.map((rect, i) => {
          const d = toDisplayedRect(rect, page.rotation);
          return (
            <div
              key={`${c.id}-${i}`}
              data-testid="suggestion-outline"
              title={`Suggested: ${CATEGORY_LABELS[c.category]}`}
              className="pointer-events-none absolute rounded-sm border-2 border-dashed border-amber-500 bg-amber-300/25"
              style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, width: `${d.width * 100}%`, height: `${d.height * 100}%` }}
            />
          );
        }),
      )}
      {boxes.map((b, i) => {
        const d = toDisplayedRect(b.rect, page.rotation);
        const selected = b.id === selectedId;
        return (
          <div
            key={b.id}
            className="absolute"
            style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, width: `${d.width * 100}%`, height: `${d.height * 100}%` }}
          >
            <button
              type="button"
              data-testid="redaction-box"
              data-rect={[b.rect.x, b.rect.y, b.rect.width, b.rect.height].map((n) => n.toFixed(5)).join(',')}
              aria-label={`Redaction box ${i + 1} on page ${page.index + 1}`}
              aria-pressed={selected}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(selected ? null : b.id);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Delete' || e.key === 'Backspace') {
                  e.preventDefault();
                  onDelete(b.id);
                }
              }}
              className={[
                'block h-full w-full cursor-pointer bg-black focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-500',
                selected ? 'outline-2 outline-offset-1 outline-sky-500' : '',
              ].join(' ')}
            />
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
                className="absolute -top-4 -right-4 flex size-8 items-center justify-center rounded-full bg-white text-lg leading-none shadow ring-1 ring-stone-300 hover:bg-red-50 hover:text-red-700"
              >
                ×
              </button>
            )}
          </div>
        );
      })}
      {draft && (() => {
        return (
          <div
            data-testid="draft-box"
            className="pointer-events-none absolute border-2 border-dashed border-sky-500 bg-black/50"
            style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, width: `${draft.width * 100}%`, height: `${draft.height * 100}%` }}
          />
        );
      })()}
    </div>
  );
}
