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
  UNIVERSAL_GLASS_COLORS,
  buildAllGradientCssVars,
  buildGradientGlassVars,
  extractDominantColorsFromPixels,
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

  let paletteCacheKey = '';
  let paletteCacheColors = null;
  let pendingImgEl = null;
  let pendingImgHandler = null;
  let activeWallpaperKey = '';
  let visibilityBound = false;

  function syncPausedAttr(html) {
    if (!html) return;
    const isHidden = Boolean(d?.hidden || d?.visibilityState === 'hidden');
    if (isHidden) {
      html.setAttribute?.(HTML_ATTRS.BG_PAUSED, '1');
    } else {
      html.removeAttribute?.(HTML_ATTRS.BG_PAUSED);
    }
  }

  function handleVisibilityChange() {
    syncPausedAttr(d?.documentElement || null);
  }

  function syncDynamicVisibilityListener(html, active) {
    if (!active) {
      if (visibilityBound && typeof d?.removeEventListener === 'function') {
        try {
          d.removeEventListener('visibilitychange', handleVisibilityChange);
        } catch {
          // Ignore teardown errors on mock/detached documents.
        }
      }
      visibilityBound = false;
      html?.removeAttribute?.(HTML_ATTRS.BG_PAUSED);
      return;
    }

    if (!visibilityBound && typeof d?.addEventListener === 'function') {
      try {
        d.addEventListener('visibilitychange', handleVisibilityChange);
        visibilityBound = true;
      } catch {
        // Ignore on minimal mock documents.
      }
    }
    syncPausedAttr(html);
  }

  function clearDynamicMotionAttrs(html) {
    syncDynamicVisibilityListener(html, false);
    html?.removeAttribute?.(HTML_ATTRS.BG_MOTION);
    html?.removeAttribute?.(HTML_ATTRS.BG_SPEED);
  }

  function detachPendingImgListener() {
    if (pendingImgEl && pendingImgHandler) {
      try {
        pendingImgEl.removeEventListener?.('load', pendingImgHandler);
      } catch {
        // Ignore teardown errors on detached/mock nodes.
      }
    }
    pendingImgEl = null;
    pendingImgHandler = null;
  }

  function fingerprintDataUrl(dataUrl) {
    if (typeof dataUrl !== 'string' || !dataUrl) return '';
    return `${dataUrl.length}:${dataUrl.slice(0, 48)}:${dataUrl.slice(-48)}`;
  }

  function applyGlassVarsOnly(html, colors) {
    if (!html?.style || typeof html.style.setProperty !== 'function') return;
    const spec = { style: 'mesh', angle: 135, colors };
    const vars = {
      ...buildGradientGlassVars(spec, { dark: false }),
      ...buildGradientGlassVars(spec, { dark: true }),
    };
    const entries = Object.entries(vars);
    for (let i = 0; i < entries.length; i += 1) {
      html.style.setProperty(entries[i][0], entries[i][1]);
    }
  }

  function sampleWallpaperPalette(img) {
    if (!d || typeof d.createElement !== 'function' || !img) return null;
    const nw = Number(img.naturalWidth || 0);
    const nh = Number(img.naturalHeight || 0);
    if (nw <= 0 || nh <= 0) return null;
    try {
      const canvas = d.createElement('canvas');
      if (!canvas || typeof canvas.getContext !== 'function') return null;
      const sampleSize = 24;
      canvas.width = sampleSize;
      canvas.height = sampleSize;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx || typeof ctx.drawImage !== 'function' || typeof ctx.getImageData !== 'function') {
        return null;
      }
      ctx.drawImage(img, 0, 0, sampleSize, sampleSize);
      const imageData = ctx.getImageData(0, 0, sampleSize, sampleSize);
      if (!imageData || !imageData.data) return null;
      const res = extractDominantColorsFromPixels(imageData.data, sampleSize, sampleSize);
      return Array.isArray(res?.colors) && res.colors.length >= 2 ? res.colors : null;
    } catch {
      return null;
    }
  }

  function syncCustomWallpaperGlassPalette(html, img, dataUrl) {
    const key = fingerprintDataUrl(dataUrl);
    activeWallpaperKey = key;
    detachPendingImgListener();

    if (key && key === paletteCacheKey && Array.isArray(paletteCacheColors)) {
      applyGlassVarsOnly(html, paletteCacheColors);
      return;
    }

    // Immediate clean universal crystal-silver glass while image decodes (never leaves stale gradient tint)
    applyGlassVarsOnly(html, UNIVERSAL_GLASS_COLORS);

    const runExtract = () => {
      if (activeWallpaperKey !== key) return;
      const extracted = sampleWallpaperPalette(img);
      const resolved = extracted || [...UNIVERSAL_GLASS_COLORS];
      paletteCacheKey = key;
      paletteCacheColors = resolved;
      applyGlassVarsOnly(html, resolved);
    };

    if (img && img.complete && Number(img.naturalWidth || 0) > 0) {
      runExtract();
      return;
    }
    if (img && typeof img.addEventListener === 'function') {
      pendingImgEl = img;
      pendingImgHandler = () => {
        detachPendingImgListener();
        runExtract();
      };
      img.addEventListener('load', pendingImgHandler);
    }
  }

  function removeBackdrop() {
    detachPendingImgListener();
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
    activeWallpaperKey = '';
    clearDynamicMotionAttrs(html);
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
    activeWallpaperKey = '';
    const html = d?.documentElement || null;
    clearDynamicMotionAttrs(html);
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
    html.setAttribute(HTML_ATTRS.GLASS, prefs.liquidGlass !== false ? 'on' : 'off');
    html.setAttribute(HTML_ATTRS.MOTION, prefs.motion);
    html.setAttribute(HTML_ATTRS.SINGLE_ROW, prefs.singleRowComposer ? 'on' : 'off');
    html.setAttribute(HTML_ATTRS.CJK_SCALE, prefs.cjkFontScale);

    if (html.style && typeof html.style.setProperty === 'function') {
      html.style.setProperty(WP_OPACITY_VAR, (prefs.opacity / 100).toFixed(2));
      html.style.setProperty(WP_DIM_VAR, (prefs.dim / 100).toFixed(2));
    }

    if (isCustomWallpaperId(prefs.gradient) && isValidWallpaperDataUrl(customWallpaperDataUrl)) {
      clearDynamicMotionAttrs(html);
      html.style?.removeProperty?.('--ag-grad-bg-light');
      html.style?.removeProperty?.('--ag-grad-bg-dark');
      html.style?.removeProperty?.('--ag-grad-bg-alt-light');
      html.style?.removeProperty?.('--ag-grad-bg-alt-dark');
      html.style?.setProperty?.(WP_BLUR_VAR, `${prefs.blur}px`);
      html.setAttribute(HTML_ATTRS.WALLPAPER, 'on');
      html.setAttribute(HTML_ATTRS.WALLPAPER_MODE, 'custom');
      html.setAttribute(HTML_ATTRS.GRADIENT_ID, CUSTOM_WALLPAPER_ID);
      const nodes = ensureBg(d);
      setBackdropImageSrc(nodes?.img, customWallpaperDataUrl);
      syncCustomWallpaperGlassPalette(html, nodes?.img, customWallpaperDataUrl);
    } else if (isActiveGradientId(prefs.gradient, prefs.savedGradients)) {
      activeWallpaperKey = '';
      detachPendingImgListener();
      const spec = resolveGradientSpec(prefs.gradient, prefs.customGradient, prefs.savedGradients);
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
        const effectiveBgMotion =
          prefs.motion !== 'off' &&
          (prefs.gradientMotion === 'flow' || prefs.gradientMotion === 'breathe')
            ? prefs.gradientMotion
            : 'off';
        if (effectiveBgMotion !== 'off') {
          html.setAttribute(HTML_ATTRS.BG_MOTION, effectiveBgMotion);
          html.setAttribute(HTML_ATTRS.BG_SPEED, prefs.gradientMotionSpeed);
          syncDynamicVisibilityListener(html, true);
        } else {
          clearDynamicMotionAttrs(html);
        }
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
