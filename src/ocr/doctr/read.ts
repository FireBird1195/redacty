import {
  combineAreas,
  ctcDecode,
  detAreas,
  detBoxes,
  detInput,
  HINDI_LIKELY,
  HINDI_NEIGHBOUR,
  HINDI_SUSPECT,
  hindiDecode,
  hindiInput,
  isHindiReading,
  joinOverlapping,
  keepJoined,
  mergeParts,
  recInput,
  toLines,
  wordCrops,
  type PixelBox,
  type ReadWord,
  type RgbaImage,
} from './pipeline';

/**
 * Runs the two networks. Kept apart from the reading steps so the same steps
 * run with the browser's ONNX runtime in the app and with Node's in tests.
 */
export interface Runner {
  /** Input: 1 x 3 x 1024 x 1024. Output: 1024 x 1024 logits. */
  det(input: Float32Array): Promise<Float32Array>;
  /** Input: n x 3 x 32 x 128. Output: n x steps x classes logits. */
  rec(input: Float32Array, n: number): Promise<{ data: Float32Array; steps: number; classes: number }>;
  /** The Hindi word reader, fetched the first time a page needs it. Input: n x 3 x 48 x width. Output: n x steps x classes probabilities. */
  hindi?(input: Float32Array, n: number, width: number): Promise<{ data: Float32Array; steps: number; classes: number }>;
}

export interface ReadOptions {
  /** Also look in tiles near full resolution (slower, finds small print). */
  thorough?: boolean;
  /** Called with a fraction 0-1 as the read moves on. */
  onProgress?: (fraction: number) => void;
  /** Called when the page seems to have Hindi but its reader couldn't be fetched. The other words are still returned. */
  onHindiMissing?: () => void;
}

const REC_BATCH = 32;
const HINDI_BATCH = 8;
/** How many of the most doubtful words are tried first, to learn whether the page has any Hindi. */
const HINDI_PROBE = 8;

/**
 * Reads the Hindi words on a page and puts them in place of the first
 * reader's guesses. Most pages have none, so it starts with the few words the
 * first reader was least sure of, and stops there if none of them is Hindi.
 */
export async function readHindi<W extends ReadWord & { endOfLine: boolean }>(img: RgbaImage, words: W[], run: Runner): Promise<W[]> {
  if (!run.hindi) return words;
  const lineOf: number[] = [];
  let line = 0;
  for (const w of words) {
    lineOf.push(line);
    if (w.endOfLine) line++;
  }
  const suspects = words
    .map((_, i) => i)
    .filter((i) => words[i].confidence < HINDI_SUSPECT)
    .sort((a, b) => words[a].confidence - words[b].confidence);
  // One doubtful word is a smudge or a logo far more often than Hindi.
  if (suspects.length < 2) return words;
  const out = [...words];
  const hindiLines = new Set<number>();
  const tried = new Set<number>();
  const read = async (list: number[]) => {
    // Words of like width together, so short ones aren't padded to the longest.
    const todo = list.filter((i) => !tried.has(i)).sort((a, b) => shape(words[a]) - shape(words[b]));
    for (let k = 0; k < todo.length; k += HINDI_BATCH) {
      const batch = todo.slice(k, k + HINDI_BATCH);
      const { data, width } = hindiInput(img, batch.map((i) => words[i]));
      const res = await run.hindi!(data, batch.length, width);
      hindiDecode(res.data, batch.length, res.steps, res.classes).forEach((r, j) => {
        const i = batch[j];
        tried.add(i);
        const text = r.text.trim();
        if (!isHindiReading({ text, confidence: r.confidence })) return;
        out[i] = { ...words[i], text, confidence: r.confidence };
        hindiLines.add(lineOf[i]);
      });
    }
  };
  await read(suspects.slice(0, HINDI_PROBE));
  if (hindiLines.size === 0) return words;
  // There is Hindi here, so every doubtful word on the page is worth a try.
  await read(words.map((_, i) => i).filter((i) => words[i].confidence < HINDI_LIKELY));
  // Short Hindi words can look like sure Latin ones ("सिंह" as "Rig"), so the rest of a Hindi line is tried too.
  await read(words.map((_, i) => i).filter((i) => hindiLines.has(lineOf[i]) && words[i].confidence < HINDI_NEIGHBOUR));
  return out;
}

const shape = (w: PixelBox) => (w.x1 - w.x0) / Math.max(1, w.y1 - w.y0);

export async function readImage(img: RgbaImage, run: Runner, opts: ReadOptions = {}): Promise<(ReadWord & { endOfLine: boolean })[]> {
  const areas = detAreas(img.width, img.height, !!opts.thorough);
  const found: { area: PixelBox; tile: boolean; boxes: PixelBox[] }[] = [];
  // Finding takes about half the time; reading the other half.
  const total = areas.length * 2;
  for (let i = 0; i < areas.length; i++) {
    const { area, tile } = areas[i];
    const input = detInput(img, area);
    const logits = await run.det(input.tensor);
    found.push({ area, tile, boxes: detBoxes(logits, input, area) });
    opts.onProgress?.((i + 1) / total);
  }
  const joined = joinOverlapping(combineAreas(found, img.width, img.height));
  // Joined pairs are also read as their two pieces, to choose afterwards.
  const pieces = joined.joins.flatMap((j) => j.pieces);
  const boxes = [...joined.boxes, ...pieces];
  const { crops, parts } = wordCrops(img, boxes);
  const readings: { text: string; confidence: number }[] = [];
  for (let i = 0; i < crops.length; i += REC_BATCH) {
    const batch = crops.slice(i, i + REC_BATCH);
    const out = await run.rec(recInput(img, batch), batch.length);
    readings.push(...ctcDecode(out.data, batch.length, out.steps, out.classes));
    opts.onProgress?.(0.5 + (0.5 * Math.min(crops.length, i + REC_BATCH)) / Math.max(1, crops.length));
  }
  const merged = mergeParts(readings, parts);
  const words: ReadWord[] = [];
  const add = (box: PixelBox, r: { text: string; confidence: number }) => {
    const text = r.text.trim();
    if (text) words.push({ x0: box.x0, y0: box.y0, x1: box.x1, y1: box.y1, text, confidence: r.confidence });
  };
  const joinOf = new Map(joined.joins.map((j, k) => [j.joined, k]));
  joined.boxes.forEach((box, i) => {
    const k = joinOf.get(i);
    if (k === undefined || keepJoined(merged[i].text)) {
      add(box, merged[i]);
      return;
    }
    const base = joined.boxes.length + 2 * k;
    add(pieces[2 * k], merged[base]);
    add(pieces[2 * k + 1], merged[base + 1]);
  });
  let read = toLines(words);
  try {
    read = await readHindi(img, read, run);
  } catch {
    opts.onHindiMissing?.();
  }
  opts.onProgress?.(1);
  return read;
}
