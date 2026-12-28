/** The part of a page that is on screen, in the page's own pixels. */
export function onScreen(page: HTMLElement) {
  const p = page.getBoundingClientRect();
  const s = page.closest('[data-testid=page-scroller]')?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
  return { top: Math.max(p.top, s.top) - p.top, bottom: Math.min(p.bottom, s.bottom) - p.top };
}

/** Under what it talks about, or above it near the bottom of the screen. */
export const captionTop = (view: { top: number; bottom: number }, top: number, bottom: number) =>
  bottom + 64 < view.bottom ? bottom + 16 : Math.max(view.top + 8, top - 56);
