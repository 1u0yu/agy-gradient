/**
 * Lightweight single-row native composer footer layout tagger.
 * Pure DOM attribute tagging only — zero React tree mutation and zero sidebar scroll overhead.
 */
import { FOOTER_ATTRS } from '../shared/constants.mjs';

const FOOTER_SELECTOR = '.agy-composer-footer';
const EXCLUDED_FOOTER_ANCESTOR_SELECTOR = '[data-testid="voice-dock-composer"], [data-testid="side-question-tab-content"]';
const AGENT_INPUT_BOX_SELECTOR = '[data-testid="agent-input-box"]';
const SIDEBAR_SELECTOR = '[data-testid="conversation-list-sidebar"]';
const ADD_CTX_SELECTOR = 'button[data-testid="add-context-button"]';
const MODEL_TRIGGER_SELECTOR = 'button[data-testid="model-selector-trigger"]';
const PERM_TRIGGER_SELECTOR = '[data-testid="permissions-selector-trigger"]';
const CTX_USAGE_SELECTOR = '[data-testid="context-usage-indicator"]';
const FOOTER_ATTR_VALUES = Object.freeze(Object.values(FOOTER_ATTRS));
const FOOTER_CLEANUP_SELECTOR = FOOTER_ATTR_VALUES.map((attr) => `[${attr}]`).join(',');
const FOOTER_DEBOUNCE_MS = 120;

function setFooterAttrIfChanged(el, attr, value) {
  if (el && el.getAttribute?.(attr) !== value) {
    el.setAttribute(attr, value);
  }
}

function matchesOrContainsSelector(el, selector) {
  if (!el) return false;
  if (typeof el.matches === 'function' && el.matches(selector)) return true;
  return Boolean(el.querySelector?.(selector));
}

function isFooterNodeInsideSidebar(node) {
  const el = node && node.nodeType === 1 ? node : node?.parentElement || null;
  return Boolean(el && typeof el.closest === 'function' && el.closest(SIDEBAR_SELECTOR));
}

function isFooterChildVisible(el, win, footerHasLayout) {
  if (!el || el.hidden) return false;
  if (el.style?.display === 'none' || el.style?.visibility === 'hidden') return false;
  if (win && typeof win.getComputedStyle === 'function') {
    try {
      const cs = win.getComputedStyle(el);
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    } catch {
      // Ignore computed-style failure on detached nodes.
    }
  }
  if (footerHasLayout && typeof el.getBoundingClientRect === 'function') {
    const rect = el.getBoundingClientRect();
    if (rect && rect.width === 0 && rect.height === 0) return false;
  }
  return true;
}

function computeFooterDockTier(width) {
  if (width >= 500) return 'full';
  if (width >= 400) return 'compact';
  if (width >= 310) return 'tight';
  return 'icon';
}

function findAddContextButton(leftGroup, modelTrigger) {
  if (!leftGroup) return null;
  const directMatch = leftGroup.querySelector?.(ADD_CTX_SELECTOR);
  if (directMatch) return directMatch;
  try {
    const scopedBtn = leftGroup.querySelector?.(':scope > button:first-of-type');
    if (scopedBtn && scopedBtn !== modelTrigger) return scopedBtn;
  } catch {
    // Fallback for DOMs without :scope selector support.
  }
  const kids = leftGroup.children || [];
  for (let i = 0; i < kids.length; i += 1) {
    const child = kids[i];
    if (child && String(child.tagName || '').toUpperCase() === 'BUTTON' && child !== modelTrigger) {
      return child;
    }
  }
  return null;
}

function findModelWrapper(leftGroup, modelTrigger) {
  if (!leftGroup || !modelTrigger) return null;
  let node = modelTrigger;
  while (node && node.parentElement && node.parentElement !== leftGroup) {
    node = node.parentElement;
  }
  return node && node.parentElement === leftGroup ? node : modelTrigger;
}

export function createFooterLayoutController({ doc, win } = {}) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  const w = win || (typeof window !== 'undefined' ? window : null);

  let enabled = false;
  let mutationObserver = null;
  let resizeObserver = null;
  let bodyObserved = false;
  let debounceTimer = null;
  let rafId = null;
  const observedFooters = new Set();

  function cancelScheduledSync() {
    if (debounceTimer !== null) {
      (w?.clearTimeout || clearTimeout)(debounceTimer);
      debounceTimer = null;
    }
    if (rafId !== null && typeof (w?.cancelAnimationFrame) === 'function') {
      w.cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function scheduleSync() {
    if (!enabled || debounceTimer !== null || rafId !== null) return;
    debounceTimer = (w?.setTimeout || setTimeout)(() => {
      debounceTimer = null;
      if (!enabled) return;
      if (typeof w?.requestAnimationFrame === 'function') {
        rafId = w.requestAnimationFrame(() => {
          rafId = null;
          if (enabled) sync();
        });
      } else {
        sync();
      }
    }, FOOTER_DEBOUNCE_MS);
  }

  function tagFooter(footer) {
    const parent = footer.parentElement || null;
    if (parent && parent.closest?.(AGENT_INPUT_BOX_SELECTOR)) {
      setFooterAttrIfChanged(parent, FOOTER_ATTRS.SHELL, '1');
    }
    setFooterAttrIfChanged(footer, FOOTER_ATTRS.ACTIVE, '1');

    const footerRect = typeof footer.getBoundingClientRect === 'function'
      ? footer.getBoundingClientRect()
      : null;
    const footerWidth = Number(footerRect?.width || 0);
    const footerHasLayout = footerWidth > 0;
    if (footerHasLayout) {
      setFooterAttrIfChanged(footer, FOOTER_ATTRS.DOCK_TIER, computeFooterDockTier(footerWidth));
    }

    const footerChildren = Array.from(footer.children || []);
    const leftGroup = footerChildren[0] || null;
    const rightGroup = footerChildren.length > 1 ? footerChildren[footerChildren.length - 1] : null;

    if (leftGroup) {
      setFooterAttrIfChanged(leftGroup, FOOTER_ATTRS.LEFT, '1');
      const modelTrigger = leftGroup.querySelector?.(MODEL_TRIGGER_SELECTOR) || null;
      const addCtxBtn = findAddContextButton(leftGroup, modelTrigger);
      const modelWrap = findModelWrapper(leftGroup, modelTrigger);

      for (const stale of leftGroup.querySelectorAll?.(`[${FOOTER_ATTRS.ADD_CTX}]`) || []) {
        if (stale !== addCtxBtn) stale.removeAttribute(FOOTER_ATTRS.ADD_CTX);
      }
      for (const stale of leftGroup.querySelectorAll?.(`[${FOOTER_ATTRS.MODEL_WRAP}]`) || []) {
        if (stale !== modelWrap) stale.removeAttribute(FOOTER_ATTRS.MODEL_WRAP);
      }
      if (addCtxBtn) setFooterAttrIfChanged(addCtxBtn, FOOTER_ATTRS.ADD_CTX, '1');
      if (modelWrap) setFooterAttrIfChanged(modelWrap, FOOTER_ATTRS.MODEL_WRAP, '1');
    }

    let hasVisibleCtx = false;
    if (rightGroup) {
      setFooterAttrIfChanged(rightGroup, FOOTER_ATTRS.RIGHT, '1');
      const rightChildren = Array.from(rightGroup.children || []);
      let actionIndex = 0;

      for (let i = 0; i < rightChildren.length; i += 1) {
        const child = rightChildren[i];
        if (matchesOrContainsSelector(child, CTX_USAGE_SELECTOR)) {
          child.removeAttribute?.(FOOTER_ATTRS.RIGHT_ACTION);
          const ctxNode = child.matches?.(CTX_USAGE_SELECTOR)
            ? child
            : child.querySelector?.(CTX_USAGE_SELECTOR);
          if (isFooterChildVisible(ctxNode || child, w, footerHasLayout)) {
            hasVisibleCtx = true;
          }
          continue;
        }
        if (matchesOrContainsSelector(child, PERM_TRIGGER_SELECTOR)) {
          child.removeAttribute?.(FOOTER_ATTRS.RIGHT_ACTION);
          continue;
        }
        if (isFooterChildVisible(child, w, footerHasLayout)) {
          setFooterAttrIfChanged(child, FOOTER_ATTRS.RIGHT_ACTION, actionIndex === 0 ? 'first' : 'rest');
          actionIndex += 1;
        } else {
          child.removeAttribute?.(FOOTER_ATTRS.RIGHT_ACTION);
        }
      }
    }

    if (hasVisibleCtx) {
      setFooterAttrIfChanged(footer, FOOTER_ATTRS.HAS_CTX, '1');
    } else {
      footer.removeAttribute?.(FOOTER_ATTRS.HAS_CTX);
    }
  }

  function ensureObservers() {
    if (!d || !enabled) return;
    const ResizeObsCtor = w?.ResizeObserver || (typeof ResizeObserver !== 'undefined' ? ResizeObserver : null);
    if (!resizeObserver && ResizeObsCtor) {
      resizeObserver = new ResizeObsCtor((entries) => {
        if (!enabled) return;
        for (let i = 0; i < entries.length; i += 1) {
          const entry = entries[i];
          const target = entry?.target;
          if (!target || !observedFooters.has(target)) continue;
          const width = Number(entry.contentRect?.width || target.getBoundingClientRect?.()?.width || 0);
          if (width > 0) {
            setFooterAttrIfChanged(target, FOOTER_ATTRS.DOCK_TIER, computeFooterDockTier(width));
          }
        }
      });
    }

    const MutationObsCtor = w?.MutationObserver || (typeof MutationObserver !== 'undefined' ? MutationObserver : null);
    if (!mutationObserver && MutationObsCtor) {
      mutationObserver = new MutationObsCtor((records) => {
        if (!enabled) return;
        for (let i = 0; i < records.length; i += 1) {
          const rec = records[i];
          if (!rec || (rec.addedNodes.length === 0 && rec.removedNodes.length === 0)) continue;
          if (isFooterNodeInsideSidebar(rec.target)) continue;
          scheduleSync();
          return;
        }
      });
    }

    if (mutationObserver && d.body && !bodyObserved) {
      try {
        mutationObserver.observe(d.body, { childList: true, subtree: true });
        bodyObserved = true;
      } catch {
        // Ignore body observation failure.
      }
    }
  }

  function sync() {
    if (!enabled || !d || typeof d.querySelectorAll !== 'function') return;
    ensureObservers();

    const candidates = d.querySelectorAll(FOOTER_SELECTOR);
    const activeSet = new Set();

    for (let i = 0; i < candidates.length; i += 1) {
      const footer = candidates[i];
      if (!footer || footer.closest?.(EXCLUDED_FOOTER_ANCESTOR_SELECTOR)) continue;
      activeSet.add(footer);
      tagFooter(footer);
      if (resizeObserver && !observedFooters.has(footer)) {
        try {
          resizeObserver.observe(footer);
          observedFooters.add(footer);
        } catch {
          // Ignore observe failure.
        }
      }
    }

    for (const prev of observedFooters) {
      if (!activeSet.has(prev)) {
        try {
          resizeObserver?.unobserve(prev);
        } catch {
          // Ignore unobserve failure.
        }
        observedFooters.delete(prev);
      }
    }
  }

  function stripAllAttributes() {
    if (!d || typeof d.querySelectorAll !== 'function') return;
    const tagged = d.querySelectorAll(FOOTER_CLEANUP_SELECTOR);
    for (let i = 0; i < tagged.length; i += 1) {
      const el = tagged[i];
      for (let j = 0; j < FOOTER_ATTR_VALUES.length; j += 1) {
        el.removeAttribute?.(FOOTER_ATTR_VALUES[j]);
      }
    }
  }

  function enable() {
    if (enabled) {
      sync();
      return;
    }
    enabled = true;
    ensureObservers();
    sync();
  }

  function disable() {
    enabled = false;
    cancelScheduledSync();
    if (mutationObserver) {
      try {
        mutationObserver.disconnect();
      } catch {
        // Ignore disconnect error.
      }
      mutationObserver = null;
      bodyObserved = false;
    }
    if (resizeObserver) {
      try {
        resizeObserver.disconnect();
      } catch {
        // Ignore disconnect error.
      }
      resizeObserver = null;
    }
    observedFooters.clear();
    stripAllAttributes();
  }

  function setEnabled(nextEnabled) {
    if (nextEnabled) {
      enable();
    } else {
      disable();
    }
  }

  function dispose() {
    disable();
  }

  function isEnabled() {
    return enabled;
  }

  return { enable, disable, setEnabled, sync, dispose, isEnabled };
}
