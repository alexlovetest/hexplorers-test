import { afterEach, describe, expect, it, vi } from 'vitest';
import { legalActions } from '../src/engine';
import { LocalHost } from '../src/game/host';
import { CARD_NAMES, DEV_NAMES } from '../src/game/names';
import { useUI } from '../src/game/store';
import { copyLabel, detectLanguage, formatMessage, initialLanguage, LANGUAGE_STORAGE_KEY, message, setLanguage, translateCopy, useLanguage } from '../src/i18n';
import { english, spanish, type MessageKey } from '../src/i18n/messages';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

const initial = useLanguage.getState();
afterEach(() => {
  vi.unstubAllGlobals();
  useLanguage.setState(initial, true);
});

describe('Spanish and English presentation catalogs', () => {
  it('keeps keys, plural forms and placeholder names in sync', () => {
    const keys = Object.keys(english) as MessageKey[];
    const slots = (entry: string) => [...entry.matchAll(/\{(\w+)\}/g)].map(([, name]) => name).sort();
    expect(Object.keys(spanish).sort()).toEqual(keys.sort());
    for (const key of keys) {
      const en = english[key];
      const es = spanish[key];
      if (typeof en === 'string') {
        expect(typeof es, key).toBe('string');
        expect(slots(es as string), key).toEqual(slots(en));
      } else {
        expect(typeof es, key).toBe('object');
        for (const variant of ['one', 'other'] as const) {
          expect(slots((es as typeof en)[variant]), key).toEqual(slots(en[variant]));
        }
      }
    }
    expect(translateCopy('es', CARD_NAMES.wood)).toBe('Madera');
    expect(translateCopy('es', DEV_NAMES.roadBuilding)).toBe('Cuadrilla de caminos');
    expect(translateCopy('es', 'Untranslated expansion copy')).toBe('Untranslated expansion copy');
  });

  it('formats interpolation and plural forms in the selected language', () => {
    expect(formatMessage('es', message('discard', { count: 1 }))).toBe('Descartá 1 carta');
    expect(formatMessage('es', message('discard', { count: 0 }))).toBe('Descartá 0 cartas');
    expect(formatMessage('en', message('discard', { count: 2 }))).toBe('Discard 2 cards');
    const played = message('playedDev', { player: 'Wood', card: copyLabel(DEV_NAMES.knight) });
    expect(formatMessage('en', played)).toBe('Wood played Knight');
    expect(formatMessage('es', played)).toBe('Wood jugó Caballero');
  });

  it('localizes multiplayer invitations without rewriting codes or player names', () => {
    const invite = message('shareRoom', { code: 'ABC DEF' });
    expect(formatMessage('en', invite)).toBe('Join my Hexplorers room: ABC DEF');
    expect(formatMessage('es', invite)).toBe('Sumate a mi sala de Hexplorers: ABC DEF');
    expect(formatMessage('es', message('hostVoyage', { name: 'Red' }))).toBe('Partida de Red');
    expect(formatMessage('es', message('watcherCount', { count: 2 }))).toBe('2 espectadores');
    expect(translateCopy('es', 'Join with a code')).toBe('Unirse con un código');
  });

  it('detects the first supported browser language and falls back to English', () => {
    expect(detectLanguage(['fr-FR', 'es-AR', 'en-GB'])).toBe('es');
    expect(detectLanguage(['en-US', 'es-MX'])).toBe('en');
    expect(detectLanguage(['it-IT'])).toBe('en');
    const storage = memoryStorage();
    storage.setItem(LANGUAGE_STORAGE_KEY, 'invalid');
    expect(initialLanguage(['es-ES'], storage)).toBe('es');
    storage.setItem(LANGUAGE_STORAGE_KEY, 'en');
    expect(initialLanguage(['es-ES'], storage)).toBe('en');
  });

  it('updates subscribers and document lang immediately, even with storage disabled', () => {
    const root = { lang: 'en' };
    const storage = memoryStorage();
    vi.stubGlobal('document', { documentElement: root });
    vi.stubGlobal('localStorage', storage);
    setLanguage('en');
    const changes: string[] = [];
    const unsubscribe = useLanguage.subscribe(({ language }) => changes.push(translateCopy(language, 'Settings')));
    try {
      setLanguage('es');
      expect(changes).toEqual(['Ajustes']);
      expect(root.lang).toBe('es');
      expect(initialLanguage(['en-US'], storage)).toBe('es');
      vi.stubGlobal('localStorage', { setItem: () => { throw new Error('Storage unavailable'); } });
      setLanguage('en');
      expect(changes).toEqual(['Ajustes', 'Settings']);
      expect(root.lang).toBe('en');
    } finally {
      unsubscribe();
    }
  });

  it('changes a displayed game message without changing the game, history, modal or save', () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    const save = JSON.stringify({ synthetic: true });
    storage.setItem('exploratory.save.v1', save);
    const host = new LocalHost([
      { name: 'Ada', color: 'red', isBot: false },
      { name: 'Bea', color: 'blue', isBot: false },
      { name: 'Cora', color: 'white', isBot: false },
    ], { seed: 33, playerCount: 3 });
    const applyNext = () => {
      const actor = host.state.currentPlayer;
      const action = legalActions(host.state, actor)[0];
      expect(host.submit(actor, action).ok).toBe(true);
    };
    applyNext();
    const snapshot = useUI.getState();
    const state = host.state;
    const history = [...host.history];
    const hint = message('discard', { count: 3 });
    useUI.getState().set({ view: state, screen: 'game', modal: 'settings', hint });
    const uiBefore = useUI.getState();
    try {
      setLanguage('en');
      expect(formatMessage(useLanguage.getState().language, hint)).toBe('Discard 3 cards');
      setLanguage('es');
      expect(formatMessage(useLanguage.getState().language, hint)).toBe('Descartá 3 cartas');
      expect(useUI.getState()).toBe(uiBefore);
      expect(host.state).toBe(state);
      expect(host.history).toEqual(history);
      expect(storage.getItem('exploratory.save.v1')).toBe(save);
      applyNext();
      expect(host.history).toHaveLength(history.length + 1);
    } finally {
      host.dispose();
      useUI.setState(snapshot, true);
    }
  });
});
