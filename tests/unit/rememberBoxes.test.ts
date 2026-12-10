import { describe, expect, it } from 'vitest';
import {
  forgetAll,
  loadWork,
  purgeExpired,
  rememberEnabled,
  saveWork,
  setRememberEnabled,
} from '../../src/state/rememberBoxes';
import type { RedactionRect } from '../../src/types/redaction';

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  clear() {
    this.m.clear();
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

const DAY = 24 * 60 * 60 * 1000;
const box = { id: 'a', page: 0, rect: { x: 0.1, y: 0.1, width: 0.2, height: 0.1 }, source: 'detection', detectionId: 'd1', matchedText: 'SECRET' } as RedactionRect & { matchedText: string };

describe('remember my boxes', () => {
  it('is off by default and turning it off forgets everything', () => {
    const s = new MemoryStorage();
    expect(rememberEnabled(s)).toBe(false);
    setRememberEnabled(true, s);
    saveWork('hash', { pageCount: 1, boxes: [box], pages: {} }, 0, s);
    setRememberEnabled(false, s);
    expect(s.length).toBe(0);
  });

  it('stores positions only, never text', () => {
    const s = new MemoryStorage();
    saveWork('hash', { pageCount: 1, boxes: [box], pages: {} }, 0, s);
    const raw = s.getItem('redacty:boxes:hash')!;
    expect(raw).not.toContain('SECRET');
    expect(loadWork('hash', 1, 0, s)!.boxes[0].rect).toEqual(box.rect);
  });

  it('expires after 7 days and ignores a different page count', () => {
    const s = new MemoryStorage();
    saveWork('hash', { pageCount: 2, boxes: [box], pages: {} }, 0, s);
    expect(loadWork('hash', 3, DAY, s)).toBeNull();
    expect(loadWork('hash', 2, 6 * DAY, s)).not.toBeNull();
    expect(loadWork('hash', 2, 8 * DAY, s)).toBeNull();
    purgeExpired(8 * DAY, s);
    expect(s.length).toBe(0);
  });

  it('forget removes saved work but not the setting', () => {
    const s = new MemoryStorage();
    setRememberEnabled(true, s);
    saveWork('x', { pageCount: 1, boxes: [box], pages: {} }, 0, s);
    forgetAll(s);
    expect(rememberEnabled(s)).toBe(true);
    expect(s.length).toBe(1);
  });

  it('an empty document removes its entry', () => {
    const s = new MemoryStorage();
    saveWork('x', { pageCount: 1, boxes: [box], pages: {} }, 0, s);
    saveWork('x', { pageCount: 1, boxes: [], pages: {} }, 0, s);
    expect(s.length).toBe(0);
  });
});
