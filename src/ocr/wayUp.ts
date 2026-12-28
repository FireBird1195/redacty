/**
 * Which way up is a scan? The reader only reads text that is upright: on a
 * page scanned upside down it answers with confident-looking nonsense, and on
 * a sideways one with single letters. Both show in its answer, so a page is
 * only read again the other way up when the first reading looks wrong, and the
 * new reading is only used when it is clearly better. (An upright page in a
 * language the reader doesn't know also reads badly, but it reads just as
 * badly the other way up, so it stays as it is.)
 */
import type { Rotation } from '../types/pdf';
import type { OcrWord } from './ocr';

/** Fewer words than this say nothing about the way up. */
const FEWEST_WORDS = 5;
/** Average confidence per letter. Upright print reads at 0.9 to 1; the wrong way up, 0.4 to 0.7. */
const SURE = 0.75;

type Word = Pick<OcrWord, 'text' | 'x0' | 'y0' | 'x1' | 'y1' | 'confidence'>;

const letters = (words: Word[]) => words.reduce((n, w) => n + w.text.length, 0);

export function averageConfidence(words: Word[]): number {
  const all = letters(words);
  return all === 0 ? 0 : words.reduce((n, w) => n + w.confidence * w.text.length, 0) / all;
}

/** Letters in proper words that were read with confidence: how much was really read. */
const lettersRead = (words: Word[]) => letters(words.filter((w) => w.confidence >= 0.8 && w.text.length >= 3));

/** Words on a sideways page are taller than they are wide. */
const mostlyTall = (words: Word[]) => words.filter((w) => w.y1 - w.y0 > w.x1 - w.x0).length > words.length / 2;

/** There is writing here, but it couldn't be made out. */
export const isUnreadable = (words: Word[]) => words.length >= FEWEST_WORDS && averageConfidence(words) < SURE;

/** The turns (clockwise) worth trying after this reading. None when it reads well. */
export function turnsToTry(words: Word[]): Rotation[] {
  if (words.length < FEWEST_WORDS) return [];
  if (mostlyTall(words)) return [90, 270];
  return averageConfidence(words) < SURE ? [180] : [];
}

/** Is the page, read after a turn, clearly the right way up? */
export const isClearlyBetter = (turned: Word[], before: Word[]) =>
  averageConfidence(turned) >= Math.max(SURE, averageConfidence(before) + 0.15) && lettersRead(turned) >= Math.max(12, 2 * lettersRead(before)) && !mostlyTall(turned);

/** A copy of the picture, turned clockwise. */
export function turnedCopy(source: HTMLCanvasElement, turn: Rotation): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const onItsSide = turn === 90 || turn === 270;
  canvas.width = onItsSide ? source.height : source.width;
  canvas.height = onItsSide ? source.width : source.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}
