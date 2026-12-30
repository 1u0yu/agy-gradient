import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GRADIENT_CSS_VAR_KEYS, hexToRgb } from '../src/shared/gradients.mjs';
import { ACCENT_CATALOG } from '../src/shared/prefs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function listFiles(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

test('manifests are valid, self-contained, and declare zero third-party dependencies', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const plugin = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugin.json'), 'utf8'));
  const sidecar = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'sidecars', 'gradient_studio', 'sidecar.json'), 'utf8')
  );

  assert.equal(pkg.name, 'agy-gradient');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(plugin.name, 'agy-gradient');
  assert.ok(fs.existsSync(path.join(ROOT, plugin.logo)));
  assert.equal(sidecar.has_web_ui, true);
  assert.equal(sidecar.ui_config?.views?.[0]?.entrypoint, 'SIDECAR_UI_ENTRYPOINT_AUX_PANE');
  assert.ok(fs.existsSync(path.join(ROOT, 'sidecars', 'gradient_studio', sidecar.args[0])));
});

test('pure-DOM invariant: zero unsafe HTML sinks across runtime, panel, and built bundle', () => {
  const files = [
    ...listFiles(path.join(ROOT, 'src', 'runtime'), ['.mjs']),
    ...listFiles(path.join(ROOT, 'src', 'panel'), ['.mjs']),
    path.join(ROOT, 'dist', 'agy-gradient.js'),
  ];
  const forbidden = /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/;
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    assert.equal(forbidden.test(src), false, `Forbidden DOM sink found in ${path.relative(ROOT, file)}`);
  }
});

function stripJsComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

function stripCssComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '');
}

test('security invariant: zero app.asar patching, zero builtin swarm edits, zero external fetch URLs', () => {
  const backendFiles = [
    ...listFiles(path.join(ROOT, 'src', 'cdp'), ['.mjs']),
    ...listFiles(path.join(ROOT, 'src', 'sidecar'), ['.mjs']),
    ...listFiles(path.join(ROOT, 'sidecars'), ['.mjs']),
    ...listFiles(path.join(ROOT, 'bin'), ['.mjs']),
  ];
  const allCodeFiles = [
    ...listFiles(path.join(ROOT, 'src'), ['.mjs']),
    ...listFiles(path.join(ROOT, 'sidecars'), ['.mjs']),
    ...listFiles(path.join(ROOT, 'bin'), ['.mjs']),
  ];
  const forbiddenAsar = /\bapp\.asar\b|builtin[\\/]plugins[\\/]swarm/i;
  const externalFetch = /fetch\s*\(\s*['"`]https?:\/\/(?!127\.0\.0\.1|localhost)/i;
  for (const file of backendFiles) {
    const src = stripJsComments(fs.readFileSync(file, 'utf8'));
    assert.equal(forbiddenAsar.test(src), false, `Host-patching reference found in ${path.relative(ROOT, file)}`);
  }
  for (const file of allCodeFiles) {
    const src = stripJsComments(fs.readFileSync(file, 'utf8'));
    assert.equal(externalFetch.test(src), false, `External fetch URL found in ${path.relative(ROOT, file)}`);
  }
});

test('CSS invariants: zero :has(), zero 100dvh, !important confined to host-overrides, all gradient tokens bound', () => {
  const styleFiles = listFiles(path.join(ROOT, 'src', 'styles'), ['.css']);
  const panelCss = path.join(ROOT, 'src', 'panel', 'panel.css');
  const distCss = path.join(ROOT, 'dist', 'agy-gradient.css');
  assert.equal(styleFiles.length, 6);
  assert.ok(fs.existsSync(distCss), 'dist/agy-gradient.css must exist');

  for (const file of [...styleFiles, panelCss, distCss]) {
    const css = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    assert.equal(/:has\s*\(/i.test(css), false, `Forbidden :has() in ${rel}`);
    assert.equal(/\b100dvh\b/i.test(css), false, `Forbidden 100dvh in ${rel}`);
    assert.equal(/wp-01|agy-appearance-bg-img/i.test(css), false, `Stale image wallpaper rule in ${rel}`);
    if (path.basename(file) !== 'host-overrides.css' && file !== distCss) {
      assert.equal(/!important/i.test(css), false, `Unexpected !important outside host-overrides.css in ${rel}`);
    }
  }

  const panelCssText = fs.readFileSync(panelCss, 'utf8');
  assert.equal(/backdrop-filter\s*:/i.test(panelCssText), false, 'panel.css must avoid backdrop-filter');

  const appearanceCss = path.join(ROOT, 'src', 'styles', 'appearance.css');
  for (const file of [appearanceCss, panelCss]) {
    const strippedCss = stripCssComments(fs.readFileSync(file, 'utf8'));
    const rel = path.relative(ROOT, file);
    assert.equal(
      /hue-rotate\s*\(/i.test(strippedCss),
      false,
      `Forbidden hue-rotate filter rule in ${rel} (compositor-only guarantee)`
    );
  }

  const builtCss = fs.readFileSync(distCss, 'utf8');
  for (const key of GRADIENT_CSS_VAR_KEYS) {
    assert.ok(builtCss.includes(key), `dist/agy-gradient.css missing binding for ${key}`);
  }
  assert.ok(
    builtCss.includes('data-ag-grad-platform="win32"') && builtCss.includes('backdrop-filter: none'),
    'dist/agy-gradient.css must preserve Win32 zero backdrop-filter guard'
  );
});

test('WCAG 2.1 AA contrast invariant (>= 4.5:1) for all accents and core inks', () => {
  // Primary & muted text in Light (#FFFFFF) and Dark (#070708 / #131317)
  assert.ok(contrastRatio('#18181B', '#FFFFFF') >= 4.5);
  assert.ok(contrastRatio('#64646D', '#FFFFFF') >= 4.5);
  assert.ok(contrastRatio('#F4F4F6', '#070708') >= 4.5);
  assert.ok(contrastRatio('#9899A2', '#131317') >= 4.5);

  // All 7 accent swatches vs their foreground/surface
  for (const accent of ACCENT_CATALOG) {
    const lightRatio = contrastRatio(accent.light, '#FFFFFF');
    const darkRatio = contrastRatio(accent.dark, '#0D0D11');
    assert.ok(lightRatio >= 4.5, `Light accent ${accent.id} (${accent.light}) contrast ${lightRatio.toFixed(2)} < 4.5`);
    assert.ok(darkRatio >= 4.5, `Dark accent ${accent.id} (${accent.dark}) contrast ${darkRatio.toFixed(2)} < 4.5`);
  }
});
