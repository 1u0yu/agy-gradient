/**
 * Shared preferences schema, defaults, catalogs, and strict sanitization for AGY Gradient.
 * Pure L0 module: zero Node builtins, zero DOM side effects.
 */
import {
  CUSTOM_GRADIENT_ID,
  DEFAULT_CUSTOM_GRADIENT,
  GRADIENT_IDS,
  sanitizeCustomGradient,
  sanitizeSavedGradients,
} from './gradients.mjs';

export const ACCENT_CATALOG = Object.freeze([
  Object.freeze({ id: 'default', zh: '默认蓝', en: 'Blue', light: '#2563A8', dark: '#60A5FA' }),
  Object.freeze({ id: 'indigo', zh: '靛青', en: 'Indigo', light: '#4F46E5', dark: '#939DFB' }),
  Object.freeze({ id: 'emerald', zh: '翡翠', en: 'Emerald', light: '#047857', dark: '#34D399' }),
  Object.freeze({ id: 'rose', zh: '玫红', en: 'Rose', light: '#C8153E', dark: '#FB7185' }),
  Object.freeze({ id: 'amber', zh: '琥珀', en: 'Amber', light: '#A84E07', dark: '#FBBF24' }),
  Object.freeze({ id: 'terracotta', zh: '陶红', en: 'Terracotta', light: '#AC4626', dark: '#E88966' }),
  Object.freeze({ id: 'mono', zh: '石墨', en: 'Mono', light: '#18181B', dark: '#D4D4D8' }),
]);

export const RADIUS_CATALOG = Object.freeze([
  Object.freeze({ id: 'compact', zh: '紧凑', en: 'Compact' }),
  Object.freeze({ id: 'default', zh: '标准', en: 'Default' }),
  Object.freeze({ id: 'rounded', zh: '圆润', en: 'Rounded' }),
]);

export const MOTION_CATALOG = Object.freeze([
  Object.freeze({ id: 'full', zh: '完整', en: 'Full' }),
  Object.freeze({ id: 'reduced', zh: '精简', en: 'Reduced' }),
  Object.freeze({ id: 'off', zh: '关闭', en: 'Off' }),
]);

export const GRADIENT_MOTION_CATALOG = Object.freeze([
  Object.freeze({ id: 'off', zh: '关闭', en: 'Off' }),
  Object.freeze({ id: 'flow', zh: '极光流光', en: 'Aurora Flow' }),
  Object.freeze({ id: 'breathe', zh: '柔彩呼吸', en: 'Soft Breathe' }),
]);

export const GRADIENT_MOTION_SPEED_CATALOG = Object.freeze([
  Object.freeze({ id: 'slow', zh: '舒缓', en: 'Slow' }),
  Object.freeze({ id: 'medium', zh: '适中', en: 'Medium' }),
  Object.freeze({ id: 'fast', zh: '灵动', en: 'Brisk' }),
]);

export const CJK_SCALE_CATALOG = Object.freeze([
  Object.freeze({ id: '94.5', zh: '94.5%', en: '94.5%' }),
  Object.freeze({ id: '95', zh: '95%（推荐）', en: '95% (Balanced)' }),
  Object.freeze({ id: '100', zh: '100%（原生）', en: '100% (Native)' }),
]);

const GRADIENT_ID_SET = new Set(GRADIENT_IDS);
const ACCENT_ID_SET = new Set(ACCENT_CATALOG.map((a) => a.id));
const RADIUS_ID_SET = new Set(RADIUS_CATALOG.map((r) => r.id));
const MOTION_ID_SET = new Set(MOTION_CATALOG.map((m) => m.id));
const GRADIENT_MOTION_ID_SET = new Set(GRADIENT_MOTION_CATALOG.map((m) => m.id));
const GRADIENT_MOTION_SPEED_ID_SET = new Set(GRADIENT_MOTION_SPEED_CATALOG.map((s) => s.id));
const CJK_SCALE_SET = new Set(CJK_SCALE_CATALOG.map((c) => c.id));

export const MAX_CUSTOM_WALLPAPER_BYTES = 8 * 1024 * 1024;
export const ALLOWED_WALLPAPER_MIMES = Object.freeze(['image/png', 'image/jpeg', 'image/webp']);

export const DEFAULT_PREFS = Object.freeze({
  schema: 1,
  enabled: true,
  gradient: 'grad-aurora',
  customGradient: DEFAULT_CUSTOM_GRADIENT,
  savedGradients: Object.freeze([]),
  opacity: 50,
  blur: 8,
  dim: 30,
  accent: 'default',
  radius: 'rounded',
  liquidGlass: true,
  singleRowComposer: true,
  motion: 'reduced',
  gradientMotion: 'off',
  gradientMotionSpeed: 'slow',
  cjkFontScale: '95',
  coexistYieldToStudio: true,
  updatedAt: 0,
});

export function clampInt(raw, min, max, fallback) {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function sanitizePrefs(raw, base = DEFAULT_PREFS) {
  const fb = base && typeof base === 'object' ? { ...DEFAULT_PREFS, ...base } : { ...DEFAULT_PREFS };
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};

  const savedGradients = src.savedGradients !== undefined
    ? sanitizeSavedGradients(src.savedGradients)
    : sanitizeSavedGradients(fb.savedGradients);

  const isKnownGradient = (id) =>
    typeof id === 'string' &&
    (GRADIENT_ID_SET.has(id) || savedGradients.some((item) => item.id === id));

  let gradient = isKnownGradient(src.gradient)
    ? src.gradient
    : (isKnownGradient(fb.gradient) ? fb.gradient : CUSTOM_GRADIENT_ID);
  if (!isKnownGradient(gradient)) {
    gradient = DEFAULT_PREFS.gradient;
  }

  return {
    schema: 1,
    enabled: typeof src.enabled === 'boolean' ? src.enabled : Boolean(fb.enabled),
    gradient,
    customGradient: sanitizeCustomGradient(src.customGradient, fb.customGradient),
    savedGradients,
    opacity: clampInt(src.opacity, 0, 100, fb.opacity),
    blur: clampInt(src.blur, 0, 32, fb.blur),
    dim: clampInt(src.dim, 0, 85, fb.dim),
    accent: typeof src.accent === 'string' && ACCENT_ID_SET.has(src.accent)
      ? src.accent
      : fb.accent,
    radius: typeof src.radius === 'string' && RADIUS_ID_SET.has(src.radius)
      ? src.radius
      : fb.radius,
    liquidGlass: typeof src.liquidGlass === 'boolean'
      ? src.liquidGlass
      : Boolean(fb.liquidGlass),
    singleRowComposer: typeof src.singleRowComposer === 'boolean'
      ? src.singleRowComposer
      : Boolean(fb.singleRowComposer),
    motion: typeof src.motion === 'string' && MOTION_ID_SET.has(src.motion)
      ? src.motion
      : fb.motion,
    gradientMotion: typeof src.gradientMotion === 'string' && GRADIENT_MOTION_ID_SET.has(src.gradientMotion)
      ? src.gradientMotion
      : fb.gradientMotion,
    gradientMotionSpeed: typeof src.gradientMotionSpeed === 'string' && GRADIENT_MOTION_SPEED_ID_SET.has(src.gradientMotionSpeed)
      ? src.gradientMotionSpeed
      : fb.gradientMotionSpeed,
    cjkFontScale: typeof src.cjkFontScale === 'string' && CJK_SCALE_SET.has(src.cjkFontScale)
      ? src.cjkFontScale
      : fb.cjkFontScale,
    coexistYieldToStudio: typeof src.coexistYieldToStudio === 'boolean'
      ? src.coexistYieldToStudio
      : Boolean(fb.coexistYieldToStudio),
    updatedAt: typeof src.updatedAt === 'number' && Number.isFinite(src.updatedAt) && src.updatedAt >= 0
      ? Math.round(src.updatedAt)
      : fb.updatedAt,
  };
}
