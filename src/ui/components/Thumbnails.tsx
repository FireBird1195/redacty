import { useRef } from 'react';
import { displayedSizePt } from '../../geometry/viewport';
import { toDisplayedRect } from '../../geometry/coords';
import type { PDFDocumentProxy } from '../../pdf/pdfjs';
import type { PageInfo } from '../../types/pdf';
import type { RedactionRect } from '../../types/redaction';
import { PageView } from './PageView';

const THUMB_WIDTH = 96;

interface Props {
  proxy: PDFDocumentProxy;
  pages: PageInfo[];
  boxes: RedactionRect[];
  removed: (page: number) => boolean;
  current: number;
  onGo: (page: number) => void;
  /** Inside another list that scrolls (the previews panel), so no scrolling of its own. */
  inline?: boolean;
}

/**
 * A list of small page previews for quick jumping. Boxes are drawn on top so
 * you can see at a glance which pages are done; removed pages are faded.
 * Thumbnails render lazily like full pages, so 100 pages stay cheap.
 */
export function Thumbnails({ proxy, pages, boxes, removed, current, onGo, inline = false }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  return (
    <div ref={root} className={inline ? 'relative py-1' : 'relative h-full overflow-y-auto p-3'} data-testid="thumbnails">
      <ol className="flex flex-col items-center gap-3">
        {pages.map((page) => {
          const size = displayedSizePt(page);
          const scale = THUMB_WIDTH / size.width;
          const isRemoved = removed(page.index);
          const count = boxes.filter((b) => b.page === page.index).length;
          return (
            <li key={page.index}>
              <button
                type="button"
                onClick={() => onGo(page.index)}
                aria-label={`Go to page ${page.index + 1}${isRemoved ? ' (removed)' : ''}${count ? `, ${count} ${count === 1 ? 'box' : 'boxes'}` : ''}`}
                aria-current={current === page.index ? 'page' : undefined}
                className={[
                  'block rounded-[var(--radius-ctl)] p-1.5 text-center text-xs',
                  current === page.index ? 'ring-2 ring-ink' : 'hover:bg-shade',
                ].join(' ')}
              >
                <div className={['bg-paper ring-1 ring-rule', isRemoved ? 'opacity-30' : ''].join(' ')}>
                  <PageView
                    proxy={proxy}
                    page={page}
                    cssWidth={size.width * scale}
                    cssHeight={size.height * scale}
                    scale={scale}
                    scrollRoot={inline ? screen : root}
                    thumbnail
                  >
                    {boxes
                      .filter((b) => b.page === page.index)
                      .map((b) => {
                        const d = toDisplayedRect(b.rect, page.rotation);
                        return (
                          <span
                            key={b.id}
                            className="absolute bg-black"
                            style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, width: `${d.width * 100}%`, height: `${d.height * 100}%` }}
                          />
                        );
                      })}
                  </PageView>
                </div>
                <span className={['mt-1 block', current === page.index ? 'font-semibold text-ink' : 'text-ink-2'].join(' ')}>
                  {page.index + 1}
                  {isRemoved ? ' · removed' : ''}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
