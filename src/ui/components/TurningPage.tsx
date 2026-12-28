import { useLayoutEffect, useRef, type ReactNode } from 'react';
import type { Rotation } from '../../types/pdf';
import { prefersStill } from '../motion';

const TURN_MS = 240;

/**
 * The sheet of paper a page is on. When the page is turned, the sheet is seen
 * turning, so it's clear which way it went and where the boxes on it are now.
 *
 * The new layout is in place at once. The sheet then starts from exactly how
 * it looked before (turned back, at its old size, top edge in the same place)
 * and lets go of that.
 */
export function TurningPage({ rotation, width, height, sideways, children }: { rotation: Rotation; width: number; height: number; /** How wide it is when turned on its side. */ sideways: number; children: ReactNode }) {
  const sheet = useRef<HTMLDivElement>(null);
  const last = useRef(rotation);
  useLayoutEffect(() => {
    const turned = (rotation - last.current + 360) % 360;
    last.current = rotation;
    const el = sheet.current;
    if (!el || (turned !== 90 && turned !== 270) || prefersStill()) return;
    // What is now its height was its width.
    const scale = sideways / height;
    const lift = (width * scale - height) / 2;
    const back = turned === 90 ? -90 : 90;
    // Not while it moves: a box drawn on a turning page would land somewhere else.
    el.style.pointerEvents = 'none';
    const turn = el.animate([{ transform: `translateY(${lift}px) rotate(${back}deg) scale(${scale})` }, { transform: 'none' }], {
      duration: TURN_MS,
      easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)',
    });
    const land = () => (el.style.pointerEvents = '');
    turn.finished.then(land, land);
    // Only a turn plays this. A new zoom or window size doesn't.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rotation]);
  return (
    <div ref={sheet} className="relative shadow-[0_2px_4px_rgb(0_0_0/0.3),0_14px_32px_rgb(0_0_0/0.4)]">
      {children}
    </div>
  );
}
