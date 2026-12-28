/**
 * Hints teach something once. Each one is marked as seen when it starts
 * showing, whatever the person does next, so no later change (another file, a
 * removed page, an undo) brings it back. Kept in memory only: nothing is
 * stored, so a reload or a new visit starts afresh.
 */
export type Hint =
  /** How to drag a box and tap a suggestion. */
  | 'draw'
  /** Select mode: drag across text. */
  | 'select'
  /** Select mode, on a page with no text to select. */
  | 'select-no-text'
  /** The note that offers to save a layout. */
  | 'layouts-note'
  /** The Saved Layouts tool lighting up: it has something to offer, or a saved layout fits. */
  | 'layouts-new'
  | 'layouts-fit'
  /** Phones: the page tag showing itself before the pages have moved. */
  | 'page-tag'
  /** The start page's two moving drawings. */
  | 'home-lift'
  | 'home-tap';

const seen = new Set<Hint>();

export const hintSeen = (hint: Hint) => seen.has(hint);
export function markHintSeen(hint: Hint) {
  seen.add(hint);
}
