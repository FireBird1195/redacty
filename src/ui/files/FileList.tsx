import { useRef, type ReactNode } from 'react';
import { Icon } from '../Icon';
import { btn } from '../kit';
import { useBackToClose } from '../useBackToClose';
import { useFocusTrap } from '../useFocusTrap';

/** Phones: all the files with their full names, slid up from the strip. Back, the cross or a tap outside puts it away. */
export function FileList({ count, onAdd, onClose, children }: { count: number; onAdd: () => void; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const start = useRef<HTMLHeadingElement>(null);
  useFocusTrap(box, { onEscape: onClose, initial: start });
  useBackToClose(onClose);
  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-end ed:hidden">
      <div data-testid="files-backdrop" onClick={onClose} className="fade-in absolute inset-0 bg-night/60" />
      <section
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="files-title"
        data-testid="files-row"
        className="slide-up relative mx-auto flex max-h-[80dvh] w-full max-w-xl flex-col rounded-t-xl bg-paper pb-[env(safe-area-inset-bottom)] shadow-[0_-12px_32px_rgb(0_0_0/0.4)] short:max-h-[94dvh]"
      >
        <div className="flex h-14 shrink-0 items-center gap-1 pr-1.5 pl-4 short:h-12">
          <h2 ref={start} id="files-title" tabIndex={-1} className="mr-auto text-[17px] font-bold outline-none">
            {count} files
          </h2>
          <button type="button" onClick={onAdd} className={`${btn.quiet} h-11`}>
            <Icon name="plus" className="size-[18px]" />
            Add files
          </button>
          <button type="button" onClick={onClose} aria-label="Close files" className={`${btn.icon} size-11`}>
            <Icon name="close" className="size-5" />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
