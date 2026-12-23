// Local-only static server for the examples. Binds to 127.0.0.1, so nothing is reachable from the
// network, and serves only what the pages need: the examples, Plesiosaur's source, build and logo, the
// two RDKit.js builds and the public fixture molecules (used by the test bench).
// Usage: node examples/serve.mjs [port]   then open http://localhost:5174/
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.argv[2] || 5174);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
};
const ALLOWED = ['examples/', 'src/', 'dist/', 'docs/logo.png', 'node_modules/@rdkit/rdkit/dist/', 'node_modules/rdkit-latest/dist/', 'test/fixtures/'];

createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname).slice(1);
  if (path === '') {
    res.writeHead(302, { Location: '/examples/demo/' });
    return res.end();
  }
  if (path.endsWith('/')) path += 'index.html';
  if (path.split('/').includes('..') || !ALLOWED.some((a) => path.startsWith(a)) || !TYPES[extname(path)]) {
    res.writeHead(404);
    return res.end('not found');
  }
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)], 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`Demo:         http://localhost:${port}/  (Ctrl+C to stop)`);
  console.log(`Test bench:   http://localhost:${port}/examples/test-bench/  (add ?rdkit=latest for the newer RDKit.js)`);
  console.log(`Modal host:   http://localhost:${port}/examples/modal-host/`);
});
