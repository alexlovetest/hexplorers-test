import { describe, expect, it } from 'vitest';
import { viewHash } from '../../src/engine/wire';
import type { ClientMsg, ServerMsg } from '../../src/net/protocol';
import { Client, play, serverState, startTable, World } from './harness';

const welcome = (messages: ServerMsg[]) => messages.find((m) => m.t === 'welcome');
const snap = (messages: ServerMsg[]) => messages.find((m) => m.t === 'snap');

describe('projector room access', () => {
  it('broadcasts the public waiting room as seats, readiness, rules and the host change', async () => {
    const world = await new World().init();
    const host = await world.guest('Nora');
    const player = await world.guest('Leo');
    const screen = await world.guest('Projector');
    const code = await world.createRoom(host.token, { settings: { seats: 4 } });
    const harbour = await world.connect(code, { token: host.token });
    const projector = await world.connect(code, { token: screen.token, watch: 'projector' });
    const lastRoom = () => projector.inbox.findLast((m) => m.t === 'room')?.room;
    expect(welcome(projector.inbox)?.room.host).toBe('');

    await world.send(code, harbour, { t: 'claim', seat: 0, color: 'red', avatar: 4 });
    let joiner = await world.connect(code, { token: player.token });
    await world.send(code, joiner, { t: 'claim', seat: 1, color: 'blue', avatar: 6 });
    await world.send(code, harbour, { t: 'seatBot', seat: 2, difficulty: 'hard' });
    expect(lastRoom()).toMatchObject({
      host: '0',
      seats: [
        { seat: 0, kind: 'human', name: 'Nora', color: 'red', avatar: 4, online: true },
        { seat: 1, kind: 'human', name: 'Leo', color: 'blue', avatar: 6, online: true, ready: false },
        { seat: 2, kind: 'bot', difficulty: 'hard' },
        { seat: 3, kind: 'open' },
      ],
    });
    await world.send(code, harbour, { t: 'settings', settings: { victoryPoints: 12, timer: 'brisk' } });
    expect(lastRoom()?.settings).toMatchObject({ victoryPoints: 12, timer: 'brisk' });
    await world.send(code, joiner, { t: 'ready', on: true });
    expect(lastRoom()?.seats[1]?.ready).toBe(true);
    joiner.close(1001);
    await world.settle(code);
    expect(lastRoom()?.seats[1]).toMatchObject({ online: false, ready: true });
    joiner = await world.connect(code, { token: player.token });
    expect(lastRoom()?.seats[1]).toMatchObject({ online: true, ready: true });

    await world.send(code, harbour, { t: 'handoff' });
    const handoff = harbour.inbox.findLast((m) => m.t === 'handoff')?.token;
    expect(handoff).toBeTruthy();
    await world.send(code, harbour, { t: 'transfer', seat: 1 });
    expect(lastRoom()?.host).toBe('1');
    const spectator = await world.connect(code, { token: (await world.guest('Spectator')).token, watch: true });
    expect(welcome(spectator.inbox)?.room.host).toBe(player.user);
    const publicFrames = projector.raw.join('\n');
    for (const secret of [host.user, player.user, screen.user, host.token, player.token, screen.token, handoff!]) {
      expect(publicFrames).not.toContain(secret);
    }
    expect(publicFrames).not.toMatch(/"(?:handle|token|tier|rating|reliability|customMapId|commit)"/);

    await world.send(code, joiner, { t: 'start', force: true });
    expect(lastRoom()).toMatchObject({ phase: 'playing', host: '' });
    expect(lastRoom()?.seats[1]?.ready).toBeUndefined();
    expect(snap(projector.inbox)).toBeDefined();
  });

  it('cannot take a seat, send room actions or switch mode, even with the host credential', async () => {
    const world = await new World().init();
    const host = await world.guest('Host');
    const code = await world.createRoom(host.token);
    const player = await world.connect(code, { token: host.token });
    const rejected = await world.connect(code, { token: host.token, watch: 'projector', seat: 'ignored-handoff' });
    expect(rejected.closed?.code).toBe(4403);
    expect(welcome(rejected.inbox)).toBeUndefined();
    const projector = await world.connect(code, { token: host.token, watch: 'projector' });
    expect(welcome(projector.inbox)?.you).toEqual({ seat: null, user: '', host: false, watch: true });
    await world.send(code, player, { t: 'claim', seat: 0 });
    expect(projector.inbox.findLast((m) => m.t === 'room')?.room.seats[0]).toMatchObject({ kind: 'human', name: 'Host' });
    expect(projector.raw.join('\n')).not.toContain(host.user);

    for (const message of [
      { t: 'claim', seat: 1 }, { t: 'unclaim' }, { t: 'ready', on: true }, { t: 'start' },
      { t: 'settings', settings: { spectators: 'none' } }, { t: 'seatBot', seat: 1, difficulty: 'easy' },
      { t: 'kick', seat: 0 }, { t: 'transfer', seat: 1 }, { t: 'act', n: 1, at: 0, a: { type: 'endTurn' } },
      { t: 'seen', seq: 0 }, { t: 'pause', on: true }, { t: 'handoff' }, { t: 'rematch' },
      { t: 'chat', quick: 'hello' }, { t: 'typing', on: true }, { t: 'react', r: 'wave' }, { t: 'leave' },
    ] satisfies ClientMsg[]) {
      await world.send(code, projector, message);
      expect(projector.inbox.at(-1)).toMatchObject({ t: 'error', code: 'projector' });
    }
    await world.send(code, projector, { t: 'hello', proto: 1, build: 'test', token: host.token });
    expect(projector.inbox.at(-1)).toMatchObject({ t: 'error', code: 'order' });
    expect(player.inbox.findLast((m) => m.t === 'room')?.room.phase).toBe('harbour');

    await world.send(code, player, { t: 'settings', settings: { spectators: 'none' } });
    expect(projector.closed?.code).toBe(4403);
    const reconnect = await world.connect(code, { token: host.token, watch: 'projector' });
    expect(reconnect.closed?.code).toBe(4403);
    expect(welcome(reconnect.inbox)).toBeUndefined();
    expect(player.closed).toBeNull();
  });

  it('sends the same projector snapshot when only hidden cards, fog and decisions vary', async () => {
    const t = await startTable({ seed: 9, humans: 2, settings: { preset: 'custom', modules: ['sea'], map: 'fogBank' } });
    const { world, code } = t;
    const guest = await world.guest('Projector');
    const state = serverState(t);
    const fog = state.ext.sea!.fog!;
    expect(fog.hidden.length).toBeGreaterThan(0);
    state.players[0].hand.wheat = 1;
    state.players[0].devCards = [{ type: 'victoryPoint', boughtTurn: 0 }];
    state.pending = [{ kind: 'sea/bountyPick', players: [0], data: { secret: 'first' } }];
    const first = await world.connect(code, { token: guest.token, watch: 'projector' });
    const before = snap(first.inbox)!;
    expect(before.view.pending).toEqual([]);
    expect(before.view.rngKey).toBeUndefined();
    expect(before.view.board.hexes[fog.hidden[0]].terrain).toBe('sea');
    expect(before.view.ext.sea!.fog!.pool.every((n) => n === 0)).toBe(true);
    first.close(1001);
    await world.settle(code);

    state.players[0].hand.wheat = 0;
    state.players[0].hand.wood = 1;
    state.players[0].devCards = [{ type: 'monopoly', boughtTurn: 0 }];
    state.pending = [{ kind: 'sea/bountyPick', players: [1], data: { secret: 'second' } }];
    fog.pool.reverse();
    const second = await world.connect(code, { token: guest.token, watch: 'projector' });
    expect(snap(second.inbox)).toEqual(before);
  });

  it('resyncs with public patches and results while chat and the final reveal stay with the existing viewers', async () => {
    const t = await startTable({ seed: 21, humans: 2, settings: { victoryPoints: 5 } });
    const { world, code, clients } = t;
    const guest = await world.guest('Viewer');
    const watcher = await world.connect(code, { token: guest.token, watch: true });
    await world.send(code, clients[0].sock, { t: 'chat', quick: 'hello' });
    const screen = await world.guest('Screen');
    const projector = new Client(await world.connect(code, { token: screen.token, watch: 'projector' }), null);
    expect(welcome(projector.sock.inbox)?.chat).toEqual([]);
    expect(watcher.inbox.some((m) => m.t === 'chat')).toBe(true);
    projector.read();

    const keep = await world.connect(code, { token: (await world.guest('Other screen')).token, watch: 'projector' });
    projector.sock.close(1001);
    await world.settle(code);
    await play(t, { until: () => serverState(t).seq >= projector.seq + 4, seen: true });
    projector.sock = await world.connect(code, { token: screen.token, watch: 'projector', last: projector.seq, hash: viewHash(projector.view!) });
    expect(projector.sock.inbox.some((m) => m.t === 'gb')).toBe(true);
    projector.read();
    expect(projector.errors).toEqual([]);
    expect(projector.seq).toBe(serverState(t).seq);
    const full = await world.connect(code, { token: screen.token, watch: 'projector' });
    expect(projector.view).toEqual(snap(full.inbox)?.view);
    keep.close(1001);
    full.close(1001);
    await world.settle(code);

    await world.evict(code);
    await play(t, { until: () => serverState(t).seq > projector.seq, seen: true });
    projector.read();
    expect(projector.seq).toBe(serverState(t).seq);
    expect(projector.errors).toEqual([]);

    await world.send(code, clients[1].sock, { t: 'chat', quick: 'niceMove' });
    await world.send(code, watcher, { t: 'react', r: 'wave' });
    await play(t, { seen: true });
    expect(serverState(t).phase).toBe('gameOver');
    expect(watcher.inbox.some((m) => m.t === 'reveal')).toBe(true);
    expect(projector.sock.inbox.every((m) => ['g', 'gb', 'timers', 'room', 'presence'].includes(m.t))).toBe(true);
    expect(projector.sock.raw.join('\n')).not.toMatch(/"(?:rngKey|nonces|replay|rematch|handle|ackN|owed)"/);
    projector.read();
    expect(projector.errors).toEqual([]);
    expect(projector.room?.results?.winner).toBe(serverState(t).winner);
    const after = await world.connect(code, { token: screen.token, watch: 'projector' });
    expect(welcome(after.inbox)?.room.results).toEqual(projector.room?.results);
    expect(after.inbox.some((m) => m.t === 'reveal')).toBe(false);
    expect(snap(after.inbox)?.view).toEqual(projector.view);
  });
});
