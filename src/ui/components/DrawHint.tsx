import { useEffect, useRef, useState } from 'react';
import { hintLearned } from '../drawHintSeen';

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
 * It shows for every file until the person has drawn a box or tapped a
 * suggestion themselves (drawHintSeen.ts, memory only, nothing stored).
 */

interface Props {
  /** The scan has finished, so any yellow suggestions are on the page. */
  scanDone: boolean;
}

/** Don't wait longer than this for the scan before starting. */
const MAX_WAIT_MS = 2500;

const TOUCH = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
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
  const [wanted] = useState(() => !hintLearned());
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
      // The part of the page that's on screen, in page coordinates.
      const sr = page.closest('[data-testid=page-scroller]')?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
      const vTop = Math.max(pb.top, sr.top) - pb.top;
      const vBot = Math.min(pb.bottom, sr.bottom) - pb.top;
      if (vBot - vTop < 120 || W < 120) return stop();
      const box = (e: Element) => {
        const b = e.getBoundingClientRect();
        return { x: b.left - pb.left, y: b.top - pb.top, w: b.width, h: b.height };
      };
      const outlines = [...page.querySelectorAll('[data-testid=suggestion-outline]')].map(box).filter((r) => r.y >= vTop && r.y + r.h <= vBot);
      const target = outlines[0];
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const run = (node: HTMLElement | null, frames: Keyframe[], opts: KeyframeAnimationOptions) => {
        if (!node || stopped) return Promise.resolve();
        const a = node.animate(frames, { fill: 'forwards', easing: 'cubic-bezier(0.4, 0, 0.2, 1)', ...opts });
        running.push(a);
        return a.finished.catch(() => undefined);
      };
      const at = (x: number, y: number, s = 1) => `translate(${x}px, ${y}px) scale(${s})`;
      // Captions stay in one place in the lower half: under the drag, or above
      // it near the bottom of the screen. The pointer reaches up to the yellow box.
      const captionAt = (top: number, bottom: number) => (bottom + 64 < vBot ? bottom + 16 : Math.max(vTop + 8, top - 56));

      // 1. Drag, in the lower half of what's on screen.
      const lineH = target ? Math.max(16, target.h) : 22;
      const sy = vTop + (vBot - vTop) * 0.62;
      const ey = sy + lineH;
      const sx = W * 0.1;
      const ex = W * 0.6;
      const dragCaption: Caption = { text: 'drag', top: captionAt(sy, ey + 28) };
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
    <div ref={root} aria-hidden data-testid="draw-hint" className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      <div ref={dragGhost} className="draw-hint-box absolute opacity-0" />
      <div ref={ripple} className="absolute top-0 left-0 size-14 rounded-full border-[3px] border-case-ink bg-case-ink/10 opacity-0" />
      <div ref={pointer} className="absolute top-0 left-0 opacity-0">
        {TOUCH ? <FingerIcon /> : <CursorIcon />}
      </div>
      {caption && (
        <p
          key={caption.text}
          style={{ top: caption.top }}
          className="fade-in absolute left-1/2 w-max max-w-[90%] -translate-x-1/2 rounded-full bg-case-ink px-4 py-2 text-center text-[14px] leading-snug font-semibold text-cream shadow-[0_6px_16px_rgb(0_0_0/0.3)]"
        >
          {CAPTIONS[caption.text]}
        </p>
      )}
    </div>
  );
}

/** The tip sits at the element's top-left corner, so translate() puts it on the point. */
function CursorIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-7 drop-shadow-[0_2px_3px_rgb(0_0_0/0.35)]">
      <path d="M2 2 L2 19 L7 14.5 L10.5 22 L13.5 20.6 L10 13.2 L16.5 13.2 Z" fill="#1d1a17" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

/** A pointing finger; its fingertip is at the element's top-left corner. */
function FingerIcon() {
  return (
    <svg viewBox="0 0 40 48" className="-mt-1 -ml-3 h-12 w-10 drop-shadow-[0_2px_3px_rgb(0_0_0/0.35)]">
      <path
        d="M10 26 V7 a3.5 3.5 0 0 1 7 0 V20 a3.5 3.5 0 0 1 7 0 V22 a3.5 3.5 0 0 1 7 0 V24 a3.5 3.5 0 0 1 7 0 V33 c0 7 -5 12 -12 12 h-3 c-5 0 -8 -2 -11 -6 L4 30 a3.5 3.5 0 0 1 6 -4 z"
        fill="#fff"
        stroke="#1d1a17"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
