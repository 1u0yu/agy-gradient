/**
 * Loopback-only HTTP server for the AGY Gradient Antigravity Sidecar Aux Pane.
 * Pure node:http, constant-time token verification, 64 KB JSON cap, strict static containment.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGIN_VERSION } from '../shared/constants.mjs';
import { CUSTOM_WALLPAPER_ID, GRADIENT_CATALOG } from '../shared/gradients.mjs';
import {
  ACCENT_CATALOG,
  CJK_SCALE_CATALOG,
  GRADIENT_MOTION_CATALOG,
  GRADIENT_MOTION_SPEED_CATALOG,
  MOTION_CATALOG,
  RADIUS_CATALOG,
} from '../shared/prefs.mjs';

const BIND_HOST = '127.0.0.1';
const MAX_JSON_BODY_BYTES = 64 * 1024;
const MAX_WALLPAPER_BODY_BYTES = 12 * 1024 * 1024;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const SECURITY_HEADERS = Object.freeze({
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
});

/**
 * Standalone preload bridge for the Antigravity Sidecar Aux Pane:
 * - Receives host `theme-change` postMessage payloads and applies `cssVariables` to `:root.style`.
 * - Dispatches `CustomEvent('agy-host-theme-change')` so the panel reacts immediately.
 * - Exposes `window.agySidecar` (and `window.sidecar`) token-forwarding fetch helpers.
 */
export const PRELOAD_SCRIPT = `(function () {
  var injected =
    typeof window.__ANTIGRAVITY_SIDECAR_CONFIG__ === 'object' &&
    window.__ANTIGRAVITY_SIDECAR_CONFIG__ !== null
      ? window.__ANTIGRAVITY_SIDECAR_CONFIG__
      : null;
  var rawSearch =
    typeof window.__ANTIGRAVITY_SIDECAR_SEARCH__ === 'string' &&
    window.__ANTIGRAVITY_SIDECAR_SEARCH__
      ? window.__ANTIGRAVITY_SIDECAR_SEARCH__
      : (window.location && window.location.search) || '';
  var search = rawSearch && rawSearch.charAt(0) !== '?' ? '?' + rawSearch : rawSearch;
  var params = new URLSearchParams(search);
  var token =
    (injected && typeof injected.token === 'string' ? injected.token : null) ||
    params.get('token') ||
    '';

  function applyThemeVariables(cssVariables, payload) {
    if (!cssVariables || typeof cssVariables !== 'object') return;
    var rootStyle = document.documentElement && document.documentElement.style;
    if (rootStyle) {
      var keys = Object.keys(cssVariables);
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i];
        var val = cssVariables[key];
        if (typeof key === 'string' && key.indexOf('--') === 0 && typeof val === 'string') {
          rootStyle.setProperty(key, val);
        }
      }
    }
    try {
      window.dispatchEvent(
        new CustomEvent('agy-host-theme-change', {
          detail: { cssVariables: Object.assign({}, cssVariables), payload: payload || null },
        })
      );
    } catch (_) {}
  }

  window.addEventListener('message', function (event) {
    var data = event && event.data;
    if (!data || data.type !== 'theme-change') return;
    var payload = data.payload && typeof data.payload === 'object' ? data.payload : {};
    applyThemeVariables(payload.cssVariables, payload);
  });

  function secureFetch(url, options) {
    var opts = Object.assign({}, options || {});
    var headers = new Headers(opts.headers || {});
    if (opts.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (token) {
      headers.set('x-sidecar-token', token);
    }
    opts.headers = headers;
    return fetch(url, opts);
  }

  var helper = Object.freeze({
    getToken: function () { return token; },
    secureFetch: secureFetch,
    postJson: function (url, body) {
      return secureFetch(url, {
        method: 'POST',
        body: JSON.stringify(body === undefined ? {} : body),
      });
    },
  });

  window.__AGY_SIDECAR_TOKEN__ = token;
  window.agySidecar = helper;
  if (!window.sidecar) {
    window.sidecar = helper;
  }
})();
`;

function timingSafeTokenMatch(expected, provided) {
  if (typeof provided !== 'string' || !provided) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) {
    crypto.timingSafeEqual(a, a);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function resolveContainedFile(baseDir, relPath) {
  const root = path.resolve(baseDir);
  const full = path.resolve(root, relPath);
  const rel = path.relative(root, full);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    return null;
  }
  return full;
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = MAX_JSON_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        const err = new Error('payload_too_large');
        err.statusCode = 413;
        fail(err);
        req.pause?.();
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (totalBytes === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks, totalBytes).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error('invalid_json');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      fail(err);
    });
  });
}

/**
 * Create and start the AGY Gradient sidecar HTTP server strictly on 127.0.0.1.
 */
export async function createSidecarServer({
  port = 0,
  token = '',
  prefsStore,
  wallpaperStore,
  cdpManager,
  panelDir = path.join(REPO_ROOT, 'src', 'panel'),
  sharedDir = path.join(REPO_ROOT, 'src', 'shared'),
  assetsDir = path.join(REPO_ROOT, 'assets'),
  platform = process.platform,
} = {}) {
  const expectedToken = typeof token === 'string' ? token : '';

  const staticRoutes = new Map([
    ['/', { baseDir: panelDir, relPath: 'index.html', contentType: 'text/html; charset=utf-8' }],
    ['/index.html', { baseDir: panelDir, relPath: 'index.html', contentType: 'text/html; charset=utf-8' }],
    ['/panel.css', { baseDir: panelDir, relPath: 'panel.css', contentType: 'text/css; charset=utf-8' }],
    ['/panel.mjs', { baseDir: panelDir, relPath: 'panel.mjs', contentType: 'application/javascript; charset=utf-8' }],
    ['/shared/constants.mjs', { baseDir: sharedDir, relPath: 'constants.mjs', contentType: 'application/javascript; charset=utf-8' }],
    ['/shared/gradients.mjs', { baseDir: sharedDir, relPath: 'gradients.mjs', contentType: 'application/javascript; charset=utf-8' }],
    ['/shared/prefs.mjs', { baseDir: sharedDir, relPath: 'prefs.mjs', contentType: 'application/javascript; charset=utf-8' }],
    ['/assets/logo.svg', { baseDir: assetsDir, relPath: 'logo.svg', contentType: 'image/svg+xml; charset=utf-8' }],
  ]);

  const catalogs = Object.freeze({
    gradients: GRADIENT_CATALOG,
    accents: ACCENT_CATALOG,
    radii: RADIUS_CATALOG,
    motions: MOTION_CATALOG,
    gradientMotions: GRADIENT_MOTION_CATALOG,
    gradientMotionSpeeds: GRADIENT_MOTION_SPEED_CATALOG,
    cjkScales: CJK_SCALE_CATALOG,
  });

  const getWallpaperState = () => {
    if (!wallpaperStore) return { hasCustom: false, dataUrl: '' };
    const info = typeof wallpaperStore.getInfo === 'function' ? wallpaperStore.getInfo() : null;
    const dataUrl = typeof wallpaperStore.getDataUrl === 'function' ? wallpaperStore.getDataUrl() : '';
    const hasCustom = Boolean(info ? info.hasCustom : dataUrl);
    return { hasCustom, dataUrl: hasCustom ? dataUrl : '' };
  };

  const handleClearWallpaper = async (res) => {
    if (!wallpaperStore || typeof wallpaperStore.clear !== 'function') {
      sendJson(res, 501, { ok: false, error: 'wallpaper_store_unavailable' });
      return;
    }
    try {
      wallpaperStore.clear();
      let prefs = prefsStore.get();
      if (prefs.gradient === CUSTOM_WALLPAPER_ID) {
        prefs = prefsStore.update({ gradient: 'grad-aurora' });
      }
      await cdpManager?.pushWallpaper?.({ hasCustom: false, dataUrl: '' });
      await cdpManager?.pushPrefs?.(prefs);
      sendJson(res, 200, {
        ok: true,
        prefs,
        wallpaper: { hasCustom: false, dataUrl: '' },
        status: cdpManager.getStatus(),
      });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err?.message || 'internal_error' });
    }
  };

  const validateToken = (req, url) => {
    if (!expectedToken) return true;
    const headerVal = req.headers['x-sidecar-token'];
    const provided = Array.isArray(headerVal)
      ? headerVal[0]
      : (typeof headerVal === 'string' && headerVal ? headerVal : url.searchParams.get('token'));
    return timingSafeTokenMatch(expectedToken, provided);
  };

  const server = http.createServer(async (req, res) => {
    let url;
    try {
      url = new URL(req.url || '/', `http://${BIND_HOST}`);
    } catch {
      sendJson(res, 400, { ok: false, error: 'bad_request' });
      return;
    }

    const method = (req.method || 'GET').toUpperCase();
    const pathname = url.pathname;

    if (method !== 'GET' && !validateToken(req, url)) {
      sendJson(res, 401, { ok: false, error: 'unauthorized' });
      return;
    }

    if (pathname === '/preload.js') {
      if (method !== 'GET') {
        sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
        return;
      }
      const buf = Buffer.from(PRELOAD_SCRIPT, 'utf8');
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        'Content-Type': 'application/javascript; charset=utf-8',
        'Content-Length': buf.length,
      });
      res.end(buf);
      return;
    }

    if (staticRoutes.has(pathname)) {
      if (method !== 'GET') {
        sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
        return;
      }
      const route = staticRoutes.get(pathname);
      const filePath = resolveContainedFile(route.baseDir, route.relPath);
      if (!filePath) {
        sendJson(res, 403, { ok: false, error: 'forbidden' });
        return;
      }
      let data;
      try {
        data = await fs.promises.readFile(filePath);
      } catch {
        sendJson(res, 404, { ok: false, error: 'not_found' });
        return;
      }
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        'Content-Type': route.contentType,
        'Content-Length': data.length,
      });
      res.end(data);
      return;
    }

    if (pathname === '/api/state') {
      if (method !== 'GET') {
        sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
        return;
      }
      try {
        sendJson(res, 200, {
          ok: true,
          version: PLUGIN_VERSION,
          platform,
          prefs: prefsStore.get(),
          wallpaper: getWallpaperState(),
          status: cdpManager.getStatus(),
          catalogs,
        });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: err?.message || 'internal_error' });
      }
      return;
    }

    if (pathname === '/api/wallpaper') {
      if (method === 'DELETE') {
        await handleClearWallpaper(res);
        return;
      }
      if (method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
        return;
      }
      if (!wallpaperStore || typeof wallpaperStore.saveFromDataUrl !== 'function') {
        sendJson(res, 501, { ok: false, error: 'wallpaper_store_unavailable' });
        return;
      }
      let body;
      try {
        body = await readJsonBody(req, MAX_WALLPAPER_BODY_BYTES);
      } catch (err) {
        sendJson(res, err?.statusCode || 400, { ok: false, error: err?.message || 'invalid_json' });
        return;
      }
      if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.dataUrl !== 'string') {
        sendJson(res, 400, { ok: false, error: 'invalid_payload' });
        return;
      }
      try {
        const saved = wallpaperStore.saveFromDataUrl(body.dataUrl);
        if (!saved.ok) {
          const statusCode = saved.error === 'image_too_large' ? 413 : 400;
          sendJson(res, statusCode, { ok: false, error: saved.error || 'invalid_wallpaper' });
          return;
        }
        const prefs = prefsStore.update({ gradient: CUSTOM_WALLPAPER_ID });
        await cdpManager?.pushWallpaper?.({ hasCustom: true, dataUrl: saved.dataUrl });
        await cdpManager?.pushPrefs?.(prefs);
        sendJson(res, 200, {
          ok: true,
          prefs,
          wallpaper: { hasCustom: true, dataUrl: saved.dataUrl },
          status: cdpManager.getStatus(),
        });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: err?.message || 'internal_error' });
      }
      return;
    }

    if (pathname === '/api/wallpaper/clear') {
      if (method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
        return;
      }
      try {
        await readJsonBody(req);
      } catch (err) {
        sendJson(res, err?.statusCode || 400, { ok: false, error: err?.message || 'invalid_json' });
        return;
      }
      await handleClearWallpaper(res);
      return;
    }

    if (pathname === '/api/prefs') {
      if (method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
        return;
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err?.statusCode || 400, { ok: false, error: err?.message || 'invalid_json' });
        return;
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        sendJson(res, 400, { ok: false, error: 'invalid_payload' });
        return;
      }
      try {
        const next = prefsStore.update(body);
        await cdpManager.pushPrefs(next);
        sendJson(res, 200, {
          ok: true,
          prefs: next,
          status: cdpManager.getStatus(),
        });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: err?.message || 'internal_error' });
      }
      return;
    }

    if (pathname === '/api/reset') {
      if (method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
        return;
      }
      try {
        await readJsonBody(req);
      } catch (err) {
        sendJson(res, err?.statusCode || 400, { ok: false, error: err?.message || 'invalid_json' });
        return;
      }
      try {
        const next = prefsStore.reset();
        await cdpManager.pushPrefs(next);
        sendJson(res, 200, {
          ok: true,
          prefs: next,
          status: cdpManager.getStatus(),
        });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: err?.message || 'internal_error' });
      }
      return;
    }

    if (pathname === '/api/reconnect') {
      if (method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
        return;
      }
      try {
        await readJsonBody(req);
      } catch (err) {
        sendJson(res, err?.statusCode || 400, { ok: false, error: err?.message || 'invalid_json' });
        return;
      }
      try {
        await cdpManager.syncNow();
        sendJson(res, 200, {
          ok: true,
          status: cdpManager.getStatus(),
        });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: err?.message || 'internal_error' });
      }
      return;
    }

    sendJson(res, 404, { ok: false, error: 'not_found' });
  });

  await new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, BIND_HOST);
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const origin = `http://${BIND_HOST}:${actualPort}`;

  const close = () =>
    new Promise((resolve) => {
      if (!server.listening) {
        resolve();
        return;
      }
      server.close(() => resolve());
      try { server.closeIdleConnections?.(); } catch {}
    });

  return {
    server,
    port: actualPort,
    origin,
    close,
  };
}
