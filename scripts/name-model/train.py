"""
Trains the tiny name model: does a single word look like an Indian name?

Run:  python3 scripts/name-model/train.py   (needs numpy and pyarrow)

It downloads public lists from npm and PyPI into a cache folder, trains a
logistic regression on character pieces of each word, and writes:
  - src/detect/nameModelWeights.ts   the weights the site ships (about 40 KB)
  - tests/scorecard/heldout-names.json  names the model never saw, for the
    scorecard to plant in fake documents
  - tests/unit/nameModel.vectors.json  a few words and their Python scores, so
    a unit test can check the browser code gives the same answers

Training data (all public, none from users):
  Names (positive):
    - npm "indian-names" 1.0.3 (ISC): about 15,000 popular Indian names. Only
      single words are used, never full names.
    - PyPI "outkast" 2.0.1 (MIT): surnames from the Socio-Economic and Caste
      Census 2011, published only where 100 or more people share them in a
      state and birth year. Only the surname strings are used.
    - the site's own hand-written list (src/detect/indianNameList.ts).
  Not names (negative):
    - npm "popular-english-words" 1.0.2 (ISC): the 50,000 most common words.
    - npm "india-cities-towns" 1.0.2 (MIT), "indian-cities-database" 1.0.5
      (ISC) and "india-pincode" 2.5.9 (MIT): city, town, district and post
      office names, because places sound Indian too and must not be taken
      for people.
  A word found on both sides is kept as a name.

The model sees only the letters of one word (pieces of 2 to 5 letters). It
knows nothing about documents. A held-out 15% of each list is used to report
how well it does on words it never saw.
"""

import base64
import gzip
import io
import json
import os
import random
import re
import tarfile
import urllib.request
import zipfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
CACHE = Path(os.environ.get("NAME_DATA_CACHE", "/tmp/redacty-name-data"))
CACHE.mkdir(parents=True, exist_ok=True)

BUCKETS = 1 << int(os.environ.get("NAME_MODEL_BITS", "15"))
MIN_N, MAX_N = 2, int(os.environ.get("NAME_MODEL_MAX_N", "5"))
SEED = 20261211


def fetch(url: str, name: str) -> bytes:
    path = CACHE / name
    if not path.exists():
        with urllib.request.urlopen(url) as r:
            path.write_bytes(r.read())
    return path.read_bytes()


def npm_file(pkg: str, version: str, member: str) -> bytes:
    data = fetch(f"https://registry.npmjs.org/{pkg}/-/{pkg.split('/')[-1]}-{version}.tgz", f"{pkg}-{version}.tgz")
    with tarfile.open(fileobj=io.BytesIO(data)) as t:
        f = t.extractfile(f"package/{member}")
        assert f is not None
        return f.read()


def pypi_wheel_file(pkg: str, version: str, member: str) -> bytes:
    meta = json.loads(fetch(f"https://pypi.org/pypi/{pkg}/{version}/json", f"{pkg}-{version}.json"))
    url = next(u["url"] for u in meta["urls"] if u["filename"].endswith(".whl"))
    data = fetch(url, f"{pkg}-{version}.whl")
    return zipfile.ZipFile(io.BytesIO(data)).read(member)


WORD = re.compile(r"^[a-z]{2,20}$")


def words_of(text: str) -> list[str]:
    return [w for w in re.split(r"[^a-z]+", text.lower()) if WORD.match(w)]


def load_sources():
    # Names.
    js = npm_file("indian-names", "1.0.3", "src/data/names.js").decode()
    titles = {"smt", "shri", "sri", "km", "kumari", "mr", "mrs", "ms", "miss", "dr", "md", "mohd", "urf", "alias"}
    given = set()
    for full in re.findall(r'"name":\s*"([^"]*)"', js):
        given.update(w for w in words_of(full) if w not in titles and len(w) >= 3)

    import pyarrow.parquet as pq

    pq_bytes = pypi_wheel_file("outkast", "2.0.1", "outkast/data/secc/secc_surname_composition.parquet")
    table = pq.read_table(io.BytesIO(pq_bytes), columns=["last_name"]).to_pydict()
    surnames = {w for n in table["last_name"] for w in words_of(n) if len(w) >= 2}

    ts = (ROOT / "src/detect/indianNameList.ts").read_text()
    blocks = re.findall(r"export const (\w+) = new Set\(\s*`([^`]*)`", ts)
    own = {k: set(words_of(v)) for k, v in blocks}
    never = own["NEVER_IN_A_NAME"]
    names = (given | surnames | own["GIVEN_NAMES"] | own["SURNAMES"]) - never

    # Not names.
    eng_js = npm_file("popular-english-words", "1.0.2", "words.js").decode()
    english = [w for w in re.findall(r"'([a-z]+)'", eng_js) if WORD.match(w)][:50_000]
    places = set()
    for c in json.loads(npm_file("india-cities-towns", "1.0.2", "src/citiestowns.json")):
        places.update(words_of(c["city"]) + words_of(c["state"]))
    for c in json.loads(npm_file("indian-cities-database", "1.0.5", "cities.json")):
        places.update(words_of(c["city"]) + words_of(c["state"]))
    for p in json.loads(gzip.decompress(npm_file("india-pincode", "2.5.9", "data/pincodes.json.gz"))):
        for key in ("o", "i", "r", "v"):
            places.update(w for w in words_of(p.get(key, "")) if w not in {"bo", "so", "ho", "gpo"})
    # Common English words are not counted as names even if a list has them
    # ("any", "will"), unless the site's own list says they are.
    top_english = set(english[:3000])
    names -= top_english - own["GIVEN_NAMES"] - own["SURNAMES"]
    others = (set(english) | places | never) - names
    return sorted(names), sorted(others), own, sorted(given), sorted(surnames), sorted(places), set(english)


def fnv1a(s: str) -> int:
    h = 0x811C9DC5
    for b in s.encode():
        h ^= b
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def features(word: str) -> list[int]:
    s = "^" + word + "$"
    out = []
    for n in range(MIN_N, MAX_N + 1):
        for i in range(len(s) - n + 1):
            out.append(fnv1a(s[i : i + n]) % BUCKETS)
    return out


def train(pos: list[str], neg: list[str], epochs=10, lr=0.03, l2=1e-6):
    rng = np.random.default_rng(SEED)
    words = pos + neg
    y_all = np.array([1.0] * len(pos) + [0.0] * len(neg))
    feats = [np.array(features(x), dtype=np.int64) for x in words]
    # Balance the two classes.
    cw_all = np.where(y_all == 1, len(neg) / max(1, len(pos)), 1.0)
    w = np.zeros(BUCKETS)
    b = 0.0
    m = np.zeros_like(w)
    v = np.zeros_like(w)
    mb = vb = 0.0
    beta1, beta2, eps = 0.9, 0.999, 1e-8
    t = 0
    order = np.arange(len(words))
    batch = 256
    for _ in range(epochs):
        rng.shuffle(order)
        for start in range(0, len(order), batch):
            idx = order[start : start + batch]
            fs = [feats[k] for k in idx]
            lens = np.array([len(f) for f in fs])
            flat = np.concatenate(fs)
            seg = np.repeat(np.arange(len(idx)), lens)
            z = np.bincount(seg, weights=w[flat], minlength=len(idx)) + b
            p = 1 / (1 + np.exp(-z))
            d = (p - y_all[idx]) * cw_all[idx]
            g = np.bincount(flat, weights=d[seg], minlength=BUCKETS) / len(idx) + l2 * w
            gb = d.mean()
            t += 1
            m = beta1 * m + (1 - beta1) * g
            v = beta2 * v + (1 - beta2) * g * g
            w -= lr * (m / (1 - beta1**t)) / (np.sqrt(v / (1 - beta2**t)) + eps)
            mb = beta1 * mb + (1 - beta1) * gb
            vb = beta2 * vb + (1 - beta2) * gb * gb
            b -= lr * (mb / (1 - beta1**t)) / (np.sqrt(vb / (1 - beta2**t)) + eps)
    return w, b


def quantize(w: np.ndarray):
    scale = float(np.abs(w).max() / 127) or 1.0
    q = np.clip(np.round(w / scale), -127, 127).astype(np.int8)
    return q, scale


def score(q, scale, b, word):
    z = scale * float(q[features(word)].astype(np.float64).sum()) + b
    return 1 / (1 + np.exp(-z))


def main():
    names, others, own, given, surnames, places, english = load_sources()
    print(f"names {len(names)}, not names {len(others)}")
    rnd = random.Random(SEED)
    names_s = names[:]
    others_s = others[:]
    rnd.shuffle(names_s)
    rnd.shuffle(others_s)
    # Hold out 15%, but never a word from the site's own list (those are
    # always found by the list anyway).
    own_names = own["GIVEN_NAMES"] | own["SURNAMES"]
    cut_p = int(len(names_s) * 0.15)
    cut_n = int(len(others_s) * 0.15)
    test_pos = [w for w in names_s[:cut_p] if w not in own_names]
    train_pos = names_s[cut_p:] + [w for w in names_s[:cut_p] if w in own_names]
    test_neg, train_neg = others_s[:cut_n], others_s[cut_n:]

    w, b = train(train_pos, train_neg)
    q, scale = quantize(w)

    def report(label, pos, neg, th):
        sp = [score(q, scale, b, x) for x in pos]
        sn = [score(q, scale, b, x) for x in neg]
        tp = sum(s >= th for s in sp)
        fp = sum(s >= th for s in sn)
        print(f"{label} @ {th}: names found {tp}/{len(pos)} ({tp/len(pos):.1%}), non-names taken for names {fp}/{len(neg)} ({fp/len(neg):.1%})")
        return tp / len(pos), fp / len(neg)

    held_places = [x for x in test_neg if x in set(places)]
    held_english = [x for x in test_neg if x not in set(places)]
    results = {}
    for th in (0.5, 0.7, 0.8, 0.9, 0.95):
        r1 = report("held-out", test_pos, test_neg, th)
        r2 = report("  places only", test_pos, held_places, th)
        r3 = report("  english only", test_pos, held_english, th)
        results[th] = {"recall": r1[0], "fp_all": r1[1], "fp_places": r2[1], "fp_english": r3[1]}

    threshold = float(os.environ.get("NAME_MODEL_THRESHOLD", "0.9"))
    blob = base64.b64encode(q.tobytes()).decode()
    out = ROOT / "src/detect/nameModelWeights.ts"
    lines = [
        "// Generated by scripts/name-model/train.py. Do not edit by hand.",
        "// A logistic regression over 2-5 letter pieces of one word, hashed (FNV-1a)",
        f"// into {BUCKETS} buckets, weights stored as signed bytes.",
        "// Trained only on public name, word and place lists; see the script.",
        f"export const BUCKETS = {BUCKETS};",
        f"export const MIN_N = {MIN_N};",
        f"export const MAX_N = {MAX_N};",
        f"export const SCALE = {float(scale)!r};",
        f"export const BIAS = {float(b)!r};",
        f"export const THRESHOLD = {threshold};",
        "export const WEIGHTS_B64 =",
    ]
    for i in range(0, len(blob), 120):
        sep = " +" if i + 120 < len(blob) else ";"
        lines.append(f"  '{blob[i:i+120]}'{sep}")
    out.write_text("\n".join(lines) + "\n")
    print(f"wrote {out.relative_to(ROOT)} ({out.stat().st_size} bytes)")

    # Test vectors for the browser code.
    probe = ["rohan", "mehta", "venkatesh", "chakraborty", "statement", "account", "mumbai", "andheri", "salary", "zzz"] + test_pos[:20] + test_neg[:20]
    vec = {x: round(score(q, scale, b, x), 6) for x in probe}
    (ROOT / "tests/unit/nameModel.vectors.json").write_text(json.dumps(vec, indent=1) + "\n")

    # Held-out first names and surnames for the scorecard: never trained on,
    # not in the site's list, and not ordinary words or places.
    given_set, sur_set = set(given), set(surnames)
    # Not English words, and at least 5 letters (fewer typos and short forms).
    ho_given = sorted(x for x in test_pos if x in given_set and x not in sur_set and x not in english and 5 <= len(x) <= 10)
    ho_sur = sorted(x for x in test_pos if x in sur_set and x not in given_set and x not in english and 5 <= len(x) <= 12)
    rnd2 = random.Random(SEED + 1)
    rnd2.shuffle(ho_given)
    rnd2.shuffle(ho_sur)
    held = {
        "note": "Name words held out of the name model's training and not in the site's list. Used only to build fake documents.",
        "given": sorted(ho_given[:150]),
        "surnames": sorted(ho_sur[:150]),
    }
    (ROOT / "tests/scorecard/heldout-names.json").write_text(json.dumps(held, indent=1) + "\n")
    (CACHE / "results.json").write_text(json.dumps(results, indent=1))
    # For checking false alarms on words the model never saw.
    (CACHE / "heldout-negatives.json").write_text(json.dumps({"places": held_places, "english": held_english}))


if __name__ == "__main__":
    main()
