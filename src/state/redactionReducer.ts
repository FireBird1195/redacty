import type { RedactionRect } from '../types/redaction';

/**
 * Redaction state with undo and redo.
 *
 * Mental model: a stack of snapshots, like the history in a drawing app.
 *   past    = earlier versions of the box list (most recent last)
 *   present = the box list right now
 *   future  = versions you undid, available for redo
 *
 * Every change pushes `present` onto `past` and clears `future` (once you do
 * something new after undoing, the old "future" no longer makes sense).
 * Snapshots are cheap because each box is a few numbers and arrays are never
 * mutated, only replaced.
 *
 * Selection is deliberately NOT part of history: undo should bring back
 * boxes, not replay which one you clicked.
 */
export interface RedactionState {
  past: RedactionRect[][];
  present: RedactionRect[];
  future: RedactionRect[][];
  selectedId: string | null;
}

export type RedactionAction =
  | { type: 'add'; rect: RedactionRect }
  | { type: 'addMany'; rects: RedactionRect[] }
  | { type: 'delete'; id: string }
  | { type: 'clearPage'; page: number }
  | { type: 'clearAll' }
  | { type: 'select'; id: string | null }
  | { type: 'undo' }
  | { type: 'redo' };

/** Enough for real use, bounded so memory can't grow forever. */
export const HISTORY_LIMIT = 200;

export const initialRedactionState: RedactionState = { past: [], present: [], future: [], selectedId: null };

function commit(state: RedactionState, next: RedactionRect[]): RedactionState {
  if (next === state.present) return state;
  const past = [...state.past, state.present].slice(-HISTORY_LIMIT);
  const selectedId = next.some((r) => r.id === state.selectedId) ? state.selectedId : null;
  return { past, present: next, future: [], selectedId };
}

export function redactionReducer(state: RedactionState, action: RedactionAction): RedactionState {
  switch (action.type) {
    case 'add':
      return { ...commit(state, [...state.present, action.rect]), selectedId: null };
    case 'addMany':
      return action.rects.length ? commit(state, [...state.present, ...action.rects]) : state;
    case 'delete': {
      if (!state.present.some((r) => r.id === action.id)) return state;
      return commit(state, state.present.filter((r) => r.id !== action.id));
    }
    case 'clearPage': {
      const next = state.present.filter((r) => r.page !== action.page);
      return next.length === state.present.length ? state : commit(state, next);
    }
    case 'clearAll':
      return state.present.length === 0 ? state : commit(state, []);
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
export const boxesOnPage = (s: RedactionState, page: number) => s.present.filter((r) => r.page === page);
