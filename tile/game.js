// Ship, Captain, and Crew: the page's play. Every rule is the engine's (engine.wasm); this file tells it each move, shows
// what it says, and talks to a host. The words, the pace and the drawing are the approved mockup's (SC22 to SC27, SC37).
import { loadEngine } from './engine.js';
import { connectToHost } from './game-client.js';
import { createScenery } from './scenery.js';
import { ORDER_LINES } from './orders.js';
import { createSoundEngine, SOUND_SETTINGS } from './sound.js';
import { recordFromEngine, COLLECTION } from './scc-record.js';
import { helloMessage, keepMessage, stateMessage, readDown, readKept, toData } from './keep.js';

const $ = (s) => document.querySelector(s);
const tile = $('#tile'), rowsEl = $('#rows');
const query = new URLSearchParams(location.search);       // ?seed= (a free game's dice) and ?water=2d, for the checks
const engine = await loadEngine(await (await fetch('./engine.wasm')).arrayBuffer());

// ---- motion ----
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let still = calm.matches;
const scene = createScenery(tile, { still, simple: query.get('water') === '2d' });
const setStill = () => { still = calm.matches; tile.classList.toggle('still', still); scene.setStill(still); };
calm.addEventListener('change', setStill);
setStill();
const read = (ms) => new Promise((r) => setTimeout(r, ms));                      // time to read a message: never shortened
const wait = (ms) => new Promise((r) => setTimeout(r, still ? Math.min(ms, 60) : ms));

// ---- sound (sound.js): on by default, silent until the first tap, muted for this visit by the speaker ----
const sound = createSoundEngine(SOUND_SETTINGS);
let muted = false;
for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, () => sound.unlock(), { capture: true });
document.addEventListener('visibilitychange', () => sound.pause(document.hidden));
/** The light and the weather, and the sea's sound with them: rougher as the night draws in, roughest in a storm. */
function weather(w) {
  scene.want(w);
  const { night, storm } = scene.wants();
  sound.sea(storm ? 1 : night * 0.55);
}
function drawMute() {
  const b = $('#muteBtn'), label = muted ? 'Sound is off. Turn it on' : 'Sound is on. Mute it';
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5V14.500H7.500L12 18.500V5.500L7.500 9.500Z" fill="currentColor"/>${muted ? '<path d="M16 9.500L21 14.500M21 9.500L16 14.500"/>' : '<path d="M15.500 9.200Q17.500 12 15.500 14.800M18.300 6.800Q22 12 18.300 17.200"/>'}</svg>`;
  b.setAttribute('aria-label', label);
  b.title = label;
  b.setAttribute('aria-pressed', muted);
}
$('#muteBtn').onclick = () => { muted = !muted; sound.mute(muted); drawMute(); if (!muted) sound.play('click'); };
drawMute();

// ---- the games: today's daily, and one free game ----
/** The calendar day in Denver, "2026-12-22". */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const longDay = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' });
const newDaily = () => ({ day: today(), moves: [], saved: null });
const newFree = (seed) => ({ seed: seed ?? crypto.getRandomValues(new Uint32Array(1))[0], moves: [] });
const asked = /^\d{1,10}$/.test(query.get('seed') || '') ? Number(query.get('seed')) >>> 0 : undefined;
const games = { mode: 'daily', daily: newDaily(), free: null };
const game = () => games[games.mode];
/** The engine set to the game on screen, its moves played. */
function setEngine() {
  const g = game();
  if (games.mode === 'daily') engine.startDaily(g.day); else engine.startFree(g.seed);
  for (const m of g.moves) engine.move(m);
  return engine.state();
}
let token = 0;               // a new number whenever the screen starts over: anything still animating for an old one stops
let touched = false;         // a move was made here, so a late "start" from the host mustn't replace it
let held = new Set();        // the cargo dice held (0 left, 1 right)
let slots = [];              // the two cargo dice's places on the latest row

/** One move, to the engine and then to whoever remembers the game. */
function play(word) {
  if (!engine.move(word)) throw new Error(`the engine refused ${word}`);
  touched = true;
  game().moves.push(word);
  keep();
  return engine.state();
}

// ---- dice ----
const PIPS = { 1: [[50, 50]], 2: [[28, 28], [72, 72]], 3: [[26, 26], [50, 50], [74, 74]], 4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[27, 27], [73, 27], [50, 50], [27, 73], [73, 73]], 6: [[29, 24], [71, 24], [29, 50], [71, 50], [29, 76], [71, 76]] };
const pips = (v) => PIPS[v].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="#1d2a3a"/>`).join('');
const face = (v) => `<svg viewBox="0 0 100 100" aria-hidden="true">${pips(v)}</svg>`;
const CREW = { 6: 'ship', 5: 'captain', 4: 'crew' };

function makeDie(v, kind = 'div') {
  const d = document.createElement(kind);
  d.className = 'die';
  d.innerHTML = face(v);
  d.style.setProperty('--r', `${(Math.random() * 12 - 6).toFixed(1)}deg`);
  if (kind !== 'button') { d.setAttribute('role', 'img'); d.setAttribute('aria-label', String(v)); }
  return d;
}
function addRow() {
  const row = document.createElement('div');
  row.className = 'drow';
  for (let i = 0; i < 5; i++) { const s = document.createElement('div'); s.className = 'slot'; row.append(s); }
  rowsEl.append(row);
  return [...row.children];
}
function tag(slot, text, cls = '') {
  const e = document.createElement('span');
  e.className = `tag ${cls}`;
  e.textContent = text;
  slot.append(e);
}
/** Dice falling into their places: [{ slot, v }], each given its el. */
async function drop(list, tk) {
  if (still) sound.play('land'); else sound.play('rattle');
  await Promise.all(list.map(async (o, n) => {
    const d = o.el = makeDie(o.v);
    if (still) { o.slot.append(d); return; }
    const ms = 650 + n * 130 + Math.random() * 120;
    d.style.setProperty('--ms', `${ms}ms`);
    d.classList.add('fall');
    d.setAttribute('aria-hidden', 'true');
    o.slot.append(d);
    const spin = setInterval(() => { d.innerHTML = face(1 + Math.floor(Math.random() * 6)); }, 85);
    await wait(ms);
    clearInterval(spin);
    d.innerHTML = face(o.v);
    d.removeAttribute('aria-hidden');
    if (tk !== token) return;
    d.classList.replace('fall', 'land');
    scene.rippleAt(d, 1);
    sound.play('land', 0.9 + n * 0.055);
  }));
  await wait(260);
}
/** Everything on the table steps back but the ship, captain and crew. */
const dim = () => rowsEl.querySelectorAll('.die:not(.locked)').forEach((d) => {
  d.classList.add('old');
  d.classList.remove('pick', 'held');
  if (d.tagName === 'BUTTON') d.disabled = true;
});

// ---- the words under the dice ----
const rollsLeft = (n) => `(${n === 1 ? '1 roll' : `${n} rolls`} left)`;
function say(t) {
  $('#say').classList.toggle('empty', !t);
  $('#say').textContent = t ? t.replace(/\([^)]*\)/g, (m) => m.replace(/ /g, '\u00a0')) : '\u00a0';
}
/** The news line: what this roll brought. It stays until the next roll. */
function news(t, add = false) {
  const e = $('#news');
  e.textContent = t ? (add && e.textContent ? `${e.textContent} ` : '') + t : '';
  e.hidden = !t;
}
/** The buttons: [text, what it does, { alt, off }] each. */
function buttons(where, ...list) {
  where.replaceChildren(...list.map(([text, act, { alt = false, off = false, id = '' } = {}]) => {
    const b = document.createElement('button');
    b.className = `btn${alt ? ' alt' : ''}`;
    b.textContent = text;
    b.disabled = off;
    if (id) b.id = id;
    b.onclick = act;
    return b;
  }));
}
const deckButtons = (...list) => buttons($('#btns'), ...list);

// ---- the ship and its cargo ----
const CRATES = [$('#crA'), $('#crB')], CRATE_X = [80, 116];
function drawCrate(i, v) {
  const s = 34;
  CRATES[i].innerHTML = `<g class="cut" transform="translate(${CRATE_X[i]} ${158 - s})"><rect width="${s}" height="${s}" rx="2" fill="#c79a5b"/><path d="M0 0H${s}V${s}H0Z M3 3L31 31M31 3L3 31" fill="none" stroke="#94683a" stroke-width="3"/><rect x="6" y="6" width="22" height="22" rx="2" fill="#f4e8cd"/><g transform="translate(6 6) scale(.22)">${pips(v)}</g></g>`;
}
async function load(i, v) {
  const g = CRATES[i];
  g.classList.remove('in', 'over');
  drawCrate(i, v);
  g.getBoundingClientRect();
  g.classList.add('in');
  await wait(420);
  sound.play('crate', i ? 1.08 : 1);
}
async function overboard(i) {
  CRATES[i].classList.remove('in');
  CRATES[i].classList.add('over');
  await wait(1150);
  scene.ripple(0.42 - i * 0.05, 0.385, 1.3);
  sound.play('splash', i ? 1.12 : 1);
}
const aboard = (id, on) => $(id).classList.toggle('in', on);

// ---- starting, and picking a game up where it was ----
/** Clears the table and draws the game as the engine has it: a new one, one half played, or a finished one. */
function show() {
  const tk = ++token, s = setEngine();
  held = new Set();
  rowsEl.replaceChildren();
  rowsEl.hidden = false;
  done(false);
  $('#card').hidden = true;
  $('#rules').hidden = true;
  $('#deck').hidden = false;
  $('#told').textContent = '';
  news('');
  tile.classList.add('still');                              // no sailing in for what was already aboard
  drawTop(s);
  showOrder(!s.rolls, !!s.rolls);
  const lockedAs = (v) => s.lockedOn[s.faces.findIndex((f, k) => f === v && s.lockedOn[k])];
  aboard('#shipPos', !!lockedAs(6));
  aboard('#capG', !!lockedAs(5));
  aboard('#crewG', !!lockedAs(4));
  CRATES.forEach((g, i) => {
    g.setAttribute('class', 'crate');
    if (s.cargo && s.ending !== 'sunk') { drawCrate(i, s.cargo[i]); g.classList.add('in'); }
  });
  weather({ night: s.crewRoll ? Math.min(1, (s.rolls - s.crewRoll) * 0.5) : 0, storm: s.ending === 'sunk' ? 1 : 0, lamp: s.crewRoll ? 1 : 0 });
  const past = cargos(s);
  s.rows.forEach((row, r) => {
    const places = addRow();
    row.forEach((v, k) => {
      const i = s.cargoPlaces ? s.cargoPlaces.indexOf(k) : -1, gamble = s.crewRoll && r + 1 > s.crewRoll;
      const value = v ?? (gamble && i >= 0 ? past[r + 1 - s.crewRoll][i] : null);
      if (value === null) return;
      const d = makeDie(value);
      places[k].append(d);
      if (s.lockedOn[k] === r + 1) { d.classList.add('locked'); tag(places[k], CREW[value]); }
      else if (r < s.rows.length - 1) d.classList.add('old');
      if (i >= 0 && s.crewRoll && r + 1 >= s.crewRoll) d.classList.add('cargo');
    });
    if (r === s.rows.length - 1) slots = s.cargoPlaces ? s.cargoPlaces.map((k) => places[k]) : [];
  });
  requestAnimationFrame(() => requestAnimationFrame(() => { if (!still) tile.classList.remove('still'); }));
  if (s.phase === 'over') result(s);
  else if (s.phase === 'cargo') { news('The crew is aboard.'); choose(); }
  else { hunting(s); if (tk !== token) return; }
}
function drawTop(s) {
  const d = games.daily, daily = games.mode === 'daily';
  $('#dailyBtn').innerHTML = `Daily<span class="long">, ${longDay(d.day)}</span>`;
  $('#dailyBtn').setAttribute('aria-pressed', daily);
  $('#freeBtn').setAttribute('aria-pressed', !daily);
  $('#orderLine').textContent = ORDER_LINES[s.order];
}
// The harbor's order: pinned up when a game begins, with no button. The first roll folds it into the Order button, which
// opens and folds it from then on; so does a tap on the slip (SC38).
const slip = $('#order'), orderButton = $('#oBtn');
let folding = null;
/** open: the slip is up. folds: the first roll is behind us, so the button is there. moving: fly between the two. */
function showOrder(open, folds, moving = false) {
  folding?.cancel();
  folding = null;
  orderButton.hidden = !folds;
  orderButton.setAttribute('aria-expanded', open);
  slip.classList.toggle('folds', folds);
  slip.hidden = false;
  if (!moving || still) { slip.hidden = !open; return; }
  const a = slip.getBoundingClientRect(), b = orderButton.getBoundingClientRect();
  if (!a.width || !b.width) { slip.hidden = !open; return; }
  const away = { translate: `${b.left + b.width / 2 - a.left - a.width / 2}px ${b.top + b.height / 2 - a.top - a.height / 2}px`, scale: 0.15, opacity: 0.2 }, here = { translate: '0px 0px', scale: 1, opacity: 1 };
  const fly = folding = slip.animate(open ? [away, here] : [here, away], { duration: open ? 260 : 420, easing: open ? 'ease-out' : 'ease-in' });
  fly.onfinish = () => { if (folding === fly) { folding = null; slip.hidden = !open; } };
}
const toggleOrder = () => { sound.play('click'); showOrder(orderButton.getAttribute('aria-expanded') !== 'true', true, true); };
orderButton.onclick = toggleOrder;
slip.onclick = () => { if (slip.classList.contains('folds')) toggleOrder(); };
/** A small frame has no room for the slip or its button beside the finished card, which says the order itself. */
const done = (on) => { slip.classList.toggle('done', on); tile.classList.toggle('done', on); };
/** What the hunt wants next. */
function hunting(s) {
  const found = Object.keys(CREW).filter((v) => s.faces.some((f, k) => f === Number(v) && s.lockedOn[k])).length;
  const left = rollsLeft(s.rollsLeft);
  const [next, die] = [['ship', 'a 6'], ['captain', 'a 5'], ['crew', 'a 4']][found];
  say(!s.rolls ? `First, find your ship: a 6 ${left}` : found ? `Next, find your ${next}: ${die} ${left}` : `Keep looking for your ship: a 6 ${left}`);
  deckButtons([s.rolls ? 'Roll again' : 'Roll', huntRoll]);
}

// ---- the hunt ----
async function huntRoll() {
  const tk = token;
  news('');
  say('');
  deckButtons(['Rolling…', null, { off: true }]);
  dim();
  if (orderButton.hidden) showOrder(false, true, true);
  const s = play('roll'), places = addRow(), row = s.rows.at(-1);
  const list = row.map((v, k) => ({ v, k, slot: places[k] })).filter((o) => o.v);
  await drop(list, tk);
  if (tk !== token) return;
  const locked = list.filter((o) => s.lockedOn[o.k] === s.rolls).sort((a, b) => b.v - a.v);
  for (const o of locked) {
    o.el.classList.remove('land');
    o.el.classList.add('locked', 'found');
    tag(o.slot, CREW[o.v]);
    sound.play(CREW[o.v]);
    if (o.v === 6) { news('A 6: your ship is in.', true); aboard('#shipPos', true); await read(1900); }
    if (o.v === 5) { news('A 5: the captain is aboard.', true); aboard('#capG', true); await read(1500); }
    if (o.v === 4) { news('A 4: the crew is aboard.', true); aboard('#crewG', true); weather({ lamp: 1 }); await read(1500); }
    if (tk !== token) return;
  }
  if (s.phase === 'hunt') {
    if (!locked.length) {
      const wanted = [6, 5, 4].find((v) => !s.faces.some((f, k) => f === v && s.lockedOn[k]));
      news(`No ${wanted} this time.`);
    }
    hunting(s);
    return;
  }
  slots = s.cargoPlaces.map((k) => places[k]);
  await load(0, s.cargo[0]);
  await load(1, s.cargo[1]);
  if (tk === token) choose();
}

// ---- the choice ----
/** The cargo dice become buttons: tap one to hold it. */
function choose() {
  held.clear();
  const s = engine.state();
  slots.forEach((slot, i) => {
    const tilt = slot.querySelector('.die')?.style.getPropertyValue('--r');
    slot.replaceChildren();
    const d = makeDie(s.cargo[i], 'button');
    if (tilt) d.style.setProperty('--r', tilt);
    d.classList.add('pick', 'cargo');
    d.onclick = () => { if (held.has(i)) held.delete(i); else held.add(i); sound.play('hold', held.has(i) ? 1 : 1.15); options(); };
    slot.append(d);
  });
  options();
}
function options() {
  const s = engine.state(), thrown = [0, 1].filter((i) => !held.has(i));
  slots.forEach((slot, i) => {
    const h = held.has(i), d = slot.querySelector('.die');
    d.classList.toggle('held', h);
    d.setAttribute('aria-pressed', h);
    d.setAttribute('aria-label', `Cargo die, ${s.cargo[i]}. ${h ? 'Held' : 'Tap to hold'}`);
    slot.querySelector('.tag')?.remove();
    if (h) tag(slot, 'held', 'hold');
  });
  say(`Worth ${s.worth} ${rollsLeft(s.rollsLeft)}. Tap a die to hold it.`);
  deckButtons(
    [thrown.length === 2 ? 'Roll both' : thrown.length ? `Roll the ${s.cargo[thrown[0]]}` : 'Both held', () => gamble(thrown), { off: !thrown.length }],
    [`Stop with ${s.worth}`, stop, { alt: true }],
  );
}
async function gamble(thrown) {
  const tk = token, before = engine.state(), both = thrown.length === 2;
  const what = both ? 'both' : `the ${before.cargo[thrown[0]]}`;
  const s = play(both ? 'both' : thrown[0] === 0 ? 'left' : 'right');
  news('');
  deckButtons(['Rolling…', null, { off: true }]);
  say(both ? 'Both overboard…' : `The ${before.cargo[thrown[0]]} goes overboard…`);
  slots.forEach((slot) => slot.querySelector('.tag')?.remove());
  dim();
  weather({ night: Math.min(1, scene.wants().night + 0.5) });
  await read(700);
  if (tk !== token) return;
  await Promise.all(thrown.map(async (i, n) => { await wait(n * 450); if (tk === token) await overboard(i); }));
  await read(500);
  if (tk !== token) return;
  const places = addRow();
  slots = s.cargoPlaces.map((k) => places[k]);
  slots.forEach((slot, i) => {
    if (thrown.includes(i)) return;
    const d = makeDie(s.cargo[i]);
    d.classList.add('kept', 'cargo');
    slot.append(d);
  });
  const fresh = thrown.map((i) => ({ v: s.cargo[i], slot: slots[i] }));
  await drop(fresh, tk);
  if (tk !== token) return;
  fresh.forEach((o) => o.el.classList.add('cargo'));
  if (s.phase === 'over') deckButtons();
  say('');
  if (s.ending === 'sunk') { await sink(tk, s, thrown); return; }
  news(`You rolled ${what}: ${s.worth > before.worth ? `up from ${before.worth} to ${s.worth}.` : s.worth < before.worth ? `down from ${before.worth} to ${s.worth}.` : `still ${s.worth}.`}`);
  for (const i of thrown) await load(i, s.cargo[i]);
  await read(600);
  if (tk !== token) return;
  if (s.phase === 'cargo') choose(); else home(s);
}
const snakeEyes = (s) => s.ending === 'sunk' && s.moves.at(-1) === 'both' && s.cargo[0] === 1 && s.cargo[1] === 1;
async function sink(tk, s, thrown) {
  news(snakeEyes(s) ? 'Snake eyes: two 1s.' : 'A 1 in rough seas.');
  weather({ storm: 1, night: 1 });
  await wait(700);
  if (tk !== token) return;
  sound.play('thunder');
  if (!still) $('#flash').animate([{ opacity: 0 }, { opacity: 0.5, offset: 0.12 }, { opacity: 0.12, offset: 0.4 }, { opacity: 0 }], { duration: 900 });
  for (const i of thrown) await load(i, s.cargo[i]);
  await read(900);
  if (tk !== token) return;
  say('A storm takes the cargo.');
  sound.play('sunk');
  for (const i of [0, 1]) { await overboard(i); if (tk !== token) return; }
  await read(1500);
  if (tk === token) result(s);
}
function stop() { home(play('stop')); }
async function home(s) {
  const tk = token;
  deckButtons();
  dim();
  rowsEl.lastElementChild.querySelectorAll('.die').forEach((d) => d.classList.remove('old', 'kept'));
  say(`Home with ${s.score}.`);
  sound.play(s.score >= 11 ? 'homeHigh' : 'home');
  weather({ night: Math.max(0, scene.wants().night - 0.3) });
  await read(1500);
  if (tk === token) result(s);
}

// ---- the finished day (SC26, SC27, SC30, SC37) ----
/** Every cargo in turn, the first one included. */
function cargos(s) {
  if (!s.crewRoll) return [];
  const list = [s.cargoPlaces.map((k) => s.rows[s.crewRoll - 1][k])];
  for (const row of s.rows.slice(s.crewRoll)) list.push(s.cargoPlaces.map((k, i) => row[k] ?? list.at(-1)[i]));
  return list;
}
const gambles = (s) => s.rolls - s.crewRoll;
function result(s) {
  const n = gambles(s);
  $('#score').textContent = s.score;
  $('#cH').textContent = s.ending === 'sunk' ? 'The cargo sank' : `${n ? 'Home' : 'Straight home'} with a ${s.cargo[0]} and a ${s.cargo[1]}`;
  $('#cO').textContent = ORDER_LINES[s.order];
  drawMap(s);
  drawFoot();
  sound.sea(null);                                          // the sea falls quiet behind the card
  $('#deck').hidden = true;
  rowsEl.hidden = true;
  done(true);                       // (a small frame has no room for the slip too: the card says it)
  $('#card').hidden = false;
}
let host = null, streak = null, saving = '';
const canSave = () => !!host && host.canSave(COLLECTION);
function streakLine() {
  if (games.mode !== 'daily' || !streak) return '';
  if (games.daily.saved) return `${streak.current}-day streak. Your longest is ${streak.longest}.`;
  if (!canSave()) return '';
  return streak.current ? `${streak.current}-day streak so far. Save this game to keep it going.` : 'Save this game to start a streak.';
}
/** The card's streak line and buttons, which change as the host answers. */
function drawFoot() {
  $('#cP').textContent = streakLine();
  const see = ['See the dice', peek, { alt: true }];
  if (games.mode === 'free') { buttons($('#foot'), ['Play again', () => { games.free = newFree(); open('free'); }], see); return; }
  const { saved } = games.daily, list = [];
  if (saved?.uri && host.offers('open-record')) list.push(['See it saved', () => host.openRecord(saved.uri), { id: 'save' }]);
  else if (saved) list.push(['Saved', null, { off: true, id: 'save' }]);
  else if (canSave()) list.push([{ asking: 'Asking…', saving: 'Saving…' }[saving] || 'Save this game', save, { off: !!saving, id: 'save' }]);
  buttons($('#foot'), ...list, ['Copy result', copy, { alt: true, id: 'copy' }], see, ['Free play', () => open('free'), { alt: true }]);
}
function peek() {
  const s = engine.state();
  sound.play('click');
  $('#card').hidden = true;
  rowsEl.hidden = false;
  done(false);
  $('#deck').hidden = false;
  news('');
  say(s.ending === 'sunk' ? 'The cargo sank.' : `Home with ${s.score}.`);
  deckButtons(['Back to the result', () => result(engine.state())]);
}

/** The map of the path taken: every cargo in turn, and a ? for each choice not taken. */
function drawMap(s) {
  const path = s.moves.filter((m) => ['left', 'right', 'both'].includes(m)), hist = cargos(s), sunk = s.ending === 'sunk', n = path.length;
  const slim = tile.clientWidth < 560, tight = slim && n === 3, W = slim ? 330 : 560, H = 190, svg = $('#map');
  svg.setAttribute('viewBox', `0 -32 ${W} ${H + 50}`);
  const k = tight ? 0.8 : 1, half = 34 * k;                            // four cargos on a phone: smaller dice, shorter headings
  const sp = tight ? 89 : slim ? (n === 2 ? 122 : 170) : [0, 260, 205, 146][n];
  const x0 = n ? (W - sp * n) / 2 : W / 2, words = `font-family="inherit" fill="#1d2a3a"`, ys = [34, 92, 150];
  let lines = `<g stroke="#1d2a3a" stroke-opacity=".09">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<path d="M${(i * W) / 6} 0V${H}"/>`).join('')}${[0, 1, 2, 3].map((i) => `<path d="M0 ${i * 63}H${W}"/>`).join('')}</g>`;
  const node = (x, y, c, end) => {
    const bad = (i) => end && sunk && c[i] === 1 && (path.at(-1) === 'both' || path.at(-1) === ['left', 'right'][i]);
    return `<g transform="translate(${x} ${y})"><g transform="scale(${k})">${[0, 1].map((i) => `<g transform="translate(${i * 31 - 30} -14)"><rect ${bad(i) ? 'class="snakeBox"' : ''} width="28" height="28" rx="4" fill="#fffaf0" stroke="${bad(i) ? '#b5402d' : end ? '#2a6a9c' : '#1d2a3a'}" stroke-width="${end ? 2.6 : 1.3}"/><g transform="scale(.28)">${pips(c[i])}</g></g>`).join('')}</g>${end && sunk ? `<text y="${tight ? 44 : 49}" text-anchor="middle" font-family="inherit" fill="#b5402d" font-size="${tight ? 13 : 15}" font-weight="700">${snakeEyes(s) ? 'snake eyes' : 'rough seas'}</text>` : ''}</g>`;
  };
  let nodes = '', x = x0, y = 92;
  path.forEach((word, l) => {
    const taken = ['left', 'right', 'both'].indexOf(word), nx = x + sp, ty = ys[taken], from = x + half;
    ys.forEach((py, j) => {
      if (j === taken) return;
      const e = sp * (tight ? 0.2 : 0.3);
      lines += `<path d="M${from} ${y}C${from + e * 0.66} ${y} ${from + e * 0.4} ${py} ${from + e} ${py}" fill="none" stroke="#1d2a3a" stroke-opacity=".38" stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round"/><text x="${from + e + (tight ? 3 : 6)}" y="${py + 5}" ${words} fill-opacity=".55" font-size="${tight ? 13 : 15}">?</text>`;
    });
    lines += `<path d="M${from} ${y}C${from + sp * 0.25} ${y} ${from + sp * 0.12} ${ty} ${nx - half} ${ty}" fill="none" stroke="#2a6a9c" stroke-width="3.5" stroke-dasharray="9 6"/><text x="${nx}" y="${ty + (tight ? 27 : 32)}" text-anchor="middle" ${words} font-size="${tight ? 13 : 14}">rolled ${word === 'both' ? 'both' : `the ${hist[l][taken]}`}</text>`;
    nodes += node(x, y, hist[l], false);
    x = nx; y = ty;
  });
  nodes += node(x, y, hist[n], true);
  if (!n) lines += `<text x="${W / 2}" y="140" text-anchor="middle" ${words} font-size="16">You kept your first cargo.</text>`;
  hist.forEach((_, i) => { lines += `<text x="${x0 + sp * i}" y="-13" text-anchor="middle" ${words} font-size="${slim ? 14 : 15}" font-weight="700">${['First', 'Second', 'Third', 'Fourth'][i]}${tight ? '' : ' cargo'}</text>`; });
  svg.innerHTML = lines + nodes;
  svg.setAttribute('aria-label', `Your path: ${hist.map((c) => c.join(' and ')).join(', then ')}${sunk ? ', sunk' : ''}. The choices you didn't take are marked with a question mark.`);
}

// ---- copying the result: nothing of the day's dice is in it ----
/** The daily's number: 1 on the day the game was first published. */
const FIRST_DAY = '2026-12-22';
const dayNumber = (day) => (Date.parse(day) - Date.parse(FIRST_DAY)) / 86400000 + 1;
/** Two lines, and a third once the game is saved and the host has counted the streak. */
function resultText() {
  const s = engine.state(), sunk = s.ending === 'sunk', after = ['no gambles', 'after one gamble', 'after two gambles', 'after three gambles'][gambles(s)];
  const lines = [`${sunk ? '\u26c8\ufe0f' : '\u26f5'} Ship, Captain, and Crew #${dayNumber(games.daily.day)}`, `${sunk ? 'The cargo sank' : `Home with ${s.score}`}, ${after}.`];
  if (games.daily.saved && streak) lines.push(`${streak.current}-day streak.`);
  return lines.join('\n');
}
async function copy(e) {
  sound.play('click');
  const b = e.currentTarget, text = resultText();
  // The old way first: it works inside a host's frame, where the newer one is usually blocked.
  const a = document.createElement('textarea');
  a.value = text;
  a.style.cssText = 'position:fixed;opacity:0';
  document.body.append(a);
  a.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* the newer way, then */ }
  a.remove();
  b.focus();
  if (!ok) { try { await navigator.clipboard.writeText(text); ok = true; } catch { /* neither */ } }
  if (ok) { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy result'; }, 2200); return; }
  // Nothing may write to the clipboard from here: show the text, selected, to copy by hand.
  const box = document.createElement('textarea');
  box.rows = 3;
  box.readOnly = true;
  box.value = text;
  box.setAttribute('aria-label', 'Your result, to copy');
  $('#told').replaceChildren('Copy this:', box);
  box.select();
}

// ---- saving (the Game Host Kit) ----
async function save() {
  const daily = games.daily;
  if (games.mode !== 'daily' || saving) return;
  sound.play('click');
  setEngine();
  const record = recordFromEngine(engine);
  if (!record) return;
  const status = (st) => { saving = st; if (!$('#card').hidden) drawFoot(); };
  $('#told').textContent = '';
  status('asking');
  const r = await host.save({ collection: COLLECTION, record, onStatus: status });
  if (r.ok) { daily.saved = { uri: r.uri }; keep(); }
  status('');
  if (games.daily !== daily || games.mode !== 'daily') return;
  $('#told').textContent = r.ok ? `Saved${r.handle ? ` to @${r.handle}` : ''}.`
    : { declined: 'Not saved.', 'not-allowed': "This page can't save this game.", invalid: "The page couldn't accept this game." }[r.error] || "Couldn't save. Try again.";
}

// ---- which game is showing ----
function open(mode) {
  sound.play('click');
  if (mode === 'daily' && games.daily.day !== today()) {
    // A new day. A finished daily that could still be saved stays; anything else makes way for today's.
    games.mode = 'daily';
    if (!(setEngine().phase === 'over' && !games.daily.saved && canSave())) games.daily = newDaily();
  }
  if (mode === 'free' && !games.free) games.free = newFree(asked);
  games.mode = mode;
  keep();
  show();
}
$('#dailyBtn').onclick = () => { if (games.mode !== 'daily' || games.daily.day !== today()) open('daily'); };
$('#freeBtn').onclick = () => { if (games.mode !== 'free') open('free'); };
const rules = (on) => { sound.play('click'); $('#rules').hidden = !on; $('#rBtn').setAttribute('aria-expanded', on); if (on) $('#rClose').focus(); else $('#rBtn').focus(); };
$('#rBtn').onclick = () => rules($('#rules').hidden);
$('#rClose').onclick = () => rules(false);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#rules').hidden) rules(false); });
let slimNow = tile.clientWidth < 560;
new ResizeObserver(() => {
  const slim = tile.clientWidth < 560;
  if (slim !== slimNow) { slimNow = slim; if (!$('#card').hidden) drawMap(engine.state()); }
}).observe(tile);

show();

// ---- the host ----
// Remembering (keep.js): listen first, then say hello, so the answer is never missed. Only the frame's parent is the host.
const parentWindow = window.parent !== window ? window.parent : null;
const post = (m) => { try { parentWindow?.postMessage(m, '*'); } catch { /* the host went away */ } };
let keeping = false, started = false;
function keep() { if (keeping) post(keepMessage(toData(games))); }
if (parentWindow) {
  addEventListener('message', (e) => {
    if (e.source !== parentWindow) return;
    const m = readDown(e.data);
    if (!m) return;
    if (m.type === 'save') { post(stateMessage(m.id, toData(games))); return; }
    if (started) return;
    started = true;
    if (touched || m.data === null) return;
    const kept = readKept(m.data, engine, today());
    if (kept) {
      games.mode = kept.mode;
      if (kept.daily) games.daily = { ...kept.daily, saved: kept.daily.saved ? {} : null };
      games.free = kept.free;
    }
    show();
  });
  keeping = true;
  post(helloMessage());
}
host = await connectToHost({ name: 'shipcaptaincrew' });
// The streak (SC18, SC30): one more message in the kit's channel, { kind: "streak", current, longest }, sent when a host
// that counts streaks knows them, and again before it answers a save. Two numbers, no dates. The kit's helper lets it go by.
const handle = host.handle;
host.handle = (m) => {
  if (m && m.kind === 'streak') {
    const whole = (v) => Number.isInteger(v) && v >= 0 && v <= 100000;
    streak = whole(m.current) && whole(m.longest) ? { current: m.current, longest: m.longest } : null;
    if (!$('#card').hidden) drawFoot();
    return;
  }
  handle(m);
};
host.on('offers', () => { if (!$('#card').hidden) drawFoot(); });
