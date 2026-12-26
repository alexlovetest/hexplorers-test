import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { directCompanionRoom, setPlayerInterface, usePlayerInterface } from '../../src/app/playerInterface';
import { CompanionPresentation, companionCanSkipRoads, companionModal, companionNeedsBoard } from '../../src/game/companion';
import { EMPTY_ROOM, useOnline } from '../../src/online/store';
import { applyAction, emptyCards, legalActions, legalSettlements, type DevCardType, type GameState } from '../../src/engine';
import { interactionSpots, useUI } from '../../src/game/store';
import { RoomClient } from '../../src/online/client';
import { INFLIGHT_MS, RemoteHost, type Snap } from '../../src/online/remoteHost';
import { OnlineSession } from '../../src/online/session';
import { FakeRoom } from './fakeRoom';

vi.mock('../../src/online/client', () => ({ RoomClient: vi.fn() }));
vi.mock('../../src/app/viewMode', () => ({ resetView: vi.fn() }));

function remoteGame(prepare?: (state: GameState) => GameState, player?: number) {
  const table = new FakeRoom({ seed: 7, layout: prepare ? 'beginner' : 'random', humanSeats: player === undefined ? undefined : [0, player] });
  table.host.state = prepare ? prepare(table.state) : {
    ...table.state, currentPlayer: 0, firstPlayer: 0, setupOrder: [0, 1, 2, 3, 3, 2, 1, 0],
  };
  const seat = player ?? table.state.currentPlayer;
  const socket = table.connect(seat);
  const snap = socket.outbox.shift() as Snap;
  const host = new RemoteHost({
    seat,
    snap,
    seats: [],
    send: (message) => {
      if (!socket.dropped) table.hear(socket, message);
      return true;
    },
    resync: vi.fn(),
    clock: table.clock,
  });
  return { host, table, seat, seq: snap.seq, socket };
}

function activeGame(state: GameState, card?: DevCardType): GameState {
  return {
    ...state, phase: 'main', currentPlayer: 0, turn: 1,
    players: state.players.map((p) => p.id === 0 ? {
      ...p, hand: { ...p.hand, brick: 6, wood: 6, wool: 6, wheat: 6, ore: 6 },
      devCards: card ? [{ type: card, boughtTurn: 0 }] : [],
    } : p),
  };
}

function chooseMapDestination(panel: CompanionPresentation) {
  const { kind, ids } = interactionSpots(useUI.getState().interaction)!;
  expect(ids.length).toBeGreaterThan(0);
  panel.select(kind, -1);
  expect(useUI.getState().boardFocus).toBeNull();
  panel.select(kind, ids[0]);
  expect(useUI.getState().boardFocus).toEqual({ kind, id: ids[0] });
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

  it('starts without a World and applies setup destinations only on server confirmation', async () => {
    const { session } = await import('../../src/app/session');
    const ensureGraphics = vi.fn(async () => {});
    session.ensureGraphics = ensureGraphics;
    setPlayerInterface('companion');
    await session.join('KQ7M4P');
    try {
      const { room, hooks } = roomClient();
      const { table, host, seat, seq, socket } = remoteGame();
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
      const panel = session.companion!;
      panel.presented(host.state);
      expect(table.received).toEqual([{ t: 'seen', seq }]);
      expect(useUI.getState().interaction.kind).toBe('setupSettlement');
      const initial = host.state;
      chooseMapDestination(panel);
      panel.cancelBuild();
      expect(useUI.getState().interaction.kind).toBe('setupSettlement');
      panel.confirmPlacement();
      panel.confirmPlacement();
      expect(table.received.filter((m) => m.t === 'act')).toHaveLength(1);
      expect(useUI.getState()).toMatchObject({ view: initial, busy: true });
      host.receive(socket.outbox.shift()!);
      expect(useUI.getState()).toMatchObject({ interaction: { kind: 'setupRoad' }, busy: false, boardFocus: null });
      panel.presented(host.state);
      chooseMapDestination(panel);
      panel.confirmPlacement();
      host.receive(socket.outbox.shift()!);
      expect(useUI.getState().interaction.kind).toBe('idle');
    } finally {
      session.end();
      session.leaveRoom();
      session.ensureGraphics = null;
    }
  });

  it('waits for the resumed view and sends a playable action once', async () => {
    const { table, host, seat, socket } = remoteGame((state) => ({ ...activeGame(state), phase: 'roll' }));
    const panel = new CompanionPresentation(host, seat);
    useOnline.getState().set({ link: 'open' });
    try {
      panel.presented(host.state);
      useOnline.getState().set({ resyncing: true });
      expect(panel.act({ type: 'rollDice' })).toBe('Wait for the latest table update.');
      useOnline.getState().set({ resyncing: false });
      expect(panel.act({ type: 'rollDice' })).toBeNull();
      expect(panel.act({ type: 'rollDice' })).toBe('One moment: your last move is still on its way');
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

  it('reopens a private decision after reconnecting without any new records', () => {
    const { host, seat, socket } = remoteGame((initial) => ({
      ...activeGame(initial), phase: 'discard', pendingDiscards: { 0: 1 },
    }));
    const panel = new CompanionPresentation(host, seat);
    useOnline.getState().set({ link: 'open' });
    try {
      panel.presented(host.state);
      expect(useUI.getState().modal).toBe('discard');
      socket.dropped = true;
      const move = { type: 'discard', resources: { ...emptyCards(), brick: 1 } } as const;
      expect(panel.act(move)).toBeNull();
      useUI.getState().set({ modal: null, endArmed: true }); // The dialog closes on submit.
      expect(socket.outbox).toEqual([]);
      host.onReconnect();
      panel.reconnect();
      expect(useUI.getState()).toMatchObject({ modal: 'discard', busy: false, endArmed: false });
    } finally {
      panel.dispose();
      host.dispose();
    }
  });

  it('requires the panel to commit a replacement snapshot at the same sequence', () => {
    const { host, table, seat } = remoteGame();
    const panel = new CompanionPresentation(host, seat);
    useOnline.getState().set({ link: 'open' });
    try {
      panel.presented(host.state);
      chooseMapDestination(panel);
      const snap = table.connect(seat).outbox.shift() as Snap;
      expect(snap.seq).toBe(host.lastSeq);
      host.receive(snap);
      expect(useUI.getState().boardFocus).toBeNull();
      expect(host.readyToSubmit).toBe(false);
      const { kind, ids } = interactionSpots(useUI.getState().interaction)!;
      panel.select(kind, ids[0]);
      expect(useUI.getState().boardFocus).toBeNull();
      panel.presented(host.state);
      expect(host.readyToSubmit).toBe(true);
      chooseMapDestination(panel);
    } finally {
      panel.dispose();
      host.dispose();
    }
  });

  it.each(['gb', 'snap'] as const)('drops a draft for an offer replaced during a %s resume', (recovery) => {
    const { host, table, seat, socket } = remoteGame(activeGame, 1);
    const panel = new CompanionPresentation(host, seat);
    useOnline.getState().set({ link: 'open' });
    try {
      panel.presented(host.state);
      const offer = { type: 'offerTrade', give: { ...emptyCards(), brick: 1 }, get: emptyCards(), to: [seat] } as const;
      const propose = () => table.host.submit(0, { ...offer, to: [seat] });
      expect(propose().ok).toBe(true);
      host.receive(socket.outbox.shift()!);
      panel.presented(host.state);
      const old = host.state.trade!.id;
      useUI.getState().set({ modal: 'counter' });

      socket.dropped = true;
      useOnline.getState().set({ link: 'reconnecting' });
      expect(table.host.submit(0, { type: 'cancelTrade', offer: old }).ok).toBe(true);
      expect(propose().ok).toBe(true);
      useOnline.getState().set({ link: 'open', resyncing: true });
      host.onReconnect();
      panel.reconnect();
      expect(panel.act({ type: 'respondTrade', offer: old, accept: false })).toBe('Wait for the latest table update.');
      table.resume(socket, recovery === 'gb' ? host.resumeInfo() : null);
      expect(socket.outbox[0]?.t).toBe(recovery);
      host.receive(socket.outbox.shift()!, { catchUp: true });
      panel.presented(host.state);
      useOnline.getState().set({ resyncing: false });

      expect(useUI.getState().modal).toBeNull();
      expect(host.state.trade!.id).not.toBe(old);
      expect(panel.act({ type: 'respondTrade', offer: old, accept: false })).toMatch(/offer was replaced/);
      expect(table.answers).toEqual([]);
      expect(panel.act({ type: 'respondTrade', offer: host.state.trade!.id, accept: false })).toBeNull();
      host.receive(socket.outbox.shift()!);
      expect(host.state.trade?.responses[seat]).toBe('rejected');
    } finally {
      panel.dispose();
      host.dispose();
    }
  });

  it.each(['road', 'settlement', 'city'] as const)('cancels or confirms a paid %s', (kind) => {
    const { host, table, seat, socket } = remoteGame((initial) => {
      const state = activeGame(initial);
      if (kind !== 'settlement') return state;
      for (const action of legalActions(state, 0)) {
        if (action.type !== 'buildRoad') continue;
        const next = applyAction(state, 0, action);
        if (next.ok && legalSettlements(next.state, 0).length) return next.state;
      }
      throw new Error('The fixture needs a road reaching a legal settlement');
    });
    const panel = new CompanionPresentation(host, seat);
    useOnline.getState().set({ link: 'open' });
    try {
      panel.presented(host.state);
      panel.beginBuild(kind);
      chooseMapDestination(panel);
      panel.cancelBuild();
      expect(useUI.getState()).toMatchObject({ interaction: { kind: 'idle' }, boardFocus: null });
      expect(table.received.filter((m) => m.t === 'act')).toHaveLength(0);
      panel.beginBuild(kind);
      chooseMapDestination(panel);
      panel.confirmPlacement();
      expect(useUI.getState().interaction.kind).toBe(kind);
      host.receive(socket.outbox.shift()!);
      expect(useUI.getState()).toMatchObject({ interaction: { kind: 'idle' }, busy: false, boardFocus: null });
      expect(host.state.phase).toBe('main');
    } finally {
      panel.dispose();
      host.dispose();
    }
  });

  it.each(['knight', 'roadBuilding'] as const)('opens required destinations after playing %s', (card) => {
    const { host, seat, socket } = remoteGame((state) => activeGame(state, card));
    const panel = new CompanionPresentation(host, seat);
    useOnline.getState().set({ link: 'open' });
    const receive = () => {
      host.receive(socket.outbox.shift()!);
      panel.presented(host.state);
    };
    try {
      panel.presented(host.state);
      useUI.getState().set({ modal: 'devcards' });
      expect(panel.act({ type: card === 'knight' ? 'playKnight' : 'playRoadBuilding' })).toBeNull();
      expect(useUI.getState().interaction.kind).toBe('idle');
      receive();
      expect(useUI.getState()).toMatchObject({ modal: null, interaction: { kind: card === 'knight' ? 'robber' : 'road' } });
      expect(companionCanSkipRoads(host.state, seat)).toBe(false);
      chooseMapDestination(panel);
      panel.confirmPlacement();
      receive();
      if (card === 'roadBuilding') {
        expect(useUI.getState().interaction).toMatchObject({ kind: 'road', free: true });
        expect(host.state.freeRoadsLeft).toBe(1);
        chooseMapDestination(panel);
        panel.confirmPlacement();
        receive();
        expect(host.state.freeRoadsLeft).toBe(0);
      }
      expect(useUI.getState()).toMatchObject({ interaction: { kind: 'idle' }, boardFocus: null });
    } finally {
      panel.dispose();
      host.dispose();
    }
  });

  it('allows continuing when a free road has no legal destination', () => {
    const { host, seat, socket } = remoteGame((initial) => {
      const state = activeGame(initial);
      const players = state.players.map((p) => p.id === 0 ? { ...p, roadsLeft: 0 } : p);
      return { ...state, players, phase: 'roadBuilding', freeRoadsLeft: 1, resumePhase: 'main' };
    });
    const panel = new CompanionPresentation(host, seat);
    useOnline.getState().set({ link: 'open' });
    try {
      panel.presented(host.state);
      expect(useUI.getState().interaction).toMatchObject({ kind: 'road', free: true, spots: [] });
      expect(companionCanSkipRoads(host.state, seat)).toBe(true);
      expect(panel.act({ type: 'skipFreeRoads' })).toBeNull();
      host.receive(socket.outbox.shift()!);
      expect(useUI.getState().interaction.kind).toBe('idle');
    } finally {
      panel.dispose();
      host.dispose();
    }
  });

  it('clears rejected, expired and interrupted selections without applying them locally', () => {
    const { host, table, seat, socket } = remoteGame();
    const panel = new CompanionPresentation(host, seat);
    useOnline.getState().set({ link: 'open' });
    try {
      panel.presented(host.state);
      const initial = host.state;
      chooseMapDestination(panel);
      table.refuseNext = 'stale';
      panel.confirmPlacement();
      host.receive(socket.outbox.shift()!);
      expect(useUI.getState()).toMatchObject({ view: initial, busy: false, boardFocus: null, error: 'Too late: the table had moved on' });

      chooseMapDestination(panel);
      table.refuseNext = 'stale';
      panel.confirmPlacement();
      table.clock.advance(INFLIGHT_MS);
      expect(useUI.getState()).toMatchObject({ view: initial, busy: false, boardFocus: null, error: 'The table hasn’t confirmed your move.' });

      chooseMapDestination(panel);
      panel.confirmPlacement();
      host.onReconnect();
      panel.reconnect();
      expect(useUI.getState()).toMatchObject({ view: initial, busy: false, boardFocus: null });
      host.receive(socket.outbox.shift()!); // Late rejection of the expired intent.
      host.receive(socket.outbox.shift()!); // Confirmed state from the interrupted connection.
      expect(useUI.getState().interaction.kind).toBe('setupRoad');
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
