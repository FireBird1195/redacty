interface Props {
  pageNumber: number;
  removed: boolean;
  /** False when this is the last page left in the export, so it can't be removed. */
  canRemove: boolean;
  onTurn: (by: 90 | -90) => void;
  onBlackOut: () => void;
  onSetRemoved: (removed: boolean) => void;
}

/** Small bar above each page: turn it, black it out, or leave it out of the export. */
export function PageActions({ pageNumber, removed, canRemove, onTurn, onBlackOut, onSetRemoved }: Props) {
  const btn = 'rounded-md px-2 py-1 text-xs text-stone-700 hover:bg-white disabled:opacity-30 disabled:hover:bg-transparent';
  return (
    <div
      role="group"
      aria-label={`Page ${pageNumber} actions`}
      data-testid={`page-actions-${pageNumber}`}
      className="mb-1 flex items-center gap-1 text-xs text-stone-600"
    >
      <span className="mr-auto font-medium">Page {pageNumber}</span>
      <button type="button" className={btn} disabled={removed} onClick={() => onTurn(-90)} aria-label={`Turn page ${pageNumber} left`} title="Turn left">
        ⟲
      </button>
      <button type="button" className={btn} disabled={removed} onClick={() => onTurn(90)} aria-label={`Turn page ${pageNumber} right`} title="Turn right">
        ⟳
      </button>
      <button type="button" className={btn} disabled={removed} onClick={onBlackOut} aria-label={`Black out page ${pageNumber}`}>
        Black out
      </button>
      {removed ? (
        <button type="button" className={btn} onClick={() => onSetRemoved(false)} aria-label={`Put page ${pageNumber} back`}>
          Put back
        </button>
      ) : (
        <button
          type="button"
          className={btn}
          disabled={!canRemove}
          onClick={() => onSetRemoved(true)}
          aria-label={`Remove page ${pageNumber}`}
          title={canRemove ? 'Leave this page out of the exported file' : 'The export needs at least one page'}
        >
          Remove
        </button>
      )}
    </div>
  );
}
