import type { BatchFile } from '../../batch/types';

/** Milliseconds between one file and the next, so even fifty files are done in about three seconds. */
export const sweepStep = (files: number) => Math.min(170, 3000 / Math.max(1, files));

/** How long this file's black bars wait for their turn, or 0 once that has passed. */
export function sweepDelay(f: BatchFile, sweptAt: number): number {
  if (!sweptAt || !f.sweep) return 0;
  return Math.max(0, sweptAt + f.sweep * sweepStep(f.sweepOf) - Date.now());
}
