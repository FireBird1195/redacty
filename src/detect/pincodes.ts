import { CITIES, DISTRICTS, PIN_OFFICES, PIN_RECORDS, STATES, STATE_ALIASES } from './pinData';

/**
 * India Post's list of PIN codes, bundled (see pinData.ts and
 * scripts/address-data/build.py). Tells a real PIN code from any six-digit
 * number, and says which places it belongs to, so "Kothrud, Pune 411038"
 * can be checked: 411038 is a real PIN code and Pune is its district.
 *
 * Everything runs here in the browser. The list is decoded the first time
 * it's needed.
 */

/** Lowercase words separated by single spaces, the form all place names are kept in. */
export function placeKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

interface PinInfo {
  states: number[];
  districts: number[];
  /** Head and sub post office names (place keys). */
  offices: string[];
}

interface Tables {
  pins: Map<number, PinInfo>;
  districts: { key: string; state: number }[];
  /** State names and other spellings → state. */
  stateKeys: { key: string; state: number }[];
  /** Towns and cities → states. */
  cities: { key: string; states: number[] }[];
  /** Every place name in the data, for telling places from people. */
  allPlaces: Set<string>;
}

let tables: Tables | null = null;

function load(): Tables {
  if (tables) return tables;
  const districts = DISTRICTS.split(';').map((row) => {
    const [key, s] = row.split('|');
    return { key, state: Number(s) };
  });
  const stateKeys = [
    ...STATES.map((name, state) => ({ key: placeKey(name), state })),
    ...STATE_ALIASES.split(';').map((row) => {
      const [key, s] = row.split('|');
      return { key, state: Number(s) };
    }),
  ];
  const cities = CITIES.split(';').map((row) => {
    const [key, s] = row.split('|');
    return { key, states: s.split(',').map(Number) };
  });

  const bin = atob(PIN_RECORDS);
  let at = 0;
  const varint = () => {
    let n = 0;
    let shift = 0;
    for (;;) {
      const b = bin.charCodeAt(at++);
      n += (b & 0x7f) * 2 ** shift;
      if (b < 0x80) return n;
      shift += 7;
    }
  };
  const list = (): number[] => Array.from({ length: varint() }, varint);
  const offices = PIN_OFFICES.split('\n');
  const pins = new Map<number, PinInfo>();
  let pin = 0;
  for (let i = 0; at < bin.length; i++) {
    pin += varint();
    const states = list();
    const ds = list();
    pins.set(pin, { states, districts: ds, offices: offices[i] ? offices[i].split('|') : [] });
  }

  const allPlaces = new Set<string>([...districts.map((d) => d.key), ...stateKeys.map((s) => s.key), ...cities.map((c) => c.key)]);
  for (const line of offices) for (const o of line.split('|')) if (o) allPlaces.add(o);
  tables = { pins, districts, stateKeys, cities, allPlaces };
  return tables;
}

/** True if India Post lists this PIN code ("411038" or "411 038"). */
export function isRealPin(pin: string): boolean {
  const digits = pin.replace(/\s/g, '');
  return /^[1-9]\d{5}$/.test(digits) && load().pins.has(Number(digits));
}

/**
 * The place in `context` that belongs to this PIN code: its state, district,
 * post office, or a town in its state. Null if none is written there.
 * Longer names win ("navi mumbai" over "mumbai").
 */
export function placeForPin(pin: string, context: string): string | null {
  const t = load();
  const info = t.pins.get(Number(pin.replace(/\s/g, '')));
  if (!info) return null;
  const hay = ` ${placeKey(context)} `;
  const has = (k: string) => k.length > 0 && hay.includes(` ${k} `);
  const found: string[] = [];
  for (const o of info.offices) if (has(o)) found.push(o);
  for (const d of info.districts) if (has(t.districts[d].key)) found.push(t.districts[d].key);
  for (const s of t.stateKeys) if (info.states.includes(s.state) && has(s.key)) found.push(s.key);
  for (const c of t.cities) if (c.states.some((s) => info.states.includes(s)) && has(c.key)) found.push(c.key);
  return found.sort((a, b) => b.length - a.length)[0] ?? null;
}

/** True if these words are exactly the name of a place in the data ("Navi Mumbai", "Salt Lake"). */
export function isPlaceName(words: string): boolean {
  return load().allPlaces.has(placeKey(words));
}
