// Ship, Captain, and Crew in plain JavaScript: the reference the engine must match, move for move. Written
// separately from engine/shipcaptaincrew.c, in a different shape (lists and whole histories rather than
// counters), so the same slip is unlikely in both. The hunt is House Dice's (rollScc: the 6, then the 5, then
// the 4 lock, the leftmost when two match); the cargo choice, snake eyes, the picked days and the streak are
// ours, and so are the harbor's orders (decisions SC4 to SC12, SC28 to SC30, SC36 in the plan). Not used by the tile.

export const MOVES = ['roll', 'left', 'right', 'both', 'stop'];
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** House Dice's string hash. */
export function seedFromString(s) {
  let h = 0;
  for (const c of s) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  return h >>> 0;
}
export const seedForDay = (day) => seedFromString(`shipcaptaincrew:${day}`);

function mix(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}
const nth = (base, n) => mix((base + Math.imul(n, 0x9e3779b9)) >>> 0);
const face = (word) => Number((BigInt(word) * 6n) >> 32n) + 1;

/** The die at `place` on hunt roll `roll` in one of a seed's sets. */
export const huntDie = (seed, set, roll, place) => face(nth(nth(mix(seed), set), roll * 8 + place));
/** The left (0) or right (1) cargo die thrown by the last of `choices` (every cargo choice so far, in order). */
export function cargoDie(seed, set, choices, which) {
  const path = Number.parseInt(choices.map((c) => MOVES.indexOf(c)).join(''), 4);
  return face(nth(nth(mix(seed), set), 64 + path * 8 + which));
}

/** Plays a hunt out: the rows thrown, which roll each place locked on, and the roll the crew came in (or null). */
export function hunt(seed, set, upTo = 3) {
  const lockedOn = [null, null, null, null, null];
  const rows = [];
  const wanted = [6, 5, 4];
  while (rows.length < upTo && wanted.length) {
    const roll = rows.length + 1;
    const row = lockedOn.map((l, place) => (l ? null : huntDie(seed, set, roll, place)));
    rows.push(row);
    while (wanted.length) {
      const place = row.findIndex((v, k) => v === wanted[0] && !lockedOn[k]);
      if (place < 0) break;
      lockedOn[place] = roll;
      wanted.shift();
    }
  }
  return { rows, lockedOn, crewRoll: wanted.length ? null : rows.length };
}

// The orders, in the engine's order: what the cargo [a, b] pays, given the rolls not used.
const total = (c) => c[0] + c[1];
const PAYS = {
  pair: (c) => (new Set(c).size === 1 ? 4 * c[0] : total(c)),
  sixes: (c) => total(c.map((v) => (v === 6 ? 12 : v))),
  odd: (c) => total(c.map((v) => [0, 1, 0, 3, 0, 5, 0][v])),
  light: (c) => 14 - total(c),
  eight: (c) => [8, 9, 10, 11, 12].find((v) => v === total(c)) ?? 0,
  seven: (c) => (total(c) === 7 ? 17 : total(c)),
  row: (c) => (['12', '23', '34', '45', '56'].includes([...c].sort().join('')) ? 2 : 1) * total(c),
  rough: total,
  gap: (c) => 2 * (Math.max(...c) - Math.min(...c)),
  spare: (c, unused) => total(c) + unused + unused,
};
export const ORDERS = Object.keys(PAYS);
const dealt = new Map();
function deck(round) {
  if (!dealt.has(round)) {
    const d = [...ORDERS];
    for (let i = 9; i >= 1; i--) {
      const j = mix((round * 64 + i) >>> 0) % (i + 1);
      const at = d[i]; d[i] = d[j]; d[j] = at;
    }
    dealt.set(round, d);
  }
  return dealt.get(round);
}
/** The order for a day: a shuffled deck every ten days; a deck opening as the last one closed swaps its first two. */
export function orderForDay(day) {
  const n = Date.parse(`${day}T00:00:00Z`) / 86400000, round = Math.floor(n / 10);
  const [a, b, ...rest] = deck(round);
  return (a === deck(round - 1)[9] ? [b, a, ...rest] : [a, b, ...rest])[n - 10 * round];
}
export const orderForSeed = (seed) => ORDERS[Number((BigInt(nth(mix(seed), 1000)) * 10n) >> 32n)];

export class SccGame {
  constructor({ day, seed }) {
    this.day = day;
    this.seed = day ? seedForDay(day) : seed >>> 0;
    this.order = day ? orderForDay(day) : orderForSeed(this.seed);
    this.set = 0;
    while (!hunt(this.seed, this.set).crewRoll) this.set++;
    this.moves = [];
  }

  /** Everything about the game, worked out afresh from its moves. */
  look() {
    const rolled = this.moves.filter((m) => m === 'roll').length;
    const h = hunt(this.seed, this.set, rolled);
    const rows = h.rows.map((r) => [...r]);
    const faces = [0, 1, 2, 3, 4].map((k) => rows.map((r) => r[k]).filter((v) => v !== null).at(-1) ?? null);
    const places = h.crewRoll ? h.lockedOn.flatMap((l, k) => (l ? [] : [k])) : null;
    let ending = null;
    const choices = [];
    for (const m of this.moves.slice(rolled)) {
      if (m === 'stop') { ending = 'stopped'; break; }
      choices.push(m);
      const row = [null, null, null, null, null];
      if (m !== 'right') row[places[0]] = cargoDie(this.seed, this.set, choices, 0);
      if (m !== 'left') row[places[1]] = cargoDie(this.seed, this.set, choices, 1);
      row.forEach((v, k) => { if (v !== null) faces[k] = v; });
      rows.push(row);
      const fresh = row.filter((v) => v === 1).length;
      if (fresh === 2 || (fresh === 1 && this.order === 'rough')) ending = 'sunk';
      else if (rows.length === 4) ending = 'last-roll';
    }
    const cargo = places && places.map((k) => faces[k]);
    const phase = ending ? 'over' : h.crewRoll ? 'cargo' : 'hunt';
    const worth = !cargo ? null : ending === 'sunk' ? 0 : PAYS[this.order](cargo, 4 - rows.length);
    return {
      phase, order: this.order, worth, faces, lockedOn: h.lockedOn, rows, cargoPlaces: places, cargo,
      rolls: rows.length, rollsLeft: ending ? 0 : 4 - rows.length, crewRoll: h.crewRoll,
      allowed: { hunt: ['roll'], cargo: ['left', 'right', 'both', 'stop'], over: [] }[phase],
      moves: [...this.moves], ending,
      score: ending ? worth : null,
      set: this.set,
    };
  }

  move(word) {
    if (!this.look().allowed.includes(word)) return false;
    this.moves.push(word);
    return true;
  }

  result() {
    const s = this.look();
    if (s.phase !== 'over') return null;
    return {
      ...(this.day ? { mode: 'daily', day: this.day } : { mode: 'free', seed: this.seed }),
      order: this.order, moves: s.moves, ending: s.ending, crewRoll: s.crewRoll, rolls: s.rolls, cargo: s.cargo, score: s.score,
    };
  }
  label() {
    return `Ship, Captain, and Crew · ${this.day ? `daily, ${MONTHS[Number(this.day.slice(5, 7)) - 1]} ${Number(this.day.slice(8))}` : 'free play'}`;
  }
  line() {
    const s = this.look();
    const gambles = ['no gambles', 'after one gamble', 'after two gambles', 'after three gambles'][s.rolls - s.crewRoll];
    return `${this.label()}: ${s.ending === 'sunk' ? 'the cargo sank' : `home with ${s.score}`}, ${gambles}`;
  }
}

/** The streak (SC12, SC30), walked one calendar day at a time. */
export function streak(days, today) {
  const played = new Set(days.filter((d) => d <= today));
  if (!played.size) return { current: 0, longest: 0 };
  let current = 0, longest = 0;
  const at = new Date(`${[...played].sort()[0]}T00:00:00Z`);
  for (;;) {
    const day = at.toISOString().slice(0, 10);
    if (played.has(day)) current++;
    else if (day < today) current = Math.max(0, current - 3);
    longest = Math.max(longest, current);
    if (day >= today) return { current, longest };
    at.setUTCDate(at.getUTCDate() + 1);
  }
}
