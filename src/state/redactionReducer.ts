import type { Rotation } from '../types/pdf';
import type { NormalizedRect, RedactionRect } from '../types/redaction';

/**
 * Editor state with undo and redo: redaction boxes plus page edits.
 *
 * Mental model: a stack of snapshots, like the history in a drawing app.
 *   past    = earlier snapshots (most recent last)
 *   present = the document as it looks right now
 *   future  = snapshots you undid, available for redo
 *
 * Every change pushes `present` onto `past` and clears `future` (once you do
 * something new after undoing, the old "future" no longer makes sense).
 * Snapshots are cheap because nothing is mutated, only replaced, so unchanged
 * parts are shared between snapshots.
 *
 * Page edits (turning or removing a page) live in the same history as boxes,
 * so Ctrl+Z undoes whatever you did last, whichever kind it was.
 *
 * Selection is deliberately NOT part of history: undo should bring back
 * boxes, not replay which one you clicked.
 */
export interface PageEdit {
  /** Extra clockwise turn the user added, on top of the page's own rotation. */
  turn: Rotation;
  /** Left out of the exported file. */
  removed: boolean;
}

export interface EditorSnapshot {
  boxes: RedactionRect[];
  /** Only pages the user changed are listed. */
  pages: Readonly<Record<number, PageEdit>>;
}

export interface RedactionState {
  past: EditorSnapshot[];
  present: EditorSnapshot;
  future: EditorSnapshot[];
  selectedId: string | null;
}

export type RedactionAction =
  | { type: 'add'; rect: RedactionRect }
  | { type: 'addMany'; rects: RedactionRect[] }
  | { type: 'update'; id: string; rect: NormalizedRect }
  | { type: 'delete'; id: string }
  /** Takes back a batch of boxes ("Undo for all files"), as one step. */
  | { type: 'removeMany'; ids: string[] }
  | { type: 'clearPage'; page: number }
  | { type: 'clearAll' }
  | { type: 'turnPage'; page: number; by: 90 | -90 }
  | { type: 'setRemoved'; page: number; removed: boolean }
  | { type: 'restore'; snapshot: EditorSnapshot }
  | { type: 'select'; id: string | null }
  | { type: 'undo' }
  | { type: 'redo' };

/** Enough for real use, bounded so memory can't grow forever. */
export const HISTORY_LIMIT = 200;

export const NO_EDIT: PageEdit = { turn: 0, removed: false };

export const initialRedactionState: RedactionState = {
  past: [],
  present: { boxes: [], pages: {} },
  future: [],
  selectedId: null,
};

function commit(state: RedactionState, next: EditorSnapshot): RedactionState {
  const past = [...state.past, state.present].slice(-HISTORY_LIMIT);
  const selectedId = next.boxes.some((r) => r.id === state.selectedId) ? state.selectedId : null;
  return { past, present: next, future: [], selectedId };
}

const withBoxes = (state: RedactionState, boxes: RedactionRect[]) => commit(state, { ...state.present, boxes });

function withPage(state: RedactionState, page: number, change: Partial<PageEdit>): RedactionState {
  const current = state.present.pages[page] ?? NO_EDIT;
  return commit(state, { ...state.present, pages: { ...state.present.pages, [page]: { ...current, ...change } } });
}

export function redactionReducer(state: RedactionState, action: RedactionAction): RedactionState {
  const boxes = state.present.boxes;
  switch (action.type) {
    case 'add':
      return { ...withBoxes(state, [...boxes, action.rect]), selectedId: null };
    case 'addMany':
      return action.rects.length ? withBoxes(state, [...boxes, ...action.rects]) : state;
    case 'update': {
      const old = boxes.find((r) => r.id === action.id);
      if (!old) return state;
      const same = (['x', 'y', 'width', 'height'] as const).every((k) => old.rect[k] === action.rect[k]);
      if (same) return state;
      // A moved suggestion is now the user's own box.
      const next = boxes.map((r) => (r.id === action.id ? { ...r, rect: action.rect } : r));
      return { ...withBoxes(state, next), selectedId: action.id };
    }
    case 'delete': {
      if (!boxes.some((r) => r.id === action.id)) return state;
      return withBoxes(state, boxes.filter((r) => r.id !== action.id));
    }
    case 'removeMany': {
      const gone = new Set(action.ids);
      const next = boxes.filter((r) => !gone.has(r.id));
      return next.length === boxes.length ? state : withBoxes(state, next);
    }
    case 'clearPage': {
      const next = boxes.filter((r) => r.page !== action.page);
      return next.length === boxes.length ? state : withBoxes(state, next);
    }
    case 'clearAll':
      return boxes.length === 0 ? state : withBoxes(state, []);
    case 'turnPage': {
      const current = (state.present.pages[action.page] ?? NO_EDIT).turn;
      return withPage(state, action.page, { turn: (((current + action.by) % 360) + 360) % 360 as Rotation });
    }
    case 'setRemoved': {
      if ((state.present.pages[action.page] ?? NO_EDIT).removed === action.removed) return state;
      return withPage(state, action.page, { removed: action.removed });
    }
    case 'restore':
      // Bringing back remembered work is one undo step, like any other change.
      return commit(state, action.snapshot);
    case 'select':
      return { ...state, selectedId: action.id };
    case 'undo': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return { past: state.past.slice(0, -1), present: previous, future: [state.present, ...state.future], selectedId: null };
    }
    case 'redo': {
      if (state.future.length === 0) return state;
      const [next, ...rest] = state.future;
      return { past: [...state.past, state.present], present: next, future: rest, selectedId: null };
    }
  }
}

export const canUndo = (s: RedactionState) => s.past.length > 0;
export const canRedo = (s: RedactionState) => s.future.length > 0;
export const boxesOnPage = (s: RedactionState, page: number) => s.present.boxes.filter((r) => r.page === page);
export const pageEdit = (s: RedactionState, page: number) => s.present.pages[page] ?? NO_EDIT;

/** The page's rotation as shown and exported: its own /Rotate plus the user's turn. */
export function effectiveRotation(own: Rotation, edit: PageEdit): Rotation {
  return ((own + edit.turn) % 360) as Rotation;
}
