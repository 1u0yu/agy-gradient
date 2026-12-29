/**
 * Runtime entry & coordinator for AGY Gradient.
 * Idempotent installer coordinating theme observation, appearance engine, CSS injection,
 * single-row composer footer layout, and graceful AGY Studio coexistence.
 */
import {
  DOM_IDS,
  GLOBAL_API_KEY,
  GLOBAL_TEARDOWN_KEY,
  OWN_ATTR,
  PLUGIN_VERSION,
} from '../shared/constants.mjs';
import { DEFAULT_PREFS, sanitizePrefs } from '../shared/prefs.mjs';
import { createThemeObserver, detectPlatform } from './theme-observer.mjs';
import { createAppearanceController, detectAgyStudioPresent } from './appearance.mjs';
import { createFooterLayoutController } from './footer-layout.mjs';

function clonePrefsSnapshot(prefs) {
  return {
    ...prefs,
    customGradient: {
      ...prefs.customGradient,
      colors: [...prefs.customGradient.colors],
    },
  };
}

export function installRuntime({ doc, win, initialPrefs, initialCss, platformOverride } = {}) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  const w = win || (typeof window !== 'undefined' ? window : null);
  if (!d || !w) return null;

  const existing = w[GLOBAL_API_KEY];
  if (existing && typeof existing.applyPrefs === 'function') {
    if (typeof initialCss === 'string' && typeof existing.setCss === 'function') {
      existing.setCss(initialCss);
    }
    if (initialPrefs !== undefined) {
      existing.applyPrefs(initialPrefs);
    }
    return existing;
  }

  let disposed = false;
  let currentPrefs = sanitizePrefs(initialPrefs, DEFAULT_PREFS);
  let currentCss = typeof initialCss === 'string' ? initialCss : '';
  let yieldedToStudio = false;
  const platform = platformOverride === 'win32' || platformOverride === 'darwin' || platformOverride === 'linux'
    ? platformOverride
    : detectPlatform(w);

  const appearance = createAppearanceController({ doc: d, win: w });
  const footerLayout = createFooterLayoutController({ doc: d, win: w });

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

    const shouldYield = currentPrefs.coexistYieldToStudio !== false && detectAgyStudioPresent(d, w);
    yieldedToStudio = shouldYield;

    if (!currentPrefs.enabled || shouldYield) {
      removeStyleEl();
      appearance.clear();
      footerLayout.disable();
      return getState();
    }

    ensureStyleEl(currentCss);
    const mode = themeObserver ? themeObserver.getMode() : 'light';
    appearance.apply(currentPrefs, mode, platform);
    footerLayout.setEnabled(Boolean(currentPrefs.singleRowComposer));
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
      prefs: clonePrefsSnapshot(currentPrefs),
    };
  }

  function teardown() {
    if (disposed) return;
    disposed = true;
    themeObserver?.dispose();
    footerLayout.dispose();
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
  const boot = window.__AGY_GRADIENT_BOOT__ && typeof window.__AGY_GRADIENT_BOOT__ === 'object'
    ? window.__AGY_GRADIENT_BOOT__
    : {};
  installRuntime({
    doc: document,
    win: window,
    initialPrefs: boot.prefs,
    initialCss: typeof boot.css === 'string' ? boot.css : undefined,
    platformOverride: typeof boot.platform === 'string' ? boot.platform : undefined,
  });
}
