import { useEffect, useRef, useState } from 'react';
import { hintSeen, markHintSeen } from '../hintsSeen';
import { prefersStill, touchScreen } from '../motion';
import { captionTop, onScreen } from './hintPlace';
import { CursorIcon, FingerIcon, HintCaption } from './hintParts';

/**
 * A short how-to over the first page when a file opens, for the two ways to
 * hide something that people didn't find on their own:
 *   1. drag across the page to draw a box (shown in the lower half of the
 *      screen, where the thumb is);
 *   2. tap (or click) a yellow suggestion: the pointer goes to one and taps.
 * The shapes are ghosts: nothing on the page changes. The first touch, click
 * or key press ends it, and still does what it normally does. For people who
 * ask for less motion, only the captions show.
 *
 * It plays once in a visit, whatever happens next (hintsSeen.ts), and not at
 * all for someone who has already drawn a box or tapped a suggestion.
 */

interface Props {
  /** The scan has finished, so any yellow suggestions are on the page. */
  scanDone: boolean;
}

/** Don't wait longer than this for the scan before starting. */
const MAX_WAIT_MS = 2500;

const TOUCH = touchScreen();
const CAPTIONS = {
  drag: TOUCH ? 'Drag sideways across anything to cover it' : 'Drag across anything to cover it',
  tap: TOUCH ? 'Or tap a yellow box to black it out' : 'Or click a yellow box to black it out',
};

type Caption = { text: keyof typeof CAPTIONS; top: number };

export function DrawHint({ scanDone }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const pointer = useRef<HTMLDivElement>(null);
  const ripple = useRef<HTMLDivElement>(null);
  const dragGhost = useRef<HTMLDivElement>(null);
  // Decided when the file opens.
  const [wanted] = useState(() => !hintSeen('draw'));
  const [waited, setWaited] = useState(false);
  const [done, setDone] = useState(false);
  const [caption, setCaption] = useState<Caption | null>(null);
  const playing = wanted && (scanDone || waited) && !done;

  useEffect(() => {
    if (!wanted) return;
    const t = window.setTimeout(() => setWaited(true), MAX_WAIT_MS);
    return () => window.clearTimeout(t);
  }, [wanted]);

  useEffect(() => {
    if (!playing) return;
    const el = root.current;
    const page = el?.parentElement;
    if (!el || !page) return;
    let stopped = false;
    const running: Animation[] = [];
    const stop = () => {
      if (stopped) return;
      stopped = true;
      running.forEach((a) => a.cancel());
      setDone(true);
    };
    // A touch, click or key press ends it: the person has started.
    window.addEventListener('pointerdown', stop, { capture: true });
    window.addEventListener('keydown', stop, { capture: true });

    const play = async () => {
      // Let the page lay out first (its size depends on the first render).
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (stopped) return;
      const W = page.clientWidth;
      const pb = page.getBoundingClientRect();
      const { top: vTop, bottom: vBot } = onScreen(page);
      if (vBot - vTop < 120 || W < 120) return stop();
      markHintSeen('draw');
      const box = (e: Element) => {
        const b = e.getBoundingClientRect();
        return { x: b.left - pb.left, y: b.top - pb.top, w: b.width, h: b.height };
      };
      const outlines = [...page.querySelectorAll('[data-testid=suggestion-outline]')].map(box).filter((r) => r.y >= vTop && r.y + r.h <= vBot);
      const target = outlines[0];
      const reduced = prefersStill();
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const run = (node: HTMLElement | null, frames: Keyframe[], opts: KeyframeAnimationOptions) => {
        if (!node || stopped) return Promise.resolve();
        const a = node.animate(frames, { fill: 'forwards', easing: 'cubic-bezier(0.4, 0, 0.2, 1)', ...opts });
        running.push(a);
        return a.finished.catch(() => undefined);
      };
      const at = (x: number, y: number, s = 1) => `translate(${x}px, ${y}px) scale(${s})`;
      // 1. Drag, in the lower half of what's on screen.
      const lineH = target ? Math.max(16, target.h) : 22;
      const sy = vTop + (vBot - vTop) * 0.62;
      const ey = sy + lineH;
      const sx = W * 0.1;
      const ex = W * 0.6;
      // It stays in one place; the pointer reaches up to the yellow box.
      const dragCaption: Caption = { text: 'drag', top: captionTop({ top: vTop, bottom: vBot }, sy, ey + 28) };
      const d = dragGhost.current!;
      d.style.cssText = `left:${sx}px;top:${sy}px;width:${ex - sx}px;height:${ey - sy}px`;

      if (reduced) {
        setCaption(dragCaption);
        await wait(3000);
        if (stopped) return;
        if (target) {
          setCaption({ text: 'tap', top: dragCaption.top });
          await wait(3000);
        }
        return stop();
      }

      setCaption(dragCaption);
      await run(pointer.current, [{ opacity: 0, transform: at(sx + 40, sy + 30) }, { opacity: 1, transform: at(sx, sy) }], { duration: 350 });
      await run(pointer.current, [{ transform: at(sx, sy) }, { transform: at(sx, sy, 0.85) }], { duration: 160 });
      await Promise.all([
        run(pointer.current, [{ transform: at(sx, sy, 0.85) }, { transform: at(ex, ey, 0.85) }], { duration: 1000 }),
        run(d, [{ opacity: 1, clipPath: 'inset(0 100% 100% 0)' }, { opacity: 1, clipPath: 'inset(0 0 0 0)' }], { duration: 1000 }),
      ]);
      await run(pointer.current, [{ transform: at(ex, ey, 0.85) }, { transform: at(ex, ey) }], { duration: 150 });
      d.classList.add('is-filled');
      await wait(1000);
      await run(d, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 });
      if (stopped) return;

      // 2. Point at a yellow suggestion and tap it (twice, like a click).
      if (target) {
        setCaption({ text: 'tap', top: dragCaption.top });
        const tx = target.x + Math.min(target.w * 0.5, 40);
        const ty = target.y + target.h * 0.55;
        await run(pointer.current, [{ transform: at(ex, ey) }, { transform: at(tx, ty) }], { duration: 750 });
        for (let i = 0; i < 2 && !stopped; i++) {
          await Promise.all([
            run(pointer.current, [{ transform: at(tx, ty) }, { transform: at(tx, ty, 0.8) }, { transform: at(tx, ty) }], { duration: 320 }),
            run(
              ripple.current,
              [
                { opacity: 1, transform: `translate(${tx}px, ${ty}px) translate(-50%, -50%) scale(0.2)` },
                { opacity: 0, transform: `translate(${tx}px, ${ty}px) translate(-50%, -50%) scale(1.4)` },
              ],
              { duration: 520, easing: 'ease-out' },
            ),
          ]);
          await wait(260);
        }
        await wait(900);
      }
      await run(pointer.current, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 });
      stop();
    };
    void play();

    return () => {
      stopped = true;
      running.forEach((a) => a.cancel());
      window.removeEventListener('pointerdown', stop, { capture: true });
      window.removeEventListener('keydown', stop, { capture: true });
    };
  }, [playing]);

  if (!playing) return null;
  return (
    <div ref={root} aria-hidden data-hint="draw" data-testid="draw-hint" className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      <div ref={dragGhost} className="draw-hint-box absolute opacity-0" />
      <div ref={ripple} className="absolute top-0 left-0 size-14 rounded-full border-[3px] border-case-ink bg-case-ink/10 opacity-0" />
      <div ref={pointer} className="absolute top-0 left-0 opacity-0">
        {TOUCH ? <FingerIcon /> : <CursorIcon />}
      </div>
      {caption && (
        <HintCaption key={caption.text} top={caption.top}>
          {CAPTIONS[caption.text]}
        </HintCaption>
      )}
    </div>
  );
}
