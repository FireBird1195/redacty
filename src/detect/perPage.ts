/**
 * Several rules ask the same thing of the same page ("which addresses are on
 * it?"), so the answer is worked out once and shared between them.
 *
 * It lasts only while that page's rules run. Kept any longer, the text of the
 * last page read would stay in memory after its file is closed.
 */
const held = new Set<() => void>();

export function oncePerPage<T>(work: (text: string) => T): (text: string) => T {
  let last: { text: string; result: T } | null = null;
  return (text) => {
    if (last?.text !== text) {
      last = { text, result: work(text) };
      held.add(() => (last = null));
    }
    return last.result;
  };
}

/** The page's rules are done: lets go of its text and everything found in it. */
export function letGoOfPage() {
  for (const forget of held) forget();
  held.clear();
}
