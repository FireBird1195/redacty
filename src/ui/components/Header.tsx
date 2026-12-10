interface Props {
  onHome?: () => void;
  onPrivacy: () => void;
}

export function Header({ onHome, onPrivacy }: Props) {
  const logo = (
    <span className="flex items-center gap-2 text-lg font-semibold tracking-tight">
      <span aria-hidden className="flex size-7 flex-col justify-center gap-[3px] rounded-md bg-stone-900 px-1.5">
        <span className="h-[3px] w-full rounded-sm bg-white" />
        <span className="h-[4px] w-2/3 rounded-sm bg-white" />
        <span className="h-[3px] w-4/5 rounded-sm bg-white" />
      </span>
      Redacty
    </span>
  );
  return (
    <header className="flex items-center justify-between border-b border-stone-200 bg-white px-4 py-3">
      {onHome ? (
        <button type="button" onClick={onHome} aria-label="Redacty, start over" className="rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900">
          {logo}
        </button>
      ) : (
        logo
      )}
      <button
        type="button"
        onClick={onPrivacy}
        aria-label="How privacy works"
        className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100">
        <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 fill-current">
          <path d="M8 1 2.5 3v4.5C2.5 11 5 13.7 8 15c3-1.3 5.5-4 5.5-7.5V3L8 1Zm-1 10L4.5 8.5l1-1L7 9l3.5-3.5 1 1L7 11Z" />
        </svg>
        Stays on your device
      </button>
    </header>
  );
}
