import { existsSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, type ViteDevServer } from 'vite';
import { expect, it, vi } from 'vitest';

it('keeps development data private with and without the online plugin', async () => {
  const parent = mkdtempSync(join(tmpdir(), 'hexplorers-vite-test-'));
  const root = join(parent, 'client');
  const dataDir = join(parent, '.hexplorers-vite-client');
  const marker = 'synthetic-private-data';
  const configFile = fileURLToPath(new URL('../../vite.config.ts', import.meta.url));
  let server: ViteDevServer | undefined;
  try {
    mkdirSync(join(root, '.data'), { recursive: true });
    mkdirSync(join(root, 'public', '.data'), { recursive: true });
    mkdirSync(join(root, 'server', 'node'), { recursive: true });
    symlinkSync(fileURLToPath(new URL('../../node_modules', import.meta.url)), join(root, 'node_modules'), 'junction');
    writeFileSync(join(root, 'index.html'), '<!doctype html><html><body>Fixture client</body></html>');
    writeFileSync(join(root, '.data', 'secrets.json'), marker);
    writeFileSync(join(root, 'public', '.data', 'service.sqlite'), marker);
    writeFileSync(join(root, 'public', 'check.txt'), 'Public fixture');
    // Exercise Vite's real SSR loading and dataDir wiring with a backend that writes only a fixture.
    writeFileSync(join(root, 'server', 'node', 'app.ts'), `
      import { mkdirSync, writeFileSync } from 'node:fs';
      import { join } from 'node:path';
      export function createOnline({ dataDir }) {
        mkdirSync(dataDir, { recursive: true });
        writeFileSync(join(dataDir, 'service.sqlite'), ${JSON.stringify(marker)});
        return { handle(_req, res) { res.end('Online fixture'); return true; }, close() {} };
      }
    `);

    for (const online of [false, true]) {
      vi.stubEnv('HEXP_DEV_ONLINE', online ? '1' : undefined);
      vi.stubEnv('PUBLIC_URL', undefined);
      server = await createServer({ root, configFile, server: { fs: { allow: [root] }, hmr: false } });
      await server.listen(0);
      const address = server.httpServer!.address();
      if (!address || typeof address === 'string') throw new Error('Expected a TCP address.');
      expect(address.address).toBe('127.0.0.1');
      const base = `http://127.0.0.1:${address.port}`;
      expect(await (await fetch(base)).text()).toContain('Fixture client');
      expect(await (await fetch(`${base}/check.txt`)).text()).toBe('Public fixture');
      const api = await fetch(`${base}/api/config`, { headers: { accept: 'application/json' } });
      expect(api.status).toBe(online ? 200 : 404);
      if (online) expect(await api.text()).toBe('Online fixture');
      expect(existsSync(join(dataDir, 'service.sqlite'))).toBe(online);
      for (const path of ['/.data/secrets.json', '/%2Edata/secrets.json', '/.data/service.sqlite', `/@fs${dataDir}/service.sqlite`]) {
        const response = await fetch(`${base}${path}`);
        expect(response.status).toBe(403);
        expect(await response.text()).not.toContain(marker);
      }
      await server.close();
      server = undefined;
    }
  } finally {
    vi.unstubAllEnvs();
    await server?.close();
    await rm(parent, { recursive: true, force: true });
  }
}, 30_000);
