// The fast test page is built from the engine as committed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tryPage } from '../tools/make-try-page.mjs';
import { tuningPage } from '../tools/make-tuning-page.mjs';
import { ORDER_CARDS as ORDERS } from '../tools/orders.js';
import { loadEngine, ORDERS as NAMES } from '../engine/engine.js';

test('tools/try-many-days.html is up to date with the engine (else: npm run try-page)', () => {
  const page = readFileSync(new URL('../tools/try-many-days.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  assert.ok(page === tryPage(), 'run: npm run try-page');
  assert.ok(!page.includes('/*ENGINE*/') && !/https?:\/\//.test(page), 'nothing left out, nothing from outside');
});

test('tools/orders.js pays what the engine pays', async () => {
  const engine = await loadEngine(readFileSync(new URL('../engine/engine.wasm', import.meta.url)));
  assert.deepEqual(ORDERS.map((o) => o.id), NAMES);
  for (let seed = 1; seed < 20000; seed++) {
    engine.startFree(seed);
    while (engine.state().phase === 'hunt') engine.move('roll');
    const s = engine.state();
    assert.equal(s.worth, ORDERS.find((o) => o.id === s.order).worth(...s.cargo, s.rollsLeft), `${s.order} ${s.cargo}`);
  }
});

test('tools/sound-tuning.html has the game\'s own sounds (else: npm run tuning-page)', () => {
  const page = readFileSync(new URL('../tools/sound-tuning.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  assert.ok(page === tuningPage(), 'run: npm run tuning-page');
});
