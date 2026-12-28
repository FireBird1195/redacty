import { useRef, type ReactNode } from 'react';
import { displayedSizePt } from '../../geometry/viewport';
import { toDisplayedRect } from '../../geometry/coords';
import type { PDFDocumentProxy } from '../../pdf/pdfjs';
import type { PageInfo } from '../../types/pdf';
import type { RedactionRect } from '../../types/redaction';
import { PageView } from './PageView';

const THUMB_WIDTH = 96;

interface ListProps {
  boxes: RedactionRect[];
  removed: (page: number) => boolean;
  current: number;
  onGo: (page: number) => void;
}

interface Props extends ListProps {
  proxy: PDFDocumentProxy;
  pages: PageInfo[];
}

/** What a page's button is called. */
function label(page: number, { boxes, removed }: ListProps) {
  const count = boxes.filter((b) => b.page === page).length;
  return `Go to page ${page + 1}${removed(page) ? ' (removed)' : ''}${count ? `, ${count} ${count === 1 ? 'box' : 'boxes'}` : ''}`;
}

/** The first page: the file's own picture, over its name. The rest are listed under it. */
export function CoverPage({ children, ...list }: ListProps & { children: ReactNode }) {
  const isRemoved = list.removed(0);
  return (
    <button
      type="button"
      onClick={() => list.onGo(0)}
      aria-label={label(0, list)}
      aria-current={list.current === 0 ? 'page' : undefined}
      className={`relative block w-full ${list.current === 0 ? 'outline-2 outline-offset-2 outline-ink' : ''}`}
    >
      <span className={`block ${isRemoved ? 'opacity-30' : ''}`}>{children}</span>
      {isRemoved && <span className="absolute inset-x-0 bottom-1 text-center text-xs font-semibold text-case-ink">removed</span>}
    </button>
  );
}

/**
 * A list of small page previews for quick jumping. Boxes are drawn on top so
 * you can see at a glance which pages are done; removed pages are faded.
 * Thumbnails render lazily like full pages, so 100 pages stay cheap.
 */
export function Thumbnails({ proxy, pages, ...list }: Props) {
  const { boxes, removed, current, onGo } = list;
  // Never filled in: the files panel does the scrolling, so what is near is measured against the window.
  const screen = useRef<HTMLDivElement>(null);
  return (
    <div className="relative py-1" data-testid="thumbnails">
      <ol className="flex flex-col items-center gap-3">
        {pages.map((page) => {
          const size = displayedSizePt(page);
          const scale = THUMB_WIDTH / size.width;
          const isRemoved = removed(page.index);
          return (
            <li key={page.index}>
              <button
                type="button"
                onClick={() => onGo(page.index)}
                aria-label={label(page.index, list)}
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
                    scrollRoot={screen}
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
