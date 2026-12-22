#!/usr/bin/env node
// Serves the tile on this computer only, to try it before it's published:
//
//   node scripts/dev.mjs        http://127.0.0.1:5320/ (on its own)   http://127.0.0.1:5320/host (in a stand-in host)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg' };
const PORT = Number(process.env.PORT || 5320);

http.createServer(async (req, res) => {
  const { pathname, search } = new URL(req.url, 'http://127.0.0.1');
  const to = { '/': '/tile/index.html', '/host': '/test/browser/host.html' }[pathname];
  if (to) { res.writeHead(302, { location: to + search }); res.end(); return; }
  const file = path.resolve(root, `.${decodeURIComponent(pathname)}`);
  if (![path.join(root, 'tile'), path.join(root, 'test', 'browser')].some((d) => file.startsWith(d + path.sep))) { res.writeHead(404); res.end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`On its own:          http://127.0.0.1:${PORT}/`);
  console.log(`In a stand-in host:  http://127.0.0.1:${PORT}/host`);
  console.log('Ctrl+C to stop.');
});
