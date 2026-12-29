/**
 * Pure-DOM appearance controller for AGY Gradient.
 * Manages root data attributes, CSS custom properties, and the backdrop/scrim layer
 * for both pure-CSS gradients and user-uploaded custom wallpapers.
 */
import {
  AGY_STUDIO_MARKERS,
  DOM_IDS,
  HTML_ATTRS,
  OWN_ATTR,
} from '../shared/constants.mjs';
import {
  CUSTOM_WALLPAPER_ID,
  GRADIENT_CSS_VAR_KEYS,
  buildAllGradientCssVars,
  isActiveGradientId,
  isCustomWallpaperId,
  resolveGradientSpec,
} from '../shared/gradients.mjs';
import { sanitizePrefs } from '../shared/prefs.mjs';

const WP_OPACITY_VAR = '--ag-wp-opacity';
const WP_DIM_VAR = '--ag-wp-dim';
const WP_BLUR_VAR = '--ag-wp-blur';
const HTML_ATTR_VALUES = Object.freeze(Object.values(HTML_ATTRS));

function isValidWallpaperDataUrl(raw) {
  return typeof raw === 'string' && raw.length > 11 && /^data:image\/(?!svg)/i.test(raw);
}

function setBackdropImageSrc(img, dataUrl) {
  if (!img) return;
  if (dataUrl) {
    if (img.getAttribute?.('src') !== dataUrl) {
      img.setAttribute('src', dataUrl);
    }
    if (img.src !== dataUrl) {
      try {
        img.src = dataUrl;
      } catch {
        // Ignore read-only mock properties.
      }
    }
    return;
  }
  if (img.hasAttribute?.('src')) {
    img.removeAttribute('src');
  }
  if (img.src) {
    try {
      img.src = '';
    } catch {
      // Ignore read-only mock properties.
    }
  }
}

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

export function ensureBg(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d || !d.body || typeof d.createElement !== 'function') return null;

  let bg = d.getElementById?.(DOM_IDS.BG) || null;
  if (!bg) {
    bg = d.createElement('div');
    bg.id = DOM_IDS.BG;
  }
  bg.setAttribute(OWN_ATTR, '1');
  bg.setAttribute('aria-hidden', 'true');

  let img = d.getElementById?.(DOM_IDS.BG_IMG) || null;
  if (!img) {
    img = d.createElement('img');
    img.id = DOM_IDS.BG_IMG;
  }
  img.setAttribute(OWN_ATTR, '1');
  img.setAttribute('alt', '');
  img.setAttribute('aria-hidden', 'true');
  img.setAttribute('decoding', 'async');

  let scrim = d.getElementById?.(DOM_IDS.SCRIM) || null;
  if (!scrim) {
    scrim = d.createElement('div');
    scrim.id = DOM_IDS.SCRIM;
  }
  scrim.setAttribute(OWN_ATTR, '1');
  scrim.setAttribute('aria-hidden', 'true');

  if (img.parentNode !== bg || bg.firstChild !== img) {
    bg.insertBefore(img, bg.firstChild || null);
  }
  if (scrim.parentNode !== bg || bg.children?.[bg.children.length - 1] !== scrim) {
    bg.appendChild(scrim);
  }
  if (bg.parentNode !== d.body || d.body.firstChild !== bg) {
    d.body.insertBefore(bg, d.body.firstChild || null);
  }

  return { bg, img, scrim };
}

export function createAppearanceController({ doc, win } = {}) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  const w = win || (typeof window !== 'undefined' ? window : null);

  function removeBackdrop() {
    if (!d || typeof d.getElementById !== 'function') return;
    const bg = d.getElementById(DOM_IDS.BG);
    if (bg && typeof bg.remove === 'function') bg.remove();
    const orphanImg = d.getElementById(DOM_IDS.BG_IMG);
    if (orphanImg && typeof orphanImg.remove === 'function') orphanImg.remove();
    const orphanScrim = d.getElementById(DOM_IDS.SCRIM);
    if (orphanScrim && typeof orphanScrim.remove === 'function') orphanScrim.remove();
  }

  function clearGradientVars(html) {
    if (html?.style && typeof html.style.removeProperty === 'function') {
      for (let i = 0; i < GRADIENT_CSS_VAR_KEYS.length; i += 1) {
        html.style.removeProperty(GRADIENT_CSS_VAR_KEYS[i]);
      }
    }
  }

  function clearBackdropLayer(html) {
    if (html) {
      clearGradientVars(html);
      html.style?.removeProperty?.(WP_BLUR_VAR);
      html.removeAttribute?.(HTML_ATTRS.WALLPAPER);
      html.removeAttribute?.(HTML_ATTRS.WALLPAPER_MODE);
      html.removeAttribute?.(HTML_ATTRS.GRADIENT_ID);
    }
    removeBackdrop();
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
        html.style.removeProperty(WP_BLUR_VAR);
        clearGradientVars(html);
      }
    }
    removeBackdrop();
  }

  function apply(rawPrefs, themeMode, platform, customWallpaperDataUrl = '') {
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

    if (isCustomWallpaperId(prefs.gradient) && isValidWallpaperDataUrl(customWallpaperDataUrl)) {
      clearGradientVars(html);
      html.style?.setProperty?.(WP_BLUR_VAR, `${prefs.blur}px`);
      html.setAttribute(HTML_ATTRS.WALLPAPER, 'on');
      html.setAttribute(HTML_ATTRS.WALLPAPER_MODE, 'custom');
      html.setAttribute(HTML_ATTRS.GRADIENT_ID, CUSTOM_WALLPAPER_ID);
      const nodes = ensureBg(d);
      setBackdropImageSrc(nodes?.img, customWallpaperDataUrl);
    } else if (isActiveGradientId(prefs.gradient)) {
      const spec = resolveGradientSpec(prefs.gradient, prefs.customGradient);
      if (spec) {
        html.style?.removeProperty?.(WP_BLUR_VAR);
        const cssVars = buildAllGradientCssVars(spec);
        if (html.style && typeof html.style.setProperty === 'function') {
          const entries = Object.entries(cssVars);
          for (let i = 0; i < entries.length; i += 1) {
            html.style.setProperty(entries[i][0], entries[i][1]);
          }
        }
        html.setAttribute(HTML_ATTRS.WALLPAPER, 'on');
        html.setAttribute(HTML_ATTRS.WALLPAPER_MODE, 'gradient');
        html.setAttribute(HTML_ATTRS.GRADIENT_ID, prefs.gradient);
        const nodes = ensureBg(d);
        setBackdropImageSrc(nodes?.img, '');
      } else {
        clearBackdropLayer(html);
      }
    } else {
      clearBackdropLayer(html);
    }

    return { applied: true, yieldedToStudio: false };
  }

  return { apply, clear };
}
