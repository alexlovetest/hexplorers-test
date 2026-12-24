import { afterEach, describe, expect, it, vi } from 'vitest';
import { effectiveScale } from '../src/app/display';
import { endPresentationFullscreen, keepScreenAwake, PRESENTATION_IDLE_MS, togglePresentationFullscreen, watchPresentationActivity } from '../src/app/presentation';
import { preferenceKey } from '../src/app/presentationStorage';
import { flushSettings, sanitizeSettings, switchPresentationSettings, useUI } from '../src/game/store';
import { setLanguage, switchPresentationLanguage, useLanguage } from '../src/i18n';

afterEach(() => {
  if (switchPresentationSettings(false)) switchPresentationLanguage(false);
  flushSettings();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('projector presentation', () => {
  it('hides controls after inactivity, reveals them via pointer or keyboard, and stops listening on exit', () => {
    vi.useFakeTimers();
    const events = new EventTarget();
    const show = vi.fn();
    const stop = watchPresentationActivity(events, show);
    expect(show).toHaveBeenLastCalledWith(true);
    vi.advanceTimersByTime(PRESENTATION_IDLE_MS - 1);
    events.dispatchEvent(new Event('pointermove'));
    vi.advanceTimersByTime(1);
    expect(show).toHaveBeenLastCalledWith(true);
    vi.advanceTimersByTime(PRESENTATION_IDLE_MS - 1);
    expect(show).toHaveBeenLastCalledWith(false);
    events.dispatchEvent(new Event('keydown'));
    expect(show).toHaveBeenLastCalledWith(true);
    stop();
    show.mockClear();
    events.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(PRESENTATION_IDLE_MS);
    expect(show).not.toHaveBeenCalled();
  });

  it('uses the document root for fullscreen and cancels a request that resolves after exit', async () => {
    let resolve!: () => void;
    const root = { requestFullscreen: vi.fn(() => new Promise<void>((done) => { resolve = done; })) };
    const doc = {
      documentElement: root,
      fullscreenElement: null as typeof root | null,
      exitFullscreen: vi.fn(async () => { doc.fullscreenElement = null; }),
    };
    const browser = doc as unknown as Document;
    const entered = togglePresentationFullscreen(browser);
    doc.fullscreenElement = root;
    resolve();
    await entered;
    expect(doc.fullscreenElement).toBe(root);
    await togglePresentationFullscreen(browser);
    expect(doc.fullscreenElement).toBeNull();

    const pending = togglePresentationFullscreen(browser);
    endPresentationFullscreen(browser);
    doc.fullscreenElement = root;
    resolve();
    await pending;
    expect(doc.fullscreenElement).toBeNull();
    expect(root.requestFullscreen).toHaveBeenCalledTimes(2);
  });

  it('keeps preferences separate and fits a 150% interface on a 1080p display', () => {
    const entries = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => entries.get(k) ?? null, setItem: (k: string, v: string) => entries.set(k, v) });
    const player = { ...useUI.getState().settings, uiScale: 1.12, quality: 'medium' as const, sound: 0.8 };
    useUI.getState().set({ settings: player, muted: false });
    setLanguage('es');
    expect(switchPresentationSettings(true)).toBe(true);
    switchPresentationLanguage(true);
    useUI.getState().set({ settings: { ...useUI.getState().settings, uiScale: 1.5, quality: 'low', sound: 0.2 }, muted: true });
    setLanguage('en');
    expect(preferenceKey('view')).toBe('exploratory.projector.view');
    expect(effectiveScale(1.5, 1920, 1080)).toBe(1.5);
    expect(effectiveScale(1.5, 1440, 900)).toBe(1.2);
    expect(effectiveScale(1.25, 800, 600)).toBe(1);
    expect(sanitizeSettings({ uiScale: 1.5 }, true).uiScale).toBe(1.5);
    expect(sanitizeSettings({ uiScale: 1.4 }, true).uiScale).toBe(1);

    expect(switchPresentationSettings(false)).toBe(true);
    switchPresentationLanguage(false);
    expect(useUI.getState()).toMatchObject({ settings: player, muted: false });
    expect(useLanguage.getState().language).toBe('es');
    expect(preferenceKey('view')).toBe('exploratory.view');
    expect(entries.get('exploratory.language')).toBe('es');
    expect(entries.get('exploratory.projector.language')).toBe('en');
    expect(JSON.parse(entries.get('exploratory.settings')!)).toMatchObject({ uiScale: 1.12, quality: 'medium', sound: 0.8 });
    expect(JSON.parse(entries.get('exploratory.projector.settings')!)).toMatchObject({ uiScale: 1.5, quality: 'low', sound: 0.2 });
    expect(entries.get('exploratory.muted')).toBe('0');
    expect(entries.get('exploratory.projector.muted')).toBe('1');
  });
});

class FakeLock extends EventTarget {
  released = false;
  release = vi.fn(async () => {
    this.released = true;
    this.dispatchEvent(new Event('release'));
  });
}

function wakeDocument() {
  return Object.assign(new EventTarget(), { visibilityState: 'visible' });
}

describe('projector screen wake lock', () => {
  it('releases when hidden and renews on returning, with no lock left after quitting', async () => {
    const doc = wakeDocument();
    const first = new FakeLock(), next = new FakeLock();
    const wake = { request: vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(next) };
    const stop = keepScreenAwake(doc as unknown as Document, wake)!;
    await Promise.resolve();
    expect(wake.request).toHaveBeenCalledTimes(1);
    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(first.release).toHaveBeenCalledTimes(1);
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    expect(wake.request).toHaveBeenCalledTimes(2);
    stop();
    expect(next.release).toHaveBeenCalledTimes(1);
  });

  it('releases a late grant and tolerates missing support or a refusal', async () => {
    const doc = wakeDocument();
    const browser = doc as unknown as Document;
    expect(keepScreenAwake(browser)).toBeUndefined();
    let resolve!: (lock: FakeLock) => void;
    const wake = { request: vi.fn(() => new Promise<FakeLock>((done) => { resolve = done; })) };
    const stop = keepScreenAwake(browser, wake as unknown as WakeLock)!;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(wake.request).toHaveBeenCalledTimes(1);
    stop();
    const lock = new FakeLock();
    resolve(lock);
    await Promise.resolve();
    expect(lock.release).toHaveBeenCalledTimes(1);
    const denied = { request: vi.fn().mockRejectedValue(new Error('Permission denied')) };
    const stopDenied = keepScreenAwake(browser, denied)!;
    await Promise.resolve();
    stopDenied();
    expect(denied.request).toHaveBeenCalledWith('screen');
  });
});
