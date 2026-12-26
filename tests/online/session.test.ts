import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { directCompanionRoom, setPlayerInterface, usePlayerInterface } from '../../src/app/playerInterface';
import { companionModal, companionNeedsBoard } from '../../src/game/companion';
import { EMPTY_ROOM, useOnline } from '../../src/online/store';
import { legalActions } from '../../src/engine';
import { useUI } from '../../src/game/store';
import { RoomClient } from '../../src/online/client';
import { RemoteHost, type Snap } from '../../src/online/remoteHost';
import { OnlineSession } from '../../src/online/session';
import { FakeRoom } from './fakeRoom';

vi.mock('../../src/online/client', () => ({ RoomClient: vi.fn() }));
vi.mock('../../src/app/viewMode', () => ({ resetView: vi.fn() }));

function remoteGame(rolling = false) {
  const table = new FakeRoom({ seed: 7 });
  if (rolling) table.host.state = { ...table.state, phase: 'roll', turn: 1, currentPlayer: 0 };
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
  return { host, table, seat, seq: snap.seq, socket };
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

afterEach(() => {
  useUI.setState(useUI.getInitialState(), true);
  useOnline.getState().set(EMPTY_ROOM);
  setPlayerInterface('full');
});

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

describe('companion entry and presentation', () => {
  it('defaults to Full and uses direct entry only for Companion player links', () => {
    expect(usePlayerInterface.getState().mode).toBe('full');
    const loc = (url: string) => new URL(url, 'https://game.example');
    expect(directCompanionRoom(loc('/r/KQ7M4P'), 'full')).toBeNull();
    expect(directCompanionRoom(loc('/r/KQ7M4P'), 'companion')).toEqual({ code: 'KQ7M4P', watch: false });
    expect(directCompanionRoom(loc('/?go=/r/KQ7M4P#seat=abcdef123'), 'companion')?.seat).toBe('abcdef123');
    for (const path of ['/p/KQ7M4P', '/w/KQ7M4P', '/r/%77%', '/r/KQ7M4P?autostart', '/r/KQ7M4P?watch']) {
      expect(directCompanionRoom(loc(path), 'companion')).toBeNull();
    }
  });

  it('starts without a World, reports seen after commit, and blocks spatial moves', async () => {
    const { session } = await import('../../src/app/session');
    const ensureGraphics = vi.fn(async () => {});
    session.ensureGraphics = ensureGraphics;
    setPlayerInterface('companion');
    await session.join('KQ7M4P');
    try {
      const { room, hooks } = roomClient();
      const { table, host, seat, seq } = remoteGame();
      room.host = host;
      hooks.onGame(host);
      expect(ensureGraphics).not.toHaveBeenCalled();
      expect(session.world).toBeNull();
      expect(session.presenter).toBeNull();
      expect(useUI.getState()).toMatchObject({ screen: 'companion', view: host.state, me: seat });
      expect(companionNeedsBoard(host.state, seat)).toBe(true);
      expect(table.received).toEqual([]);

      useOnline.getState().set({ link: 'open' });
      expect(session.act({ type: 'rollDice' })).toBe('Wait for the latest table update.');
      session.companion!.presented(host.state);
      expect(table.received).toEqual([{ t: 'seen', seq }]);
      expect(session.act(legalActions(host.state, seat)[0])).toBe('This action needs the board in Full.');
      expect(table.received).toHaveLength(1);
    } finally {
      session.end();
      session.leaveRoom();
      session.ensureGraphics = null;
    }
  });

  it('waits for the resumed view and sends a playable action once', async () => {
    const { CompanionPresentation } = await import('../../src/game/companion');
    const { table, host, seat, socket } = remoteGame(true);
    const panel = new CompanionPresentation(host, seat);
    useOnline.getState().set({ link: 'open' });
    try {
      panel.presented(host.state);
      expect(panel.act({ type: 'rollDice' }, true)).toBe('Wait for the latest table update.');
      expect(panel.act({ type: 'rollDice' })).toBeNull();
      expect(panel.act({ type: 'rollDice' })).toBeNull();
      expect(table.received.filter((m) => m.t === 'act')).toHaveLength(1);
      host.receive(socket.outbox.shift()!);
      expect(host.readyToSubmit).toBe(false);
      panel.presented(host.state);
      expect(host.readyToSubmit).toBe(true);
    } finally {
      panel.dispose();
      host.dispose();
    }
  });

  it('prompts an owed discard off-turn and drops dialogs that no longer apply', () => {
    const { host, seat } = remoteGame();
    const otherSeat = (seat + 1) % host.state.players.length;
    const view = { ...host.state, currentPlayer: otherSeat, phase: 'discard' as const, pendingDiscards: { [seat]: 4 } };
    expect(companionModal(view, seat, 'devcards')).toBe('discard');
    expect(companionModal({ ...view, pendingDiscards: {} }, seat, 'discard')).toBeNull();
    expect(companionModal({ ...view, phase: 'main', trade: null }, seat, 'counter')).toBeNull();
    expect(companionModal({ ...view, phase: 'main' }, seat, 'bank')).toBeNull();
  });
});
