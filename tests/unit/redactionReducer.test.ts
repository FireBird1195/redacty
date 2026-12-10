import { describe, expect, it } from 'vitest';
import {
  HISTORY_LIMIT,
  canRedo,
  canUndo,
  initialRedactionState,
  redactionReducer as r,
  type RedactionState,
} from '../../src/state/redactionReducer';
import type { RedactionRect } from '../../src/types/redaction';

const box = (id: string, page = 0): RedactionRect => ({
  id,
  page,
  rect: { x: 0.1, y: 0.1, width: 0.2, height: 0.05 },
  source: 'manual',
});
const ids = (s: RedactionState) => s.present.map((b) => b.id);

describe('redaction history', () => {
  it('adds boxes and undoes them one by one', () => {
    let s = r(initialRedactionState, { type: 'add', rect: box('a') });
    s = r(s, { type: 'add', rect: box('b') });
    expect(ids(s)).toEqual(['a', 'b']);
    s = r(s, { type: 'undo' });
    expect(ids(s)).toEqual(['a']);
    s = r(s, { type: 'undo' });
    expect(ids(s)).toEqual([]);
    expect(canUndo(s)).toBe(false);
  });

  it('redo restores exactly what was undone', () => {
    let s = r(initialRedactionState, { type: 'add', rect: box('a') });
    s = r(s, { type: 'add', rect: box('b') });
    const before = s.present;
    s = r(r(s, { type: 'undo' }), { type: 'undo' });
    s = r(r(s, { type: 'redo' }), { type: 'redo' });
    expect(s.present).toEqual(before);
    expect(canRedo(s)).toBe(false);
  });

  it('a new action after undo discards the redo branch', () => {
    let s = r(initialRedactionState, { type: 'add', rect: box('a') });
    s = r(s, { type: 'undo' });
    s = r(s, { type: 'add', rect: box('c') });
    expect(canRedo(s)).toBe(false);
    expect(ids(s)).toEqual(['c']);
  });

  it('undo and redo do nothing at the ends', () => {
    expect(r(initialRedactionState, { type: 'undo' })).toBe(initialRedactionState);
    expect(r(initialRedactionState, { type: 'redo' })).toBe(initialRedactionState);
  });

  it('caps history length', () => {
    let s = initialRedactionState;
    for (let i = 0; i < HISTORY_LIMIT + 50; i++) s = r(s, { type: 'add', rect: box(String(i)) });
    expect(s.past.length).toBe(HISTORY_LIMIT);
  });
});

describe('deleting and clearing', () => {
  const three = [box('a', 0), box('b', 1), box('c', 0)].reduce(
    (s, b) => r(s, { type: 'add', rect: b }),
    initialRedactionState,
  );

  it('deletes one box and clears its selection', () => {
    let s = r(three, { type: 'select', id: 'b' });
    s = r(s, { type: 'delete', id: 'b' });
    expect(ids(s)).toEqual(['a', 'c']);
    expect(s.selectedId).toBeNull();
  });

  it('clear page removes only that page, and is undoable', () => {
    const s = r(three, { type: 'clearPage', page: 0 });
    expect(ids(s)).toEqual(['b']);
    expect(ids(r(s, { type: 'undo' }))).toEqual(['a', 'b', 'c']);
  });

  it('clear all is a single undoable step', () => {
    const s = r(three, { type: 'clearAll' });
    expect(ids(s)).toEqual([]);
    expect(ids(r(s, { type: 'undo' }))).toEqual(['a', 'b', 'c']);
  });

  it('no-op actions do not pollute history', () => {
    expect(r(three, { type: 'delete', id: 'missing' })).toBe(three);
    expect(r(three, { type: 'clearPage', page: 7 })).toBe(three);
    expect(r(initialRedactionState, { type: 'clearAll' })).toBe(initialRedactionState);
  });

  it('selection is not part of undo history', () => {
    const s = r(three, { type: 'select', id: 'a' });
    expect(s.past.length).toBe(three.past.length);
  });
});
