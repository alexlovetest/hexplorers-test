// Called by companion-gpu.mjs --session against the production loopback pilot.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'vite';

async function until(read, label, timeout = 60_000) {
  const end = Date.now() + timeout;
  do {
    const result = await read();
    if (result) return result;
    await delay(60);
  } while (Date.now() < end);
  throw new Error('Timed out waiting for ' + label);
}

async function instrumentSocket(page, { applyPatch }) {
  const peer = { welcomes: [], seen: -1, acts: [], nacks: [], seq: -1, resumes: [] };
  let offline = false;
  let active;
  let interruption;
  peer.cut = () => {
    offline = true;
    active.close({ code: 4000, reason: 'test interruption' });
  };
  peer.resume = (snapshot = false) => {
    peer.forceSnapshot = snapshot;
    offline = false;
  };
  peer.interrupt = (type, deliver) => { interruption = { type, deliver }; };
  peer.act = (a) => {
    const n = ++peer.n;
    peer.server.send(JSON.stringify({ t: 'act', at: peer.seq, n, a }));
    return until(() => {
      assert.ok(!peer.nacks.some((m) => m.n === n), a.type + ' rejected by the server');
      return peer.ack >= n;
    }, a.type + ' confirmed');
  };
  await page.routeWebSocket(/\/api\/rooms\/[^/]+\/ws$/, (socket) => {
    if (offline) {
      socket.close({ code: 4000, reason: 'test offline' });
      return;
    }
    active = socket;
    const server = socket.connectToServer();
    peer.server = server;
    let recovering = false;
    let hideAck;
    const apply = (record) => {
      peer.view = applyPatch(peer.view, record.p);
      peer.seq = record.seq;
      peer.stateAt = performance.now();
      peer.ack = Math.max(peer.ack, record.ackN ?? 0);
    };
    socket.onMessage((raw) => {
      const m = JSON.parse(raw);
      if (m.t === 'hello') {
        if (peer.forceSnapshot) {
          delete m.last;
          delete m.hash;
          peer.forceSnapshot = false;
        }
        peer.resumeFrom = m.last;
        recovering = peer.welcomes.length > 0;
        server.send(JSON.stringify(m));
        return;
      }
      if (m.t === 'seen') peer.seen = Math.max(peer.seen, m.seq);
      if (m.t === 'act') {
        peer.acts.push(m);
        peer.n = Math.max(peer.n, m.n);
        if (interruption?.type === m.a.type) {
          const { deliver } = interruption;
          interruption = undefined;
          if (!deliver) return peer.cut();
          hideAck = m.n;
        }
      }
      server.send(raw);
    });
    server.onMessage((raw) => {
      const m = JSON.parse(raw);
      if (hideAck !== undefined && (m.t === 'g' || m.t === 'nack') && (m.ackN ?? m.n) === hideAck) {
        assert.equal(m.t, 'g');
        hideAck = undefined;
        peer.cut();
        return;
      }
      if (m.t === 'welcome') {
        peer.welcomes.push(m.you);
        peer.you = m.you;
        peer.ack = m.you.ackN ?? 0;
        if (!recovering) peer.n = peer.ack;
      } else if (m.t === 'snap') {
        peer.view = m.view;
        peer.seq = m.seq;
        peer.stateAt = performance.now();
        if (recovering) peer.resumes.push('snap');
      } else if (m.t === 'g') {
        apply(m);
      } else if (m.t === 'gb') {
        for (const record of m.list) apply(record);
        if (recovering) peer.resumes.push('gb');
      } else if (m.t === 'nack') {
        peer.nacks.push(m);
      } else if (m.t === 'room') {
        peer.room = m.room;
        if (recovering) peer.resumes.push('room');
        recovering = false;
      }
      socket.send(raw);
    });
  });
  return peer;
}

const hand = (page) => page.locator('.companion-panel .hand-chips');
const map = (page) => page.locator('.companion-map[open]');
const ready = (page) => map(page).getByText('Choose a marked destination.', { exact: true });
const confirm = (page) => map(page).getByRole('button', { name: 'Confirm placement' });
const actions = (page) => page.locator('.companion-actions');
const round = (value) => Math.round(value);
const mobile = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const desktop = { viewport: { width: 840, height: 620 } };

async function sample(page, control) {
  await control.waitFor();
  const navigation = await page.evaluate(() => {
    const entries = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')];
    return {
      ms: performance.now(),
      bytes: entries.reduce((total, e) => total + e.transferSize, 0),
      jsBytes: entries.filter((e) => new URL(e.name).pathname.endsWith('.js')).reduce((total, e) => total + e.transferSize, 0),
    };
  });
  const cdp = await page.context().newCDPSession(page);
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  await cdp.detach();
  return { ms: round(navigation.ms), bytes: navigation.bytes, jsBytes: navigation.jsBytes, jsHeapMiB: +(usedSize / 2 ** 20).toFixed(1) };
}

async function renderSample(page) {
  const frames = () => page.evaluate(() => window.__companionGpuCheck.draws.frames);
  const start = await frames();
  const before = performance.now();
  await delay(2_000);
  const drawn = await frames() - start;
  return { frames: drawn, ms: round(performance.now() - before) };
}

export async function compareStarts({ browser, origin, createRoom, instrument, assertNoGraphics }) {
  const request = await browser.newContext({ baseURL: origin.href, extraHTTPHeaders: { origin: origin.origin } });
  try {
    const { code, identity } = await createRoom(request.request, {}, 'Start check');
    for (const mode of ['companion', 'full']) {
      const context = await browser.newContext({ ...mobile, baseURL: origin.href, reducedMotion: 'reduce', serviceWorkers: 'block' });
      try {
        await context.addInitScript(instrument, { mode, identity, appOrigin: origin.origin, language: mode === 'companion' ? 'es' : 'en' });
        const page = await context.newPage();
        page.setDefaultTimeout(90_000);
        const graphicsModules = new Set();
        page.on('request', (r) => {
          const { pathname } = new URL(r.url());
          if (/\/(?:three-|three_webgpu[.-]|World-)[^/]+\.js$/.test(pathname)) graphicsModules.add(pathname);
        });
        await page.goto('/r/' + code + '?webgl&q=low');
        const lobbyControl = page.locator('.player-interface button').first();
        const cold = await sample(page, lobbyControl);
        await page.reload();
        const warm = await sample(page, lobbyControl);
        const frames = await renderSample(page);
        const gpu = { ...await page.evaluate(() => window.__companionGpuCheck), graphicsModules: [...graphicsModules] };
        if (mode === 'companion') assertNoGraphics(gpu, 'Companion measured lobby');
        else assert.ok(gpu.calls['HTMLCanvasElement.getContext:webgl2'] > 0);
        console.log('Start ' + mode, JSON.stringify({ cold, warm, frames }));
        if (mode === 'full') {
          assert.ok(frames.frames > 0, 'Full must submit frames before Companion.');
          await page.locator('.player-interface').getByRole('button', { name: 'Companion' }).click();
          await page.getByRole('button', { name: 'Set sail', exact: true }).click();
          const suspended = await sample(page, hand(page));
          const idle = await renderSample(page);
          assert.equal(idle.frames, 0, 'The pre-existing renderer must rest during Companion.');
          assert.deepEqual(await page.evaluate(() => window.__companionGpuCheck.calls), gpu.calls);
          // A required placement can make the panel inert; finish it before leaving the table.
          for (let placement = 0; placement < 4 && await map(page).isVisible(); placement++) {
            await ready(page).waitFor();
            const target = map(page).getByRole('button', { name: /^(Intersection|Edge) \d+ ·/ }).first();
            await target.tap();
            await confirm(page).tap();
            await until(() => confirm(page).isDisabled(), 'the selected placement cleared');
          }
          await page.getByRole('button', { name: 'Leave', exact: true }).click();
          await page.getByRole('button', { name: 'Leave the table', exact: true }).click();
          await page.getByRole('button', { name: /Multiplayer/ }).first().waitFor();
          const resumed = await renderSample(page);
          assert.ok(resumed.frames > 0, 'The title should draw again after leaving Companion.');
          console.log('Retained renderer', JSON.stringify({ suspended, idle, resumed }));
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await request.close();
  }
}

export async function checkCompanionSession(options) {
  const { browser, origin, createGuest, createRoom, instrument, assertNoGraphics } = options;
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  const contexts = [];
  try {
    // Drive the tail of the game with the existing bot decisions, using each browser's filtered view.
    const wire = await vite.ssrLoadModule('/src/engine/wire.ts');
    const ai = await vite.ssrLoadModule('/src/engine/ai/index.ts');
    const { emptyCards } = await vite.ssrLoadModule('/src/engine/constants.ts');
    const newPage = async (mode, size, identity) => {
      const context = await browser.newContext({ ...size, baseURL: origin.href, reducedMotion: 'reduce', serviceWorkers: 'block', extraHTTPHeaders: { origin: origin.origin } });
      contexts.push(context);
      await context.addInitScript(instrument, { mode, identity, appOrigin: origin.origin });
      const page = await context.newPage();
      page.setDefaultTimeout(90_000);
      const errors = [];
      const graphicsModules = new Set();
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('request', (r) => {
        const { pathname } = new URL(r.url());
        if (/\/(?:three-|three_webgpu[.-]|World-)[^/]+\.js$/.test(pathname)) graphicsModules.add(pathname);
      });
      const gpu = async () => ({ ...await page.evaluate(() => window.__companionGpuCheck), graphicsModules: [...graphicsModules] });
      return { page, peer: await instrumentSocket(page, wire), errors, gpu };
    };
    const api = await browser.newContext({ baseURL: origin.href, extraHTTPHeaders: { origin: origin.origin } });
    contexts.push(api);
    const { code, identity } = await createRoom(api.request, { victoryPoints: 3, timer: 'off' }, 'Companion check');
    const second = await createGuest(api.request, 'Full check');
    const comp = await newPage('companion', mobile, identity);
    const full = await newPage('full', desktop, second);
    const projector = await newPage('full', desktop);
    await comp.page.goto('/r/' + code);
    await comp.page.locator('.seat-card.mine').waitFor();
    await full.page.goto('/r/' + code + '?webgl&q=low&syncbuilds');
    await full.page.getByRole('button', { name: 'Take a seat', exact: true }).click();
    await full.page.getByRole('button', { name: 'I’m ready', exact: true }).click();
    console.log('Both players seated');
    await projector.page.goto('/p/' + code + '?webgl&q=low&syncbuilds');
    try {
      await projector.page.locator('.projector-harbour').waitFor();
    } catch (error) {
      console.log('Projector startup', JSON.stringify({ errors: projector.errors, screen: (await projector.page.locator('body').innerText()).slice(0, 500) }));
      throw error;
    }
    console.log('Projector joined');
    await comp.page.getByRole('button', { name: 'Set sail', exact: true }).click();
    await hand(comp.page).waitFor();
    await projector.page.locator('.projector-status').waitFor();
    const { peer, page } = comp;
    const seat = peer.room.seats.find((s) => s.user === peer.you.user).seat;
    const fullSeat = full.peer.room.seats.find((s) => s.kind === 'human' && s.seat !== seat).seat;
    const original = peer.you;
    const setup = (p) => p.view?.phase.startsWith('setup');
    const viewers = [comp, full];
    const decision = (client) => wire.inflateView(client.peer.view, client === comp ? seat : fullSeat);
    for (const client of viewers) client.memory = ai.createBotMemory({ waitForHumans: true, trade: false });
    const botMove = async (client) => {
      const id = client === comp ? seat : fullSeat;
      const action = ai.botDecide(decision(client), id, client.memory, 'normal');
      if (!action) return false;
      await client.peer.act(action);
      return true;
    };

    const reconnect = async (expected, snapshot = false) => {
      const from = peer.resumes.length;
      peer.resume(snapshot);
      await until(() => peer.resumes.slice(from).includes('room'), 'resume room update');
      assert.deepEqual(peer.resumes.slice(from), expected);
      assert.equal(peer.you.user, original.user);
      assert.equal(peer.you.seat, seat);
      assert.ok(peer.resumeFrom !== undefined || snapshot);
    };

    // On Companion's first placement, lose only the server confirmation.
    await until(async () => {
      if (peer.view?.currentPlayer === seat) return true;
      if (setup(full.peer) && full.peer.view.currentPlayer === fullSeat) await botMove(full);
      return false;
    }, 'Companion setup');
    await ready(page).waitFor();
    const mapOpenMs = round(performance.now() - peer.stateAt);
    const spot = map(page).getByRole('button', { name: /^Intersection \d+ ·/ }).first();
    await spot.tap();
    const beforeSetup = peer.acts.length;
    peer.interrupt('placeSetupSettlement', true);
    await confirm(page).tap();
    await until(() => peer.acts.length > beforeSetup, 'placement sent');
    await map(page).getByText('Wait for the latest table update.').waitFor();
    assert.ok(await confirm(page).isDisabled());
    await reconnect(['gb', 'room']);
    await map(page).getByText('Place a road next to your new house').waitFor();
    await ready(page).waitFor();
    assert.ok(await confirm(page).isDisabled(), 'The recovered road needs its own selection.');
    assert.equal(peer.acts.length, beforeSetup + 1);

    // Drop an unsent selection and force the snapshot path at the same sequence.
    await map(page).getByRole('button', { name: /^Edge \d+ ·/ }).first().tap();
    assert.ok(await confirm(page).isEnabled());
    peer.cut();
    await map(page).getByText('Wait for the latest table update.').waitFor();
    await reconnect(['snap', 'room'], true);
    await ready(page).waitFor();
    assert.ok(await confirm(page).isDisabled());
    const mapAt = performance.now();
    await map(page).getByRole('button', { name: /^Edge \d+ ·/ }).first().tap();
    await confirm(page).tap();
    await until(() => peer.view?.phase !== 'setupRoad', 'reselected road confirmed');
    console.log('Companion placement confirmed', JSON.stringify({ mapOpenMs, selectionAndSubmitMs: round(performance.now() - mapAt), resumes: peer.resumes }));

    await until(async () => {
      if (peer.view?.phase === 'roll' && peer.view.currentPlayer === seat) return true;
      for (const client of viewers) {
        if (!client.peer.view || client.peer.view.seq !== peer.view.seq) continue;
        await botMove(client);
      }
      return false;
    }, 'first Companion roll', 120_000);
    const roll = actions(page).getByRole('button', { name: 'Roll', exact: true });
    const beforeRoll = peer.seq;
    const sentRolls = () => peer.acts.filter((m) => m.a.type === 'rollDice').length;
    const rolls = sentRolls();
    peer.interrupt('rollDice', false);
    await roll.tap();
    await page.locator('.companion-panel .link-pill').waitFor();
    await reconnect(['room']);
    await page.locator('.companion-panel .link-pill').waitFor({ state: 'hidden' });
    assert.equal(peer.seq, beforeRoll);
    assert.equal(sentRolls(), rolls + 1, 'An unconfirmed roll is never retried automatically.');
    await roll.tap();
    await until(() => peer.seq > beforeRoll, 'manual roll confirmed');
    assert.equal(sentRolls(), rolls + 2);

    // Have Full replace its offer while Companion is looking at the first one.
    const give = () => {
      const mine = decision(full).players[fullSeat].hand;
      const card = Object.keys(mine).find((r) => mine[r] > 0);
      return card ? { ...emptyCards(), [card]: 1 } : null;
    };
    await until(async () => {
      if (decision(full).phase === 'main' && decision(full).currentPlayer === fullSeat && give() && !decision(full).trade) return true;
      for (const client of viewers) await botMove(client);
      return false;
    }, 'Full can propose a trade', 120_000);
    const offer = { type: 'offerTrade', give: give(), get: emptyCards(), to: [seat] };
    await full.peer.act(offer);
    const incoming = page.locator('.companion-offers .offer-toast');
    await incoming.getByRole('button', { name: 'Make a bid' }).tap();
    const oldOffer = peer.view.trade.id;
    peer.cut();
    await full.peer.act({ type: 'cancelTrade', offer: oldOffer });
    await full.peer.act(offer);
    await reconnect(['gb', 'room']);
    await page.getByRole('button', { name: 'Send bid' }).waitFor({ state: 'hidden' });
    const replacement = peer.view.trade.id;
    assert.notEqual(replacement, oldOffer);
    const beforeTrade = peer.acts.length;
    await incoming.getByRole('button', { name: 'Decline' }).tap();
    await until(() => peer.view.trade?.responses[seat] === 'rejected', 'response to current offer');
    assert.equal(peer.acts.length, beforeTrade + 1);
    assert.equal(peer.acts.at(-1).a.offer, replacement);
    await full.peer.act({ type: 'cancelTrade', offer: replacement });

    await until(async () => {
      if (peer.view?.phase === 'gameOver') return true;
      for (const client of viewers) {
        if (client.peer.view?.phase === 'gameOver') continue;
        await botMove(client);
      }
      return false;
    }, 'base game completed', 180_000);
    await Promise.all([
      page.locator('.results-head').waitFor(),
      full.page.locator('.results-head').waitFor(),
      projector.page.locator('.results-head').waitFor(),
    ]);
    for (const client of [...viewers, projector]) {
      assert.deepEqual(client.errors, []);
      assert.equal(client.peer.seq, peer.seq);
      assert.equal(client.peer.view.winner, peer.view.winner);
      assert.deepEqual(client.peer.nacks, []);
    }
    assert.equal(projector.peer.you.seat, null);
    assertNoGraphics(await comp.gpu(), 'mixed-game Companion');
    console.log('Mixed game', JSON.stringify({ seq: peer.seq, turn: peer.view.turn, resumes: peer.resumes, identityPreserved: true, companionActs: peer.acts.length }));

  } finally {
    for (const context of contexts) await context.close();
    await vite.close();
  }
}
