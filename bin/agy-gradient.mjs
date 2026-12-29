#!/usr/bin/env node
/**
 * AGY Gradient CLI — zero-dependency diagnostics, status, shortcut, install & uninstall.
 * Safe win32/POSIX entrypoint guard; never patches app.asar or official shortcuts.
 */

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  AGY_STUDIO_MARKERS,
  DOM_IDS,
  GLOBAL_API_KEY,
  HTML_ATTRS,
  PLUGIN_DISPLAY_NAME,
  PLUGIN_NAME,
  PLUGIN_VERSION,
} from '../src/shared/constants.mjs';

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const SHORTCUT_NAME_WIN = 'Antigravity (AGY Gradient).lnk';
const LAUNCHER_NAME_POSIX = 'agy-gradient-launch';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(MODULE_DIR, '..');

/* -------------------------------------------------------------------------- */
/* Paths & Filesystem Inspection                                              */
/* -------------------------------------------------------------------------- */

function getPluginsRootDir() {
  return path.join(os.homedir(), '.gemini', 'config', 'plugins');
}

function getInstalledPluginDir() {
  return path.join(getPluginsRootDir(), PLUGIN_NAME);
}

function getSidecarDataDirs() {
  const home = os.homedir();
  return [
    path.join(home, '.gemini', 'sidecar_data', PLUGIN_NAME),
    path.join(home, '.gemini', 'antigravity', 'sidecar_data', PLUGIN_NAME),
  ];
}

function getWindowsDesktopDir() {
  if (process.platform === 'win32') {
    const res = spawnSync(
      'powershell.exe',
      ['-NoProfile', '-Command', "[Environment]::GetFolderPath('Desktop')"],
      { encoding: 'utf8', windowsHide: true, timeout: 4000 }
    );
    const resolved = (res.stdout || '').trim();
    if (res.status === 0 && resolved && fs.existsSync(resolved)) {
      return resolved;
    }
  }
  return path.join(os.homedir(), 'Desktop');
}

function getDedicatedShortcutPath() {
  if (process.platform === 'win32') {
    return path.join(getWindowsDesktopDir(), SHORTCUT_NAME_WIN);
  }
  return path.join(os.homedir(), '.local', 'bin', LAUNCHER_NAME_POSIX);
}

function findAntigravityExecutable(explicitPath = '') {
  if (explicitPath) {
    const resolved = path.resolve(explicitPath);
    return fs.existsSync(resolved) ? resolved : null;
  }

  const home = os.homedir();
  const candidates = [];
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    const progFiles = process.env.ProgramFiles || 'C:\\Program Files';
    const progFiles86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    candidates.push(
      path.join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'),
      path.join(localAppData, 'Antigravity', 'Antigravity.exe'),
      path.join(progFiles, 'Antigravity', 'Antigravity.exe'),
      path.join(progFiles86, 'Antigravity', 'Antigravity.exe')
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Antigravity.app',
      path.join(home, 'Applications', 'Antigravity.app')
    );
  } else {
    candidates.push(
      '/usr/bin/antigravity',
      '/usr/local/bin/antigravity',
      '/opt/Antigravity/antigravity',
      path.join(home, '.local', 'bin', 'antigravity')
    );
  }

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function getLatestMtimeMs(targetPath) {
  if (!fs.existsSync(targetPath)) return 0;
  let newest = 0;
  const walk = (p) => {
    let stat;
    try {
      stat = fs.statSync(p);
    } catch {
      return;
    }
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(p)) {
        walk(path.join(p, entry));
      }
    } else if (stat.isFile()) {
      if (stat.mtimeMs > newest) newest = stat.mtimeMs;
    }
  };
  walk(targetPath);
  return newest;
}

function checkDistFreshness(baseDir) {
  const distDir = path.join(baseDir, 'dist');
  if (!fs.existsSync(distDir)) {
    return { present: false, fresh: false, files: [], distDir, reason: 'dist-missing' };
  }

  let files = [];
  try {
    files = fs.readdirSync(distDir).filter((f) => !f.startsWith('.'));
  } catch {
    files = [];
  }

  if (files.length === 0) {
    return { present: false, fresh: false, files: [], distDir, reason: 'dist-empty' };
  }

  const distMtime = getLatestMtimeMs(distDir);
  const sourceDirs = [
    path.join(baseDir, 'src', 'shared'),
    path.join(baseDir, 'src', 'styles'),
    path.join(baseDir, 'src', 'runtime'),
  ];
  let sourceMtime = 0;
  for (const sd of sourceDirs) {
    const m = getLatestMtimeMs(sd);
    if (m > sourceMtime) sourceMtime = m;
  }

  const fresh = sourceMtime === 0 || distMtime + 1000 >= sourceMtime;
  return {
    present: true,
    fresh,
    files,
    distDir,
    distMtime: distMtime ? new Date(distMtime).toISOString() : null,
    sourceMtime: sourceMtime ? new Date(sourceMtime).toISOString() : null,
    reason: fresh ? 'fresh' : 'stale',
  };
}

function inspectInstalledPlugin() {
  const dir = getInstalledPluginDir();
  if (!fs.existsSync(dir)) {
    return { installed: false, dir, version: null, sidecarPresent: false, dist: checkDistFreshness(dir) };
  }
  let version = null;
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8'));
    version = manifest.version || null;
  } catch {
    version = null;
  }
  const sidecarPresent =
    fs.existsSync(path.join(dir, 'sidecars', 'gradient_studio', 'sidecar.json')) &&
    fs.existsSync(path.join(dir, 'sidecars', 'gradient_studio', 'main.mjs'));

  return {
    installed: true,
    dir,
    version,
    sidecarPresent,
    dist: checkDistFreshness(dir),
  };
}

function detectAgyStudioOnDisk() {
  const pluginsRoot = getPluginsRootDir();
  const matches = [];
  if (!fs.existsSync(pluginsRoot)) return { detected: false, plugins: matches };

  try {
    for (const entry of fs.readdirSync(pluginsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (entry.name === PLUGIN_NAME) continue;
      const lower = entry.name.toLowerCase();
      const pluginDir = path.join(pluginsRoot, entry.name);
      let displayName = '';
      try {
        const meta = JSON.parse(fs.readFileSync(path.join(pluginDir, 'plugin.json'), 'utf8'));
        displayName = String(meta.displayName || meta.name || '');
      } catch {
        displayName = '';
      }
      if (
        lower.includes('agy-studio') ||
        lower.includes('maga-appearance') ||
        /agy\s*studio/i.test(displayName)
      ) {
        matches.push({ name: entry.name, displayName, path: pluginDir });
      }
    }
  } catch {
    // Ignore read errors.
  }

  return { detected: matches.length > 0, plugins: matches };
}

/* -------------------------------------------------------------------------- */
/* Loopback DevToolsActivePort & CDP Reachability                             */
/* -------------------------------------------------------------------------- */

function getDevToolsPortFileCandidates() {
  const candidates = [];
  if (process.env.AGY_GRADIENT_DEVTOOLS_PORT_FILE) {
    candidates.push(path.resolve(process.env.AGY_GRADIENT_DEVTOOLS_PORT_FILE));
  }
  if (process.env.ANTIGRAVITY_USER_DATA_DIR) {
    candidates.push(path.join(path.resolve(process.env.ANTIGRAVITY_USER_DATA_DIR), 'DevToolsActivePort'));
  }
  const home = os.homedir();
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    candidates.push(path.join(appData, 'Antigravity', 'DevToolsActivePort'));
    candidates.push(path.join(localAppData, 'Antigravity', 'DevToolsActivePort'));
  } else if (process.platform === 'darwin') {
    candidates.push(path.join(home, 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort'));
  } else {
    const xdg = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
    candidates.push(path.join(xdg, 'Antigravity', 'DevToolsActivePort'));
  }
  return [...new Set(candidates)];
}

function readDevToolsActivePort() {
  const checkedPaths = getDevToolsPortFileCandidates();
  for (const filePath of checkedPaths) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const lines = fs.readFileSync(filePath, 'utf8').trim().split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      const port = Number.parseInt(lines[0] || '', 10);
      if (Number.isInteger(port) && port >= 1 && port <= 65535) {
        return { found: true, filePath, port, browserPath: lines[1] || '', checkedPaths };
      }
    } catch {
      // Keep scanning.
    }
  }
  return { found: false, filePath: null, port: null, browserPath: '', checkedPaths };
}

function httpGetLoopbackJson(port, urlPath, timeoutMs = 1600) {
  return new Promise((resolve, reject) => {
    const req = http.get(
      { host: '127.0.0.1', port, path: urlPath, timeout: timeoutMs },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          if ((res.statusCode || 0) < 200 || (res.statusCode || 0) >= 300) {
            reject(new Error(`HTTP ${res.statusCode || 0}`));
            return;
          }
          try {
            resolve(JSON.parse(text));
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

function buildMaskedWsFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let headerLen = 2;
  if (len >= 126 && len < 65536) headerLen = 4;
  else if (len >= 65536) headerLen = 10;
  const mask = crypto.randomBytes(4);
  const frame = Buffer.allocUnsafe(headerLen + 4 + len);
  frame[0] = 0x80 | (opcode & 0x0f);
  if (len < 126) frame[1] = 0x80 | len;
  else if (len < 65536) {
    frame[1] = 0x80 | 126;
    frame.writeUInt16BE(len, 2);
  } else {
    frame[1] = 0x80 | 127;
    frame.writeBigUInt64BE(BigInt(len), 2);
  }
  mask.copy(frame, headerLen);
  for (let i = 0; i < len; i += 1) frame[headerLen + 4 + i] = payloadBuf[i] ^ mask[i & 3];
  return frame;
}

function cdpEvalLoopback(wsUrl, expression, timeoutMs = 1800) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(wsUrl);
    } catch {
      reject(new Error('Invalid wsUrl'));
      return;
    }
    if (parsed.protocol !== 'ws:' || !LOOPBACK_HOSTS.has(parsed.hostname)) {
      reject(new Error('Non-loopback wsUrl rejected'));
      return;
    }
    const port = Number.parseInt(parsed.port, 10);
    const wsPath = `${parsed.pathname || '/'}${parsed.search || ''}`;
    const secKey = crypto.randomBytes(16).toString('base64');
    const expectedAccept = crypto.createHash('sha1').update(secKey + WS_MAGIC_GUID).digest('base64');

    const socket = net.createConnection({ host: '127.0.0.1', port });
    let settled = false;
    let upgraded = false;
    let buf = Buffer.alloc(0);
    let frags = [];

    const done = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.destroy(); } catch {}
      if (err) reject(err);
      else resolve(val);
    };

    const timer = setTimeout(() => done(new Error('CDP timeout')), timeoutMs);
    socket.on('error', (e) => done(e));
    socket.on('close', () => { if (!settled) done(new Error('CDP closed')); });

    socket.on('connect', () => {
      socket.write([
        `GET ${wsPath} HTTP/1.1`,
        `Host: 127.0.0.1:${port}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Key: ${secKey}`,
        'Sec-WebSocket-Version: 13',
        '',
        '',
      ].join('\r\n'));
    });

    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!upgraded) {
        const idx = buf.indexOf('\r\n\r\n');
        if (idx === -1) return;
        const head = buf.subarray(0, idx).toString('latin1').split('\r\n');
        buf = buf.subarray(idx + 4);
        const acceptLine = head.find((l) => /^sec-websocket-accept:/i.test(l));
        const acceptVal = acceptLine ? acceptLine.split(':').slice(1).join(':').trim() : '';
        if (!/^HTTP\/1\.1 101\b/i.test(head[0] || '') || acceptVal !== expectedAccept) {
          done(new Error('CDP handshake failed'));
          return;
        }
        upgraded = true;
        const req = JSON.stringify({
          id: 1,
          method: 'Runtime.evaluate',
          params: { expression, returnByValue: true, awaitPromise: false },
        });
        socket.write(buildMaskedWsFrame(0x1, Buffer.from(req, 'utf8')));
      }

      while (buf.length >= 2) {
        const fin = (buf[0] & 0x80) !== 0;
        const op = buf[0] & 0x0f;
        const masked = (buf[1] & 0x80) !== 0;
        let len = buf[1] & 0x7f;
        let off = 2;
        if (len === 126) {
          if (buf.length < off + 2) return;
          len = buf.readUInt16BE(off);
          off += 2;
        } else if (len === 127) {
          if (buf.length < off + 8) return;
          len = Number(buf.readBigUInt64BE(off));
          off += 8;
        }
        let maskKey = null;
        if (masked) {
          if (buf.length < off + 4) return;
          maskKey = buf.subarray(off, off + 4);
          off += 4;
        }
        if (buf.length < off + len) return;
        const payload = Buffer.from(buf.subarray(off, off + len));
        buf = buf.subarray(off + len);
        if (maskKey) for (let i = 0; i < payload.length; i += 1) payload[i] ^= maskKey[i & 3];
        if (op === 0x8) { done(new Error('CDP close')); return; }
        if (op === 0x9) { socket.write(buildMaskedWsFrame(0x0a, payload)); continue; }
        if (op === 0x1 || op === 0x0) {
          frags.push(payload);
          if (fin) {
            const text = Buffer.concat(frags).toString('utf8');
            frags = [];
            try {
              const msg = JSON.parse(text);
              if (msg.id === 1) {
                done(null, msg.result && msg.result.result ? msg.result.result.value : null);
                return;
              }
            } catch {
              // Ignore malformed message.
            }
          }
        }
      }
    });
  });
}

async function probeLiveCdp() {
  const portInfo = readDevToolsActivePort();
  if (!portInfo.found) {
    return {
      portFilePresent: false,
      portFile: null,
      checkedPaths: portInfo.checkedPaths,
      port: null,
      reachable: false,
      browser: null,
      pageTargetCount: 0,
      agyStudioLiveDetected: false,
      agyGradientLiveActive: false,
      error: null,
    };
  }

  try {
    const version = await httpGetLoopbackJson(portInfo.port, '/json/version');
    const targets = await httpGetLoopbackJson(portInfo.port, '/json/list');
    const pages = Array.isArray(targets)
      ? targets.filter(
          (t) =>
            t &&
            (t.type === 'page' || t.type === 'webview') &&
            t.webSocketDebuggerUrl &&
            !String(t.url || '').startsWith('devtools://')
        )
      : [];

    const markerExpr = `(() => {
      const html = document.documentElement;
      return {
        studio: Boolean(
          typeof window[${JSON.stringify(AGY_STUDIO_MARKERS.GLOBAL_RPC)}] === 'function' ||
          document.getElementById(${JSON.stringify(AGY_STUDIO_MARKERS.BG_ID)}) ||
          document.getElementById(${JSON.stringify(AGY_STUDIO_MARKERS.SETTINGS_ID)}) ||
          (html && html.hasAttribute(${JSON.stringify(AGY_STUDIO_MARKERS.HTML_WALLPAPER_ATTR)}))
        ),
        gradient: Boolean(
          window[${JSON.stringify(GLOBAL_API_KEY)}] ||
          document.getElementById(${JSON.stringify(DOM_IDS.STYLE)}) ||
          (html && html.getAttribute(${JSON.stringify(HTML_ATTRS.ACTIVE)}) === '1')
        )
      };
    })()`;

    let agyStudioLiveDetected = false;
    let agyGradientLiveActive = false;
    for (const p of pages) {
      try {
        const res = await cdpEvalLoopback(p.webSocketDebuggerUrl, markerExpr);
        if (res && res.studio) agyStudioLiveDetected = true;
        if (res && res.gradient) agyGradientLiveActive = true;
      } catch {
        // Target may be transitioning or sandboxed.
      }
    }

    return {
      portFilePresent: true,
      portFile: portInfo.filePath,
      checkedPaths: portInfo.checkedPaths,
      port: portInfo.port,
      reachable: true,
      browser: version && version.Browser ? version.Browser : null,
      pageTargetCount: pages.length,
      agyStudioLiveDetected,
      agyGradientLiveActive,
      error: null,
    };
  } catch (err) {
    return {
      portFilePresent: true,
      portFile: portInfo.filePath,
      checkedPaths: portInfo.checkedPaths,
      port: portInfo.port,
      reachable: false,
      browser: null,
      pageTargetCount: 0,
      agyStudioLiveDetected: false,
      agyGradientLiveActive: false,
      error: err.message,
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Commands                                                                   */
/* -------------------------------------------------------------------------- */

async function collectDiagnostics() {
  const nodeMajor = Number.parseInt(process.versions.node.split('.')[0], 10);
  const plugin = inspectInstalledPlugin();
  const repoDist = checkDistFreshness(PKG_ROOT);
  const cdp = await probeLiveCdp();
  const studioDisk = detectAgyStudioOnDisk();
  const shortcutPath = getDedicatedShortcutPath();
  const shortcutExists = fs.existsSync(shortcutPath);
  const antigravityExe = findAntigravityExecutable();
  const sidecarDataExisting = getSidecarDataDirs().filter((d) => fs.existsSync(d));

  return {
    name: PLUGIN_NAME,
    displayName: PLUGIN_DISPLAY_NAME,
    version: PLUGIN_VERSION,
    platform: process.platform,
    node: {
      version: process.versions.node,
      supported: nodeMajor >= 20,
    },
    plugin,
    repoDist,
    cdp,
    agyStudio: {
      detected: studioDisk.detected || cdp.agyStudioLiveDetected,
      onDisk: studioDisk.detected,
      liveWindow: cdp.agyStudioLiveDetected,
      plugins: studioDisk.plugins,
    },
    shortcut: {
      path: shortcutPath,
      exists: shortcutExists,
    },
    antigravityExecutable: antigravityExe,
    sidecarDataDirs: sidecarDataExisting,
  };
}

async function cmdStatus(opts) {
  const info = await collectDiagnostics();
  if (opts.json) {
    console.log(JSON.stringify(info, null, 2));
    return 0;
  }

  console.log(`${PLUGIN_DISPLAY_NAME} v${PLUGIN_VERSION} — Status`);
  console.log('----------------------------------------------');
  console.log(
    `Plugin Install : ${info.plugin.installed ? `INSTALLED (${info.plugin.dir})` : `NOT INSTALLED (${info.plugin.dir})`}`
  );
  console.log(
    `Dist Bundle    : repo=${info.repoDist.reason}, installed=${info.plugin.installed ? info.plugin.dist.reason : 'n/a'}`
  );
  if (info.cdp.reachable) {
    console.log(
      `CDP Loopback   : CONNECTED (127.0.0.1:${info.cdp.port}, ${info.cdp.pageTargetCount} page(s), active=${info.cdp.agyGradientLiveActive ? 'yes' : 'no'})`
    );
  } else if (info.cdp.portFilePresent) {
    console.log(
      `CDP Loopback   : STALE PORT FILE (port ${info.cdp.port} unreachable: ${info.cdp.error})`
    );
  } else {
    console.log('CDP Loopback   : NOT RUNNING (DevToolsActivePort not found)');
  }
  console.log(
    `AGY Studio     : ${info.agyStudio.detected ? `DETECTED (disk=${info.agyStudio.onDisk}, live=${info.agyStudio.liveWindow})` : 'Not detected'}`
  );
  console.log(
    `Shortcut       : ${info.shortcut.exists ? `PRESENT (${info.shortcut.path})` : 'Not created'}`
  );
  return 0;
}

async function cmdDoctor(opts) {
  const info = await collectDiagnostics();
  const checks = [];

  checks.push({
    id: 'node-version',
    level: info.node.supported ? 'pass' : 'fail',
    message: `Node.js v${info.node.version} (${info.node.supported ? '>= 20' : 'requires >= 20'})`,
  });

  checks.push({
    id: 'plugin-install',
    level: info.plugin.installed && info.plugin.sidecarPresent ? 'pass' : 'warn',
    message: info.plugin.installed
      ? `Installed at ${info.plugin.dir} (sidecar=${info.plugin.sidecarPresent ? 'ok' : 'missing'})`
      : `Plugin not installed at ${info.plugin.dir}`,
    fix: info.plugin.installed ? null : 'Run: agy-gradient install',
  });

  const activeDist = info.plugin.installed ? info.plugin.dist : info.repoDist;
  checks.push({
    id: 'dist-freshness',
    level: activeDist.present && activeDist.fresh ? 'pass' : 'warn',
    message: `dist/ bundle is ${activeDist.reason} (${activeDist.distDir})`,
    fix: activeDist.present && activeDist.fresh ? null : 'Run: npm run build (or agy-gradient install)',
  });

  checks.push({
    id: 'antigravity-exe',
    level: info.antigravityExecutable ? 'pass' : 'warn',
    message: info.antigravityExecutable
      ? `Antigravity found at ${info.antigravityExecutable}`
      : 'Antigravity executable not found in default locations',
    fix: info.antigravityExecutable ? null : 'Pass --exe "<path>" to agy-gradient shortcut',
  });

  checks.push({
    id: 'shortcut',
    level: info.shortcut.exists ? 'pass' : 'warn',
    message: info.shortcut.exists
      ? `Dedicated shortcut ready at ${info.shortcut.path}`
      : `Dedicated launcher not created (${info.shortcut.path})`,
    fix: info.shortcut.exists ? null : 'Run: agy-gradient shortcut',
  });

  checks.push({
    id: 'cdp-loopback',
    level: info.cdp.reachable ? 'pass' : 'warn',
    message: info.cdp.reachable
      ? `Loopback CDP reachable on 127.0.0.1:${info.cdp.port} (${info.cdp.pageTargetCount} page target(s))`
      : info.cdp.portFilePresent
        ? `DevToolsActivePort exists (${info.cdp.port}) but loopback CDP is unreachable`
        : 'DevToolsActivePort not found (Antigravity not launched with --remote-debugging-port=0)',
    fix: info.cdp.reachable ? null : 'Launch Antigravity via the dedicated AGY Gradient shortcut (--remote-debugging-port=0)',
  });

  checks.push({
    id: 'agy-studio',
    level: 'pass',
    message: info.agyStudio.detected
      ? 'AGY Studio detected — AGY Gradient auto-yield coexistence is supported'
      : 'No conflicting AGY Studio installation detected',
  });

  const hasFail = checks.some((c) => c.level === 'fail');
  const hasWarn = checks.some((c) => c.level === 'warn');

  const payload = { ok: !hasFail, healthy: !hasFail && !hasWarn, checks, diagnostics: info };
  if (opts.json) {
    console.log(JSON.stringify(payload, null, 2));
    return hasFail ? 1 : 0;
  }

  console.log(`${PLUGIN_DISPLAY_NAME} v${PLUGIN_VERSION} — Doctor`);
  console.log('----------------------------------------------');
  for (const c of checks) {
    const badge = c.level === 'pass' ? '[PASS]' : c.level === 'warn' ? '[WARN]' : '[FAIL]';
    console.log(`${badge} ${c.message}`);
    if (c.fix) console.log(`       -> ${c.fix}`);
  }
  return hasFail ? 1 : 0;
}

function cmdShortcut(opts) {
  if (process.platform === 'win32') {
    const exe = findAntigravityExecutable(opts.exe);
    const shortcutPath = getDedicatedShortcutPath();
    if (!exe) {
      const result = {
        ok: false,
        platform: 'win32',
        shortcutPath,
        error: 'Antigravity.exe not found in default locations. Pass --exe "<path-to-Antigravity.exe>".',
      };
      if (opts.json) console.log(JSON.stringify(result, null, 2));
      else console.error(`Error: ${result.error}`);
      return 1;
    }

    if (opts.print) {
      const cmd = `"${exe}" --remote-debugging-port=0`;
      if (opts.json) console.log(JSON.stringify({ ok: true, platform: 'win32', command: cmd, shortcutPath }, null, 2));
      else console.log(cmd);
      return 0;
    }

    const psScript = [
      '$ErrorActionPreference = "Stop"',
      '$shell = New-Object -ComObject WScript.Shell',
      '$sc = $shell.CreateShortcut($env:AGY_SHORTCUT_PATH)',
      '$sc.TargetPath = $env:AGY_TARGET_EXE',
      '$sc.Arguments = "--remote-debugging-port=0"',
      '$sc.WorkingDirectory = $env:AGY_WORK_DIR',
      '$sc.IconLocation = "$env:AGY_TARGET_EXE,0"',
      '$sc.Description = "Launch Google Antigravity with local loopback port for AGY Gradient"',
      '$sc.Save()',
    ].join('; ');

    const res = spawnSync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      {
        encoding: 'utf8',
        windowsHide: true,
        env: {
          ...process.env,
          AGY_SHORTCUT_PATH: shortcutPath,
          AGY_TARGET_EXE: exe,
          AGY_WORK_DIR: path.dirname(exe),
        },
      }
    );

    if (res.status !== 0) {
      const errMsg = (res.stderr || res.stdout || 'Failed to create shortcut').trim();
      if (opts.json) console.log(JSON.stringify({ ok: false, error: errMsg }, null, 2));
      else console.error(`Error: ${errMsg}`);
      return 1;
    }

    const out = {
      ok: true,
      platform: 'win32',
      shortcutPath,
      target: exe,
      arguments: '--remote-debugging-port=0',
    };
    if (opts.json) console.log(JSON.stringify(out, null, 2));
    else {
      console.log(`Created dedicated shortcut: ${shortcutPath}`);
      console.log(`Target    : ${exe}`);
      console.log('Arguments : --remote-debugging-port=0');
      console.log('Note      : Your official Antigravity shortcut was not modified.');
    }
    return 0;
  }

  // macOS / Linux launcher wrapper
  const launcherPath = getDedicatedShortcutPath();
  const isMac = process.platform === 'darwin';
  const scriptBody = isMac
    ? [
        '#!/usr/bin/env bash',
        'set -euo pipefail',
        'exec open -a "Antigravity" --args --remote-debugging-port=0 "$@"',
        '',
      ].join('\n')
    : [
        '#!/usr/bin/env bash',
        'set -euo pipefail',
        'BIN=""',
        'for cand in "$(command -v antigravity 2>/dev/null || true)" /usr/bin/antigravity /usr/local/bin/antigravity /opt/Antigravity/antigravity; do',
        '  if [ -n "$cand" ] && [ -x "$cand" ]; then BIN="$cand"; break; fi',
        'done',
        'if [ -z "$BIN" ]; then',
        '  echo "Antigravity binary not found. Launch manually with: antigravity --remote-debugging-port=0" >&2',
        '  exit 1',
        'fi',
        'exec "$BIN" --remote-debugging-port=0 "$@"',
        '',
      ].join('\n');

  if (opts.print) {
    if (opts.json) {
      console.log(JSON.stringify({ ok: true, platform: process.platform, launcherPath, script: scriptBody }, null, 2));
    } else {
      process.stdout.write(scriptBody);
    }
    return 0;
  }

  fs.mkdirSync(path.dirname(launcherPath), { recursive: true });
  fs.writeFileSync(launcherPath, scriptBody, { mode: 0o755 });
  try {
    fs.chmodSync(launcherPath, 0o755);
  } catch {
    // Ignore chmod error on non-POSIX FS.
  }

  const out = { ok: true, platform: process.platform, launcherPath, arguments: '--remote-debugging-port=0' };
  if (opts.json) console.log(JSON.stringify(out, null, 2));
  else {
    console.log(`Created dedicated launcher: ${launcherPath}`);
    console.log('Launch with: ~/.local/bin/agy-gradient-launch');
  }
  return 0;
}

function runPlatformScript(scriptBaseName, extraArgs, opts) {
  const isWin = process.platform === 'win32';
  const scriptPath = path.join(PKG_ROOT, 'scripts', `${scriptBaseName}.${isWin ? 'ps1' : 'sh'}`);
  if (!fs.existsSync(scriptPath)) {
    return null;
  }

  const cmd = isWin ? 'powershell.exe' : 'bash';
  const args = isWin
    ? ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, ...extraArgs]
    : [scriptPath, ...extraArgs];

  const res = spawnSync(cmd, args, {
    encoding: 'utf8',
    stdio: opts.json ? 'pipe' : 'inherit',
  });

  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          ok: res.status === 0,
          command: scriptBaseName,
          scriptPath,
          exitCode: res.status,
          stdout: (res.stdout || '').trim(),
          stderr: (res.stderr || '').trim(),
        },
        null,
        2
      )
    );
  }
  return res.status === 0 ? 0 : 1;
}

function cmdInstall(opts) {
  const isWin = process.platform === 'win32';
  const extra = [];
  if (opts.noShortcut) extra.push(isWin ? '-NoShortcut' : '--no-shortcut');
  if (opts.exe) {
    extra.push(isWin ? '-AntigravityExe' : '--app', opts.exe);
  }

  const rc = runPlatformScript('install', extra, opts);
  if (rc !== null) return rc;

  const msg = 'Install script not found in this directory. Run install from the AGY Gradient source repository.';
  if (opts.json) console.log(JSON.stringify({ ok: false, error: msg }, null, 2));
  else console.error(`Error: ${msg}`);
  return 1;
}

function cmdUninstall(opts) {
  const isWin = process.platform === 'win32';
  const extra = [];
  if (opts.purgeData) extra.push(isWin ? '-PurgeData' : '--purge-data');

  const rc = runPlatformScript('uninstall', extra, opts);
  if (rc !== null) return rc;

  // Fallback native uninstall when invoked from an installed copy without scripts/
  const removed = [];
  const pluginDir = getInstalledPluginDir();
  if (fs.existsSync(pluginDir)) {
    fs.rmSync(pluginDir, { recursive: true, force: true });
    removed.push(pluginDir);
  }
  const shortcutPath = getDedicatedShortcutPath();
  if (fs.existsSync(shortcutPath)) {
    fs.rmSync(shortcutPath, { force: true });
    removed.push(shortcutPath);
  }
  if (opts.purgeData) {
    for (const dataDir of getSidecarDataDirs()) {
      if (fs.existsSync(dataDir)) {
        fs.rmSync(dataDir, { recursive: true, force: true });
        removed.push(dataDir);
      }
    }
  }

  if (opts.json) {
    console.log(JSON.stringify({ ok: true, command: 'uninstall', removed }, null, 2));
  } else {
    console.log(`${PLUGIN_DISPLAY_NAME} uninstalled.`);
    if (removed.length) {
      for (const p of removed) console.log(`  Removed: ${p}`);
    } else {
      console.log('  Nothing to remove.');
    }
  }
  return 0;
}

function printHelp() {
  console.log(`${PLUGIN_DISPLAY_NAME} v${PLUGIN_VERSION} — CLI`);
  console.log('');
  console.log('Usage:');
  console.log('  agy-gradient <command> [options]');
  console.log('');
  console.log('Commands:');
  console.log('  status        Check plugin install, dist/ freshness, loopback CDP, and AGY Studio');
  console.log('  doctor        Run full diagnostics with actionable recommendations');
  console.log('  shortcut      Create dedicated launcher with ONLY --remote-debugging-port=0');
  console.log('  install       Build and install plugin into ~/.gemini/config/plugins/agy-gradient');
  console.log('  uninstall     Remove installed plugin and dedicated launcher');
  console.log('');
  console.log('Options:');
  console.log('  --json        Output machine-readable JSON');
  console.log('  --no-shortcut Skip creating dedicated shortcut during install');
  console.log('  --purge-data  Also remove sidecar_data/agy-gradient during uninstall');
  console.log('  --exe <path>  Explicit path to Antigravity executable for shortcut/install');
  console.log('  --print       Print launcher command/script without writing files');
  console.log('  -v, --version Print version');
  console.log('  -h, --help    Show this help message');
}

function parseCliArgs(argv) {
  const opts = {
    command: '',
    json: false,
    noShortcut: false,
    purgeData: false,
    print: false,
    exe: '',
    help: false,
    version: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') opts.json = true;
    else if (a === '--no-shortcut') opts.noShortcut = true;
    else if (a === '--purge-data') opts.purgeData = true;
    else if (a === '--print') opts.print = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--version' || a === '-v') opts.version = true;
    else if (a === '--exe' && argv[i + 1]) {
      opts.exe = argv[i + 1];
      i += 1;
    } else if (!a.startsWith('-') && !opts.command) {
      opts.command = a;
    }
  }
  return opts;
}

function isDirectEntrypoint() {
  if (!process.argv[1]) return false;
  try {
    const selfPath = fs.realpathSync.native(fileURLToPath(import.meta.url));
    const argPath = fs.realpathSync.native(path.resolve(process.argv[1]));
    return process.platform === 'win32'
      ? selfPath.toLowerCase() === argPath.toLowerCase()
      : selfPath === argPath;
  } catch {
    return false;
  }
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.version) {
    console.log(PLUGIN_VERSION);
    process.exit(0);
  }
  if (opts.help || !opts.command) {
    printHelp();
    process.exit(0);
  }

  let code = 0;
  switch (opts.command) {
    case 'status':
      code = await cmdStatus(opts);
      break;
    case 'doctor':
      code = await cmdDoctor(opts);
      break;
    case 'shortcut':
      code = cmdShortcut(opts);
      break;
    case 'install':
      code = cmdInstall(opts);
      break;
    case 'uninstall':
      code = cmdUninstall(opts);
      break;
    default:
      console.error(`Unknown command: ${opts.command}`);
      printHelp();
      code = 1;
      break;
  }
  process.exit(code);
}

if (isDirectEntrypoint()) {
  main().catch((err) => {
    console.error(err && err.stack ? err.stack : String(err));
    process.exit(1);
  });
}
