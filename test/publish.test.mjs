// Publishing: the lexicon (scripts/publish-lexicons.mjs) and the tile (scripts/publish-tile.mjs), against a stand-in
// account server; the approved set (engine, declaration, lexicon copy); the declaration; and the lexicon against
// the records the game actually makes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { runPublish, newTid, rakuLink, readManifestFields, ACCOUNT, COLLECTION, FILES, ICONS, SCREENSHOTS, ENGINE_CID, DECLARATION_CID, LEXICON_CID, LEXICON_ID } from '../scripts/publish-tile.mjs';
import { runPublish as runLexicons, readLexicons, TXT, FAMILY } from '../scripts/publish-lexicons.mjs';
import { rawCid } from '../scripts/lib/cid.js';
import { dagCborCid } from '../scripts/lib/dagcbor.js';
import { loadEngine } from '../engine/engine.js';
import { toData } from '../tile/keep.js';
import { recordFromEngine, COLLECTION as GAME_COLLECTION } from '../tile/scc-record.js';
import { MOVES, ORDERS } from '../reference/scc-ref.mjs';
import { checkDeclaration2, checkShape } from './declaration-v2.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url));
const PDS = 'https://fibercap.us-west.host.bsky.network';
const PASSWORD = 'abcd-efgh-ijkl-mnop';
const quiet = () => {};
const yes = async () => 'y';
const KEY = '3n5cshipcrew2';

function server({ password = PASSWORD, swapFails = false, sessionDid = ACCOUNT.did } = {}) {
  const records = new Map();           // collection/rkey -> { cid, value }
  const blobs = new Map();
  const calls = [];
  let n = 0;
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    calls.push(u.pathname.split('/').pop().split('.').pop());
    if (u.host === 'plc.directory') return json({ id: ACCOUNT.did, alsoKnownAs: [`at://${ACCOUNT.handle}`], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }] });
    if (u.pathname.endsWith('createSession')) return JSON.parse(init.body).password === password ? json({ did: sessionDid, accessJwt: 'jwt' }) : json({ error: 'AuthenticationRequired', message: 'Invalid identifier or password' }, 401);
    if (u.pathname.endsWith('getRecord')) {
      const k = `${u.searchParams.get('collection')}/${u.searchParams.get('rkey')}`;
      const r = records.get(k);
      if (!r) return json({ error: 'RecordNotFound', message: 'Could not locate record' }, 400);
      // A real server hands records back in its own key order.
      return json({ uri: `at://${ACCOUNT.did}/${k}`, cid: r.cid, value: Object.fromEntries(Object.entries(r.value).reverse()) });
    }
    if (u.pathname.endsWith('uploadBlob')) {
      const bytes = new Uint8Array(init.body);
      const cid = await rawCid(bytes);
      blobs.set(cid, { bytes, type: init.headers['Content-Type'] });
      return json({ blob: { $type: 'blob', ref: { $link: cid }, mimeType: init.headers['Content-Type'], size: bytes.length } });
    }
    if (u.pathname.endsWith('createRecord') || u.pathname.endsWith('putRecord')) {
      const b = JSON.parse(init.body);
      const k = `${b.collection}/${b.rkey}`;
      const had = records.get(k);
      if (u.pathname.endsWith('createRecord') && had) return json({ error: 'InvalidRequest', message: 'Record already exists' }, 400);
      if (u.pathname.endsWith('putRecord') && b.collection === COLLECTION && (swapFails || !had || b.swapRecord !== had.cid)) return json({ error: 'InvalidSwap', message: 'Record was at bafy…' }, 400);
      const cid = `bafyreishipcrew${++n}aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`;
      records.set(k, { cid, value: b.record });
      return json({ uri: `at://${ACCOUNT.did}/${k}`, cid });
    }
    return json({ error: 'NotFound' }, 404);
  };
  return { fetchImpl, calls, blobs, records };
}
const LEXICON_PUBLISHED = { [LEXICON_ID]: { uri: `at://${ACCOUNT.did}/com.atproto.lexicon.schema/${LEXICON_ID}`, cid: 'bafyreilex', text: JSON.stringify(JSON.parse(readFileSync(new URL(`../lexicons/${LEXICON_ID}.json`, import.meta.url), 'utf8'))) } };
function store(initial = { lexicons: LEXICON_PUBLISHED }) {
  let pub = initial;
  return { readPublished: () => pub, writePublished: (o) => { pub = structuredClone(o); }, get published() { return pub; } };
}
const base = (s, st, over = {}) => ({ fetchImpl: s.fetchImpl, ask: yes, askHidden: async () => PASSWORD, log: quiet, env: {}, saveBackup: () => {},
  readPublished: st.readPublished, writePublished: st.writePublished, tid: () => KEY, now: () => new Date('2026-12-22T20:00:00Z'), ...over });

// ---- the tile ----

test('the files published, and the approved set', async () => {
  assert.deepEqual(FILES.map((f) => f.path), ['/', '/engine.wasm', '/engine.js', '/game.js', '/scenery.js', '/sound.js', '/orders.js', '/keep.js', '/scc-record.js', '/game-client.js', '/declaration.json', '/cafe.thunderbird.shipcaptaincrew.game.json', '/icon.png', '/banner.jpg']);
  assert.equal(FILES.find((f) => f.path === '/engine.wasm').type, 'application/wasm');
  for (const f of FILES) assert.ok(read(f.file.replaceAll('\\', '/')).length > 0, f.file);
  assert.equal(await rawCid(new Uint8Array(read('engine/engine.wasm'))), ENGINE_CID);
  assert.equal(await rawCid(new Uint8Array(read('tile/declaration.json'))), DECLARATION_CID, 'the declaration changed: its CID in scripts/publish-tile.mjs (and in the hosts) must change on purpose');
  assert.equal(await rawCid(new Uint8Array(read(`tile/${LEXICON_ID}.json`))), LEXICON_CID, 'the lexicon copy changed: its CID must change on purpose');
  assert.ok(read(`tile/${LEXICON_ID}.json`).equals(read(`lexicons/${LEXICON_ID}.json`)), "the tile's lexicon copy is the lexicon, byte for byte");
  assert.equal(ACCOUNT.handle, 'thunderbird.cafe');
  assert.deepEqual(readdirSync(new URL('../tile/', import.meta.url)).filter((f) => f !== 'manifest.json' && f !== 'index.html').map((f) => `/${f}`).sort(), FILES.map((f) => f.path).filter((p) => p !== '/').sort(), 'every file in tile\\ is published, and nothing else is there');
  for (const f of FILES.filter((x) => /javascript|html/.test(x.type))) assert.doesNotMatch(read(f.file.replaceAll('\\', '/')).toString(), /from ['"]\.\.\//, 'nothing from outside the tile');
  const m = readManifestFields(read('tile/manifest.json').toString());
  assert.equal(m.name, 'Ship, Captain, and Crew');
  assert.deepEqual(m.sizing, { width: 480, height: 680 });
  assert.equal(read('tile/banner.jpg').subarray(0, 2).toString('hex'), 'ffd8', 'the preview picture is a JPEG');
  const attrs = read('.gitattributes').toString();
  for (const f of ['tile/declaration.json', `tile/${LEXICON_ID}.json`, 'tile/engine.wasm']) assert.match(attrs, new RegExp(`^${f.replace(/[.]/g, '\\.')} (binary|-text)$`, 'm'), `git keeps ${f}'s bytes`);
});

const DECLARATION = () => JSON.parse(read('tile/declaration.json'));

test('the declaration (SC31): version 2, one a host can honor', () => {
  const d = DECLARATION();
  assert.equal(checkDeclaration2(d, GAME_COLLECTION), null);
  assert.equal(d.statement, "No network. Saves at most one game a day. Isn't told who you are. Each day's dice are picked so there's always a choice to make.");
  assert.deepEqual(d.writes.hostAdds, ['$type', 'game', 'engine', 'declaration', 'createdAt']);
  assert.ok(FILES.some((f) => f.path === d.lexicon.path) && FILES.some((f) => f.path === d.engine.path), 'it names files the tile carries');
  assert.ok(read('tile/declaration.json').length < 16 * 1024);
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(read('tile/index.html').toString())[1];
  assert.doesNotMatch(csp, /https?:|wss?:|connect-src [^;]*\*/, 'network: none');
});

test('the declaration: anything loosened, left out or unknown is refused', () => {
  const changes = {
    'two dailies a day': (d) => { d.houseRules.daily.atMost = 2; }, 'a wider window': (d) => { d.houseRules.daily.window.push('any day'); }, 'the network': (d) => { d.network = 'some'; },
    'who is playing': (d) => { d.identity = 'optional'; }, 'a promise nobody knows': (d) => { d.extra = 'we also promise'; }, 'an entry deeper in': (d) => { d.engine.streak.extra = 1; },
    'the days, not only two numbers': (d) => { d.tells.streak.push('days'); }, 'free games saved': (d) => { d.neverSaved = []; }, 'free games allowed': (d) => { d.houseRules.modes.free = { requires: ['seed'], forbids: ['day'] }; },
    'files with progress': (d) => { d.files = 'with progress'; }, 'another collection read': (d) => { d.reads[0].collection = 'app.bsky.feed.post'; }, 'read by the game': (d) => { d.reads[0].by = 'the game'; },
    'the declaration not in the record': (d) => { d.writes.hostAdds = ['$type', 'game', 'engine', 'createdAt']; }, 'a bigger engine': (d) => { d.engine.limits.bytes = 1e6; }, 'more remembered': (d) => { d.remembers.maxBytes = 1e7; },
    'remembered elsewhere': (d) => { d.remembers.where = 'a server'; }, 'no word on the days': (d) => { delete d.days; }, 'version 1': (d) => { d.declaration = 1; }, 'version 3': (d) => { d.declaration = 3; },
  };
  for (const [what, change] of Object.entries(changes)) { const d = DECLARATION(); change(d); assert.notEqual(checkDeclaration2(d, GAME_COLLECTION), null, what); }
});

test("the engine keeps within what's declared, and has every call named", () => {
  const d = DECLARATION(), x = new WebAssembly.Instance(new WebAssembly.Module(read('engine/engine.wasm')), {}).exports;
  assert.ok(read('engine/engine.wasm').length <= d.engine.limits.bytes);
  assert.ok(x.memory.buffer.byteLength <= d.engine.limits.memoryBytes);
  for (const call of [d.engine.essentials.daily.call, d.engine.answers.label, d.engine.answers.line, d.engine.moves.input, d.engine.streak.call, d.engine.streak.cap]) assert.equal(typeof x[call], 'function', call);
  // The streak asked exactly as the declaration says a host should.
  const days = ['2026-12-21', '2026-12-19', '2026-12-20'].map((s) => Date.parse(`${s}T00:00:00Z`) / 86400000);
  const view = new DataView(x.memory.buffer, x.std_input(), 12);
  days.forEach((n, i) => view.setInt32(i * 4, n, true));
  assert.equal(x.std_streak(3, 2026, 12, 22), 1);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.std_output(), x.std_output_len()))), { current: 3, longest: 3 });
});

test('what a host remembers is within the declared size', () => {
  const most = { mode: 'free', daily: { day: '2026-12-22', moves: ['roll', 'right', 'right', 'right'], saved: {} }, free: { seed: 4294967295, moves: ['roll', 'right', 'right', 'right'] } };
  assert.ok(JSON.stringify(toData(most)).length <= DECLARATION().remembers.maxBytes);
});

test('a dry run, the first time: says it makes a new record, writes nothing', async () => {
  const s = server(); const st = store();
  const lines = [];
  const r = await runPublish(base(s, st, { dryRun: true, log: (l) => lines.push(l) }));
  assert.equal(r.changed, false);
  assert.deepEqual(r.due, FILES.map((f) => f.path));
  assert.match(lines.join('\n'), /makes a new record/);
  assert.match(lines.join('\n'), new RegExp(`Approved set: engine ${ENGINE_CID}, declaration ${DECLARATION_CID}, lexicon copy ${LEXICON_CID}`));
  assert.deepEqual(s.calls, [ACCOUNT.did]);   // plc.directory only
  assert.equal(st.published.tile, undefined, 'nothing written');
});

test('the first publish: a new record from thunderbird.cafe, its manifest address right, published.json\'s tile part written', async () => {
  const s = server(); const st = store({ account: { handle: 'thunderbird.cafe', did: ACCOUNT.did }, lexicons: LEXICON_PUBLISHED });
  const r = await runPublish(base(s, st));
  assert.equal(r.changed, true);
  assert.equal(r.uri, `at://${ACCOUNT.did}/${COLLECTION}/${KEY}`);
  assert.ok(s.calls.includes('createRecord') && !s.calls.includes('putRecord'));
  const rec = s.records.get(`${COLLECTION}/${KEY}`).value;
  assert.equal(rec.$type, COLLECTION);
  assert.equal(rec.cid, await dagCborCid(rec.tile));
  assert.deepEqual(Object.keys(rec.tile.resources).sort(), FILES.map((f) => f.path).sort());
  assert.equal(rec.tile.resources['/engine.wasm']['content-type'], 'application/wasm');
  assert.equal(rec.tile.resources['/engine.wasm'].src.ref.$link, ENGINE_CID);
  assert.deepEqual(rec.tile.icons, ICONS);
  assert.deepEqual(rec.tile.screenshots, [{ src: '/banner.jpg', sizes: '1280x720' }], 'the card\'s preview picture');
  assert.deepEqual(rec.tile.screenshots, SCREENSHOTS);
  assert.equal(rec.tile.name, 'Ship, Captain, and Crew');
  for (const f of FILES) assert.equal(rec.tile.resources[f.path].src.ref.$link, await rawCid(new Uint8Array(read(f.file.replaceAll('\\', '/')))));
  assert.equal(st.published.tile.uri, r.uri);
  assert.equal(st.published.tile.engine, ENGINE_CID);
  assert.equal(st.published.tile.declaration, DECLARATION_CID);
  assert.equal(st.published.tile.lexicon, LEXICON_CID);
  assert.equal(rec.tile.resources['/declaration.json'].src.ref.$link, DECLARATION_CID);
  assert.equal(rec.tile.resources[`/${LEXICON_ID}.json`].src.ref.$link, LEXICON_CID);
  assert.equal(st.published.tile.raku, rakuLink(r.uri));
  assert.deepEqual(st.published.tile.earlier, []);
  assert.ok(st.published.lexicons[LEXICON_ID], 'the lexicon part of published.json is kept');
});

test('run again with nothing changed: nothing to do; a changed page: only it uploaded, same address, swapRecord, the engine unchanged', async () => {
  const s = server(); const st = store();
  await runPublish(base(s, st));
  const first = st.published.tile;
  s.calls.length = 0;
  const same = await runPublish(base(s, st));
  assert.equal(same.changed, false);
  assert.ok(!s.calls.includes('createSession'));
  const html = new TextEncoder().encode('<!doctype html><title>changed</title>');
  const readFile = (f) => (f.endsWith('index.html') ? html : new Uint8Array(read(f.replaceAll('\\', '/'))));
  s.calls.length = 0;
  const r = await runPublish(base(s, st, { readFile }));
  assert.equal(r.uri, first.uri);
  assert.equal(s.calls.filter((c) => c === 'uploadBlob').length, 1);
  assert.ok(s.calls.includes('putRecord') && !s.calls.includes('createRecord'));
  assert.equal(st.published.tile.earlier.length, 1);
  assert.equal(st.published.tile.earlier[0].cid, first.cid);
  assert.equal(st.published.tile.files['/'], await rawCid(html));
  assert.equal(st.published.tile.files['/engine.wasm'], ENGINE_CID, 'a page change leaves the engine (and Raku\'s approval) as it was');
  assert.equal(st.published.tile.files['/declaration.json'], DECLARATION_CID);
  assert.equal(st.published.tile.files[`/${LEXICON_ID}.json`], LEXICON_CID);
});

test('only the approved set is published: engine, declaration, lexicon copy; and the lexicon as published', async () => {
  const flip = (bytes) => { const b = new Uint8Array(bytes); b[b.length - 2] ^= 1; return b; };
  const files = (over) => (f) => { const k = f.replaceAll('\\', '/'); return over[k] ? over[k] : new Uint8Array(read(k)); };
  const tries = [
    [{ 'tile/engine.wasm': flip(read('engine/engine.wasm')) }, /isn't engine\\engine\.wasm/],
    [{ 'tile/engine.wasm': flip(read('engine/engine.wasm')), 'engine/engine.wasm': flip(read('engine/engine.wasm')) }, /engine's CID .* not the approved/],
    [{ 'tile/declaration.json': new TextEncoder().encode(read('tile/declaration.json').toString().replace('"atMost": 1', '"atMost": 2')) }, /declaration's CID .* not the approved/],
    [{ [`tile/${LEXICON_ID}.json`]: flip(read(`lexicons/${LEXICON_ID}.json`)) }, /isn't lexicons/],
    [{ [`tile/${LEXICON_ID}.json`]: flip(read(`lexicons/${LEXICON_ID}.json`)), [`lexicons/${LEXICON_ID}.json`]: flip(read(`lexicons/${LEXICON_ID}.json`)) }, /lexicon copy's CID .* not the approved/],
  ];
  for (const [over, why] of tries) {
    const s = server();
    await assert.rejects(runPublish(base(s, store(), { readFile: files(over) })), why);
    assert.equal(s.records.size, 0);
  }
  // The lexicon must already be published, as it is.
  await assert.rejects(runPublish(base(server(), store({}))), /isn't in published\.json yet/);
  await assert.rejects(runPublish(base(server(), store({ lexicons: { [LEXICON_ID]: { ...LEXICON_PUBLISHED[LEXICON_ID], text: '{"lexicon":1}' } } }))), /isn't the lexicon as published/);
});

test('refusals: another account\'s password, a record changed meanwhile, no password, "no" at the question, another account\'s record', async () => {
  await assert.rejects(runPublish(base(server({ sessionDid: 'did:plc:someoneelse' }), store())), /different account/);
  const s3 = server({ swapFails: true }); const st3 = store();
  await runPublish(base(s3, st3));
  const readFile = (f) => (f.endsWith('index.html') ? new TextEncoder().encode('<p>x</p>') : new Uint8Array(read(f.replaceAll('\\', '/'))));
  await assert.rejects(runPublish(base(s3, st3, { readFile })), /changed after it was read/);
  await assert.rejects(runPublish(base(server(), store(), { askHidden: async () => '' })), /No app password/);
  const s4 = server();
  const r = await runPublish(base(s4, store(), { ask: async () => 'n' }));
  assert.equal(r.changed, false);
  assert.equal(s4.records.size, 0);
  await assert.rejects(runPublish(base(server(), store({ lexicons: LEXICON_PUBLISHED, tile: { uri: 'at://did:plc:other/ing.dasl.masl/3abc' } }))), /another account/);
  assert.match(newTid(Date.parse('2026-11-22T20:00:00Z'), 5), /^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/);
});

// ---- the lexicon ----

test('the lexicon: one record type under cafe.thunderbird.shipcaptaincrew., named by its file, matching the game\'s collection; the moves in the engine\'s order', async () => {
  const lexicons = readLexicons();
  assert.deepEqual(lexicons.map((l) => l.id), [LEXICON_ID]);
  assert.equal(lexicons[0].id, GAME_COLLECTION);
  assert.equal(TXT, '_lexicon.shipcaptaincrew');
  assert.equal(FAMILY, 'cafe.thunderbird.shipcaptaincrew.');
  const main = lexicons[0].defs.main;
  assert.equal(main.type, 'record');
  assert.equal(main.key, 'tid');
  const engine = await loadEngine(read('engine/engine.wasm'));
  assert.deepEqual(main.record.properties.moves.items.enum, engine.moveNames, 'the lexicon lists the moves in the engine\'s order');
  assert.deepEqual(engine.moveNames, MOVES);
  assert.deepEqual(main.record.properties.order.knownValues, ORDERS);
});

test('every record the game makes, with what the host adds, fits the lexicon and the declared size', async () => {
  const lexicon = readLexicons()[0], engine = await loadEngine(read('engine/engine.wasm')), max = DECLARATION().writes.maxBytes;
  const host = { $type: GAME_COLLECTION, game: { uri: 'at://did:plc:6vxjigxrqizmbo56gojxico3/ing.dasl.masl/3n5cshipcrew2', cid: LEXICON_CID }, engine: ENGINE_CID, declaration: DECLARATION_CID, createdAt: '2026-12-22T20:00:00.000Z' };
  const endings = new Set(), orders = new Set(), scores = new Set();
  let sample = null;
  for (let n = 0; n < 400; n++) {
    const day = new Date(Date.UTC(2026, 11, 1 + n)).toISOString().slice(0, 10);
    for (const words of [['stop'], ['left', 'stop'], ['both', 'both', 'both'], ['right', 'both', 'left']]) {
      engine.startDaily(day);
      while (engine.state().phase === 'hunt') engine.move('roll');
      for (const w of words) if (engine.state().phase === 'cargo') engine.move(w);
      if (engine.state().phase === 'cargo') engine.move('stop');
      const rec = { ...host, ...recordFromEngine(engine) };
      endings.add(rec.ending); orders.add(rec.order); scores.add(rec.score);
      assert.equal(checkShape(lexicon, rec), null, JSON.stringify(rec));
      assert.ok(new TextEncoder().encode(JSON.stringify(rec)).length <= max);
      sample = rec;
    }
  }
  assert.deepEqual([...endings].sort(), ['last-roll', 'stopped', 'sunk']);
  assert.equal(orders.size, 10);
  assert.ok(scores.has(0) && Math.max(...scores) === 24);
  for (const bad of [{ moves: ['jump', 'stop'] }, { moves: ['roll'] }, { cargo: [1] }, { cargo: [0, 7] }, { score: 25 }, { crewRoll: 4 }, { rolls: 5 }, { day: '2026' }, { declaration: 'x' }, { seed: 4 }, { mode: 5 }, { game: 'x' }]) assert.notEqual(checkShape(lexicon, { ...sample, ...bad }), null, JSON.stringify(bad));
  const { order, ...without } = sample;
  assert.notEqual(checkShape(lexicon, without), null);
});

test('the lexicon publisher: a dry run lists it as new and writes nothing; a publish writes it once, then has nothing to do', async () => {
  const s = server(); const st = store({});
  const r1 = await runLexicons(base(s, st, { dryRun: true }));
  assert.deepEqual(r1.due, [LEXICON_ID]);
  assert.ok(!s.calls.includes('putRecord'));
  const r2 = await runLexicons(base(s, st));
  assert.equal(r2.changed, true);
  assert.ok(s.records.has(`com.atproto.lexicon.schema/${LEXICON_ID}`));
  assert.equal(st.published.lexicons[LEXICON_ID].text, JSON.stringify(readLexicons()[0]));
  const r3 = await runLexicons(base(s, st));
  assert.equal(r3.changed, false);
  await assert.rejects(runLexicons(base(server({ sessionDid: 'did:plc:someoneelse' }), store({}))), /different account/);
});

test('both publishers share published.json without losing each other\'s part', async () => {
  const s = server(); const st = store({});
  await runLexicons(base(s, st));
  await runPublish(base(s, st));
  assert.ok(st.published.lexicons[LEXICON_ID] && st.published.tile.uri);
  await runLexicons(base(s, st, { lexicons: [{ ...readLexicons()[0], description: 'changed' }] }));
  assert.ok(st.published.tile.uri, 'publishing the lexicon again keeps the tile part');
});
