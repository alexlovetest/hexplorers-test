// Compare player links on a running production multiplayer server in a real Chromium browser.
// CHROME_PATH=/path/to/chrome ONLINE_URL=http://127.0.0.1:8787 node scripts/checks/companion-gpu.mjs
// Each mode opens the same kind of room from its player link. Companion also starts and reopens a game.
// Full is a positive control with its default backend and with the app’s WebGL option.

import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { chromePath } from '../lib/chrome.mjs';

const origin = new URL(process.env.ONLINE_URL ?? 'http://127.0.0.1:8787');
assert.equal(origin.protocol, 'http:', 'Use the local HTTP multiplayer pilot.');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname), 'Use a loopback server.');
const timeout = 180_000;

function instrument({ mode, identity, appOrigin }) {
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

  window.__companionGpuCheck = {
    calls,
    hooks,
    secureContext: isSecureContext,
    webgpuExposed: typeof navigator.gpu !== 'undefined',
  };
  localStorage.setItem('exploratory.language', 'en');
  if (mode === 'companion') localStorage.setItem('exploratory.playerInterface', 'companion');
  sessionStorage.setItem('exploratory.online.localGuest', JSON.stringify({ ...identity, guest: true }));
}

async function createRoom(request) {
  const guest = await request.post('/api/guest', { data: { name: 'GPU check' } });
  assert.equal(guest.status(), 201, 'The pilot should create a synthetic guest.');
  const identity = await guest.json();
  const room = await request.post('/api/rooms', {
    headers: { authorization: `Bearer ${identity.token}` },
    data: { settings: { seats: 3, botsFill: true, modules: [] } },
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
    await page.waitForTimeout(1_000);
    const game = await snapshot();
    report(`${mode} / game`, game);

    graphicsModules.clear();
    await enter();
    await page.locator(inGame).waitFor({ state: 'visible' });
    await page.waitForTimeout(1_000);
    const reopened = await snapshot();
    report(`${mode} / direct link to running game`, reopened);
    assertNoGraphics(lobby, 'Companion lobby');
    assertNoGraphics(game, 'Companion game');
    assertNoGraphics(reopened, 'Companion direct link to running game');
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
  const failures = [];
  for (const [mode, forceWebGL] of [['companion', false], ['full', false], ['full', true]]) {
    try {
      await measure(browser, mode, forceWebGL);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length) throw new AggregateError(failures, 'The browser comparison did not pass.');
} finally {
  await browser.close();
}
