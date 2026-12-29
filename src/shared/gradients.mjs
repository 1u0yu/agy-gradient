/**
 * Pure-CSS Mesh / Linear / Radial Gradient & Prism Liquid Glass Optical Engine.
 * Zero Node builtins, zero DOM access, zero bundled images, zero CSS injection vectors.
 */

export const CUSTOM_GRADIENT_ID = 'grad-custom';
export const CUSTOM_WALLPAPER_ID = 'custom-image';
export const SOLID_GRADIENT_ID = 'none';

export const GRADIENT_STYLES = Object.freeze(['mesh', 'linear', 'radial']);
const GRADIENT_STYLE_SET = new Set(GRADIENT_STYLES);

const makePreset = (id, zh, en, colors, angle = 135, style = 'mesh') =>
  Object.freeze({ id, zh, en, style, angle, colors: Object.freeze([...colors]) });

export const GRADIENT_CATALOG = Object.freeze([
  makePreset('grad-aurora', '极光霓彩', 'Aurora Mesh', ['#38BDF8', '#A78BFA', '#F472B6']),
  makePreset('grad-glacier', '冰川蔚蓝', 'Glacier Mist', ['#38BDF8', '#818CF8', '#67E8F9']),
  makePreset('grad-twilight', '暮霞柔紫', 'Twilight Veil', ['#8B5CF6', '#F472B6', '#6366F1']),
  makePreset('grad-mint', '薄荷晨露', 'Morning Mint', ['#34D399', '#38BDF8', '#2DD4BF']),
  makePreset('grad-abyss', '星曜深海', 'Deep Sapphire', ['#3B82F6', '#4F46E5', '#06B6D4']),
  makePreset('grad-sunset', '落日橘海', 'Amber Sunset', ['#FB923C', '#F43F5E', '#A855F7']),
  makePreset('grad-sakura', '樱吹雪雾', 'Sakura Mist', ['#F472B6', '#FDBA74', '#C084FC']),
  makePreset('grad-forest', '森屿秘境', 'Emerald Canopy', ['#10B981', '#84CC16', '#0EA5E9']),
  makePreset('grad-champagne', '流金琥珀', 'Champagne Gold', ['#F59E0B', '#E07A5F', '#FDE68A']),
  makePreset('grad-cyber', '赛博霓虹', 'Cyber Prism', ['#06B6D4', '#EC4899', '#7C3AED']),
  makePreset('grad-ocean', '蔚蓝海岸', 'Pacific Coast', ['#0284C7', '#14B8A6', '#38BDF8']),
  makePreset('grad-graphite', '水墨微光', 'Graphite Glow', ['#64748B', '#94A3B8', '#D4A373']),
]);

const CATALOG_BY_ID = new Map(GRADIENT_CATALOG.map((preset) => [preset.id, preset]));

export const GRADIENT_IDS = Object.freeze([
  SOLID_GRADIENT_ID,
  ...GRADIENT_CATALOG.map((g) => g.id),
  CUSTOM_GRADIENT_ID,
  CUSTOM_WALLPAPER_ID,
]);

export const DEFAULT_CUSTOM_GRADIENT = Object.freeze({
  style: 'mesh',
  angle: 135,
  colors: Object.freeze(['#38BDF8', '#A78BFA', '#F472B6']),
});

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const WHITE_RGB = [255, 255, 255];
const DARK_CANVAS_RGB = [8, 12, 22];
const DARK_GLASS_RGB = [15, 19, 31];
const DARK_PANEL_RGB = [14, 17, 28];
const DARK_LENS_RGB = [34, 39, 54];

export const GRADIENT_CSS_VAR_KEYS = Object.freeze([
  '--ag-grad-bg-light',
  '--ag-grad-bg-dark',
  '--ag-grad-sidebar-sticky-light',
  '--ag-grad-sidebar-sticky-dark',
  '--ag-grad-glass-bg-light',
  '--ag-grad-glass-panel-light',
  '--ag-grad-glass-bubble-light',
  '--ag-grad-glass-dock-bg-light',
  '--ag-grad-glass-dock-rim-light',
  '--ag-grad-glass-dock-shadow-light',
  '--ag-grad-glass-pill-bg-light',
  '--ag-grad-glass-pill-hover-light',
  '--ag-grad-glass-pill-shadow-light',
  '--ag-grad-glass-rim-light',
  '--ag-grad-glass-shadow-light',
  '--ag-grad-glass-trough-bg-light',
  '--ag-grad-glass-trough-rim-light',
  '--ag-grad-glass-lens-bg-light',
  '--ag-grad-glass-lens-rim-light',
  '--ag-grad-glass-lens-shadow-light',
  '--ag-grad-glass-hairline-light',
  '--ag-grad-glass-bg-dark',
  '--ag-grad-glass-panel-dark',
  '--ag-grad-glass-bubble-dark',
  '--ag-grad-glass-dock-bg-dark',
  '--ag-grad-glass-dock-rim-dark',
  '--ag-grad-glass-dock-shadow-dark',
  '--ag-grad-glass-pill-bg-dark',
  '--ag-grad-glass-pill-hover-dark',
  '--ag-grad-glass-pill-shadow-dark',
  '--ag-grad-glass-rim-dark',
  '--ag-grad-glass-shadow-dark',
  '--ag-grad-glass-trough-bg-dark',
  '--ag-grad-glass-trough-rim-dark',
  '--ag-grad-glass-lens-bg-dark',
  '--ag-grad-glass-lens-rim-dark',
  '--ag-grad-glass-lens-shadow-dark',
]);

export function isActiveGradientId(id) {
  return typeof id === 'string' && (id === CUSTOM_GRADIENT_ID || CATALOG_BY_ID.has(id));
}

export function isCustomWallpaperId(id) {
  return id === CUSTOM_WALLPAPER_ID;
}

export function normalizeHexColor(raw, fallback = '') {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return fallback;
  if (trimmed.length === 4) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return trimmed.toUpperCase();
}

export function hexToRgb(hex) {
  const norm = normalizeHexColor(hex, '#000000');
  const n = Number.parseInt(norm.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function clampAngle(raw, fallback) {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(360, Math.round(n)));
}

function sanitizeColorList(raw, fallbackColors) {
  if (Array.isArray(raw)) {
    const valid = [];
    for (const entry of raw) {
      const norm = normalizeHexColor(entry, '');
      if (norm) valid.push(norm);
      if (valid.length === 3) break;
    }
    if (valid.length >= 2) return valid;
  }
  const fb = [];
  if (Array.isArray(fallbackColors)) {
    for (const entry of fallbackColors) {
      const norm = normalizeHexColor(entry, '');
      if (norm) fb.push(norm);
      if (fb.length === 3) break;
    }
  }
  return fb.length >= 2 ? fb : [...DEFAULT_CUSTOM_GRADIENT.colors];
}

export function sanitizeCustomGradient(raw, fallback = DEFAULT_CUSTOM_GRADIENT) {
  const fb = fallback && typeof fallback === 'object' && !Array.isArray(fallback)
    ? fallback
    : DEFAULT_CUSTOM_GRADIENT;
  const fbStyle = GRADIENT_STYLE_SET.has(fb.style) ? fb.style : DEFAULT_CUSTOM_GRADIENT.style;
  const fbAngle = clampAngle(fb.angle, DEFAULT_CUSTOM_GRADIENT.angle);
  const fbColors = sanitizeColorList(fb.colors, DEFAULT_CUSTOM_GRADIENT.colors);
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};

  return {
    style: GRADIENT_STYLE_SET.has(src.style) ? src.style : fbStyle,
    angle: clampAngle(src.angle, fbAngle),
    colors: sanitizeColorList(src.colors, fbColors),
  };
}

export function resolveGradientSpec(gradientId, customGrad = DEFAULT_CUSTOM_GRADIENT) {
  if (gradientId === CUSTOM_GRADIENT_ID) {
    return { id: CUSTOM_GRADIENT_ID, ...sanitizeCustomGradient(customGrad) };
  }
  return CATALOG_BY_ID.get(gradientId) || null;
}

function mixRgb(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function rgbCss(rgb) {
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

function rgbaCss(rgb, alpha) {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Number(alpha).toFixed(2)})`;
}

function rotatePoint(x, y, deltaDeg) {
  if (deltaDeg === 0) return [x, y];
  const rad = (deltaDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = x - 50;
  const dy = y - 50;
  const rx = Math.max(6, Math.min(94, Math.round(50 + dx * cos - dy * sin)));
  const ry = Math.max(6, Math.min(94, Math.round(50 + dx * sin + dy * cos)));
  return [rx, ry];
}

export function buildGradientLayersCss(spec, { dark = false } = {}) {
  if (!spec || typeof spec !== 'object') return '';
  const { style, angle, colors } = sanitizeCustomGradient(spec);
  const rgbs = colors.map(hexToRgb);
  const c0 = rgbs[0];
  const c1 = rgbs[1];
  const c2 = rgbs[2] || mixRgb(c0, c1, 0.5);
  const c3 = rgbs[2] ? mixRgb(c0, c2, 0.5) : mixRgb(c1, c0, 0.35);

  if (style === 'linear') {
    const stops = rgbs.map((rgb) =>
      dark ? mixRgb(DARK_CANVAS_RGB, rgb, 0.30) : mixRgb(rgb, WHITE_RGB, 0.54)
    );
    if (stops.length === 2) {
      return `linear-gradient(${angle}deg, ${rgbCss(stops[0])} 0%, ${rgbCss(stops[1])} 100%)`;
    }
    return `linear-gradient(${angle}deg, ${rgbCss(stops[0])} 0%, ${rgbCss(stops[1])} 52%, ${rgbCss(stops[2])} 100%)`;
  }

  const delta = angle - 135;

  if (style === 'radial') {
    const [fx, fy] = rotatePoint(24, 22, delta);
    const [sx, sy] = rotatePoint(78, 80, delta);
    const base0 = dark ? mixRgb(DARK_CANVAS_RGB, c0, 0.12) : mixRgb(c0, WHITE_RGB, 0.85);
    const base1 = dark ? mixRgb(DARK_CANVAS_RGB, c2, 0.13) : mixRgb(c2, WHITE_RGB, 0.86);
    const [a0, a1, a2] = dark ? [0.44, 0.22, 0.36] : [0.66, 0.34, 0.56];
    return [
      `radial-gradient(78% 74% at ${fx}% ${fy}%, ${rgbaCss(c0, a0)} 0%, ${rgbaCss(c1, a1)} 52%, ${rgbaCss(c1, 0)} 82%)`,
      `radial-gradient(72% 70% at ${sx}% ${sy}%, ${rgbaCss(c2, a2)} 0%, ${rgbaCss(c2, 0)} 76%)`,
      `linear-gradient(${angle}deg, ${rgbCss(base0)} 0%, ${rgbCss(base1)} 100%)`,
    ].join(', ');
  }

  const [p0x, p0y] = rotatePoint(14, 18, delta);
  const [p1x, p1y] = rotatePoint(86, 16, delta);
  const [p2x, p2y] = rotatePoint(74, 86, delta);
  const [p3x, p3y] = rotatePoint(22, 84, delta);

  const [a0, a1, a2, a3] = dark ? [0.44, 0.42, 0.36, 0.34] : [0.66, 0.62, 0.56, 0.54];
  const base0 = dark ? mixRgb(DARK_CANVAS_RGB, c0, 0.11) : mixRgb(c0, WHITE_RGB, 0.85);
  const base1 = dark ? mixRgb(DARK_CANVAS_RGB, c1, 0.12) : mixRgb(c1, WHITE_RGB, 0.87);
  const base2 = dark ? mixRgb(DARK_CANVAS_RGB, c2, 0.13) : mixRgb(c2, WHITE_RGB, 0.84);

  return [
    `radial-gradient(64% 62% at ${p0x}% ${p0y}%, ${rgbaCss(c0, a0)} 0%, ${rgbaCss(c0, 0)} 68%)`,
    `radial-gradient(60% 60% at ${p1x}% ${p1y}%, ${rgbaCss(c1, a1)} 0%, ${rgbaCss(c1, 0)} 66%)`,
    `radial-gradient(56% 58% at ${p2x}% ${p2y}%, ${rgbaCss(c2, a2)} 0%, ${rgbaCss(c2, 0)} 68%)`,
    `radial-gradient(58% 58% at ${p3x}% ${p3y}%, ${rgbaCss(c3, a3)} 0%, ${rgbaCss(c3, 0)} 68%)`,
    `linear-gradient(${angle}deg, ${rgbCss(base0)} 0%, ${rgbCss(base1)} 52%, ${rgbCss(base2)} 100%)`,
  ].join(', ');
}

export function buildGradientGlassVars(spec, { dark = false } = {}) {
  if (!spec || typeof spec !== 'object') return {};
  const { colors } = sanitizeCustomGradient(spec);
  const cStart = hexToRgb(colors[0]);
  const cEnd = hexToRgb(colors[colors.length - 1]);
  const cMid = mixRgb(cStart, cEnd, 0.5);

  if (dark) {
    const deepA = mixRgb(DARK_GLASS_RGB, cStart, 0.15);
    const deepB = mixRgb(DARK_GLASS_RGB, cEnd, 0.15);
    const panelA = mixRgb(DARK_PANEL_RGB, cStart, 0.13);
    const panelB = mixRgb(DARK_PANEL_RGB, cEnd, 0.13);
    const troughA = mixRgb(DARK_CANVAS_RGB, cStart, 0.10);
    const troughB = mixRgb(DARK_CANVAS_RGB, cEnd, 0.10);
    const lensA = mixRgb(DARK_LENS_RGB, cStart, 0.20);
    const lensB = mixRgb(DARK_LENS_RGB, cEnd, 0.20);
    const topHi = mixRgb(WHITE_RGB, cStart, 0.14);
    const stickyDark = mixRgb(DARK_PANEL_RGB, cStart, 0.14);
    return {
      '--ag-grad-sidebar-sticky-dark': rgbaCss(stickyDark, 0.94),
      '--ag-grad-glass-bg-dark': `linear-gradient(135deg, ${rgbaCss(deepA, 0.78)} 0%, rgba(20, 24, 38, 0.72) 50%, ${rgbaCss(deepB, 0.78)} 100%)`,
      '--ag-grad-glass-panel-dark': `linear-gradient(135deg, ${rgbaCss(panelA, 0.84)} 0%, rgba(18, 22, 34, 0.80) 50%, ${rgbaCss(panelB, 0.84)} 100%)`,
      '--ag-grad-glass-bubble-dark': `linear-gradient(135deg, ${rgbaCss(cStart, 0.14)} 0%, rgba(255, 255, 255, 0.04) 50%, ${rgbaCss(cEnd, 0.14)} 100%)`,
      '--ag-grad-glass-dock-bg-dark': `linear-gradient(135deg, ${rgbaCss(deepA, 0.74)} 0%, rgba(18, 22, 36, 0.68) 50%, ${rgbaCss(deepB, 0.74)} 100%)`,
      '--ag-grad-glass-dock-rim-dark': `inset 0 1.5px 0 ${rgbaCss(topHi, 0.30)}, inset 1.5px 0 0 ${rgbaCss(cStart, 0.48)}, inset -1.5px 0 0 ${rgbaCss(cEnd, 0.48)}, 0 0 0 1px ${rgbaCss(cEnd, 0.20)}`,
      '--ag-grad-glass-dock-shadow-dark': `0 12px 28px -6px rgba(0, 0, 0, 0.64), -3px 3px 16px -4px ${rgbaCss(cStart, 0.20)}, 3px 3px 16px -4px ${rgbaCss(cEnd, 0.22)}`,
      '--ag-grad-glass-pill-bg-dark': `linear-gradient(135deg, ${rgbaCss(cStart, 0.14)} 0%, rgba(255, 255, 255, 0.08) 50%, ${rgbaCss(cEnd, 0.16)} 100%)`,
      '--ag-grad-glass-pill-hover-dark': `linear-gradient(135deg, ${rgbaCss(cStart, 0.22)} 0%, rgba(255, 255, 255, 0.13) 50%, ${rgbaCss(cEnd, 0.24)} 100%)`,
      '--ag-grad-glass-pill-shadow-dark': `inset 0 1.5px 0 ${rgbaCss(topHi, 0.28)}, inset 1.5px 0 0 ${rgbaCss(cStart, 0.44)}, inset -1.5px 0 0 ${rgbaCss(cEnd, 0.44)}, 0 3px 10px rgba(0, 0, 0, 0.34), 0 0 0 1px ${rgbaCss(cEnd, 0.18)}`,
      '--ag-grad-glass-rim-dark': `inset 0 1.5px 0 ${rgbaCss(topHi, 0.30)}, inset 1.5px 0 0 ${rgbaCss(cStart, 0.46)}, inset -1.5px 0 0 ${rgbaCss(cEnd, 0.46)}, inset 0 -1px 0 ${rgbaCss(cMid, 0.24)}`,
      '--ag-grad-glass-shadow-dark': `0 14px 32px -8px rgba(0, 0, 0, 0.68), -3px 5px 18px -6px ${rgbaCss(cStart, 0.20)}, 3px 5px 18px -6px ${rgbaCss(cEnd, 0.22)}`,
      '--ag-grad-glass-trough-bg-dark': `linear-gradient(135deg, ${rgbaCss(troughA, 0.56)} 0%, rgba(8, 11, 20, 0.44) 50%, ${rgbaCss(troughB, 0.56)} 100%)`,
      '--ag-grad-glass-trough-rim-dark': `inset 0 1.5px 3px rgba(0, 0, 0, 0.56), inset 1px 0 0 ${rgbaCss(cStart, 0.26)}, inset -1px 0 0 ${rgbaCss(cEnd, 0.26)}, inset 0 0 0 1px ${rgbaCss(cEnd, 0.14)}`,
      '--ag-grad-glass-lens-bg-dark': `linear-gradient(135deg, ${rgbaCss(lensA, 0.88)} 0%, rgba(40, 46, 66, 0.88) 50%, ${rgbaCss(lensB, 0.88)} 100%)`,
      '--ag-grad-glass-lens-rim-dark': `inset 0 1.5px 0 ${rgbaCss(topHi, 0.36)}, inset 1.5px 0 0 ${rgbaCss(cStart, 0.56)}, inset -1.5px 0 0 ${rgbaCss(cEnd, 0.56)}, inset 0 -1px 0 rgba(0, 0, 0, 0.38)`,
      '--ag-grad-glass-lens-shadow-dark': `0 4px 12px -2px rgba(0, 0, 0, 0.48), -2px 2px 10px -2px ${rgbaCss(cStart, 0.24)}, 2px 2px 10px -2px ${rgbaCss(cEnd, 0.24)}`,
    };
  }

  const softA = mixRgb(cStart, WHITE_RGB, 0.87);
  const softB = mixRgb(cEnd, WHITE_RGB, 0.87);
  const stickyLight = mixRgb(cStart, WHITE_RGB, 0.84);
  const panelA = mixRgb(cStart, WHITE_RGB, 0.89);
  const panelB = mixRgb(cEnd, WHITE_RGB, 0.89);
  const hoverA = mixRgb(cStart, WHITE_RGB, 0.84);
  const hoverB = mixRgb(cEnd, WHITE_RGB, 0.84);
  const lensA = mixRgb(cStart, WHITE_RGB, 0.92);
  const lensB = mixRgb(cEnd, WHITE_RGB, 0.92);

  return {
    '--ag-grad-sidebar-sticky-light': rgbaCss(stickyLight, 0.93),
    '--ag-grad-glass-bg-light': `linear-gradient(135deg, ${rgbaCss(softA, 0.78)} 0%, rgba(255, 255, 255, 0.74) 50%, ${rgbaCss(softB, 0.76)} 100%)`,
    '--ag-grad-glass-panel-light': `linear-gradient(135deg, ${rgbaCss(panelA, 0.84)} 0%, rgba(255, 255, 255, 0.82) 50%, ${rgbaCss(panelB, 0.84)} 100%)`,
    '--ag-grad-glass-bubble-light': `linear-gradient(135deg, ${rgbaCss(softA, 0.44)} 0%, rgba(255, 255, 255, 0.30) 50%, ${rgbaCss(softB, 0.40)} 100%)`,
    '--ag-grad-glass-dock-bg-light': `linear-gradient(135deg, ${rgbaCss(softA, 0.74)} 0%, rgba(255, 255, 255, 0.70) 50%, ${rgbaCss(softB, 0.72)} 100%)`,
    '--ag-grad-glass-dock-rim-light': `inset 0 1.5px 0 rgba(255, 255, 255, 0.99), inset 1.5px 0 0 ${rgbaCss(cStart, 0.46)}, inset -1.5px 0 0 ${rgbaCss(cEnd, 0.46)}, 0 0 0 1px ${rgbaCss(cMid, 0.16)}`,
    '--ag-grad-glass-dock-shadow-light': `0 10px 24px -6px ${rgbaCss(cStart, 0.18)}, 0 8px 20px -6px ${rgbaCss(cEnd, 0.18)}, 0 2px 8px -2px rgba(15, 32, 68, 0.07)`,
    '--ag-grad-glass-pill-bg-light': `linear-gradient(135deg, ${rgbaCss(softA, 0.70)} 0%, rgba(255, 255, 255, 0.62) 50%, ${rgbaCss(softB, 0.68)} 100%)`,
    '--ag-grad-glass-pill-hover-light': `linear-gradient(135deg, ${rgbaCss(hoverA, 0.88)} 0%, rgba(255, 255, 255, 0.86) 50%, ${rgbaCss(hoverB, 0.88)} 100%)`,
    '--ag-grad-glass-pill-shadow-light': `inset 0 1.5px 0 rgba(255, 255, 255, 0.99), inset 1.5px 0 0 ${rgbaCss(cStart, 0.42)}, inset -1.5px 0 0 ${rgbaCss(cEnd, 0.42)}, 0 2px 8px -1px ${rgbaCss(cMid, 0.14)}, 0 0 0 1px ${rgbaCss(cMid, 0.14)}`,
    '--ag-grad-glass-rim-light': `inset 0 1.5px 0 rgba(255, 255, 255, 0.99), inset 1.5px 0 0 ${rgbaCss(cStart, 0.44)}, inset -1.5px 0 0 ${rgbaCss(cEnd, 0.44)}, inset 0 -1px 0 ${rgbaCss(cMid, 0.16)}`,
    '--ag-grad-glass-shadow-light': `0 12px 28px -8px ${rgbaCss(cStart, 0.16)}, 0 8px 22px -8px ${rgbaCss(cEnd, 0.16)}, 0 2px 8px -2px rgba(15, 32, 68, 0.06)`,
    '--ag-grad-glass-trough-bg-light': `linear-gradient(135deg, ${rgbaCss(cStart, 0.11)} 0%, rgba(15, 32, 68, 0.045) 50%, ${rgbaCss(cEnd, 0.11)} 100%)`,
    '--ag-grad-glass-trough-rim-light': `inset 0 1.5px 3px rgba(15, 32, 68, 0.09), inset 1px 0 0 ${rgbaCss(cStart, 0.24)}, inset -1px 0 0 ${rgbaCss(cEnd, 0.24)}, inset 0 0 0 1px ${rgbaCss(cMid, 0.10)}, 0 1px 0 rgba(255, 255, 255, 0.88)`,
    '--ag-grad-glass-lens-bg-light': `linear-gradient(135deg, ${rgbaCss(lensA, 0.98)} 0%, rgba(255, 255, 255, 0.99) 50%, ${rgbaCss(lensB, 0.98)} 100%)`,
    '--ag-grad-glass-lens-rim-light': `inset 0 1.5px 0 rgba(255, 255, 255, 1), inset 1.5px 0 0 ${rgbaCss(cStart, 0.50)}, inset -1.5px 0 0 ${rgbaCss(cEnd, 0.50)}, inset 0 -1px 0 ${rgbaCss(cMid, 0.20)}`,
    '--ag-grad-glass-lens-shadow-light': `0 3px 10px -2px ${rgbaCss(cStart, 0.22)}, 0 3px 10px -2px ${rgbaCss(cEnd, 0.22)}, 0 1px 2px rgba(15, 32, 68, 0.08)`,
    '--ag-grad-glass-hairline-light': rgbaCss(cMid, 0.14),
  };
}

export function buildAllGradientCssVars(spec) {
  if (!spec || typeof spec !== 'object') return {};
  return {
    '--ag-grad-bg-light': buildGradientLayersCss(spec, { dark: false }),
    '--ag-grad-bg-dark': buildGradientLayersCss(spec, { dark: true }),
    ...buildGradientGlassVars(spec, { dark: false }),
    ...buildGradientGlassVars(spec, { dark: true }),
  };
}
