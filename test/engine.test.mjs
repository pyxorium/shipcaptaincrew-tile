// The wasm engine against the separately written JavaScript reference, move for move.
//
//   npm test                         (SCC_GAMES=50000 by default; set it lower for a quick run)
//
// Also: the picked days (SC8), the tree of cargo dice (SC9), snake eyes (SC10), the standard questions agreeing
// with play, tampered and unfinished games refused, the streak (SC12, SC30), no imports, and copies of the engine
// with one rule broken caught (those need clang and are skipped without it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadEngine, parseDay, MOVES as ENGINE_MOVES, ORDERS as ENGINE_ORDERS } from '../engine/engine.js';
import { SccGame, seedForDay, hunt, huntDie, cargoDie, streak, orderForDay, orderForSeed, ORDERS, MOVES } from '../reference/scc-ref.mjs';
import { CLANG_ARGS } from '../scripts/build-engine.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wasmPath = path.join(root, 'engine', 'engine.wasm');
const sourcePath = path.join(root, 'engine', 'shipcaptaincrew.c');
const GAMES = Number(process.env.SCC_GAMES || 50000);

/** A small seeded generator for choosing test moves (not the game's dice). */
function driver(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rand, list) => list[Math.floor(rand() * list.length)];
const anySeed = (rand) => Math.floor(rand() * 4294967296);
const dayAfter = (day, n = 1) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const randomDay = (rand) => dayAfter('2026-01-01', Math.floor(rand() * 1500));

/** Plays `games` games through both, in a mix of styles; returns totals. Throws on any difference. */
function playSideBySide(engine, games, driverSeed) {
  const rand = driver(driverSeed);
  const totals = { moves: 0, stopped: 0, 'last-roll': 0, sunk: 0 };
  for (let n = 0; n < games; n++) {
    const game = n % 10 === 0 ? { day: randomDay(rand) } : { seed: anySeed(rand) };
    const ref = new SccGame(game);
    if (game.day) engine.startDaily(game.day);
    else engine.startFree(game.seed);
    const same = (when) => assert.deepEqual(engine.state(), ref.look(), `game ${n} (${JSON.stringify(game)}) ${when}`);
    same('at the start');
    const throws = [['left', 'right', 'both'], ['both'], ['left', 'right', 'both', 'stop'], ['both', 'both', 'left', 'right', 'stop']][n % 4];
    for (let phase = 'hunt'; phase !== 'over'; phase = ref.look().phase) {
      // Every word that isn't allowed here: refused by both, nothing changes.
      for (const word of [...MOVES, 'jump']) {
        if (ref.look().allowed.includes(word)) continue;
        assert.equal(engine.move(word), false, `game ${n}: ${word} accepted in the ${phase}`);
        assert.equal(ref.move(word), false);
      }
      same('after moves that aren\'t allowed');
      const word = phase === 'hunt' ? 'roll' : pick(rand, throws);
      assert.equal(engine.result(), null, 'a result before the end');
      assert.equal(engine.move(word), true, `game ${n}: ${word} refused`);
      assert.equal(ref.move(word), true);
      totals.moves++;
      same(`after ${ref.moves.join(', ')}`);
    }
    for (const word of MOVES) assert.equal(engine.move(word), false, 'a move after the end');
    assert.equal(JSON.stringify(engine.result()), JSON.stringify(ref.result()), `game ${n}: the result, field order too`);
    assert.equal(engine.label(), ref.label());
    assert.equal(engine.line(), ref.line());
    totals[ref.look().ending]++;
  }
  return totals;
}

/** Streaks over made-up histories, engine and reference. Throws on any difference. */
function streaksSideBySide(engine, histories, driverSeed) {
  const rand = driver(driverSeed);
  for (let n = 0; n < histories; n++) {
    const first = randomDay(rand), length = 1 + Math.floor(rand() * 120), chance = rand();
    const today = dayAfter(first, length - 1);
    const days = [];
    for (let i = 0; i < length + 3; i++) {                       // up to three days after today: left out
      if (rand() < chance) days.push(dayAfter(first, i));
      if (rand() < 0.05 && days.length) days.push(pick(rand, days));   // a day given twice
    }
    days.sort(() => rand() - 0.5);
    assert.deepEqual(engine.streak(days, today), streak(days, today), `today ${today}: ${days.join(' ')}`);
  }
}

const engine = await loadEngine(readFileSync(wasmPath));

test('the engine asks for nothing, is small, and names its moves in the lexicon order', () => {
  const bytes = readFileSync(wasmPath);
  assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(bytes)), []);
  assert.ok(bytes.length < 32 * 1024, `${bytes.length} bytes`);
  const x = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  assert.ok(x.memory.buffer.byteLength <= 1024 * 1024, 'memory within a host\'s 1 MB');
  assert.equal(engine.version, 1);
  assert.equal(engine.stdVersion, 1);
  assert.deepEqual(engine.moveNames, MOVES);
  assert.deepEqual(ENGINE_MOVES, MOVES);
  assert.deepEqual(engine.orderNames, ORDERS);
  assert.deepEqual(ENGINE_ORDERS, ORDERS);
  assert.equal(engine.maxMoves, 4);
});

test('daily seeds match the reference for every day of 2026 to 2030, and no two are the same', () => {
  const seen = new Set();
  for (let day = '2026-01-01'; day < '2031-01-01'; day = dayAfter(day)) {
    assert.equal(engine.seedForDay(day), seedForDay(day), day);
    seen.add(engine.seedForDay(day));
  }
  assert.equal(seen.size, 1826);
  assert.equal(parseDay('2026-02-29'), null);
  assert.deepEqual(parseDay('2028-02-29'), [2028, 2, 29]);
  assert.throws(() => engine.startDaily('2026-02-29'));
});

test('the dice are fair: each face one time in six, in the hunt and in the cargo throws', () => {
  const rand = driver(7);
  const inHunt = [0, 0, 0, 0, 0, 0], inCargo = [0, 0, 0, 0, 0, 0];
  for (let n = 0; n < 40000; n++) {
    const seed = anySeed(rand);
    inHunt[huntDie(seed, n % 3, 1 + (n % 3), n % 5) - 1]++;
    inCargo[cargoDie(seed, n % 3, [pick(rand, ['left', 'right', 'both']), 'both'], n % 2) - 1]++;
  }
  for (const c of [...inHunt, ...inCargo]) assert.ok(Math.abs(c / 40000 - 1 / 6) < 0.01, `${c / 40000}`);
});

test('every game has a choice (SC8): the crew is in by roll three, and the first set that does it is the one used', () => {
  const rand = driver(8);
  const setsPassed = [];
  for (let n = 0; n < 5000; n++) {
    const seed = anySeed(rand);
    engine.startFree(seed);
    while (engine.state().phase === 'hunt') assert.ok(engine.move('roll'));
    const s = engine.state();
    assert.equal(s.phase, 'cargo');
    assert.ok(s.crewRoll <= 3 && s.rollsLeft >= 1);
    for (let set = 0; set < s.set; set++) assert.equal(hunt(seed, set).crewRoll, null, 'a set passed over had its crew in');
    setsPassed.push(s.set);
    // The ship, captain and crew, each no earlier than the one before.
    const on = (v) => s.lockedOn[s.faces.findIndex((f, k) => f === v && s.lockedOn[k])];
    assert.ok(on(6) <= on(5) && on(5) <= on(4));
  }
  assert.ok(Math.max(...setsPassed) > 3 && setsPassed.includes(0));
});

test('the tree (SC9): same choices, same dice; different choices, their own dice', () => {
  let compared = 0, differ = 0;
  for (let seed = 1; seed <= 3000; seed++) {
    const dice = (...choices) => {
      engine.startFree(seed);
      while (engine.state().phase === 'hunt') engine.move('roll');
      const start = engine.state();
      for (const c of choices) if (!engine.move(c)) return null;
      return { start, end: engine.state() };
    };
    const a = dice('left', 'both'), b = dice('both', 'both'), c = dice('left', 'both');
    assert.deepEqual(a, c);
    if (!a || !b) continue;
    compared++;
    if (a.end.cargo.join() !== b.end.cargo.join()) differ++;
    // A held die is never thrown, and keeps its face.
    const l = dice('left');
    assert.equal(l.end.cargo[1], l.start.cargo[1]);
    assert.equal(l.end.rows.at(-1).filter((v) => v !== null).length, 1);
    assert.equal(l.end.rows.at(-1)[l.start.cargoPlaces[0]], l.end.cargo[0]);
  }
  assert.ok(compared > 1000);
  assert.ok(Math.abs(differ / compared - 35 / 36) < 0.02, `${differ} of ${compared} differ`);   // as independent dice would
});

test('snake eyes (SC10): only two fresh 1s thrown together sink the cargo', () => {
  const seen = { both: 0, hunt: 0, single: 0 };
  for (let seed = 1; seed < 60000 && !(seen.both > 20 && seen.hunt > 20 && seen.single > 20); seed++) {
    engine.startFree(seed);
    while (engine.state().phase === 'hunt') engine.move('roll');
    const ones = () => engine.state().cargo.join() === '1,1';
    if (ones()) {                                                  // a pair of 1s from the hunt is safe to keep
      engine.move('stop');
      assert.equal(engine.result().ending, 'stopped');
      if (engine.result().order === 'light') assert.equal(engine.result().score, 12);
      seen.hunt++;
      continue;
    }
    const word = seed % 2 ? 'both' : engine.state().cargo[0] === 1 ? 'right' : 'left';
    engine.move(word);
    if (!ones()) continue;
    const s = engine.state();
    if (word === 'both') {
      assert.deepEqual([s.phase, s.ending, s.score], ['over', 'sunk', 0]);
      seen.both++;
    } else if (s.order !== 'rough') {
      assert.notEqual(s.ending, 'sunk');
      seen.single++;
    }
  }
  assert.ok(seen.both && seen.hunt && seen.single, JSON.stringify(seen));
});

test('the orders (SC36): a shuffled deck, each once every ten days, never the same two days running', () => {
  const orderOn = (day) => { engine.startDaily(day); return engine.state().order; };
  const n0 = Date.parse('2026-12-01') / 86400000, first = dayAfter('2026-12-01', (10 - (n0 % 10)) % 10);
  let last = null;
  for (let round = 0; round < 1500; round++) {
    const ten = Array.from({ length: 10 }, (_, i) => orderOn(dayAfter(first, round * 10 + i)));
    assert.equal(new Set(ten).size, 10);
    assert.notEqual(ten[0], last);
    last = ten[9];
  }
  for (const day of ['1000-01-01', '1969-12-31', '1970-01-01', '9999-12-31']) assert.equal(orderOn(day), orderForDay(day), day);
  const free = {};
  for (let seed = 1; seed <= 20000; seed++) {
    engine.startFree(seed);
    const { order } = engine.state();
    assert.equal(order, orderForSeed(seed));
    free[order] = (free[order] || 0) + 1;
  }
  for (const o of ORDERS) assert.ok(Math.abs(free[o] - 2000) < 250, `${o}: ${free[o]}`);
});

test('what each order pays, and rough seas', () => {
  // Every pair of dice from the hunt, stopped at once (or, for spare, with rolls in hand), against a plain list.
  const paid = {};
  for (let seed = 1; seed <= 40000; seed++) {
    engine.startFree(seed);
    while (engine.state().phase === 'hunt') engine.move('roll');
    const s = engine.state();
    engine.move('stop');
    paid[`${s.order} ${s.cargo}${s.order === 'spare' ? ` ${s.rollsLeft}` : ''}`] = engine.result().score;
  }
  const want = { 'pair 5,5': 20, 'pair 5,6': 11, 'sixes 6,6': 24, 'sixes 6,1': 13, 'sixes 5,5': 10, 'odd 5,6': 5, 'odd 2,4': 0,
    'odd 3,5': 8, 'light 1,2': 11, 'light 6,6': 2, 'light 1,1': 12, 'eight 3,4': 0, 'eight 4,4': 8, 'seven 3,4': 17, 'seven 4,4': 8,
    'row 5,4': 18, 'row 4,6': 10, 'row 1,6': 7, 'rough 1,6': 7, 'gap 6,1': 10, 'gap 1,6': 10, 'gap 3,3': 0, 'spare 4,5 1': 11, 'spare 4,5 3': 15 };
  for (const [k, v] of Object.entries(want)) assert.equal(paid[k], v, k);
  let one = 0;
  for (let seed = 1; seed < 20000 && one < 200; seed++) {
    engine.startFree(seed);
    if (engine.state().order !== 'rough') continue;
    while (engine.state().phase === 'hunt') engine.move('roll');
    engine.move(seed % 2 ? 'left' : 'both');
    const s = engine.state(), thrown = s.rows.at(-1).filter((v) => v !== null);
    assert.equal(s.ending === 'sunk', thrown.includes(1));
    if (s.ending === 'sunk') { assert.equal(s.score, 0); one++; }
  }
  assert.equal(one, 200);
});

test(`${GAMES} games: engine and reference identical after every move`, () => {
  const t = playSideBySide(engine, GAMES, 1);
  console.log(`  ${GAMES} games, ${t.moves} moves; endings: stopped ${t.stopped}, last roll ${t['last-roll']}, sunk ${t.sunk}`);
  assert.ok(t.stopped && t['last-roll'] && t.sunk, 'every ending happened');
});

test('the standard questions: every way to play a day checks to its own result, label and line', () => {
  for (let day = '2026-12-01'; day < '2027-03-01'; day = dayAfter(day)) {
    const walk = (moves) => {
      const g = new SccGame({ day });
      for (const m of moves) g.move(m);
      const { allowed } = g.look();
      const answer = engine.check({ mode: 'daily', day, moves });
      if (allowed.length) { assert.match(answer.reason, /isn't over/); allowed.forEach((m) => walk([...moves, m])); return; }
      assert.equal(answer.ok, true, `${day} ${moves}: ${answer.reason}`);
      assert.deepEqual(answer.result, g.result());
      assert.equal(answer.label, g.label());
      assert.equal(answer.line, g.line());
      assert.ok(moves.length >= 2 && moves.length <= 4);
    };
    walk([]);
  }
});

test('the standard questions: tampered and malformed games refused', () => {
  const day = '2026-12-22';
  engine.startDaily(day);
  while (engine.state().phase === 'hunt') engine.move('roll');
  const h = [...engine.state().moves];
  const check = (moves, more = {}) => engine.check({ mode: 'daily', day, moves, ...more });
  assert.equal(check([...h, 'stop']).ok, true);
  const refused = (r, why) => { assert.equal(r.ok, false); assert.match(r.reason, why); };
  refused(check([]), /isn't over/);
  refused(check(h), /isn't over/);
  refused(check(['stop']), /don't allow there \(move 1, stop\)/);
  refused(check(['both', ...h]), /move 1, both/);
  refused(check([...h, 'roll']), h.length < 4 ? /, roll\)/ : /too many/);
  refused(check([...h, 'stop', 'stop'].slice(0, 5)), /after the game ended|too many/);
  refused(check([...h, 'jump']), /not a move/);
  refused(check(Array(5).fill('roll')), /too many/);
  refused(check([...h, 'stop'], { seed: 5 }), /no seed/);
  refused(check([...h, 'stop'], { mode: 'weekly' }), /needs a day/);
  refused(engine.check({ mode: 'daily', day: '2026-02-30', moves: ['roll', 'stop'] }), /not a real day/);
  refused(engine.check({ mode: 'free', day, moves: ['roll', 'stop'] }), /needs a seed/);
  refused(engine.check({ mode: 'free', seed: -1, moves: ['roll', 'stop'] }), /needs a seed/);
  refused(engine.check({ mode: 'free', seed: 2 ** 32, moves: ['roll', 'stop'] }), /needs a seed/);
  refused(engine.check(null), /not a game/);
});

test('the streak (SC12, SC30): a day played adds 1, a day missed takes 3, today isn\'t missed yet', () => {
  const run = (from, n) => Array.from({ length: n }, (_, i) => dayAfter(from, i));
  const s = (days, today) => engine.streak(days, today);
  assert.deepEqual(s([], '2026-12-22'), { current: 0, longest: 0 });
  assert.deepEqual(s(['2026-12-22'], '2026-12-22'), { current: 1, longest: 1 });
  assert.deepEqual(s(['2026-12-22', '2026-12-22'], '2026-12-22'), { current: 1, longest: 1 }, 'one day saved twice');
  const twenty = run('2026-12-01', 20);
  assert.deepEqual(s(twenty, '2026-12-20'), { current: 20, longest: 20 });
  assert.deepEqual(s(twenty, '2026-12-21'), { current: 20, longest: 20 }, 'today not played yet: not missed');
  assert.deepEqual(s(twenty, '2026-12-22'), { current: 17, longest: 20 }, 'one day missed');
  assert.deepEqual(s([...twenty, '2026-12-22'], '2026-12-22'), { current: 18, longest: 20 });
  assert.deepEqual(s(twenty, '2027-01-20'), { current: 0, longest: 20 }, 'never below 0');
  assert.deepEqual(s([...twenty, '2026-12-25'], '2026-12-20'), { current: 20, longest: 20 }, 'a day after today is left out');
  assert.deepEqual(s(run('2027-12-30', 63), '2028-03-01'), { current: 63, longest: 63 }, 'over a new year and a leap day');
  assert.deepEqual(s(run('2027-01-01', 4000).reverse(), dayAfter('2027-01-01', 3999)), { current: 4000, longest: 4000 }, 'as many days as it takes');
  assert.throws(() => s(run('2027-01-01', 4001), '2040-01-01'), /too many/);
  assert.throws(() => s([], '2026-02-30'));
  streaksSideBySide(engine, 3000, 3);
});

function hasClang() {
  try { execFileSync(process.env.CLANG || 'clang', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
}

const BREAKS = [
  ['the leftmost die locking', 'for (int k = 0; k < DICE; k++) {\n      if (!locked_[k] && face_[k] == need_)', 'for (int k = DICE - 1; k >= 0; k--) {\n      if (!locked_[k] && face_[k] == need_)'],
  ['several locking in one roll', 'need_--; found = 1; break;', 'need_--; found = 0; break;'],
  ['the crew in by roll three', 'rolls_ < HUNT_ROLLS)', 'rolls_ < MAX_ROLLS)'],
  ['each choice leading to its own dice', 'path_ = path_ * 4 + code;', 'path_ = path_ * 4 + 1;'],
  ['the roll number in the hunt\'s dice', 'roll * 8 + place', '8 + place'],
  ['snake eyes', 'finish(E_SUNK);\n', 'finish(E_LAST_ROLL);\n'],
  ['snake eyes only on two fresh 1s', 'ones == 2 ||', '(face_[cargo_place_[0]] == 1 && face_[cargo_place_[1]] == 1) ||'],
  ['rough seas', 'order_ == O_ROUGH && ones', 'order_ == O_ROUGH && ones > 1'],
  ['a sunk cargo scoring 0', 'ending == E_SUNK ? 0 : ', ''],
  ['four rolls', 'rolls_ == MAX_ROLLS) finish', 'rolls_ == MAX_ROLLS + 1) finish'],
  ['the held die staying', 'if (!(code & (i + 1))) continue;', ''],
  ['a pair paying double', 'gap == 0 ? sum * 2', 'gap == 0 ? sum * 3'],
  ['sixes counting twice', '(b == 6 ? 6 : 0)', '0'],
  ['only odd dice', 'a & 1 ? a : 0', 'a'],
  ['light cargo', '14 - sum', '12 - sum'],
  ['under eight', 'sum < 8 ? 0', 'sum < 7 ? 0'],
  ['exactly seven', 'sum == 7 ? sum + 10', 'sum == 7 ? sum + 5'],
  ['two in a row', 'gap == 1 ? sum * 2', 'gap == 2 ? sum * 2'],
  ['the gap', 'return gap * 2', 'return gap'],
  ['spare rolls', 'sum + spare * 2', 'sum + spare'],
  ['the orders\' deck', '(u32)round * 64u', '(u32)round * 32u'],
  ['a free game\'s order', 'set_key(seed, 1000)', 'set_key(seed, 0)'],
  ['the daily seed\'s name', '"shipcaptaincrew:"', '"shipcaptaincrow:"'],
  ['a missed day costing 3', '#define MISS_COST 3', '#define MISS_COST 2'],
  ['the streak never below 0', 'current -= MISS_COST * (d[i] - d[i - 1] - 1);\n      if (current < 0) current = 0;', 'current -= MISS_COST * (d[i] - d[i - 1] - 1);'],
  ['today not missed yet', '(today - d[count - 1] - 1)', '(today - d[count - 1])'],
  ['days after today left out', 'd[i] <= today && ', ''],
  ['one day counted once', 'if (i && d[i] == d[i - 1]) continue;', ''],
];

test('a copy of the engine with one rule broken is caught', { skip: hasClang() ? false : 'clang not found' }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'scc-break-'));
  try {
    const source = readFileSync(sourcePath, 'utf8').replaceAll('\r\n', '\n');
    for (const [name, from, to] of BREAKS) {
      assert.equal(source.split(from).length, 2, `${name}: not found once in shipcaptaincrew.c`);
      const src = path.join(dir, 'broken.c'), out = path.join(dir, 'broken.wasm');
      writeFileSync(src, source.replace(from, () => to));
      execFileSync(process.env.CLANG || 'clang', [...CLANG_ARGS, '-o', out, src], { stdio: 'pipe' });
      const broken = await loadEngine(readFileSync(out));
      assert.throws(() => { playSideBySide(broken, 1500, 99); streaksSideBySide(broken, 300, 5); }, undefined, `breaking ${name} wasn't caught`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
