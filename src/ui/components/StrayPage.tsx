import type { ReactNode } from 'react';
import { LogoChip } from '../brand/Wordmark';
import { BRAND } from '../../brand';
import { PaperClip, Sheet, Stamp, Sticky, Tag } from '../home/caseKit';

/**
 * One sheet on the dark desk, for when there is nothing else to show: the
 * 404 page and the crash screen. Same paper, tape and stamps as the home page.
 */
export function StrayPage({ tag, title, stamp, art, action, note, children }: {
  tag: string;
  title: string;
  stamp: string;
  art: ReactNode;
  action: ReactNode;
  note: string;
  children: ReactNode;
}) {
  return (
    <div className="on-dark min-h-full bg-night bg-[radial-gradient(ellipse_at_top,#2f2925,transparent_60%)] text-chalk">
      <header className="mx-auto flex max-w-6xl items-center px-5 py-5 sm:px-8">
        <a href="/" aria-label={`${BRAND.name}, go to the start`} className="rounded-sm">
          <LogoChip />
        </a>
      </header>
      <main className="mx-auto max-w-4xl px-4 pt-8 pb-16 sm:px-8 sm:pt-14">
        <div className="relative">
          <PaperClip className="absolute -top-5 right-8 z-10 h-14 w-5" />
          <Sheet labelledBy="stray-title">
            <div className="grid items-center gap-8 md:grid-cols-[minmax(0,1fr)_260px]">
              <div>
                <Tag>{tag}</Tag>
                <h1 id="stray-title" className="mt-4 text-[34px] leading-[1.05] font-extrabold tracking-[-0.02em] sm:text-[48px]">
                  {title}
                </h1>
                <div className="mt-4 max-w-[46ch] space-y-3 text-[17px] leading-relaxed text-case-ink-2">{children}</div>
                <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-4">{action}</div>
              </div>
              <div className="relative mx-auto w-[200px] md:w-full">
                {art}
                <Stamp className="stamp-in absolute top-[42%] left-1/2 -ml-[92px] w-[184px] bg-cream text-center !opacity-100 !mix-blend-normal motion-reduce:-rotate-[10deg] text-[20px]">{stamp}</Stamp>
              </div>
            </div>
          </Sheet>
        </div>
        <Sticky className="mx-auto mt-8 w-fit max-w-[36ch] rotate-1">{note}</Sticky>
      </main>
    </div>
  );
}

/** The one big button, the same as "Choose file" on the home page. */
export const BIG_BUTTON =
  'inline-flex h-14 items-center rounded-lg bg-case-ink px-8 text-[19px] font-bold text-cream shadow-[0_4px_0_#000] hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-[0_1px_0_#000]';
