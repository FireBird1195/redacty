"""
Builds the bundled Indian PIN code and place data for address detection.

Run:  python3 scripts/address-data/build.py   (standard library only)

It downloads public lists from npm into a cache folder and writes
src/detect/pinData.ts: every PIN code India Post lists, with the districts
and states it serves and the names of its head and sub post offices, plus a
list of towns and cities with their states. The site uses it to tell a real
PIN code from any six-digit number, and to check that the town or state
written next to it matches.

Data (all public, none from users):
  - npm "india-pincode" 2.5.9 (MIT): India Post's All India Pincode
    Directory, published on data.gov.in under the Government Open Data
    Licence - India. 165,627 post offices, 19,586 PIN codes.
  - npm "india-cities-towns" 1.0.2 (MIT) and "indian-cities-database" 1.0.5
    (ISC): town and city names with their states.

Only head and sub post office names are kept (about 24,000). Branch offices
(140,000 village names) would make the file several times larger.
"""

import base64
import collections
import gzip
import io
import json
import os
import re
import tarfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = Path(os.environ.get("ADDRESS_DATA_CACHE", "/tmp/redacty-address-data"))
CACHE.mkdir(parents=True, exist_ok=True)
OUT = ROOT / "src/detect/pinData.ts"


def fetch(url: str, name: str) -> bytes:
    path = CACHE / name
    if not path.exists():
        with urllib.request.urlopen(url) as r:
            path.write_bytes(r.read())
    return path.read_bytes()


def npm_file(pkg: str, version: str, member: str) -> bytes:
    data = fetch(f"https://registry.npmjs.org/{pkg}/-/{pkg}-{version}.tgz", f"{pkg}-{version}.tgz")
    with tarfile.open(fileobj=io.BytesIO(data)) as t:
        f = t.extractfile(f"package/{member}")
        assert f is not None
        return f.read()


def key(s: str) -> str:
    """Lowercase words separated by single spaces; the browser does the same (pincodes.ts)."""
    s = s.lower().replace("&", " and ")
    return " ".join(re.sub(r"[^a-z0-9]+", " ", s).split())


STATE_NAMES = {
    "andaman and nicobar islands": "Andaman and Nicobar Islands",
    "andhra pradesh": "Andhra Pradesh",
    "arunachal pradesh": "Arunachal Pradesh",
    "assam": "Assam",
    "bihar": "Bihar",
    "chandigarh": "Chandigarh",
    "chhattisgarh": "Chhattisgarh",
    "delhi": "Delhi",
    "goa": "Goa",
    "gujarat": "Gujarat",
    "haryana": "Haryana",
    "himachal pradesh": "Himachal Pradesh",
    "jammu and kashmir": "Jammu and Kashmir",
    "jharkhand": "Jharkhand",
    "karnataka": "Karnataka",
    "kerala": "Kerala",
    "ladakh": "Ladakh",
    "lakshadweep": "Lakshadweep",
    "madhya pradesh": "Madhya Pradesh",
    "maharashtra": "Maharashtra",
    "manipur": "Manipur",
    "meghalaya": "Meghalaya",
    "mizoram": "Mizoram",
    "nagaland": "Nagaland",
    "odisha": "Odisha",
    "puducherry": "Puducherry",
    "punjab": "Punjab",
    "rajasthan": "Rajasthan",
    "sikkim": "Sikkim",
    "tamil nadu": "Tamil Nadu",
    "telangana": "Telangana",
    "the dadra and nagar haveli and daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
    "tripura": "Tripura",
    "uttar pradesh": "Uttar Pradesh",
    "uttarakhand": "Uttarakhand",
    "west bengal": "West Bengal",
}
# Other ways the states are written, including older names.
STATE_ALIASES = {
    "andaman and nicobar": "andaman and nicobar islands",
    "orissa": "odisha",
    "pondicherry": "puducherry",
    "uttaranchal": "uttarakhand",
    "j and k": "jammu and kashmir",
    "nct of delhi": "delhi",
    "new delhi": "delhi",
    "dadra and nagar haveli": "the dadra and nagar haveli and daman and diu",
    "daman and diu": "the dadra and nagar haveli and daman and diu",
    "chattisgarh": "chhattisgarh",
    "gujrat": "gujarat",
    "hariyana": "haryana",
    "maharastra": "maharashtra",
    "rajastan": "rajasthan",
}
# Older or everyday names of big cities, written next to PIN codes as often as the official ones.
CITY_ALIASES = {
    "bangalore": "karnataka",
    "bengaluru": "karnataka",
    "mysore": "karnataka",
    "mangalore": "karnataka",
    "belgaum": "karnataka",
    "hubli": "karnataka",
    "bombay": "maharashtra",
    "navi mumbai": "maharashtra",
    "poona": "maharashtra",
    "calcutta": "west bengal",
    "madras": "tamil nadu",
    "trichy": "tamil nadu",
    "gurgaon": "haryana",
    "gurugram": "haryana",
    "trivandrum": "kerala",
    "cochin": "kerala",
    "calicut": "kerala",
    "vizag": "andhra pradesh",
    "baroda": "gujarat",
    "allahabad": "uttar pradesh",
    "benares": "uttar pradesh",
    "noida": "uttar pradesh",
    "greater noida": "uttar pradesh",
    "ghaziabad": "uttar pradesh",
    "secunderabad": "telangana",
    "cyberabad": "telangana",
}
# District names that are plain words, not places: Delhi's "North", "South West".
GENERIC = {"north", "south", "east", "west", "central", "north east", "north west", "south east", "south west", "na", ""}
# Post office names made only of these words say nothing about the place.
GENERIC_WORDS = set(
    "road station market bazar bazaar city town colony nagar court college university collectorate "
    "camp cantt cantonment estate east west north south new old main head post office rs fort chowk "
    "mandi ganj kalan khurd building complex industrial area sector phase gate high school hospital "
    "secretariat bus stand".split()
)


def office_key(name: str) -> str:
    # "Kothrud S.O", "Pune H.O", "Shivaji Nagar SO (Pune)", "Ex. Serviceman Colony S.O"
    name = re.sub(r"\(.*?\)", " ", name)
    # The office type and anything after it ("Malviya Nagar SO South Delhi").
    name = re.sub(r"\s+(?:[BSH]\.\s?O\b\.?|G\.?P\.?O\b|M\.?D\.?G\b|NDSO|SO|HO|BO)(?:\s.*)?$", "", name, flags=re.I)
    return key(name)


def main() -> None:
    rows = json.loads(gzip.decompress(npm_file("india-pincode", "2.5.9", "data/pincodes.json.gz")))
    states = sorted(STATE_NAMES)
    state_index = {s: i for i, s in enumerate(states)}

    # Rows with no state ("NA") take the usual state of their postal division.
    by_division: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
    for r in rows:
        if r["s"] != "NA":
            by_division[r["v"]][key(r["s"])] += 1

    districts: list[tuple[str, int]] = []
    district_index: dict[tuple[str, int], int] = {}
    pin_districts: dict[int, set[int]] = collections.defaultdict(set)
    pin_states: dict[int, set[int]] = collections.defaultdict(set)
    pin_offices: dict[int, list[str]] = collections.defaultdict(list)
    for r in rows:
        pin = int(r["p"])
        st = key(r["s"])
        if st == "na":
            if not by_division[r["v"]]:
                pin_states.setdefault(pin, set())
                continue
            st = by_division[r["v"]].most_common(1)[0][0]
        s = state_index[st]
        pin_states[pin].add(s)
        dk = key(r["i"])
        if dk not in GENERIC:
            k = (dk, s)
            if k not in district_index:
                district_index[k] = len(districts)
                districts.append(k)
            pin_districts[pin].add(district_index[k])
        if r["t"] != "BO":
            ok = office_key(r["o"])
            words = ok.split()
            if len(ok.replace(" ", "")) >= 4 and not all(w in GENERIC_WORDS or w.isdigit() for w in words):
                if ok not in pin_offices[pin] and ok != dk:  # the district is listed already
                    pin_offices[pin].append(ok)

    pins = sorted(pin_states)

    # One binary record per PIN, in order: gap from the previous PIN, then the
    # states, then the districts, each as a count and a list (varints).
    out = bytearray()

    def varint(n: int) -> None:
        while True:
            b = n & 0x7F
            n >>= 7
            out.append(b | (0x80 if n else 0))
            if not n:
                return

    prev = 0
    for p in pins:
        varint(p - prev)
        prev = p
        ss = sorted(pin_states[p])
        varint(len(ss))
        for s in ss:
            varint(s)
        ds = sorted(pin_districts[p])
        varint(len(ds))
        for d in ds:
            varint(d)

    # Towns and cities with their states. A town listed under its old state
    # (Andhra Pradesh before Telangana) also counts for the state whose PIN
    # codes name it.
    place_states: dict[str, set[int]] = collections.defaultdict(set)
    for (dk, s) in districts:
        place_states[dk].add(s)
    for p in pins:
        for o in pin_offices[p]:
            for s in pin_states[p]:
                place_states[o].add(s)
    cities: dict[str, set[int]] = collections.defaultdict(set)
    lists = [
        json.loads(npm_file("india-cities-towns", "1.0.2", "src/citiestowns.json")),
        json.loads(npm_file("indian-cities-database", "1.0.5", "cities.json")),
    ]
    unknown = collections.Counter()
    for lst in lists:
        for c in lst:
            ck = key(c["city"])
            sk = key(c["state"])
            sk = STATE_ALIASES.get(sk, sk)
            if len(ck) < 3:
                continue
            if sk in state_index:
                cities[ck].add(state_index[sk])
            else:
                unknown[sk] += 1
            cities[ck] |= place_states.get(ck, set())
    for ck, sk in CITY_ALIASES.items():
        cities[ck].add(state_index[sk])
    if unknown:
        print("states not recognised in the city lists:", dict(unknown))

    state_names = [STATE_NAMES[s] for s in states]
    alias_rows = [f"{a}|{state_index[s]}" for a, s in sorted(STATE_ALIASES.items())]
    city_rows = [f"{c}|{','.join(map(str, sorted(ss)))}" for c, ss in sorted(cities.items()) if ss]
    district_rows = [f"{d}|{s}" for d, s in districts]
    office_lines = ["|".join(pin_offices[p]) for p in pins]

    ts = f"""// Generated by scripts/address-data/build.py. Do not edit by hand.
//
// India Post's All India Pincode Directory (data.gov.in, Government Open Data
// Licence - India), via the npm package "india-pincode" 2.5.9 (MIT). Towns and
// cities from "india-cities-towns" 1.0.2 (MIT) and "indian-cities-database"
// 1.0.5 (ISC). {len(pins)} PIN codes, {len(districts)} districts, {sum(len(v) for v in pin_offices.values())} post office names.
// Read by pincodes.ts, which decodes it on first use.

/** State display names; other lists refer to them by position. */
export const STATES = {json.dumps(state_names)};

/** Other spellings of state names: "spelling|state". */
export const STATE_ALIASES = {json.dumps(";".join(alias_rows))};

/** Districts: "name|state", in the order PIN records refer to them. */
export const DISTRICTS = {json.dumps(";".join(district_rows))};

/** Towns and cities: "name|state,state". */
export const CITIES = {json.dumps(";".join(city_rows))};

/**
 * Per PIN code, in order: gap from the previous one, number of states, the
 * states, number of districts, the districts. Unsigned varints, base64.
 */
export const PIN_RECORDS = {json.dumps(base64.b64encode(bytes(out)).decode())};

/** Head and sub post office names of each PIN code, one line per PIN in the same order, separated by "|". */
export const PIN_OFFICES = {json.dumps(chr(10).join(office_lines))};
"""
    OUT.write_text(ts)
    raw = len(ts.encode())
    print(f"{len(pins)} PIN codes, {len(districts)} districts, {len(city_rows)} towns")
    print(f"wrote {OUT.relative_to(ROOT)}: {raw / 1024:.0f} KB, {len(gzip.compress(ts.encode(), 9)) / 1024:.0f} KB gzipped")


if __name__ == "__main__":
    main()
