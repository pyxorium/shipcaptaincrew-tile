// Ship, Captain, and Crew's engine loader, shared by the tile's page, the tests and hosts. No imports of its
// own and no network: hand it engine.wasm's bytes.
//
//   const engine = await loadEngine(bytes);     // refuses a module that asks for anything, or is over 64 KB
//   engine.startDaily('2026-12-22');            // or engine.startFree(seed)
//   engine.state();                             // the dice, what's locked, the cargo, the moves allowed, the result parts
//   engine.move('roll');                        // true, or false if refused (nothing changes)
//   engine.result();                            // the record's fields once the game is over (SC29), else null
//   engine.label(), engine.line();              // "Ship, Captain, and Crew · daily, Dec 22", "…: home with 11, after one gamble"
//   engine.check({ mode, day | seed, moves })   // the standard question: { ok, result, label, line } | { ok: false, reason }
//   engine.streak(days, today)                  // { current, longest } from the days saved, e.g. ['2026-12-21', …]
//
// Moves are words, numbered in the lexicon's order: roll, left, right, both, stop (the engine's own names,
// std_move_name, must match it). left and right name the cargo die that is thrown. Places 0 to 4, left to right.

export const MOVES = ['roll', 'left', 'right', 'both', 'stop'];
/** The harbor's orders, in the engine's order (std_order_name must match). */
export const ORDERS = ['pair', 'sixes', 'odd', 'light', 'eight', 'seven', 'row', 'rough', 'gap', 'spare'];
export const PHASES = ['hunt', 'cargo', 'over'];
export const ENDINGS = [null, 'stopped', 'last-roll', 'sunk'];
export const MAX_ENGINE_BYTES = 64 * 1024;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "2026-12-22" → [2026, 12, 22], or null if it isn't a real calendar day. */
export function parseDay(day) {
  const m = typeof day === 'string' ? DAY.exec(day) : null;
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1000) return null;
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return [y, mo, d];
}

export async function loadEngine(bytes) {
  const buf = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes;
  if (!buf || buf.byteLength > MAX_ENGINE_BYTES) throw new Error('engine too big');
  const module = await WebAssembly.compile(buf);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error('engine asks for imports');
  const instance = await WebAssembly.instantiate(module, {});
  return wrap(instance.exports);
}

const decoder = new TextDecoder();

function wrap(x) {
  const dice = x.dice_count();
  const places = Array.from({ length: dice }, (_, k) => k);
  const output = (len) => decoder.decode(new Uint8Array(x.memory.buffer, x.std_output(), len));

  const api = {
    version: x.engine_version(),
    stdVersion: x.std_version(),
    dice,
    maxRolls: x.max_rolls(),
    maxMoves: x.max_moves(),
    maxDays: x.std_days_cap(),
    /** The engine's own move words, in its order. */
    moveNames: Array.from({ length: MOVES.length + 1 }, (_, code) => output(x.std_move_name(code))).filter(Boolean),
    orderNames: Array.from({ length: ORDERS.length + 1 }, (_, i) => output(x.std_order_name(i))).filter(Boolean),
    seedForDay(day) {
      const p = parseDay(day);
      if (!p) throw new Error('not a day');
      return x.seed_for_day(p[0], p[1], p[2]) >>> 0;
    },
    startDaily(day) {
      const p = parseDay(day);
      if (!p || x.start_daily(p[0], p[1], p[2]) !== 1) throw new Error('not a day');
    },
    startFree(seed) {
      if (x.start_free(seed >>> 0) !== 1) throw new Error('no dice for that seed');
    },
    move(word) {
      const code = MOVES.indexOf(word);
      return code >= 0 && x.move(code) === 1;
    },
    state() {
      const phase = PHASES[x.phase()];
      const rolls = x.rolls();
      const crewRoll = x.crew_roll() || null;
      const moves = [];
      for (let i = 0; i < x.move_total(); i++) moves.push(MOVES[x.move_at(i)]);
      return {
        phase,
        /** The harbor's order: known from the start. */
        order: ORDERS[x.order()],
        /** What each place shows now (null before the first roll). */
        faces: places.map((k) => x.face(k) || null),
        /** The roll each place's die locked on as ship, captain or crew, or null. */
        lockedOn: places.map((k) => x.locked_on(k) || null),
        /** One row per roll so far: what it threw at each place, null where a die was locked or held. */
        rows: Array.from({ length: rolls }, (_, r) => places.map((k) => x.thrown(r + 1, k) || null)),
        cargoPlaces: crewRoll ? [x.cargo_place(0), x.cargo_place(1)] : null,
        cargo: crewRoll ? [x.face(x.cargo_place(0)), x.face(x.cargo_place(1))] : null,
        rolls,
        rollsLeft: phase === 'over' ? 0 : x.max_rolls() - rolls,
        crewRoll,
        allowed: phase === 'hunt' ? ['roll'] : phase === 'cargo' ? ['left', 'right', 'both', 'stop'] : [],
        moves,
        ending: ENDINGS[x.ending()],
        /** What the cargo is worth as it stands (null before the crew is in; 0 once sunk). */
        worth: crewRoll ? x.worth() : null,
        score: phase === 'over' ? x.score() : null,
        /** Which of the seed's sets of dice this game uses (0 is the first; SC8 passes over the rest). */
        set: x.set_number(),
      };
    },
    result() {
      const len = x.std_result();
      return len ? JSON.parse(output(len)) : null;
    },
    label() {
      return output(x.std_label());
    },
    line() {
      return output(x.std_line());
    },
    /** The standard question: the essentials of a saved game → its full result, label and line, or a reason. */
    check(game) {
      const fail = (reason) => ({ ok: false, reason });
      if (!game || typeof game !== 'object') return fail('not a game');
      const moves = game.moves;
      if (!Array.isArray(moves)) return fail('no moves');
      if (moves.length > x.max_moves()) return fail('too many moves');
      const codes = moves.map((w) => MOVES.indexOf(w));
      if (codes.some((c) => c < 0)) return fail('not a move');
      new Uint8Array(x.memory.buffer, x.std_input(), codes.length).set(codes);
      let ok;
      if (game.mode === 'daily' && game.seed === undefined) {
        const p = parseDay(game.day);
        if (!p) return fail('not a real day');
        ok = x.std_check_daily(p[0], p[1], p[2], codes.length);
      } else if (game.mode === 'free' && game.day === undefined && Number.isInteger(game.seed) && game.seed >= 0 && game.seed <= 0xffffffff) {
        ok = x.std_check_free(game.seed, codes.length);
      } else {
        return fail('a daily game needs a day and no seed; free play needs a seed and no day');
      }
      const text = output(x.std_output_len());
      if (ok !== 1) return fail(text);
      return { ok: true, result: JSON.parse(text), label: api.label(), line: api.line() };
    },
    /** The streak from the days saved ("2026-12-21", in any order) as of today (SC30) → { current, longest }. */
    streak(days, today) {
      const t = parseDay(today);
      if (!t) throw new Error('not a day');
      if (days.length > x.std_days_cap()) throw new Error('too many days');
      const view = new DataView(x.memory.buffer, x.std_input(), days.length * 4);
      days.forEach((day, i) => {
        const p = parseDay(day);
        if (!p) throw new Error('not a day');
        view.setInt32(i * 4, Date.UTC(p[0], p[1] - 1, p[2]) / 86400000, true);
      });
      const ok = x.std_streak(days.length, t[0], t[1], t[2]);
      const text = output(x.std_output_len());
      if (ok !== 1) throw new Error(text);
      return JSON.parse(text);
    },
  };
  return api;
}
