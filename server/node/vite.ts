// The opt-in Vite plugin for online play: /api requests and room sockets on the dev
// server itself (same origin as the page). The server code is loaded through Vite's SSR loader, so
// its TypeScript and extensionless imports work as the client's do; it's loaded as soon as the dev
// server listens (compiling it takes seconds, longer than the Multiplayer page waits for its first
// answer), once, and keeps its rooms until the dev server stops.

import { existsSync, lstatSync, realpathSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import type { Duplex } from 'node:stream';
import type { Plugin, ViteDevServer } from 'vite';
import { LOOPBACK } from './listener.ts';

export const privateFilePatterns = [
  '.env', '.env.*', '.dev.vars', '.dev.vars.*', 'wrangler.local*.toml', '*.{crt,pem}', '**/.git/**',
  '**/{.data,.wrangler,.hexplorers-vite-*}/**', '**/secrets.json', '**/*.sqlite{,-wal,-shm,-journal}',
];
const privateName = /^(?:\.data|\.git|\.wrangler|\.hexplorers-vite-.*|\.(?:env|dev\.vars)(?:\..*)?|wrangler\.local.*\.toml|secrets\.json|.*\.(?:crt|pem|sqlite(?:-wal|-shm|-journal)?))$/i;

// Vite's public directory bypasses server.fs.deny. Apply the same private-path policy before
// public files, normal dev requests and preview's static middleware.
export function protectLocalFiles(): Plugin {
  const middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    let path: string;
    try {
      path = decodeURIComponent((req.url ?? '/').split(/[?#]/, 1)[0]);
    } catch {
      return void res.writeHead(400).end();
    }
    if (path.split(/[\\/]/).some((name) => privateName.test(name))) {
      return void res.writeHead(403).end();
    }
    next();
  };
  return {
    name: 'protect-local-files',
    enforce: 'pre',
    configureServer: (server) => { server.middlewares.use(middleware); },
    configurePreviewServer: (server) => { server.middlewares.use(middleware); },
  };
}

function contains(directory: string, path: string): boolean {
  const fromDirectory = relative(directory, path);
  return !isAbsolute(fromDirectory) && fromDirectory !== '..' && !fromDirectory.startsWith(`..${sep}`);
}

function devDataDir(config: ViteDevServer['config']): string {
  const project = realpathSync(config.root);
  const parent = dirname(project);
  if (parent === project) throw new Error('Online development requires a project with a parent directory.');
  const path = join(parent, `.hexplorers-vite-${basename(project)}`);
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (entry && !entry.isDirectory()) throw new Error('The Vite data path must be a directory, with no symbolic link.');
  const served = [project, ...config.server.fs.allow];
  if (config.publicDir) served.push(config.publicDir);
  if (!config.server.fs.strict || served.some((dir) => {
    const resolved = existsSync(dir) ? realpathSync(dir) : dir;
    return contains(resolved, path) || contains(path, resolved);
  })) {
    throw new Error('The Vite data directory must be outside all configured static roots.');
  }
  return path;
}

/** What server/node/app.ts's createOnline makes (described here so the config needn't import it). */
interface OnlineApp {
  handle(req: IncomingMessage, res: ServerResponse): Promise<boolean>;
  page(url: string, html: string): Promise<string>;
  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): boolean;
  close(): void;
}
type CreateOnline = (o: { root: string; publicUrl: string; dataDir: string }) => Promise<OnlineApp>;

export function onlinePlay(): Plugin {
  let transform: ((url: string, html: string) => Promise<string>) | null = null;
  return {
    name: 'online-play',
    apply: 'serve',
    configureServer(server: ViteDevServer) {
      if (server.config.server.host !== LOOPBACK) throw new Error('Online development requires Vite on 127.0.0.1.');
      const dataDir = devDataDir(server.config);
      const configuredUrl = process.env.PUBLIC_URL;
      if (configuredUrl) {
        const site = new URL(configuredUrl);
        if (!['localhost', LOOPBACK].includes(site.hostname) || !['http:', 'https:'].includes(site.protocol)) {
          throw new Error('Vite online play requires a loopback PUBLIC_URL.');
        }
      }
      let app: Promise<OnlineApp> | null = null;
      const load = () =>
        (app ??= server
          .ssrLoadModule('/server/node/app.ts')
          .then((m) => {
            const { port, https } = server.config.server;
            const address = server.httpServer?.address();
            const publicUrl = configuredUrl || `${https ? 'https' : 'http'}://localhost:${typeof address === 'object' && address ? address.port : port ?? 5173}`;
            return (m.createOnline as CreateOnline)({ root: server.config.root, publicUrl, dataDir });
          })
          .catch((e) => {
            // (Tried again on the next request: an edit may have fixed it.)
            app = null;
            throw e;
          }));
      server.httpServer?.once('listening', () => void load().catch((e) => server.config.logger.error(`online play didn't load: ${(e as Error).message}`)));
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/') && req.url !== '/api' && !req.url?.startsWith('/og/')) return next();
        load()
          .then((a) => a.handle(req, res))
          .then((handled) => (handled ? undefined : next()))
          .catch((e) => next(e));
      });
      server.httpServer?.on('upgrade', (req, socket, head) => {
        // (Vite's own HMR socket, and anything else, is left alone.)
        if (!req.url?.startsWith('/api/rooms/')) return;
        load()
          .then((a) => a.upgrade(req, socket, head) || socket.destroy())
          .catch(() => socket.destroy());
      });
      server.httpServer?.on('close', () => {
        void app?.then((a) => a.close());
      });
      transform = (url, html) => load().then((a) => a.page(url, html));
    },
    // A game link's page (/r/CODE, /replay/ID...) carries its own preview tags, as the servers' do.
    transformIndexHtml: {
      order: 'post',
      handler: (html, ctx) => (transform && ctx.originalUrl && /^\/(r|w|replay|u)(\/|$|\?)/.test(ctx.originalUrl) ? transform(ctx.originalUrl, html) : html),
    },
  };
}
