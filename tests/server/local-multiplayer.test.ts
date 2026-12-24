import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { createOnline } from '../../server/node/app';
import { body } from '../../server/http/kit';
import { NodeServiceDb } from '../../server/node/sql';
import { LOCAL_GUEST_TTL_MS } from '../../server/services';
import { cards, legalActions, RESOURCES, type Action } from '../../src/engine';
import { applyPatch, inflateView, viewHash, type WireView } from '../../src/engine/wire';
import { PING, PROTO, type ClientMsg, type GameRecord, type ServerMsg } from '../../src/net/protocol';
import { linkFrom, projectorUrl, roomUrl } from '../../src/online/links';
import { encodeQr } from '../../src/online/qr';

type Message<K extends ServerMsg['t']> = Extract<ServerMsg, { t: K }>;
const wait = (test: () => unknown) => expect.poll(test, { timeout: 4500, interval: 10 });
const delay = (ms: number) => new Promise((done) => setTimeout(done, ms));

class Peer {
  readonly messages: ServerMsg[] = [];
  readonly closed: Promise<number>;
  view: WireView | undefined;
  seq = -1;
  n = 0;
  hashes: [string, string][] = [];

  constructor(readonly socket: WebSocket) {
    this.closed = new Promise((resolve) => socket.on('close', resolve));
    socket.on('message', (data) => {
      const value = data.toString();
      if (!value.startsWith('{')) return;
      const msg = JSON.parse(value) as ServerMsg;
      this.messages.push(msg);
      if (msg.t === 'snap') {
        this.view = msg.view;
        this.seq = msg.seq;
        this.hashes.push([viewHash(msg.view), msg.hash]);
      } else if (msg.t === 'g') this.record(msg);
      else if (msg.t === 'gb') for (const record of msg.list) this.record(record);
    });
  }

  private record(record: GameRecord) {
    if (!this.view || record.seq <= this.seq) return;
    expect(record.seq).toBe(this.seq + 1);
    this.view = applyPatch(this.view, record.p);
    this.seq = record.seq;
    if (record.h) this.hashes.push([viewHash(this.view), record.h]);
  }

  last<K extends ServerMsg['t']>(kind: K) {
    return this.messages.findLast((msg): msg is Message<K> => msg.t === kind);
  }

  send(message: ClientMsg) {
    this.socket.send(JSON.stringify(message));
  }

  act(action: Action) {
    const n = ++this.n;
    this.send({ t: 'act', n, at: this.seq, a: action });
    return n;
  }
}

async function withPilot(run: (pilot: {
  origin: string;
  request: (path: string, options?: RequestInit) => Promise<Response>;
  guest: (name: string) => Promise<{ user: string; token: string }>;
  socket: (code: string, origin?: string | null) => WebSocket;
  board: (code: string, token: string, watch?: boolean | 'projector') => Promise<Peer>;
  expire: (user: string) => Promise<void>;
}) => Promise<void>) {
  const root = mkdtempSync(join(tmpdir(), 'hexplorers-pilot-'));
  const sockets = new Set<WebSocket>();
  let app: Awaited<ReturnType<typeof createOnline>> | undefined;
  const server = createServer((req, res) => {
    void app!.handle(req, res).then((handled) => { if (!handled) res.writeHead(404).end(); });
  });
  server.on('upgrade', (req, socket, head) => {
    if (!app!.upgrade(req, socket, head)) socket.destroy();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  try {
    app = await createOnline({ root, publicUrl: origin, localGuestsOnly: true });
    const request = (path: string, options: RequestInit = {}) =>
      fetch(origin + '/api/' + path, { ...options, headers: { origin, ...options.headers } });
    const guest = async (name: string) => {
      const res = await request('guest', { method: 'POST', body: JSON.stringify({ name }) });
      expect(res.status).toBe(201);
      return res.json() as Promise<{ user: string; token: string }>;
    };
    const socket = (code: string, from: string | null = origin) => {
      const ws = new WebSocket(`${origin.replace('http', 'ws')}/api/rooms/${code}/ws`, from === null ? {} : { origin: from });
      sockets.add(ws);
      ws.on('close', () => sockets.delete(ws));
      return ws;
    };
    const board = async (code: string, token: string, watch: boolean | 'projector' = false) => {
      const ws = socket(code);
      const peer = new Peer(ws);
      await once(ws, 'open');
      peer.send({ t: 'hello', proto: PROTO, build: 'test', token, watch });
      return peer;
    };
    const expire = async (user: string) => {
      const db = new NodeServiceDb(join(root, '.data', 'service.sqlite'));
      try {
        await db.run('UPDATE guests SET created_at = ? WHERE user = ?', Date.now() - LOCAL_GUEST_TTL_MS, user);
      } finally {
        db.close();
      }
    };
    await run({ origin, request, guest, socket, board, expire });
  } finally {
    for (const ws of sockets) {
      ws.on('error', () => {});
      ws.terminate();
    }
    app?.close();
    await new Promise<void>((done) => server.close(() => done()));
    rmSync(root, { recursive: true, force: true });
  }
}

const auth = (token: string) => ({ authorization: `Bearer ${token}` });

describe('Node local guest pilot', () => {
  it('opens a projector link independently and revokes the projector guest during play', async () => {
    await withPilot(async ({ origin, request, guest, board }) => {
      const host = await guest('Nora');
      const display = await guest('Projector');
      const { publicOrigin } = await (await request('config')).json();
      expect(publicOrigin).toBe(origin);
      const res = await request('rooms', { method: 'POST', headers: auth(host.token), body: JSON.stringify({ settings: { seats: 3 } }) });
      const { code } = await res.json();
      const link = new URL(projectorUrl(code, publicOrigin));
      link.hash = '#seat=ignored-handoff';
      expect(linkFrom(link)).toEqual({ code, watch: true, projector: true });
      const status = await request(`rooms/${code}`, { method: 'HEAD' });
      expect(status.status).toBe(200);
      expect(await status.text()).toBe('');
      expect((await request('rooms/000000', { method: 'HEAD' })).status).toBe(404);

      const player = await board(code, host.token);
      await wait(() => player.last('welcome')).toBeDefined();
      player.send({ t: 'claim', seat: 0 });
      await wait(() => player.last('room')?.room.seats[0].user).toBe(host.user);
      const sameIdentity = await board(code, host.token, 'projector');
      await wait(() => sameIdentity.last('welcome')?.you).toEqual({ seat: null, user: '', host: false, watch: true });
      const projector = await board(code, display.token, 'projector');
      await wait(() => projector.last('welcome')?.room).toMatchObject({ phase: 'harbour', host: '0' });
      expect(new URL(roomUrl(code, false, publicOrigin)).pathname).toBe(`/r/${code}`);
      player.send({ t: 'start' });
      await wait(() => projector.view).toBeDefined();
      await wait(() => sameIdentity.view).toEqual(projector.view);
      expect(player.last('snap')?.view).not.toBeUndefined();
      expect((await request('auth/logout', { method: 'POST', headers: auth(display.token) })).status).toBe(200);
      expect(await projector.closed).toBe(4401);
      expect(await (await board(code, display.token, 'projector')).closed).toBe(4401);
      expect(player.socket.readyState).toBe(WebSocket.OPEN);
    });
  });

  it('bounds pending connections, checks full origins and refuses expired or revoked sockets', { timeout: 30_000 }, async () => {
    await withPilot(async ({ origin, request, guest, board, socket, expire }) => {
      const g = await guest('Anfitrión');
      const h = await guest('Invitado');
      expect(await (await request('config')).json()).toMatchObject({
        localGuestsOnly: true, features: { guests: true, passkeys: false, email: false, push: false, turnstile: false, og: false },
      });
      expect((await request('me/export')).status).toBe(404);
      expect((await request('replays/xxxxxxxx')).status).toBe(404);
      expect((await fetch(origin + '/api/guest', { method: 'POST', body: '{}' })).status).toBe(403);
      expect((await request('guest', { method: 'POST', body: 'x'.repeat(130 * 1024) })).status).toBe(413);
      expect((await request('guest', { method: 'POST', body: JSON.stringify({ name: 'á'.repeat(1020) }) })).status).toBe(400);
      const made = await request('rooms', { method: 'POST', headers: auth(g.token), body: '{}' });
      expect(made.status).toBe(201);
      const { code } = await made.json();
      const refuse = (ws: WebSocket) => new Promise<number | undefined>((resolve, reject) => {
        ws.on('unexpected-response', (_req, res) => {
          res.resume();
          resolve(res.statusCode);
        });
        ws.on('error', reject);
        ws.on('open', () => reject(new Error('Expected a refusal')));
      });
      expect(await refuse(socket(code, null))).toBe(403);
      expect(await refuse(socket(code, origin.replace('http:', 'https:')))).toBe(403);

      const seated = await board(code, g.token);
      await wait(() => seated.last('welcome')).toBeDefined();
      seated.send({ t: 'claim', seat: 0 });
      await wait(() => seated.last('room')?.room.seats[0].user).toBeDefined();
      const pending = await Promise.all(Array.from({ length: 4 }, async () => {
        const ws = socket(code);
        const peer = new Peer(ws);
        await once(ws, 'open');
        return peer;
      }));
      expect(await refuse(socket(code))).toBe(429);
      for (const peer of pending) peer.socket.send(PING);
      await expect(Promise.all(pending.map((peer) => peer.closed))).resolves.toEqual([1006, 1006, 1006, 1006]);
      const replacement = await board(code, g.token);
      await wait(() => replacement.last('welcome')?.you.seat).toBe(0);
      expect(await seated.closed).toBe(4409);
      const forged = g.token.slice(0, g.token.lastIndexOf('.') + 1) + 'invalid';
      expect((await request('auth/logout', { method: 'POST', headers: auth(forged) })).status).toBe(401);
      expect((await request('me', { headers: auth(g.token) })).status).toBe(200);
      expect((await request('auth/logout', { method: 'POST', headers: auth(g.token) })).status).toBe(200);
      expect(await replacement.closed).toBe(4401);
      expect((await request('me', { headers: auth(g.token) })).status).toBe(401);
      const other = await board(code, h.token);
      await wait(() => other.last('welcome')).toBeDefined();
      await expire(h.user);
      expect((await request('me', { headers: auth(h.token) })).status).toBe(401);
      other.send({ t: 'claim', seat: 1 });
      expect(await other.closed).toBe(4401);
      expect((await request('rooms/' + code)).status).toBe(200);
    });
  });

  it('enforces streamed byte limits without trusting the length header', async () => {
    const encoder = new TextEncoder();
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) { controller.enqueue(encoder.encode('á'.repeat(10))); },
      cancel() { cancelled = true; },
    });
    const req = new Request('http://127.0.0.1/api', {
      method: 'POST', body: stream, duplex: 'half', headers: { 'content-length': '1' },
    } as RequestInit);
    expect(await body(req, 31)).toBeUndefined();
    expect(cancelled).toBe(true);
  });

  it('plays from independent sockets, trades, restores a private view and revokes an existing spectator', { timeout: 90_000 }, async () => {
    await withPilot(async ({ origin, request, guest, board }) => {
      const host = await guest('Nora');
      const joiner = await guest('Leo');
      const viewer = await guest('Sol');
      const res = await request('rooms', {
        method: 'POST', headers: auth(host.token),
        body: JSON.stringify({ settings: { seats: 3, timer: 'off', freeChat: true, rated: true } }),
      });
      expect(res.status).toBe(201);
      const { code } = await res.json();
      const link = new URL(roomUrl(code, false, origin));
      expect(linkFrom(link)).toEqual({ code, watch: false });
      expect(encodeQr(link.href).size).toBeGreaterThan(0);
      const first = await board(code, host.token);
      const second = await board(code, joiner.token);
      const watcher = await board(code, viewer.token, true);
      await wait(() => watcher.last('welcome')?.you.watch).toBe(true);
      watcher.send({ t: 'claim', seat: 2 });
      await wait(() => watcher.last('error')?.code).toBe('watch');
      await wait(() => first.last('welcome')?.room.settings).toMatchObject({ freeChat: false, rated: false });
      await wait(() => second.last('welcome')?.you.user).toBe(joiner.user);

      second.send({ t: 'settings', settings: { spectators: 'none' } });
      await wait(() => second.last('error')).toBeDefined();
      first.send({ t: 'settings', settings: { spectators: 'none' } });
      expect(await watcher.closed).toBe(4403);
      await wait(() => first.last('room')?.room.settings.spectators).toBe('none');
      const refused = await board(code, viewer.token, true);
      expect(await refused.closed).toBe(4403);
      first.send({ t: 'settings', settings: { spectators: 'link', freeChat: true } });
      await wait(() => first.last('room')?.room.settings).toMatchObject({ spectators: 'link', freeChat: false });
      const observer = await board(code, viewer.token, true);
      await wait(() => observer.last('welcome')).toBeDefined();

      first.send({ t: 'claim', seat: 0, name: 'Nora', color: 'red' });
      second.send({ t: 'claim', seat: 1, name: 'Leo', color: 'blue' });
      await wait(() => first.last('room')?.room.seats.slice(0, 2)).toMatchObject([{ kind: 'human', color: 'red' }, { kind: 'human', color: 'blue' }]);
      first.send({ t: 'seatBot', seat: 2, difficulty: 'easy' });
      second.send({ t: 'ready', on: true });
      await wait(() => first.last('room')?.room.seats[1].ready).toBe(true);
      first.send({ t: 'start' });
      await wait(() => observer.view).toBeDefined();
      await wait(() => first.view?.players[2].isBot).toBe(true);
      await wait(() => second.view).toBeDefined();
      expect(watcher.last('snap')).toBeUndefined();
      const spectatorAction = observer.act({ type: 'endTurn' });
      await wait(() => observer.last('nack')).toMatchObject({ n: spectatorAction, code: 'auth' });

      const peers = [first, second];
      let pair: { proposer: Peer; partner: Peer; partnerSeat: 0 | 1; give: typeof RESOURCES[number]; get: typeof RESOURCES[number] } | undefined;
      for (let step = 0; step < 55 && !pair; step++) {
        await wait(() => first.seq === second.seq && !!first.view && !!second.view).toBe(true);
        const shared = first.view!;
        const seat = shared.pending[0]?.players[0] ?? shared.currentPlayer;
        if (seat === 2) {
          await wait(() => first.seq).toBeGreaterThan(shared.seq);
          continue;
        }
        const proposer = peers[seat];
        const partnerSeat = seat === 0 ? 1 : 0;
        const partner = peers[partnerSeat];
        const own = proposer.view!;
        if (own.phase === 'main' && own.hasRolled && !own.pending.length) {
          const give = RESOURCES.find((r) => own.players[seat].hand[r] > 0 && r !== 'ore');
          const get = RESOURCES.find((r) => r !== give && partner.view!.players[partnerSeat].hand[r] > 0);
          if (give && get) {
            pair = { proposer, partner, partnerSeat, give, get };
            break;
          }
        }
        const actions = legalActions(inflateView(own, seat), seat);
        const action = actions.find(({ type }) => type === 'endTurn') ?? actions[step % actions.length];
        expect(action).toBeDefined();
        proposer.act(action);
        await wait(() => proposer.seq).toBeGreaterThan(own.seq);
        // Allow the socket's sustained message bucket to refill even on a fast loopback.
        await delay(150);
      }
      expect(pair).toBeDefined();
      const { proposer, partner, partnerSeat, give, get } = pair!;
      const proposerSeat = partnerSeat === 0 ? 1 : 0;
      await wait(() => observer.seq).toBe(proposer.seq);
      expect(proposer.view!.players[proposerSeat].hand[give]).toBeGreaterThan(0);
      expect(partner.view!.players[proposerSeat].hand[give]).toBe(0);
      expect(observer.view!.players[proposerSeat].hand[give]).toBe(0);
      for (const peer of [first, second, observer]) expect(peer.view?.rngKey).toBeUndefined();

      const denied = partner.act({ type: 'endTurn' });
      await wait(() => partner.last('nack')).toMatchObject({ n: denied, code: 'rule' });
      const before = proposer.view!.players[proposerSeat].hand[give];
      proposer.act({ type: 'offerTrade', give: cards({ [give]: 1 }), get: cards({ [get]: 1 }), to: [partnerSeat] });
      await wait(() => partner.view?.trade?.id).toBeDefined();
      const offer = partner.view!.trade!.id;
      partner.act({ type: 'respondTrade', offer, accept: true });
      await wait(() => proposer.view?.trade?.responses[partnerSeat]).toBeTruthy();
      proposer.act({ type: 'acceptTrade', partner: partnerSeat, offer });
      await wait(() => partner.view?.trade).toBeNull();
      expect(proposer.view!.players[proposerSeat].hand[give]).toBe(before - 1);
      for (const peer of [first, second, observer]) {
        expect(peer.hashes.length).toBeGreaterThan(0);
        expect(peer.hashes.every(([actual, expected]) => actual === expected)).toBe(true);
      }

      second.socket.terminate();
      await second.closed;
      const rejoined = await board(code, joiner.token);
      await wait(() => rejoined.last('welcome')?.you.seat).toBe(1);
      await wait(() => rejoined.seq).toBe(second.seq);
      expect(rejoined.view!.players[1].hand).toEqual(second.view!.players[1].hand);
      expect(rejoined.view!.players[0].hand).toEqual(second.view!.players[0].hand);

      first.send({ t: 'concede' });
      rejoined.send({ t: 'concede' });
      await wait(() => observer.last('room')?.room.phase).toBe('abandoned');
      expect(observer.last('reveal')).toBeUndefined();
      expect(observer.last('room')?.room.results?.replay).toBeUndefined();
      const lateObserver = await board(code, viewer.token, true);
      await wait(() => lateObserver.last('snap')).toBeDefined();
      expect(lateObserver.last('reveal')).toBeUndefined();
    });
  });
});
