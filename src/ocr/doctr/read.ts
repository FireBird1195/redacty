import {
  combineAreas,
  ctcDecode,
  detAreas,
  detBoxes,
  detInput,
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
}

export interface ReadOptions {
  /** Also look in tiles near full resolution (slower, finds small print). */
  thorough?: boolean;
  /** Called with a fraction 0-1 as the read moves on. */
  onProgress?: (fraction: number) => void;
}

const REC_BATCH = 32;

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
  opts.onProgress?.(1);
  return toLines(words);
}
