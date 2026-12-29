/**
 * Runtime entry & coordinator for AGY Gradient.
 * Idempotent installer coordinating theme observation, appearance engine, CSS injection,
 * single-row composer footer layout, native Settings card, CDP bridge sync, and AGY Studio coexistence.
 */
import {
  CDP_BRIDGE_BINDING,
  CDP_BRIDGE_REPLY_KEY,
  DOM_IDS,
  GLOBAL_API_KEY,
  GLOBAL_TEARDOWN_KEY,
  OWN_ATTR,
  PLUGIN_VERSION,
} from '../shared/constants.mjs';
import { CUSTOM_WALLPAPER_ID } from '../shared/gradients.mjs';
import { DEFAULT_PREFS, sanitizePrefs } from '../shared/prefs.mjs';
import { createThemeObserver, detectPlatform } from './theme-observer.mjs';
import { createAppearanceController, detectAgyStudioPresent } from './appearance.mjs';
import { createFooterLayoutController } from './footer-layout.mjs';
import { createSettingsCardController } from './settings-card.mjs';

const BRIDGE_CALL_TIMEOUT_MS = 8000;
const BRIDGE_PATCH_DEBOUNCE_MS = 90;

function clonePrefsSnapshot(prefs) {
  return {
    ...prefs,
    customGradient: {
      ...prefs.customGradient,
      colors: [...prefs.customGradient.colors],
    },
    savedGradients: Array.isArray(prefs.savedGradients)
      ? prefs.savedGradients.map((g) => ({ ...g, colors: [...g.colors] }))
      : [],
  };
}

export function installRuntime({
  doc,
  win,
  initialPrefs,
  initialCss,
  platformOverride,
  customWallpaperDataUrl,
  hasCustomWallpaper,
} = {}) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  const w = win || (typeof window !== 'undefined' ? window : null);
  if (!d || !w) return null;

  const existing = w[GLOBAL_API_KEY];
  if (existing && typeof existing.applyPrefs === 'function') {
    if (typeof initialCss === 'string' && typeof existing.setCss === 'function') {
      existing.setCss(initialCss);
    }
    if (
      (customWallpaperDataUrl !== undefined || hasCustomWallpaper !== undefined) &&
      typeof existing.setWallpaper === 'function'
    ) {
      existing.setWallpaper({
        dataUrl: typeof customWallpaperDataUrl === 'string' ? customWallpaperDataUrl : undefined,
        hasCustom: typeof hasCustomWallpaper === 'boolean' ? hasCustomWallpaper : undefined,
      });
    }
    if (initialPrefs !== undefined) {
      existing.applyPrefs(initialPrefs);
    }
    return existing;
  }

  let disposed = false;
  let currentPrefs = sanitizePrefs(initialPrefs, DEFAULT_PREFS);
  let currentCss = typeof initialCss === 'string' ? initialCss : '';
  let currentWallpaperDataUrl =
    typeof customWallpaperDataUrl === 'string' ? customWallpaperDataUrl : '';
  let currentHasCustomWallpaper =
    typeof hasCustomWallpaper === 'boolean'
      ? hasCustomWallpaper
      : Boolean(currentWallpaperDataUrl);
  let yieldedToStudio = false;
  const platform =
    platformOverride === 'win32' || platformOverride === 'darwin' || platformOverride === 'linux'
      ? platformOverride
      : detectPlatform(w);

  // CDP bidirectional bridge client (window.__agyGradientBridge <-> window.__agyGradientBridgeReply)
  let bridgeSeq = 0;
  let localMutationSeq = 0;
  let queuedBridgePatch = null;
  let bridgePatchTimer = null;
  const pendingBridgeCalls = new Map();

  function handleBridgeReply(reqId, response) {
    const entry = pendingBridgeCalls.get(reqId);
    if (!entry) return;
    pendingBridgeCalls.delete(reqId);
    (w.clearTimeout || clearTimeout)(entry.timer);
    entry.resolve(response);
  }

  w[CDP_BRIDGE_REPLY_KEY] = handleBridgeReply;

  function callBridge(action, payload) {
    return new Promise((resolve) => {
      if (disposed || typeof w[CDP_BRIDGE_BINDING] !== 'function') {
        resolve({ ok: false, reason: 'bridge_unavailable' });
        return;
      }
      const id = `ag_${++bridgeSeq}_${Date.now().toString(36)}`;
      const timer = (w.setTimeout || setTimeout)(() => {
        if (!pendingBridgeCalls.has(id)) return;
        pendingBridgeCalls.delete(id);
        resolve({ ok: false, reason: 'bridge_timeout' });
      }, BRIDGE_CALL_TIMEOUT_MS);

      pendingBridgeCalls.set(id, { resolve, timer });
      try {
        w[CDP_BRIDGE_BINDING](JSON.stringify({ id, action, payload }));
      } catch (err) {
        pendingBridgeCalls.delete(id);
        (w.clearTimeout || clearTimeout)(timer);
        resolve({ ok: false, reason: err?.message || 'bridge_error' });
      }
    });
  }

  function clearPendingBridgePatch() {
    if (bridgePatchTimer !== null) {
      (w.clearTimeout || clearTimeout)(bridgePatchTimer);
      bridgePatchTimer = null;
    }
    queuedBridgePatch = null;
  }

  function mergeBridgePatch(base, incoming) {
    const out = { ...(base || {}), ...(incoming || {}) };
    if (base?.customGradient && incoming?.customGradient) {
      out.customGradient = { ...base.customGradient, ...incoming.customGradient };
    }
    return out;
  }

  function sendBridgePrefsPatch(patch, seq) {
    callBridge('updatePrefs', patch).then((res) => {
      if (disposed || seq !== localMutationSeq) return;
      if (res && res.ok && res.prefs) {
        currentPrefs = sanitizePrefs(res.prefs, currentPrefs);
        if (typeof res.hasCustomWallpaper === 'boolean') {
          currentHasCustomWallpaper = res.hasCustomWallpaper;
        }
        reconcile();
      }
    });
  }

  function handleSettingsPatch(patch, opts) {
    if (disposed || !patch || typeof patch !== 'object') return;
    const seq = ++localMutationSeq;
    currentPrefs = sanitizePrefs(patch, currentPrefs);
    reconcile();

    if (opts && opts.debounce) {
      queuedBridgePatch = mergeBridgePatch(queuedBridgePatch, patch);
      if (bridgePatchTimer !== null) {
        (w.clearTimeout || clearTimeout)(bridgePatchTimer);
      }
      bridgePatchTimer = (w.setTimeout || setTimeout)(() => {
        bridgePatchTimer = null;
        const payload = queuedBridgePatch;
        queuedBridgePatch = null;
        if (payload && !disposed) {
          sendBridgePrefsPatch(payload, localMutationSeq);
        }
      }, BRIDGE_PATCH_DEBOUNCE_MS);
      return;
    }

    const merged = mergeBridgePatch(queuedBridgePatch, patch);
    clearPendingBridgePatch();
    sendBridgePrefsPatch(merged, seq);
  }

  function handleSettingsReset() {
    if (disposed) return;
    clearPendingBridgePatch();
    const seq = ++localMutationSeq;
    currentPrefs = sanitizePrefs(DEFAULT_PREFS, DEFAULT_PREFS);
    reconcile();

    callBridge('resetPrefs', {}).then((res) => {
      if (disposed || seq !== localMutationSeq) return;
      if (res && res.ok && res.prefs) {
        currentPrefs = sanitizePrefs(res.prefs, DEFAULT_PREFS);
        if (typeof res.hasCustomWallpaper === 'boolean') {
          currentHasCustomWallpaper = res.hasCustomWallpaper;
        }
        reconcile();
      }
    });
  }

  function handleSettingsUploadWallpaper(dataUrl) {
    if (disposed || typeof dataUrl !== 'string' || !dataUrl) return;
    clearPendingBridgePatch();
    const seq = ++localMutationSeq;
    currentWallpaperDataUrl = dataUrl;
    currentHasCustomWallpaper = true;
    currentPrefs = sanitizePrefs({ gradient: CUSTOM_WALLPAPER_ID }, currentPrefs);
    reconcile();

    callBridge('uploadWallpaper', { dataUrl }).then((res) => {
      if (disposed || seq !== localMutationSeq) return;
      if (res && res.ok) {
        if (typeof res.dataUrl === 'string' && res.dataUrl) {
          currentWallpaperDataUrl = res.dataUrl;
        }
        if (typeof res.hasCustomWallpaper === 'boolean') {
          currentHasCustomWallpaper = res.hasCustomWallpaper;
        }
        if (res.prefs) {
          currentPrefs = sanitizePrefs(res.prefs, currentPrefs);
        }
        reconcile();
      }
    });
  }

  function handleSettingsClearWallpaper() {
    if (disposed) return;
    clearPendingBridgePatch();
    const seq = ++localMutationSeq;
    currentWallpaperDataUrl = '';
    currentHasCustomWallpaper = false;
    if (currentPrefs.gradient === CUSTOM_WALLPAPER_ID) {
      currentPrefs = sanitizePrefs({ gradient: DEFAULT_PREFS.gradient }, currentPrefs);
    }
    reconcile();

    callBridge('clearWallpaper', {}).then((res) => {
      if (disposed || seq !== localMutationSeq) return;
      if (res && res.ok) {
        currentWallpaperDataUrl = typeof res.dataUrl === 'string' ? res.dataUrl : '';
        currentHasCustomWallpaper = Boolean(res.hasCustomWallpaper);
        if (res.prefs) {
          currentPrefs = sanitizePrefs(res.prefs, currentPrefs);
        }
        reconcile();
      }
    });
  }

  const appearance = createAppearanceController({ doc: d, win: w });
  const footerLayout = createFooterLayoutController({ doc: d, win: w });
  const settingsCard = createSettingsCardController({
    doc: d,
    win: w,
    onPatchPrefs: handleSettingsPatch,
    onReset: handleSettingsReset,
    onUploadWallpaper: handleSettingsUploadWallpaper,
    onClearWallpaper: handleSettingsClearWallpaper,
  });

  function removeStyleEl() {
    const existingStyle = d.getElementById?.(DOM_IDS.STYLE);
    if (existingStyle && typeof existingStyle.remove === 'function') {
      existingStyle.remove();
    }
  }

  function ensureStyleEl(cssText) {
    if (typeof cssText !== 'string' || cssText.length === 0) {
      removeStyleEl();
      return;
    }
    let styleEl = d.getElementById?.(DOM_IDS.STYLE) || null;
    if (!styleEl) {
      styleEl = d.createElement('style');
      styleEl.id = DOM_IDS.STYLE;
    }
    styleEl.setAttribute(OWN_ATTR, '1');
    if (styleEl.textContent !== cssText) {
      styleEl.textContent = cssText;
    }
    const mountTarget = d.head || d.documentElement;
    if (mountTarget && styleEl.parentNode !== mountTarget) {
      mountTarget.appendChild(styleEl);
    }
  }

  let themeObserver = null;

  function reconcile() {
    if (disposed) return getState();

    const shouldYield =
      currentPrefs.coexistYieldToStudio !== false && detectAgyStudioPresent(d, w);
    yieldedToStudio = shouldYield;
    const mode = themeObserver ? themeObserver.getMode() : 'light';

    if (shouldYield) {
      removeStyleEl();
      appearance.clear();
      footerLayout.disable();
      settingsCard.setActive(false);
      return getState();
    }

    if (!currentPrefs.enabled) {
      // Remove host style & effects while keeping the paused Settings card mounted so user can toggle back ON.
      removeStyleEl();
      appearance.clear();
      footerLayout.disable();
      settingsCard.setActive(true);
      settingsCard.syncValues(currentPrefs, {
        themeMode: mode,
        customWallpaperDataUrl: currentWallpaperDataUrl,
        hasCustomWallpaper: currentHasCustomWallpaper,
      });
      return getState();
    }

    ensureStyleEl(currentCss);
    appearance.apply(currentPrefs, mode, platform, currentWallpaperDataUrl);
    footerLayout.setEnabled(Boolean(currentPrefs.singleRowComposer));
    settingsCard.setActive(true);
    settingsCard.syncValues(currentPrefs, {
      themeMode: mode,
      customWallpaperDataUrl: currentWallpaperDataUrl,
      hasCustomWallpaper: currentHasCustomWallpaper,
    });
    return getState();
  }

  themeObserver = createThemeObserver({
    doc: d,
    win: w,
    onChange: () => {
      if (!disposed) reconcile();
    },
  });

  function setCss(nextCss) {
    if (disposed) return getState();
    currentCss = typeof nextCss === 'string' ? nextCss : '';
    if (currentPrefs.coexistYieldToStudio !== false && detectAgyStudioPresent(d, w)) {
      return reconcile();
    }
    if (currentPrefs.enabled && !yieldedToStudio) {
      ensureStyleEl(currentCss);
    }
    return getState();
  }

  function setWallpaper({ dataUrl, hasCustom } = {}) {
    if (disposed) return getState();
    if (typeof dataUrl === 'string') {
      currentWallpaperDataUrl = dataUrl;
    }
    if (typeof hasCustom === 'boolean') {
      currentHasCustomWallpaper = hasCustom;
      if (!hasCustom && dataUrl === undefined) {
        currentWallpaperDataUrl = '';
      }
    } else if (typeof dataUrl === 'string') {
      currentHasCustomWallpaper = Boolean(dataUrl);
    }
    return reconcile();
  }

  function applyPrefs(nextPrefs) {
    if (disposed) return getState();
    currentPrefs = sanitizePrefs(nextPrefs, currentPrefs);
    return reconcile();
  }

  function getState() {
    const mode = themeObserver ? themeObserver.getMode() : 'light';
    return {
      version: PLUGIN_VERSION,
      active: Boolean(!disposed && currentPrefs.enabled && !yieldedToStudio),
      yieldedToStudio: Boolean(yieldedToStudio),
      themeMode: mode,
      platform,
      hasStyle: Boolean(d.getElementById?.(DOM_IDS.STYLE)),
      hasCustomWallpaper: Boolean(currentHasCustomWallpaper),
      prefs: clonePrefsSnapshot(currentPrefs),
    };
  }

  function teardown() {
    if (disposed) return;
    disposed = true;
    clearPendingBridgePatch();
    for (const [, entry] of pendingBridgeCalls.entries()) {
      (w.clearTimeout || clearTimeout)(entry.timer);
      entry.resolve({ ok: false, reason: 'teardown' });
    }
    pendingBridgeCalls.clear();
    if (w[CDP_BRIDGE_REPLY_KEY] === handleBridgeReply) {
      delete w[CDP_BRIDGE_REPLY_KEY];
    }

    themeObserver?.dispose();
    footerLayout.dispose();
    settingsCard.dispose();
    appearance.clear();
    removeStyleEl();
    if (w[GLOBAL_API_KEY] === api) {
      delete w[GLOBAL_API_KEY];
    }
    if (w[GLOBAL_TEARDOWN_KEY] === teardown) {
      delete w[GLOBAL_TEARDOWN_KEY];
    }
  }

  const api = {
    version: PLUGIN_VERSION,
    applyPrefs,
    setCss,
    setWallpaper,
    getState,
    teardown,
  };

  w[GLOBAL_API_KEY] = api;
  w[GLOBAL_TEARDOWN_KEY] = teardown;

  reconcile();
  return api;
}

if (
  typeof window !== 'undefined' &&
  typeof document !== 'undefined' &&
  !window.__AGY_GRADIENT_NO_AUTOBOOT__
) {
  const boot =
    window.__AGY_GRADIENT_BOOT__ && typeof window.__AGY_GRADIENT_BOOT__ === 'object'
      ? window.__AGY_GRADIENT_BOOT__
      : {};
  installRuntime({
    doc: document,
    win: window,
    initialPrefs: boot.prefs,
    initialCss: typeof boot.css === 'string' ? boot.css : undefined,
    platformOverride: typeof boot.platform === 'string' ? boot.platform : undefined,
    customWallpaperDataUrl:
      typeof boot.customWallpaperDataUrl === 'string' ? boot.customWallpaperDataUrl : undefined,
    hasCustomWallpaper:
      typeof boot.hasCustomWallpaper === 'boolean' ? boot.hasCustomWallpaper : undefined,
  });
}
