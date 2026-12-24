// `npm run server`: the built game (dist/) with online play, on one port (8787 unless PORT says
// otherwise). Built with `vite build --ssr` into dist-server/ and run by node.

import { createServer } from 'node:http';
import { createReadStream, existsSync, realpathSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { createOnline } from './app';
import { nodeListener } from './listener';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ktx2': 'image/ktx2',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.txt': 'text/plain; charset=utf-8',
};

const port = Number(process.env.PORT ?? 8787);
const local = process.env.HEXP_LOCAL_MULTIPLAYER === '1';
const publicUrl = process.env.PUBLIC_URL ?? (local ? `http://127.0.0.1:${port}` : undefined);
const listener = nodeListener(port, publicUrl, local ? '' : process.env.ALLOWED_ORIGINS);
const root = realpathSync(process.cwd());
const dist = resolve(root, 'dist');
const dataDir = local ? resolve(process.env.HEXP_LOCAL_DATA_DIR ?? join(homedir(), '.local', 'state', 'hexplorers')) : undefined;
if (dataDir) {
  // Resolve existing parents too, so a symlink cannot put the private database in a served directory.
  let existing = dataDir;
  while (!existsSync(existing)) existing = dirname(existing);
  const target = realpathSync(existing) + dataDir.slice(existing.length);
  const servedDist = existsSync(dist) ? realpathSync(dist) : dist;
  if ([root, servedDist].some((path) => target === path || target.startsWith(path + sep))) {
    throw new Error('Local multiplayer data must be stored outside the project and client build.');
  }
}
const app = await createOnline({ root, publicUrl: listener.publicUrl, dataDir, localGuestsOnly: local });

const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000, connectionsCheckingInterval: 1000 }, (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (local) {
    const socketOrigin = listener.publicUrl.replace(/^http/, 'ws');
    res.setHeader('Content-Security-Policy', `connect-src 'self' ${socketOrigin}; frame-ancestors 'none'; form-action 'self'; base-uri 'self'`);
  }
  if (!listener.accepts(req.headers)) return void res.writeHead(403).end();
  void app.handle(req, res).then((handled) => {
    if (handled) return;
    if (!existsSync(dist)) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('No build here: run `npm run build` first (the API is up).');
      return;
    }
    let path: string;
    try {
      path = decodeURIComponent((req.url ?? '/').split('?')[0]);
    } catch {
      return void res.writeHead(400, { 'content-type': 'text/plain' }).end('Bad address.');
    }
    let file = resolve(dist, `.${path}`);
    if (!file.startsWith(dist + sep) && file !== dist) return void res.writeHead(403).end();
    // The game's own links (/r/CODE, /w/CODE, /replay/ID...) are the page: it reads its path.
    if (!existsSync(file) || statSync(file).isDirectory()) file = extname(path) ? '' : join(dist, 'index.html');
    if (!file || !existsSync(file)) {
      const page = join(dist, '404.html');
      const safe = existsSync(page) && realpathSync(page).startsWith(realpathSync(dist) + sep);
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
      return void (safe ? createReadStream(page).pipe(res) : res.end('Not found'));
    }
    const realDist = realpathSync(dist);
    const realFile = realpathSync(file);
    if (!realFile.startsWith(realDist + sep)) return void res.writeHead(403).end();
    // (A game link's page carries its own preview tags: see server/features/og/meta.ts.)
    if (file === join(dist, 'index.html') && path !== '/') {
      void readFile(realFile, 'utf8')
        .then((html) => app.page(path, html))
        .then((html) => res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' }).end(html))
        .catch(() => res.writeHead(500).end());
      return;
    }
    const immutable = file.includes(`${sep}assets${sep}`);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache' });
    createReadStream(realFile).pipe(res);
  }).catch(() => {
    // (Nothing a request does may take the process down.)
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' }).end('Something went wrong.');
    else res.destroy();
  });
});
if (local) server.maxConnections = 192;
server.on('upgrade', (req, socket, head) => {
  if (!listener.accepts(req.headers)) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    return;
  }
  if (!app.upgrade(req, socket, head)) socket.destroy();
});
server.listen(port, listener.host, () => {
  const address = server.address();
  if (address && typeof address !== 'string') console.log(`Hexplorers with online play listening on http://${address.address}:${address.port}`);
});
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    app.close();
    server.close();
    process.exit(0);
  });
}
