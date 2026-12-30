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
  buildBreathVariantSpec,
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
  GRADIENT_MOTION_CATALOG,
  GRADIENT_MOTION_SPEED_CATALOG,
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
  assert.equal(GRADIENT_MOTION_CATALOG.length, 3);
  assert.equal(GRADIENT_MOTION_SPEED_CATALOG.length, 3);
  assert.equal(CJK_SCALE_CATALOG.length, 3);
});

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

test('buildBreathVariantSpec preserves dark/neutral anchors, avoids acid-green shift, and emits distinct alt CSS layers', () => {
  assert.ok(GRADIENT_CSS_VAR_KEYS.includes('--ag-grad-bg-alt-light'));
  assert.ok(GRADIENT_CSS_VAR_KEYS.includes('--ag-grad-bg-alt-dark'));

  const hexRe = /^#[0-9A-F]{6}$/;
  for (const preset of GRADIENT_CATALOG) {
    const variant = buildBreathVariantSpec(preset);
    assert.equal(variant.style, preset.style);
    assert.equal(variant.angle, (preset.angle + 42) % 360);
    assert.equal(variant.colors.length, preset.colors.length);
    for (const hex of variant.colors) {
      assert.match(hex, hexRe, `invalid hex stop ${hex} for ${preset.id}`);
    }

    const vars = buildAllGradientCssVars(preset);
    assert.ok(vars['--ag-grad-bg-alt-light'].includes('gradient('));
    assert.ok(vars['--ag-grad-bg-alt-dark'].includes('gradient('));
    assert.notEqual(vars['--ag-grad-bg-alt-light'], vars['--ag-grad-bg-light']);
    assert.notEqual(vars['--ag-grad-bg-alt-dark'], vars['--ag-grad-bg-dark']);
    assert.notEqual(vars['--ag-grad-bg-alt-light'], vars['--ag-grad-bg-alt-dark']);
  }

  // Preserves near-black #09090B and shifts bright yellow #FDE047 warmer (never into acid-green 68..105deg)
  const warmDarkSpec = { style: 'mesh', angle: 135, colors: ['#09090B', '#B45309', '#FDE047'] };
  const warmDarkBreath = buildBreathVariantSpec(warmDarkSpec);
  assert.ok(warmDarkBreath.colors.includes('#09090B'), 'expected near-black #09090B anchor to be preserved');

  const [origYellowHue] = rgbToHsl(...hexToRgb('#FDE047'));
  // Stop index 2 (#FDE047) rotates to index 1 in 3-stop breath palette
  const shiftedYellowHex = warmDarkBreath.colors[1];
  const [shiftedYellowHue] = rgbToHsl(...hexToRgb(shiftedYellowHex));
  assert.ok(
    shiftedYellowHue < origYellowHue,
    `expected #FDE047 (${origYellowHue.toFixed(1)}deg) to shift warmer, got ${shiftedYellowHex} (${shiftedYellowHue.toFixed(1)}deg)`
  );
  for (const hex of warmDarkBreath.colors) {
    const [h, s] = rgbToHsl(...hexToRgb(hex));
    if (s >= 0.10) {
      assert.equal(
        h >= 68 && h <= 105,
        false,
        `chromatic stop ${hex} landed in acid-green zone (${h.toFixed(1)}deg)`
      );
    }
  }

  // Preserves neutral grayscale without introducing synthetic vivid hue
  const graySpec = { style: 'linear', angle: 90, colors: ['#525252', '#737373', '#A3A3A3'] };
  const grayBreath = buildBreathVariantSpec(graySpec);
  for (const hex of grayBreath.colors) {
    assert.match(hex, hexRe);
    const [, sat] = rgbToHsl(...hexToRgb(hex));
    assert.ok(sat < 0.05, `expected neutral grayscale stop without synthetic vivid hue, got ${hex} (s=${sat.toFixed(3)})`);
  }
});

test('sanitizePrefs validates gradientMotion and gradientMotionSpeed defaults, valid values, and invalid inputs', () => {
  assert.equal(DEFAULT_PREFS.gradientMotion, 'off');
  assert.equal(DEFAULT_PREFS.gradientMotionSpeed, 'slow');
  assert.deepEqual(GRADIENT_MOTION_CATALOG.map((item) => item.id), ['off', 'flow', 'breathe']);
  assert.deepEqual(GRADIENT_MOTION_SPEED_CATALOG.map((item) => item.id), ['slow', 'medium', 'fast']);

  const defaults = sanitizePrefs({});
  assert.equal(defaults.gradientMotion, 'off');
  assert.equal(defaults.gradientMotionSpeed, 'slow');

  for (const mode of ['off', 'flow', 'breathe']) {
    assert.equal(sanitizePrefs({ gradientMotion: mode }).gradientMotion, mode);
  }
  for (const speed of ['slow', 'medium', 'fast']) {
    assert.equal(sanitizePrefs({ gradientMotionSpeed: speed }).gradientMotionSpeed, speed);
  }

  const invalid = sanitizePrefs({ gradientMotion: 'rainbow', gradientMotionSpeed: 'turbo' });
  assert.equal(invalid.gradientMotion, 'off');
  assert.equal(invalid.gradientMotionSpeed, 'slow');

  const preserved = sanitizePrefs(
    { gradientMotion: 123, gradientMotionSpeed: '' },
    { gradientMotion: 'breathe', gradientMotionSpeed: 'fast' }
  );
  assert.equal(preserved.gradientMotion, 'breathe');
  assert.equal(preserved.gradientMotionSpeed, 'fast');
});

test('sanitizePrefs validates liquidGlass default, boolean values, invalid fallback, and partial-patch preservation', () => {
  assert.equal(DEFAULT_PREFS.liquidGlass, true);
  assert.equal(DEFAULT_PREFS.motion, 'reduced');

  assert.equal(sanitizePrefs({}).liquidGlass, true);
  assert.equal(sanitizePrefs({ liquidGlass: false }).liquidGlass, false);
  assert.equal(sanitizePrefs({ liquidGlass: true }).liquidGlass, true);
  assert.equal(sanitizePrefs({ liquidGlass: 'invalid' }).liquidGlass, true);

  const disabled = sanitizePrefs({ liquidGlass: false });
  assert.equal(sanitizePrefs({ accent: 'rose', gradient: 'grad-cyber' }, disabled).liquidGlass, false);
  assert.equal(sanitizePrefs({ liquidGlass: 'invalid' }, disabled).liquidGlass, false);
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
