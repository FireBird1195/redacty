import { Icon } from '../Icon';
import { btn, field } from '../kit';
import type { Finder, Place } from './useFinder';

const MOST_ROWS = 40;

const times = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

interface Props {
  finder: Finder;
  /** The file is still being checked, images included, so there may be more. */
  reading: boolean;
  onRedact: (places: Place[]) => void;
  onShow: (p: Place) => void;
}

/** "Find a word, name or number", with every place it appears and one button to hide them all. */
export function FindText({ finder, reading, onRedact, onShow }: Props) {
  const { query, onQuery, places, hidden, inside, loading } = finder;
  const typed = query.trim();
  const letters = typed.replace(/[^\p{L}\p{N}]/gu, '').length;
  const pages = new Set(places.map((p) => p.page)).size;
  const status = !typed
    ? ''
    : letters < 2
      ? 'Type at least two letters.'
      : loading
        ? 'Looking…'
        : places.length
          ? `${times(places.length, 'place')} on ${times(pages, 'page')}${inside ? ', inside longer words' : ''}${hidden ? `. ${hidden} more already redacted` : ''}.`
          : hidden
            ? hidden === 1
              ? 'It appears once, and is already redacted.'
              : `All ${hidden} are redacted.`
            : 'Not found in this file. Text in photos and scans can be misread, so look over those pages too.';
  const toInput = () => document.getElementById('find-text')?.focus({ preventScroll: true });
  return (
    <section aria-label="Find and redact" className="border-b border-rule px-4 py-3" data-testid="find-text">
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-ink-2" />
        <input
          id="find-text"
          type="text"
          enterKeyHint="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || !query) return;
            e.stopPropagation();
            onQuery('');
          }}
          aria-label="Find a word, name or number to redact everywhere"
          aria-describedby="find-text-status"
          placeholder="Find a name, word or number"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          className={`${field} pr-10 pl-9.5 max-ed:text-[16px]`}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              onQuery('');
              toInput();
            }}
            aria-label="Clear the search"
            className={`${btn.icon} absolute top-1 right-1 size-8`}
          >
            <Icon name="close" className="size-4" />
          </button>
        )}
      </div>
      <div className={typed ? 'mt-2 flex items-center gap-3' : ''}>
        <p id="find-text-status" role="status" className="min-w-0 flex-1 text-[13px] text-ink-2">
          {status}
          {typed && letters >= 2 && !loading && reading && ' The file is still being checked, so more may turn up.'}
        </p>
        {places.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onRedact(places);
              toInput(); // the button is gone, so the keyboard needs somewhere to be
            }}
            className={`${btn.primary} ${btn.small} h-8 shrink-0`}
          >
            {places.length === 1 ? 'Redact it' : `Redact all ${places.length}`}
          </button>
        )}
      </div>
      {places.length > 0 && (
        <ul className="-mx-4 mt-2 max-h-[38vh] overflow-y-auto border-t border-rule" aria-label="Where it appears">
          {places.slice(0, MOST_ROWS).map((p) => (
            <li key={p.id} data-testid="find-place" className="flex items-start gap-3 px-4 py-1.5 hover:bg-shade">
              <button type="button" onClick={() => onShow(p)} className="min-w-0 flex-1 text-left">
                <span className="block text-[13px] text-ink-2 [overflow-wrap:anywhere]">
                  {p.before} <mark className="bg-hl/60 px-0.5 font-semibold text-ink">{p.matchedText}</mark> {p.after}
                </span>
                <span className="block text-[13px] text-ink-2">
                  Page {p.page + 1}
                  {p.fromImage ? ', read from an image' : ''}
                  <span className="sr-only">. Shows it on the page.</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onRedact([p]);
                  toInput();
                }}
                className={`${btn.secondary} ${btn.small} shrink-0`}
                aria-label={`Redact ${p.matchedText} on page ${p.page + 1}`}
              >
                Redact
              </button>
            </li>
          ))}
          {places.length > MOST_ROWS && <li className="px-4 py-2 text-[13px] text-ink-2">And {places.length - MOST_ROWS} more.</li>}
        </ul>
      )}
    </section>
  );
}
