import { useEffect, useRef, useState } from 'react';
import { toDisplayedRect } from '../../geometry/coords';
import { selectionRects, type SelectableWord } from '../../geometry/textSelect';
import type { PageInfo } from '../../types/pdf';
import type { NormalizedRect } from '../../types/redaction';
import { hintSeen, markHintSeen } from '../hintsSeen';
import { prefersStill, touchScreen } from '../motion';
import { captionTop, onScreen } from './hintPlace';
import { HintCaption, TextCursorIcon } from './hintParts';

/**
 * What to do now that Select is on: a text cursor drags across a real line of
 * the page and it goes black. The line is a ghost: nothing on the page
 * changes. The words stay until the first touch, click or key press, which
 * still does what it normally does. Once in a visit (hintsSeen.ts). With less
 * motion, only the words show.
 */
const CAPTIONS = {
  text: 'Drag across text to black it out',
  none: 'This page is a picture, with no text to select. Use Draw boxes instead.',
  // A finger on text scrolls the page, so there Select is for the boxes.
  touch: 'Tap a box to move or resize it. Use Draw boxes to cover something new.',
};

interface Props {
  page: PageInfo;
  loadWords: () => Promise<SelectableWord[]>;
}

export function SelectHint({ page, loadWords }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const pointer = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState<{ says: keyof typeof CAPTIONS; top: number; line: NormalizedRect | null } | null>(null);
  const [done, setDone] = useState(false);
  const line = show?.line;

  useEffect(() => {
    let live = true;
    const place = (words: SelectableWord[]) => {
      const sheet = root.current?.parentElement;
      if (!live || !sheet) return;
      const says = touchScreen() ? 'touch' : words.length ? 'text' : 'none';
      const hint = says === 'none' ? 'select-no-text' : 'select';
      if (hintSeen(hint)) return;
      markHintSeen(hint);
      const view = onScreen(sheet);
      const { clientWidth: W, clientHeight: H } = sheet;
      const at = says === 'text' ? demoLine(words, page, view.top / H, view.bottom / H, W / H) : null;
      // Low on the screen, like the drag hint, clear of most of the text; next to the line if the line is there.
      const low = view.top + (view.bottom - view.top) * 0.62;
      const inTheWay = at && (at.y + at.height) * H + 16 > low && at.y * H < low + 56;
      setShow({ says, line: prefersStill() ? null : at, top: inTheWay ? captionTop(view, at.y * H, (at.y + at.height) * H + 16) : low });
    };
    loadWords().then(place, () => place([]));
    return () => {
      live = false;
    };
  }, [loadWords, page]);

  // The first touch, click or key press ends it: the person has started.
  useEffect(() => {
    if (!show) return;
    const stop = () => setDone(true);
    window.addEventListener('pointerdown', stop, { capture: true });
    window.addEventListener('keydown', stop, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', stop, { capture: true });
      window.removeEventListener('keydown', stop, { capture: true });
    };
  }, [show]);

  useEffect(() => {
    const g = ghost.current;
    const p = pointer.current;
    if (!line || !g || !p) return;
    const box = { x: g.offsetLeft, y: g.offsetTop + g.offsetHeight / 2, w: g.offsetWidth };
    const to = (x: number, y = box.y) => `translate(${x}px, ${y}px)`;
    const ease = 'cubic-bezier(0.4, 0, 0.2, 1)';
    // One clock for both, so the marked words always end at the cursor.
    const timing: KeyframeAnimationOptions = { duration: 3400, fill: 'forwards' };
    const running = [
      p.animate(
        [
          { offset: 0, opacity: 0, transform: to(box.x + 30, box.y + 40), easing: ease },
          { offset: 0.14, opacity: 1, transform: to(box.x), easing: ease },
          { offset: 0.2, opacity: 1, transform: to(box.x), easing: ease },
          { offset: 0.52, opacity: 1, transform: to(box.x + box.w) },
          { offset: 0.88, opacity: 1, transform: to(box.x + box.w) },
          { offset: 1, opacity: 0, transform: to(box.x + box.w) },
        ],
        timing,
      ),
      g.animate(
        [
          { offset: 0, opacity: 1, clipPath: 'inset(0 100% 0 0)', background: 'rgb(0 0 0 / 0.35)' },
          { offset: 0.2, opacity: 1, clipPath: 'inset(0 100% 0 0)', background: 'rgb(0 0 0 / 0.35)', easing: ease },
          { offset: 0.52, opacity: 1, clipPath: 'inset(0)', background: 'rgb(0 0 0 / 0.35)' },
          { offset: 0.57, opacity: 1, clipPath: 'inset(0)', background: '#000' },
          { offset: 0.88, opacity: 1, clipPath: 'inset(0)', background: '#000' },
          { offset: 1, opacity: 0, clipPath: 'inset(0)', background: '#000' },
        ],
        timing,
      ),
    ];
    return () => running.forEach((a) => a.cancel());
  }, [line]);

  if (done) return null;
  return (
    <div ref={root} className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      {line && (
        <div aria-hidden>
          <div
            ref={ghost}
            data-testid="select-hint-line"
            className="absolute opacity-0"
            style={{ left: `${line.x * 100}%`, top: `${line.y * 100}%`, width: `${line.width * 100}%`, height: `${line.height * 100}%` }}
          />
          <div ref={pointer} className="absolute top-0 left-0 opacity-0">
            <TextCursorIcon />
          </div>
        </div>
      )}
      {/* The region is there before its words, so screen readers say them. */}
      <div role="status">
        {show && (
          <div data-hint={show.says === 'none' ? 'select-no-text' : 'select'} data-testid="select-hint">
            <HintCaption top={show.top}>{CAPTIONS[show.says]}</HintCaption>
          </div>
        )}
      </div>
    </div>
  );
}

/** The longest printed line in view, from its first word, as it is shown on screen. None if the text runs up or down the screen. */
function demoLine(words: SelectableWord[], page: PageInfo, top: number, bottom: number, aspect: number): NormalizedRect | null {
  let best: NormalizedRect | null = null;
  for (let i = 0; i < words.length; ) {
    let last = i;
    while (last + 1 < words.length && words[last + 1].line === words[i].line) last++;
    const r = toDisplayedRect(selectionRects(words, i, last)[0], page.rotation);
    i = last + 1;
    if (r.y < top || r.y + r.height > bottom || r.width * aspect < 2 * r.height) continue;
    if (!best || r.width > best.width) best = r;
  }
  return best;
}
