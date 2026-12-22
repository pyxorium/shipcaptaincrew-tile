// The harbor's orders in words, and the best play under each, for the fast test page and the odds script. The engine
// decides every game; worth and rough here only serve to work out the best play (npm test compares them with the engine).
// worth(a, b, spare): the two cargo dice, and the rolls not used. rough: any fresh 1 sinks the cargo.
const sum = (a, b) => a + b;
export const ORDER_CARDS = [
  { id: 'pair', line: 'A pair pays double.', worth: (a, b) => (a === b ? 2 : 1) * (a + b) },
  { id: 'sixes', line: 'Every six in the cargo counts twice.', worth: (a, b) => a + b + (a === 6 ? 6 : 0) + (b === 6 ? 6 : 0) },
  { id: 'odd', line: 'Only odd dice sell. Even ones are worth nothing.', worth: (a, b) => (a % 2 ? a : 0) + (b % 2 ? b : 0) },
  { id: 'light', line: 'Light cargo: you score 14 minus the cargo.', worth: (a, b) => 14 - a - b },
  { id: 'eight', line: 'Anything under eight is worth nothing.', worth: (a, b) => (a + b < 8 ? 0 : a + b) },
  { id: 'seven', line: 'Exactly seven earns 10 extra.', worth: (a, b) => a + b + (a + b === 7 ? 10 : 0) },
  { id: 'row', line: 'Two numbers in a row, like 4 and 5, pay double.', worth: (a, b) => (Math.abs(a - b) === 1 ? 2 : 1) * (a + b) },
  { id: 'rough', line: 'Rough seas: any 1 you roll sinks the cargo.', worth: sum, rough: true },
  { id: 'gap', line: 'You score the gap between the two dice, doubled.', worth: (a, b) => 2 * Math.abs(a - b) },
  { id: 'spare', line: 'Each roll you don\'t use adds 2.', worth: (a, b, spare) => a + b + 2 * spare },
];
const PLAIN = { id: 'plain', worth: sum };

// ---- best play under an order, exactly, going backwards from the last roll ----
const FACES = [1, 2, 3, 4, 5, 6];
const solved = new Map();
function solve(order) {
  if (solved.has(order.id)) return solved.get(order.id);
  const t = [];
  for (let left = 0; left <= 3; left++) {
    t[left] = {};
    for (const a of FACES) for (const b of FACES) {
      const o = { stop: order.worth(a, b, left) };
      if (left) {
        const then = (x, y, freshA, freshB) => ((freshA && freshB && x === 1 && y === 1) || (order.rough && ((freshA && x === 1) || (freshB && y === 1))) ? 0 : t[left - 1][[x, y]].best);
        o.left = o.right = o.both = 0;
        for (const x of FACES) {
          o.left += then(x, b, true, false) / 6;
          o.right += then(a, x, false, true) / 6;
          for (const y of FACES) o.both += then(x, y, true, true) / 36;
        }
      }
      const best = Math.max(...Object.values(o));
      t[left][[a, b]] = { best, good: Object.keys(o).filter((w) => o[w] > best - 1e-9) };
    }
  }
  solved.set(order.id, t);
  return t;
}
/** The moves that are as good as any, from here (the first is as good as the rest). */
export const goodMoves = (order, s) => solve(order)[s.rollsLeft][s.cargo].good;

export const orderOf = (s) => ORDER_CARDS.find((o) => o.id === s.order);

export const WAYS = [
  { id: 'best', name: 'Best play for each order', choose: (s) => goodMoves(orderOf(s), s)[0] },
  { id: 'usual', name: 'Best play if there were no order', choose: (s) => goodMoves(PLAIN, s)[0] },
  { id: 'habit', name: 'Keep a four or better', choose: ({ cargo: [a, b] }) => (a < 4 ? (b < 4 ? 'both' : 'left') : b < 4 ? 'right' : 'stop') },
  { id: 'stop', name: 'Always stop at once', choose: () => 'stop' },
];
