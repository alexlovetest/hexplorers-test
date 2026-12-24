import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import type { CfD1Database, WorkerEnv } from '../../server/cloudflare/types';
import worker from '../../server/cloudflare/worker';
import { createOnline } from '../../server/node/app';
import { NodeServiceDb } from '../../server/node/sql';

const retiredTables = [
  'daily_plays', 'match_queue', 'regatta_heats', 'regatta_entries', 'regattas', 'entitlements',
  'equipped', 'discord_rooms', 'voyages', 'vacations',
];

async function seed(db: NodeServiceDb) {
  for (const table of retiredTables) {
    await db.run(`CREATE TABLE ${table}(value TEXT NOT NULL)`);
    await db.run(`INSERT INTO ${table} VALUES (?)`, 'legacy fixture');
  }
  await db.run('CREATE INDEX legacy_plays_value ON daily_plays(value)');
}

async function expectPreserved(db: NodeServiceDb) {
  for (const table of retiredTables) {
    expect(await db.first(`SELECT value FROM ${table}`)).toEqual({ value: 'legacy fixture' });
  }
  expect(await db.first("SELECT name FROM sqlite_master WHERE name = 'legacy_plays_value'")).toEqual({ name: 'legacy_plays_value' });
  expect(await db.first('SELECT count(*) AS count FROM guests')).toEqual({ count: 0 });
}

it('preserves retired tables and rows when Node starts', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hexplorers-bootstrap-'));
  let db: NodeServiceDb | undefined;
  let app: Awaited<ReturnType<typeof createOnline>> | undefined;
  try {
    const file = join(root, 'service.sqlite');
    db = new NodeServiceDb(file);
    await seed(db);
    db.close();
    app = await createOnline({ root, dataDir: root });
    db = new NodeServiceDb(file);
    await expectPreserved(db);
  } finally {
    db?.close();
    app?.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it('preserves retired tables and rows on the first Worker API request', async () => {
  const db = new NodeServiceDb(':memory:');
  const queries = new Map<object, string>();
  const batch = vi.fn(async (statements: object[]) => {
    await db.batch(statements.map((statement) => ({ query: queries.get(statement)!, bindings: [] })));
    return [];
  });
  const binding = {
    prepare(query: string) {
      const statement = { bind: () => statement };
      queries.set(statement, query);
      return statement;
    },
    batch,
  } as unknown as CfD1Database;
  const env = { DB: binding, PUBLIC_URL: 'https://rooms.example.test', TOKEN_SECRET: 'synthetic' } as WorkerEnv;
  try {
    await seed(db);
    const request = new Request(`${env.PUBLIC_URL}/api/config`);
    expect((await worker.fetch(request, env, { waitUntil() {} })).status).toBe(200);
    await expectPreserved(db);
    expect((await worker.fetch(request, env, { waitUntil() {} })).status).toBe(200);
    expect(batch).toHaveBeenCalledTimes(1);
  } finally {
    db.close();
  }
});

it('ships a Wrangler template without a deployable target', () => {
  const config = readFileSync(new URL('../../wrangler.toml', import.meta.url), 'utf8');
  expect(config).toMatch(/^account_id\s*=\s*"REPLACE_WITH_OWN_ACCOUNT_ID"$/m);
  expect(config).toMatch(/^database_id\s*=\s*"REPLACE_WITH_OWN_DATABASE_ID"$/m);
  expect(config).toMatch(/^workers_dev\s*=\s*false$/m);
  expect(config).toMatch(/^preview_urls\s*=\s*false$/m);
  expect(config).not.toMatch(/^\s*(?:\[\[routes\]\]|routes?\s*=)/m);
});
