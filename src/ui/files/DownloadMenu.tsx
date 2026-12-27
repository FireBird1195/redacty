import { useEffect, useRef, useState } from 'react';
import { canSaveToFolder, estimateBytes, sizeLabel, wayFor, whatIsReady } from '../../batch/downloads';
import type { BatchFile } from '../../batch/types';
import { Icon, type IconName } from '../Icon';
import { btn } from '../kit';

interface Props {
  files: BatchFile[];
  /** The name this file would get. */
  thisName: string;
  onThis: () => void;
  onAll: () => void;
  onFolder: () => void;
  /** With two or more photos: put them in one PDF. */
  photos: number;
  onCombine: () => void;
}

/** With several files, Download asks which: the one on screen, or all of them. */
export function DownloadMenu({ files, thisName, onThis, onAll, onFolder, photos, onCombine }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (!open) return;
    const items = [...root.current!.querySelectorAll<HTMLElement>('[role=menuitem]')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      items[(to + items.length) % items.length].focus();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    }
  }

  const ready = whatIsReady(files).files;
  const bytes = estimateBytes(ready, 'balanced');
  const zip = wayFor(ready.length, bytes) === 'zip';
  const item = (icon: IconName, title: string, line: string, act: () => void) => (
    <button
      type="button"
      role="menuitem"
      onClick={() => {
        setOpen(false);
        act();
      }}
      className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-[#eee6d4] focus-visible:bg-[#eee6d4] focus-visible:outline-none"
    >
      <Icon name={icon} className="mt-0.5 size-5 shrink-0" />
      <span className="min-w-0">
        <span className="block font-semibold">{title}</span>
        <span className="block text-[13px] text-case-ink-2">{line}</span>
      </span>
    </button>
  );

  return (
    <div ref={root} className="relative shrink-0" onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="download-menu"
        onClick={() => setOpen((o) => !o)}
        className={`${btn.gold} max-ed:h-10 max-ed:px-2.5 max-ed:shadow-none`}
      >
        <Icon name="download" className="size-[18px]" />
        <span className="max-ed:sr-only">Download</span>
        <Icon name="chevronDown" className="size-4" />
      </button>
      {open && (
        <div role="menu" aria-label="Download" className="sheet-in absolute top-full right-0 z-40 mt-2 w-[min(320px,calc(100vw-24px))] divide-y divide-[#ddd3be] border-t-[5px] border-gold bg-cream py-1 text-case-ink shadow-[0_16px_44px_rgb(0_0_0/0.45)]">
          {item('file', 'This file', thisName, onThis)}
          {item(
            'download',
            'All redacted files',
            ready.length === 0 ? 'None are redacted yet' : `${ready.length} ${ready.length === 1 ? 'file' : 'files'}, ${sizeLabel(bytes)}${zip ? ', in one zip' : ''}`,
            onAll,
          )}
          {photos > 1 && item('pages', 'Photos in one PDF', `${photos} photos, on A4 or Letter pages`, onCombine)}
          {canSaveToFolder() && item('folder', 'Save all to a folder', 'You pick the folder on this device', onFolder)}
        </div>
      )}
    </div>
  );
}
