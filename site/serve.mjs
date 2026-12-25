// The built site at the address path it has online: `npm run dev`, then http://localhost:4173/dsh-bots/
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('./dist', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.xml': 'application/xml' };
createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  let file = join(dist, normalize(decodeURIComponent(pathname)).replace(/^\/dsh-bots/, ''));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  const ok = pathname.startsWith('/dsh-bots/') && existsSync(file);
  if (!ok) file = join(dist, '404.html');
  res.writeHead(ok ? 200 : 404, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(file));
}).listen(4173, '127.0.0.1', () => console.log('http://localhost:4173/dsh-bots/'));
