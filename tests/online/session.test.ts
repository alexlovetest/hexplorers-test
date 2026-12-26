import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { legalActions } from '../../src/engine';
import { useUI } from '../../src/game/store';
import { RoomClient } from '../../src/online/client';
import { RemoteHost, type Snap } from '../../src/online/remoteHost';
import { OnlineSession } from '../../src/online/session';
import { FakeRoom } from './fakeRoom';

vi.mock('../../src/online/client', () => ({ RoomClient: vi.fn() }));
vi.mock('../../src/app/viewMode', () => ({ resetView: vi.fn() }));

function remoteGame() {
  const table = new FakeRoom({ seed: 7 });
  const seat = table.state.currentPlayer;
  const socket = table.connect(seat);
  const snap = socket.outbox.shift() as Snap;
  const host = new RemoteHost({
    seat,
    snap,
    seats: [],
    send: (message) => {
      table.hear(socket, message);
      return true;
    },
    resync: vi.fn(),
    clock: table.clock,
  });
  return { host, table, seat, seq: snap.seq };
}

function roomClient() {
  const client = vi.mocked(RoomClient);
  return { room: client.mock.results.at(-1)!.value as RoomClient, hooks: client.mock.lastCall![2] };
}

beforeEach(() => {
  vi.mocked(RoomClient).mockReset();
  vi.mocked(RoomClient).mockImplementation(function (code, options) {
    const room = {
      code,
      watch: !!(options.watch || options.projector),
      projector: !!options.projector,
      host: null as RemoteHost | null,
      open: vi.fn(async () => {}),
      leave: vi.fn(() => {
        room.host?.dispose();
        room.host = null;
      }),
    };
    return room as unknown as RoomClient;
  });
});

afterEach(() => useUI.setState(useUI.getInitialState(), true));

describe('online session and presentation lifecycle', () => {
  it('leaves presentation acknowledgements to the presenter and preserves the host on reconnect', async () => {
    const onGame = vi.fn();
    const onReconnect = vi.fn();
    const onLeave = vi.fn();
    const online = new OnlineSession({ selectProfile: vi.fn(), onGame, onConcessionChanged: vi.fn(), onReconnect, onClosed: vi.fn(), onLeave });
    await online.join('KQ7M4P');
    const { room, hooks } = roomClient();
    const { table, host, seq } = remoteGame();
    room.host = host;
    hooks.onGame(host);
    expect(onGame).toHaveBeenCalledExactlyOnceWith(room, host);
    expect(table.received).toEqual([]);

    host.presented(seq);
    expect(table.received).toEqual([{ t: 'seen', seq }]);
    const resume = host.resumeInfo();
    host.onReconnect();
    hooks.onReconnect?.();
    expect(onReconnect).toHaveBeenCalledExactlyOnceWith(host);
    expect(RoomClient).toHaveBeenCalledTimes(1);
    expect(online.room?.host).toBe(host);
    expect(host.resumeInfo()).toEqual(resume);

    online.leave();
    expect(onLeave).toHaveBeenCalledExactlyOnceWith(host);
    expect(room.leave).toHaveBeenCalledTimes(1);
    expect(online.room).toBeNull();
  });

  it('ignores callbacks from closed or superseded rooms', async () => {
    const onGame = vi.fn();
    const onClosed = vi.fn();
    const online = new OnlineSession({ selectProfile: vi.fn(), onGame, onConcessionChanged: vi.fn(), onReconnect: vi.fn(), onClosed, onLeave: vi.fn() });
    await online.join('KQ7M4P', { projector: true });
    const old = roomClient();
    const { host } = remoteGame();
    old.room.host = host;
    old.hooks.onClosed?.('access ended');
    expect(online.isCurrent(old.room)).toBe(false);
    old.hooks.onGame(host);
    expect(onGame).not.toHaveBeenCalled();

    await online.join('XE2T9K');
    old.hooks.onClosed?.('late close');
    old.hooks.onPaused?.(true);
    expect(onClosed).toHaveBeenCalledExactlyOnceWith(old.room, 'access ended');
    expect(useUI.getState()).toMatchObject({ online: { code: 'XE2T9K', watch: false, projector: false }, paused: false });
    expect(old.room.leave).toHaveBeenCalledTimes(1);
    online.leave();
  });

  it('ends the graphical presentation without disposing the room-owned host', async () => {
    const { session } = await import('../../src/app/session');
    await session.join('KQ7M4P');
    const { room } = roomClient();
    const { host, table, seat } = remoteGame();
    const dispose = vi.spyOn(host, 'dispose');
    room.host = host;
    session.host = host;
    host.presented();
    const action = legalActions(host.state, seat)[0];
    expect(host.submit(seat, action)).toEqual({ ok: true });
    expect(host.sending).toBe(true);

    session.end();
    expect(session.host).toBeNull();
    expect(session.room?.host).toBe(host);
    expect(dispose).not.toHaveBeenCalled();
    expect(host.sending).toBe(true);
    expect(host.submit(seat, action)).toEqual({ ok: true });
    expect(table.received.filter((message) => message.t === 'act')).toHaveLength(1);

    session.leaveRoom();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(session.room).toBeNull();
  });
});
