import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createGame, redactState, type GameEvent } from '../src/engine';
import { eventsFor } from '../src/engine/visibility';
import { projectorModuleLine, projectorStatus } from '../src/game/projector';
import { useUI } from '../src/game/store';
import { formatMessage, setLanguage, translateCopy, useLanguage, type Language } from '../src/i18n';
import { PlayerPanels, TopRight } from '../src/ui/Hud';
import { ProjectorBoardControls, ResetViewButton } from '../src/ui/BoardControls';
import { RollIndicator } from '../src/ui/Dice';
import { ProjectorStatus } from '../src/ui/online/Overlays';
import { FOUR } from './helpers';

// Read the stores as the mounted HUD does, so the render uses the projected state of each test.
vi.mock('../src/game/store', async (original) => {
  const actual = await original<typeof import('../src/game/store')>();
  const useUI = Object.assign(<T,>(select: (s: ReturnType<typeof actual.useUI.getState>) => T) => select(actual.useUI.getState()), actual.useUI);
  return { ...actual, useUI };
});
vi.mock('../src/app/session', () => ({ session: { avatars: [-1, -1, -1, -1] } }));
vi.mock('../src/app/viewMode', () => ({ resetCurrentView: vi.fn(), toggleView: vi.fn() }));
vi.mock('../src/ui/FlatBoard', () => ({ ViewToggle: () => null }));
vi.mock('../src/ui/Morph', () => ({ Morph: ({ children }: { children: unknown }) => children }));

const projector = { code: 'KQ7M4P', watch: true, projector: true, freeChat: false };
const game = () => createGame(FOUR, { seed: 3 }).state;

function displayIn(language: Language) {
  useLanguage.getInitialState().language = language;
  setLanguage(language);
}

afterEach(() => {
  useUI.setState(useUI.getInitialState(), true);
  displayIn('en');
});

describe('public projector HUD', () => {
  it('labels the active player, round, phase and paired turn in both languages', () => {
    const state = game();
    state.currentPlayer = 1;
    state.phase = 'setupRoad';
    state.setupRound = 2;
    const view = redactState(state, null);
    useUI.getState().set({ view, online: projector });
    const en = renderToStaticMarkup(createElement(ProjectorStatus));
    expect(en).toContain(`Active player: ${view.players[1].name}`);
    expect(en).toContain('Setup · round 2');
    expect(en).toContain('Initial route');

    displayIn('es');
    const paired = { ...view, phase: 'main' as const, turn: 8, pairedFrom: 0 };
    useUI.getState().set({ view: paired });
    const es = renderToStaticMarkup(createElement(ProjectorStatus));
    expect(es).toContain(`Jugador activo: ${view.players[1].name}`);
    expect(es).toContain('Turno 8');
    expect(es).toContain('Construcción compartida');
    expect(projectorStatus(paired, 'abandoned')).toMatchObject({ player: null, phase: 'Game abandoned' });
    expect(projectorStatus({ ...paired, phase: 'gameOver' })).toMatchObject({ player: null, phase: 'Game finished' });
  });

  it('uses the desktop panels for public counts, awards, supply and a neutral recent log', () => {
    const state = game();
    state.players[0].hand.wood = 3;
    state.players[0].devCards = [{ type: 'victoryPoint', boughtTurn: 0 }];
    state.longestRoadHolder = state.largestArmyHolder = 0;
    const view = redactState(state, null);
    useUI.getState().set({ view, online: projector, settings: { ...useUI.getState().settings, supplyCounts: false } });
    displayIn('es');
    const log = projectorModuleLine({ type: 'sea/shipBuilt', player: 0, edge: 0, free: false, setup: false }, view)!;
    useUI.getState().pushLog({ player: log.player, text: '', message: typeof log.text !== 'string' ? log.text : undefined });

    const seats = renderToStaticMarkup(createElement(PlayerPanels));
    expect(seats).toContain('4 puntos de victoria');
    expect(seats).toContain('Cartas de recurso');
    expect(seats).toContain('Cartas de desarrollo');
    expect(seats).toContain('Ruta más larga');
    expect(seats).toContain('Ejército más grande');
    expect(seats).not.toContain('you-tag');
    const props = { boardControls: createElement(ProjectorBoardControls), resetView: createElement(ResetViewButton) };
    const supply = renderToStaticMarkup(createElement(TopRight, props));
    expect(supply).toContain('en la reserva');
    expect(supply).toContain('Últimos acontecimientos');
    expect(supply).toContain(`${view.players[0].name} construyó un barco`);
    expect(supply).not.toContain('with-income');
    expect(supply).not.toContain('chat-btn');
    expect(supply).toContain('aria-label="Pantalla completa"');
    expect(supply).toContain('aria-label="Girar a la izquierda"');

    useUI.getState().set({ online: { ...projector, projector: false } });
    const watcher = renderToStaticMarkup(createElement(TopRight, props));
    expect(watcher).toContain('uncounted');
    expect(watcher).toContain('chat-btn');
    expect(watcher).not.toContain('Últimos acontecimientos');
    expect(watcher).not.toContain('aria-label="Pantalla completa"');
  });

  it('shows the authorized snapshot roll in an already-running room', () => {
    const state = game();
    state.dice = [2, 4];
    state.currentPlayer = 2;
    useUI.getState().set({ view: redactState(state, null), online: projector, diceRoll: null, me: 2 });
    displayIn('es');
    const html = renderToStaticMarkup(createElement(RollIndicator));
    expect(html).toContain(`Última tirada: ${state.players[2].name} sacó 6 (2 y 4)`);
    expect(html).not.toContain('data-mine');
  });

  it('reports public module events without displaying a hidden draw', () => {
    const view = redactState(game(), null);
    const privateDraw: GameEvent = { type: 'guilds/drew', player: 0, track: 'learning', card: 'spymaster' };
    expect(projectorModuleLine(eventsFor([privateDraw], null)[0], view)).toBeUndefined();
    const revealed = projectorModuleLine({ type: 'sea/hexRevealed', player: 0, hex: 0, terrain: 'forest', number: 4, grant: 'wood' }, view)!;
    expect(typeof revealed.text === 'string' ? translateCopy('en', revealed.text) : formatMessage('en', revealed.text)).toBe(`${view.players[0].name} revealed a tile in the fog`);
    expect(typeof revealed.text === 'string' ? translateCopy('es', revealed.text) : formatMessage('es', revealed.text)).toBe(`${view.players[0].name} descubrió un hexágono en la niebla`);
  });
});
