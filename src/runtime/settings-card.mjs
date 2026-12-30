/**
 * Pure-DOM embedded Appearance settings card mounted inside Antigravity's native
 * Settings -> Appearance modal (`#agy-gradient-settings-section`).
 * Matches `src/styles/settings-card.css` classes verbatim; zero unsafe HTML string sinks;
 * updates element attributes, styles, and labels in place without destroying focused inputs.
 */
import { DOM_IDS, OWN_ATTR } from '../shared/constants.mjs';
import {
  CUSTOM_GRADIENT_ID,
  CUSTOM_WALLPAPER_ID,
  GRADIENT_CATALOG,
  MAX_SAVED_GRADIENTS,
  SAVED_GRADIENT_PREFIX,
  SOLID_GRADIENT_ID,
  buildGradientLayersCss,
  isActiveGradientId,
  normalizeHexColor,
  sanitizeCustomGradient,
  sanitizeSavedGradients,
} from '../shared/gradients.mjs';
import {
  ACCENT_CATALOG,
  ALLOWED_WALLPAPER_MIMES,
  CJK_SCALE_CATALOG,
  DEFAULT_PREFS,
  GRADIENT_MOTION_CATALOG,
  GRADIENT_MOTION_SPEED_CATALOG,
  MAX_CUSTOM_WALLPAPER_BYTES,
  RADIUS_CATALOG,
  sanitizePrefs,
} from '../shared/prefs.mjs';

const SETTINGS_CARD_DEBOUNCE_MS = 100;
const SETTINGS_CARD_DIALOG_SELECTOR = '[role="dialog"].settings-modal-container';
const SETTINGS_MODAL_BG_IMG_ID = 'agy-gradient-modal-bg-img';
const SETTINGS_CARD_SIDEBAR_SELECTOR = '[data-testid="settings-sidebar"]';
const SETTINGS_CARD_THEME_TOGGLE_SELECTOR = 'button[data-testid="theme-code-preview-toggle"]';
const SETTINGS_CARD_IGNORE_SELECTOR =
  '[data-testid="conversation-list-sidebar"], [data-testid="autoscroll-viewport"], #agy-gradient-settings-section';

const SETTINGS_CARD_STYLES = Object.freeze([
  Object.freeze({ id: 'mesh', zh: '弥散', en: 'Mesh' }),
  Object.freeze({ id: 'linear', zh: '线性', en: 'Linear' }),
  Object.freeze({ id: 'radial', zh: '径向', en: 'Radial' }),
]);

const SETTINGS_CARD_RANDOM_PALETTES = Object.freeze([
  Object.freeze(['#38BDF8', '#A78BFA', '#F472B6']),
  Object.freeze(['#2DD4BF', '#38BDF8', '#6366F1']),
  Object.freeze(['#FB923C', '#EC4899', '#8B5CF6']),
  Object.freeze(['#34D399', '#10B981', '#0EA5E9']),
  Object.freeze(['#F59E0B', '#F43F5E', '#A855F7']),
  Object.freeze(['#60A5FA', '#818CF8', '#C084FC']),
  Object.freeze(['#06B6D4', '#3B82F6', '#EC4899']),
  Object.freeze(['#F472B6', '#FDBA74', '#38BDF8']),
  Object.freeze(['#22C55E', '#14B8A6', '#0284C7']),
  Object.freeze(['#E879F9', '#6366F1', '#38BDF8']),
]);

const SETTINGS_CARD_EXTRA_STOPS = Object.freeze([
  '#F472B6',
  '#38BDF8',
  '#A78BFA',
  '#34D399',
  '#FB923C',
  '#FBBF24',
]);

const SETTINGS_CARD_ALLOWED_MIME_SET = new Set(ALLOWED_WALLPAPER_MIMES);

const SETTINGS_CARD_I18N = Object.freeze({
  zh: Object.freeze({
    sectionTitle: '背景与液态玻璃',
    reset: '恢复默认',
    enableBtn: '启用',
    pausedTitle: '外观美化已暂停',
    pausedDesc: '当前显示 Antigravity 原生界面，点击右侧开关即可恢复背景与液态玻璃效果。',
    masterToggleAria: '启用或暂停背景与液态玻璃外观',
    backdropLabel: '背景样式',
    solid: '纯色',
    customGrad: '自定义渐变',
    customWp: '自定义壁纸',
    badgeCustom: '自定义',
    badgeUploaded: '已上传',
    styleLabel: '渐变模式',
    angleLabel: '角度',
    colorsLabel: '色标',
    addColor: '+ 加色',
    removeColor: '- 删色',
    random: '随机',
    copyCss: '复制 CSS',
    copiedCss: '已复制',
    savePresetPlaceholder: '搭配名称（可选）',
    savePresetBtn: '保存搭配',
    savedPresetDone: '已保存 ✓',
    savePresetLimit: '最多保存 12 组',
    deletePresetAria: '删除已保存渐变',
    defaultSavedPrefix: '自定义',
    dropTitle: '选择或拖放本地图片',
    dropTitleHasImg: '已加载自定义壁纸',
    dropHint: '支持 PNG / JPG / WebP，最大 8 MB',
    dropHintHasImg: '点击区域或拖放新图片以更换（PNG / JPG / WebP，≤ 8 MB）',
    changeImage: '更换壁纸',
    clearImage: '清除壁纸',
    blurLabel: '背景模糊',
    opacityLabel: '背景透明度',
    scrimLabel: '可读性遮罩',
    dynamicGradientLabel: '动态渐变',
    dynamicGradientSub: '开启后可调控动效；关闭保持纯静态零开销，切后台自动暂停',
    dynamicModeLabel: '动效模式',
    dynamicSpeedLabel: '变化节奏',
    dynamicPausedNote: '界面动效已关闭，动态渐变已自动暂停',
    accentLabel: '强调色',
    radiusLabel: '圆角风格',
    singleRowLabel: '单行融合输入栏',
    singleRowSub: '将底部操作栏与输入框融合为紧凑单行胶囊',
    liquidGlassLabel: '液态玻璃',
    liquidGlassDesc: '关闭后切为极简通透扁平风格，保留渐变、强调色与布局增强',
    cjkScaleLabel: '中文字体微调',
    errInvalidType: '仅支持 PNG、JPG 或 WebP 格式图片',
    errTooLarge: '图片大小不能超过 8 MB',
    errReadFailed: '读取图片失败，请重试',
  }),
  en: Object.freeze({
    sectionTitle: 'Backdrop & Liquid Glass',
    reset: 'Reset',
    enableBtn: 'Enable',
    pausedTitle: 'Backdrop & Liquid Glass paused',
    pausedDesc: 'Native Antigravity styling is active. Re-enable anytime to restore backdrop and liquid glass.',
    masterToggleAria: 'Enable or pause Backdrop & Liquid Glass appearance',
    backdropLabel: 'Backdrop',
    solid: 'Solid',
    customGrad: 'Custom Gradient',
    customWp: 'Custom Image',
    badgeCustom: 'CSS',
    badgeUploaded: 'IMG',
    styleLabel: 'Style',
    angleLabel: 'Angle',
    colorsLabel: 'Colors',
    addColor: '+ Color',
    removeColor: '- Remove',
    random: 'Random',
    copyCss: 'Copy CSS',
    copiedCss: 'Copied',
    savePresetPlaceholder: 'Preset name (optional)',
    savePresetBtn: 'Save Preset',
    savedPresetDone: 'Saved ✓',
    savePresetLimit: 'Max 12 presets',
    deletePresetAria: 'Delete saved gradient',
    defaultSavedPrefix: 'Custom',
    dropTitle: 'Choose or drop a local image',
    dropTitleHasImg: 'Custom wallpaper loaded',
    dropHint: 'PNG, JPG, or WebP up to 8 MB',
    dropHintHasImg: 'Click or drop another image to replace (PNG / JPG / WebP, ≤ 8 MB)',
    changeImage: 'Change Image',
    clearImage: 'Clear',
    blurLabel: 'Blur',
    opacityLabel: 'Backdrop Opacity',
    scrimLabel: 'Readability Scrim',
    dynamicGradientLabel: 'Dynamic Gradient',
    dynamicGradientSub: 'Off stays static with zero overhead; pauses in background',
    dynamicModeLabel: 'Effect Mode',
    dynamicSpeedLabel: 'Pace',
    dynamicPausedNote: 'Interface motion is Off — dynamic gradient paused',
    accentLabel: 'Accent',
    radiusLabel: 'Corner Radius',
    singleRowLabel: 'Single-Row Composer',
    singleRowSub: 'Fuse composer actions into one compact glass row',
    liquidGlassLabel: 'Liquid Glass',
    liquidGlassDesc: 'Turn off for a clean flat translucent style while keeping gradients and accents',
    cjkScaleLabel: 'CJK Scale',
    errInvalidType: 'Only PNG, JPG, or WebP images are supported',
    errTooLarge: 'Image must be 8 MB or smaller',
    errReadFailed: 'Failed to read image file',
  }),
});

function scDetectLang(doc) {
  const raw = String(
    doc?.documentElement?.lang || doc?.documentElement?.getAttribute?.('lang') || ''
  ).trim();
  return /^zh/i.test(raw) ? 'zh' : 'en';
}

function scSetClass(el, className, active) {
  if (!el?.classList) return;
  if (active) el.classList.add(className);
  else el.classList.remove(className);
}

function scSetHidden(el, isHidden) {
  if (!el) return;
  el.hidden = Boolean(isHidden);
  if (isHidden) el.setAttribute?.('hidden', '');
  else el.removeAttribute?.('hidden');
  scSetClass(el, 'is-hidden', Boolean(isHidden));
}

function scCreateEl(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.setAttribute('class', className);
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function scIsIgnoredMutationTarget(node) {
  const el = node && node.nodeType === 1 ? node : node?.parentElement || null;
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(el.closest(SETTINGS_CARD_IGNORE_SELECTOR));
}

function scFindAnchor(doc) {
  if (!doc || typeof doc.querySelector !== 'function') return null;
  let dialog = doc.querySelector(SETTINGS_CARD_DIALOG_SELECTOR);
  if (!dialog) {
    const sidebar = doc.querySelector(SETTINGS_CARD_SIDEBAR_SELECTOR);
    dialog = sidebar?.closest?.('[role="dialog"]') || null;
  }
  if (!dialog || typeof dialog.querySelector !== 'function') return null;

  const toggle = dialog.querySelector(SETTINGS_CARD_THEME_TOGGLE_SELECTOR);
  if (!toggle) return null;

  const themeCard = toggle.closest?.('.agy-card') || null;
  const themeSection = themeCard?.parentElement?.parentElement || null;
  if (!themeSection || !themeSection.parentElement) return null;

  return { dialog, themeSection, container: themeSection.parentElement };
}

function scIsValidImageDataUrl(raw) {
  return typeof raw === 'string' && /^data:image\/(?:png|jpeg|webp);base64,/i.test(raw);
}

function scSetImgSrcSafe(img, src) {
  if (!img) return;
  if (src) {
    if (img.getAttribute?.('src') !== src) img.setAttribute('src', src);
    if (img.src !== src) {
      try {
        img.src = src;
      } catch {
        // Ignore read-only mock property.
      }
    }
    return;
  }
  if (img.hasAttribute?.('src')) img.removeAttribute('src');
  if (img.src) {
    try {
      img.src = '';
    } catch {
      // Ignore read-only mock property.
    }
  }
}

export function createSettingsCardController({
  doc,
  win,
  onPatchPrefs,
  onReset,
  onUploadWallpaper,
  onClearWallpaper,
} = {}) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  const w = win || (typeof window !== 'undefined' ? window : null);

  let active = false;
  let disposed = false;
  let currentPrefs = sanitizePrefs(DEFAULT_PREFS);
  let currentMeta = {
    themeMode: 'light',
    customWallpaperDataUrl: '',
    hasCustomWallpaper: false,
  };
  let currentLang = scDetectLang(d);
  let copyFeedbackActive = false;
  let copyTimer = null;
  let saveFeedbackActive = false;
  let saveFeedbackTimer = null;
  let errorKey = '';
  let scLastDynamicMode = 'flow';

  let sectionEl = null;
  let ui = null;
  let observer = null;
  let bodyObserved = false;
  let debounceTimer = null;

  const t = (key) => SETTINGS_CARD_I18N[currentLang][key];

  function emitPatch(patch, opts) {
    if (disposed || typeof onPatchPrefs !== 'function') return;
    onPatchPrefs(patch, opts);
  }

  function updateCustomGradient(mutator, opts) {
    const base = sanitizeCustomGradient(currentPrefs.customGradient);
    const next = sanitizeCustomGradient(mutator(base), base);
    emitPatch({ gradient: CUSTOM_GRADIENT_ID, customGradient: next }, opts);
  }

  function copyCssToClipboard() {
    const dark = currentMeta.themeMode === 'dark';
    const cssText = buildGradientLayersCss(currentPrefs.customGradient, { dark });
    if (!cssText) return;

    const markCopied = () => {
      copyFeedbackActive = true;
      if (ui?.copyCssBtn) ui.copyCssBtn.textContent = t('copiedCss');
      if (copyTimer !== null) (w?.clearTimeout || clearTimeout)(copyTimer);
      copyTimer = (w?.setTimeout || setTimeout)(() => {
        copyTimer = null;
        copyFeedbackActive = false;
        if (ui?.copyCssBtn) ui.copyCssBtn.textContent = t('copyCss');
      }, 1600);
    };

    const nav = w?.navigator || (typeof navigator !== 'undefined' ? navigator : null);
    if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
      Promise.resolve(nav.clipboard.writeText(cssText))
        .then(markCopied)
        .catch(() => fallbackCopy(cssText, markCopied));
      return;
    }
    fallbackCopy(cssText, markCopied);
  }

  function fallbackCopy(text, onDone) {
    if (!d?.body || typeof d.createElement !== 'function') return;
    try {
      const area = d.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      d.body.appendChild(area);
      area.select?.();
      d.execCommand?.('copy');
      area.remove?.();
      onDone();
    } catch {
      // Ignore clipboard failure in restricted context.
    }
  }

  function setError(key) {
    errorKey = key || '';
    if (!ui?.wpError) return;
    if (errorKey) {
      ui.wpError.textContent = t(errorKey);
      scSetHidden(ui.wpError, false);
    } else {
      ui.wpError.textContent = '';
      scSetHidden(ui.wpError, true);
    }
  }

  function handleSelectedFile(file) {
    if (!file) return;
    const rawMime = String(file.type || '').toLowerCase();
    const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    if (!SETTINGS_CARD_ALLOWED_MIME_SET.has(normalizedMime)) {
      setError('errInvalidType');
      return;
    }
    if (typeof file.size === 'number' && file.size > MAX_CUSTOM_WALLPAPER_BYTES) {
      setError('errTooLarge');
      return;
    }
    const FileReaderCtor = w?.FileReader || (typeof FileReader !== 'undefined' ? FileReader : null);
    if (!FileReaderCtor) {
      setError('errReadFailed');
      return;
    }
    const reader = new FileReaderCtor();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!scIsValidImageDataUrl(result)) {
        setError('errInvalidType');
        return;
      }
      setError('');
      if (typeof onUploadWallpaper === 'function') {
        onUploadWallpaper(result);
      }
    };
    reader.onerror = () => {
      setError('errReadFailed');
    };
    try {
      reader.readAsDataURL(file);
    } catch {
      setError('errReadFailed');
    }
  }

  function openFilePicker() {
    if (!ui?.fileInput) return;
    try {
      ui.fileInput.value = '';
    } catch {
      // Ignore mock value assignment error.
    }
    ui.fileInput.click?.();
  }

  function createSwitch(controlName, onToggle) {
    const btn = scCreateEl(d, 'button', 'ag-grad-set-switch');
    btn.setAttribute('type', 'button');
    btn.setAttribute('role', 'switch');
    btn.setAttribute('aria-checked', 'false');
    btn.setAttribute('data-ag-control', controlName);
    const thumb = scCreateEl(d, 'span');
    btn.appendChild(thumb);
    btn.addEventListener?.('click', onToggle);
    return btn;
  }

  function createSliderRow(min, max, step, onInput, onChange) {
    const row = scCreateEl(d, 'div', 'ag-grad-set-slider-row');
    const head = scCreateEl(d, 'div', 'ag-grad-set-slider-head');
    const label = scCreateEl(d, 'span', 'ag-grad-set-slider-label');
    const value = scCreateEl(d, 'span', 'ag-grad-set-slider-val');
    head.appendChild(label);
    head.appendChild(value);

    const input = scCreateEl(d, 'input', 'ag-grad-set-range');
    input.setAttribute('type', 'range');
    input.setAttribute('min', String(min));
    input.setAttribute('max', String(max));
    input.setAttribute('step', String(step));
    input.addEventListener?.('input', () => onInput(Number(input.value)));
    input.addEventListener?.('change', () => onChange(Number(input.value)));

    row.appendChild(head);
    row.appendChild(input);
    return { row, label, value, input };
  }

  function buildSection() {
    if (!d || typeof d.createElement !== 'function') return null;

    const section = scCreateEl(d, 'div', 'space-y-2');
    section.id = DOM_IDS.SETTINGS_SECTION;
    section.setAttribute(OWN_ATTR, '1');

    // Section heading: title + reset button + master enable switch
    const heading = scCreateEl(d, 'div', 'ag-grad-set-heading');
    const title = scCreateEl(d, 'div', 'ag-grad-set-heading-title');
    const headingActions = scCreateEl(d, 'div', 'ag-grad-set-actions');

    const resetBtn = scCreateEl(d, 'button', 'ag-grad-set-btn');
    resetBtn.setAttribute('type', 'button');
    resetBtn.setAttribute('data-ag-action', 'reset');
    resetBtn.addEventListener?.('click', () => {
      setError('');
      scLastDynamicMode = 'flow';
      if (typeof onReset === 'function') onReset();
    });

    const masterSwitch = createSwitch('enabled', () => {
      emitPatch({ enabled: !currentPrefs.enabled });
    });

    headingActions.appendChild(resetBtn);
    headingActions.appendChild(masterSwitch);
    heading.appendChild(title);
    heading.appendChild(headingActions);
    section.appendChild(heading);

    // Native .agy-card surface container
    const card = scCreateEl(d, 'div', 'agy-card ag-grad-set-card');

    // Collapsed paused row (shown only when prefs.enabled === false, styled with native-safe inline fallback)
    const pausedRow = scCreateEl(d, 'div', 'ag-grad-set-row ag-grad-set-paused-row');
    const pausedMeta = scCreateEl(d, 'div', 'ag-grad-set-meta');
    const pausedTitle = scCreateEl(d, 'span', 'ag-grad-set-label');
    const pausedDesc = scCreateEl(d, 'span', 'ag-grad-set-desc');
    pausedMeta.appendChild(pausedTitle);
    pausedMeta.appendChild(pausedDesc);
    const enableBtn = scCreateEl(d, 'button', 'ag-grad-set-btn is-primary');
    enableBtn.setAttribute('type', 'button');
    enableBtn.setAttribute('data-ag-action', 'enable');
    enableBtn.addEventListener?.('click', () => {
      emitPatch({ enabled: true });
    });
    pausedRow.appendChild(pausedMeta);
    pausedRow.appendChild(enableBtn);
    scSetHidden(pausedRow, true);
    card.appendChild(pausedRow);

    // Row 1: Background Selector Grid + Custom Gradient Subpanel + Custom Wallpaper Subpanel
    const bgRow = scCreateEl(d, 'div', 'ag-grad-set-row is-stack');
    const bgRowHead = scCreateEl(d, 'div', 'ag-grad-set-row-head');
    const bgMeta = scCreateEl(d, 'div', 'ag-grad-set-meta');
    const backdropLabel = scCreateEl(d, 'span', 'ag-grad-set-label');
    bgMeta.appendChild(backdropLabel);
    bgRowHead.appendChild(bgMeta);
    bgRow.appendChild(bgRowHead);

    const grid = scCreateEl(d, 'div', 'ag-grad-set-grid');
    grid.setAttribute('role', 'radiogroup');

    const tiles = new Map();

    const makeTile = (id, onClick) => {
      const btn = scCreateEl(d, 'button', 'ag-grad-set-tile');
      btn.setAttribute('type', 'button');
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', 'false');
      btn.setAttribute('data-ag-gradient', id);

      const preview = scCreateEl(d, 'span', 'ag-grad-set-tile-preview');
      const label = scCreateEl(d, 'span', 'ag-grad-set-tile-label');
      btn.appendChild(preview);
      btn.appendChild(label);
      btn.addEventListener?.('click', onClick);
      grid.appendChild(btn);

      const entry = { btn, preview, label };
      tiles.set(id, entry);
      return entry;
    };

    const solidTile = makeTile(SOLID_GRADIENT_ID, () => {
      emitPatch({ gradient: SOLID_GRADIENT_ID });
    });
    solidTile.preview.classList?.add?.('is-solid');

    for (let i = 0; i < GRADIENT_CATALOG.length; i += 1) {
      const preset = GRADIENT_CATALOG[i];
      makeTile(preset.id, () => {
        emitPatch({ gradient: preset.id });
      });
    }

    const customGradTile = makeTile(CUSTOM_GRADIENT_ID, () => {
      emitPatch({ gradient: CUSTOM_GRADIENT_ID });
    });
    const customGradBadge = scCreateEl(d, 'span', 'ag-grad-set-tile-badge');
    customGradTile.preview.appendChild(customGradBadge);

    const customWpTile = makeTile(CUSTOM_WALLPAPER_ID, () => {
      const hasImg = Boolean(
        currentMeta.hasCustomWallpaper && currentMeta.customWallpaperDataUrl
      );
      emitPatch({ gradient: CUSTOM_WALLPAPER_ID });
      if (!hasImg) {
        openFilePicker();
      }
    });
    const wpTileImg = scCreateEl(d, 'img', 'ag-grad-set-tile-img');
    wpTileImg.setAttribute('alt', '');
    wpTileImg.setAttribute('aria-hidden', 'true');
    scSetHidden(wpTileImg, true);
    const wpTilePlus = scCreateEl(d, 'span', '', '+');
    wpTilePlus.setAttribute('aria-hidden', 'true');
    const wpTileBadge = scCreateEl(d, 'span', 'ag-grad-set-tile-badge');
    scSetHidden(wpTileBadge, true);
    customWpTile.preview.appendChild(wpTileImg);
    customWpTile.preview.appendChild(wpTilePlus);
    customWpTile.preview.appendChild(wpTileBadge);

    bgRow.appendChild(grid);

    // Subpanel A: Custom Gradient Editor
    const customGradPanel = scCreateEl(d, 'div', 'ag-grad-set-subpanel');
    scSetHidden(customGradPanel, true);

    const styleRow = scCreateEl(d, 'div', 'ag-grad-set-subpanel-row');
    const styleLabel = scCreateEl(d, 'span', 'ag-grad-set-slider-label');
    const styleSeg = scCreateEl(d, 'div', 'ag-grad-set-seg');
    styleSeg.setAttribute('role', 'group');
    const styleBtns = new Map();
    for (let i = 0; i < SETTINGS_CARD_STYLES.length; i += 1) {
      const st = SETTINGS_CARD_STYLES[i];
      const btn = scCreateEl(d, 'button', 'ag-grad-set-seg-btn');
      btn.setAttribute('type', 'button');
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('data-ag-style', st.id);
      btn.addEventListener?.('click', () => {
        updateCustomGradient((cg) => ({ ...cg, style: st.id }));
      });
      styleSeg.appendChild(btn);
      styleBtns.set(st.id, btn);
    }
    styleRow.appendChild(styleLabel);
    styleRow.appendChild(styleSeg);
    customGradPanel.appendChild(styleRow);

    const angleSlider = createSliderRow(
      0,
      360,
      1,
      (val) => updateCustomGradient((cg) => ({ ...cg, angle: val }), { debounce: true }),
      (val) => updateCustomGradient((cg) => ({ ...cg, angle: val }))
    );
    customGradPanel.appendChild(angleSlider.row);

    const colorsRow = scCreateEl(d, 'div', 'ag-grad-set-subpanel-row');
    const colorsLabel = scCreateEl(d, 'span', 'ag-grad-set-slider-label');
    const colorsList = scCreateEl(d, 'div', 'ag-grad-set-colors');
    const colorSlots = [];
    for (let idx = 0; idx < 3; idx += 1) {
      const slot = scCreateEl(d, 'div', 'ag-grad-set-color-chip');
      const picker = scCreateEl(d, 'input', 'ag-grad-set-color-input');
      picker.setAttribute('type', 'color');
      picker.setAttribute('aria-label', `Color ${idx + 1}`);

      const hexInput = scCreateEl(d, 'input', 'ag-grad-set-hex');
      hexInput.setAttribute('type', 'text');
      hexInput.setAttribute('maxlength', '7');
      hexInput.setAttribute('spellcheck', 'false');
      hexInput.setAttribute('autocomplete', 'off');
      hexInput.setAttribute('aria-label', `Hex ${idx + 1}`);

      const stopIdx = idx;
      picker.addEventListener?.('input', () => {
        const norm = normalizeHexColor(picker.value, '');
        if (!norm) return;
        if (d.activeElement !== hexInput) hexInput.value = norm;
        updateCustomGradient(
          (cg) => {
            const colors = [...cg.colors];
            if (stopIdx < colors.length) colors[stopIdx] = norm;
            return { ...cg, colors };
          },
          { debounce: true }
        );
      });
      picker.addEventListener?.('change', () => {
        const norm = normalizeHexColor(picker.value, '');
        if (!norm) return;
        hexInput.value = norm;
        updateCustomGradient((cg) => {
          const colors = [...cg.colors];
          if (stopIdx < colors.length) colors[stopIdx] = norm;
          return { ...cg, colors };
        });
      });

      hexInput.addEventListener?.('input', () => {
        const raw = hexInput.value.trim();
        const candidate = raw.startsWith('#') ? raw : `#${raw}`;
        const norm = normalizeHexColor(candidate, '');
        if (!norm) return;
        picker.value = norm.toLowerCase();
        updateCustomGradient(
          (cg) => {
            const colors = [...cg.colors];
            if (stopIdx < colors.length) colors[stopIdx] = norm;
            return { ...cg, colors };
          },
          { debounce: true }
        );
      });
      hexInput.addEventListener?.('blur', () => {
        const colors = sanitizeCustomGradient(currentPrefs.customGradient).colors;
        const currentColor = colors[stopIdx] || colors[0];
        if (currentColor) {
          hexInput.value = currentColor;
          picker.value = currentColor.toLowerCase();
        }
      });

      slot.appendChild(picker);
      slot.appendChild(hexInput);
      colorsList.appendChild(slot);
      colorSlots.push({ slot, picker, hexInput });
    }
    colorsRow.appendChild(colorsLabel);
    colorsRow.appendChild(colorsList);
    customGradPanel.appendChild(colorsRow);

    const gradActions = scCreateEl(d, 'div', 'ag-grad-set-actions');
    const addColorBtn = scCreateEl(d, 'button', 'ag-grad-set-btn');
    addColorBtn.setAttribute('type', 'button');
    addColorBtn.addEventListener?.('click', () => {
      updateCustomGradient((cg) => {
        if (cg.colors.length >= 3) return cg;
        const nextStop =
          SETTINGS_CARD_EXTRA_STOPS.find((c) => !cg.colors.includes(c)) || '#F472B6';
        return { ...cg, colors: [...cg.colors, nextStop] };
      });
    });

    const removeColorBtn = scCreateEl(d, 'button', 'ag-grad-set-btn');
    removeColorBtn.setAttribute('type', 'button');
    removeColorBtn.addEventListener?.('click', () => {
      updateCustomGradient((cg) => {
        if (cg.colors.length <= 2) return cg;
        return { ...cg, colors: cg.colors.slice(0, cg.colors.length - 1) };
      });
    });

    const randomGradBtn = scCreateEl(d, 'button', 'ag-grad-set-btn');
    randomGradBtn.setAttribute('type', 'button');
    randomGradBtn.addEventListener?.('click', () => {
      const palette =
        SETTINGS_CARD_RANDOM_PALETTES[
          Math.floor(Math.random() * SETTINGS_CARD_RANDOM_PALETTES.length)
        ];
      const angle = Math.floor(Math.random() * 24) * 15;
      updateCustomGradient((cg) => ({ ...cg, angle, colors: [...palette] }));
    });

    const copyCssBtn = scCreateEl(d, 'button', 'ag-grad-set-btn');
    copyCssBtn.setAttribute('type', 'button');
    copyCssBtn.addEventListener?.('click', copyCssToClipboard);

    gradActions.appendChild(addColorBtn);
    gradActions.appendChild(removeColorBtn);
    gradActions.appendChild(randomGradBtn);
    gradActions.appendChild(copyCssBtn);
    customGradPanel.appendChild(gradActions);

    const saveRow = scCreateEl(d, 'div', 'ag-grad-set-save-row');
    const saveNameInput = scCreateEl(d, 'input', 'ag-grad-set-name-input');
    saveNameInput.setAttribute('type', 'text');
    saveNameInput.setAttribute('maxlength', '24');
    saveNameInput.setAttribute('autocomplete', 'off');
    saveNameInput.setAttribute('spellcheck', 'false');

    const savePresetBtn = scCreateEl(d, 'button', 'ag-grad-set-btn is-primary');
    savePresetBtn.setAttribute('type', 'button');

    const handleSavePreset = () => {
      const existing = sanitizeSavedGradients(currentPrefs.savedGradients);
      if (existing.length >= MAX_SAVED_GRADIENTS) return;
      const cgNow = sanitizeCustomGradient(currentPrefs.customGradient);
      const rawName = String(saveNameInput.value || '').replace(/[\r\n\t]+/g, ' ').trim();
      const name = rawName
        ? rawName.slice(0, 24)
        : `${t('defaultSavedPrefix')} ${existing.length + 1}`;
      const id = `${SAVED_GRADIENT_PREFIX}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      const nextSaved = [
        ...existing,
        { id, name, style: cgNow.style, angle: cgNow.angle, colors: [...cgNow.colors] },
      ];
      saveNameInput.value = '';
      saveFeedbackActive = true;
      if (saveFeedbackTimer !== null) {
        (w?.clearTimeout || clearTimeout)(saveFeedbackTimer);
      }
      saveFeedbackTimer = (w?.setTimeout || setTimeout)(() => {
        saveFeedbackTimer = null;
        saveFeedbackActive = false;
        syncValues();
      }, 1500);
      emitPatch({ savedGradients: nextSaved, gradient: id });
    };

    savePresetBtn.addEventListener?.('click', handleSavePreset);
    saveNameInput.addEventListener?.('keydown', (ev) => {
      if (ev && ev.key === 'Enter') {
        ev.preventDefault?.();
        handleSavePreset();
      }
    });

    saveRow.appendChild(saveNameInput);
    saveRow.appendChild(savePresetBtn);
    customGradPanel.appendChild(saveRow);
    bgRow.appendChild(customGradPanel);

    // Subpanel B: Custom Wallpaper Uploader + Blur
    const customWpPanel = scCreateEl(d, 'div', 'ag-grad-set-subpanel');
    scSetHidden(customWpPanel, true);

    const fileInput = scCreateEl(d, 'input', 'ag-grad-set-file-input');
    fileInput.setAttribute('type', 'file');
    fileInput.setAttribute('accept', ALLOWED_WALLPAPER_MIMES.join(','));
    fileInput.setAttribute('tabindex', '-1');
    fileInput.addEventListener?.('change', () => {
      const file = fileInput.files?.[0] || null;
      handleSelectedFile(file);
    });

    const dropzone = scCreateEl(d, 'div', 'ag-grad-set-dropzone');
    dropzone.setAttribute('role', 'button');
    dropzone.setAttribute('tabindex', '0');

    const wpPreview = scCreateEl(d, 'img', 'ag-grad-set-dropzone-preview ag-grad-set-thumb');
    wpPreview.setAttribute('alt', '');
    scSetHidden(wpPreview, true);

    const dropBody = scCreateEl(d, 'div', 'ag-grad-set-dropzone-body');
    const wpDropTitle = scCreateEl(d, 'p', 'ag-grad-set-dropzone-title');
    const wpHint = scCreateEl(d, 'p', 'ag-grad-set-dropzone-hint');
    dropBody.appendChild(wpDropTitle);
    dropBody.appendChild(wpHint);

    dropzone.appendChild(wpPreview);
    dropzone.appendChild(dropBody);

    dropzone.addEventListener?.('click', openFilePicker);
    dropzone.addEventListener?.('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault?.();
        openFilePicker();
      }
    });
    dropzone.addEventListener?.('dragenter', (ev) => {
      ev.preventDefault?.();
      scSetClass(dropzone, 'is-dragover', true);
    });
    dropzone.addEventListener?.('dragover', (ev) => {
      ev.preventDefault?.();
      scSetClass(dropzone, 'is-dragover', true);
    });
    dropzone.addEventListener?.('dragleave', () => {
      scSetClass(dropzone, 'is-dragover', false);
    });
    dropzone.addEventListener?.('drop', (ev) => {
      ev.preventDefault?.();
      scSetClass(dropzone, 'is-dragover', false);
      const file = ev.dataTransfer?.files?.[0] || null;
      handleSelectedFile(file);
    });

    const wpError = scCreateEl(d, 'p', 'ag-grad-set-error');
    wpError.setAttribute('role', 'alert');
    scSetHidden(wpError, true);

    const wpActions = scCreateEl(d, 'div', 'ag-grad-set-actions');
    const changeImgBtn = scCreateEl(d, 'button', 'ag-grad-set-btn is-primary');
    changeImgBtn.setAttribute('type', 'button');
    changeImgBtn.addEventListener?.('click', openFilePicker);

    const clearImgBtn = scCreateEl(d, 'button', 'ag-grad-set-btn is-danger');
    clearImgBtn.setAttribute('type', 'button');
    clearImgBtn.addEventListener?.('click', () => {
      setError('');
      if (typeof onClearWallpaper === 'function') onClearWallpaper();
    });
    wpActions.appendChild(changeImgBtn);
    wpActions.appendChild(clearImgBtn);

    const blurSlider = createSliderRow(
      0,
      32,
      1,
      (val) => emitPatch({ blur: val }, { debounce: true }),
      (val) => emitPatch({ blur: val })
    );

    customWpPanel.appendChild(fileInput);
    customWpPanel.appendChild(dropzone);
    customWpPanel.appendChild(wpError);
    customWpPanel.appendChild(wpActions);
    customWpPanel.appendChild(blurSlider.row);
    bgRow.appendChild(customWpPanel);

    card.appendChild(bgRow);

    // Row 2: Opacity & Readability Scrim Sliders (hidden when gradient === 'none')
    const slidersRow = scCreateEl(d, 'div', 'ag-grad-set-row is-stack');
    const slidersWrap = scCreateEl(d, 'div', 'ag-grad-set-sliders');
    const opacitySlider = createSliderRow(
      0,
      100,
      1,
      (val) => emitPatch({ opacity: val }, { debounce: true }),
      (val) => emitPatch({ opacity: val })
    );
    const scrimSlider = createSliderRow(
      0,
      85,
      1,
      (val) => emitPatch({ dim: val }, { debounce: true }),
      (val) => emitPatch({ dim: val })
    );
    slidersWrap.appendChild(opacitySlider.row);
    slidersWrap.appendChild(scrimSlider.row);
    slidersRow.appendChild(slidersWrap);
    card.appendChild(slidersRow);

    // Row 2b: Dynamic Gradient (independent progressive disclosure; hidden when disabled or non-gradient)
    const dynamicRow = scCreateEl(d, 'div', 'ag-grad-set-row is-stack');
    dynamicRow.setAttribute('data-ag-section', 'dynamic-gradient');
    const dynamicHead = scCreateEl(d, 'div', 'ag-grad-set-row-head');
    const dynamicMeta = scCreateEl(d, 'div', 'ag-grad-set-meta');
    const dynamicLabel = scCreateEl(d, 'span', 'ag-grad-set-label');
    const dynamicSubText = scCreateEl(d, 'span', 'ag-grad-set-desc');
    dynamicMeta.appendChild(dynamicLabel);
    dynamicMeta.appendChild(dynamicSubText);

    const dynamicSwitch = createSwitch('gradientMotion', () => {
      const isDynamicOn =
        currentPrefs.gradientMotion === 'flow' || currentPrefs.gradientMotion === 'breathe';
      if (isDynamicOn) {
        emitPatch({ gradientMotion: 'off' });
        return;
      }
      const patch = { gradientMotion: scLastDynamicMode };
      if (currentPrefs.motion === 'off') {
        patch.motion = 'reduced';
      }
      emitPatch(patch);
    });
    dynamicSwitch.setAttribute(OWN_ATTR, '1');

    dynamicHead.appendChild(dynamicMeta);
    dynamicHead.appendChild(dynamicSwitch);
    dynamicRow.appendChild(dynamicHead);

    const dynamicSub = scCreateEl(d, 'div', 'ag-grad-set-dynamic-sub');
    scSetHidden(dynamicSub, true);

    const dynamicModeRow = scCreateEl(d, 'div', 'ag-grad-set-dynamic-row');
    const dynamicModeLabel = scCreateEl(d, 'span', 'ag-grad-set-slider-label');
    const dynamicModeSeg = scCreateEl(d, 'div', 'ag-grad-set-seg');
    dynamicModeSeg.setAttribute('role', 'group');
    const dynamicModeBtns = new Map();
    for (let i = 0; i < GRADIENT_MOTION_CATALOG.length; i += 1) {
      const item = GRADIENT_MOTION_CATALOG[i];
      if (item.id === 'off') continue;
      const btn = scCreateEl(d, 'button', 'ag-grad-set-seg-btn');
      btn.setAttribute('type', 'button');
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('data-ag-gradient-motion', item.id);
      btn.addEventListener?.('click', () => {
        scLastDynamicMode = item.id;
        emitPatch({ gradientMotion: item.id });
      });
      dynamicModeSeg.appendChild(btn);
      dynamicModeBtns.set(item.id, btn);
    }
    dynamicModeRow.appendChild(dynamicModeLabel);
    dynamicModeRow.appendChild(dynamicModeSeg);
    dynamicSub.appendChild(dynamicModeRow);

    const dynamicSpeedRow = scCreateEl(d, 'div', 'ag-grad-set-dynamic-row');
    const dynamicSpeedLabel = scCreateEl(d, 'span', 'ag-grad-set-slider-label');
    const dynamicSpeedSeg = scCreateEl(d, 'div', 'ag-grad-set-seg');
    dynamicSpeedSeg.setAttribute('role', 'group');
    const dynamicSpeedBtns = new Map();
    for (let i = 0; i < GRADIENT_MOTION_SPEED_CATALOG.length; i += 1) {
      const item = GRADIENT_MOTION_SPEED_CATALOG[i];
      const btn = scCreateEl(d, 'button', 'ag-grad-set-seg-btn');
      btn.setAttribute('type', 'button');
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('data-ag-gradient-motion-speed', item.id);
      btn.addEventListener?.('click', () => {
        emitPatch({ gradientMotionSpeed: item.id });
      });
      dynamicSpeedSeg.appendChild(btn);
      dynamicSpeedBtns.set(item.id, btn);
    }
    dynamicSpeedRow.appendChild(dynamicSpeedLabel);
    dynamicSpeedRow.appendChild(dynamicSpeedSeg);
    dynamicSub.appendChild(dynamicSpeedRow);

    const dynamicPausedNote = scCreateEl(d, 'p', 'ag-grad-set-dynamic-note');
    dynamicPausedNote.setAttribute('role', 'status');
    scSetHidden(dynamicPausedNote, true);
    dynamicSub.appendChild(dynamicPausedNote);

    dynamicRow.appendChild(dynamicSub);
    card.appendChild(dynamicRow);

    // Row 3: Accent Swatches
    const accentRow = scCreateEl(d, 'div', 'ag-grad-set-row');
    const accentMeta = scCreateEl(d, 'div', 'ag-grad-set-meta');
    const accentLabel = scCreateEl(d, 'span', 'ag-grad-set-label');
    accentMeta.appendChild(accentLabel);
    const accentWrap = scCreateEl(d, 'div', 'ag-grad-set-swatches');
    accentWrap.setAttribute('role', 'radiogroup');
    const accentBtns = new Map();
    for (let i = 0; i < ACCENT_CATALOG.length; i += 1) {
      const item = ACCENT_CATALOG[i];
      const dot = scCreateEl(d, 'button', 'ag-grad-set-swatch');
      dot.setAttribute('type', 'button');
      dot.setAttribute('role', 'radio');
      dot.setAttribute('aria-checked', 'false');
      dot.setAttribute('data-ag-accent', item.id);
      dot.addEventListener?.('click', () => {
        emitPatch({ accent: item.id });
      });
      accentWrap.appendChild(dot);
      accentBtns.set(item.id, dot);
    }
    accentRow.appendChild(accentMeta);
    accentRow.appendChild(accentWrap);
    card.appendChild(accentRow);

    // Row 4: Corner Radius
    const radiusRow = scCreateEl(d, 'div', 'ag-grad-set-row');
    const radiusMeta = scCreateEl(d, 'div', 'ag-grad-set-meta');
    const radiusLabel = scCreateEl(d, 'span', 'ag-grad-set-label');
    radiusMeta.appendChild(radiusLabel);
    const radiusSeg = scCreateEl(d, 'div', 'ag-grad-set-seg');
    radiusSeg.setAttribute('role', 'group');
    const radiusBtns = new Map();
    for (let i = 0; i < RADIUS_CATALOG.length; i += 1) {
      const item = RADIUS_CATALOG[i];
      const btn = scCreateEl(d, 'button', 'ag-grad-set-seg-btn');
      btn.setAttribute('type', 'button');
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('data-ag-radius', item.id);
      btn.addEventListener?.('click', () => {
        emitPatch({ radius: item.id });
      });
      radiusSeg.appendChild(btn);
      radiusBtns.set(item.id, btn);
    }
    radiusRow.appendChild(radiusMeta);
    radiusRow.appendChild(radiusSeg);
    card.appendChild(radiusRow);

    // Row 5: Single-Row Composer
    const singleRowRow = scCreateEl(d, 'div', 'ag-grad-set-row');
    const singleRowMeta = scCreateEl(d, 'div', 'ag-grad-set-meta');
    const singleRowLabel = scCreateEl(d, 'span', 'ag-grad-set-label');
    const singleRowSub = scCreateEl(d, 'span', 'ag-grad-set-desc');
    singleRowMeta.appendChild(singleRowLabel);
    singleRowMeta.appendChild(singleRowSub);
    const singleRowSwitch = createSwitch('singleRowComposer', () => {
      emitPatch({ singleRowComposer: !currentPrefs.singleRowComposer });
    });
    singleRowRow.appendChild(singleRowMeta);
    singleRowRow.appendChild(singleRowSwitch);
    card.appendChild(singleRowRow);

    // Row 6: Liquid Glass
    const glassRow = scCreateEl(d, 'div', 'ag-grad-set-row');
    const glassMeta = scCreateEl(d, 'div', 'ag-grad-set-meta');
    const glassLabel = scCreateEl(d, 'span', 'ag-grad-set-label');
    const glassDesc = scCreateEl(d, 'span', 'ag-grad-set-desc');
    glassMeta.appendChild(glassLabel);
    glassMeta.appendChild(glassDesc);
    const glassSwitch = createSwitch('liquidGlass', () => {
      emitPatch({ liquidGlass: !currentPrefs.liquidGlass });
    });
    glassSwitch.setAttribute(OWN_ATTR, '1');
    glassRow.appendChild(glassMeta);
    glassRow.appendChild(glassSwitch);
    card.appendChild(glassRow);

    // Row 7: CJK Scale
    const cjkRow = scCreateEl(d, 'div', 'ag-grad-set-row');
    const cjkMeta = scCreateEl(d, 'div', 'ag-grad-set-meta');
    const cjkLabel = scCreateEl(d, 'span', 'ag-grad-set-label');
    cjkMeta.appendChild(cjkLabel);
    const cjkSeg = scCreateEl(d, 'div', 'ag-grad-set-seg');
    cjkSeg.setAttribute('role', 'group');
    const cjkBtns = new Map();
    for (let i = 0; i < CJK_SCALE_CATALOG.length; i += 1) {
      const item = CJK_SCALE_CATALOG[i];
      const btn = scCreateEl(d, 'button', 'ag-grad-set-seg-btn');
      btn.setAttribute('type', 'button');
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('data-ag-cjk', item.id);
      btn.addEventListener?.('click', () => {
        emitPatch({ cjkFontScale: item.id });
      });
      cjkSeg.appendChild(btn);
      cjkBtns.set(item.id, btn);
    }
    cjkRow.appendChild(cjkMeta);
    cjkRow.appendChild(cjkSeg);
    card.appendChild(cjkRow);

    section.appendChild(card);

    ui = {
      section,
      heading,
      headingActions,
      title,
      resetBtn,
      masterSwitch,
      card,
      pausedRow,
      pausedTitle,
      pausedDesc,
      enableBtn,
      bgRow,
      backdropLabel,
      grid,
      tiles,
      savedTileNodes: new Map(),
      savedSig: '',
      customGradBadge,
      wpTileImg,
      wpTilePlus,
      wpTileBadge,
      customGradPanel,
      styleLabel,
      styleBtns,
      angleSlider,
      colorsLabel,
      colorSlots,
      addColorBtn,
      removeColorBtn,
      randomGradBtn,
      copyCssBtn,
      saveNameInput,
      savePresetBtn,
      customWpPanel,
      fileInput,
      dropzone,
      wpPreview,
      wpDropTitle,
      wpHint,
      wpError,
      changeImgBtn,
      clearImgBtn,
      blurSlider,
      slidersRow,
      opacitySlider,
      scrimSlider,
      dynamicRow,
      dynamicLabel,
      dynamicSubText,
      dynamicSwitch,
      dynamicSub,
      dynamicModeLabel,
      dynamicModeSeg,
      dynamicModeBtns,
      dynamicSpeedLabel,
      dynamicSpeedSeg,
      dynamicSpeedBtns,
      dynamicPausedNote,
      accentRow,
      accentLabel,
      accentBtns,
      radiusRow,
      radiusLabel,
      radiusBtns,
      singleRowRow,
      singleRowLabel,
      singleRowSub,
      singleRowSwitch,
      glassRow,
      glassLabel,
      glassDesc,
      glassSwitch,
      cjkRow,
      cjkLabel,
      cjkBtns,
    };

    return section;
  }

  function applyPausedFallbackStyles(isPaused) {
    if (!ui) return;
    if (isPaused) {
      ui.heading.style?.setProperty?.('display', 'flex');
      ui.heading.style?.setProperty?.('align-items', 'center');
      ui.heading.style?.setProperty?.('justify-content', 'space-between');
      ui.heading.style?.setProperty?.('margin-top', '20px');
      ui.heading.style?.setProperty?.('font-size', '14px');
      ui.heading.style?.setProperty?.('font-weight', '500');
      ui.pausedRow.style?.setProperty?.('display', 'flex');
      ui.pausedRow.style?.setProperty?.('align-items', 'center');
      ui.pausedRow.style?.setProperty?.('justify-content', 'space-between');
      ui.pausedRow.style?.setProperty?.('gap', '12px');
      ui.pausedRow.style?.setProperty?.('padding', '13px 16px');
      ui.pausedTitle.style?.setProperty?.('display', 'block');
      ui.pausedTitle.style?.setProperty?.('font-size', '14px');
      ui.pausedTitle.style?.setProperty?.('font-weight', '500');
      ui.pausedDesc.style?.setProperty?.('display', 'block');
      ui.pausedDesc.style?.setProperty?.('font-size', '12.5px');
      ui.pausedDesc.style?.setProperty?.('opacity', '0.72');
      ui.enableBtn.style?.setProperty?.('padding', '5px 14px');
      ui.enableBtn.style?.setProperty?.('border-radius', '999px');
      ui.enableBtn.style?.setProperty?.('border', '1px solid currentColor');
      ui.enableBtn.style?.setProperty?.('font-size', '12px');
      ui.enableBtn.style?.setProperty?.('font-weight', '500');
      ui.enableBtn.style?.setProperty?.('cursor', 'pointer');
      ui.enableBtn.style?.setProperty?.('flex-shrink', '0');
    } else {
      for (const prop of ['display', 'align-items', 'justify-content', 'margin-top', 'font-size', 'font-weight']) {
        ui.heading.style?.removeProperty?.(prop);
      }
      for (const prop of ['display', 'align-items', 'justify-content', 'gap', 'padding']) {
        ui.pausedRow.style?.removeProperty?.(prop);
      }
      for (const prop of ['display', 'font-size', 'font-weight']) {
        ui.pausedTitle.style?.removeProperty?.(prop);
      }
      for (const prop of ['display', 'font-size', 'opacity']) {
        ui.pausedDesc.style?.removeProperty?.(prop);
      }
      for (const prop of ['padding', 'border-radius', 'border', 'font-size', 'font-weight', 'cursor', 'flex-shrink']) {
        ui.enableBtn.style?.removeProperty?.(prop);
      }
    }
  }

  function syncRangeInput(slider, numVal, suffix) {
    const strVal = String(numVal);
    if (slider.value.textContent !== `${strVal}${suffix}`) {
      slider.value.textContent = `${strVal}${suffix}`;
    }
    if (d?.activeElement !== slider.input && String(slider.input.value) !== strVal) {
      slider.input.value = strVal;
    }
  }

  function syncValues(nextPrefs, nextMeta) {
    if (nextPrefs !== undefined) {
      currentPrefs = sanitizePrefs(nextPrefs, currentPrefs);
    }
    if (nextMeta && typeof nextMeta === 'object') {
      currentMeta = {
        themeMode: nextMeta.themeMode === 'dark' ? 'dark' : 'light',
        customWallpaperDataUrl:
          typeof nextMeta.customWallpaperDataUrl === 'string'
            ? nextMeta.customWallpaperDataUrl
            : currentMeta.customWallpaperDataUrl,
        hasCustomWallpaper:
          typeof nextMeta.hasCustomWallpaper === 'boolean'
            ? nextMeta.hasCustomWallpaper
            : Boolean(
                typeof nextMeta.customWallpaperDataUrl === 'string'
                  ? nextMeta.customWallpaperDataUrl
                  : currentMeta.customWallpaperDataUrl
              ),
      };
    }

    syncModalBackdropImg();
    if (!ui) return;

    currentLang = scDetectLang(d);
    const dark = currentMeta.themeMode === 'dark';
    const prefs = currentPrefs;
    const isEnabled = Boolean(prefs.enabled);
    const hasWpImg = Boolean(
      currentMeta.hasCustomWallpaper && currentMeta.customWallpaperDataUrl
    );

    // Heading
    ui.title.textContent = t('sectionTitle');
    ui.resetBtn.textContent = t('reset');
    ui.masterSwitch.setAttribute('aria-label', t('masterToggleAria'));
    ui.masterSwitch.setAttribute('aria-checked', isEnabled ? 'true' : 'false');
    scSetClass(ui.masterSwitch, 'is-active', isEnabled);

    // Paused vs Active card rows
    ui.pausedTitle.textContent = t('pausedTitle');
    ui.pausedDesc.textContent = t('pausedDesc');
    ui.enableBtn.textContent = t('enableBtn');
    scSetHidden(ui.headingActions, !isEnabled);
    scSetHidden(ui.pausedRow, isEnabled);
    scSetHidden(ui.bgRow, !isEnabled);
    scSetHidden(ui.accentRow, !isEnabled);
    scSetHidden(ui.radiusRow, !isEnabled);
    scSetHidden(ui.singleRowRow, !isEnabled);
    scSetHidden(ui.glassRow, !isEnabled);
    scSetHidden(ui.cjkRow, !isEnabled);
    applyPausedFallbackStyles(!isEnabled);

    // Background selector tiles
    ui.backdropLabel.textContent = t('backdropLabel');

    const solidEntry = ui.tiles.get(SOLID_GRADIENT_ID);
    if (solidEntry) {
      solidEntry.label.textContent = t('solid');
      const isSel = prefs.gradient === SOLID_GRADIENT_ID;
      scSetClass(solidEntry.btn, 'is-active', isSel);
      solidEntry.btn.setAttribute('aria-checked', isSel ? 'true' : 'false');
    }

    for (let i = 0; i < GRADIENT_CATALOG.length; i += 1) {
      const preset = GRADIENT_CATALOG[i];
      const entry = ui.tiles.get(preset.id);
      if (!entry) continue;
      entry.label.textContent = currentLang === 'zh' ? preset.zh : preset.en;
      const bgCss = buildGradientLayersCss(preset, { dark });
      entry.preview.style?.setProperty?.('background', bgCss);
      const isSel = prefs.gradient === preset.id;
      scSetClass(entry.btn, 'is-active', isSel);
      entry.btn.setAttribute('aria-checked', isSel ? 'true' : 'false');
    }

    const customGradEntry = ui.tiles.get(CUSTOM_GRADIENT_ID);
    if (customGradEntry) {
      customGradEntry.label.textContent = t('customGrad');
      ui.customGradBadge.textContent = t('badgeCustom');
      const customBg = buildGradientLayersCss(prefs.customGradient, { dark });
      customGradEntry.preview.style?.setProperty?.('background', customBg);
      const isSel = prefs.gradient === CUSTOM_GRADIENT_ID;
      scSetClass(customGradEntry.btn, 'is-active', isSel);
      customGradEntry.btn.setAttribute('aria-checked', isSel ? 'true' : 'false');
    }

    const customWpEntry = ui.tiles.get(CUSTOM_WALLPAPER_ID);
    if (customWpEntry) {
      customWpEntry.label.textContent = t('customWp');
      ui.wpTileBadge.textContent = t('badgeUploaded');
      const isSel = prefs.gradient === CUSTOM_WALLPAPER_ID;
      scSetClass(customWpEntry.btn, 'is-active', isSel);
      customWpEntry.btn.setAttribute('aria-checked', isSel ? 'true' : 'false');
      if (hasWpImg) {
        scSetImgSrcSafe(ui.wpTileImg, currentMeta.customWallpaperDataUrl);
        scSetHidden(ui.wpTileImg, false);
        scSetHidden(ui.wpTilePlus, true);
        scSetHidden(ui.wpTileBadge, false);
      } else {
        scSetImgSrcSafe(ui.wpTileImg, '');
        scSetHidden(ui.wpTileImg, true);
        scSetHidden(ui.wpTilePlus, false);
        scSetHidden(ui.wpTileBadge, true);
      }
    }

    // Dynamic saved custom gradient tiles inside the background grid
    const savedList = sanitizeSavedGradients(prefs.savedGradients);
    const savedSig = savedList.map((g) => `${g.id}:${g.name}`).join('|');
    if (ui.savedSig !== savedSig) {
      ui.savedSig = savedSig;
      for (const entry of ui.savedTileNodes.values()) {
        if (entry.wrap && typeof entry.wrap.remove === 'function') entry.wrap.remove();
      }
      ui.savedTileNodes.clear();

      for (let i = 0; i < savedList.length; i += 1) {
        const item = savedList[i];
        const wrap = scCreateEl(d, 'div', 'ag-grad-set-tile-wrap');
        const btn = scCreateEl(d, 'button', 'ag-grad-set-tile');
        btn.setAttribute('type', 'button');
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', 'false');
        btn.setAttribute('data-ag-gradient', item.id);

        const preview = scCreateEl(d, 'span', 'ag-grad-set-tile-preview');
        const label = scCreateEl(d, 'span', 'ag-grad-set-tile-label', item.name);
        btn.appendChild(preview);
        btn.appendChild(label);
        btn.addEventListener?.('click', () => {
          emitPatch({
            gradient: item.id,
            customGradient: {
              style: item.style,
              angle: item.angle,
              colors: [...item.colors],
            },
          });
        });

        const delBtn = scCreateEl(d, 'button', 'ag-grad-set-tile-del', '×');
        delBtn.setAttribute('type', 'button');
        delBtn.setAttribute('aria-label', t('deletePresetAria'));
        delBtn.setAttribute('title', t('deletePresetAria'));
        delBtn.addEventListener?.('click', (ev) => {
          ev?.stopPropagation?.();
          const currentSaved = sanitizeSavedGradients(currentPrefs.savedGradients);
          const nextSaved = currentSaved.filter((g) => g.id !== item.id);
          const patch = { savedGradients: nextSaved };
          if (currentPrefs.gradient === item.id) {
            patch.gradient = CUSTOM_GRADIENT_ID;
            patch.customGradient = {
              style: item.style,
              angle: item.angle,
              colors: [...item.colors],
            };
          }
          emitPatch(patch);
        });

        wrap.appendChild(btn);
        wrap.appendChild(delBtn);
        ui.grid.appendChild(wrap);
        ui.savedTileNodes.set(item.id, { wrap, btn, preview, label, delBtn });
      }
    }

    for (let i = 0; i < savedList.length; i += 1) {
      const item = savedList[i];
      const entry = ui.savedTileNodes.get(item.id);
      if (!entry) continue;
      entry.label.textContent = item.name;
      entry.delBtn.setAttribute('aria-label', t('deletePresetAria'));
      entry.delBtn.setAttribute('title', t('deletePresetAria'));
      entry.preview.style?.setProperty?.('background', buildGradientLayersCss(item, { dark }));
      const isSel = prefs.gradient === item.id;
      scSetClass(entry.btn, 'is-active', isSel);
      entry.btn.setAttribute('aria-checked', isSel ? 'true' : 'false');
    }

    // Custom Gradient Subpanel
    const showCustomGrad = isEnabled && prefs.gradient === CUSTOM_GRADIENT_ID;
    scSetHidden(ui.customGradPanel, !showCustomGrad);
    const cg = sanitizeCustomGradient(prefs.customGradient);
    ui.styleLabel.textContent = t('styleLabel');
    for (let i = 0; i < SETTINGS_CARD_STYLES.length; i += 1) {
      const st = SETTINGS_CARD_STYLES[i];
      const btn = ui.styleBtns.get(st.id);
      if (!btn) continue;
      btn.textContent = currentLang === 'zh' ? st.zh : st.en;
      const isSel = cg.style === st.id;
      scSetClass(btn, 'is-active', isSel);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
    }

    ui.angleSlider.label.textContent = t('angleLabel');
    syncRangeInput(ui.angleSlider, cg.angle, '°');

    ui.colorsLabel.textContent = t('colorsLabel');
    for (let idx = 0; idx < ui.colorSlots.length; idx += 1) {
      const { slot, picker, hexInput } = ui.colorSlots[idx];
      const hasColor = idx < cg.colors.length;
      scSetHidden(slot, !hasColor);
      if (!hasColor) continue;
      const color = cg.colors[idx];
      const lower = color.toLowerCase();
      if (d?.activeElement !== picker && String(picker.value || '').toLowerCase() !== lower) {
        picker.value = lower;
      }
      if (d?.activeElement !== hexInput && hexInput.value !== color) {
        hexInput.value = color;
      }
    }

    ui.addColorBtn.textContent = t('addColor');
    ui.addColorBtn.disabled = cg.colors.length >= 3;
    ui.removeColorBtn.textContent = t('removeColor');
    ui.removeColorBtn.disabled = cg.colors.length <= 2;
    ui.randomGradBtn.textContent = t('random');
    ui.copyCssBtn.textContent = copyFeedbackActive ? t('copiedCss') : t('copyCss');
    const atSavedLimit = savedList.length >= MAX_SAVED_GRADIENTS;
    ui.saveNameInput.setAttribute('placeholder', t('savePresetPlaceholder'));
    ui.saveNameInput.disabled = atSavedLimit;
    ui.savePresetBtn.disabled = atSavedLimit;
    ui.savePresetBtn.textContent = saveFeedbackActive
      ? t('savedPresetDone')
      : (atSavedLimit ? t('savePresetLimit') : t('savePresetBtn'));

    // Custom Wallpaper Subpanel
    const showCustomWp = isEnabled && prefs.gradient === CUSTOM_WALLPAPER_ID;
    scSetHidden(ui.customWpPanel, !showCustomWp);
    ui.changeImgBtn.textContent = t('changeImage');
    ui.clearImgBtn.textContent = t('clearImage');
    ui.clearImgBtn.disabled = !hasWpImg;
    ui.wpDropTitle.textContent = hasWpImg ? t('dropTitleHasImg') : t('dropTitle');
    ui.wpHint.textContent = hasWpImg ? t('dropHintHasImg') : t('dropHint');
    if (hasWpImg) {
      scSetImgSrcSafe(ui.wpPreview, currentMeta.customWallpaperDataUrl);
      scSetHidden(ui.wpPreview, false);
    } else {
      scSetImgSrcSafe(ui.wpPreview, '');
      scSetHidden(ui.wpPreview, true);
    }
    if (errorKey) {
      ui.wpError.textContent = t(errorKey);
      scSetHidden(ui.wpError, false);
    } else {
      scSetHidden(ui.wpError, true);
    }

    ui.blurSlider.label.textContent = t('blurLabel');
    syncRangeInput(ui.blurSlider, prefs.blur, 'px');

    // Opacity & Scrim Sliders (visible whenever enabled && gradient !== 'none')
    const showAtmosphere = isEnabled && prefs.gradient !== SOLID_GRADIENT_ID;
    scSetHidden(ui.slidersRow, !showAtmosphere);
    ui.opacitySlider.label.textContent = t('opacityLabel');
    syncRangeInput(ui.opacitySlider, prefs.opacity, '%');
    ui.scrimSlider.label.textContent = t('scrimLabel');
    syncRangeInput(ui.scrimSlider, prefs.dim, '%');

    // Dynamic Gradient (independent progressive disclosure; hidden when disabled or non-gradient)
    const hasActiveGradient = isActiveGradientId(prefs.gradient, savedList);
    if (prefs.gradientMotion === 'flow' || prefs.gradientMotion === 'breathe') {
      scLastDynamicMode = prefs.gradientMotion;
    }
    const isDynamicOn = prefs.gradientMotion === 'flow' || prefs.gradientMotion === 'breathe';
    scSetHidden(ui.dynamicRow, !isEnabled || !hasActiveGradient);
    ui.dynamicLabel.textContent = t('dynamicGradientLabel');
    ui.dynamicSubText.textContent = t('dynamicGradientSub');
    ui.dynamicSwitch.setAttribute('aria-label', t('dynamicGradientLabel'));
    ui.dynamicSwitch.setAttribute('aria-checked', isDynamicOn ? 'true' : 'false');
    scSetClass(ui.dynamicSwitch, 'is-on', isDynamicOn);
    scSetClass(ui.dynamicSwitch, 'is-active', isDynamicOn);

    scSetHidden(ui.dynamicSub, !isDynamicOn);
    ui.dynamicModeLabel.textContent = t('dynamicModeLabel');
    ui.dynamicModeSeg.setAttribute('aria-label', t('dynamicModeLabel'));
    for (let i = 0; i < GRADIENT_MOTION_CATALOG.length; i += 1) {
      const item = GRADIENT_MOTION_CATALOG[i];
      if (item.id === 'off') continue;
      const btn = ui.dynamicModeBtns.get(item.id);
      if (!btn) continue;
      btn.textContent = currentLang === 'zh' ? item.zh : item.en;
      const isSel = prefs.gradientMotion === item.id;
      scSetClass(btn, 'is-active', isSel);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
    }

    ui.dynamicSpeedLabel.textContent = t('dynamicSpeedLabel');
    ui.dynamicSpeedSeg.setAttribute('aria-label', t('dynamicSpeedLabel'));
    for (let i = 0; i < GRADIENT_MOTION_SPEED_CATALOG.length; i += 1) {
      const item = GRADIENT_MOTION_SPEED_CATALOG[i];
      const btn = ui.dynamicSpeedBtns.get(item.id);
      if (!btn) continue;
      btn.textContent = currentLang === 'zh' ? item.zh : item.en;
      const isSel = prefs.gradientMotionSpeed === item.id;
      scSetClass(btn, 'is-active', isSel);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
    }

    ui.dynamicPausedNote.textContent = t('dynamicPausedNote');
    scSetHidden(ui.dynamicPausedNote, !(isDynamicOn && prefs.motion === 'off'));

    // Accent Swatches
    ui.accentLabel.textContent = t('accentLabel');
    for (let i = 0; i < ACCENT_CATALOG.length; i += 1) {
      const item = ACCENT_CATALOG[i];
      const dot = ui.accentBtns.get(item.id);
      if (!dot) continue;
      const color = dark ? item.dark : item.light;
      const name = currentLang === 'zh' ? item.zh : item.en;
      dot.setAttribute('title', name);
      dot.setAttribute('aria-label', name);
      dot.style?.setProperty?.('background-color', color);
      const isSel = prefs.accent === item.id;
      scSetClass(dot, 'is-active', isSel);
      dot.setAttribute('aria-checked', isSel ? 'true' : 'false');
    }

    // Corner Radius
    ui.radiusLabel.textContent = t('radiusLabel');
    for (let i = 0; i < RADIUS_CATALOG.length; i += 1) {
      const item = RADIUS_CATALOG[i];
      const btn = ui.radiusBtns.get(item.id);
      if (!btn) continue;
      btn.textContent = currentLang === 'zh' ? item.zh : item.en;
      const isSel = prefs.radius === item.id;
      scSetClass(btn, 'is-active', isSel);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
    }

    // Single-Row Composer
    ui.singleRowLabel.textContent = t('singleRowLabel');
    ui.singleRowSub.textContent = t('singleRowSub');
    ui.singleRowSwitch.setAttribute('aria-checked', prefs.singleRowComposer ? 'true' : 'false');
    scSetClass(ui.singleRowSwitch, 'is-active', Boolean(prefs.singleRowComposer));

    // Liquid Glass
    const isGlassOn = Boolean(prefs.liquidGlass);
    ui.glassLabel.textContent = t('liquidGlassLabel');
    ui.glassDesc.textContent = t('liquidGlassDesc');
    ui.glassSwitch.setAttribute('aria-label', t('liquidGlassLabel'));
    ui.glassSwitch.setAttribute('aria-checked', isGlassOn ? 'true' : 'false');
    scSetClass(ui.glassSwitch, 'is-on', isGlassOn);
    scSetClass(ui.glassSwitch, 'is-active', isGlassOn);

    // CJK Scale
    ui.cjkLabel.textContent = t('cjkScaleLabel');
    for (let i = 0; i < CJK_SCALE_CATALOG.length; i += 1) {
      const item = CJK_SCALE_CATALOG[i];
      const btn = ui.cjkBtns.get(item.id);
      if (!btn) continue;
      btn.textContent = currentLang === 'zh' ? item.zh : item.en;
      const isSel = prefs.cjkFontScale === item.id;
      scSetClass(btn, 'is-active', isSel);
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
    }
  }

  function syncModalBackdropImg() {
    if (!d) return;
    const modal = d.querySelector?.(SETTINGS_CARD_DIALOG_SELECTOR);
    const existingImg = d.getElementById?.(SETTINGS_MODAL_BG_IMG_ID);
    const shouldShow = Boolean(
      active &&
        !disposed &&
        modal &&
        currentPrefs.enabled &&
        currentPrefs.gradient === CUSTOM_WALLPAPER_ID &&
        currentMeta.hasCustomWallpaper &&
        currentMeta.customWallpaperDataUrl
    );

    if (!shouldShow) {
      if (existingImg && typeof existingImg.remove === 'function') {
        existingImg.remove();
      }
      return;
    }

    let img = existingImg;
    if (!img) {
      img = scCreateEl(d, 'img', 'ag-grad-modal-bg-img');
      img.setAttribute('id', SETTINGS_MODAL_BG_IMG_ID);
      img.setAttribute('alt', '');
      img.setAttribute('aria-hidden', 'true');
    }
    if (img.getAttribute('src') !== currentMeta.customWallpaperDataUrl) {
      img.setAttribute('src', currentMeta.customWallpaperDataUrl);
    }
    if (img.parentNode !== modal) {
      if (modal.firstChild && typeof modal.insertBefore === 'function') {
        modal.insertBefore(img, modal.firstChild);
      } else if (typeof modal.appendChild === 'function') {
        modal.appendChild(img);
      }
    }
  }

  function mountOrSync() {
    if (!active || disposed || !d) return;
    syncModalBackdropImg();
    const anchor = scFindAnchor(d);
    if (!anchor) {
      if (sectionEl && sectionEl.parentNode) {
        sectionEl.remove();
      }
      return;
    }

    if (!sectionEl) {
      sectionEl = buildSection();
    }
    if (!sectionEl) return;

    const { container, themeSection } = anchor;
    const alreadyBefore =
      sectionEl.parentNode === container &&
      (sectionEl.nextElementSibling === themeSection ||
        sectionEl.nextSibling === themeSection ||
        (Array.isArray(container.children) &&
          container.children.indexOf(sectionEl) + 1 === container.children.indexOf(themeSection)));

    if (!alreadyBefore) {
      container.insertBefore(sectionEl, themeSection);
    }

    syncValues();
  }

  function scheduleMountCheck() {
    if (!active || disposed) return;
    if (debounceTimer !== null) {
      (w?.clearTimeout || clearTimeout)(debounceTimer);
    }
    debounceTimer = (w?.setTimeout || setTimeout)(() => {
      debounceTimer = null;
      mountOrSync();
    }, SETTINGS_CARD_DEBOUNCE_MS);
  }

  function ensureObserver() {
    if (!active || disposed || !d) return;
    const MutationObsCtor =
      w?.MutationObserver || (typeof MutationObserver !== 'undefined' ? MutationObserver : null);
    if (!observer && MutationObsCtor) {
      observer = new MutationObsCtor((records) => {
        if (!active || disposed) return;
        for (let i = 0; i < records.length; i += 1) {
          const rec = records[i];
          if (!rec || (rec.addedNodes.length === 0 && rec.removedNodes.length === 0)) continue;
          if (scIsIgnoredMutationTarget(rec.target)) continue;
          scheduleMountCheck();
          return;
        }
      });
    }
    if (observer && d.body && !bodyObserved) {
      try {
        observer.observe(d.body, { childList: true, subtree: true });
        bodyObserved = true;
      } catch {
        // Ignore body observation failure.
      }
    }
  }

  function stopObserver() {
    if (debounceTimer !== null) {
      (w?.clearTimeout || clearTimeout)(debounceTimer);
      debounceTimer = null;
    }
    if (observer) {
      try {
        observer.disconnect();
      } catch {
        // Ignore disconnect error.
      }
      observer = null;
      bodyObserved = false;
    }
  }

  function removeMountedSection() {
    const existingBgImg = d?.getElementById?.(SETTINGS_MODAL_BG_IMG_ID);
    if (existingBgImg && typeof existingBgImg.remove === 'function') {
      existingBgImg.remove();
    }
    if (sectionEl && typeof sectionEl.remove === 'function') {
      sectionEl.remove();
    }
    const existing = d?.getElementById?.(DOM_IDS.SETTINGS_SECTION);
    if (existing && existing !== sectionEl && typeof existing.remove === 'function') {
      existing.remove();
    }
  }

  function setActive(nextActive) {
    if (disposed) return;
    const shouldBeActive = Boolean(nextActive);
    if (shouldBeActive) {
      active = true;
      ensureObserver();
      mountOrSync();
      return;
    }
    active = false;
    stopObserver();
    removeMountedSection();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    active = false;
    stopObserver();
    if (copyTimer !== null) {
      (w?.clearTimeout || clearTimeout)(copyTimer);
      copyTimer = null;
    }
    if (saveFeedbackTimer !== null) {
      (w?.clearTimeout || clearTimeout)(saveFeedbackTimer);
      saveFeedbackTimer = null;
    }
    removeMountedSection();
    sectionEl = null;
    ui = null;
  }

  return {
    setActive,
    syncValues,
    mountOrSync,
    dispose,
  };
}
