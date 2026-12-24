import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DEFAULT_SETTINGS } from '../server/room/settings';
import { useUI } from '../src/game/store';
import { setLanguage, useLanguage, type Language } from '../src/i18n';
import type { RoomInfo } from '../src/net/protocol';
import { encodeQr, qrPath } from '../src/online/qr';
import { useOnline } from '../src/online/store';
import Harbour, { ProjectorHarbour } from '../src/ui/online/Harbour';

vi.mock('../src/game/store', async (original) => {
  const actual = await original<typeof import('../src/game/store')>();
  const useUI = Object.assign(<T,>(select: (s: ReturnType<typeof actual.useUI.getState>) => T) => select(actual.useUI.getState()), actual.useUI);
  return { ...actual, useUI };
});
vi.mock('../src/online/store', async (original) => {
  const actual = await original<typeof import('../src/online/store')>();
  const useOnline = Object.assign(<T,>(select: (s: ReturnType<typeof actual.useOnline.getState>) => T) => select(actual.useOnline.getState()), actual.useOnline);
  return { ...actual, useOnline };
});
vi.mock('../src/app/session', () => ({ session: {} }));
vi.mock('../src/app/viewMode', () => ({ resetCurrentView: vi.fn(), toggleView: vi.fn() }));
vi.mock('../src/ui/Morph', () => ({ Morph: ({ children }: { children: unknown }) => children }));

const publicOrigin = 'https://play.example.test:8443';
const room: RoomInfo = {
  code: 'KQ7M4P', phase: 'harbour', host: '0', spectators: 1, createdAt: 0,
  settings: { ...DEFAULT_SETTINGS, victoryPoints: 12, timer: 'brisk' },
  seats: [
    { seat: 0, kind: 'human', name: 'Nora', color: 'red', avatar: 4, online: true, ready: false },
    { seat: 1, kind: 'human', name: 'Leo', color: 'blue', avatar: 6, online: false, ready: true },
    { seat: 2, kind: 'bot', name: 'Sol', color: 'white', avatar: 8, difficulty: 'hard' },
    { seat: 3, kind: 'open', name: '', color: '' },
  ],
};

function displayIn(language: Language) {
  useLanguage.getInitialState().language = language;
  setLanguage(language);
}

afterEach(() => {
  useUI.setState(useUI.getInitialState(), true);
  useOnline.setState(useOnline.getInitialState(), true);
  displayIn('en');
});

describe('public projector waiting room', () => {
  it('uses the configured origin for the player invitation and QR', () => {
    const html = renderToStaticMarkup(createElement(ProjectorHarbour, { room, publicOrigin }));
    const url = 'https://play.example.test:8443/r/KQ7M4P';
    expect(html).toContain('KQ7 M4P');
    expect(html).toContain(url);
    expect(html).toContain(`d="${qrPath(encodeQr(url))}"`);
    expect(html).not.toMatch(/\/p\/|#seat=|<button|seat-actions/);
    expect(renderToStaticMarkup(createElement(ProjectorHarbour, { room }))).not.toContain('class="qr"');
  });

  it('shows localized public seat and rule information', () => {
    displayIn('es');
    const html = renderToStaticMarkup(createElement(ProjectorHarbour, { room, publicOrigin }));
    expect(html).toContain('1 jugador con conexión');
    expect(html).toContain('Nora');
    expect(html).toContain('anfitrión');
    expect(html).toContain('Sin conexión · Listo');
    expect(html).toContain('Bot · Difícil');
    expect(html).toContain('Asiento libre');
    expect(html).toContain('Puntos para ganar');
    expect(html).toContain('>12<');
    expect(html).toContain('Tiempo rápido');
    expect(html).toContain('Escaneá el código para unirte como jugador');
  });

  it('shows fresh seat status and removes the invitation as the game opens or access ends', () => {
    useUI.getState().set({ online: { code: room.code, watch: true, projector: true, freeChat: false } });
    useOnline.getState().set({ code: room.code, link: 'open', you: { seat: null, user: '', host: false, watch: true }, room });
    const harbour = () => renderToStaticMarkup(createElement(Harbour));
    expect(harbour()).toContain('Not connected · Ready');
    expect(harbour()).toContain('aria-label="Full screen"');
    useOnline.getState().set({ room: { ...room, seats: room.seats.map((seat) => seat.seat === 1 ? { ...seat, ready: false, online: true } : seat) } });
    expect(harbour()).toContain('Connected · Not ready');
    useOnline.getState().set({ room: { ...room, phase: 'playing' }, playing: true });
    expect(harbour()).toContain('Opening the board…');
    expect(harbour()).not.toContain('projector-invite');
    useOnline.getState().set({ room, link: 'reconnecting', playing: false });
    expect(harbour()).not.toContain('projector-invite');
    useOnline.getState().set({ room, link: 'closed', closedWhy: 'Projector access is unavailable.' });
    expect(harbour()).toContain('Projector access is unavailable.');
    expect(harbour()).not.toContain('projector-invite');
  });
});
