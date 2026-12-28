/**
 * The image reader's arithmetic: everything between "an image" and "the words
 * in it, with boxes", except running the two neural networks themselves.
 *
 * The networks are docTR's (Mindee, Apache-2.0), as exported to ONNX by OnnxTR
 * (Felix Dittrich, Apache-2.0):
 * - a text finder (DBNet with a MobileNetV3-Large backbone) that marks, pixel
 *   by pixel, how likely each spot is to be part of a word;
 * - a word reader (CRNN with a MobileNetV3-Small backbone) that turns a small
 *   picture of one word into letters.
 * A third network, PaddleOCR's Hindi word reader (Apache-2.0), reads the words
 * the second one can't: see "Reading Hindi words" below.
 *
 * This file mirrors OnnxTR's own pre- and post-processing (resize, padding,
 * normalisation, box finding, wide-word splitting and merging, CTC decoding)
 * so the models see exactly what they were trained on. It has no browser or
 * Node dependencies, so the same code runs in the app's worker and in tests.
 */

import { HINDI_VOCAB } from './hindiVocab';

export interface RgbaImage {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

/** A word box in image pixels. */
export interface PixelBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const DET_SIZE = 1024;
const DET_MEAN = [0.798, 0.785, 0.772];
const DET_STD = [0.264, 0.2749, 0.287];
const BIN_THRESH = 0.3;
const BOX_THRESH = 0.1;
const UNCLIP_RATIO = 1.5;

export const REC_H = 32;
export const REC_W = 128;
const REC_MEAN = [0.694, 0.695, 0.693];
const REC_STD = [0.299, 0.296, 0.301];
/** Words wider than this (width / height) are read in overlapping parts. */
const CRITICAL_RATIO = 8;
const TARGET_RATIO = 6;
const SPLIT_OVERLAP = 0.5;

/** The word reader's alphabet ("french" in docTR); index 126 is the CTC blank. */
export const VOCAB =
  '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~°£€¥¢฿àâéèêëîïôùûüçÀÂÉÈÊËÎÏÔÙÛÜÇ';

// ---------------------------------------------------------------------------
// Resizing (bilinear with antialiasing when shrinking, like Pillow's BILINEAR)
// ---------------------------------------------------------------------------

interface Taps {
  start: Int32Array;
  count: Int32Array;
  weights: Float32Array;
  span: number;
}

function taps(inSize: number, outSize: number, from: number, length: number): Taps {
  const scale = length / outSize;
  const support = Math.max(1, scale);
  const span = Math.ceil(support) * 2 + 1;
  const start = new Int32Array(outSize);
  const count = new Int32Array(outSize);
  const weights = new Float32Array(outSize * span);
  for (let i = 0; i < outSize; i++) {
    const center = from + (i + 0.5) * scale;
    const lo = Math.max(0, Math.floor(center - support));
    const hi = Math.min(inSize, Math.ceil(center + support));
    let sum = 0;
    let n = 0;
    for (let j = lo; j < hi && n < span; j++, n++) {
      const w = Math.max(0, 1 - Math.abs((j + 0.5 - center) / support));
      weights[i * span + n] = w;
      sum += w;
    }
    if (sum > 0) for (let k = 0; k < n; k++) weights[i * span + k] /= sum;
    start[i] = lo;
    count[i] = n;
  }
  return { start, count, weights, span };
}

/**
 * Resizes the area (sx, sy, sw, sh) of an RGBA image to outW x outH and
 * writes it, normalised and channel-first, into `out` at offset `base`,
 * inside a plane of planeW x planeH starting at (px, py).
 */
function resizeInto(
  img: RgbaImage,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  outW: number,
  outH: number,
  out: Float32Array,
  base: number,
  planeW: number,
  planeH: number,
  px: number,
  py: number,
  mean: number[],
  std: number[],
  /** Blue first, as PaddleOCR's networks expect. */
  bgr = false,
) {
  const { data, width } = img;
  const tx = taps(img.width, outW, sx, sw);
  const ty = taps(img.height, outH, sy, sh);
  // Horizontal pass over only the rows the vertical pass will need.
  const rowLo = ty.start[0];
  const rowHi = ty.start[outH - 1] + ty.count[outH - 1];
  const rows = rowHi - rowLo;
  const tmp = new Float32Array(rows * outW * 3);
  for (let r = 0; r < rows; r++) {
    const rowBase = (r + rowLo) * width * 4;
    for (let i = 0; i < outW; i++) {
      let a = 0;
      let b = 0;
      let c = 0;
      const s = tx.start[i];
      const wBase = i * tx.span;
      for (let k = 0; k < tx.count[i]; k++) {
        const w = tx.weights[wBase + k];
        const p = rowBase + (s + k) * 4;
        a += data[p] * w;
        b += data[p + 1] * w;
        c += data[p + 2] * w;
      }
      const t = (r * outW + i) * 3;
      tmp[t] = a;
      tmp[t + 1] = b;
      tmp[t + 2] = c;
    }
  }
  const plane = planeW * planeH;
  const k0 = 1 / (255 * std[0]);
  const k1 = 1 / (255 * std[1]);
  const k2 = 1 / (255 * std[2]);
  const m0 = mean[0] / std[0];
  const m1 = mean[1] / std[1];
  const m2 = mean[2] / std[2];
  for (let j = 0; j < outH; j++) {
    const s = ty.start[j] - rowLo;
    const wBase = j * ty.span;
    for (let i = 0; i < outW; i++) {
      let a = 0;
      let b = 0;
      let c = 0;
      for (let k = 0; k < ty.count[j]; k++) {
        const w = ty.weights[wBase + k];
        const t = ((s + k) * outW + i) * 3;
        a += tmp[t] * w;
        b += tmp[t + 1] * w;
        c += tmp[t + 2] * w;
      }
      if (bgr) [a, c] = [c, a];
      const o = base + (py + j) * planeW + px + i;
      out[o] = Math.round(a) * k0 - m0;
      out[o + plane] = Math.round(b) * k1 - m1;
      out[o + 2 * plane] = Math.round(c) * k2 - m2;
    }
  }
}

function fillPadding(out: Float32Array, base: number, plane: number, mean: number[], std: number[]) {
  for (let ch = 0; ch < 3; ch++) out.fill(-mean[ch] / std[ch], base + ch * plane, base + (ch + 1) * plane);
}

// ---------------------------------------------------------------------------
// Finding words
// ---------------------------------------------------------------------------

export interface DetInput {
  tensor: Float32Array;
  /** Size of the image inside the padded square, in model pixels. */
  innerW: number;
  innerH: number;
  padLeft: number;
  padTop: number;
}

/** The text finder's input: the image fitted into a 1024 square, centred, padded with black. */
export function detInput(img: RgbaImage, area: PixelBox = { x0: 0, y0: 0, x1: img.width, y1: img.height }): DetInput {
  const w = area.x1 - area.x0;
  const h = area.y1 - area.y0;
  let innerW = DET_SIZE;
  let innerH = DET_SIZE;
  if (h / w > 1) innerW = Math.max(1, Math.floor(DET_SIZE / (h / w)));
  else if (h / w < 1) innerH = Math.max(1, Math.floor(DET_SIZE * (h / w)));
  const padLeft = Math.ceil((DET_SIZE - innerW) / 2);
  const padTop = Math.ceil((DET_SIZE - innerH) / 2);
  const tensor = new Float32Array(3 * DET_SIZE * DET_SIZE);
  fillPadding(tensor, 0, DET_SIZE * DET_SIZE, DET_MEAN, DET_STD);
  resizeInto(img, area.x0, area.y0, w, h, innerW, innerH, tensor, 0, DET_SIZE, DET_SIZE, padLeft, padTop, DET_MEAN, DET_STD);
  return { tensor, innerW, innerH, padLeft, padTop };
}

/**
 * Turns the text finder's output (one logit per model pixel) into word boxes
 * in the pixels of `area` of the source image.
 */
export function detBoxes(logits: Float32Array, input: DetInput, area: PixelBox): (PixelBox & { score: number })[] {
  const S = DET_SIZE;
  const prob = new Float32Array(S * S);
  const bin = new Uint8Array(S * S);
  for (let i = 0; i < S * S; i++) {
    const p = 1 / (1 + Math.exp(-logits[i]));
    prob[i] = p;
    bin[i] = p >= BIN_THRESH ? 1 : 0;
  }
  const opened = open3x3(bin, S, S);
  const comps = components(opened, S, S);
  const out: (PixelBox & { score: number })[] = [];
  const areaW = area.x1 - area.x0;
  const areaH = area.y1 - area.y0;
  for (const c of comps) {
    // OpenCV's boundingRect: x, y, w, h with w = max - min + 1.
    const x = c.minX;
    const y = c.minY;
    const w = c.maxX - c.minX + 1;
    const h = c.maxY - c.minY + 1;
    if (c.maxX - c.minX < 2 || c.maxY - c.minY < 2) continue;
    // Objectness: the mean probability over the box (the corners are x..x+w, y..y+h).
    const xa = Math.min(Math.max(x, 0), S - 1);
    const xb = Math.min(Math.max(x + w, 0), S - 1);
    const ya = Math.min(Math.max(y, 0), S - 1);
    const yb = Math.min(Math.max(y + h, 0), S - 1);
    let sum = 0;
    for (let yy = ya; yy <= yb; yy++) for (let xx = xa; xx <= xb; xx++) sum += prob[yy * S + xx];
    const score = sum / ((xb - xa + 1) * (yb - ya + 1));
    if (score < BOX_THRESH) continue;
    // Grow the shrunken text kernel back to the word's size.
    const d = (w * h * UNCLIP_RATIO) / (2 * (w + h));
    const ex0 = Math.floor(x - d);
    const ey0 = Math.floor(y - d);
    const ex1 = Math.ceil(x + w + d) + 1;
    const ey1 = Math.ceil(y + h + d) + 1;
    // Relative to the padded square, then to the image inside it.
    const rx0 = clamp01((ex0 / S - input.padLeft / S) * (S / input.innerW));
    const rx1 = clamp01((ex1 / S - input.padLeft / S) * (S / input.innerW));
    const ry0 = clamp01((ey0 / S - input.padTop / S) * (S / input.innerH));
    const ry1 = clamp01((ey1 / S - input.padTop / S) * (S / input.innerH));
    if (rx1 <= rx0 || ry1 <= ry0) continue;
    out.push({
      x0: area.x0 + rx0 * areaW,
      y0: area.y0 + ry0 * areaH,
      x1: area.x0 + rx1 * areaW,
      y1: area.y0 + ry1 * areaH,
      score,
    });
  }
  return out;
}

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Morphological opening with a 3x3 square (erode, then dilate). */
function open3x3(src: Uint8Array, W: number, H: number): Uint8Array {
  const er = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 1;
      for (let dy = -1; dy <= 1 && v; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue; // OpenCV's border for erosion counts as "on"
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= W) continue;
          if (!src[yy * W + xx]) {
            v = 0;
            break;
          }
        }
      }
      er[y * W + x] = v;
    }
  }
  const di = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 0;
      for (let dy = -1; dy <= 1 && !v; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= W) continue;
          if (er[yy * W + xx]) {
            v = 1;
            break;
          }
        }
      }
      di[y * W + x] = v;
    }
  }
  return di;
}

interface Comp {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** 8-connected blobs (what OpenCV's outer contours enclose). */
function components(bin: Uint8Array, W: number, H: number): Comp[] {
  const seen = new Uint8Array(W * H);
  const stack = new Int32Array(W * H);
  const out: Comp[] = [];
  for (let i = 0; i < W * H; i++) {
    if (!bin[i] || seen[i]) continue;
    let top = 0;
    stack[top++] = i;
    seen[i] = 1;
    const c: Comp = { minX: W, minY: H, maxX: -1, maxY: -1 };
    while (top) {
      const p = stack[--top];
      const x = p % W;
      const y = (p - x) / W;
      if (x < c.minX) c.minX = x;
      if (x > c.maxX) c.maxX = x;
      if (y < c.minY) c.minY = y;
      if (y > c.maxY) c.maxY = y;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= W) continue;
          const q = yy * W + xx;
          if (bin[q] && !seen[q]) {
            seen[q] = 1;
            stack[top++] = q;
          }
        }
      }
    }
    out.push(c);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Reading words
// ---------------------------------------------------------------------------

export interface WordCrop {
  /** Index of the word this part belongs to. */
  word: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * The pixel area of each word, as OnnxTR cuts it (rounded, end-inclusive),
 * with words much wider than tall cut into overlapping parts.
 */
export function wordCrops(img: RgbaImage, boxes: PixelBox[]): { crops: WordCrop[]; parts: { from: number; to: number; lastOverlap: number }[] } {
  const crops: WordCrop[] = [];
  const parts: { from: number; to: number; lastOverlap: number }[] = [];
  boxes.forEach((b, word) => {
    const x0 = Math.max(0, Math.round(b.x0));
    const y0 = Math.max(0, Math.round(b.y0));
    const x1 = Math.min(img.width, Math.round(b.x1) + 1);
    const y1 = Math.min(img.height, Math.round(b.y1) + 1);
    const w = x1 - x0;
    const h = y1 - y0;
    const from = crops.length;
    if (w <= 0 || h <= 0) {
      parts.push({ from, to: from, lastOverlap: 0 });
      return;
    }
    if (w / h > CRITICAL_RATIO) {
      const splitW = Math.max(1, Math.ceil(h * TARGET_RATIO));
      const overlapW = Math.max(0, Math.floor(splitW * SPLIT_OVERLAP));
      const starts: number[] = [];
      for (let s = 0; s <= w - splitW; s += splitW - overlapW) starts.push(s);
      if (starts[starts.length - 1] + splitW < w) starts.push(w - splitW);
      for (const s of starts) crops.push({ word, x0: x0 + s, y0, x1: x0 + s + splitW, y1 });
      const lastOverlap = starts.length > 1 ? (starts[starts.length - 2] + splitW - starts[starts.length - 1]) / splitW : 0;
      parts.push({ from, to: crops.length, lastOverlap });
    } else {
      crops.push({ word, x0, y0, x1, y1 });
      parts.push({ from, to: crops.length, lastOverlap: 0 });
    }
  });
  return { crops, parts };
}

/** The word reader's input for a batch of crops: each fitted into 32 x 128, padded on the right/bottom. */
export function recInput(img: RgbaImage, crops: WordCrop[]): Float32Array {
  const plane = REC_H * REC_W;
  const out = new Float32Array(crops.length * 3 * plane);
  crops.forEach((c, n) => {
    const base = n * 3 * plane;
    fillPadding(out, base, plane, REC_MEAN, REC_STD);
    const w = c.x1 - c.x0;
    const h = c.y1 - c.y0;
    let tw = REC_W;
    let th = REC_H;
    const target = REC_H / REC_W;
    const actual = h / w;
    if (actual > target) tw = Math.max(1, Math.floor(REC_H / actual));
    else if (actual < target) th = Math.max(1, Math.floor(REC_W * actual));
    resizeInto(img, c.x0, c.y0, w, h, tw, th, out, base, REC_W, REC_H, 0, 0, REC_MEAN, REC_STD);
  });
  return out;
}

// ---------------------------------------------------------------------------
// Reading Hindi words
// ---------------------------------------------------------------------------

/**
 * The word reader above only knows Latin letters. Shown a Hindi word it still
 * answers, with nonsense it is not sure about ("RTSHT", 15%). That is the sign
 * to try the Hindi reader: on our test cards 95 in 100 Hindi words read below
 * this confidence, and 1 in 100 English ones.
 */
export const HINDI_SUSPECT = 0.6;
/** On a page already known to hold Hindi, anything less sure than this is tried too. */
export const HINDI_LIKELY = 0.92;
/** On a line already known to hold Hindi, anything less sure than this is tried too. */
export const HINDI_NEIGHBOUR = 0.99;
/** A Hindi reading less sure than this is not used. */
const HINDI_MIN_CONFIDENCE = 0.6;

const HINDI_H = 48;
const HINDI_MIN_W = 320;
/** Longest strip the Hindi reader is given; a longer one is squeezed to fit. */
const HINDI_MAX_W = 1600;
const HALF = [0.5, 0.5, 0.5];

/** The Hindi reader's input for a batch of words: each 48 high, side by side in one width, padded with grey. */
export function hindiInput(img: RgbaImage, boxes: PixelBox[]): { data: Float32Array; width: number } {
  const crops = boxes.map((b) => {
    // The finder leaves a little room above and below; the reader does best without it.
    const trim = 0.05 * (b.y1 - b.y0);
    const x0 = Math.max(0, Math.round(b.x0));
    const y0 = Math.max(0, Math.round(b.y0 + trim));
    const x1 = Math.min(img.width, Math.round(b.x1) + 1);
    const y1 = Math.min(img.height, Math.round(b.y1 - trim) + 1);
    const w = Math.max(1, x1 - x0);
    const h = Math.max(1, y1 - y0);
    return { x0: Math.min(x0, img.width - 1), y0: Math.min(y0, img.height - 1), w, h, tw: Math.min(HINDI_MAX_W, Math.max(8, Math.round((HINDI_H * w) / h))) };
  });
  const width = Math.max(HINDI_MIN_W, ...crops.map((c) => Math.ceil(c.tw / 8) * 8));
  const plane = HINDI_H * width;
  const data = new Float32Array(crops.length * 3 * plane);
  crops.forEach((c, n) => resizeInto(img, c.x0, c.y0, c.w, c.h, c.tw, HINDI_H, data, n * 3 * plane, width, HINDI_H, 0, 0, HALF, HALF, true));
  return { data, width };
}

/** Best-path CTC decoding of the Hindi reader's output, which is already in probabilities; class 0 is the blank. */
export function hindiDecode(probs: Float32Array, n: number, steps: number, classes: number): { text: string; confidence: number }[] {
  const out: { text: string; confidence: number }[] = [];
  for (let i = 0; i < n; i++) {
    let text = '';
    let sum = 0;
    let count = 0;
    let prev = 0;
    for (let t = 0; t < steps; t++) {
      const base = (i * steps + t) * classes;
      let best = 0;
      for (let c = 1; c < classes; c++) if (probs[base + c] > probs[base + best]) best = c;
      if (best !== 0 && best !== prev) {
        text += HINDI_VOCAB[best] ?? '';
        sum += probs[base + best];
        count++;
      }
      prev = best;
    }
    out.push({ text, confidence: count ? sum / count : 0 });
  }
  return out;
}

/** Whether a reading by the Hindi reader is really Hindi, and sure enough to use. */
export function isHindiReading(r: { text: string; confidence: number }): boolean {
  const hindi = (r.text.match(/[\u0900-\u097f]/g) ?? []).length;
  const latin = (r.text.match(/[A-Za-z]/g) ?? []).length;
  return hindi > 0 && hindi > latin && r.confidence >= HINDI_MIN_CONFIDENCE;
}

/** Best-path CTC decoding; a word's confidence is its least sure letter. */
export function ctcDecode(logits: Float32Array, n: number, steps: number, classes: number): { text: string; confidence: number }[] {
  const blank = classes - 1;
  const out: { text: string; confidence: number }[] = [];
  for (let i = 0; i < n; i++) {
    let text = '';
    let conf = 1;
    let prev = -1;
    let runProb = 0;
    const flush = () => {
      if (prev >= 0 && prev !== blank) {
        text += VOCAB[prev] ?? '';
        conf = Math.min(conf, runProb);
      }
    };
    for (let t = 0; t < steps; t++) {
      const base = (i * steps + t) * classes;
      let best = 0;
      let bestV = -Infinity;
      for (let c = 0; c < classes; c++) {
        const v = logits[base + c];
        if (v > bestV) {
          bestV = v;
          best = c;
        }
      }
      let denom = 0;
      for (let c = 0; c < classes; c++) denom += Math.exp(logits[base + c] - bestV);
      const p = 1 / denom;
      if (best !== prev) {
        flush();
        prev = best;
        runProb = p;
      } else runProb = Math.max(runProb, p);
    }
    flush();
    out.push({ text, confidence: text ? conf : 0 });
  }
  return out;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

/** Joins the readings of two overlapping parts of one word (OnnxTR's merge_strings). */
export function mergeStrings(a: string, b: string, overlapRatio: number): string {
  const ratio = Math.min(Math.max(overlapRatio, 0), 1);
  if (Math.min(a.length, b.length) <= 1) return a + b;
  // The last letter of a and the first of b may be cut off at the edge.
  const aCrop = a.slice(0, -1);
  const bCrop = b.slice(1);
  const maxOverlap = Math.min(aCrop.length, bCrop.length);
  const expected = b.length * ratio - 2;
  let bestCost = Math.max(expected, 0) + 1;
  let bestI = 0;
  let bestJ = 0;
  let bestDist = Infinity;
  const order = Array.from({ length: maxOverlap }, (_, k) => k + 1).sort((p, q) => Math.abs(p - expected) - Math.abs(q - expected) || q - p);
  for (const i of order) {
    const lengthCost = Math.abs(i - expected);
    if (lengthCost > bestCost) break;
    for (let j = Math.max(1, i - 2); j <= Math.min(bCrop.length, i + 2); j++) {
      const fixed = lengthCost + 0.25 * Math.abs(i - j);
      const cutoff = Math.min(Math.floor(0.8 * Math.max(i, j)), Math.floor(bestCost - fixed));
      if (cutoff < Math.abs(i - j)) continue;
      const dist = levenshtein(aCrop.slice(-i), bCrop.slice(0, j));
      if (dist > cutoff) continue;
      const cost = dist + fixed;
      if (cost < bestCost || (cost === bestCost && (dist < bestDist || (dist === bestDist && i > bestI)))) {
        bestCost = cost;
        bestI = i;
        bestJ = j;
        bestDist = dist;
      }
    }
  }
  if (bestI === 0) return b.length * ratio < 1 ? a + b : aCrop + bCrop;
  // Take the left half of the overlap from a and the right half from b: letters
  // near a part's edge are the least reliable.
  const tail = aCrop.slice(-bestI);
  const head = bCrop.slice(0, bestJ);
  const half = Math.ceil(tail.length / 2);
  const headCut = Math.round((half / tail.length) * head.length);
  return aCrop.slice(0, aCrop.length - bestI) + tail.slice(0, half) + head.slice(headCut) + bCrop.slice(bestJ);
}

export function mergeParts(readings: { text: string; confidence: number }[], parts: { from: number; to: number; lastOverlap: number }[]) {
  return parts.map(({ from, to, lastOverlap }) => {
    const rs = readings.slice(from, to);
    if (rs.length === 0) return { text: '', confidence: 0 };
    if (rs.length === 1) return rs[0];
    let text = rs[0].text;
    for (let i = 1; i < rs.length; i++) text = mergeStrings(text, rs[i].text, i === rs.length - 1 ? lastOverlap : SPLIT_OVERLAP);
    const confs = rs.filter((r) => r.text).map((r) => r.confidence);
    return { text, confidence: confs.length ? Math.min(...confs) : 0 };
  });
}

// ---------------------------------------------------------------------------
// Lines
// ---------------------------------------------------------------------------

export interface ReadWord extends PixelBox {
  text: string;
  confidence: number;
}

/**
 * Puts words into reading order and marks the last word of each line. Words
 * share a line when they overlap vertically by more than half the smaller
 * height; a gap wider than three line-heights starts a new line (another
 * column of a form or a card).
 */
export function toLines(words: ReadWord[]): (ReadWord & { endOfLine: boolean })[] {
  const sorted = [...words].sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2);
  const lines: ReadWord[][] = [];
  for (const w of sorted) {
    const h = w.y1 - w.y0;
    let placed = false;
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 4) && !placed; i--) {
      const line = lines[i];
      const ly0 = median(line.map((x) => x.y0));
      const ly1 = median(line.map((x) => x.y1));
      const overlap = Math.min(ly1, w.y1) - Math.max(ly0, w.y0);
      if (overlap > 0.5 * Math.min(h, ly1 - ly0)) {
        line.push(w);
        placed = true;
      }
    }
    if (!placed) lines.push([w]);
  }
  const out: (ReadWord & { endOfLine: boolean })[] = [];
  const segments: ReadWord[][] = [];
  for (const line of lines) {
    line.sort((a, b) => a.x0 - b.x0);
    const lineH = median(line.map((x) => x.y1 - x.y0));
    let seg: ReadWord[] = [];
    for (const w of line) {
      if (seg.length && w.x0 - seg[seg.length - 1].x1 > 3 * lineH) {
        segments.push(seg);
        seg = [];
      }
      seg.push(w);
    }
    if (seg.length) segments.push(seg);
  }
  for (const seg of segments) seg.forEach((w, i) => out.push({ ...w, endOfLine: i === seg.length - 1 }));
  return out;
}

function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/**
 * Areas to look for text in. The whole image is always one. In a thorough
 * read (the deeper scan), a big image is also looked at in overlapping tiles
 * near full resolution, which finds small print the whole-image view shrinks
 * away.
 */
export function detAreas(width: number, height: number, thorough: boolean): { area: PixelBox; tile: boolean }[] {
  const out: { area: PixelBox; tile: boolean }[] = [{ area: { x0: 0, y0: 0, x1: width, y1: height }, tile: false }];
  const TILE = 1280;
  const OVERLAP = 320;
  if (!thorough || Math.max(width, height) <= TILE * 1.2) return out;
  const startsFor = (len: number) => {
    if (len <= TILE) return [0];
    const s: number[] = [];
    for (let p = 0; p + TILE < len; p += TILE - OVERLAP) s.push(p);
    s.push(len - TILE);
    return s;
  };
  for (const y of startsFor(height)) for (const x of startsFor(width)) out.push({ area: { x0: x, y0: y, x1: Math.min(width, x + TILE), y1: Math.min(height, y + TILE) }, tile: true });
  return out;
}

function overlapOfSmaller(a: PixelBox, b: PixelBox) {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (w <= 0 || h <= 0) return 0;
  const sa = (a.x1 - a.x0) * (a.y1 - a.y0);
  const sb = (b.x1 - b.x0) * (b.y1 - b.y0);
  return (w * h) / Math.min(sa, sb);
}

/**
 * Combines the word boxes found in the whole image and in its tiles. A box
 * that touches a tile's inner edge may be a cut-off word, so it's dropped (the
 * neighbouring tile or the whole-image view has it whole). The whole-image
 * view's boxes are kept as they are; a tile only adds words where the whole
 * view found nothing, so a thorough read never loses what a normal one finds.
 */
export function combineAreas(found: { area: PixelBox; tile: boolean; boxes: PixelBox[] }[], width: number, height: number): PixelBox[] {
  const fine: PixelBox[] = [];
  const coarse: PixelBox[] = [];
  for (const f of found) {
    for (const b of f.boxes) {
      if (!f.tile) {
        coarse.push(b);
        continue;
      }
      const edge = 3;
      const cut =
        (f.area.x0 > 0 && b.x0 <= f.area.x0 + edge) ||
        (f.area.y0 > 0 && b.y0 <= f.area.y0 + edge) ||
        (f.area.x1 < width && b.x1 >= f.area.x1 - edge) ||
        (f.area.y1 < height && b.y1 >= f.area.y1 - edge);
      if (!cut) fine.push(b);
    }
  }
  // The whole-image view decides; tiles only add words it found nothing at.
  const kept: PixelBox[] = [...coarse];
  for (const b of fine) if (!kept.some((k) => overlapOfSmaller(k, b) > 0.2)) kept.push(b);
  return kept;
}

/**
 * Joins boxes on one line that overlap each other. The text finder sometimes
 * cuts one long token in two at a dot or an "@" (an email, a web address), and
 * gives both halves a margin, so they overlap: read apart, the halves come back
 * with a letter doubled at the seam ("name@e example.com"). Read as one box,
 * the token comes back whole. Ordinary words never overlap: there's a space
 * between them.
 */
export function joinOverlapping(boxes: PixelBox[]): { boxes: PixelBox[]; joins: { joined: number; pieces: [PixelBox, PixelBox] }[] } {
  const sorted = [...boxes].sort((a, b) => a.x0 - b.x0);
  const used = new Set<number>();
  const out: PixelBox[] = [];
  const joins: { joined: number; pieces: [PixelBox, PixelBox] }[] = [];
  for (let i = 0; i < sorted.length; i++) {
    if (used.has(i)) continue;
    const a = sorted[i];
    let joined: PixelBox = a;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if (b.x0 >= a.x1) break;
      if (used.has(j)) continue;
      const h = Math.min(a.y1 - a.y0, b.y1 - b.y0);
      const vOverlap = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (vOverlap <= 0.6 * h) continue;
      const box = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
      // Only two pieces of one token: on a noisy photocopy whole lines of
      // swollen word boxes touch, and joining those would lose the spaces.
      if ((box.x1 - box.x0) / (box.y1 - box.y0) > 16) continue;
      joined = box;
      used.add(j);
      joins.push({ joined: out.length, pieces: [a, b] });
      break;
    }
    out.push(joined);
  }
  return { boxes: out, joins };
}

/**
 * Whether two overlapping boxes were really one token. On a photocopy, the
 * boxes of two words ("ASHA" "TESTUSER") can swell into each other too; read
 * as one they lose their space. A real split token has its seam at a joining
 * character, so the joined reading is kept only when it holds one.
 */
export function keepJoined(joinedText: string): boolean {
  return /[@./_-]/.test(joinedText.slice(1, -1));
}
