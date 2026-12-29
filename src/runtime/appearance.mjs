/**
 * Pure-DOM appearance controller for AGY Gradient.
 * Manages root data attributes, CSS custom properties, and the gradient backdrop/scrim layer.
 */
import {
  AGY_STUDIO_MARKERS,
  DOM_IDS,
  HTML_ATTRS,
  OWN_ATTR,
} from '../shared/constants.mjs';
import {
  GRADIENT_CSS_VAR_KEYS,
  buildAllGradientCssVars,
  isActiveGradientId,
  resolveGradientSpec,
} from '../shared/gradients.mjs';
import { sanitizePrefs } from '../shared/prefs.mjs';

const WP_OPACITY_VAR = '--ag-wp-opacity';
const WP_DIM_VAR = '--ag-wp-dim';
const HTML_ATTR_VALUES = Object.freeze(Object.values(HTML_ATTRS));

export function detectAgyStudioPresent(doc, win) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  const w = win || (typeof window !== 'undefined' ? window : null);

  if (w && typeof w[AGY_STUDIO_MARKERS.GLOBAL_RPC] === 'function') return true;
  if (d && typeof d.getElementById === 'function') {
    if (d.getElementById(AGY_STUDIO_MARKERS.BG_ID)) return true;
    if (d.getElementById(AGY_STUDIO_MARKERS.SETTINGS_ID)) return true;
  }
  if (d?.documentElement?.hasAttribute?.(AGY_STUDIO_MARKERS.HTML_WALLPAPER_ATTR)) {
    return true;
  }
  return false;
}

export function createAppearanceController({ doc, win } = {}) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  const w = win || (typeof window !== 'undefined' ? window : null);

  function removeBackdrop() {
    if (!d || typeof d.getElementById !== 'function') return;
    const bg = d.getElementById(DOM_IDS.BG);
    if (bg && typeof bg.remove === 'function') bg.remove();
    const orphanScrim = d.getElementById(DOM_IDS.SCRIM);
    if (orphanScrim && typeof orphanScrim.remove === 'function') orphanScrim.remove();
  }

  function clearGradientLayer(html) {
    if (html) {
      if (html.style && typeof html.style.removeProperty === 'function') {
        for (let i = 0; i < GRADIENT_CSS_VAR_KEYS.length; i += 1) {
          html.style.removeProperty(GRADIENT_CSS_VAR_KEYS[i]);
        }
      }
      html.removeAttribute?.(HTML_ATTRS.WALLPAPER);
      html.removeAttribute?.(HTML_ATTRS.GRADIENT_ID);
    }
    removeBackdrop();
  }

  function ensureBackdrop() {
    if (!d || !d.body || typeof d.createElement !== 'function') return;
    let bg = d.getElementById?.(DOM_IDS.BG) || null;
    if (!bg) {
      bg = d.createElement('div');
      bg.id = DOM_IDS.BG;
    }
    bg.setAttribute(OWN_ATTR, '1');
    bg.setAttribute('aria-hidden', 'true');

    let scrim = d.getElementById?.(DOM_IDS.SCRIM) || null;
    if (!scrim) {
      scrim = d.createElement('div');
      scrim.id = DOM_IDS.SCRIM;
    }
    scrim.setAttribute(OWN_ATTR, '1');
    scrim.setAttribute('aria-hidden', 'true');

    if (scrim.parentNode !== bg) {
      bg.appendChild(scrim);
    }
    if (bg.parentNode !== d.body || d.body.firstChild !== bg) {
      d.body.insertBefore(bg, d.body.firstChild || null);
    }
  }

  function clear() {
    const html = d?.documentElement || null;
    if (html) {
      for (let i = 0; i < HTML_ATTR_VALUES.length; i += 1) {
        html.removeAttribute?.(HTML_ATTR_VALUES[i]);
      }
      if (html.style && typeof html.style.removeProperty === 'function') {
        html.style.removeProperty(WP_OPACITY_VAR);
        html.style.removeProperty(WP_DIM_VAR);
        for (let i = 0; i < GRADIENT_CSS_VAR_KEYS.length; i += 1) {
          html.style.removeProperty(GRADIENT_CSS_VAR_KEYS[i]);
        }
      }
    }
    removeBackdrop();
  }

  function apply(rawPrefs, themeMode, platform) {
    const prefs = sanitizePrefs(rawPrefs);
    const yieldedToStudio = prefs.coexistYieldToStudio !== false && detectAgyStudioPresent(d, w);
    if (!prefs.enabled || yieldedToStudio) {
      clear();
      return { applied: false, yieldedToStudio };
    }

    const html = d?.documentElement || null;
    if (!html) return { applied: false, yieldedToStudio: false };

    const normalizedTheme = themeMode === 'dark' ? 'dark' : 'light';
    const normalizedPlatform = platform === 'win32' || platform === 'darwin' ? platform : 'linux';

    html.setAttribute(HTML_ATTRS.ACTIVE, 'on');
    html.setAttribute(HTML_ATTRS.THEME, normalizedTheme);
    html.setAttribute(HTML_ATTRS.PLATFORM, normalizedPlatform);
    html.setAttribute(HTML_ATTRS.ACCENT, prefs.accent);
    html.setAttribute(HTML_ATTRS.RADIUS, prefs.radius);
    html.setAttribute(HTML_ATTRS.MOTION, prefs.motion);
    html.setAttribute(HTML_ATTRS.SINGLE_ROW, prefs.singleRowComposer ? 'on' : 'off');
    html.setAttribute(HTML_ATTRS.CJK_SCALE, prefs.cjkFontScale);

    if (html.style && typeof html.style.setProperty === 'function') {
      html.style.setProperty(WP_OPACITY_VAR, (prefs.opacity / 100).toFixed(2));
      html.style.setProperty(WP_DIM_VAR, (prefs.dim / 100).toFixed(2));
    }

    if (isActiveGradientId(prefs.gradient)) {
      const spec = resolveGradientSpec(prefs.gradient, prefs.customGradient);
      if (spec) {
        const cssVars = buildAllGradientCssVars(spec);
        if (html.style && typeof html.style.setProperty === 'function') {
          const entries = Object.entries(cssVars);
          for (let i = 0; i < entries.length; i += 1) {
            html.style.setProperty(entries[i][0], entries[i][1]);
          }
        }
        html.setAttribute(HTML_ATTRS.WALLPAPER, 'on');
        html.setAttribute(HTML_ATTRS.GRADIENT_ID, prefs.gradient);
        ensureBackdrop();
      } else {
        clearGradientLayer(html);
      }
    } else {
      clearGradientLayer(html);
    }

    return { applied: true, yieldedToStudio: false };
  }

  return { apply, clear };
}
