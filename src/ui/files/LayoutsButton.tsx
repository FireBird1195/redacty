import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import type { Batch } from '../../batch/Batch';
import type { BatchState } from '../../batch/types';
import { LONGEST_NAME } from '../../layouts/store';
import type { Layout } from '../../layouts/types';
import { Icon } from '../Icon';
import { Backdrop } from '../components/Backdrop';
import { hintSeen, markHintSeen, type Hint } from '../hintsSeen';
import { btn, link } from '../kit';

interface Props {
  batch: Batch;
  state: BatchState;
  /** Kept by the parent, because each file gets a fresh toolbar. */
  view: LayoutsView;
  onView: (v: LayoutsView) => void;
  /** Only holds the button's place while a file opens: what it has to say waits for the file. */
  still?: boolean;
}

/** closed, the one-time note, the list, the box to name a layout, or "Saved". */
export type LayoutsView = 'closed' | 'note' | 'list' | 'name' | 'saved';

/**
 * The Saved Layouts tool. After the first file is redacted it lights up and a
 * small note next to it says what it does. The note never covers the page or
 * takes the keyboard away; it waits until it's wanted.
 */
export function LayoutsButton({ batch, state, view, onView, still = false }: Props) {
  const button = useRef<HTMLButtonElement>(null);
  const { savedLayouts, picked, fits, layoutReady } = state;
  const isNew = layoutReady && savedLayouts.length === 0;
  const hint = picked ? `Using "${picked.name}"` : fits ? `"${fits.name}" fits this file` : 'Saved Layouts';

  // It lights up once for each thing it has to say, not again on every file.
  const news: Hint | null = isNew ? 'layouts-new' : fits ? 'layouts-fit' : null;
  useEffect(() => {
    if (still || !news || hintSeen(news)) return;
    markHintSeen(news);
    button.current?.classList.add('glow');
  }, [news, still]);

  // Phones: the tools scroll sideways, so bring this one into view when the note opens.
  useEffect(() => {
    if (view === 'note') button.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [view]);

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={`Saved Layouts${isNew ? ' New' : picked ? `, using ${picked.name}` : fits ? `. ${fits.name} fits this file` : ''}`}
        aria-expanded={view !== 'closed'}
        data-tip={hint}
        data-testid={still ? undefined : 'layouts-button'}
        onClick={() => onView(view === 'closed' ? (isNew ? 'note' : 'list') : 'closed')}
        className={[
          'relative flex h-12 min-w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-ctl)] px-1.5 ed:h-9 ed:min-w-9 ed:flex-row ed:gap-1.5',
          news ? 'bg-gold text-case-ink' : picked ? 'bg-ink text-paper' : 'text-ink hover:bg-shade',
        ].join(' ')}
      >
        <Icon name="layouts" className="size-5" />
        <span className="text-[10.5px] leading-none whitespace-nowrap ed:hidden">Layouts</span>{' '}
        {isNew && <span className="font-mono text-[11px] font-bold tracking-[0.08em] uppercase max-ed:absolute max-ed:-top-0.5 max-ed:right-0 max-ed:rounded-full max-ed:bg-stamp max-ed:px-1 max-ed:text-[9px] max-ed:text-white">New</span>}
        {fits && !picked && <span className="max-w-40 truncate text-[13px] font-semibold max-xl:hidden">{fits.name} fits this file</span>}
      </button>
      {view !== 'closed' && (
        <Note anchor={button} onClose={() => onView('closed')} label={view === 'list' ? 'Saved Layouts' : 'Same boxes next time?'}>
          {view === 'list' ? <LayoutList batch={batch} state={state} onView={onView} /> : view === 'saved' ? <Saved name={savedLayouts[0]?.name ?? ''} onView={onView} /> : <SaveNote key={view} batch={batch} naming={view === 'name'} onView={onView} />}
        </Note>
      )}
    </>
  );
}

/** A small card pointing at the tool. On phones it sits just above the tools (and the files), the full width. */
function Note({ anchor, onClose, label, children }: { anchor: React.RefObject<HTMLButtonElement | null>; onClose: () => void; label: string; children: React.ReactNode }) {
  const [place, setPlace] = useState<{ card: CSSProperties; tip: CSSProperties; above: boolean } | null>(null);
  useLayoutEffect(() => {
    const put = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      const middle = r.left + r.width / 2;
      if (window.innerWidth < 1024) {
        const x = Math.max(24, Math.min(window.innerWidth - 24, middle));
        // Above the other files too: they stay one tap away. There it's too far from the tool to point at it.
        const files = document.querySelector('[data-testid=file-strip]')?.getBoundingClientRect();
        const strip = !!files?.height;
        const top = strip ? files.top : r.top;
        setPlace({ above: true, card: { left: 12, right: 12, bottom: window.innerHeight - top + 12 }, tip: strip ? { display: 'none' } : { left: x - 12 - 7 } });
      } else {
        const left = Math.max(12, Math.min(window.innerWidth - 340 - 12, middle - 60));
        setPlace({ above: false, card: { left, width: 340, top: r.bottom + 12 }, tip: { left: middle - left - 7 } });
      }
    };
    put();
    window.addEventListener('resize', put);
    const tools = anchor.current?.closest('[role=toolbar]');
    tools?.addEventListener('scroll', put);
    return () => {
      window.removeEventListener('resize', put);
      tools?.removeEventListener('scroll', put);
    };
  }, [anchor]);
  if (!place) return null;
  return createPortal(
    <>
    <Backdrop onClose={onClose} className="z-24" />
    <section
      aria-label={label}
      data-testid="layouts-note"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
        anchor.current?.focus();
      }}
      style={place.card}
      className="sheet-in fixed z-25 border-t-[5px] border-gold bg-paper p-4 text-[15px] shadow-[0_16px_44px_rgb(0_0_0/0.45)]"
    >
      <span aria-hidden style={place.tip} className={`absolute size-3.5 rotate-45 ${place.above ? '-bottom-1.5 bg-paper' : '-top-3 bg-gold'}`} />
      {children}
    </section>
    </>,
    document.body,
  );
}

/** The newest layout is the one just saved. */
function Saved({ name, onView }: { name: string; onView: (v: LayoutsView) => void }) {
  return (
    <div role="status">
      <p className="font-bold">Saved "{name}"</p>
      <p className="mt-1 text-ink-2">Next time you open a similar file, it's right here.</p>
      <div className="mt-3 flex justify-end">
        <button type="button" onClick={() => onView('closed')} className={`${btn.primary} ${btn.small} h-8`}>
          Done
        </button>
      </div>
    </div>
  );
}

function SaveNote({ batch, naming, onView }: { batch: Batch; naming: boolean; onView: (v: LayoutsView) => void }) {
  const [name, setName] = useState('');
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (naming) input.current?.focus({ preventScroll: true });
  }, [naming]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!naming) return onView('name');
        if (!name.trim()) return;
        if (batch.save(name)) onView('saved');
        else setFailed(true);
      }}
    >
      <h2 className="text-[17px] font-bold tracking-[-0.012em]">Same boxes next time?</h2>
      <p className="mt-1 text-ink-2">Save this layout and Redacty will suggest them in similar files. It keeps the positions, never your file.</p>
      {naming && (
        <label className="mt-3 block">
          <span className="text-sm font-semibold">Name it</span>
          <input
            ref={input}
            value={name}
            maxLength={LONGEST_NAME}
            onChange={(e) => {
              setName(e.target.value);
              setFailed(false);
            }}
            placeholder="Acme payslip"
            autoComplete="off"
            className="mt-1 h-10 w-full rounded-[var(--radius-ctl)] border border-rule-strong bg-white px-3 focus:border-link focus:outline-2 focus:outline-link"
          />
        </label>
      )}
      {failed && (
        <p role="alert" className="mt-2 text-sm font-semibold text-error">
          We couldn't save this one. The page has too few labels to recognise it by, or your browser is blocking storage.
        </p>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={() => onView('closed')} className={`${btn.quiet} ${btn.small} h-8`}>
          Not now
        </button>
        <button type="submit" disabled={naming && !name.trim()} className={`${btn.gold} ${btn.small} h-8 px-4`}>
          Save layout
        </button>
      </div>
    </form>
  );
}

function LayoutList({ batch, state, onView }: { batch: Batch; state: BatchState; onView: (v: LayoutsView) => void }) {
  const { savedLayouts, picked, fits, files } = state;
  const [renaming, setRenaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [used, setUsed] = useState<{ id: string; files: number } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const toHeading = () => heading.current?.focus({ preventScroll: true });
  useEffect(toHeading, []);
  const canSave = files.some((f) => f.touched && f.redactions.present.boxes.length > 0);
  const several = files.length > 1;

  const line = (l: Layout) => {
    if (picked?.id === l.id) {
      const n = used?.id === l.id ? used.files : files.filter((f) => f.same).length;
      if (n === 0) return "Doesn't fit these files";
      return several ? `Suggesting in ${n} ${n === 1 ? 'file' : 'files'}` : 'Suggesting in this file';
    }
    return fits?.id === l.id ? 'Fits this file' : '';
  };

  return (
    <div>
      <h2 ref={heading} tabIndex={-1} className="text-[17px] font-bold tracking-[-0.012em] outline-none">
        Saved Layouts
      </h2>
      {savedLayouts.length === 0 ? (
        <p className="mt-1 text-ink-2">
          {canSave ? 'Nothing saved yet. Save this one and Redacty will suggest the same boxes in similar files.' : "Nothing saved yet. Redact a file first, then save where its boxes are for next time."}
        </p>
      ) : (
        <ul className="mt-2 max-h-[40vh] divide-y divide-rule overflow-y-auto">
          {savedLayouts.map((l) => (
            <li key={l.id} className="flex items-center gap-2 py-2" data-testid="saved-layout">
              {renaming === l.id ? (
                <form
                  className="flex flex-1 gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    batch.rename(l.id, String(new FormData(e.currentTarget).get('name') ?? ''));
                    setRenaming(null);
                    toHeading();
                  }}
                >
                  <input name="name" aria-label="New name" defaultValue={l.name} maxLength={LONGEST_NAME} autoFocus className="h-8 min-w-0 flex-1 rounded-[var(--radius-ctl)] border border-rule-strong bg-white px-2" />
                  <button type="submit" className={`${btn.primary} ${btn.small} h-8`}>
                    Rename
                  </button>
                </form>
              ) : deleting === l.id ? (
                <>
                  <span className="min-w-0 flex-1 truncate">Delete "{l.name}"?</span>
                  <button type="button" autoFocus onClick={() => {
                    setDeleting(null);
                    toHeading();
                  }} className={`${btn.secondary} ${btn.small} h-8`}>
                    Keep
                  </button>
                  <button type="button" onClick={() => {
                    batch.forget(l.id);
                    toHeading(); // the button is gone, so the keyboard needs somewhere to be
                  }} className={`${btn.danger} ${btn.small} h-8`}>
                    Delete
                  </button>
                </>
              ) : (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{l.name}</span>
                    <span className="block text-[13px] text-ink-2" role="status">
                      {line(l)}
                    </span>
                  </span>
                  {picked?.id === l.id ? (
                    <button type="button" onClick={() => {
                      batch.pick(null);
                      toHeading();
                    }} className={`${btn.quiet} ${btn.small} h-8`}>
                      Stop using
                    </button>
                  ) : (
                    <button type="button" onClick={() => setUsed({ id: l.id, files: batch.pick(l) })} aria-label={`Use ${l.name}`} className={`${fits?.id === l.id ? btn.gold : btn.secondary} ${btn.small} h-8`}>
                      Use
                    </button>
                  )}
                  <button type="button" onClick={() => setRenaming(l.id)} aria-label={`Rename ${l.name}`} className={`${btn.icon} size-8`}>
                    <Icon name="pencil" className="size-[18px]" />
                  </button>
                  <button type="button" onClick={() => setDeleting(l.id)} aria-label={`Delete ${l.name}`} className={`${btn.icon} size-8`}>
                    <Icon name="bin" className="size-[18px]" />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex items-center justify-between gap-2">
        {canSave ? (
          <button type="button" onClick={() => onView('name')} className={`${link} text-sm font-semibold`}>
            Save this layout
          </button>
        ) : (
          <span />
        )}
        <button type="button" onClick={() => onView('closed')} className={`${btn.secondary} ${btn.small} h-8`}>
          Done
        </button>
      </div>
    </div>
  );
}
