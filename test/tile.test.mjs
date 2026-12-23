// The tile's files: the engine copies, the kit's helper, the manifest, the page's policy, the orders' words, records that
// check as a host would check them, and what the page keeps for a host that remembers games.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadEngine, ORDERS } from '../tile/engine.js';
import { recordFromEngine, checkRecord, COLLECTION } from '../tile/scc-record.js';
import { ORDER_LINES } from '../tile/orders.js';
import { ORDER_CARDS } from '../tools/orders.js';
import { toData, readKept, readDown, helloMessage, keepMessage, stateMessage, UP, DOWN } from '../tile/keep.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => readFileSync(path.join(root, ...p));
const contagion = process.env.CONTAGION_DIR || path.join(root, '..', 'contagion-tile');
const engine = await loadEngine(read('tile', 'engine.wasm'));
const DAY = '2026-12-22';

/** A daily played with these cargo moves (the hunt plays itself), as its record. */
function daily(day, ...words) {
  engine.startDaily(day);
  while (engine.state().phase === 'hunt') engine.move('roll');
  for (const w of words) if (engine.state().phase === 'cargo') engine.move(w);
  if (engine.state().phase === 'cargo') engine.move('stop');
  return recordFromEngine(engine);
}

test("the tile's engine.wasm and engine.js are exact copies of engine/", () => {
  assert.ok(read('tile', 'engine.wasm').equals(read('engine', 'engine.wasm')));
  assert.ok(read('tile', 'engine.js').equals(read('engine', 'engine.js')), 'copy engine\\engine.js into tile\\');
});

test("the tile's game-client.js is the same as Contagion's (the kit's)", { skip: existsSync(path.join(contagion, 'tile', 'game-client.js')) ? false : `Contagion isn't at ${contagion}` }, () => {
  assert.ok(read('tile', 'game-client.js').equals(readFileSync(path.join(contagion, 'tile', 'game-client.js'))));
});

test('the manifest, and every file the page asks for', () => {
  const m = JSON.parse(read('tile', 'manifest.json'));
  assert.equal(m.name, 'Ship, Captain, and Crew');
  assert.deepEqual(m.sizing, { width: 480, height: 680 });
  const files = readdirSync(path.join(root, 'tile'));
  for (const f of files.filter((n) => /\.(js|html)$/.test(n))) {
    for (const [, name] of read('tile', f).toString().matchAll(/(?:from|src=|fetch\()\s*['"]\.\/([\w.-]+)['"]/g)) assert.ok(files.includes(name), `${f} asks for ${name}`);
  }
});

test("the page's policy: no network, WebAssembly allowed, no address outside", () => {
  const html = read('tile', 'index.html').toString();
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html)[1];
  assert.match(csp, /default-src 'self' blob: data:;/);
  assert.match(csp, /'wasm-unsafe-eval'/);
  assert.doesNotMatch(csp, /connect-src|https?:/);
  for (const f of ['index.html', 'game.js', 'scenery.js', 'sound.js', 'keep.js', 'orders.js', 'scc-record.js', 'engine.js']) {
    const code = read('tile', f).toString().replace(/<!--[\s\S]*?-->/g, '').replaceAll('http://www.w3.org/2000/svg', '');
    assert.doesNotMatch(code, /https?:\/\//, f);
  }
});

test('the page makes no claims about its host (SC15): those are the host\'s to say', () => {
  const words = ['index.html', 'game.js'].map((f) => read('tile', f).toString().replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*\/\/.*$/gm, '')).join('\n');
  assert.doesNotMatch(words, /Raku|see your account|who you are|no network/i);
});

test('every order has its words, the same as the fast test page\'s', () => {
  assert.deepEqual(Object.keys(ORDER_LINES), ORDERS);
  for (const { id, line } of ORDER_CARDS) assert.equal(ORDER_LINES[id], line);
});

test('a finished daily is a record that checks; a changed one doesn\'t', () => {
  assert.equal(COLLECTION, 'cafe.thunderbird.shipcaptaincrew.game');
  for (let d = 1; d <= 28; d++) {
    const day = `2027-02-${String(d).padStart(2, '0')}`;
    for (const words of [[], ['left'], ['both', 'both', 'both'], ['right', 'left']]) {
      const r = daily(day, ...words);
      assert.ok(checkRecord(engine, r).ok);
      assert.deepEqual(Object.keys(r), ['mode', 'day', 'order', 'moves', 'ending', 'crewRoll', 'rolls', 'cargo', 'score']);
      const changes = [{ score: r.score + 1 }, { order: r.order === 'pair' ? 'gap' : 'pair' }, { cargo: [r.cargo[0] % 6 + 1, r.cargo[1]] }, { rolls: r.rolls + 1 }, { crewRoll: r.crewRoll + 1 },
        { ending: r.ending === 'sunk' ? 'stopped' : 'sunk' }, { mode: 'free' }, { seed: 1 }, { extra: true }, { moves: ['stop', ...r.moves] }];
      for (const c of changes) assert.equal(checkRecord(engine, { ...r, ...c }).ok, false, JSON.stringify(c));
      const { score, ...short } = r;
      assert.equal(checkRecord(engine, short).ok, false);
    }
  }
  engine.startDaily(DAY);
  assert.equal(recordFromEngine(engine), null, 'nothing to save before the end');
});

test('remembering: the messages', () => {
  assert.deepEqual(helloMessage(), { action: UP, payload: { type: 'hello', version: 1 } });
  assert.deepEqual(keepMessage({ a: 1 }).payload, { type: 'keep', data: { a: 1 } });
  assert.deepEqual(stateMessage('s1', 2).payload, { type: 'state', id: 's1', data: 2 });
  assert.deepEqual(readDown({ action: DOWN, payload: { type: 'start' } }), { type: 'start', data: null });
  assert.deepEqual(readDown({ action: DOWN, payload: { type: 'save', id: 's1' } }), { type: 'save', id: 's1' });
  for (const m of [null, 5, {}, { action: DOWN }, { action: UP, payload: { type: 'start' } }, { action: DOWN, payload: { type: 'save' } }, { action: DOWN, payload: { type: 'save', id: 'x'.repeat(201) } }, { action: DOWN, payload: { type: 'keep' } }]) assert.equal(readDown(m), null);
});

test('remembering: every point of a game comes back; anything else is dropped', () => {
  const full = daily(DAY, 'left', 'both').moves;
  for (let n = 0; n <= full.length; n++) {
    const games = { mode: 'daily', daily: { day: DAY, moves: full.slice(0, n), saved: n === full.length ? { uri: 'at://x' } : null }, free: null };
    const data = JSON.parse(JSON.stringify(toData(games)));
    assert.deepEqual(readKept(data, engine, DAY), { mode: 'daily', daily: { day: DAY, moves: full.slice(0, n), saved: n === full.length }, free: null });
  }
  assert.ok(!JSON.stringify(toData({ mode: 'daily', daily: { day: DAY, moves: [], saved: { uri: 'at://did:plc:me/x/y' } }, free: null })).includes('did:'), 'no address is kept');
  const good = { v: 1, mode: 'free', daily: { day: DAY, moves: ['roll'], saved: false }, free: { seed: 7, moves: ['roll'] } };
  assert.equal(readKept(good, engine, DAY).mode, 'free');
  assert.equal(readKept(good, engine, '2026-12-23').daily, null, "yesterday's daily");
  assert.equal(readKept({ ...good, daily: { ...good.daily, saved: true } }, engine, DAY).daily.saved, false, 'an unfinished game isn\'t saved');
  assert.equal(readKept({ ...good, daily: { ...good.daily, moves: ['stop'] } }, engine, DAY).daily, null, 'a move the rules refuse');
  assert.equal(readKept({ ...good, free: { seed: 2 ** 32, moves: [] } }, engine, DAY).mode, 'daily', 'no free game to show');
  for (const bad of [null, [], 'x', {}, { v: 2 }, { v: 1 }, { v: 1, daily: { day: DAY, moves: 'roll' } }, { v: 1, free: { seed: 7, moves: Array(9).fill('roll') } }]) assert.equal(readKept(bad, engine, DAY), null);
});

test('sound: every sound the game plays is there, sensible, and made in code', async () => {
  const { SOUND_SETTINGS: s } = await import('../tile/sound.js');
  const game = read('tile', 'game.js').toString();
  const played = new Set([...game.matchAll(/sound\.play\('(\w+)'/g)].map((m) => m[1]).concat('home', 'homeHigh', 'ship', 'captain', 'crew'));
  assert.deepEqual([...played].sort(), Object.keys(s.sounds).sort());
  for (const [name, notes] of Object.entries(s.sounds)) for (const n of notes) {
    assert.ok(['triangle', 'sine', 'square', 'sawtooth', 'noise'].includes(n.wave), name);
    assert.ok(n.from >= 100 && n.to >= 100 && n.at >= 0 && n.dur > 0 && n.dur < 4 && n.gain > 0 && n.gain <= 1 && n.attack < n.dur, `${name}: ${JSON.stringify(n)}`);
  }
  assert.doesNotMatch(read('tile', 'index.html') + game, /<audio|new Audio|\.(mp3|wav|ogg|m4a)\b/);
});
