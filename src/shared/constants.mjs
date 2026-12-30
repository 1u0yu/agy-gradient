/**
 * Shared constants & DOM identifiers for AGY Gradient.
 * Pure L0 module: zero Node builtins, zero DOM side effects.
 */

export const PLUGIN_NAME = 'agy-gradient';
export const PLUGIN_DISPLAY_NAME = 'AGY Gradient';
export const PLUGIN_VERSION = '0.3.0';

export const DOM_IDS = Object.freeze({
  STYLE: 'agy-gradient-style',
  BG: 'agy-gradient-bg',
  BG_IMG: 'agy-gradient-bg-img',
  SCRIM: 'agy-gradient-scrim',
  SETTINGS_SECTION: 'agy-gradient-settings-section',
});

export const HTML_ATTRS = Object.freeze({
  ACTIVE: 'data-ag-grad-active',
  THEME: 'data-ag-grad-theme',
  PLATFORM: 'data-ag-grad-platform',
  WALLPAPER: 'data-ag-grad-wallpaper',
  WALLPAPER_MODE: 'data-ag-grad-wp-mode',
  GRADIENT_ID: 'data-ag-grad-id',
  ACCENT: 'data-ag-grad-accent',
  RADIUS: 'data-ag-grad-radius',
  GLASS: 'data-ag-grad-glass',
  MOTION: 'data-ag-grad-motion',
  BG_MOTION: 'data-ag-grad-bg-motion',
  BG_SPEED: 'data-ag-grad-bg-speed',
  BG_PAUSED: 'data-ag-grad-bg-paused',
  SINGLE_ROW: 'data-ag-grad-single-row',
  CJK_SCALE: 'data-ag-grad-cjk-scale',
});

export const FOOTER_ATTRS = Object.freeze({
  SHELL: 'data-ag-grad-footer-shell',
  ACTIVE: 'data-ag-grad-footer-active',
  LEFT: 'data-ag-grad-footer-left',
  RIGHT: 'data-ag-grad-footer-right',
  ADD_CTX: 'data-ag-grad-add-ctx',
  MODEL_WRAP: 'data-ag-grad-model-wrap',
  RIGHT_ACTION: 'data-ag-grad-right-action',
  HAS_CTX: 'data-ag-grad-has-ctx',
  DOCK_TIER: 'data-ag-grad-dock-tier',
});

export const OWN_ATTR = 'data-ag-grad-own';
export const GLOBAL_API_KEY = '__agyGradientRuntime';
export const GLOBAL_TEARDOWN_KEY = '__agyGradientTeardown';
export const CDP_BRIDGE_BINDING = '__agyGradientBridge';
export const CDP_BRIDGE_REPLY_KEY = '__agyGradientBridgeReply';

/** Selectors / globals indicating AGY Studio is actively managing appearance in the same window. */
export const AGY_STUDIO_MARKERS = Object.freeze({
  GLOBAL_RPC: '__agProjectCall',
  BG_ID: 'agy-appearance-bg',
  SETTINGS_ID: 'agy-maga-settings-root',
  HTML_WALLPAPER_ATTR: 'data-agy-wallpaper',
});
