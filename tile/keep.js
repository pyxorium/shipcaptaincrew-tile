// Letting a host remember a game (SC19, SC33), over the save-state messages State Counter speaks:
//
//   tile → host   tiles-protocol-up-state-payload     { type: "hello", version: 1 }   on start
//   host → tile   tiles-protocol-down-state-payload   { type: "start", data }         what the host kept, or null
//   tile → host                                       { type: "keep", data }          new here: after every move, unasked
//   host → tile                                       { type: "save", id }            "give me your state"
//   tile → host                                       { type: "state", id, data }     the answer
//
// keep exists because a reload gives no warning. A host that doesn't know it lets it go. What's kept is small: which game
// is showing, the daily's day, moves and whether it was saved, and the free game's seed and moves. Moves are replayed
// through the engine, so anything handed in that isn't a real game is dropped. No DOM here (tested in Node).

export const UP = 'tiles-protocol-up-state-payload';
export const DOWN = 'tiles-protocol-down-state-payload';

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const goodId = (id) => (typeof id === 'string' && id.length > 0 && id.length <= 200) || Number.isSafeInteger(id);

export const helloMessage = () => ({ action: UP, payload: { type: 'hello', version: 1 } });
export const keepMessage = (data) => ({ action: UP, payload: { type: 'keep', data } });
export const stateMessage = (id, data) => ({ action: UP, payload: { type: 'state', id, data } });

/** A host's message → { type: 'start', data } | { type: 'save', id } | null when it isn't one of these. */
export function readDown(d) {
  if (!plain(d) || d.action !== DOWN || !plain(d.payload)) return null;
  const p = d.payload;
  if (p.type === 'start') return { type: 'start', data: p.data ?? null };
  if (p.type === 'save' && goodId(p.id)) return { type: 'save', id: p.id };
  return null;
}

/** The games as plain JSON. */
export const toData = ({ mode, daily, free }) => ({
  v: 1, mode,
  daily: { day: daily.day, moves: [...daily.moves], saved: !!daily.saved },
  free: free ? { seed: free.seed, moves: [...free.moves] } : null,
});

/** The moves, if the engine allows every one of them in turn from here; else null. */
function played(engine, moves) {
  if (!Array.isArray(moves) || moves.length > engine.maxMoves) return null;
  return moves.every((m) => typeof m === 'string' && engine.move(m)) ? [...moves] : null;
}

/**
 * What a host kept → { mode, daily, free }, or null when there's nothing usable. The daily only if it is today's (SC33);
 * "saved" only on a finished game. Leaves the engine on some other game: the page sets it up again.
 */
export function readKept(data, engine, today) {
  if (!plain(data) || data.v !== 1) return null;
  let daily = null, free = null;
  if (plain(data.daily) && data.daily.day === today) {
    engine.startDaily(today);
    const moves = played(engine, data.daily.moves);
    if (moves) daily = { day: today, moves, saved: data.daily.saved === true && engine.state().phase === 'over' };
  }
  if (plain(data.free) && Number.isInteger(data.free.seed) && data.free.seed >= 0 && data.free.seed <= 0xffffffff) {
    engine.startFree(data.free.seed);
    const moves = played(engine, data.free.moves);
    if (moves) free = { seed: data.free.seed, moves };
  }
  if (!daily && !free) return null;
  return { mode: data.mode === 'free' && free ? 'free' : 'daily', daily, free };
}
