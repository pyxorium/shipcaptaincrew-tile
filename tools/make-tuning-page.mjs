#!/usr/bin/env node
// Builds tools/sound-tuning.html, as one file that opens with a double click, by putting tile/sound.js into
// tools/sound-tuning.src.html. Run it again after changing the sounds (npm test says so if it's forgotten).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const text = (p) => readFileSync(path.join(root, p), 'utf8').replaceAll('\r\n', '\n');

export function tuningPage() {
  const page = text('tools/sound-tuning.src.html');
  if (page.split('/*SOUND*/').length !== 2) throw new Error('tools/sound-tuning.src.html should have /*SOUND*/ once');
  return page.replace('/*SOUND*/', () => text('tile/sound.js').replace(/^export /gm, ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(path.join(root, 'tools', 'sound-tuning.html'), tuningPage());
  console.log('Wrote tools/sound-tuning.html: open it with a double click.');
}
