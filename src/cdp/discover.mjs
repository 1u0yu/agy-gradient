/**
 * Antigravity Desktop CDP target discovery (loopback-only, read-only).
 * Zero external network calls, zero app.asar touches, zero process spawning/killing.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ANTIGRAVITY_UA_RE = /\bAntigravity\b|\bElectron\//i;
const ANTIGRAVITY_FILE_PATH_RE = /\/antigravity/i;

function parsePort(raw) {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return null;
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 1 && raw <= 65535 ? raw : null;
  }
  const s = String(raw).trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number.parseInt(s, 10);
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : null;
}

/**
 * Resolve the platform-default Antigravity DevToolsActivePort file path.
 */
export function getDefaultPortFilePath({
  platform = process.platform,
  env = process.env,
  homeDir = os.homedir(),
} = {}) {
  const safeEnv = env && typeof env === 'object' ? env : {};
  const home = typeof homeDir === 'string' && homeDir ? homeDir : os.homedir();

  if (platform === 'win32') {
    const appData = (typeof safeEnv.APPDATA === 'string' && safeEnv.APPDATA.trim())
      || path.join(home, 'AppData', 'Roaming');
    return path.join(appData, 'Antigravity', 'DevToolsActivePort');
  }
  if (platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort');
  }
  const xdgConfig = (typeof safeEnv.XDG_CONFIG_HOME === 'string' && safeEnv.XDG_CONFIG_HOME.trim())
    || path.join(home, '.config');
  return path.join(xdgConfig, 'Antigravity', 'DevToolsActivePort');
}

/**
 * Parse line 1 of DevToolsActivePort as a valid TCP port integer (1..65535).
 */
export function readDevToolsPort(portFilePath) {
  if (typeof portFilePath !== 'string' || !portFilePath.trim()) return null;
  let content;
  try {
    content = fs.readFileSync(portFilePath, 'utf8');
  } catch {
    return null;
  }
  const firstLine = content.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  return parsePort(firstLine);
}

/**
 * Allow only Antigravity desktop / loopback page URLs; reject remote domains,
 * DevTools, plugin frames, and blank pages.
 */
export function isAllowedTargetUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const s = rawUrl.trim();
  if (!s || s === 'about:blank') return false;
  if (
    s.startsWith('about:') ||
    s.startsWith('devtools://') ||
    s.startsWith('plugin://') ||
    s.startsWith('chrome://') ||
    s.startsWith('chrome-extension://') ||
    s.startsWith('edge://') ||
    s.startsWith('data:') ||
    s.startsWith('blob:') ||
    s.startsWith('javascript:')
  ) {
    return false;
  }
  if (s.startsWith('vscode-file://')) return true;

  let parsed;
  try {
    parsed = new URL(s);
  } catch {
    return false;
  }

  if (parsed.protocol === 'file:') {
    if (parsed.hostname && parsed.hostname !== 'localhost') return false;
    let decodedPath = parsed.pathname;
    try {
      decodedPath = decodeURIComponent(parsed.pathname);
    } catch {
      decodedPath = parsed.pathname;
    }
    return ANTIGRAVITY_FILE_PATH_RE.test(decodedPath);
  }

  if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  }

  return false;
}

function makeFetchOptions(timeoutMs) {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return { signal: AbortSignal.timeout(timeoutMs) };
  }
  return {};
}

/**
 * Discover eligible Antigravity page targets via local CDP HTTP endpoints.
 */
export async function discoverAntigravityTargets({
  portOverride,
  portFilePath,
  fetchFn = globalThis.fetch,
  env = process.env,
  platform = process.platform,
  homeDir = os.homedir(),
  timeoutMs = 2000,
} = {}) {
  const safeEnv = env && typeof env === 'object' ? env : {};
  let port = parsePort(portOverride);
  if (port === null && safeEnv.AGY_GRADIENT_CDP_PORT !== undefined) {
    port = parsePort(safeEnv.AGY_GRADIENT_CDP_PORT);
  }
  if (port === null) {
    const resolvedFile = portFilePath || getDefaultPortFilePath({ platform, env: safeEnv, homeDir });
    port = readDevToolsPort(resolvedFile);
  }
  if (port === null) {
    return { ok: false, port: null, reason: 'no_devtools_port', targets: [] };
  }
  if (typeof fetchFn !== 'function') {
    return { ok: false, port, reason: 'fetch_unavailable', targets: [] };
  }

  let versionRes;
  try {
    versionRes = await fetchFn(`http://127.0.0.1:${port}/json/version`, makeFetchOptions(timeoutMs));
  } catch {
    return { ok: false, port, reason: 'cdp_unreachable', targets: [] };
  }
  if (!versionRes || !versionRes.ok) {
    return { ok: false, port, reason: 'cdp_unreachable', targets: [] };
  }

  let versionInfo;
  try {
    versionInfo = await versionRes.json();
  } catch {
    return { ok: false, port, reason: 'invalid_version_response', targets: [] };
  }

  const ua = String(versionInfo?.['User-Agent'] || '');
  const browser = String(versionInfo?.Browser || '');
  if (!ANTIGRAVITY_UA_RE.test(`${ua} ${browser}`)) {
    return { ok: false, port, reason: 'not_antigravity_cdp', targets: [] };
  }

  let listRes;
  try {
    listRes = await fetchFn(`http://127.0.0.1:${port}/json/list`, makeFetchOptions(timeoutMs));
  } catch {
    return { ok: false, port, reason: 'target_list_failed', targets: [] };
  }
  if (!listRes || !listRes.ok) {
    return { ok: false, port, reason: 'target_list_failed', targets: [] };
  }

  let rawTargets;
  try {
    rawTargets = await listRes.json();
  } catch {
    return { ok: false, port, reason: 'invalid_target_list', targets: [] };
  }
  if (!Array.isArray(rawTargets)) {
    return { ok: false, port, reason: 'invalid_target_list', targets: [] };
  }

  const targets = rawTargets.filter(
    (t) =>
      t &&
      typeof t === 'object' &&
      t.type === 'page' &&
      typeof t.webSocketDebuggerUrl === 'string' &&
      t.webSocketDebuggerUrl.length > 0 &&
      isAllowedTargetUrl(t.url)
  );

  return { ok: true, port, reason: 'ok', targets };
}
