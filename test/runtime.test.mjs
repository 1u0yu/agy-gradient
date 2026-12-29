import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import {
  DOM_IDS,
  FOOTER_ATTRS,
  GLOBAL_API_KEY,
  GLOBAL_TEARDOWN_KEY,
  HTML_ATTRS,
} from '../src/shared/constants.mjs';
import { GRADIENT_CSS_VAR_KEYS } from '../src/shared/gradients.mjs';
import { installRuntime } from '../src/runtime/entry.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function createMockDom({ width = 560, dark = false, includeAgyStudio = false } = {}) {
  class MockClassList {
    constructor(el) {
      this._el = el;
      this._set = new Set();
    }
    add(...names) { names.forEach((n) => this._set.add(n)); this._sync(); }
    remove(...names) { names.forEach((n) => this._set.delete(n)); this._sync(); }
    contains(name) { return this._set.has(name); }
    _sync() { this._el._attrs.set('class', [...this._set].join(' ')); }
  }

  class MockStyle {
    constructor() {
      this._map = new Map();
      this.colorScheme = '';
      this.display = '';
      this.visibility = '';
    }
    setProperty(k, v) { this._map.set(k, String(v)); }
    getPropertyValue(k) { return this._map.get(k) || ''; }
    removeProperty(k) { this._map.delete(k); }
  }

  class MockElement {
    constructor(tag, doc) {
      this.nodeType = 1;
      this.tagName = tag.toUpperCase();
      this.ownerDocument = doc;
      this.children = [];
      this.parentNode = null;
      this.parentElement = null;
      this._attrs = new Map();
      this.classList = new MockClassList(this);
      this.style = new MockStyle();
      this.textContent = '';
      this.hidden = false;
      this._width = 0;
      this._height = 28;
    }
    get id() { return this._attrs.get('id') || ''; }
    set id(v) { this._attrs.set('id', String(v)); }
    get firstChild() { return this.children[0] || null; }
    setAttribute(k, v) {
      this._attrs.set(k, String(v));
      if (k === 'class') {
        this.classList._set = new Set(String(v).split(/\s+/).filter(Boolean));
      }
    }
    getAttribute(k) { return this._attrs.has(k) ? this._attrs.get(k) : null; }
    hasAttribute(k) { return this._attrs.has(k); }
    removeAttribute(k) { this._attrs.delete(k); }
    appendChild(child) {
      if (child.parentNode) child.remove();
      child.parentNode = this;
      child.parentElement = this;
      this.children.push(child);
      return child;
    }
    insertBefore(child, ref) {
      if (child.parentNode) child.remove();
      child.parentNode = this;
      child.parentElement = this;
      const idx = ref ? this.children.indexOf(ref) : -1;
      if (idx === -1) this.children.push(child);
      else this.children.splice(idx, 0, child);
      return child;
    }
    prepend(child) { return this.insertBefore(child, this.firstChild); }
    remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.children.indexOf(this);
      if (idx !== -1) this.parentNode.children.splice(idx, 1);
      this.parentNode = null;
      this.parentElement = null;
    }
    getBoundingClientRect() {
      return { width: this._width, height: this._height, top: 0, left: 0, right: this._width, bottom: this._height };
    }
    matches(selector) {
      return selector.split(',').some((raw) => {
        const part = raw.trim();
        if (!part) return false;
        if (part.startsWith('.')) return this.classList.contains(part.slice(1));
        if (part.startsWith('#')) return this.id === part.slice(1);
        const attrOnly = part.match(/^([a-z]+)?\[([^\]=]+)(?:="([^"]*)")?\]$/i);
        if (attrOnly) {
          const [, tag, attr, val] = attrOnly;
          if (tag && this.tagName !== tag.toUpperCase()) return false;
          if (val !== undefined) return this.getAttribute(attr) === val;
          return this.hasAttribute(attr);
        }
        return false;
      });
    }
    closest(selector) {
      let cur = this;
      while (cur) {
        if (cur.matches(selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    querySelectorAll(selector) {
      const out = [];
      const walk = (node) => {
        for (const ch of node.children) {
          if (ch.matches(selector)) out.push(ch);
          walk(ch);
        }
      };
      walk(this);
      return out;
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
  }

  const doc = {
    createElement: (tag) => new MockElement(tag, doc),
    getElementById(id) {
      return this.documentElement.querySelector(`#${id}`);
    },
    querySelectorAll(sel) {
      return this.documentElement.querySelectorAll(sel);
    },
    querySelector(sel) {
      return this.documentElement.querySelector(sel);
    },
  };
  doc.documentElement = new MockElement('html', doc);
  doc.head = new MockElement('head', doc);
  doc.body = new MockElement('body', doc);
  doc.documentElement.appendChild(doc.head);
  doc.documentElement.appendChild(doc.body);
  doc.body.classList.add(dark ? 'theme-dark' : 'theme-light');
  if (dark) doc.documentElement.style.colorScheme = 'dark';

  // Native composer fixture
  const inputBox = doc.createElement('div');
  inputBox.setAttribute('data-testid', 'agent-input-box');
  const shell = doc.createElement('div');
  const footer = doc.createElement('div');
  footer.classList.add('agy-composer-footer');
  footer._width = width;

  const left = doc.createElement('div');
  const addCtx = doc.createElement('button');
  addCtx.setAttribute('data-testid', 'add-context-button');
  addCtx.setAttribute('aria-label', '添加上下文');
  addCtx._width = 28;
  const modelWrap = doc.createElement('div');
  const modelBtn = doc.createElement('button');
  modelBtn.setAttribute('data-testid', 'model-selector-trigger');
  modelBtn._width = 140;
  modelWrap.appendChild(modelBtn);
  left.appendChild(addCtx);
  left.appendChild(modelWrap);

  const right = doc.createElement('div');
  const permBtn = doc.createElement('button');
  permBtn.setAttribute('data-testid', 'permissions-selector-trigger');
  permBtn._width = 64;
  const ctxBtn = doc.createElement('button');
  ctxBtn.setAttribute('data-testid', 'context-usage-indicator');
  ctxBtn._width = 28;
  const actionsWrap = doc.createElement('div');
  actionsWrap._width = 96;
  right.appendChild(permBtn);
  right.appendChild(ctxBtn);
  right.appendChild(actionsWrap);

  footer.appendChild(left);
  footer.appendChild(right);
  shell.appendChild(footer);
  inputBox.appendChild(shell);
  doc.body.appendChild(inputBox);

  // Voice dock composer (must be excluded from single-row tagging)
  const voiceDock = doc.createElement('div');
  voiceDock.setAttribute('data-testid', 'voice-dock-composer');
  const voiceFooter = doc.createElement('div');
  voiceFooter.classList.add('agy-composer-footer');
  voiceFooter._width = 300;
  voiceDock.appendChild(voiceFooter);
  doc.body.appendChild(voiceDock);

  const resizeListeners = [];
  class MockResizeObserver {
    constructor(cb) { this._cb = cb; this.observed = new Set(); resizeListeners.push(this); }
    observe(el) { this.observed.add(el); }
    unobserve(el) { this.observed.delete(el); }
    disconnect() { this.observed.clear(); }
    trigger(el, nextWidth) {
      el._width = nextWidth;
      this._cb([{ target: el, contentRect: { width: nextWidth } }]);
    }
  }

  class MockMutationObserver {
    constructor(cb) { this._cb = cb; }
    observe() {}
    disconnect() {}
  }

  const win = {
    document: doc,
    navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Electron/33.0' },
    ResizeObserver: MockResizeObserver,
    MutationObserver: MockMutationObserver,
    getComputedStyle: (el) => ({ colorScheme: el.style.colorScheme || (dark ? 'dark' : 'light'), display: el.style.display || 'flex', visibility: el.style.visibility || 'visible' }),
    setTimeout,
    clearTimeout,
  };

  if (includeAgyStudio) {
    win.__agProjectCall = () => {};
  }

  return { doc, win, footer, voiceFooter, shell, left, right, addCtx, modelWrap, ctxBtn, actionsWrap, resizeListeners };
}

test('installRuntime applies Prism Liquid Glass, single-row footer tiers, and tears down cleanly', () => {
  const env = createMockDom({ width: 540, dark: false });
  const api = installRuntime({
    doc: env.doc,
    win: env.win,
    initialCss: '/* test-css */',
    initialPrefs: { gradient: 'grad-aurora', accent: 'indigo', radius: 'rounded', singleRowComposer: true },
  });

  const st = api.getState();
  assert.equal(st.active, true);
  assert.equal(st.themeMode, 'light');
  assert.equal(st.platform, 'win32');
  assert.equal(env.doc.documentElement.getAttribute(HTML_ATTRS.ACTIVE), 'on');
  assert.equal(env.doc.documentElement.getAttribute(HTML_ATTRS.WALLPAPER), 'on');
  assert.equal(env.doc.documentElement.getAttribute(HTML_ATTRS.WALLPAPER_MODE), 'gradient');
  assert.equal(env.doc.documentElement.getAttribute(HTML_ATTRS.GRADIENT_ID), 'grad-aurora');
  assert.equal(env.doc.documentElement.getAttribute(HTML_ATTRS.ACCENT), 'indigo');
  assert.equal(env.doc.documentElement.getAttribute(HTML_ATTRS.SINGLE_ROW), 'on');
  assert.ok(env.doc.getElementById(DOM_IDS.BG));
  assert.ok(env.doc.getElementById(DOM_IDS.BG_IMG));
  assert.ok(env.doc.getElementById(DOM_IDS.SCRIM));
  assert.equal(env.doc.getElementById(DOM_IDS.STYLE).textContent, '/* test-css */');

  // Switch to custom image wallpaper -> sets wp-mode="custom", blur var, and img src
  const sampleDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  api.setWallpaper({ hasCustom: true, dataUrl: sampleDataUrl });
  api.applyPrefs({ gradient: 'custom-image', blur: 12 });
  assert.equal(env.doc.documentElement.getAttribute(HTML_ATTRS.WALLPAPER_MODE), 'custom');
  assert.equal(env.doc.documentElement.style.getPropertyValue('--ag-wp-blur'), '12px');
  assert.equal(env.doc.getElementById(DOM_IDS.BG_IMG).getAttribute('src'), sampleDataUrl);
  api.applyPrefs({ gradient: 'grad-aurora' });
  assert.equal(env.doc.documentElement.getAttribute(HTML_ATTRS.WALLPAPER_MODE), 'gradient');
  assert.equal(env.doc.documentElement.style.getPropertyValue('--ag-wp-blur'), '');

  // Verify single-row composer tagging + voice-dock exclusion
  assert.equal(env.shell.getAttribute(FOOTER_ATTRS.SHELL), '1');
  assert.equal(env.footer.getAttribute(FOOTER_ATTRS.ACTIVE), '1');
  assert.equal(env.footer.getAttribute(FOOTER_ATTRS.DOCK_TIER), 'full');
  assert.equal(env.footer.getAttribute(FOOTER_ATTRS.HAS_CTX), '1');
  assert.equal(env.addCtx.getAttribute(FOOTER_ATTRS.ADD_CTX), '1');
  assert.equal(env.modelWrap.getAttribute(FOOTER_ATTRS.MODEL_WRAP), '1');
  assert.equal(env.actionsWrap.getAttribute(FOOTER_ATTRS.RIGHT_ACTION), 'first');
  assert.equal(env.voiceFooter.getAttribute(FOOTER_ATTRS.ACTIVE), null);

  // Verify ResizeObserver narrow-screen compression
  env.resizeListeners[0].trigger(env.footer, 340);
  assert.equal(env.footer.getAttribute(FOOTER_ATTRS.DOCK_TIER), 'tight');
  env.resizeListeners[0].trigger(env.footer, 280);
  assert.equal(env.footer.getAttribute(FOOTER_ATTRS.DOCK_TIER), 'icon');

  // Switch to solid ('none') -> removes bg & gradient vars
  api.applyPrefs({ gradient: 'none', singleRowComposer: false });
  assert.equal(env.doc.getElementById(DOM_IDS.BG), null);
  assert.equal(env.doc.documentElement.getAttribute(HTML_ATTRS.WALLPAPER), null);
  assert.equal(env.footer.getAttribute(FOOTER_ATTRS.ACTIVE), null);

  // Full teardown removes everything
  api.teardown();
  assert.equal(env.doc.getElementById(DOM_IDS.STYLE), null);
  assert.equal(env.doc.documentElement.getAttribute(HTML_ATTRS.ACTIVE), null);
  for (const key of GRADIENT_CSS_VAR_KEYS) {
    assert.equal(env.doc.documentElement.style.getPropertyValue(key), '');
  }
  assert.equal(env.win[GLOBAL_API_KEY], undefined);
  assert.equal(env.win[GLOBAL_TEARDOWN_KEY], undefined);
});

test('runtime safely yields when AGY Studio is present and can take over when coexistYieldToStudio=false', () => {
  const env = createMockDom({ includeAgyStudio: true });
  const api = installRuntime({
    doc: env.doc,
    win: env.win,
    initialCss: '/* test */',
    initialPrefs: { coexistYieldToStudio: true },
  });

  assert.equal(api.getState().yieldedToStudio, true);
  assert.equal(api.getState().active, false);
  assert.equal(env.doc.getElementById(DOM_IDS.STYLE), null);

  api.applyPrefs({ coexistYieldToStudio: false });
  assert.equal(api.getState().yieldedToStudio, false);
  assert.equal(api.getState().active, true);
  assert.ok(env.doc.getElementById(DOM_IDS.STYLE));
  api.teardown();
});

test('compiled dist/agy-gradient.js executes cleanly as a standalone IIFE in VM', () => {
  const bundleJs = fs.readFileSync(path.join(ROOT, 'dist', 'agy-gradient.js'), 'utf8');
  const bundleCss = fs.readFileSync(path.join(ROOT, 'dist', 'agy-gradient.css'), 'utf8');
  const env = createMockDom({ dark: true });
  env.win.__AGY_GRADIENT_BOOT__ = {
    css: bundleCss,
    prefs: { gradient: 'grad-cyber', accent: 'rose', radius: 'rounded' },
    platform: 'win32',
  };
  const ctx = vm.createContext({
    window: env.win,
    document: env.doc,
    navigator: env.win.navigator,
    ResizeObserver: env.win.ResizeObserver,
    MutationObserver: env.win.MutationObserver,
    getComputedStyle: env.win.getComputedStyle,
    setTimeout,
    clearTimeout,
  });
  vm.runInContext(bundleJs, ctx);
  assert.ok(env.win[GLOBAL_API_KEY]);
  assert.equal(env.win[GLOBAL_API_KEY].getState().active, true);
  assert.equal(env.win[GLOBAL_API_KEY].getState().themeMode, 'dark');
  env.win[GLOBAL_TEARDOWN_KEY]();
  assert.equal(env.win[GLOBAL_API_KEY], undefined);
});
