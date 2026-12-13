/**
 * Background checks (QR codes, reading images) step aside while the person
 * waits on something in front of them, like creating the redacted PDF. The
 * checks run page by page; before each page they wait here until nothing is
 * held. On a 100-page file this keeps the export from crawling while the QR
 * code check is still going through the pages.
 */
let holds = 0;
let waiters: (() => void)[] = [];

/** Holds background work back until the returned function is called. */
export function holdBackground(): () => void {
  holds++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds--;
    if (holds === 0) {
      const w = waiters;
      waiters = [];
      for (const resolve of w) resolve();
    }
  };
}

/** Resolves when background work may go on. */
export function backgroundTurn(): Promise<void> {
  if (holds === 0) return Promise.resolve();
  return new Promise((resolve) => waiters.push(resolve));
}
