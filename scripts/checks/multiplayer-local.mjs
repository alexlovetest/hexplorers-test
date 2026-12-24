// Run inside the no-egress validation environment after building dist and dist-server.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, symlink, writeFile, mkdir } from 'node:fs/promises';
import { request } from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';

const build = process.cwd();
const fixture = await mkdtemp(join(tmpdir(), 'hexplorers-built-pilot-'));
const root = join(fixture, 'app');
const data = join(fixture, 'private');
const origin = 'https://table.example.test';
const host = new URL(origin).host;
await mkdir(join(root, 'dist'), { recursive: true });
await mkdir(data);
await writeFile(join(root, 'dist', 'index.html'), await readFile(join(build, 'dist', 'index.html')));
const trap = join(data, 'sentinel.txt');
await writeFile(trap, 'synthetic private argument');
await symlink(trap, join(root, 'dist', 'sentinel.txt'));
const child = spawn(process.execPath, [join(build, 'dist-server/main.js')], {
  cwd: root,
  env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', PUBLIC_URL: origin,
    HEXP_LOCAL_MULTIPLAYER: '1', HEXP_LOCAL_DATA_DIR: data },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const exited = once(child, 'exit');
try {
  const line = await Promise.race([
    once(child.stdout, 'data').then(([output]) => output.toString()),
    exited.then(([code]) => { throw new Error(`Standalone pilot exited with ${code}`); }),
    delay(6000, undefined, { ref: false }).then(() => { throw new Error('Standalone pilot did not listen'); }),
  ]);
  const port = Number(line.match(/listening on http:\/\/127\.0\.0\.1:(\d+)/)?.[1]);
  assert(port > 0);
  const start = async (path, { method = 'GET', headers = {}, payload } = {}) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers: { host, ...headers } });
    req.end(payload);
    const [res] = await once(req, 'response');
    const chunks = [];
    for await (const chunk of res) chunks.push(chunk);
    return { status: res.statusCode, text: Buffer.concat(chunks).toString(), headers: res.headers };
  };
  const index = await start('/');
  assert.equal(index.status, 200);
  assert.match(index.headers['content-security-policy'], /wss:\/\/table\.example\.test/);
  assert.match(index.text, /\/assets\/index-/);
  assert.equal((await start('/sentinel.txt')).status, 403);
  assert.equal((await start('/api/config', { headers: { host: 'other.example.test' } })).status, 403);
  const config = JSON.parse((await start('/api/config')).text);
  assert.equal(config.localGuestsOnly, true);
  assert.equal(config.features.push, false);
  assert.equal((await start('/api/auth/sessions')).status, 404);

  const createGuest = (name) => start('/api/guest', { method: 'POST', headers: { origin }, payload: JSON.stringify({ name }) });
  const first = await createGuest('Ana');
  const second = await createGuest('Ben');
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  const guests = [JSON.parse(first.text), JSON.parse(second.text)];
  const made = await start('/api/rooms', {
    method: 'POST',
    headers: { origin, authorization: `Bearer ${guests[0].token}` },
    payload: '{}',
  });
  assert.equal(made.status, 201);
  const { code } = JSON.parse(made.text);
  assert.equal((await start(`/r/${code}`)).status, 200);

  const clients = guests.map((guest) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/rooms/${code}/ws`, { headers: { host, origin } });
    ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', proto: config.proto, build: config.build, token: guest.token })));
    return ws;
  });
  try {
    const welcomed = await Promise.race([
      Promise.all(clients.map((ws) => once(ws, 'message').then(([raw]) => JSON.parse(raw.toString())))),
      delay(5000, undefined, { ref: false }).then(() => { throw new Error('Clients did not enter the room'); }),
    ]);
    assert.deepEqual(welcomed.map((msg) => msg.t), ['welcome', 'welcome']);
    assert.deepEqual(welcomed.map((msg) => msg.you.user), guests.map((guest) => guest.user));
    assert(welcomed.every((msg) => msg.room.code === code));
  } finally {
    for (const ws of clients) ws.terminate();
  }
  console.log('Built Node pilot: ephemeral loopback, exact Host and Origin, private-file refusal and two independent guests in the same room.');
} finally {
  child.kill('SIGTERM');
  await exited;
  await rm(fixture, { recursive: true, force: true });
}
