import { afterEach, describe, expect, it, vi } from 'vitest';
import { isOpeningExternalApp, openingExternalApp } from '../../src/lib/leaveGuard';

describe('leave warning stays quiet only while a mail app opens', () => {
  afterEach(() => vi.useRealTimers());

  it('is quiet for one second after a mailto click, then warns again', () => {
    vi.useFakeTimers();
    expect(isOpeningExternalApp()).toBe(false);
    openingExternalApp();
    expect(isOpeningExternalApp()).toBe(true);
    vi.advanceTimersByTime(1001);
    expect(isOpeningExternalApp()).toBe(false);
  });
});
