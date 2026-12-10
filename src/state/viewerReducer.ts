import { MAX_ZOOM, MIN_ZOOM } from '../lib/limits';
import { clamp } from '../geometry/viewport';

/**
 * Viewer state: which page is current and the zoom level.
 *
 * Zoom is stored relative to "fit to width" (1 = page fills the column), not
 * as an absolute percentage, so it means the same thing on a phone and on a
 * wide monitor.
 *
 * A reducer is a pure function (state, action) => newState. All changes go
 * through it, which makes the behaviour predictable and easy to unit test.
 */
export interface ViewerState {
  pageCount: number;
  currentPage: number; // 0-based
  zoom: number;
}

export type ViewerAction =
  | { type: 'reset'; pageCount: number }
  | { type: 'goto'; page: number }
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'zoomIn' }
  | { type: 'zoomOut' }
  | { type: 'zoomFit' }
  /** A pinch or a preset: any zoom, kept in range. Close to fit width snaps to it. */
  | { type: 'setZoom'; zoom: number }
  | { type: 'pageVisible'; page: number };

export const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

export const initialViewerState: ViewerState = { pageCount: 0, currentPage: 0, zoom: 1 };

function clampPage(state: ViewerState, page: number): number {
  return state.pageCount === 0 ? 0 : clamp(Math.round(page), 0, state.pageCount - 1);
}

export function viewerReducer(state: ViewerState, action: ViewerAction): ViewerState {
  switch (action.type) {
    case 'reset':
      return { pageCount: action.pageCount, currentPage: 0, zoom: 1 };
    case 'goto':
    case 'pageVisible':
      return { ...state, currentPage: clampPage(state, action.page) };
    case 'next':
      return { ...state, currentPage: clampPage(state, state.currentPage + 1) };
    case 'prev':
      return { ...state, currentPage: clampPage(state, state.currentPage - 1) };
    case 'zoomIn': {
      const next = ZOOM_STEPS.find((z) => z > state.zoom + 1e-9) ?? MAX_ZOOM;
      return { ...state, zoom: clamp(next, MIN_ZOOM, MAX_ZOOM) };
    }
    case 'zoomOut': {
      const prev = [...ZOOM_STEPS].reverse().find((z) => z < state.zoom - 1e-9) ?? MIN_ZOOM;
      return { ...state, zoom: clamp(prev, MIN_ZOOM, MAX_ZOOM) };
    }
    case 'zoomFit':
      return { ...state, zoom: 1 };
    case 'setZoom': {
      const z = clamp(action.zoom, MIN_ZOOM, MAX_ZOOM);
      return { ...state, zoom: Math.abs(z - 1) < 0.08 ? 1 : Math.round(z * 100) / 100 };
    }
  }
}
