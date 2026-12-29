/**
 * AGY Gradient — Aux Pane Appearance Studio Controller.
 * Pure DOM construction only; live sidecar sync, host theme detection, and bilingual UI.
 */

import {
  PLUGIN_DISPLAY_NAME,
  PLUGIN_VERSION,
} from '/shared/constants.mjs';
import {
  CUSTOM_GRADIENT_ID,
  DEFAULT_CUSTOM_GRADIENT,
  GRADIENT_CATALOG,
  GRADIENT_CSS_VAR_KEYS,
  SOLID_GRADIENT_ID,
  buildAllGradientCssVars,
  buildGradientLayersCss,
  normalizeHexColor,
  resolveGradientSpec,
  sanitizeCustomGradient,
} from '/shared/gradients.mjs';
import {
  ACCENT_CATALOG,
  CJK_SCALE_CATALOG,
  DEFAULT_PREFS,
  MOTION_CATALOG,
  RADIUS_CATALOG,
  sanitizePrefs,
} from '/shared/prefs.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const LANG_STORAGE_KEY = 'agy-gradient-panel-lang';
const POLL_INTERVAL_MS = 8000;

const I18N = {
  zh: {
    statusConnected: (port) => (port ? `已连接 :${port}` : '已连接'),
    statusDisconnected: '待开启端口',
    statusYielded: '已礼让 AGY Studio',
    masterToggleAria: '启用或暂停 AGY Gradient 样式',
    langSwitch: 'EN',
    langSwitchAria: '切换界面语言为英文',
    noticeDisconnectedTitle: '等待 Antigravity 调试端口',
    noticeDisconnectedBody:
      'AGY Gradient 通过本地回环端口无侵入注入样式，不修改 app.asar。请使用带 --remote-debugging-port=0 的专用启动命令打开 Antigravity：',
    copyCmd: '复制命令',
    copied: '已复制',
    reconnect: '重新连接',
    reconnecting: '连接中...',
    noticeYieldTitle: '已自动礼让 AGY Studio',
    noticeYieldBody:
      '检测到当前窗口已由 AGY Studio 接管外观样式，AGY Gradient 已暂停注入以避免冲突。',
    takeOverBtn: '接管样式',
    noticeOverrideTitle: '当前由 AGY Gradient 接管',
    noticeOverrideBody:
      '检测到 AGY Studio 同时运行，目前优先应用 AGY Gradient 的外观样式。',
    keepYieldingBtn: '恢复礼让 AGY Studio',
    previewSolid: '纯色',
    previewCustom: '自定义渐变',
    previewPaused: '已暂停',
    previewModel: 'Model',
    sectionGradient: '背景渐变',
    solidLabel: '纯色',
    customLabel: '自定义',
    styleMesh: '弥散',
    styleLinear: '线性',
    styleRadial: '径向',
    angleLabel: '角度',
    addColor: '+ 加色',
    removeColor: '- 删色',
    randomGrad: '随机',
    copyCss: '复制 CSS',
    copiedCss: '已复制 CSS',
    sectionAtmosphere: '通透度与遮罩',
    opacityLabel: '渐变透明度',
    scrimLabel: '可读性遮罩',
    sectionAccentRadius: '强调色与圆角',
    accentLabel: '强调色',
    radiusLabel: '圆角风格',
    sectionLayoutPolish: '布局与细节',
    singleRowLabel: '单行融合输入栏',
    singleRowSub: '将底部操作栏与输入框融合为紧凑单行胶囊',
    motionLabel: '动效',
    cjkScaleLabel: '中文字体微调',
    resetBtn: '恢复默认',
    resetDone: '已恢复默认配置',
    reconnectOk: '已连接 Antigravity',
    reconnectMiss: '尚未检测到调试端口',
    saveError: '保存失败，请检查 Sidecar 状态',
  },
  en: {
    statusConnected: (port) => (port ? `Connected :${port}` : 'Connected'),
    statusDisconnected: 'Debug Port Needed',
    statusYielded: 'Yielded to AGY Studio',
    masterToggleAria: 'Enable or pause AGY Gradient styling',
    langSwitch: '中',
    langSwitchAria: 'Switch UI language to Chinese',
    noticeDisconnectedTitle: 'Waiting for Antigravity Debug Port',
    noticeDisconnectedBody:
      'AGY Gradient injects styles via local loopback without touching app.asar. Launch Antigravity with --remote-debugging-port=0:',
    copyCmd: 'Copy',
    copied: 'Copied',
    reconnect: 'Reconnect',
    reconnecting: 'Checking...',
    noticeYieldTitle: 'Yielding to AGY Studio',
    noticeYieldBody:
      'AGY Studio is already styling this window. AGY Gradient paused injection automatically to prevent conflicts.',
    takeOverBtn: 'Take Over Styling',
    noticeOverrideTitle: 'AGY Gradient Active (Override)',
    noticeOverrideBody:
      'AGY Studio was detected in this window; AGY Gradient is currently taking precedence.',
    keepYieldingBtn: 'Keep Yielding',
    previewSolid: 'Solid',
    previewCustom: 'Custom',
    previewPaused: 'Paused',
    previewModel: 'Model',
    sectionGradient: 'Gradient Palette',
    solidLabel: 'Solid',
    customLabel: 'Custom',
    styleMesh: 'Mesh',
    styleLinear: 'Linear',
    styleRadial: 'Radial',
    angleLabel: 'Angle',
    addColor: '+ Color',
    removeColor: '- Remove',
    randomGrad: 'Random',
    copyCss: 'Copy CSS',
    copiedCss: 'CSS Copied',
    sectionAtmosphere: 'Atmosphere',
    opacityLabel: 'Gradient Opacity',
    scrimLabel: 'Readability Scrim',
    sectionAccentRadius: 'Accent & Corner Radius',
    accentLabel: 'Accent',
    radiusLabel: 'Corner Radius',
    sectionLayoutPolish: 'Layout & Polish',
    singleRowLabel: 'Single-Row Composer',
    singleRowSub: 'Fuse composer actions into one compact glass capsule',
    motionLabel: 'Motion',
    cjkScaleLabel: 'CJK Scale',
    resetBtn: 'Reset Defaults',
    resetDone: 'Defaults restored',
    reconnectOk: 'Connected to Antigravity',
    reconnectMiss: 'Debug port not found yet',
    saveError: 'Failed to save preferences',
  },
};

const RANDOM_PALETTES = [
  ['#38BDF8', '#A78BFA', '#F472B6'],
  ['#2DD4BF', '#38BDF8', '#6366F1'],
  ['#FB923C', '#EC4899', '#8B5CF6'],
  ['#34D399', '#10B981', '#0EA5E9'],
  ['#F59E0B', '#F43F5E', '#A855F7'],
  ['#60A5FA', '#818CF8', '#C084FC'],
  ['#06B6D4', '#3B82F6', '#EC4899'],
  ['#F472B6', '#FDBA74', '#38BDF8'],
  ['#22C55E', '#14B8A6', '#0284C7'],
  ['#E879F9', '#6366F1', '#38BDF8'],
];

const EXTRA_ACCENT_STOPS = ['#F472B6', '#38BDF8', '#A78BFA', '#34D399', '#FB923C', '#FBBF24'];

const urlParams = new URLSearchParams(window.location.search);
const sidecarToken = urlParams.get('token') || '';

const state = {
  lang: detectInitialLang(),
  theme: 'dark',
  version: PLUGIN_VERSION,
  platform: detectClientPlatform(),
  prefs: sanitizePrefs(DEFAULT_PREFS),
  status: {
    connectedCount: 0,
    port: null,
    reason: 'disconnected',
    agyStudioDetected: false,
    yieldedCount: 0,
    targets: [],
    lastCheckedAt: 0,
  },
  catalogs: {
    gradients: GRADIENT_CATALOG,
    accents: ACCENT_CATALOG,
    radii: RADIUS_CATALOG,
    motions: MOTION_CATALOG,
    cjkScales: CJK_SCALE_CATALOG,
  },
  reconnecting: false,
  inFlightPosts: 0,
  saveSeq: 0,
  debounceTimer: null,
  toastTimer: null,
};

const refs = {};

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function t(key) {
  return I18N[state.lang][key];
}

function detectInitialLang() {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    // Ignore storage access restriction inside sandboxed webviews.
  }
  const nav = (navigator.language || '').toLowerCase();
  return nav.startsWith('zh') ? 'zh' : 'en';
}

function detectClientPlatform() {
  const ua = (navigator.userAgent || '').toLowerCase();
  if (ua.includes('win')) return 'win32';
  if (ua.includes('mac')) return 'darwin';
  return 'linux';
}

function getLaunchCommand(platform) {
  if (platform === 'win32') {
    return '"%LOCALAPPDATA%\\Programs\\Antigravity\\Antigravity.exe" --remote-debugging-port=0';
  }
  if (platform === 'darwin') {
    return 'open -a "Antigravity" --args --remote-debugging-port=0';
  }
  return 'antigravity --remote-debugging-port=0';
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function createSvgIcon(paths, size = 13) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  for (const def of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', def.d);
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', String(def.w || 1.7));
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(p);
  }
  return svg;
}

function createCheckIcon() {
  return createSvgIcon([{ d: 'M3.5 8.5L6.5 11.5L12.5 4.8', w: 2 }], 13);
}

function createSlidersIcon() {
  return createSvgIcon(
    [
      { d: 'M3 5H13M3 11H13', w: 1.5 },
      { d: 'M6 3.5V6.5M10 9.5V12.5', w: 1.8 },
    ],
    10
  );
}

/* -------------------------------------------------------------------------- */
/* Theme Luminance Auto-Sync                                                  */
/* -------------------------------------------------------------------------- */

function hslToRgb(h, sPct, lPct) {
  const s = Math.max(0, Math.min(100, sPct)) / 100;
  const l = Math.max(0, Math.min(100, lPct)) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hp < 1) [r1, g1, b1] = [c, x, 0];
  else if (hp < 2) [r1, g1, b1] = [x, c, 0];
  else if (hp < 3) [r1, g1, b1] = [0, c, x];
  else if (hp < 4) [r1, g1, b1] = [0, x, c];
  else if (hp < 5) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  const m = l - c / 2;
  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

function parseColorToRgb(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;

  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s);
  if (hexMatch) {
    const h = hexMatch[1];
    if (h.length === 3) {
      return [
        Number.parseInt(h[0] + h[0], 16),
        Number.parseInt(h[1] + h[1], 16),
        Number.parseInt(h[2] + h[2], 16),
      ];
    }
    return [
      Number.parseInt(h.slice(0, 2), 16),
      Number.parseInt(h.slice(2, 4), 16),
      Number.parseInt(h.slice(4, 6), 16),
    ];
  }

  const rgbMatch = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(s);
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
  }

  const hslMatch = /^hsla?\(\s*([\d.]+)(?:deg)?[,\s]+([\d.]+)%[,\s]+([\d.]+)%/i.exec(s);
  if (hslMatch) {
    return hslToRgb(Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3]));
  }

  // Raw Tailwind / shadcn HSL triplet such as "222.2 84% 4.9%"
  const rawHslMatch = /^([\d.]+)\s+([\d.]+)%\s+([\d.]+)%/.exec(s);
  if (rawHslMatch) {
    return hslToRgb(Number(rawHslMatch[1]), Number(rawHslMatch[2]), Number(rawHslMatch[3]));
  }

  return null;
}

function relativeLuminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const c = Math.max(0, Math.min(255, v)) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function detectHostTheme() {
  const rootStyle = getComputedStyle(document.documentElement);
  const inlineBg = document.documentElement.style.getPropertyValue('--background');
  const computedBg = rootStyle.getPropertyValue('--background');
  const rgb = parseColorToRgb(inlineBg) || parseColorToRgb(computedBg);
  if (rgb) {
    return relativeLuminance(rgb) < 0.25 ? 'dark' : 'light';
  }
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function syncHostTheme() {
  const next = detectHostTheme();
  const changed = next !== state.theme || document.documentElement.getAttribute('data-theme') !== next;
  state.theme = next;
  if (document.documentElement.getAttribute('data-theme') !== next) {
    document.documentElement.setAttribute('data-theme', next);
  }
  if (changed && refs.rootBuilt) {
    applyVisualTokens();
    renderDynamicState();
  }
}

/* -------------------------------------------------------------------------- */
/* Sidecar API                                                                */
/* -------------------------------------------------------------------------- */

function buildApiHeaders(hasJsonBody = false) {
  const headers = {};
  if (hasJsonBody) headers['Content-Type'] = 'application/json';
  if (sidecarToken) headers['x-sidecar-token'] = sidecarToken;
  return headers;
}

async function apiRequest(method, endpoint, body) {
  const init = {
    method,
    headers: buildApiHeaders(body !== undefined),
  };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await fetch(endpoint, init);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json();
}

async function fetchInitialState() {
  try {
    const data = await apiRequest('GET', '/api/state');
    if (data && data.ok) {
      if (typeof data.version === 'string' && data.version) state.version = data.version;
      if (typeof data.platform === 'string' && data.platform) state.platform = data.platform;
      if (data.catalogs && typeof data.catalogs === 'object') {
        if (Array.isArray(data.catalogs.gradients) && data.catalogs.gradients.length) {
          state.catalogs.gradients = data.catalogs.gradients;
        }
        if (Array.isArray(data.catalogs.accents) && data.catalogs.accents.length) {
          state.catalogs.accents = data.catalogs.accents;
        }
        if (Array.isArray(data.catalogs.radii) && data.catalogs.radii.length) {
          state.catalogs.radii = data.catalogs.radii;
        }
        if (Array.isArray(data.catalogs.motions) && data.catalogs.motions.length) {
          state.catalogs.motions = data.catalogs.motions;
        }
        if (Array.isArray(data.catalogs.cjkScales) && data.catalogs.cjkScales.length) {
          state.catalogs.cjkScales = data.catalogs.cjkScales;
        }
      }
      if (data.prefs) state.prefs = sanitizePrefs(data.prefs, state.prefs);
      if (data.status) state.status = { ...state.status, ...data.status };
    }
  } catch {
    // Allow graceful rendering with defaults while sidecar finishes booting.
  }
}

async function pollStatus() {
  if (document.hidden || state.inFlightPosts > 0 || state.debounceTimer) return;
  try {
    const data = await apiRequest('GET', '/api/state');
    if (!data || !data.ok) return;
    if (data.status) state.status = { ...state.status, ...data.status };
    if (data.prefs && (data.prefs.updatedAt || 0) > (state.prefs.updatedAt || 0)) {
      state.prefs = sanitizePrefs(data.prefs, state.prefs);
    }
    applyVisualTokens();
    renderDynamicState();
  } catch {
    // Silent background poll failure.
  }
}

function commitPrefs(patch, { debounce = false } = {}) {
  const merged = sanitizePrefs(
    {
      ...state.prefs,
      ...patch,
      updatedAt: Date.now(),
    },
    state.prefs
  );
  state.prefs = merged;
  applyVisualTokens();
  renderDynamicState();

  const sendNow = async () => {
    const seq = ++state.saveSeq;
    state.inFlightPosts += 1;
    try {
      const data = await apiRequest('POST', '/api/prefs', state.prefs);
      if (seq === state.saveSeq && data && data.ok) {
        if (data.prefs) state.prefs = sanitizePrefs(data.prefs, state.prefs);
        if (data.status) state.status = { ...state.status, ...data.status };
        applyVisualTokens();
        renderDynamicState();
      }
    } catch {
      showToast(t('saveError'));
    } finally {
      state.inFlightPosts = Math.max(0, state.inFlightPosts - 1);
    }
  };

  if (state.debounceTimer) {
    clearTimeout(state.debounceTimer);
    state.debounceTimer = null;
  }

  if (debounce) {
    state.debounceTimer = setTimeout(() => {
      state.debounceTimer = null;
      sendNow();
    }, 90);
  } else {
    sendNow();
  }
}

async function handleReset() {
  if (state.debounceTimer) {
    clearTimeout(state.debounceTimer);
    state.debounceTimer = null;
  }
  const seq = ++state.saveSeq;
  state.inFlightPosts += 1;
  try {
    const data = await apiRequest('POST', '/api/reset', {});
    if (seq === state.saveSeq && data && data.ok) {
      if (data.prefs) state.prefs = sanitizePrefs(data.prefs, DEFAULT_PREFS);
      if (data.status) state.status = { ...state.status, ...data.status };
      applyVisualTokens();
      renderDynamicState();
      showToast(t('resetDone'));
    }
  } catch {
    showToast(t('saveError'));
  } finally {
    state.inFlightPosts = Math.max(0, state.inFlightPosts - 1);
  }
}

async function handleReconnect() {
  if (state.reconnecting) return;
  state.reconnecting = true;
  renderDynamicState();
  try {
    const data = await apiRequest('POST', '/api/reconnect', {});
    if (data && data.ok && data.status) {
      state.status = { ...state.status, ...data.status };
      if (state.status.connectedCount > 0 || state.status.yieldedCount > 0) {
        showToast(t('reconnectOk'));
      } else {
        showToast(t('reconnectMiss'));
      }
    }
  } catch {
    showToast(t('reconnectMiss'));
  } finally {
    state.reconnecting = false;
    renderDynamicState();
  }
}

/* -------------------------------------------------------------------------- */
/* Clipboard & Toast                                                          */
/* -------------------------------------------------------------------------- */

async function copyText(text, successMsg) {
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch {
    ok = false;
  }
  if (!ok) {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      ok = document.execCommand('copy');
      document.body.removeChild(area);
    } catch {
      ok = false;
    }
  }
  if (ok && successMsg) showToast(successMsg);
}

function showToast(message) {
  if (!refs.toast) return;
  refs.toast.textContent = message;
  refs.toast.classList.add('is-visible');
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    refs.toast.classList.remove('is-visible');
    state.toastTimer = null;
  }, 2100);
}

/* -------------------------------------------------------------------------- */
/* Visual Token Application                                                   */
/* -------------------------------------------------------------------------- */

function getActiveGradientSpec() {
  if (!state.prefs.enabled || state.prefs.gradient === SOLID_GRADIENT_ID) return null;
  if (state.prefs.gradient === CUSTOM_GRADIENT_ID) {
    return { id: CUSTOM_GRADIENT_ID, ...sanitizeCustomGradient(state.prefs.customGradient) };
  }
  const fromCatalog = state.catalogs.gradients.find((g) => g.id === state.prefs.gradient);
  return fromCatalog || resolveGradientSpec(state.prefs.gradient, state.prefs.customGradient);
}

function hexToRgba(hex, alpha) {
  const norm = normalizeHexColor(hex, '#2563A8');
  const n = Number.parseInt(norm.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function applyVisualTokens() {
  const root = document.documentElement;
  const dark = state.theme === 'dark';
  const spec = getActiveGradientSpec();

  root.setAttribute('data-motion', state.prefs.motion);
  root.setAttribute('data-gradient-active', spec ? 'true' : 'false');

  if (spec) {
    const vars = buildAllGradientCssVars(spec);
    for (const [k, v] of Object.entries(vars)) {
      root.style.setProperty(k, v);
    }
  } else {
    for (const key of GRADIENT_CSS_VAR_KEYS) {
      root.style.removeProperty(key);
    }
  }

  const accentItem =
    state.catalogs.accents.find((a) => a.id === state.prefs.accent) ||
    state.catalogs.accents[0];
  const accentHex = dark ? accentItem.dark : accentItem.light;
  root.style.setProperty('--accent', accentHex);
  root.style.setProperty('--accent-ink', dark ? '#0A0E17' : '#FFFFFF');
  root.style.setProperty('--accent-soft', hexToRgba(accentHex, dark ? 0.18 : 0.13));
  root.style.setProperty('--accent-ring', hexToRgba(accentHex, dark ? 0.46 : 0.36));

  const radiusMap = {
    compact: { shell: '10px', card: '6px', pill: '10px' },
    default: { shell: '13px', card: '9px', pill: '16px' },
    rounded: { shell: '16px', card: '12px', pill: '999px' },
  };
  const r = radiusMap[state.prefs.radius] || radiusMap.rounded;
  root.style.setProperty('--preview-radius-shell', r.shell);
  root.style.setProperty('--preview-radius-card', r.card);
  root.style.setProperty('--preview-radius-pill', r.pill);
}

/* -------------------------------------------------------------------------- */
/* DOM Construction (Pure DOM)                                                */
/* -------------------------------------------------------------------------- */

function createSwitchButton(onToggle) {
  const btn = el('button', 'switch-btn');
  btn.type = 'button';
  btn.setAttribute('role', 'switch');
  btn.setAttribute('aria-checked', 'false');
  btn.appendChild(el('span', 'switch-thumb'));
  btn.addEventListener('click', onToggle);
  return btn;
}

function buildHeader() {
  const card = el('header', 'prism-card studio-header');

  const top = el('div', 'header-top');
  const brand = el('div', 'brand-group');
  const logo = el('img', 'brand-logo');
  logo.src = '/assets/logo.svg';
  logo.alt = '';
  const title = el('h1', 'brand-title', PLUGIN_DISPLAY_NAME);
  brand.append(logo, title);

  const controls = el('div', 'header-controls');
  const langBtn = el('button', 'prism-btn lang-btn');
  langBtn.type = 'button';
  langBtn.addEventListener('click', () => {
    state.lang = state.lang === 'zh' ? 'en' : 'zh';
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, state.lang);
    } catch {
      // Ignore restricted storage.
    }
    document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
    renderAllTextAndState();
  });

  const masterSwitch = createSwitchButton(() => {
    commitPrefs({ enabled: !state.prefs.enabled });
  });

  controls.append(langBtn, masterSwitch);
  top.append(brand, controls);

  const bottom = el('div', 'header-bottom');
  const statusPill = el('span', 'status-pill is-disconnected');
  const statusDot = el('span', 'status-dot');
  const statusText = el('span', 'tabular');
  statusPill.append(statusDot, statusText);

  const versionTag = el('span', 'version-tag tabular');
  bottom.append(statusPill, versionTag);

  card.append(top, bottom);

  refs.langBtn = langBtn;
  refs.masterSwitch = masterSwitch;
  refs.statusPill = statusPill;
  refs.statusText = statusText;
  refs.versionTag = versionTag;

  return card;
}

function buildNoticeCard() {
  const card = el('section', 'prism-card notice-card is-hidden');
  const title = el('h2', 'notice-title');
  const desc = el('p', 'notice-desc');
  const cmdBox = el('code', 'cmd-box');
  const actions = el('div', 'notice-actions');

  const copyBtn = el('button', 'prism-btn is-primary is-compact');
  copyBtn.type = 'button';
  copyBtn.addEventListener('click', () => {
    copyText(getLaunchCommand(state.platform), t('copied'));
  });

  const reconnectBtn = el('button', 'prism-btn is-compact');
  reconnectBtn.type = 'button';
  reconnectBtn.addEventListener('click', handleReconnect);

  const yieldToggleBtn = el('button', 'prism-btn is-primary is-compact');
  yieldToggleBtn.type = 'button';
  yieldToggleBtn.addEventListener('click', () => {
    commitPrefs({ coexistYieldToStudio: !state.prefs.coexistYieldToStudio });
  });

  actions.append(copyBtn, reconnectBtn, yieldToggleBtn);
  card.append(title, desc, cmdBox, actions);

  refs.noticeCard = card;
  refs.noticeTitle = title;
  refs.noticeDesc = desc;
  refs.noticeCmdBox = cmdBox;
  refs.noticeCopyBtn = copyBtn;
  refs.noticeReconnectBtn = reconnectBtn;
  refs.noticeYieldBtn = yieldToggleBtn;

  return card;
}

function buildPreviewCard() {
  const card = el('section', 'prism-card preview-card');
  const stage = el('div', 'preview-stage');
  const bgLayer = el('div', 'preview-bg-layer');
  const scrimLayer = el('div', 'preview-scrim-layer');
  const win = el('div', 'preview-window');

  // Mini sidebar
  const sidebar = el('div', 'preview-sidebar');
  const dots = el('div', 'preview-dots');
  dots.append(el('span', 'preview-dot'), el('span', 'preview-dot'), el('span', 'preview-dot'));
  sidebar.append(
    dots,
    el('div', 'preview-nav-item is-active'),
    el('div', 'preview-nav-item'),
    el('div', 'preview-nav-item is-short'),
    el('div', 'preview-nav-item')
  );

  // Mini chat pane
  const main = el('div', 'preview-main');
  const topbar = el('div', 'preview-topbar');
  const badge = el('span', 'preview-badge');
  const metrics = el('span', 'preview-metrics tabular');
  topbar.append(badge, metrics);

  const messages = el('div', 'preview-messages');
  messages.append(
    el('div', 'preview-bubble is-user'),
    el('div', 'preview-bubble is-assistant')
  );

  const composer = el('div', 'preview-composer');
  main.append(topbar, messages, composer);

  win.append(sidebar, main);
  stage.append(bgLayer, scrimLayer, win);
  card.appendChild(stage);

  refs.previewBgLayer = bgLayer;
  refs.previewScrimLayer = scrimLayer;
  refs.previewBadge = badge;
  refs.previewMetrics = metrics;
  refs.previewComposer = composer;

  return card;
}

function renderMiniComposer(singleRow) {
  const composer = refs.previewComposer;
  while (composer.firstChild) composer.removeChild(composer.firstChild);

  composer.classList.toggle('is-two-row', !singleRow);
  const plus = el('span', 'preview-composer-plus', '+');
  const line = el('span', 'preview-composer-line');
  const chip = el('span', 'preview-composer-chip', t('previewModel'));
  const send = el('span', 'preview-composer-send', '↑');

  if (singleRow) {
    composer.append(plus, line, chip, send);
  } else {
    const top = el('div', 'preview-composer-top');
    top.append(line);
    const footer = el('div', 'preview-composer-footer');
    const left = el('div', 'preview-composer-top');
    left.append(plus, chip);
    footer.append(left, send);
    composer.append(top, footer);
  }
}

function buildGradientSection() {
  const card = el('section', 'prism-card');
  const head = el('div', 'section-head');
  const title = el('h2', 'section-title');
  const meta = el('span', 'section-meta');
  head.append(title, meta);

  const grid = el('div', 'gradient-grid');
  const tileMap = new Map();

  const addTile = (id, kind) => {
    const btn = el('button', 'grad-tile');
    btn.type = 'button';
    btn.setAttribute('aria-pressed', 'false');
    const swatch = el('span', kind === 'solid' ? 'grad-swatch is-solid' : 'grad-swatch');
    if (kind === 'custom') {
      const badge = el('span', 'grad-swatch-badge');
      badge.appendChild(createSlidersIcon());
      swatch.appendChild(badge);
    }
    const label = el('span', 'grad-label');
    btn.append(swatch, label);
    btn.addEventListener('click', () => {
      commitPrefs({ gradient: id });
    });
    grid.appendChild(btn);
    tileMap.set(id, { btn, swatch, label, kind });
  };

  addTile(SOLID_GRADIENT_ID, 'solid');
  for (const preset of state.catalogs.gradients) {
    addTile(preset.id, 'preset');
  }
  addTile(CUSTOM_GRADIENT_ID, 'custom');

  // Custom Gradient Editor
  const editor = el('div', 'custom-editor is-hidden');

  const styleTrough = el('div', 'segmented-trough');
  const styleBtns = new Map();
  for (const styleId of ['mesh', 'linear', 'radial']) {
    const btn = el('button', 'seg-btn');
    btn.type = 'button';
    btn.addEventListener('click', () => {
      commitPrefs({
        customGradient: {
          ...state.prefs.customGradient,
          style: styleId,
        },
      });
    });
    styleTrough.appendChild(btn);
    styleBtns.set(styleId, btn);
  }

  const angleRow = el('div', 'slider-row');
  const angleHead = el('div', 'slider-head');
  const angleLabel = el('label', 'control-label');
  angleLabel.htmlFor = 'custom-angle-range';
  const angleVal = el('span', 'slider-value tabular');
  angleHead.append(angleLabel, angleVal);

  const angleInput = el('input', 'range-input');
  angleInput.id = 'custom-angle-range';
  angleInput.type = 'range';
  angleInput.min = '0';
  angleInput.max = '360';
  angleInput.step = '1';
  angleInput.addEventListener('input', () => {
    const angle = Number(angleInput.value);
    commitPrefs(
      {
        customGradient: {
          ...state.prefs.customGradient,
          angle,
        },
      },
      { debounce: true }
    );
  });
  angleRow.append(angleHead, angleInput);

  const colorChips = el('div', 'color-chips');
  const actions = el('div', 'custom-actions');

  const addColorBtn = el('button', 'prism-btn is-compact');
  addColorBtn.type = 'button';
  addColorBtn.addEventListener('click', () => {
    const curr = [...state.prefs.customGradient.colors];
    if (curr.length >= 3) return;
    const nextColor =
      EXTRA_ACCENT_STOPS.find((c) => !curr.includes(c)) || '#F472B6';
    curr.push(nextColor);
    commitPrefs({
      customGradient: { ...state.prefs.customGradient, colors: curr },
    });
  });

  const removeColorBtn = el('button', 'prism-btn is-compact');
  removeColorBtn.type = 'button';
  removeColorBtn.addEventListener('click', () => {
    const curr = [...state.prefs.customGradient.colors];
    if (curr.length <= 2) return;
    curr.pop();
    commitPrefs({
      customGradient: { ...state.prefs.customGradient, colors: curr },
    });
  });

  const randomBtn = el('button', 'prism-btn is-compact');
  randomBtn.type = 'button';
  randomBtn.addEventListener('click', () => {
    const palette = RANDOM_PALETTES[Math.floor(Math.random() * RANDOM_PALETTES.length)];
    const styles = ['mesh', 'linear', 'radial'];
    const style = styles[Math.floor(Math.random() * styles.length)];
    const angle = Math.floor(Math.random() * 24) * 15;
    commitPrefs({
      gradient: CUSTOM_GRADIENT_ID,
      customGradient: {
        style,
        angle,
        colors: [...palette],
      },
    });
  });

  const copyCssBtn = el('button', 'prism-btn is-compact');
  copyCssBtn.type = 'button';
  copyCssBtn.addEventListener('click', () => {
    const cssVal = buildGradientLayersCss(state.prefs.customGradient, {
      dark: state.theme === 'dark',
    });
    copyText(`background: ${cssVal};`, t('copiedCss'));
  });

  actions.append(addColorBtn, removeColorBtn, randomBtn, copyCssBtn);
  editor.append(styleTrough, angleRow, colorChips, actions);

  card.append(head, grid, editor);

  refs.gradCard = card;
  refs.gradTitle = title;
  refs.gradMeta = meta;
  refs.gradTiles = tileMap;
  refs.customEditor = editor;
  refs.customStyleBtns = styleBtns;
  refs.customAngleLabel = angleLabel;
  refs.customAngleVal = angleVal;
  refs.customAngleInput = angleInput;
  refs.colorChips = colorChips;
  refs.addColorBtn = addColorBtn;
  refs.removeColorBtn = removeColorBtn;
  refs.randomBtn = randomBtn;
  refs.copyCssBtn = copyCssBtn;

  return card;
}

function renderCustomColorChips() {
  const wrap = refs.colorChips;
  const colors = state.prefs.customGradient.colors;

  // Rebuild chip elements only when count changes to preserve focus during typing/dragging.
  if (wrap.childElementCount !== colors.length) {
    while (wrap.firstChild) wrap.removeChild(wrap.firstChild);
    colors.forEach((hex, idx) => {
      const chip = el('div', 'color-chip');
      const pickerWrap = el('span', 'color-picker-wrap');
      const picker = el('input', 'color-input');
      picker.type = 'color';
      picker.value = hex;
      picker.setAttribute('aria-label', `Color ${idx + 1}`);

      const hexInput = el('input', 'hex-input tabular');
      hexInput.type = 'text';
      hexInput.maxLength = 7;
      hexInput.spellcheck = false;
      hexInput.autocomplete = 'off';
      hexInput.value = hex;
      hexInput.setAttribute('aria-label', `Hex color ${idx + 1}`);

      picker.addEventListener('input', () => {
        const nextHex = normalizeHexColor(picker.value, hex);
        hexInput.value = nextHex;
        hexInput.classList.remove('is-invalid');
        const nextColors = [...state.prefs.customGradient.colors];
        nextColors[idx] = nextHex;
        commitPrefs(
          { customGradient: { ...state.prefs.customGradient, colors: nextColors } },
          { debounce: true }
        );
      });

      const applyHexText = (commitIfValidOnly) => {
        const raw = hexInput.value.trim();
        const candidate = raw.startsWith('#') ? raw : `#${raw}`;
        const norm = normalizeHexColor(candidate, '');
        if (norm) {
          hexInput.classList.remove('is-invalid');
          picker.value = norm;
          if (!commitIfValidOnly) hexInput.value = norm;
          const nextColors = [...state.prefs.customGradient.colors];
          nextColors[idx] = norm;
          commitPrefs(
            { customGradient: { ...state.prefs.customGradient, colors: nextColors } },
            { debounce: commitIfValidOnly }
          );
        } else if (!commitIfValidOnly) {
          hexInput.value = state.prefs.customGradient.colors[idx] || DEFAULT_CUSTOM_GRADIENT.colors[0];
          hexInput.classList.remove('is-invalid');
        } else {
          hexInput.classList.add('is-invalid');
        }
      };

      hexInput.addEventListener('input', () => applyHexText(true));
      hexInput.addEventListener('blur', () => applyHexText(false));
      hexInput.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          applyHexText(false);
          hexInput.blur();
        }
      });

      pickerWrap.appendChild(picker);
      chip.append(pickerWrap, hexInput);
      wrap.appendChild(chip);
    });
  } else {
    Array.from(wrap.children).forEach((chip, idx) => {
      const hex = colors[idx];
      const picker = chip.querySelector('.color-input');
      const hexInput = chip.querySelector('.hex-input');
      if (picker && picker.value.toUpperCase() !== hex) {
        picker.value = hex;
      }
      if (hexInput && document.activeElement !== hexInput && hexInput.value.toUpperCase() !== hex) {
        hexInput.value = hex;
        hexInput.classList.remove('is-invalid');
      }
    });
  }

  refs.addColorBtn.disabled = colors.length >= 3;
  refs.removeColorBtn.disabled = colors.length <= 2;
}

function buildAtmosphereSection() {
  const card = el('section', 'prism-card');
  const head = el('div', 'section-head');
  const title = el('h2', 'section-title');
  head.appendChild(title);

  const stack = el('div', 'slider-stack');

  // Gradient Opacity (0-100%)
  const opRow = el('div', 'slider-row');
  const opHead = el('div', 'slider-head');
  const opLabel = el('label', 'control-label');
  opLabel.htmlFor = 'opacity-range';
  const opVal = el('span', 'slider-value tabular');
  opHead.append(opLabel, opVal);
  const opInput = el('input', 'range-input');
  opInput.id = 'opacity-range';
  opInput.type = 'range';
  opInput.min = '0';
  opInput.max = '100';
  opInput.step = '1';
  opInput.addEventListener('input', () => {
    commitPrefs({ opacity: Number(opInput.value) }, { debounce: true });
  });
  opRow.append(opHead, opInput);

  // Readability Scrim (0-85%)
  const dimRow = el('div', 'slider-row');
  const dimHead = el('div', 'slider-head');
  const dimLabel = el('label', 'control-label');
  dimLabel.htmlFor = 'scrim-range';
  const dimVal = el('span', 'slider-value tabular');
  dimHead.append(dimLabel, dimVal);
  const dimInput = el('input', 'range-input');
  dimInput.id = 'scrim-range';
  dimInput.type = 'range';
  dimInput.min = '0';
  dimInput.max = '85';
  dimInput.step = '1';
  dimInput.addEventListener('input', () => {
    commitPrefs({ dim: Number(dimInput.value) }, { debounce: true });
  });
  dimRow.append(dimHead, dimInput);

  stack.append(opRow, dimRow);
  card.append(head, stack);

  refs.atmoCard = card;
  refs.atmoTitle = title;
  refs.opacityLabel = opLabel;
  refs.opacityVal = opVal;
  refs.opacityInput = opInput;
  refs.scrimLabel = dimLabel;
  refs.scrimVal = dimVal;
  refs.scrimInput = dimInput;

  return card;
}

function buildAccentRadiusSection() {
  const card = el('section', 'prism-card');
  const head = el('div', 'section-head');
  const title = el('h2', 'section-title');
  head.appendChild(title);

  // Accent swatches
  const accentGroup = el('div', 'control-group');
  const accentHead = el('div', 'slider-head');
  const accentLabel = el('span', 'control-label');
  const accentMeta = el('span', 'section-meta');
  accentHead.append(accentLabel, accentMeta);

  const accentRow = el('div', 'accent-row');
  const accentBtns = new Map();
  for (const item of state.catalogs.accents) {
    const btn = el('button', 'accent-swatch');
    btn.type = 'button';
    btn.setAttribute('aria-pressed', 'false');
    const icon = createCheckIcon();
    icon.style.opacity = '0';
    btn.appendChild(icon);
    btn.addEventListener('click', () => {
      commitPrefs({ accent: item.id });
    });
    accentRow.appendChild(btn);
    accentBtns.set(item.id, { btn, icon, item });
  }
  accentGroup.append(accentHead, accentRow);

  const divider = el('div', 'control-divider');

  // Corner radius segmented control
  const radiusGroup = el('div', 'control-group');
  const radiusLabel = el('span', 'control-label');
  const radiusTrough = el('div', 'segmented-trough');
  const radiusBtns = new Map();
  for (const item of state.catalogs.radii) {
    const btn = el('button', 'seg-btn');
    btn.type = 'button';
    btn.addEventListener('click', () => {
      commitPrefs({ radius: item.id });
    });
    radiusTrough.appendChild(btn);
    radiusBtns.set(item.id, { btn, item });
  }
  radiusGroup.append(radiusLabel, radiusTrough);

  card.append(head, accentGroup, divider, radiusGroup);

  refs.accentCard = card;
  refs.accentSectionTitle = title;
  refs.accentLabel = accentLabel;
  refs.accentMeta = accentMeta;
  refs.accentBtns = accentBtns;
  refs.radiusLabel = radiusLabel;
  refs.radiusBtns = radiusBtns;

  return card;
}

function buildLayoutPolishSection() {
  const card = el('section', 'prism-card');
  const head = el('div', 'section-head');
  const title = el('h2', 'section-title');
  head.appendChild(title);

  const stack = el('div', 'polish-stack');

  // Single-row composer toggle
  const singleRow = el('div', 'toggle-row');
  const singleCopy = el('div', 'toggle-copy');
  const singleLabel = el('span', 'control-label');
  const singleSub = el('span', 'control-sub');
  singleCopy.append(singleLabel, singleSub);
  const singleSwitch = createSwitchButton(() => {
    commitPrefs({ singleRowComposer: !state.prefs.singleRowComposer });
  });
  singleRow.append(singleCopy, singleSwitch);

  // Motion
  const motionGroup = el('div', 'control-group');
  const motionLabel = el('span', 'control-label');
  const motionTrough = el('div', 'segmented-trough');
  const motionBtns = new Map();
  for (const item of state.catalogs.motions) {
    const btn = el('button', 'seg-btn');
    btn.type = 'button';
    btn.addEventListener('click', () => {
      commitPrefs({ motion: item.id });
    });
    motionTrough.appendChild(btn);
    motionBtns.set(item.id, { btn, item });
  }
  motionGroup.append(motionLabel, motionTrough);

  // CJK Scale
  const cjkGroup = el('div', 'control-group');
  const cjkLabel = el('span', 'control-label');
  const cjkTrough = el('div', 'segmented-trough');
  const cjkBtns = new Map();
  for (const item of state.catalogs.cjkScales) {
    const btn = el('button', 'seg-btn tabular');
    btn.type = 'button';
    btn.addEventListener('click', () => {
      commitPrefs({ cjkFontScale: item.id });
    });
    cjkTrough.appendChild(btn);
    cjkBtns.set(item.id, { btn, item });
  }
  cjkGroup.append(cjkLabel, cjkTrough);

  // Footer with Reset button
  const footer = el('div', 'footer-row');
  const resetBtn = el('button', 'prism-btn');
  resetBtn.type = 'button';
  resetBtn.addEventListener('click', handleReset);
  footer.appendChild(resetBtn);

  stack.append(singleRow, motionGroup, cjkGroup, footer);
  card.append(head, stack);

  refs.polishCard = card;
  refs.polishTitle = title;
  refs.singleLabel = singleLabel;
  refs.singleSub = singleSub;
  refs.singleSwitch = singleSwitch;
  refs.motionLabel = motionLabel;
  refs.motionBtns = motionBtns;
  refs.cjkLabel = cjkLabel;
  refs.cjkBtns = cjkBtns;
  refs.resetBtn = resetBtn;

  return card;
}

function buildApp() {
  const app = document.getElementById('app');
  if (!app) return;
  while (app.firstChild) app.removeChild(app.firstChild);

  const toast = el('div', 'toast-banner');
  toast.setAttribute('role', 'status');
  refs.toast = toast;

  app.append(
    buildHeader(),
    buildNoticeCard(),
    buildPreviewCard(),
    buildGradientSection(),
    buildAtmosphereSection(),
    buildAccentRadiusSection(),
    buildLayoutPolishSection(),
    toast
  );

  refs.rootBuilt = true;
}

/* -------------------------------------------------------------------------- */
/* Render & Sync                                                              */
/* -------------------------------------------------------------------------- */

function getPresetLabel(preset) {
  return state.lang === 'zh' ? preset.zh : preset.en;
}

function renderStaticCopy() {
  refs.langBtn.textContent = t('langSwitch');
  refs.langBtn.setAttribute('aria-label', t('langSwitchAria'));
  refs.masterSwitch.setAttribute('aria-label', t('masterToggleAria'));
  refs.versionTag.textContent = `v${state.version}`;

  refs.gradTitle.textContent = t('sectionGradient');
  refs.customStyleBtns.get('mesh').textContent = t('styleMesh');
  refs.customStyleBtns.get('linear').textContent = t('styleLinear');
  refs.customStyleBtns.get('radial').textContent = t('styleRadial');
  refs.customAngleLabel.textContent = t('angleLabel');
  refs.addColorBtn.textContent = t('addColor');
  refs.removeColorBtn.textContent = t('removeColor');
  refs.randomBtn.textContent = t('randomGrad');
  refs.copyCssBtn.textContent = t('copyCss');

  refs.atmoTitle.textContent = t('sectionAtmosphere');
  refs.opacityLabel.textContent = t('opacityLabel');
  refs.scrimLabel.textContent = t('scrimLabel');

  refs.accentSectionTitle.textContent = t('sectionAccentRadius');
  refs.accentLabel.textContent = t('accentLabel');
  refs.radiusLabel.textContent = t('radiusLabel');

  refs.polishTitle.textContent = t('sectionLayoutPolish');
  refs.singleLabel.textContent = t('singleRowLabel');
  refs.singleSub.textContent = t('singleRowSub');
  refs.singleSwitch.setAttribute('aria-label', t('singleRowLabel'));
  refs.motionLabel.textContent = t('motionLabel');
  refs.cjkLabel.textContent = t('cjkScaleLabel');
  refs.resetBtn.textContent = t('resetBtn');

  for (const [id, entry] of refs.gradTiles.entries()) {
    if (entry.kind === 'solid') {
      entry.label.textContent = t('solidLabel');
    } else if (entry.kind === 'custom') {
      entry.label.textContent = t('customLabel');
    } else {
      const preset = state.catalogs.gradients.find((g) => g.id === id);
      if (preset) entry.label.textContent = getPresetLabel(preset);
    }
  }

  for (const { btn, item } of refs.radiusBtns.values()) {
    btn.textContent = getPresetLabel(item);
  }
  for (const { btn, item } of refs.motionBtns.values()) {
    btn.textContent = getPresetLabel(item);
  }
  for (const { btn, item } of refs.cjkBtns.values()) {
    btn.textContent = `${item.id}%`;
    btn.title = getPresetLabel(item);
  }
}

function renderStatusAndNotice() {
  const st = state.status;
  const isYielded =
    Boolean(st.yieldedCount > 0) ||
    (Boolean(st.agyStudioDetected) && Boolean(state.prefs.coexistYieldToStudio));
  const isConnected = Number(st.connectedCount) > 0;

  refs.statusPill.classList.remove('is-connected', 'is-disconnected', 'is-yielded');
  if (isYielded) {
    refs.statusPill.classList.add('is-yielded');
    refs.statusText.textContent = t('statusYielded');
  } else if (isConnected) {
    refs.statusPill.classList.add('is-connected');
    refs.statusText.textContent = t('statusConnected')(st.port);
  } else {
    refs.statusPill.classList.add('is-disconnected');
    refs.statusText.textContent = t('statusDisconnected');
  }

  // Contextual Notice Card
  refs.noticeCard.classList.remove('is-hidden', 'is-disconnected', 'is-yielding');
  if (isYielded) {
    refs.noticeCard.classList.add('is-yielding');
    refs.noticeTitle.textContent = t('noticeYieldTitle');
    refs.noticeDesc.textContent = t('noticeYieldBody');
    refs.noticeCmdBox.style.display = 'none';
    refs.noticeCopyBtn.style.display = 'none';
    refs.noticeReconnectBtn.style.display = 'none';
    refs.noticeYieldBtn.style.display = '';
    refs.noticeYieldBtn.textContent = t('takeOverBtn');
  } else if (!isConnected) {
    refs.noticeCard.classList.add('is-disconnected');
    refs.noticeTitle.textContent = t('noticeDisconnectedTitle');
    refs.noticeDesc.textContent = t('noticeDisconnectedBody');
    refs.noticeCmdBox.style.display = '';
    refs.noticeCmdBox.textContent = getLaunchCommand(state.platform);
    refs.noticeCopyBtn.style.display = '';
    refs.noticeCopyBtn.textContent = t('copyCmd');
    refs.noticeReconnectBtn.style.display = '';
    refs.noticeReconnectBtn.disabled = state.reconnecting;
    refs.noticeReconnectBtn.textContent = state.reconnecting ? t('reconnecting') : t('reconnect');
    refs.noticeYieldBtn.style.display = 'none';
  } else if (st.agyStudioDetected && !state.prefs.coexistYieldToStudio) {
    refs.noticeCard.classList.add('is-yielding');
    refs.noticeTitle.textContent = t('noticeOverrideTitle');
    refs.noticeDesc.textContent = t('noticeOverrideBody');
    refs.noticeCmdBox.style.display = 'none';
    refs.noticeCopyBtn.style.display = 'none';
    refs.noticeReconnectBtn.style.display = 'none';
    refs.noticeYieldBtn.style.display = '';
    refs.noticeYieldBtn.textContent = t('keepYieldingBtn');
  } else {
    refs.noticeCard.classList.add('is-hidden');
  }
}

function renderDynamicState() {
  const dark = state.theme === 'dark';
  const prefs = state.prefs;

  // Header controls
  refs.masterSwitch.setAttribute('aria-checked', prefs.enabled ? 'true' : 'false');
  renderStatusAndNotice();

  // Dim editing sections gently when master switch is off (still editable!)
  for (const c of [refs.gradCard, refs.atmoCard, refs.accentCard, refs.polishCard]) {
    c.classList.toggle('is-muted', !prefs.enabled);
  }

  // Live Mini Preview
  const activeSpec = getActiveGradientSpec();
  if (activeSpec) {
    refs.previewBgLayer.style.backgroundImage = buildGradientLayersCss(activeSpec, { dark });
    refs.previewBgLayer.style.opacity = String(prefs.opacity / 100);
  } else {
    refs.previewBgLayer.style.backgroundImage = 'none';
    refs.previewBgLayer.style.opacity = '0';
  }
  refs.previewScrimLayer.style.opacity = prefs.enabled ? String(prefs.dim / 100) : '0';

  let activeGradName = t('previewSolid');
  if (!prefs.enabled) {
    activeGradName = t('previewPaused');
  } else if (prefs.gradient === CUSTOM_GRADIENT_ID) {
    activeGradName = t('previewCustom');
  } else if (prefs.gradient !== SOLID_GRADIENT_ID) {
    const p = state.catalogs.gradients.find((g) => g.id === prefs.gradient);
    if (p) activeGradName = getPresetLabel(p);
  }
  refs.previewBadge.textContent = activeGradName;
  refs.previewMetrics.textContent = `${prefs.opacity}% · ${prefs.dim}%`;
  if (refs.lastSingleRow !== prefs.singleRowComposer || refs.lastComposerLang !== state.lang) {
    refs.lastSingleRow = prefs.singleRowComposer;
    refs.lastComposerLang = state.lang;
    renderMiniComposer(prefs.singleRowComposer);
  }

  // Gradient Palette
  refs.gradMeta.textContent = activeGradName;
  for (const [id, entry] of refs.gradTiles.entries()) {
    const active = prefs.gradient === id;
    entry.btn.classList.toggle('is-active', active);
    entry.btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    if (entry.kind === 'preset') {
      const preset = state.catalogs.gradients.find((g) => g.id === id);
      if (preset) {
        entry.swatch.style.backgroundImage = buildGradientLayersCss(preset, { dark });
      }
    } else if (entry.kind === 'custom') {
      entry.swatch.style.backgroundImage = buildGradientLayersCss(prefs.customGradient, { dark });
    }
  }

  // Custom Gradient Editor
  const showCustom = prefs.gradient === CUSTOM_GRADIENT_ID;
  refs.customEditor.classList.toggle('is-hidden', !showCustom);
  if (showCustom) {
    for (const [styleId, btn] of refs.customStyleBtns.entries()) {
      const active = prefs.customGradient.style === styleId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    refs.customAngleInput.value = String(prefs.customGradient.angle);
    refs.customAngleVal.textContent = `${prefs.customGradient.angle}°`;
    renderCustomColorChips();
  }

  // Atmosphere Sliders
  refs.opacityInput.value = String(prefs.opacity);
  refs.opacityVal.textContent = `${prefs.opacity}%`;
  refs.scrimInput.value = String(prefs.dim);
  refs.scrimVal.textContent = `${prefs.dim}%`;

  // Accent Swatches
  const activeAccent =
    state.catalogs.accents.find((a) => a.id === prefs.accent) || state.catalogs.accents[0];
  refs.accentMeta.textContent = getPresetLabel(activeAccent);
  for (const [id, entry] of refs.accentBtns.entries()) {
    const active = prefs.accent === id;
    entry.btn.style.background = dark ? entry.item.dark : entry.item.light;
    entry.btn.classList.toggle('is-active', active);
    entry.btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    entry.btn.setAttribute('aria-label', getPresetLabel(entry.item));
    entry.btn.title = getPresetLabel(entry.item);
    entry.icon.style.opacity = active ? '1' : '0';
  }

  // Corner Radius
  for (const [id, entry] of refs.radiusBtns.entries()) {
    const active = prefs.radius === id;
    entry.btn.classList.toggle('is-active', active);
    entry.btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  // Layout & Polish
  refs.singleSwitch.setAttribute('aria-checked', prefs.singleRowComposer ? 'true' : 'false');
  for (const [id, entry] of refs.motionBtns.entries()) {
    const active = prefs.motion === id;
    entry.btn.classList.toggle('is-active', active);
    entry.btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  for (const [id, entry] of refs.cjkBtns.entries()) {
    const active = prefs.cjkFontScale === id;
    entry.btn.classList.toggle('is-active', active);
    entry.btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

function renderAllTextAndState() {
  renderStaticCopy();
  renderDynamicState();
}

/* -------------------------------------------------------------------------- */
/* Boot                                                                       */
/* -------------------------------------------------------------------------- */

async function init() {
  document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
  syncHostTheme();

  // Listen to Antigravity host theme changes, :root style mutations, and OS preference.
  window.addEventListener('agy-host-theme-change', syncHostTheme);
  document.addEventListener('agy-host-theme-change', syncHostTheme);

  const rootObserver = new MutationObserver(() => syncHostTheme());
  rootObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['style', 'class'],
  });

  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', syncHostTheme);
    }
  }

  await fetchInitialState();
  buildApp();
  applyVisualTokens();
  renderAllTextAndState();

  window.setInterval(pollStatus, POLL_INTERVAL_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) pollStatus();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
