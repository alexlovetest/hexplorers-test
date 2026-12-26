// Compare player links on a running production multiplayer server in a real Chromium browser.
// CHROME_PATH=/path/to/chrome ONLINE_URL=http://127.0.0.1:8787 node scripts/checks/companion-gpu.mjs
// Pass --session for the mixed game and reconnection, or --perf for timing and renderer suspension.
// Full is a positive control with its default backend and with the app’s WebGL option.

import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { chromePath } from '../lib/chrome.mjs';

const origin = new URL(process.env.ONLINE_URL ?? 'http://127.0.0.1:8787');
assert.equal(origin.protocol, 'http:', 'Use the local HTTP multiplayer pilot.');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname), 'Use a loopback server.');
const timeout = 180_000;

function instrument({ mode, identity, appOrigin, language = 'en' }) {
  if (location.origin !== appOrigin) return;
  const calls = {};
  const hooks = {};
  const graphics = new Set(['webgl', 'webgl2', 'experimental-webgl', 'experimental-webgl2', 'webgpu']);
  const count = (name) => { calls[name] = (calls[name] ?? 0) + 1; };

  function watch(prototype, key, label, name = () => label) {
    const descriptor = prototype && Object.getOwnPropertyDescriptor(prototype, key);
    if (typeof descriptor?.value !== 'function') {
      hooks[label] = false;
      return;
    }
    const original = descriptor.value;
    function observed(...args) {
      const what = name(args);
      if (what) count(what);
      return Reflect.apply(original, this, args);
    }
    Object.defineProperty(prototype, key, { ...descriptor, value: observed });
    hooks[label] = true;
  }

  for (const type of ['HTMLCanvasElement', 'OffscreenCanvas']) {
    watch(globalThis[type]?.prototype, 'getContext', `${type}.getContext`, ([kind]) =>
      graphics.has(kind) ? `${type}.getContext:${kind}` : null,
    );
  }
  watch(globalThis.GPU?.prototype, 'requestAdapter', 'GPU.requestAdapter');
  watch(globalThis.GPUAdapter?.prototype, 'requestDevice', 'GPUAdapter.requestDevice');
  watch(globalThis.GPUCanvasContext?.prototype, 'configure', 'GPUCanvasContext.configure');

  const draws = { frames: 0, lastFrame: null };
  const raf = window.requestAnimationFrame.bind(window);
  let frame = null;
  window.requestAnimationFrame = (callback) => raf((time) => {
    frame = time;
    callback(time);
  });
  for (const key of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    const proto = globalThis.WebGL2RenderingContext?.prototype;
    const original = proto?.[key];
    if (!original) continue;
    Object.defineProperty(proto, key, { configurable: true, writable: true, value(...args) {
      if (frame !== null && draws.lastFrame !== frame) {
        draws.lastFrame = frame;
        draws.frames++;
      }
      return Reflect.apply(original, this, args);
    } });
  }

  window.__companionGpuCheck = {
    calls,
    hooks,
    draws,
    secureContext: isSecureContext,
    webgpuExposed: typeof navigator.gpu !== 'undefined',
  };
  localStorage.setItem('exploratory.language', language);
  if (mode === 'companion') localStorage.setItem('exploratory.playerInterface', 'companion');
  if (identity) sessionStorage.setItem('exploratory.online.localGuest', JSON.stringify({ ...identity, guest: true }));
}

async function createGuest(request, name) {
  const guest = await request.post('/api/guest', { data: { name } });
  assert.equal(guest.status(), 201, 'The pilot should create a synthetic guest.');
  return guest.json();
}

async function createRoom(request, settings = {}, name = 'GPU check') {
  const identity = await createGuest(request, name);
  const room = await request.post('/api/rooms', {
    headers: { authorization: `Bearer ${identity.token}` },
    data: { settings: { seats: 3, layout: 'random', botsFill: true, modules: [], ...settings } },
  });
  assert.equal(room.status(), 201, 'The pilot should create a base-game room.');
  const { code } = await room.json();
  return { code, identity };
}

function report(label, result) {
  console.log(`${label} ${JSON.stringify(result)}`);
}

function assertNoGraphics(result, phase) {
  assert.ok(result.secureContext, `The browser must expose secure-context APIs in ${phase}.`);
  for (const hook of ['HTMLCanvasElement.getContext', 'OffscreenCanvas.getContext']) {
    assert.ok(result.hooks[hook], `${hook} missing in ${phase}.`);
  }
  if (result.webgpuExposed) {
    for (const hook of ['GPU.requestAdapter', 'GPUAdapter.requestDevice', 'GPUCanvasContext.configure']) {
      assert.ok(result.hooks[hook], `${hook} missing in ${phase}.`);
    }
  }
  assert.deepEqual(result.calls, {}, `Graphics requested in ${phase}.`);
  assert.deepEqual(result.graphicsModules, [], `Graphics modules loaded in ${phase}.`);
  assert.equal(result.draws.frames, 0, `3D frames drawn in ${phase}.`);
}

async function placeSetup(page) {
  const map = page.locator('.companion-map[open]');
  const heading = map.getByRole('heading');
  const confirm = map.getByRole('button', { name: 'Confirm placement' });
  const svgTarget = map.locator('[data-map-target]').first();
  const firstHouse = heading.getByText('Place your first house', { exact: true });
  await firstHouse.waitFor();
  assert.equal(await firstHouse.evaluate((el) => el === document.activeElement), true, 'The map must focus its step when it opens.');
  await map.getByRole('status').getByText('Choose a marked destination.').waitFor({ timeout: 15_000 });

  const zoomIn = map.getByRole('button', { name: 'Zoom in' });
  const zoomOut = map.getByRole('button', { name: 'Zoom out' });
  await zoomIn.tap();
  assert.equal(await zoomOut.isEnabled(), true);
  await map.getByRole('button', { name: 'Fit map' }).tap();
  assert.equal(await zoomOut.isDisabled(), true);

  const viewport = await map.locator('.companion-map-viewport').boundingBox();
  assert.ok(viewport, 'The map needs a viewport for pinch gestures.');
  const touch = await page.context().newCDPSession(page);
  try {
    const centre = { x: viewport.x + viewport.width / 2, y: viewport.y + viewport.height / 2 };
    const points = (spread) => [{ x: centre.x - spread, y: centre.y, id: 1 }, { x: centre.x + spread, y: centre.y, id: 2 }];
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(28) });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(64) });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert.equal(await zoomOut.isEnabled(), true, 'Pinching must zoom the map.');
    assert.equal(await confirm.isDisabled(), true, 'Pinching must not select a destination.');
    await map.getByRole('button', { name: 'Fit map' }).tap();
  } finally {
    await touch.detach();
  }

  await svgTarget.waitFor();
  const hit = await svgTarget.boundingBox();
  assert.ok(hit, 'The shared SVG should draw a touch target.');
  const x = hit.x + hit.width / 2;
  const y = hit.y + hit.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 25, y, { steps: 3 });
  await page.mouse.move(x, y, { steps: 3 });
  await page.mouse.up();
  assert.equal(await confirm.isDisabled(), true, 'A drag must not select a destination.');

  const intersection = Number(await svgTarget.getAttribute('data-map-target')) + 1;
  const pressed = map.locator('button[aria-pressed="true"]');
  const choice = map.getByRole('button', { name: new RegExp(`^Intersection ${intersection} ·`) });
  await svgTarget.tap();
  await choice.and(pressed).waitFor({ state: 'attached', timeout: 10_000 });
  assert.equal(await firstHouse.isVisible(), true, 'Selecting a destination must not submit the move.');
  await confirm.tap();

  const placeRoad = async () => {
    await heading.getByText('Place a road next to your new house').waitFor();
    const edge = map.getByRole('button', { name: /^Edge \d+ ·/ }).first();
    await edge.press('Enter');
    await edge.and(pressed).waitFor({ state: 'attached', timeout: 10_000 });
    await confirm.press('Enter');
  };
  await placeRoad();

  // In snake order the last seat may owe its second house immediately after the first road.
  await page.waitForFunction(() => !document.querySelector('.companion-map[open]') ||
    document.querySelector('.companion-map[open] h2')?.textContent?.startsWith('Place your second house'));
  if (await map.isVisible()) {
    await map.getByRole('button', { name: /^Intersection \d+ ·/ }).first().press('Enter');
    await confirm.press('Enter');
    await placeRoad();
  }
  await map.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.classList.contains('companion-turn'));
}

async function checkFullFlatMap(page) {
  await page.goto('/?autostart&webgl&q=low&syncbuilds&layout=beginner');
  const toggle = page.locator('.view-toggle:visible').first();
  await toggle.waitFor({ timeout: 60_000 });
  await page.keyboard.press('Space');
  // The camera owns the view until the island rises. The control ignores clicks until then.
  await page.waitForFunction(() => {
    const control = document.querySelector('.view-toggle');
    if (control?.getAttribute('aria-pressed') === 'true') return true;
    control?.click();
    return false;
  }, null, { polling: 500, timeout: 45_000 });
  await page.locator('.flat-board.shown .flat-tile').first().waitFor({ timeout: 15_000 });
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  await toggle.click();
  await page.locator('.flat-board').waitFor({ state: 'hidden', timeout: 15_000 });
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
}

async function measure(browser, mode, forceWebGL = false) {
  const label = forceWebGL ? 'full (WebGL)' : mode;
  const context = await browser.newContext({
    baseURL: origin.href,
    extraHTTPHeaders: { origin: origin.origin },
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  try {
    const { code, identity } = await createRoom(context.request);
    await context.addInitScript(instrument, { mode, identity, appOrigin: origin.origin });
    const page = await context.newPage();
    page.setDefaultTimeout(timeout);
    const graphicsModules = new Set();
    const errors = new Set();
    page.on('pageerror', (error) => errors.add(error.message));
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (/\/(?:three-|three_webgpu[.-]|World-)[^/]+\.js$/.test(url.pathname)) graphicsModules.add(url.pathname);
    });
    const snapshot = async () => ({
      ...await page.evaluate(() => window.__companionGpuCheck),
      graphicsModules: [...graphicsModules],
    });
    const enter = async () => {
      const response = await page.goto(`/r/${code}?q=low${forceWebGL ? '&webgl' : ''}`);
      assert.ok(response?.ok(), 'The direct player link should load.');
    };

    await enter();
    await page.locator('.harbour .seat-card.mine').waitFor({ state: 'visible' });
    const lobby = await snapshot();
    report(`${label} / lobby`, lobby);

    // Full initializes its renderer before showing the lobby, so this is the positive control.
    if (mode === 'full') {
      if (errors.size) report(`${label} / browser errors`, [...errors]);
      if (forceWebGL) {
        assert.ok(lobby.calls['HTMLCanvasElement.getContext:webgl2'] > 0, 'The WebGL control must request a WebGL2 context.');
        assert.deepEqual([...errors], [], 'Browser errors in the WebGL control.');
        try {
          await checkFullFlatMap(page);
        } catch (error) {
          const screen = (await page.locator('body').innerText({ timeout: 3000 })).slice(0, 400);
          report(`${label} / game`, { errors: [...errors], screen });
          throw error;
        }
        report(`${label} / 3D, 2D, 3D`, await snapshot());
        assert.deepEqual([...errors], [], 'Browser errors while switching the Full map.');
      } else {
        assert.ok(Object.keys(lobby.calls).some((name) => name.includes('.getContext:')), 'The Full control must request a graphics context.');
        if (lobby.webgpuExposed) {
          assert.ok(lobby.calls['GPU.requestAdapter'] > 0, 'The Full control must request a WebGPU adapter when exposed.');
        }
      }
      return;
    }

    await page.getByRole('button', { name: 'Set sail', exact: true }).click();
    const inGame = '.companion-panel .hand-chips';
    await page.locator(inGame).waitFor({ state: 'visible' });
    const setupMap = page.locator('.companion-map[open] [data-map-target]').first();
    await setupMap.waitFor();
    const game = await snapshot();
    report(`${mode} / game`, game);

    graphicsModules.clear();
    await enter();
    await page.locator(inGame).waitFor({ state: 'visible' });
    await setupMap.waitFor();
    const reopened = await snapshot();
    report(`${mode} / direct link to running game`, reopened);
    assertNoGraphics(lobby, 'Companion lobby');
    assertNoGraphics(game, 'Companion game');
    assertNoGraphics(reopened, 'Companion direct link to running game');
    await placeSetup(page);
    const usedMap = await snapshot();
    report(`${mode} / map used`, usedMap);
    assertNoGraphics(usedMap, 'Companion after selecting and placing on the map');
    assert.deepEqual([...errors], [], 'Browser errors in Companion.');
  } finally {
    await context.close();
  }
}

const browserEnv = { ...process.env };
if (process.platform === 'linux') {
  // SwiftShader uses the headless surface even when the runner has a Wayland or X11 display.
  delete browserEnv.WAYLAND_DISPLAY;
  delete browserEnv.DISPLAY;
}

const browser = await chromium.launch({
  env: browserEnv,
  executablePath: chromePath(),
  headless: true,
  args: [
    '--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=swiftshader',
    ...(process.platform === 'linux' ? ['--ozone-platform=headless'] : []),
  ],
});
try {
  console.log(`Chromium ${browser.version()}`);
  if (process.argv.includes('--session') || process.argv.includes('--perf')) {
    const { checkCompanionSession, compareStarts } = await import('./companion-session.mjs');
    const options = { browser, origin, createGuest, createRoom, instrument, assertNoGraphics };
    if (process.argv.includes('--perf')) await compareStarts(options);
    if (process.argv.includes('--session')) await checkCompanionSession(options);
  } else {
    const failures = [];
    for (const [mode, forceWebGL] of [['companion', false], ['full', false], ['full', true]]) {
      try {
        await measure(browser, mode, forceWebGL);
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) throw new AggregateError(failures, 'The browser comparison did not pass.');
  }
} finally {
  await browser.close();
}
