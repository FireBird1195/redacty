import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { Batch } from '../../batch/Batch';
import { shownPages } from '../../batch/same';
import type { BatchFile } from '../../batch/types';
import { displayedSizePt } from '../../geometry/viewport';
import { canRedo, canUndo } from '../../state/redactionReducer';
import { ToolBar, TopBar, ZoomChip, type Idle } from '../components/EditorBars';
import { photoAcross, SIDE_PADDING, STAND_IN, standInWidths } from '../components/pageRoom';
import { FOLDED, PanelBar } from '../components/PanelBar';
import { BlankPage } from './FilePreviews';
import { Opening } from './Opening';

interface Props {
  batch: Batch;
  file: BatchFile;
  /** Which side its page comes in from. 1: the right, -1: the left. */
  from: number;
  filesOpen: boolean;
  reviewOpen: boolean;
  onReviewOpen: (open: boolean) => void;
  arrows: ReactNode;
  layouts: ReactNode;
  /** Phones, with one file: keeps the place of the button that adds more. */
  onAdd?: () => void;
  onPrivacy: () => void;
  onClose: () => void;
}

/**
 * What stands in for the editor while a file opens, or when it can't. The bars
 * and the Review column are the editor's own, and the page is as big as it will
 * be, so nothing moves when the editor takes over. A locked file can't be
 * drawn, so a made-up page is blurred in its place.
 */
export function Placeholder({ batch, file, from, filesOpen, reviewOpen, onReviewOpen, arrows, layouts, onAdd, onPrivacy, onClose }: Props) {
  // A file that opens in a blink shouldn't flash a message.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), 250);
    return () => window.clearTimeout(t);
  }, []);
  const opening = !file.problem;
  const idle: Idle = opening && !slow ? 'opening' : 'off';

  // Opened before: at the page and zoom it was left at.
  const view = batch.viewOf(file.id);
  const pages = shownPages(file);
  const page = pages[view.page];
  const size = page && displayedSizePt(page);
  const { preview, redactions, reading } = file;
  const aspect = size ? size.width / size.height : (preview?.aspect ?? 0.707);
  const picture = preview && view.page === 0 && (!page || page.rotation === preview.rotation) ? preview : undefined;
  const boxes = redactions.present.boxes;
  const left = reading.scan.status === 'done' ? batch.pending(file).length : 0;
  const done = reading.scan.status === 'done' && left === 0 && batch.suggestions(file).list.length > 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col max-ed:contents">
      <TopBar
        idle={idle}
        name={file.name}
        filesOpen={filesOpen}
        arrows={arrows}
        page={view.page}
        pageCount={file.info?.pageCount}
        canUndo={canUndo(redactions)}
        canRedo={canRedo(redactions)}
        onPrivacy={onPrivacy}
        onAdd={onAdd}
        review={{ open: false, left, done, onPress: () => {} }}
        boxCount={boxes.length}
        onClose={onClose}
      />
      <ToolBar
        idle={idle}
        drawMode
        page={view.page}
        canRemove={pages.length > 1}
        pageHasBoxes={boxes.some((b) => b.page === view.page)}
        boxCount={boxes.length}
        canUndo={canUndo(redactions)}
        canRedo={canRedo(redactions)}
        zoom={view.zoom}
        layouts={layouts}
      />
      <div className="relative flex min-h-0 flex-1">
        <ZoomChip idle={idle} zoom={view.zoom} />
        <div className="@container relative min-h-0 min-w-0 flex-1 overflow-hidden bg-desk [scrollbar-gutter:stable]">
          <div className="flex w-max min-w-full flex-col items-center py-6" style={{ paddingInline: SIDE_PADDING }}>
            <div aria-hidden className={from ? 'arrive' : ''} style={{ '--from': from } as CSSProperties}>
              <p className={`mb-1.5 font-mono text-[12px] tracking-[0.14em] text-chalk-dim uppercase ${opening ? '' : 'invisible'}`}>
                Page {view.page + 1}
                {pages.length > 1 && <span className="ed:hidden"> of {pages.length}</span>}
              </p>
              <div
                data-testid="page-stand-in"
                className={`relative overflow-hidden bg-white shadow-[0_14px_32px_rgb(0_0_0/0.4)] ${STAND_IN} ${opening ? '' : 'blur-md'}`}
                style={{ ...standInWidths(aspect, view.zoom, photoAcross(file.pixels, page?.rotation ?? preview?.rotation ?? 0)), aspectRatio: aspect }}
              >
                {picture ? <img src={picture.url} alt="" className="size-full" /> : !preview && <BlankPage big />}
              </div>
            </div>
          </div>
          {opening && slow && !preview && (
            <div className="fade-in absolute inset-x-4 top-[18%] mx-auto max-w-xl bg-cream px-6 py-8 text-case-ink shadow-[0_20px_40px_rgb(0_0_0/0.35)] sm:px-10">
              <Opening fileName={file.name} />
            </div>
          )}
        </div>
        <aside aria-label="Suggested redactions" className={`hidden shrink-0 flex-col border-l border-rule bg-paper ed:flex ${reviewOpen ? 'ed:w-[380px]' : FOLDED}`}>
          <PanelBar side="right" name="Review" open={reviewOpen} onToggle={() => onReviewOpen(!reviewOpen)} controls="review-list" left={left} done={done} />
          <div id="review-list" className={reviewOpen ? '' : 'hidden'}>
            {idle === 'off' && <p className="px-4 text-sm text-ink-2">Suggestions show here once the file is open.</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
