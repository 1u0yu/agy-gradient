import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  discoverAntigravityTargets,
  isAllowedTargetUrl,
  readDevToolsPort,
} from '../src/cdp/discover.mjs';
import { HOST_IDENTITY_PROBE_EXPR, createCdpSession } from '../src/cdp/attach.mjs';
import { createCdpManager } from '../src/cdp/manager.mjs';
import { createPrefsStore } from '../src/sidecar/prefs-store.mjs';
import { createWallpaperStore, parseAndValidateImageDataUrl } from '../src/sidecar/wallpaper-store.mjs';
import { createSidecarServer } from '../src/sidecar/server.mjs';
import { DEFAULT_PREFS } from '../src/shared/prefs.mjs';

const TINY_VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function createMockWebSocketClass({ probeResult = 'host', runtimeState = { active: true, yieldedToStudio: false, themeMode: 'light' } } = {}) {
  const calls = [];
  class MockWebSocket {
    static OPEN = 1;
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this._listeners = new Map();
      queueMicrotask(() => {
        this.readyState = 1;
        this._emit('open', {});
      });
    }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) {
      this._listeners.get(type)?.delete(fn);
    }
    _emit(type, ev) {
      for (const fn of this._listeners.get(type) || []) fn(ev);
    }
    send(raw) {
      const msg = JSON.parse(raw);
      calls.push(msg);
      let result = {};
      if (msg.method === 'Runtime.evaluate') {
        const expr = String(msg.params?.expression || '');
        if (expr === HOST_IDENTITY_PROBE_EXPR) {
          result = { result: { value: probeResult } };
        } else if (expr.includes('__agyGradientTeardown')) {
          result = { result: { value: true } };
        } else {
          result = { result: { value: runtimeState } };
        }
      }
      queueMicrotask(() => {
        this._emit('message', { data: JSON.stringify({ id: msg.id, result }) });
      });
    }
    close() {
      this.readyState = 3;
      this._emit('close', {});
    }
  }
  return { MockWebSocket, calls };
}

test('CDP discovery restricts origins to local Antigravity host URLs and parses DevToolsActivePort', async () => {
  assert.equal(isAllowedTargetUrl('http://127.0.0.1:2796/c/abc'), true);
  assert.equal(isAllowedTargetUrl('vscode-file://vscode-app/index.html'), true);
  assert.equal(isAllowedTargetUrl('file:///Applications/Antigravity.app/Contents/Resources/app/workbench.html'), true);
  assert.equal(isAllowedTargetUrl('devtools://devtools/bundled/inspector.html'), false);
  assert.equal(isAllowedTargetUrl('plugin://swarm--board/'), false);
  assert.equal(isAllowedTargetUrl('https://github.com/1u0yu'), false);

  const tmp = makeTempDir('agy-grad-port-');
  try {
    const portFile = path.join(tmp, 'DevToolsActivePort');
    fs.writeFileSync(portFile, '19222\n/devtools/browser/abc\n', 'utf8');
    assert.equal(readDevToolsPort(portFile), 19222);

    const mockFetch = async (url) => {
      if (url.endsWith('/json/version')) {
        return { ok: true, json: async () => ({ Browser: 'Chrome/132', 'User-Agent': 'Electron/33 Antigravity' }) };
      }
      return {
        ok: true,
        json: async () => [
          { id: 'host-1', type: 'page', url: 'http://127.0.0.1:2796/c/123', webSocketDebuggerUrl: 'ws://localhost:19222/devtools/page/1' },
          { id: 'ext-1', type: 'page', url: 'https://example.com', webSocketDebuggerUrl: 'ws://localhost:19222/devtools/page/2' },
          { id: 'dt-1', type: 'page', url: 'devtools://devtools/bundled/inspector.html', webSocketDebuggerUrl: 'ws://localhost:19222/devtools/page/3' },
        ],
      };
    };

    const res = await discoverAntigravityTargets({ portFilePath: portFile, fetchFn: mockFetch });
    assert.equal(res.ok, true);
    assert.equal(res.port, 19222);
    assert.equal(res.targets.length, 1);
    assert.equal(res.targets[0].id, 'host-1');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CDP attach verifies host identity, pushes prefs live, and tears down cleanly on manager stop', async () => {
  const { MockWebSocket, calls } = createMockWebSocketClass({ probeResult: 'host' });
  const manager = createCdpManager({
    getBundle: () => ({ css: '/* css */', js: '/* js */' }),
    getPrefs: () => DEFAULT_PREFS,
    WebSocketCtor: MockWebSocket,
    autoStart: false,
    discoverFn: async () => ({
      ok: true,
      port: 19222,
      reason: 'ok',
      targets: [
        { id: 't1', title: 'Antigravity', url: 'http://127.0.0.1:2796/', webSocketDebuggerUrl: 'ws://localhost:19222/page/1' },
      ],
    }),
  });

  const status = await manager.syncNow();
  assert.equal(status.connectedCount, 1);
  assert.equal(status.targets[0].active, true);

  await manager.pushPrefs({ ...DEFAULT_PREFS, gradient: 'grad-cyber' });
  assert.ok(calls.some((c) => c.method === 'Runtime.evaluate' && String(c.params?.expression).includes('grad-cyber')));

  await manager.stop({ teardown: true });
  assert.ok(calls.some((c) => c.method === 'Runtime.evaluate' && String(c.params?.expression).includes('__agyGradientTeardown')));
  assert.equal(manager.getStatus().connectedCount, 0);

  // Non-host target must be rejected without injection
  const nonHostWs = createMockWebSocketClass({ probeResult: 'non_host' });
  const nonHostSession = await createCdpSession({
    target: { id: 't2', url: 'http://127.0.0.1:3000/', webSocketDebuggerUrl: 'ws://localhost:19222/page/2' },
    getBundle: () => ({ css: '/* css */', js: '/* js */' }),
    getPrefs: () => DEFAULT_PREFS,
    WebSocketCtor: nonHostWs.MockWebSocket,
  });
  assert.equal(nonHostSession.getInfo().nonHost, true);
  assert.equal(nonHostSession.getInfo().hostConfirmed, false);
});

test('PrefsStore handles atomic persistence and corrupt JSON recovery in isolated directory', () => {
  const tmp = makeTempDir('agy-grad-prefs-');
  try {
    const store1 = createPrefsStore({ dataDir: tmp });
    assert.equal(store1.get().gradient, DEFAULT_PREFS.gradient);
    store1.update({ gradient: 'grad-mint', opacity: 72, singleRowComposer: false });

    const store2 = createPrefsStore({ dataDir: tmp });
    assert.equal(store2.get().gradient, 'grad-mint');
    assert.equal(store2.get().opacity, 72);
    assert.equal(store2.get().singleRowComposer, false);

    // Corrupt file should be backed up and recovered cleanly
    fs.writeFileSync(store2.filePath, '{corrupt json', 'utf8');
    const store3 = createPrefsStore({ dataDir: tmp });
    assert.equal(store3.get().gradient, DEFAULT_PREFS.gradient);
    const backups = fs.readdirSync(tmp).filter((f) => f.startsWith('prefs.corrupt-'));
    assert.equal(backups.length, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Sidecar HTTP server enforces loopback token auth, serves static UI, and updates prefs live', async () => {
  const tmp = makeTempDir('agy-grad-srv-');
  const prefsStore = createPrefsStore({ dataDir: tmp });
  const pushed = [];
  const fakeManager = {
    getStatus: () => ({ connectedCount: 1, port: 19222, reason: 'ok', agyStudioDetected: false, yieldedCount: 0, targets: [], lastCheckedAt: Date.now() }),
    pushPrefs: async (p) => { pushed.push(p); return fakeManager.getStatus(); },
    syncNow: async () => fakeManager.getStatus(),
  };

  const token = 'test-secret-token-12345';
  const srv = await createSidecarServer({ port: 0, token, prefsStore, cdpManager: fakeManager });
  try {
    assert.ok(srv.origin.startsWith('http://127.0.0.1:'));

    const htmlRes = await fetch(`${srv.origin}/`);
    assert.equal(htmlRes.status, 200);
    assert.ok((await htmlRes.text()).includes('/preload.js'));

    const preloadRes = await fetch(`${srv.origin}/preload.js`);
    assert.equal(preloadRes.status, 200);
    assert.ok((await preloadRes.text()).includes('agy-host-theme-change'));

    const stateRes = await fetch(`${srv.origin}/api/state`);
    assert.equal(stateRes.status, 200);
    const state = await stateRes.json();
    assert.equal(state.ok, true);
    assert.equal(state.catalogs.gradients.length, 12);

    // Unauthorized POST must fail with 401
    const unauth = await fetch(`${srv.origin}/api/prefs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gradient: 'grad-sunset' }),
    });
    assert.equal(unauth.status, 401);

    // Authorized POST succeeds and pushes to CDP manager
    const auth = await fetch(`${srv.origin}/api/prefs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-sidecar-token': token },
      body: JSON.stringify({ gradient: 'grad-sunset', accent: 'emerald' }),
    });
    assert.equal(auth.status, 200);
    const updated = await auth.json();
    assert.equal(updated.prefs.gradient, 'grad-sunset');
    assert.equal(updated.prefs.accent, 'emerald');
    assert.equal(pushed.at(-1).gradient, 'grad-sunset');

    // Oversized body > 64 KB rejected with 413
    const huge = await fetch(`${srv.origin}/api/prefs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-sidecar-token': token },
      body: JSON.stringify({ pad: 'x'.repeat(70 * 1024) }),
    });
    assert.equal(huge.status, 413);

    // Path traversal rejected
    const trav = await fetch(`${srv.origin}/shared/../package.json`);
    assert.equal(trav.status, 404);
  } finally {
    await srv.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('WallpaperStore validates real image magic bytes, persists atomically, and serves via Sidecar API', async () => {
  const spoofed = parseAndValidateImageDataUrl(
    `data:image/png;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`
  );
  assert.equal(spoofed.ok, false);

  const valid = parseAndValidateImageDataUrl(TINY_VALID_PNG_DATA_URL);
  assert.equal(valid.ok, true);
  assert.equal(valid.mime, 'image/png');

  const tmp = makeTempDir('agy-grad-wp-');
  const prefsStore = createPrefsStore({ dataDir: tmp });
  const wallpaperStore = createWallpaperStore({ dataDir: tmp });
  const pushedWallpapers = [];
  const fakeManager = {
    getStatus: () => ({ connectedCount: 1, port: 19222, reason: 'ok', agyStudioDetected: false, yieldedCount: 0, targets: [], lastCheckedAt: Date.now() }),
    pushPrefs: async () => fakeManager.getStatus(),
    pushWallpaper: async (w) => { pushedWallpapers.push(w); return fakeManager.getStatus(); },
    syncNow: async () => fakeManager.getStatus(),
  };

  const token = 'wp-secret-token';
  const srv = await createSidecarServer({ port: 0, token, prefsStore, wallpaperStore, cdpManager: fakeManager });
  try {
    const badRes = await fetch(`${srv.origin}/api/wallpaper`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-sidecar-token': token },
      body: JSON.stringify({ dataUrl: `data:image/png;base64,${Buffer.from('not-a-png').toString('base64')}` }),
    });
    assert.equal(badRes.status, 400);

    const upRes = await fetch(`${srv.origin}/api/wallpaper`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-sidecar-token': token },
      body: JSON.stringify({ dataUrl: TINY_VALID_PNG_DATA_URL }),
    });
    assert.equal(upRes.status, 200);
    const upBody = await upRes.json();
    assert.equal(upBody.ok, true);
    assert.equal(upBody.prefs.gradient, 'custom-image');
    assert.equal(upBody.wallpaper.hasCustom, true);
    assert.equal(pushedWallpapers.at(-1).hasCustom, true);

    // Reload from disk verifies persistence
    const reloaded = createWallpaperStore({ dataDir: tmp });
    assert.equal(reloaded.getInfo().hasCustom, true);
    assert.ok(reloaded.getDataUrl().startsWith('data:image/png;base64,'));

    // Clear resets gradient away from custom-image
    const delRes = await fetch(`${srv.origin}/api/wallpaper`, {
      method: 'DELETE',
      headers: { 'x-sidecar-token': token },
    });
    assert.equal(delRes.status, 200);
    const delBody = await delRes.json();
    assert.equal(delBody.wallpaper.hasCustom, false);
    assert.notEqual(delBody.prefs.gradient, 'custom-image');
  } finally {
    await srv.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
