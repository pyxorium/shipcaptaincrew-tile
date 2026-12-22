#!/usr/bin/env node
// Builds tools/try-many-days.html, the fast test page, as one file that opens with a double click: the engine's own
// bytes, engine/engine.js and tools/orders.js put into tools/try-many-days.src.html. Run it again after a change to any of
// them (npm test says so if it's forgotten).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const text = (p) => readFileSync(path.join(root, p), 'utf8').replaceAll('\r\n', '\n');

export function tryPage() {
  const put = { '/*ENGINE*/': text('engine/engine.js').replace(/^export /gm, ''), '/*ORDERS*/': text('tools/orders.js').replace(/^export /gm, ''),
    '/*WASM*/': readFileSync(path.join(root, 'engine/engine.wasm')).toString('base64') };
  let page = text('tools/try-many-days.src.html');
  for (const [mark, by] of Object.entries(put)) {
    if (page.split(mark).length !== 2) throw new Error(`tools/try-many-days.src.html should have ${mark} once`);
    page = page.replace(mark, () => by);
  }
  return page;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = path.join(root, 'tools', 'try-many-days.html');
  writeFileSync(out, tryPage());
  console.log('Wrote tools/try-many-days.html: open it with a double click.');
}
