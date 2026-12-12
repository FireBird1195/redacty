import { useEffect, useRef, useState } from 'react';

/**
 * A short demo over the first page, played once when a file opens, for the
 * two ways to hide something that people didn't find on their own:
 *   1. tap (or click) a yellow suggestion, and it turns black;
 *   2. drag across the page to draw a box.
 * A pointer (a finger on touch screens) acts both out on ghost shapes, with a
 * caption for each. Nothing on the page changes. It stops at the first touch,
 * click or key press, and for people who ask for less motion it shows the
 * two captions without the movement.
 *
 * It plays once per visit (a flag in memory, nothing stored), so a second
 * file doesn't replay it.
 */
let playedThisVisit = false;

interface Props {
  /** Start once suggestions are on the page (or the scan has finished without any). */
  ready: boolean;
}

const TOUCH = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
const CAPTIONS = {
  tap: TOUCH ? 'Tap a yellow box to black it out' : 'Click a yellow box to black it out',
  drag: TOUCH ? 'Or drag sideways across anything to cover it' : 'Or drag across anything to cover it',
};

export function DrawHint({ ready }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const pointer = useRef<HTMLDivElement>(null);
  const tapGhost = useRef<HTMLDivElement>(null);
  const dragGhost = useRef<HTMLDivElement>(null);
  // Decided when the file opens: a later file in the same visit skips it.
  const [mine] = useState(() => !playedThisVisit);
  const [done, setDone] = useState(false);
  // The caption sits just under what the pointer is doing.
  const [caption, setCaption] = useState<{ text: 'tap' | 'drag'; top: number } | null>(null);
  const playing = mine && ready && !done;

  useEffect(() => {
    if (!playing) return;
    playedThisVisit = true;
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
    // Any touch, click or key press ends it: the person has started.
    window.addEventListener('pointerdown', stop, { capture: true });
    window.addEventListener('keydown', stop, { capture: true });
    window.addEventListener('wheel', stop, { capture: true, passive: true });

    const W = page.clientWidth;
    const H = page.clientHeight;
    const target = page.querySelector<HTMLElement>('[data-testid=suggestion-outline]');
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const play = async () => {
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const run = (node: HTMLElement | null, frames: Keyframe[], opts: KeyframeAnimationOptions) => {
        if (!node || stopped) return Promise.resolve();
        const a = node.animate(frames, { fill: 'forwards', easing: 'cubic-bezier(0.4, 0, 0.2, 1)', ...opts });
        running.push(a);
        return a.finished.catch(() => undefined);
      };
      const at = (x: number, y: number, s = 1) => `translate(${x}px, ${y}px) scale(${s})`;

      if (reduced) {
        if (target) setCaption({ text: 'tap', top: 12 });
        await wait(target ? 2600 : 0);
        if (stopped) return;
        setCaption({ text: 'drag', top: 12 });
        await wait(2600);
        stop();
        return;
      }

      // The pointer comes in from the right.
      let x = W * 0.82;
      let y = H * 0.3;
      await run(pointer.current, [{ opacity: 0, transform: at(x + 30, y) }, { opacity: 1, transform: at(x, y) }], { duration: 300 });

      // 1. Tap a yellow suggestion: it turns black.
      const pb = page.getBoundingClientRect();
      const box = (e: Element) => {
        const b = e.getBoundingClientRect();
        return { x: b.left - pb.left, y: b.top - pb.top, w: b.width, h: b.height };
      };
      if (target) {
        const r = box(target);
        setCaption({ text: 'tap', top: r.y + r.h + 44 });
        const g = tapGhost.current!;
        g.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
        const tx = r.x + r.w * 0.55;
        const ty = r.y + r.h * 0.6;
        await run(pointer.current, [{ transform: at(x, y) }, { transform: at(tx, ty) }], { duration: 750 });
        await run(pointer.current, [{ transform: at(tx, ty) }, { transform: at(tx, ty, 0.82) }, { transform: at(tx, ty) }], { duration: 260 });
        await run(g, [{ opacity: 1, transform: 'scaleX(0)' }, { opacity: 1, transform: 'scaleX(1)' }], { duration: 260 });
        await wait(900);
        await run(g, [{ opacity: 1 }, { opacity: 0 }], { duration: 250 });
        x = tx;
        y = ty;
      }

      // 2. Drag across the page: a box grows over the line under the last
      // suggestion, then turns black.
      const outlines = [...page.querySelectorAll('[data-testid=suggestion-outline]')].map(box);
      const last = outlines.sort((a, b) => b.y + b.h - (a.y + a.h))[0];
      const lineH = last ? last.h : Math.max(18, H * 0.03);
      const sx = W * 0.07;
      const sy = last ? Math.min(H - lineH * 3, last.y + last.h + lineH * 0.15) : H * 0.3;
      const ex = W * 0.58;
      const ey = sy + lineH;
      setCaption({ text: 'drag', top: ey + 44 });
      const d = dragGhost.current!;
      d.style.cssText = `left:${sx}px;top:${sy}px;width:${ex - sx}px;height:${ey - sy}px`;
      await run(pointer.current, [{ transform: at(x, y) }, { transform: at(sx, sy) }], { duration: 700 });
      await run(pointer.current, [{ transform: at(sx, sy) }, { transform: at(sx, sy, 0.85) }], { duration: 160 });
      await Promise.all([
        run(pointer.current, [{ transform: at(sx, sy, 0.85) }, { transform: at(ex, ey, 0.85) }], { duration: 950 }),
        run(d, [{ opacity: 1, clipPath: 'inset(0 100% 100% 0)' }, { opacity: 1, clipPath: 'inset(0 0 0 0)' }], { duration: 950 }),
      ]);
      await run(pointer.current, [{ transform: at(ex, ey, 0.85) }, { transform: at(ex, ey) }], { duration: 150 });
      d.classList.add('is-filled');
      await wait(1100);
      await Promise.all([
        run(d, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 }),
        run(pointer.current, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 }),
      ]);
      stop();
    };
    void play();

    return () => {
      stopped = true;
      running.forEach((a) => a.cancel());
      window.removeEventListener('pointerdown', stop, { capture: true });
      window.removeEventListener('keydown', stop, { capture: true });
      window.removeEventListener('wheel', stop, { capture: true });
    };
  }, [playing]);

  if (!playing) return null;
  return (
    <div ref={root} aria-hidden data-testid="draw-hint" className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      <div ref={tapGhost} className="absolute origin-left bg-black opacity-0" />
      <div ref={dragGhost} className="draw-hint-box absolute opacity-0" />
      <div ref={pointer} className="absolute top-0 left-0 opacity-0">
        {TOUCH ? <FingerIcon /> : <CursorIcon />}
      </div>
      {caption && (
        <p key={caption.text} style={{ top: caption.top }} className="fade-in absolute left-1/2 w-max max-w-[90%] -translate-x-1/2 rounded-full bg-case-ink px-4 py-2 text-center text-[14px] leading-snug font-semibold text-cream shadow-[0_6px_16px_rgb(0_0_0/0.3)]">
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
