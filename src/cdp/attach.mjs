/**
 * CDP session attachment, host identity verification, live bundle/prefs injection,
 * navigation re-injection, and clean DOM teardown for Antigravity Desktop pages.
 */
import {
  CDP_BRIDGE_BINDING,
  CDP_BRIDGE_REPLY_KEY,
  GLOBAL_API_KEY,
  GLOBAL_TEARDOWN_KEY,
  PLUGIN_VERSION,
} from '../shared/constants.mjs';
import { isAllowedTargetUrl } from './discover.mjs';

const DEFAULT_PROBE_MAX_RETRIES = 15;
const DEFAULT_PROBE_RETRY_INTERVAL_MS = 180;
const DEFAULT_REINJECT_DEBOUNCE_MS = 120;
const DEFAULT_OPEN_TIMEOUT_MS = 2500;
const DEFAULT_SEND_TIMEOUT_MS = 4000;
const DEFAULT_TEARDOWN_TIMEOUT_MS = 1500;

/**
 * Strong host identity probe evaluated inside the target page before any injection.
 * Verifies Antigravity protocol or genuine frozen, non-configurable contextBridge
 * `window.electronNative` with native functions so external web pages are never touched.
 */
export const HOST_IDENTITY_PROBE_EXPR = `(function () {
  var loc = (typeof window !== 'undefined' && window.location) || {};
  if (loc.protocol === 'plugin:') return 'non_host';
  if (loc.protocol === 'vscode-file:') return 'host';
  if (loc.protocol === 'file:' && /\\/Antigravity\\.app\\/|\\/antigravity\\/resources\\/|\\/Antigravity\\//i.test(loc.href || '')) return 'host';
  var ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  var isElectronHost = /\\bElectron\\//i.test(ua);
  if (!isElectronHost) return 'non_host';
  /* Require the genuine non-configurable, frozen contextBridge preload object rather than page-forgeable DOM or globals */
  var en = typeof window !== 'undefined' ? window.electronNative : null;
  if (en && typeof en === 'object' && Object.isFrozen(en)) {
    var desc = Object.getOwnPropertyDescriptor(window, 'electronNative');
    var lockedOnWindow = Boolean(desc && desc.configurable === false && desc.writable === false);
    var isNativeFn = function (fn) {
      if (typeof fn !== 'function') return false;
      var name = String(fn.name || '');
      if (name.indexOf('bound ') === 0) return false;
      try { return Function.prototype.toString.call(fn).indexOf('[native code]') !== -1; } catch (_) { return false; }
    };
    if (lockedOnWindow && isNativeFn(en.getZoomLevel) && isNativeFn(en.setTitleBarOverlay) && isNativeFn(en.openExternal)) {
      return 'host';
    }
  }
  if (typeof document !== 'undefined' && document.readyState === 'loading') return 'loading';
  return 'non_host';
})()`;

function escapeJsJson(value) {
  return JSON.stringify(value)
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function normalizeLoopbackWsUrl(rawUrl) {
  const normalized = String(rawUrl || '').trim().replace(/^ws:\/\/localhost:/i, 'ws://127.0.0.1:');
  if (!normalized) return '';
  try {
    const parsed = new URL(normalized);
    if ((parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') || parsed.hostname !== '127.0.0.1') {
      return '';
    }
    return normalized;
  } catch {
    return '';
  }
}

function addWsListener(ws, event, handler) {
  if (typeof ws.addEventListener === 'function') {
    ws.addEventListener(event, handler);
    return () => {
      try { ws.removeEventListener?.(event, handler); } catch {}
    };
  }
  if (typeof ws.on === 'function') {
    ws.on(event, handler);
    return () => {
      try { ws.off?.(event, handler); } catch {}
    };
  }
  const prop = `on${event}`;
  ws[prop] = handler;
  return () => {
    if (ws[prop] === handler) ws[prop] = null;
  };
}

function decodeWsMessage(ev) {
  const raw = typeof ev === 'string' || Buffer.isBuffer(ev) ? ev : ev?.data;
  if (typeof raw === 'string') return raw;
  if (Buffer.isBuffer(raw)) return raw.toString('utf8');
  if (raw instanceof ArrayBuffer) return Buffer.from(raw).toString('utf8');
  if (ArrayBuffer.isView(raw)) return Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength).toString('utf8');
  return String(raw ?? '');
}

function extractBundleParts(bundle) {
  const css = typeof bundle?.css === 'string'
    ? bundle.css
    : (typeof bundle?.cssText === 'string' ? bundle.cssText : '');
  const js = typeof bundle?.js === 'string'
    ? bundle.js
    : (typeof bundle?.jsText === 'string' ? bundle.jsText : '');
  return { css, js };
}

/**
 * Create and attach a CDP session to a single Antigravity page target.
 */
export async function createCdpSession({
  target,
  getBundle,
  getPrefs,
  getWallpaper,
  onBridgeRequest,
  WebSocketCtor = globalThis.WebSocket,
  platform = process.platform,
  probeMaxRetries = DEFAULT_PROBE_MAX_RETRIES,
  probeRetryIntervalMs = DEFAULT_PROBE_RETRY_INTERVAL_MS,
  reinjectDebounceMs = DEFAULT_REINJECT_DEBOUNCE_MS,
  openTimeoutMs = DEFAULT_OPEN_TIMEOUT_MS,
  sendTimeoutMs = DEFAULT_SEND_TIMEOUT_MS,
  onStateChange,
  onClose,
} = {}) {
  const targetId = String(target?.id || '');
  const targetTitle = String(target?.title || '');
  let currentUrl = String(target?.url || '');
  const wsUrl = normalizeLoopbackWsUrl(target?.webSocketDebuggerUrl);

  let ws = null;
  let wsOpen = false;
  let closed = false;
  let hostConfirmed = false;
  let nonHost = false;
  let injected = false;
  let mainFrameId = null;
  let trustedContextId = null;
  let navGen = 0;
  let nextId = 1;
  let reinjectTimer = null;
  let probeDelayCancel = null;
  let lastInjectedAt = 0;
  let lastError = '';
  let closeNotified = false;

  let runtimeState = {
    active: false,
    yieldedToStudio: false,
    agyStudioDetected: false,
    themeMode: null,
    singleRowActive: false,
  };

  const pending = new Map();
  const contextMeta = new Map();
  const unsubscribers = [];

  const clearReinjectTimer = () => {
    if (reinjectTimer !== null) {
      clearTimeout(reinjectTimer);
      reinjectTimer = null;
    }
  };

  const getInfo = () => ({
    id: targetId,
    title: targetTitle,
    url: currentUrl,
    wsUrl,
    connected: !closed && wsOpen,
    closed,
    hostConfirmed,
    nonHost,
    injected,
    active: Boolean(runtimeState.active),
    yieldedToStudio: Boolean(runtimeState.yieldedToStudio),
    agyStudioDetected: Boolean(runtimeState.agyStudioDetected || runtimeState.yieldedToStudio),
    themeMode: runtimeState.themeMode,
    singleRowActive: Boolean(runtimeState.singleRowActive),
    lastInjectedAt,
    lastError,
  });

  const notifyState = () => {
    try { onStateChange?.(getInfo()); } catch {}
  };

  const recordRuntimeState = (val) => {
    if (!val || typeof val !== 'object') return;
    runtimeState = {
      active: Boolean(val.active),
      yieldedToStudio: Boolean(val.yieldedToStudio),
      agyStudioDetected: Boolean(val.agyStudioDetected || val.yieldedToStudio),
      themeMode: typeof val.themeMode === 'string' ? val.themeMode : null,
      singleRowActive: typeof val.singleRowActive === 'boolean'
        ? val.singleRowActive
        : Boolean(val.active && val.prefs?.singleRowComposer),
    };
    notifyState();
  };

  const waitProbeRetry = (ms) =>
    new Promise((resolve) => {
      if (closed) {
        resolve();
        return;
      }
      const timer = setTimeout(() => {
        probeDelayCancel = null;
        resolve();
      }, ms);
      probeDelayCancel = () => {
        clearTimeout(timer);
        probeDelayCancel = null;
        resolve();
      };
    });

  const cleanup = (reason = 'closed') => {
    if (closed) return;
    closed = true;
    wsOpen = false;
    clearReinjectTimer();
    if (probeDelayCancel) probeDelayCancel();
    for (const unsub of unsubscribers.splice(0)) {
      try { unsub(); } catch {}
    }
    for (const [, p] of pending.entries()) {
      clearTimeout(p.timer);
      p.reject(new Error(reason));
    }
    pending.clear();
    if (!closeNotified) {
      closeNotified = true;
      try { onClose?.(getInfo()); } catch {}
    }
  };

  const close = () => {
    const socket = ws;
    cleanup('session_closed');
    if (socket) {
      try { socket.close(); } catch {}
    }
  };

  const send = (method, params = {}, timeoutMs = sendTimeoutMs) =>
    new Promise((resolve, reject) => {
      const openState = WebSocketCtor?.OPEN ?? 1;
      if (closed || !ws || ws.readyState !== openState) {
        reject(new Error('ws_not_open'));
        return;
      }
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`cdp_timeout:${method}`));
      }, timeoutMs);
      timer.unref?.();
      pending.set(id, { resolve, reject, timer });
      try {
        ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        pending.delete(id);
        clearTimeout(timer);
        reject(err);
      }
    });

  const evalInTarget = (expression, { returnByValue = true, contextId = trustedContextId, timeoutMs = sendTimeoutMs } = {}) => {
    const params = { expression, returnByValue };
    if (typeof contextId === 'number') {
      params.contextId = contextId;
    }
    return send('Runtime.evaluate', params, timeoutMs);
  };

  const findMainDefaultContextId = () => {
    if (mainFrameId) {
      for (const [id, meta] of contextMeta.entries()) {
        if (meta.isDefault && meta.frameId === mainFrameId) return id;
      }
    }
    for (const [id, meta] of contextMeta.entries()) {
      if (meta.isDefault) return id;
    }
    return null;
  };

  const probeHostIdentity = async (contextId = null) => {
    const maxAttempts = Math.max(1, probeMaxRetries + 1);
    let lastKind = 'non_host';
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (closed) return 'closed';
      const evalCtxId = contextId ?? findMainDefaultContextId();
      const res = await evalInTarget(HOST_IDENTITY_PROBE_EXPR, {
        returnByValue: true,
        contextId: evalCtxId,
      }).catch((err) => {
        lastError = err?.message || 'probe_failed';
        return null;
      });
      if (!res || res.exceptionDetails) {
        if (attempt + 1 < maxAttempts) {
          await waitProbeRetry(probeRetryIntervalMs);
          continue;
        }
        return 'error';
      }
      lastKind = res?.result?.value || 'non_host';
      if (lastKind === 'host') {
        if (typeof evalCtxId === 'number') trustedContextId = evalCtxId;
        return 'host';
      }
      if (lastKind === 'non_host') {
        return 'non_host';
      }
      if (lastKind === 'loading') {
        if (attempt + 1 < maxAttempts) {
          await waitProbeRetry(probeRetryIntervalMs);
          continue;
        }
        return 'loading';
      }
      return 'non_host';
    }
    return lastKind;
  };

  const readWallpaper = (wallpaperArg) => {
    const raw = wallpaperArg !== undefined
      ? wallpaperArg
      : (typeof getWallpaper === 'function' ? getWallpaper() : null);
    const dataUrl = typeof raw?.dataUrl === 'string' ? raw.dataUrl : '';
    const hasCustom = Boolean(raw?.hasCustom);
    return { hasCustom, dataUrl };
  };

  const ensureBridgeBinding = async () => {
    if (closed || !wsOpen || !hostConfirmed) return false;
    try {
      await send('Runtime.addBinding', { name: CDP_BRIDGE_BINDING });
      return true;
    } catch {
      return false;
    }
  };

  const pushBundle = async (bundleArg, prefsArg, wallpaperArg) => {
    if (closed || !wsOpen || !hostConfirmed) {
      return { ok: false, reason: 'not_host_connected' };
    }
    const rawBundle = bundleArg !== undefined ? bundleArg : (typeof getBundle === 'function' ? getBundle() : null);
    const { css, js } = extractBundleParts(rawBundle);
    if (!js) {
      lastError = 'empty_bundle_js';
      return { ok: false, reason: 'empty_bundle_js' };
    }
    const prefs = prefsArg !== undefined ? prefsArg : (typeof getPrefs === 'function' ? getPrefs() : {});
    const wallpaper = readWallpaper(wallpaperArg);
    const bootPayload = {
      css,
      prefs,
      platform,
      version: PLUGIN_VERSION,
      hasCustomWallpaper: wallpaper.hasCustom,
      customWallpaperDataUrl: wallpaper.dataUrl,
    };
    const expression =
      `window.__AGY_GRADIENT_BOOT__ = ${escapeJsJson(bootPayload)};\n` +
      `${js}\n` +
      `;(function () { var api = window[${escapeJsJson(GLOBAL_API_KEY)}]; return api && typeof api.getState === 'function' ? api.getState() : null; })();`;

    const evalTimeout = wallpaper.dataUrl ? Math.max(sendTimeoutMs, 15000) : sendTimeoutMs;
    let res;
    try {
      res = await evalInTarget(expression, { returnByValue: true, timeoutMs: evalTimeout });
    } catch (err) {
      lastError = err?.message || 'inject_failed';
      return { ok: false, reason: lastError };
    }
    if (res?.exceptionDetails) {
      lastError = res.exceptionDetails.text || 'inject_exception';
      return { ok: false, reason: lastError };
    }
    injected = true;
    lastInjectedAt = Date.now();
    lastError = '';
    const state = res?.result?.value;
    if (state && typeof state === 'object') {
      recordRuntimeState(state);
    } else {
      notifyState();
    }
    return { ok: true, state: runtimeState };
  };

  const pushWallpaper = async (wallpaperArg) => {
    if (closed || !wsOpen || !hostConfirmed) {
      return { ok: false, reason: 'not_host_connected' };
    }
    const wallpaper = readWallpaper(wallpaperArg);
    if (!injected) {
      return pushBundle(undefined, undefined, wallpaper);
    }
    const payloadJson = escapeJsJson({
      hasCustom: wallpaper.hasCustom,
      dataUrl: wallpaper.dataUrl,
    });
    const expression = `(function () {
      var api = window.${GLOBAL_API_KEY};
      if (!api) return { __missing: true };
      window.${GLOBAL_API_KEY}?.setWallpaper?.(${payloadJson});
      return typeof api.getState === 'function' ? api.getState() : { active: true };
    })()`;

    const evalTimeout = wallpaper.dataUrl ? Math.max(sendTimeoutMs, 15000) : sendTimeoutMs;
    let res;
    try {
      res = await evalInTarget(expression, { returnByValue: true, timeoutMs: evalTimeout });
    } catch (err) {
      lastError = err?.message || 'push_wallpaper_failed';
      return { ok: false, reason: lastError };
    }
    if (res?.exceptionDetails) {
      lastError = res.exceptionDetails.text || 'push_wallpaper_exception';
      return { ok: false, reason: lastError };
    }
    const val = res?.result?.value;
    if (!val || val.__missing) {
      return pushBundle(undefined, undefined, wallpaper);
    }
    lastError = '';
    recordRuntimeState(val);
    return { ok: true, state: runtimeState };
  };

  const pushPrefs = async (prefsArg) => {
    if (closed || !wsOpen || !hostConfirmed) {
      return { ok: false, reason: 'not_host_connected' };
    }
    const prefs = prefsArg !== undefined ? prefsArg : (typeof getPrefs === 'function' ? getPrefs() : {});
    if (!injected) {
      return pushBundle(undefined, prefs);
    }
    const prefsJson = escapeJsJson(prefs);
    const apiKeyJson = escapeJsJson(GLOBAL_API_KEY);
    const expression = `(function () {
      var api = window[${apiKeyJson}];
      if (!api) return { __missing: true };
      if (typeof api.applyPrefs === 'function') api.applyPrefs(${prefsJson});
      else if (typeof api.setPrefs === 'function') api.setPrefs(${prefsJson});
      else if (typeof api.updatePrefs === 'function') api.updatePrefs(${prefsJson});
      else if (typeof api.update === 'function') api.update(${prefsJson});
      else return { __missing: true };
      return typeof api.getState === 'function' ? api.getState() : { active: true };
    })()`;

    let res;
    try {
      res = await evalInTarget(expression, { returnByValue: true });
    } catch (err) {
      lastError = err?.message || 'push_prefs_failed';
      return { ok: false, reason: lastError };
    }
    if (res?.exceptionDetails) {
      lastError = res.exceptionDetails.text || 'push_prefs_exception';
      return { ok: false, reason: lastError };
    }
    const val = res?.result?.value;
    if (!val || val.__missing) {
      return pushBundle(undefined, prefs);
    }
    lastError = '';
    recordRuntimeState(val);
    return { ok: true, state: runtimeState };
  };

  const teardown = async (timeoutMs = DEFAULT_TEARDOWN_TIMEOUT_MS) => {
    if (closed || !wsOpen || !hostConfirmed) {
      return { ok: false, reason: 'not_host_connected' };
    }
    const teardownKeyJson = escapeJsJson(GLOBAL_TEARDOWN_KEY);
    const expression = `(function () {
      var fn = window[${teardownKeyJson}];
      if (typeof fn === 'function') {
        fn();
        return true;
      }
      return false;
    })()`;
    try {
      const res = await evalInTarget(expression, { returnByValue: true, timeoutMs });
      injected = false;
      runtimeState = {
        ...runtimeState,
        active: false,
        yieldedToStudio: false,
        singleRowActive: false,
      };
      notifyState();
      return { ok: true, tornDown: Boolean(res?.result?.value) };
    } catch (err) {
      lastError = err?.message || 'teardown_failed';
      return { ok: false, reason: lastError };
    }
  };

  const scheduleReinject = (contextId = null) => {
    if (closed) return;
    const expectedGen = navGen;
    clearReinjectTimer();
    reinjectTimer = setTimeout(async () => {
      reinjectTimer = null;
      if (closed || expectedGen !== navGen) return;
      const probe = await probeHostIdentity(contextId);
      if (closed || expectedGen !== navGen) return;
      if (probe === 'non_host') {
        hostConfirmed = false;
        nonHost = true;
        close();
        return;
      }
      if (probe === 'host') {
        hostConfirmed = true;
        nonHost = false;
        await ensureBridgeBinding();
        await pushBundle();
      }
    }, reinjectDebounceMs);
    reinjectTimer.unref?.();
  };

  const handleBridgeCall = async (params) => {
    if (closed || !wsOpen || !hostConfirmed) return;
    if (params?.name !== CDP_BRIDGE_BINDING) return;
    if (
      trustedContextId !== null &&
      typeof params?.executionContextId === 'number' &&
      params.executionContextId !== trustedContextId
    ) {
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(typeof params?.payload === 'string' ? params.payload : '');
    } catch {
      return;
    }
    if (!parsed || typeof parsed !== 'object') return;

    const reqId = parsed.id;
    const action = typeof parsed.action === 'string' ? parsed.action : '';
    const payload = parsed.payload;

    let reply;
    try {
      if (typeof onBridgeRequest !== 'function') {
        reply = { ok: false, error: 'bridge_unavailable' };
      } else {
        const res = await onBridgeRequest({ action, payload, session });
        reply = res && typeof res === 'object' ? res : { ok: true, data: res };
      }
    } catch (err) {
      reply = { ok: false, error: err?.message || 'bridge_error' };
    }

    if (closed || !wsOpen || !hostConfirmed) return;
    if (reqId === undefined || reqId === null) return;

    const replyExpr = `window.${CDP_BRIDGE_REPLY_KEY}?.(${escapeJsJson(reqId)}, ${escapeJsJson(reply)})`;
    const targetCtx = typeof params?.executionContextId === 'number'
      ? params.executionContextId
      : trustedContextId;
    const replyTimeout = typeof reply?.dataUrl === 'string' && reply.dataUrl.length > 0
      ? Math.max(sendTimeoutMs, 15000)
      : sendTimeoutMs;

    await evalInTarget(replyExpr, {
      returnByValue: false,
      contextId: targetCtx,
      timeoutMs: replyTimeout,
    }).catch(() => {});
  };

  const handleCdpEvent = (method, params) => {
    if (method === 'Runtime.bindingCalled') {
      handleBridgeCall(params).catch(() => {});
      return;
    }

    if (method === 'Runtime.executionContextCreated') {
      const ctx = params?.context;
      if (!ctx || typeof ctx.id !== 'number') return;
      const isDefault = Boolean(ctx?.auxData?.isDefault);
      const frameId = ctx?.auxData?.frameId || null;
      contextMeta.set(ctx.id, { isDefault, frameId, origin: ctx.origin || '' });
      if (!isDefault) return;
      if (mainFrameId && frameId && frameId !== mainFrameId) return;
      trustedContextId = null;
      injected = false;
      navGen += 1;
      scheduleReinject(ctx.id);
      return;
    }

    if (method === 'Runtime.executionContextDestroyed') {
      const destroyedId = params?.executionContextId;
      if (typeof destroyedId === 'number') {
        contextMeta.delete(destroyedId);
        if (trustedContextId === destroyedId) trustedContextId = null;
      }
      return;
    }

    if (method === 'Runtime.executionContextsCleared') {
      contextMeta.clear();
      trustedContextId = null;
      injected = false;
      return;
    }

    if (method === 'Page.frameNavigated') {
      const frame = params?.frame;
      if (!frame || frame.parentId) return;
      if (mainFrameId && frame.id && frame.id !== mainFrameId) return;
      if (!mainFrameId && frame.id) mainFrameId = frame.id;
      if (typeof frame.url === 'string' && frame.url) {
        currentUrl = frame.url;
        if (!isAllowedTargetUrl(currentUrl)) {
          hostConfirmed = false;
          nonHost = true;
          close();
          return;
        }
      }
      trustedContextId = null;
      injected = false;
      navGen += 1;
      scheduleReinject(null);
    }
  };

  const session = {
    pushPrefs,
    pushWallpaper,
    pushBundle,
    teardown,
    close,
    getInfo,
  };

  if (!wsUrl) {
    lastError = 'invalid_ws_url';
    closed = true;
    return session;
  }
  if (typeof WebSocketCtor !== 'function') {
    lastError = 'websocket_unavailable';
    closed = true;
    return session;
  }

  try {
    ws = new WebSocketCtor(wsUrl);
  } catch (err) {
    lastError = err?.message || 'ws_construct_failed';
    closed = true;
    return session;
  }

  const openPromise = new Promise((resolve, reject) => {
    const openState = WebSocketCtor?.OPEN ?? 1;
    if (ws.readyState === openState) {
      wsOpen = true;
      resolve();
      return;
    }
    let settled = false;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve();
    };
    const timer = setTimeout(() => finish(new Error('ws_open_timeout')), openTimeoutMs);
    timer.unref?.();

    unsubscribers.push(addWsListener(ws, 'open', () => {
      wsOpen = true;
      finish(null);
    }));
    unsubscribers.push(addWsListener(ws, 'error', (ev) => {
      const msg = ev?.message || ev?.error?.message || 'ws_error';
      lastError = msg;
      finish(new Error(msg));
    }));
    unsubscribers.push(addWsListener(ws, 'close', () => {
      finish(new Error('ws_closed_before_open'));
      cleanup('ws_closed');
    }));
  });

  unsubscribers.push(addWsListener(ws, 'message', (ev) => {
    let msg;
    try {
      msg = JSON.parse(decodeWsMessage(ev));
    } catch {
      return;
    }
    if (msg && msg.id !== undefined) {
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.error) {
        entry.reject(new Error(msg.error.message || 'cdp_error'));
      } else {
        entry.resolve(msg.result ?? {});
      }
      return;
    }
    if (msg && typeof msg.method === 'string') {
      handleCdpEvent(msg.method, msg.params || {});
    }
  }));

  try {
    await openPromise;
  } catch (err) {
    lastError = err?.message || 'ws_open_failed';
    close();
    return session;
  }

  // Enable required CDP domains and query top frame ID (best-effort for minimal mocks).
  await Promise.allSettled([
    send('Page.enable'),
    send('Runtime.enable'),
  ]);
  const frameTree = await send('Page.getFrameTree').catch(() => null);
  if (frameTree?.frameTree?.frame?.id) {
    mainFrameId = frameTree.frameTree.frame.id;
  }

  const probeResult = await probeHostIdentity(null);
  if (closed) return session;

  if (probeResult !== 'host') {
    if (probeResult === 'non_host') {
      nonHost = true;
    } else {
      lastError = `probe_${probeResult}`;
    }
    hostConfirmed = false;
    close();
    return session;
  }

  hostConfirmed = true;
  nonHost = false;
  await ensureBridgeBinding();
  await pushBundle();
  return session;
}
