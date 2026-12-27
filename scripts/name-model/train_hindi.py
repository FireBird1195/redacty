"""
Trains the Hindi name finder: is this Devanagari word part of a person's name?

Run:  python3 scripts/name-model/train_hindi.py   (needs numpy; about a minute)

It downloads one public dataset into a cache folder, trains a logistic
regression, and writes:
  - src/detect/hindiNameWeights.ts        the weights the site ships
  - tests/scorecard/heldout-hindi-names.json  names the model never saw, for
    the scorecard to plant in made-up documents
  - tests/unit/hindiNames.vectors.json    a few lines and their Python scores,
    so a unit test can check the browser code gives the same answers

Training data: Naamapadam, Hindi part (AI4Bharat, CC0-1.0), 985,787 news
sentences with people, places and organisations marked. Nothing from users.
The human-checked test part (866 sentences) is only used to measure.

What the model sees for each word: its own letter pieces (1 to 4 letters), the
whole word, and the two words before and after it. The context is what tells
"गांधी" the person from "गांधी नगर" the neighbourhood.

News sentences are not forms, so most examples are cut down to short pieces
the way a form or a card shows them: a name alone on its line, a heading, half
a sentence. Without that the model leans on sentence words that cards lack.
"""

import base64
import json
import os
import random
import re
import urllib.request
import zipfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
CACHE = Path(os.environ.get("NAME_DATA_CACHE", "/tmp/redacty-name-data"))
CACHE.mkdir(parents=True, exist_ok=True)
URL = "https://huggingface.co/datasets/ai4bharat/naamapadam/resolve/9d4f21ac57d11ed4f9ea64854fdc9f5618e61acc/data/hi_IndicNER_v1.0.zip"

BITS = int(os.environ.get("HINDI_MODEL_BITS", "16"))
BUCKETS = 1 << BITS
MAX_N = 4
SENTENCES = int(os.environ.get("HINDI_MODEL_SENTENCES", "300000"))
SEED = 20261227

# Kept in step with src/detect/hindiNames.ts.
TITLES = set("श्री श्रीमती श्रीमान सुश्री कुमारी कु डॉ डॉक्टर डा स्व स्वर्गीय मो पं पंडित प्रो".split())
WORD = re.compile(r"[\u0900-\u0963\u0970-\u097f\u200c\u200d]+")
NUKTA = {"\u0958": "क", "\u0959": "ख", "\u095a": "ग", "\u095b": "ज", "\u095c": "ड", "\u095d": "ढ", "\u095e": "फ", "\u095f": "य"}


def fold(word: str) -> str:
    """One spelling for the common variants: dots under letters, joiners, ँ and ं."""
    word = "".join(NUKTA.get(c, c) for c in word)
    return re.sub("[\u093c\u200c\u200d]", "", word).replace("ँ", "ं").replace("ाॅ", "ॉ")


def fnv1a(s: str) -> int:
    h = 0x811C9DC5
    for c in s:
        h ^= ord(c)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h % BUCKETS


def own_features(w: str) -> list[int]:
    s = f"^{w}$"
    return [fnv1a(s[i : i + n]) for n in range(1, MAX_N + 1) for i in range(len(s) - n + 1)][:60] + [fnv1a("w=" + w)]


# Slots around the word: two before, two after.
SLOTS = ("a", "b", "c", "d")


def load():
    path = CACHE / "hi_IndicNER_v1.0.zip"
    if not path.exists():
        urllib.request.urlretrieve(URL, path)
    z = zipfile.ZipFile(path)
    rnd = random.Random(SEED)
    train = []
    with z.open("hi_train.json") as f:
        for line in f:
            if rnd.random() < SENTENCES / 985_787:
                train.append(json.loads(line))
    with z.open("hi_test.json") as f:
        test = [json.loads(line) for line in f]
    return train, test


def tokens(d):
    """(word or None, label): None for digits, punctuation and Latin words."""
    out = []
    for w, t in zip(d["words"], d["ner"]):
        out.append((fold(w) if WORD.fullmatch(w) else None, 1 if t.endswith("PER") else 0))
    return out


def pieces(toks, rnd):
    """Cuts a sentence into the short pieces a form would show."""
    r = rnd.random()
    if r < 0.35 or len(toks) < 4:
        return [toks]
    out = []
    i = 0
    while i < len(toks):
        if toks[i][1]:
            j = i
            while j < len(toks) and toks[j][1]:
                j += 1
            out.append(toks[i:j])  # the name on its own
            i = j
        else:
            n = rnd.randint(1, 6)
            j = i
            while j < len(toks) and j - i < n and not toks[j][1]:
                j += 1
            out.append(toks[i:j])
            i = j
    return out


class Vocab:
    def __init__(self):
        self.ids = {"": 0, "#": 1}
        self.words = ["", "#"]

    def __getitem__(self, w):
        k = self.ids.get(w)
        if k is None:
            k = self.ids[w] = len(self.words)
            self.words.append(w)
        return k


def windows(lines, vocab):
    """One row per word: its id and the ids of the two words either side ("" past the end, "#" for digits and marks)."""
    rows, ys = [], []
    for toks in lines:
        ids = [0, 0] + [vocab["#" if w is None else w] for w, _ in toks] + [0, 0]
        for k, (w, y) in enumerate(toks):
            if w is None or w in TITLES:
                continue
            rows.append((ids[k + 2], ids[k], ids[k + 1], ids[k + 3], ids[k + 4]))
            ys.append(y)
    return np.array(rows, dtype=np.int32), np.array(ys, dtype=np.float32)


def tables(vocab):
    """Feature ids per word: its own pieces (padded), and its id in each context slot."""
    own = [own_features(w) for w in vocab.words]
    width = 32
    t = np.full((len(own), width), BUCKETS, dtype=np.int32)
    for i, f in enumerate(own):
        f = f[-1:] + f[:-1]
        t[i, : min(width, len(f))] = f[:width]
    ctx = np.array([[fnv1a(s + "=" + w) for s in SLOTS] for w in vocab.words], dtype=np.int32)
    return t, ctx


def feats(rows, own, ctx):
    return np.concatenate([own[rows[:, 0]]] + [ctx[rows[:, k + 1], k][:, None] for k in range(4)], axis=1)


def train(rows, y, own, ctx, epochs=3, lr=0.02, batch=4096):
    rng = np.random.default_rng(SEED)
    w = np.zeros(BUCKETS + 1)
    m, v = np.zeros_like(w), np.zeros_like(w)
    b = mb = vb = 0.0
    t = 0
    steps = epochs * (len(y) // batch)
    for _ in range(epochs):
        order = rng.permutation(len(y))
        for s in range(0, len(y) - batch, batch):
            idx = order[s : s + batch]
            f = feats(rows[idx], own, ctx)
            p = 1 / (1 + np.exp(-(w[f].sum(1) + b)))
            d = p - y[idx]
            g = np.bincount(f.ravel(), weights=np.repeat(d, f.shape[1]), minlength=BUCKETS + 1) / batch + 2e-7 * w
            t += 1
            rate = lr * (1 - t / (steps + 1))
            m = 0.9 * m + 0.1 * g
            v = 0.999 * v + 0.001 * g * g
            w -= rate * (m / (1 - 0.9**t)) / (np.sqrt(v / (1 - 0.999**t)) + 1e-8)
            w[BUCKETS] = 0
            mb = 0.9 * mb + 0.1 * d.mean()
            vb = 0.999 * vb + 0.001 * d.mean() ** 2
            b -= rate * (mb / (1 - 0.9**t)) / (np.sqrt(vb / (1 - 0.999**t)) + 1e-8)
    return w, b


def quantize(w):
    # The few largest weights are clipped, so the many small ones keep detail.
    scale = float(np.quantile(np.abs(w[w != 0]), 0.9995) / 127)
    q = np.clip(np.round(w / scale), -127, 127).astype(np.int8)
    q[BUCKETS] = 0
    return q, scale


def main():
    data, test = load()
    rnd = random.Random(SEED)

    # Names kept out of training: single name words seen a few times, almost always as a name.
    first, last, other = {}, {}, {}
    for d in data:
        toks = tokens(d)
        for i, (w, y) in enumerate(toks):
            if w is None:
                continue
            if not y:
                other[w] = other.get(w, 0) + 1
            elif i + 1 < len(toks) and toks[i + 1][1]:
                if i == 0 or not toks[i - 1][1]:
                    first[w] = first.get(w, 0) + 1
            elif i and toks[i - 1][1]:
                last[w] = last.get(w, 0) + 1
    ok = lambda c, w: 4 <= c[w] <= 200 and other.get(w, 0) <= 0.05 * c[w] and 3 <= len(w) <= 10 and w not in TITLES
    given = sorted(w for w in first if ok(first, w) and first[w] > 4 * last.get(w, 0))
    sur = sorted(w for w in last if ok(last, w) and last[w] > 4 * first.get(w, 0))
    rnd.shuffle(given)
    rnd.shuffle(sur)
    held_given, held_sur = sorted(given[:150]), sorted(sur[:150])
    held = set(held_given) | set(held_sur)
    print(f"{len(data)} sentences; held out {len(held)} of {len(given) + len(sur)} rarer name words")

    lines = []
    for d in data:
        toks = tokens(d)
        if not any(w in held for w, _ in toks):
            lines += pieces(toks, rnd)
    vocab = Vocab()
    rows, y = windows(lines, vocab)
    own, ctx = tables(vocab)
    print(f"{len(y)} words, {y.mean():.1%} in names")
    w, b = train(rows, y, own, ctx)
    q, scale = quantize(w)
    qf = q.astype(np.float64) * scale

    def report(label, lines_, weights):
        fresh = Vocab()  # only these lines' words, so the tables stay small
        r, yy = windows(lines_, fresh)
        o, c = tables(fresh)
        p = 1 / (1 + np.exp(-(weights[feats(r, o, c)].sum(1) + b)))
        for th in (0.3, 0.5, 0.7, 0.9):
            hit = p >= th
            tp = (hit & (yy == 1)).sum()
            print(f"  {label} @ {th}: recall {tp / max(1, (yy == 1).sum()):.1%}, precision {tp / max(1, hit.sum()):.1%}, false alarms on {(hit & (yy == 0)).sum() / max(1, (yy == 0).sum()):.2%} of other words")

    full = [tokens(d) for d in test]
    report("human-checked news", full, w)
    report("human-checked news, 1-byte weights", full, qf)
    r2 = random.Random(1)
    cut = [p for d in full for p in pieces(d, r2)]
    report("the same, cut into form-like pieces", cut, qf)
    report("held-out names alone on a line", [[(a, 1), (c, 1)] for a, c in zip(held_given, held_sur)], qf)

    def score(line):
        toks = [fold(x) if WORD.fullmatch(x) else None for x in line.split()]
        fresh = Vocab()
        r, _ = windows([[(t, 0) for t in toks]], fresh)
        o, c = tables(fresh)
        return [round(float(x), 6) for x in 1 / (1 + np.exp(-(qf[feats(r, o, c)].sum(1) + b)))]

    blob = base64.b64encode(q[:BUCKETS].tobytes()).decode()
    out = ROOT / "src/detect/hindiNameWeights.ts"
    head = f"""// Generated by scripts/name-model/train_hindi.py. Do not edit by hand.
// A logistic regression over the letters of a Hindi word and the two words
// either side, hashed (FNV-1a) into {BUCKETS} buckets, stored as signed bytes.
// Trained only on Naamapadam (AI4Bharat, CC0-1.0); see the script.
export const BUCKETS = {BUCKETS};
export const MAX_N = {MAX_N};
export const SCALE = {scale!r};
export const BIAS = {float(b)!r};
export const WEIGHTS_B64 =
"""
    parts = [blob[i : i + 4000] for i in range(0, len(blob), 4000)]
    out.write_text(head + " +\n".join(f"  '{p}'" for p in parts) + ";\n")
    print(f"wrote {out.relative_to(ROOT)} ({out.stat().st_size} bytes)")

    probe = ["सुनीता शर्मा", "गांधी नगर", "महात्मा गांधी", "भारत सरकार", "निवास प्रमाण पत्र", "खाता संख्या 1234", "ज़ाहिद अंसारी के पुत्र", "आवेदक रमेश यादव ने", f"{held_given[0]} {held_sur[0]}"]
    (ROOT / "tests/unit/hindiNames.vectors.json").write_text(json.dumps({x: score(x) for x in probe}, ensure_ascii=False, indent=1) + "\n")
    print(json.dumps({x: score(x) for x in probe}, ensure_ascii=False))
    note = "Hindi name words held out of the Hindi name finder's training. Used only to build made-up documents."
    (ROOT / "tests/scorecard/heldout-hindi-names.json").write_text(json.dumps({"note": note, "given": held_given, "surnames": held_sur}, ensure_ascii=False, indent=1) + "\n")


if __name__ == "__main__":
    main()
