/**
 * Following a mailto: link hands off to the mail app and the page stays open,
 * but browsers still fire "beforeunload", so the "leave this page? your boxes
 * will be lost" warning would pop up for nothing. Call this in the link's
 * click handler; the warning stays quiet for the next second only.
 */
let quietUntil = 0;

export function openingExternalApp(): void {
  quietUntil = Date.now() + 1000;
}

export function isOpeningExternalApp(): boolean {
  return Date.now() < quietUntil;
}
