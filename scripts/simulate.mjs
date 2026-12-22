#!/usr/bin/env node
// Plays many games through the real engine and prints, for each of the harbor's orders, how best play does and how the
// best play of a day with no order would do, beside the odds worked out exactly beforehand (the plan, SC36).
//
//   node scripts/simulate.mjs            1,000,000 games a way (about 100,000 an order)
//   node scripts/simulate.mjs 50000      fewer, quicker
import { readFileSync } from 'node:fs';
import { loadEngine, ORDERS } from '../engine/engine.js';
import { WAYS } from '../tools/orders.js';

const games = Number(process.argv[2] || 1000000);
const engine = await loadEngine(readFileSync(new URL('../engine/engine.wasm', import.meta.url)));
// Exactly: best play's average and how often it sinks (%), then the average of the best play for no order.
const EXACT = { pair: [12.10, 1.1, 11.59], sixes: [13.21, 2.7, 12.91], odd: [5.44, 1.6, 3.54], light: [9.29, 0.7, 4.75], eight: [7.84, 1.4, 7.67],
  seven: [12.04, 1.0, 10.03], row: [13.04, 1.1, 12.34], rough: [7.46, 14.6, 7.00], gap: [6.28, 1.2, 3.03], spare: [10.89, 1.0, 10.02] };
const tally = Object.fromEntries(ORDERS.map((o) => [o, { best: { n: 0, sunk: 0, total: 0 }, usual: { n: 0, sunk: 0, total: 0 } }]));
for (const way of WAYS.filter((w) => w.id in tally.pair)) {
  for (let n = 0; n < games; n++) {
    engine.startFree(Math.imul(n + 1, 2654435761) >>> 0);
    let s = engine.state();
    while (s.phase === 'hunt') { engine.move('roll'); s = engine.state(); }
    while (s.phase === 'cargo') { engine.move(way.choose(s)); s = engine.state(); }
    const t = tally[s.order][way.id];
    t.n++; t.total += s.score; if (s.ending === 'sunk') t.sunk++;
  }
}
const f = (t) => (t.total / t.n).toFixed(2).padStart(5);
console.log('order   best play        (exact)         no-order play  (exact)');
for (const o of ORDERS) {
  const { best, usual } = tally[o], [avg, sinks, plain] = EXACT[o];
  console.log(`${o.padEnd(6)} ${f(best)}  ${((100 * best.sunk) / best.n).toFixed(1).padStart(4)}%   (${avg.toFixed(2).padStart(5)}  ${sinks.toFixed(1).padStart(4)}%)       ${f(usual)}       (${plain.toFixed(2)})`);
}
