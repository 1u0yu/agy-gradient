/**
 * Antigravity Sidecar entrypoint for AGY Gradient (`sidecars/gradient_studio/main.mjs`).
 * Spawned by Antigravity `sidecar.json` or standalone via `npm run sidecar`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCdpManager } from '../../src/cdp/manager.mjs';
import { CUSTOM_WALLPAPER_ID } from '../../src/shared/gradients.mjs';
import { createPrefsStore, resolveDataDir } from '../../src/sidecar/prefs-store.mjs';
import { createSidecarServer } from '../../src/sidecar/server.mjs';
import { createWallpaperStore } from '../../src/sidecar/wallpaper-store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');
const CSS_BUNDLE_PATH = path.join(DIST_DIR, 'agy-gradient.css');
const JS_BUNDLE_PATH = path.join(DIST_DIR, 'agy-gradient.js');

const SHUTDOWN_TIMEOUT_MS = 2000;
const TEARDOWN_TIMEOUT_MS = 1500;

function parseListenPort(raw) {
  if (raw === null || raw === undefined || raw === '') return 0;
  const s = String(raw).trim();
  if (!/^\d+$/.test(s)) return 0;
  const n = Number.parseInt(s, 10);
  return Number.isInteger(n) && n >= 0 && n <= 65535 ? n : 0;
}

async function loadOrBuildBundle() {
  if (!fs.existsSync(CSS_BUNDLE_PATH) || !fs.existsSync(JS_BUNDLE_PATH)) {
    const buildMod = await import('../../scripts/build.mjs');
    if (!fs.existsSync(CSS_BUNDLE_PATH) || !fs.existsSync(JS_BUNDLE_PATH)) {
      const runner = buildMod.build || buildMod.buildAll || buildMod.runBuild || buildMod.default;
      if (typeof runner === 'function') {
        await runner();
      }
    }
  }
  const css = fs.readFileSync(CSS_BUNDLE_PATH, 'utf8');
  const js = fs.readFileSync(JS_BUNDLE_PATH, 'utf8');
  return { css, js };
}

export async function startSidecar({ env = process.env, platform = process.platform } = {}) {
  const bundle = await loadOrBuildBundle();
  const dataDir = resolveDataDir({ env });
  const prefsStore = createPrefsStore({ dataDir });
  const wallpaperStore = createWallpaperStore({ dataDir });

  const getWallpaper = () => {
    const info = wallpaperStore.getInfo();
    const dataUrl = wallpaperStore.getDataUrl();
    return {
      hasCustom: Boolean(info.hasCustom && dataUrl),
      dataUrl: info.hasCustom ? dataUrl : '',
    };
  };

  let cdpManager = null;

  const onBridgeRequest = async ({ action, payload } = {}) => {
    if (action === 'updatePrefs') {
      const next = prefsStore.update(payload);
      await cdpManager?.pushPrefs(next);
      return {
        ok: true,
        prefs: next,
        hasCustomWallpaper: wallpaperStore.getInfo().hasCustom,
      };
    }

    if (action === 'resetPrefs') {
      const next = prefsStore.reset();
      await cdpManager?.pushPrefs(next);
      return {
        ok: true,
        prefs: next,
        hasCustomWallpaper: wallpaperStore.getInfo().hasCustom,
      };
    }

    if (action === 'uploadWallpaper') {
      const saved = wallpaperStore.saveFromDataUrl(payload?.dataUrl);
      if (!saved.ok) {
        return {
          ok: false,
          error: saved.error || 'invalid_wallpaper',
          hasCustomWallpaper: wallpaperStore.getInfo().hasCustom,
        };
      }
      const next = prefsStore.update({ gradient: CUSTOM_WALLPAPER_ID });
      await cdpManager?.pushWallpaper({ hasCustom: true, dataUrl: saved.dataUrl });
      await cdpManager?.pushPrefs(next);
      return {
        ok: true,
        prefs: next,
        hasCustomWallpaper: true,
        dataUrl: saved.dataUrl,
      };
    }

    if (action === 'clearWallpaper') {
      wallpaperStore.clear();
      let next = prefsStore.get();
      if (next.gradient === CUSTOM_WALLPAPER_ID) {
        next = prefsStore.update({ gradient: 'grad-aurora' });
      }
      await cdpManager?.pushWallpaper({ hasCustom: false, dataUrl: '' });
      await cdpManager?.pushPrefs(next);
      return {
        ok: true,
        prefs: next,
        hasCustomWallpaper: false,
        dataUrl: '',
      };
    }

    return { ok: false, error: 'unknown_action' };
  };

  cdpManager = createCdpManager({
    getBundle: () => bundle,
    getPrefs: () => prefsStore.get(),
    getWallpaper,
    onBridgeRequest,
    platform,
  });

  const port = parseListenPort(env.ANTIGRAVITY_SIDECAR_WEB_PORT);
  const token = typeof env.ANTIGRAVITY_SIDECAR_UI_TOKEN === 'string'
    ? env.ANTIGRAVITY_SIDECAR_UI_TOKEN
    : '';

  const sidecar = await createSidecarServer({
    port,
    token,
    prefsStore,
    wallpaperStore,
    cdpManager,
    panelDir: path.join(REPO_ROOT, 'src', 'panel'),
    sharedDir: path.join(REPO_ROOT, 'src', 'shared'),
    assetsDir: path.join(REPO_ROOT, 'assets'),
    platform,
  });

  console.log(`[sidecar] listening on 127.0.0.1:${sidecar.port}`);

  // Kick off initial CDP discovery immediately without blocking startup announcement.
  cdpManager.syncNow().catch(() => {});

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;

    let deadlineTimer = null;
    try {
      await Promise.race([
        Promise.allSettled([
          cdpManager.stop({ teardown: true, timeoutMs: TEARDOWN_TIMEOUT_MS }),
          sidecar.close(),
        ]),
        new Promise((resolve) => {
          deadlineTimer = setTimeout(resolve, SHUTDOWN_TIMEOUT_MS);
          deadlineTimer.unref?.();
        }),
      ]);
    } finally {
      if (deadlineTimer !== null) clearTimeout(deadlineTimer);
    }
  };

  return { sidecar, cdpManager, prefsStore, wallpaperStore, shutdown };
}

function isDirectRun() {
  if (!process.argv[1]) return false;
  const argvPath = path.resolve(process.argv[1]);
  const selfPath = path.resolve(fileURLToPath(import.meta.url));
  return process.platform === 'win32'
    ? argvPath.toLowerCase() === selfPath.toLowerCase()
    : argvPath === selfPath;
}

if (isDirectRun()) {
  startSidecar()
    .then(({ shutdown }) => {
      const handleSignal = () => {
        shutdown()
          .catch(() => {})
          .finally(() => {
            process.exit(0);
          });
      };
      process.once('SIGINT', handleSignal);
      process.once('SIGTERM', handleSignal);
    })
    .catch((err) => {
      console.error(`[sidecar] failed to start: ${err?.message || err}`);
      process.exit(1);
    });
}
