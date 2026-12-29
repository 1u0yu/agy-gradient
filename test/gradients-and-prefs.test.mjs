import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CUSTOM_GRADIENT_ID,
  CUSTOM_WALLPAPER_ID,
  DEFAULT_CUSTOM_GRADIENT,
  GRADIENT_CATALOG,
  GRADIENT_CSS_VAR_KEYS,
  GRADIENT_IDS,
  SOLID_GRADIENT_ID,
  UNIVERSAL_GLASS_COLORS,
  buildAllGradientCssVars,
  buildGradientGlassVars,
  buildGradientLayersCss,
  extractDominantColorsFromPixels,
  hexToRgb,
  isActiveGradientId,
  isCustomWallpaperId,
  isSavedGradientId,
  normalizeHexColor,
  resolveGradientSpec,
  sanitizeCustomGradient,
  sanitizeSavedGradients,
} from '../src/shared/gradients.mjs';
import {
  ACCENT_CATALOG,
  CJK_SCALE_CATALOG,
  DEFAULT_PREFS,
  MOTION_CATALOG,
  RADIUS_CATALOG,
  clampInt,
  sanitizePrefs,
} from '../src/shared/prefs.mjs';

test('gradient catalog provides 12 curated pure-CSS presets plus solid, custom gradient, and custom wallpaper IDs', () => {
  assert.equal(GRADIENT_CATALOG.length, 12);
  assert.equal(GRADIENT_IDS.length, 15);
  assert.equal(GRADIENT_IDS[0], SOLID_GRADIENT_ID);
  assert.equal(GRADIENT_IDS.at(-2), CUSTOM_GRADIENT_ID);
  assert.equal(GRADIENT_IDS.at(-1), CUSTOM_WALLPAPER_ID);
  assert.equal(isActiveGradientId('none'), false);
  assert.equal(isActiveGradientId('grad-aurora'), true);
  assert.equal(isActiveGradientId('grad-custom'), true);
  assert.equal(isActiveGradientId('custom-image'), false);
  assert.equal(isCustomWallpaperId('custom-image'), true);
  assert.equal(isCustomWallpaperId('grad-aurora'), false);
  assert.equal(isActiveGradientId('wp-01'), false);
});

test('normalizeHexColor and hexToRgb handle valid, short, and malicious inputs safely', () => {
  assert.equal(normalizeHexColor('#abc'), '#AABBCC');
  assert.equal(normalizeHexColor(' #38bdf8 '), '#38BDF8');
  assert.equal(normalizeHexColor('javascript:alert(1)', '#000000'), '#000000');
  assert.equal(normalizeHexColor('red; background:url(x)', ''), '');
  assert.deepEqual(hexToRgb('#38BDF8'), [56, 189, 248]);
});

test('sanitizeCustomGradient clamps angle, validates style, and strips bad colors', () => {
  const clean = sanitizeCustomGradient({
    style: 'linear',
    angle: 999,
    colors: ['#fff', 'bad-color', '#123456', '#abcdef'],
  });
  assert.equal(clean.style, 'linear');
  assert.equal(clean.angle, 360);
  assert.deepEqual(clean.colors, ['#FFFFFF', '#123456', '#ABCDEF']);

  const fallback = sanitizeCustomGradient({
    style: 'url(evil)',
    angle: 'NaN',
    colors: ['only-one'],
  });
  assert.equal(fallback.style, DEFAULT_CUSTOM_GRADIENT.style);
  assert.equal(fallback.angle, DEFAULT_CUSTOM_GRADIENT.angle);
  assert.deepEqual(fallback.colors, [...DEFAULT_CUSTOM_GRADIENT.colors]);
});

test('buildGradientLayersCss and buildAllGradientCssVars emit complete Light & Dark tokens without url()', () => {
  for (const style of ['mesh', 'linear', 'radial']) {
    const spec = resolveGradientSpec(CUSTOM_GRADIENT_ID, {
      style,
      angle: 160,
      colors: ['#38BDF8', '#A78BFA', '#F472B6'],
    });
    const light = buildGradientLayersCss(spec, { dark: false });
    const dark = buildGradientLayersCss(spec, { dark: true });
    assert.ok(light.includes('gradient('));
    assert.ok(dark.includes('gradient('));
    assert.ok(!/url\s*\(/i.test(light));
    assert.ok(!/url\s*\(/i.test(dark));
    assert.notEqual(light, dark);
  }

  const vars = buildAllGradientCssVars(resolveGradientSpec('grad-aurora'));
  for (const key of GRADIENT_CSS_VAR_KEYS) {
    assert.equal(typeof vars[key], 'string', `missing CSS var ${key}`);
    assert.ok(vars[key].length > 0, `empty CSS var ${key}`);
    assert.ok(!/url\s*\(|expression\s*\(|;|@/i.test(vars[key]), `unsafe token value in ${key}`);
  }
  assert.ok(buildGradientGlassVars(resolveGradientSpec('grad-cyber'), { dark: true })['--ag-grad-glass-rim-dark'].includes('inset'));
});

test('sanitizePrefs rejects invalid keys/image wallpaper IDs and clamps numeric bounds', () => {
  const sanitized = sanitizePrefs({
    enabled: false,
    gradient: 'wp-01',
    opacity: 150,
    blur: 99,
    dim: -10,
    accent: 'emerald',
    radius: 'compact',
    singleRowComposer: false,
    motion: 'off',
    cjkFontScale: '94.5',
    coexistYieldToStudio: false,
    updatedAt: 12345.7,
  });

  assert.equal(sanitized.enabled, false);
  assert.equal(sanitized.gradient, DEFAULT_PREFS.gradient);
  assert.equal(sanitized.opacity, 100);
  assert.equal(sanitized.blur, 32);
  assert.equal(sanitized.dim, 0);
  assert.equal(sanitizePrefs({ gradient: 'custom-image', blur: -5 }).gradient, 'custom-image');
  assert.equal(sanitizePrefs({ gradient: 'custom-image', blur: -5 }).blur, 0);
  assert.equal(sanitized.accent, 'emerald');
  assert.equal(sanitized.radius, 'compact');
  assert.equal(sanitized.singleRowComposer, false);
  assert.equal(sanitized.motion, 'off');
  assert.equal(sanitized.cjkFontScale, '94.5');
  assert.equal(sanitized.coexistYieldToStudio, false);
  assert.equal(sanitized.updatedAt, 12346);
  assert.equal(clampInt('abc', 0, 100, 50), 50);
  assert.equal(ACCENT_CATALOG.length, 7);
  assert.equal(RADIUS_CATALOG.length, 3);
  assert.equal(MOTION_CATALOG.length, 3);
  assert.equal(CJK_SCALE_CATALOG.length, 3);
});

test('saved custom gradients sanitize, resolve, persist, and gracefully fall back when deleted', () => {
  assert.equal(isSavedGradientId('saved-abc123'), true);
  assert.equal(isSavedGradientId('grad-aurora'), false);
  assert.equal(isSavedGradientId('saved-../evil'), false);

  const saved = sanitizeSavedGradients([
    { id: 'saved-sunset1', name: '  暮光暖橘  ', style: 'linear', angle: 120, colors: ['#FB923C', '#F43F5E'] },
    { id: 'saved-sunset1', name: 'Duplicate ignored', style: 'mesh', angle: 90, colors: ['#000', '#fff'] },
    { id: 'bad-id', name: 'Rejected', style: 'mesh', angle: 90, colors: ['#111', '#222'] },
  ]);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, '暮光暖橘');
  assert.equal(isActiveGradientId('saved-sunset1', saved), true);
  assert.equal(isActiveGradientId('saved-sunset1', []), false);

  const spec = resolveGradientSpec('saved-sunset1', DEFAULT_CUSTOM_GRADIENT, saved);
  assert.ok(spec);
  assert.equal(spec.style, 'linear');
  assert.deepEqual(spec.colors, ['#FB923C', '#F43F5E']);

  const withSaved = sanitizePrefs({ gradient: 'saved-sunset1', savedGradients: saved });
  assert.equal(withSaved.gradient, 'saved-sunset1');
  assert.equal(withSaved.savedGradients.length, 1);

  const afterDelete = sanitizePrefs({ savedGradients: [] }, withSaved);
  assert.equal(afterDelete.gradient, CUSTOM_GRADIENT_ID);
});

test('extractDominantColorsFromPixels matches chromatic left/right hues and falls back to universal glass on grayscale', () => {
  // 4x2 image: left 2 columns bright blue (#2563EB), right 2 columns warm orange (#F97316)
  const w = 4;
  const h = 2;
  const chroma = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4;
      if (x < 2) {
        chroma[idx] = 37; chroma[idx + 1] = 99; chroma[idx + 2] = 235; chroma[idx + 3] = 255;
      } else {
        chroma[idx] = 249; chroma[idx + 1] = 115; chroma[idx + 2] = 22; chroma[idx + 3] = 255;
      }
    }
  }
  const matched = extractDominantColorsFromPixels(chroma, w, h);
  assert.equal(matched.matched, true);
  assert.equal(matched.colors.length, 3);
  const [r0, , b0] = hexToRgb(matched.colors[0]);
  const [r2, , b2] = hexToRgb(matched.colors[2]);
  assert.ok(b0 > r0, `expected cool blue left prism rim, got ${matched.colors[0]}`);
  assert.ok(r2 > b2, `expected warm orange right prism rim, got ${matched.colors[2]}`);

  // Monochrome grayscale image -> universal silver crystal glass fallback
  const gray = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    gray[i * 4] = 128; gray[i * 4 + 1] = 128; gray[i * 4 + 2] = 128; gray[i * 4 + 3] = 255;
  }
  const fallback = extractDominantColorsFromPixels(gray, w, h);
  assert.equal(fallback.matched, false);
  assert.deepEqual(fallback.colors, [...UNIVERSAL_GLASS_COLORS]);

  // Light-mode sticky header never turns into dark concrete gray even with #000000 custom color stop
  const darkStopVars = buildGradientGlassVars({ style: 'mesh', angle: 135, colors: ['#000000', '#F59E0B'] }, { dark: false });
  const stickyMatch = /rgba\((\d+),\s*(\d+),\s*(\d+),/.exec(darkStopVars['--ag-grad-sidebar-sticky-light']);
  assert.ok(stickyMatch);
  assert.ok(Number(stickyMatch[1]) >= 240 && Number(stickyMatch[2]) >= 240 && Number(stickyMatch[3]) >= 240);
});
