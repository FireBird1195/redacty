import { needsLook, isLate, isLocked, type Batch } from '../../batch/Batch';
import type { BatchFile } from '../../batch/types';
import type { IconName } from '../Icon';

export interface FileStatus {
  text: string;
  tone: 'plain' | 'busy' | 'look' | 'stop' | 'good';
  icon?: IconName;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Where a file stands, in two or three words. The most useful thing first. */
export function statusOf(batch: Batch, f: BatchFile): FileStatus {
  if (isLocked(f)) return { text: 'Locked', tone: 'look', icon: 'lock' };
  if (f.problem) return { text: "Can't open", tone: 'stop', icon: 'cross' };
  const boxes = f.redactions.present.boxes.length;
  // The deeper scan found something after the person had redacted this file, or downloaded it.
  const late = boxes ? batch.toReview(f).filter(isLate).length : 0;
  if (late) return { text: `${late} more found`, tone: 'look', icon: 'look' };
  if (f.saved) return { text: 'Downloaded', tone: 'good', icon: 'check' };
  if (needsLook(batch, f)) return { text: 'Needs a look', tone: 'look', icon: 'look' };
  if (boxes) return { text: count(boxes, 'box', 'boxes'), tone: 'plain' };
  if (!f.reading.finished) return { text: 'Reading…', tone: 'busy' };
  if (f.bulk === 'different') return { text: 'Looks different', tone: 'look', icon: 'look' };
  const waiting = batch.pending(f).length;
  return waiting ? { text: count(waiting, 'suggestion'), tone: 'plain' } : { text: 'Ready', tone: 'plain' };
}
