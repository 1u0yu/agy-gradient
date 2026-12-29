/**
 * Host theme-mode & platform detection with minimal attribute-only observation.
 * Observes ONLY documentElement and body (never subtree) for zero scroll overhead.
 */

const THEME_ATTR_FILTER = Object.freeze(['class', 'style', 'data-ag-theme-mode']);

function parseColorSchemeToken(raw) {
  if (typeof raw !== 'string') return '';
  const lower = raw.trim().toLowerCase();
  if (!lower) return '';
  const hasDark = /\bdark\b/.test(lower);
  const hasLight = /\blight\b/.test(lower);
  if (hasDark && !hasLight) return 'dark';
  if (hasLight && !hasDark) return 'light';
  return '';
}

export function detectHostThemeMode(doc, win) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  const w = win || (typeof window !== 'undefined' ? window : null);
  const html = d?.documentElement || null;
  const body = d?.body || null;

  const attrMode = String(html?.getAttribute?.('data-ag-theme-mode') || '').trim().toLowerCase();
  if (attrMode === 'dark' || attrMode === 'light') return attrMode;

  if (html?.classList?.contains?.('dark')) return 'dark';
  if (body?.classList?.contains?.('dark') || body?.classList?.contains?.('theme-dark')) {
    return 'dark';
  }
  if (body?.classList?.contains?.('theme-light')) return 'light';

  const inlineScheme = parseColorSchemeToken(html?.style?.colorScheme || '');
  if (inlineScheme) return inlineScheme;

  if (html && w && typeof w.getComputedStyle === 'function') {
    try {
      const computedScheme = parseColorSchemeToken(w.getComputedStyle(html)?.colorScheme || '');
      if (computedScheme) return computedScheme;
    } catch {
      // Ignore detached or restricted computed-style lookup.
    }
  }

  if (w && typeof w.matchMedia === 'function') {
    try {
      if (w.matchMedia('(prefers-color-scheme: dark)')?.matches) return 'dark';
    } catch {
      // Ignore unsupported matchMedia query.
    }
  }

  return 'light';
}

export function detectPlatform(win) {
  const w = win || (typeof window !== 'undefined' ? window : null);
  const nav = w?.navigator || (typeof navigator !== 'undefined' ? navigator : null);
  const plat = String(nav?.userAgentData?.platform || nav?.platform || '');
  const ua = String(nav?.userAgent || '');

  if (/mac|darwin/i.test(plat) || /macintosh|mac os x|darwin/i.test(ua)) return 'darwin';
  if (/win32|win64|windows|\bwin/i.test(plat) || /windows|win32|win64/i.test(ua)) return 'win32';
  return 'linux';
}

export function createThemeObserver({ doc, win, onChange } = {}) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  const w = win || (typeof window !== 'undefined' ? window : null);

  let disposed = false;
  let currentMode = detectHostThemeMode(d, w);
  let bodyObserved = false;

  const observeOpts = { attributes: true, attributeFilter: [...THEME_ATTR_FILTER] };
  let mo = null;

  function attachTargets() {
    if (!mo || disposed || !d) return;
    if (d.body && !bodyObserved) {
      try {
        mo.observe(d.body, observeOpts);
        bodyObserved = true;
      } catch {
        // Ignore if body cannot be observed.
      }
    }
  }

  function sync() {
    if (disposed) return currentMode;
    attachTargets();
    const nextMode = detectHostThemeMode(d, w);
    if (nextMode !== currentMode) {
      const prevMode = currentMode;
      currentMode = nextMode;
      if (typeof onChange === 'function') {
        onChange(nextMode, prevMode);
      }
    }
    return currentMode;
  }

  const MutationObsCtor = w?.MutationObserver || (typeof MutationObserver !== 'undefined' ? MutationObserver : null);
  if (MutationObsCtor && d) {
    mo = new MutationObsCtor(() => {
      sync();
    });
    if (d.documentElement) {
      try {
        mo.observe(d.documentElement, observeOpts);
      } catch {
        // Ignore observation failure on exotic documents.
      }
    }
    attachTargets();
  }

  let mql = null;
  const handleMediaChange = () => {
    sync();
  };
  if (w && typeof w.matchMedia === 'function') {
    try {
      mql = w.matchMedia('(prefers-color-scheme: dark)');
      if (mql && typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handleMediaChange);
      } else if (mql && typeof mql.addListener === 'function') {
        mql.addListener(handleMediaChange);
      }
    } catch {
      mql = null;
    }
  }

  function getMode() {
    return currentMode;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (mo) {
      try {
        mo.disconnect();
      } catch {
        // Ignore disconnect error.
      }
      mo = null;
    }
    if (mql) {
      try {
        if (typeof mql.removeEventListener === 'function') {
          mql.removeEventListener('change', handleMediaChange);
        } else if (typeof mql.removeListener === 'function') {
          mql.removeListener(handleMediaChange);
        }
      } catch {
        // Ignore listener removal error.
      }
      mql = null;
    }
  }

  return { getMode, sync, dispose };
}
