import { describe, expect, it } from 'vitest';
import { initialViewerState, viewerReducer, type ViewerState } from '../../src/state/viewerReducer';

const start: ViewerState = viewerReducer(initialViewerState, { type: 'reset', pageCount: 3 });

describe('viewer reducer', () => {
  it('starts on the first page at fit width', () => expect(start).toEqual({ pageCount: 3, currentPage: 0, zoom: 1 }));
  it('does not go before the first or after the last page', () => {
    expect(viewerReducer(start, { type: 'prev' }).currentPage).toBe(0);
    const last = viewerReducer(start, { type: 'goto', page: 99 });
    expect(last.currentPage).toBe(2);
    expect(viewerReducer(last, { type: 'next' }).currentPage).toBe(2);
  });
  it('steps zoom through fixed levels and clamps at the ends', () => {
    let s = start;
    s = viewerReducer(s, { type: 'zoomIn' });
    expect(s.zoom).toBe(1.25);
    for (let i = 0; i < 20; i++) s = viewerReducer(s, { type: 'zoomIn' });
    expect(s.zoom).toBe(4);
    for (let i = 0; i < 20; i++) s = viewerReducer(s, { type: 'zoomOut' });
    expect(s.zoom).toBe(0.5);
    expect(viewerReducer(s, { type: 'zoomFit' }).zoom).toBe(1);
  });
  it('a new document resets page and zoom', () => {
    const zoomed = viewerReducer(viewerReducer(start, { type: 'zoomIn' }), { type: 'next' });
    expect(viewerReducer(zoomed, { type: 'reset', pageCount: 7 })).toEqual({ pageCount: 7, currentPage: 0, zoom: 1 });
  });

  it('setZoom keeps a pinch in range and snaps near fit width', () => {
    expect(viewerReducer(start, { type: 'setZoom', zoom: 2.345 }).zoom).toBe(2.35);
    expect(viewerReducer(start, { type: 'setZoom', zoom: 9 }).zoom).toBe(4);
    expect(viewerReducer(start, { type: 'setZoom', zoom: 0.1 }).zoom).toBe(0.5);
    expect(viewerReducer(start, { type: 'setZoom', zoom: 1.05 }).zoom).toBe(1);
  });
});
