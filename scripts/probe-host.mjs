#!/usr/bin/env node
/**
 * Read-only live DOM selector health probe for Google Antigravity Desktop.
 * Connects strictly to loopback DevToolsActivePort via CDP and checks key native selectors
 * without mutating the host DOM, config, or app.asar.
 */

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
} from '../src/shared/constants.mjs';

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export const PROBE_SELECTORS = Object.freeze([
  { key: '#antigravity.agentSidePanelInputBox', kind: 'exact-id', id: 'antigravity.agentSidePanelInputBox' },
  { key: '.agy-composer-footer', kind: 'class', className: 'agy-composer-footer' },
  { key: 'add-context-button', kind: 'token', token: 'add-context-button' },
  { key: 'model-selector-trigger', kind: 'token', token: 'model-selector-trigger' },
  { key: 'permissions-selector-trigger', kind: 'token', token: 'permissions-selector-trigger' },
  { key: 'context-usage-indicator', kind: 'token', token: 'context-usage-indicator' },
  { key: 'overview-panel', kind: 'token', token: 'overview-panel', viewScoped: true },
  { key: 'overview-panel-host-gutter', kind: 'token', token: 'overview-panel-host-gutter', viewScoped: true },
  { key: 'overview-panel-host-sibling', kind: 'token', token: 'overview-panel-host-sibling', viewScoped: true },
  { key: 'overview-panel-host-overlay', kind: 'token', token: 'overview-panel-host-overlay', viewScoped: true },
  { key: 'conversation-list-sidebar', kind: 'token', token: 'conversation-list-sidebar' },
  { key: 'sidebar-navigation-items', kind: 'token', token: 'sidebar-navigation-items' },
  { key: 'automations-button', kind: 'token', token: 'automations-button' },
  { key: 'plugins-button', kind: 'token', token: 'plugins-button' },
  { key: 'settings-button', kind: 'token', token: 'settings-button' },
  { key: '[data-main-content-header]', kind: 'attr', attr: 'data-main-content-header' },
  { key: '[data-main-content-body]', kind: 'attr', attr: 'data-main-content-body' },
  { key: 'sidecars-view', kind: 'token', token: 'sidecars-view', viewScoped: true },
  { key: 'plugins-tabs', kind: 'token', token: 'plugins-tabs', viewScoped: true },
  { key: 'customization-card', kind: 'token', token: 'customization-card', viewScoped: true },
]);

export function getCandidateDevToolsPortFiles(customFile = '') {
  const candidates = [];
  if (customFile) candidates.push(path.resolve(customFile));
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
    const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
    candidates.push(path.join(xdgConfig, 'Antigravity', 'DevToolsActivePort'));
  }

  return [...new Set(candidates)];
}

export function discoverDevToolsActivePort(customFile = '') {
  const candidates = getCandidateDevToolsPortFiles(customFile);
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const raw = fs.readFileSync(filePath, 'utf8').trim();
      const lines = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      const port = Number.parseInt(lines[0] || '', 10);
      if (Number.isInteger(port) && port >= 1 && port <= 65535) {
        return {
          found: true,
          filePath,
          port,
          browserPath: lines[1] || '',
          checkedPaths: candidates,
        };
      }
    } catch {
      // Continue scanning other standard locations.
    }
  }
  return {
    found: false,
    filePath: null,
    port: null,
    browserPath: '',
    checkedPaths: candidates,
  };
}

function httpGetJson(port, urlPath, timeoutMs = 1800) {
  return new Promise((resolve, reject) => {
    const req = http.get(
      {
        host: '127.0.0.1',
        port,
        path: urlPath,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          if ((res.statusCode || 0) < 200 || (res.statusCode || 0) >= 300) {
            reject(new Error(`HTTP ${res.statusCode || 0} on ${urlPath}`));
            return;
          }
          try {
            resolve(JSON.parse(text));
          } catch (err) {
            reject(new Error(`Invalid JSON on ${urlPath}: ${err.message}`));
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error(`HTTP timeout on ${urlPath}`)));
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

  if (len < 126) {
    frame[1] = 0x80 | len;
  } else if (len < 65536) {
    frame[1] = 0x80 | 126;
    frame.writeUInt16BE(len, 2);
  } else {
    frame[1] = 0x80 | 127;
    frame.writeBigUInt64BE(BigInt(len), 2);
  }

  mask.copy(frame, headerLen);
  const dataStart = headerLen + 4;
  for (let i = 0; i < len; i += 1) {
    frame[dataStart + i] = payloadBuf[i] ^ mask[i & 3];
  }
  return frame;
}

function cdpEvaluateLoopback(wsUrl, expression, timeoutMs = 2500) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(wsUrl);
    } catch {
      reject(new Error('Invalid WebSocket URL'));
      return;
    }

    if (parsed.protocol !== 'ws:' || !LOOPBACK_HOSTS.has(parsed.hostname)) {
      reject(new Error(`Refusing non-loopback CDP endpoint: ${parsed.hostname}`));
      return;
    }

    const port = Number.parseInt(parsed.port, 10);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      reject(new Error('Invalid loopback CDP port'));
      return;
    }

    const wsPath = `${parsed.pathname || '/'}${parsed.search || ''}`;
    const secKey = crypto.randomBytes(16).toString('base64');
    const expectedAccept = crypto
      .createHash('sha1')
      .update(secKey + WS_MAGIC_GUID)
      .digest('base64');

    const socket = net.createConnection({ host: '127.0.0.1', port });
    let settled = false;
    let upgraded = false;
    let recvBuf = Buffer.alloc(0);
    let fragChunks = [];

    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.destroy();
      } catch {
        // Ignore close errors.
      }
      if (err) reject(err);
      else resolve(value);
    };

    const timer = setTimeout(() => {
      finish(new Error('CDP evaluation timed out'));
    }, timeoutMs);

    socket.on('error', (err) => finish(err));
    socket.on('close', () => {
      if (!settled) finish(new Error('CDP socket closed before response'));
    });

    socket.on('connect', () => {
      const handshake = [
        `GET ${wsPath} HTTP/1.1`,
        `Host: 127.0.0.1:${port}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Key: ${secKey}`,
        'Sec-WebSocket-Version: 13',
        '',
        '',
      ].join('\r\n');
      socket.write(handshake);
    });

    const handleTextMessage = (text) => {
      let msg;
      try {
        msg = JSON.parse(text);
      } catch {
        return;
      }
      if (msg.id !== 1) return;
      if (msg.error) {
        finish(new Error(msg.error.message || 'CDP error'));
        return;
      }
      if (msg.result && msg.result.exceptionDetails) {
        finish(new Error(msg.result.exceptionDetails.text || 'Evaluation exception'));
        return;
      }
      finish(null, msg.result && msg.result.result ? msg.result.result.value : null);
    };

    const drainFrames = () => {
      while (recvBuf.length >= 2) {
        const b0 = recvBuf[0];
        const b1 = recvBuf[1];
        const fin = (b0 & 0x80) !== 0;
        const opcode = b0 & 0x0f;
        const masked = (b1 & 0x80) !== 0;
        let payloadLen = b1 & 0x7f;
        let offset = 2;

        if (payloadLen === 126) {
          if (recvBuf.length < offset + 2) return;
          payloadLen = recvBuf.readUInt16BE(offset);
          offset += 2;
        } else if (payloadLen === 127) {
          if (recvBuf.length < offset + 8) return;
          payloadLen = Number(recvBuf.readBigUInt64BE(offset));
          offset += 8;
        }

        let maskKey = null;
        if (masked) {
          if (recvBuf.length < offset + 4) return;
          maskKey = recvBuf.subarray(offset, offset + 4);
          offset += 4;
        }

        if (recvBuf.length < offset + payloadLen) return;
        const payload = Buffer.from(recvBuf.subarray(offset, offset + payloadLen));
        recvBuf = recvBuf.subarray(offset + payloadLen);

        if (maskKey) {
          for (let i = 0; i < payload.length; i += 1) {
            payload[i] ^= maskKey[i & 3];
          }
        }

        if (opcode === 0x8) {
          finish(new Error('CDP peer closed WebSocket'));
          return;
        }
        if (opcode === 0x9) {
          socket.write(buildMaskedWsFrame(0x0a, payload));
          continue;
        }
        if (opcode === 0x0a) continue;

        if (opcode === 0x1 || opcode === 0x0) {
          fragChunks.push(payload);
          if (fin) {
            const full = Buffer.concat(fragChunks).toString('utf8');
            fragChunks = [];
            handleTextMessage(full);
            if (settled) return;
          }
        }
      }
    };

    socket.on('data', (chunk) => {
      recvBuf = Buffer.concat([recvBuf, chunk]);
      if (!upgraded) {
        const headerEnd = recvBuf.indexOf('\r\n\r\n');
        if (headerEnd === -1) return;
        const headerText = recvBuf.subarray(0, headerEnd).toString('latin1');
        recvBuf = recvBuf.subarray(headerEnd + 4);

        const lines = headerText.split('\r\n');
        if (!/^HTTP\/1\.1 101\b/i.test(lines[0] || '')) {
          finish(new Error(`CDP WebSocket upgrade failed: ${lines[0] || 'unknown'}`));
          return;
        }
        const acceptLine = lines.find((l) => /^sec-websocket-accept:/i.test(l));
        const acceptVal = acceptLine ? acceptLine.split(':').slice(1).join(':').trim() : '';
        if (acceptVal !== expectedAccept) {
          finish(new Error('CDP WebSocket Sec-WebSocket-Accept mismatch'));
          return;
        }
        upgraded = true;
        const payload = JSON.stringify({
          id: 1,
          method: 'Runtime.evaluate',
          params: {
            expression,
            returnByValue: true,
            awaitPromise: false,
          },
        });
        socket.write(buildMaskedWsFrame(0x1, Buffer.from(payload, 'utf8')));
      }
      drainFrames();
    });
  });
}

function buildReadOnlyProbeExpression() {
  const payload = JSON.stringify({
    selectors: PROBE_SELECTORS,
    studio: AGY_STUDIO_MARKERS,
    grad: {
      styleId: DOM_IDS.STYLE,
      activeAttr: HTML_ATTRS.ACTIVE,
      themeAttr: HTML_ATTRS.THEME,
      platformAttr: HTML_ATTRS.PLATFORM,
      wpModeAttr: HTML_ATTRS.WALLPAPER_MODE,
      glassAttr: HTML_ATTRS.GLASS,
      bgMotionAttr: HTML_ATTRS.BG_MOTION,
      bgSpeedAttr: HTML_ATTRS.BG_SPEED,
      bgPausedAttr: HTML_ATTRS.BG_PAUSED,
      globalKey: GLOBAL_API_KEY,
    },
  });

  return `(() => {
    const cfg = ${payload};
    const docs = [document];
    try {
      const frames = document.querySelectorAll('iframe');
      for (const frame of frames) {
        try {
          if (frame.contentDocument && frame.contentDocument.documentElement) {
            docs.push(frame.contentDocument);
          }
        } catch {}
      }
    } catch {}

    const isVisible = (el) => {
      try {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      } catch {
        return false;
      }
    };

    const selectors = {};
    for (const def of cfg.selectors) {
      const matched = new Set();
      const matchedBy = { exactId: 0, className: 0, dataTestId: 0, dataTooltipId: 0 };

      for (const doc of docs) {
        try {
          if (def.kind === 'exact-id') {
            const list = doc.querySelectorAll('[id="' + def.id + '"]');
            matchedBy.exactId += list.length;
            for (const el of list) matched.add(el);
          } else if (def.kind === 'class') {
            const list = doc.querySelectorAll('.' + def.className);
            matchedBy.className += list.length;
            for (const el of list) matched.add(el);
          } else if (def.kind === 'attr') {
            const list = doc.querySelectorAll('[' + def.attr + ']');
            matchedBy.dataTestId += list.length;
            for (const el of list) matched.add(el);
          } else {
            const byTestId = doc.querySelectorAll('[data-testid="' + def.token + '"]');
            const byTooltip = doc.querySelectorAll('[data-tooltip-id="' + def.token + '"]');
            const byId = doc.querySelectorAll('[id="' + def.token + '"]');
            const byClass = doc.querySelectorAll('.' + def.token);
            matchedBy.dataTestId += byTestId.length;
            matchedBy.dataTooltipId += byTooltip.length;
            matchedBy.exactId += byId.length;
            matchedBy.className += byClass.length;
            for (const el of byTestId) matched.add(el);
            for (const el of byTooltip) matched.add(el);
            for (const el of byId) matched.add(el);
            for (const el of byClass) matched.add(el);
          }
        } catch {}
      }

      let visibleCount = 0;
      for (const el of matched) {
        if (isVisible(el)) visibleCount += 1;
      }

      selectors[def.key] = {
        present: matched.size > 0,
        count: matched.size,
        visibleCount,
        matchedBy,
      };
    }

    const html = document.documentElement;
    const agyStudioDetected = Boolean(
      typeof window[cfg.studio.GLOBAL_RPC] === 'function' ||
      document.getElementById(cfg.studio.BG_ID) ||
      document.getElementById(cfg.studio.SETTINGS_ID) ||
      (html && html.hasAttribute(cfg.studio.HTML_WALLPAPER_ATTR))
    );

    const agyGradientActive = Boolean(
      window[cfg.grad.globalKey] ||
      document.getElementById(cfg.grad.styleId) ||
      (html && html.getAttribute(cfg.grad.activeAttr) === 'on')
    );

    let runtimeSnapshot = null;
    if (html) {
      let colorBg = '';
      let colorPrimary = '';
      try {
        const csBody = getComputedStyle(document.body || html);
        colorBg = csBody.getPropertyValue('--color-background').trim();
        colorPrimary = csBody.getPropertyValue('--color-primary').trim();
      } catch {}
      runtimeSnapshot = {
        theme: html.getAttribute(cfg.grad.themeAttr) || null,
        platform: html.getAttribute(cfg.grad.platformAttr) || null,
        wpMode: html.getAttribute(cfg.grad.wpModeAttr) || null,
        glass: html.getAttribute(cfg.grad.glassAttr) || null,
        bgMotion: html.getAttribute(cfg.grad.bgMotionAttr) || 'off',
        bgSpeed: html.getAttribute(cfg.grad.bgSpeedAttr) || null,
        bgPaused: html.getAttribute(cfg.grad.bgPausedAttr) === '1',
        tailwindTokens: { colorBackground: colorBg, colorPrimary },
      };
    }

    return {
      title: document.title || '',
      url: location.href || '',
      frameDocsScanned: docs.length,
      agyStudioDetected,
      agyGradientActive,
      runtimeSnapshot,
      selectors,
    };
  })()`;
}

function isInspectableTarget(target) {
  if (!target || typeof target !== 'object') return false;
  if (!target.webSocketDebuggerUrl) return false;
  const type = String(target.type || '');
  if (type !== 'page' && type !== 'webview') return false;
  const url = String(target.url || '');
  if (url.startsWith('devtools://') || url.startsWith('chrome-devtools://')) return false;
  return true;
}

export async function probeHost({ port: explicitPort = null, portFile = '' } = {}) {
  const checkedAt = new Date().toISOString();
  let port = explicitPort;
  let resolvedPortFile = null;
  let checkedPaths = [];

  if (!port) {
    const discovered = discoverDevToolsActivePort(portFile);
    checkedPaths = discovered.checkedPaths;
    if (!discovered.found) {
      return {
        ok: false,
        reachable: false,
        reason: 'devtools-active-port-missing',
        checkedAt,
        portFile: null,
        checkedPaths,
        port: null,
        browser: null,
        targets: [],
        summary: null,
      };
    }
    port = discovered.port;
    resolvedPortFile = discovered.filePath;
  }

  let versionInfo = null;
  let rawTargets = [];
  try {
    versionInfo = await httpGetJson(port, '/json/version');
    rawTargets = await httpGetJson(port, '/json/list');
  } catch (err) {
    return {
      ok: false,
      reachable: false,
      reason: 'cdp-unreachable',
      error: err.message,
      checkedAt,
      portFile: resolvedPortFile,
      checkedPaths,
      port,
      browser: null,
      targets: [],
      summary: null,
    };
  }

  const inspectable = Array.isArray(rawTargets) ? rawTargets.filter(isInspectableTarget) : [];
  const expr = buildReadOnlyProbeExpression();
  const targetReports = [];

  for (const target of inspectable) {
    try {
      const result = await cdpEvaluateLoopback(target.webSocketDebuggerUrl, expr);
      targetReports.push({
        id: target.id || '',
        type: target.type || '',
        title: (result && result.title) || target.title || '',
        url: (result && result.url) || target.url || '',
        ok: Boolean(result && result.selectors),
        frameDocsScanned: result ? result.frameDocsScanned : 0,
        agyStudioDetected: Boolean(result && result.agyStudioDetected),
        agyGradientActive: Boolean(result && result.agyGradientActive),
        runtimeSnapshot: result ? result.runtimeSnapshot || null : null,
        selectors: result && result.selectors ? result.selectors : {},
      });
    } catch (err) {
      targetReports.push({
        id: target.id || '',
        type: target.type || '',
        title: target.title || '',
        url: target.url || '',
        ok: false,
        error: err.message,
        agyStudioDetected: false,
        agyGradientActive: false,
        selectors: {},
      });
    }
  }

  const aggregateSelectors = {};
  for (const def of PROBE_SELECTORS) {
    let totalCount = 0;
    let totalVisible = 0;
    let matchedTargets = 0;
    for (const tr of targetReports) {
      const entry = tr.selectors && tr.selectors[def.key];
      if (entry && entry.present) {
        matchedTargets += 1;
        totalCount += entry.count;
        totalVisible += entry.visibleCount;
      }
    }
    aggregateSelectors[def.key] = {
      present: totalCount > 0,
      totalCount,
      totalVisible,
      matchedTargets,
    };
  }

  const coreDefs = PROBE_SELECTORS.filter((d) => !d.viewScoped);
  const presentSelectors = PROBE_SELECTORS.filter((d) => aggregateSelectors[d.key].present).map((d) => d.key);
  const missingSelectors = PROBE_SELECTORS.filter((d) => !aggregateSelectors[d.key].present).map((d) => d.key);
  const corePresentCount = coreDefs.filter((d) => aggregateSelectors[d.key].present).length;
  const primarySnapshot = targetReports.find((t) => t.agyGradientActive && t.runtimeSnapshot)?.runtimeSnapshot
    || targetReports.find((t) => t.runtimeSnapshot)?.runtimeSnapshot
    || null;

  return {
    ok: true,
    reachable: true,
    reason: 'ok',
    checkedAt,
    portFile: resolvedPortFile,
    port,
    browser: versionInfo ? versionInfo.Browser || null : null,
    targets: targetReports,
    summary: {
      totalTargets: targetReports.length,
      probedOkTargets: targetReports.filter((t) => t.ok).length,
      totalSelectors: PROBE_SELECTORS.length,
      presentCount: presentSelectors.length,
      coreTotal: coreDefs.length,
      corePresentCount,
      missingCount: missingSelectors.length,
      missingSelectors,
      agyStudioDetected: targetReports.some((t) => t.agyStudioDetected),
      agyGradientActive: targetReports.some((t) => t.agyGradientActive),
      runtimeSnapshot: primarySnapshot,
      selectors: aggregateSelectors,
    },
  };
}

function parseArgs(argv) {
  const opts = { json: false, port: null, portFile: '', help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') opts.json = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--port' && argv[i + 1]) {
      const p = Number.parseInt(argv[i + 1], 10);
      if (Number.isInteger(p) && p >= 1 && p <= 65535) opts.port = p;
      i += 1;
    } else if (arg === '--port-file' && argv[i + 1]) {
      opts.portFile = argv[i + 1];
      i += 1;
    }
  }
  return opts;
}

function printHumanReport(report) {
  console.log('AGY Gradient — Host Selector Health Probe (Read-Only)');
  console.log('-----------------------------------------------------');
  if (!report.reachable) {
    console.log(`Status   : UNREACHABLE (${report.reason})`);
    if (report.error) console.log(`Error    : ${report.error}`);
    if (report.portFile) console.log(`PortFile : ${report.portFile}`);
    console.log('Tip      : Launch Antigravity with --remote-debugging-port=0 and re-run.');
    return;
  }

  console.log(`Status   : CONNECTED (127.0.0.1:${report.port})`);
  if (report.browser) console.log(`Browser  : ${report.browser}`);
  if (report.portFile) console.log(`PortFile : ${report.portFile}`);
  console.log(`Targets  : ${report.summary.probedOkTargets}/${report.summary.totalTargets} page(s) probed`);
  console.log(`Runtime  : AGY Gradient=${report.summary.agyGradientActive ? 'active' : 'inactive'}, AGY Studio=${report.summary.agyStudioDetected ? 'detected' : 'none'}`);
  if (report.summary.runtimeSnapshot) {
    const snap = report.summary.runtimeSnapshot;
    const motionStr = snap.bgMotion && snap.bgMotion !== 'off'
      ? `${snap.bgMotion}/${snap.bgSpeed || 'slow'}${snap.bgPaused ? ' (paused)' : ''}`
      : 'off';
    console.log(`State    : theme=${snap.theme || 'n/a'}, wpMode=${snap.wpMode || 'solid'}, glass=${snap.glass || 'n/a'}, bgMotion=${motionStr}`);
    if (snap.tailwindTokens) {
      console.log(`TW v4    : --color-background=${snap.tailwindTokens.colorBackground || 'n/a'}, --color-primary=${snap.tailwindTokens.colorPrimary || 'n/a'}`);
    }
  }
  console.log('');
  console.log('Selector Health:');
  for (const def of PROBE_SELECTORS) {
    const s = report.summary.selectors[def.key];
    const mark = s.present ? '[OK]  ' : (def.viewScoped ? '[VIEW]' : '[MISS]');
    const detail = s.present
      ? `count=${s.totalCount} (visible=${s.totalVisible}, targets=${s.matchedTargets})`
      : (def.viewScoped ? 'not in current view (view-scoped)' : 'not found in active pages');
    console.log(`  ${mark} ${def.key.padEnd(36)} ${detail}`);
  }
  console.log('');
  console.log(`Summary  : ${report.summary.corePresentCount}/${report.summary.coreTotal} core selectors present (${report.summary.presentCount}/${report.summary.totalSelectors} total incl. view-scoped)`);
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
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Usage: node scripts/probe-host.mjs [--json] [--port <port>] [--port-file <path>]');
    process.exit(0);
  }

  const report = await probeHost({ port: opts.port, portFile: opts.portFile });
  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printHumanReport(report);
  }
  process.exit(report.reachable ? 0 : 1);
}

if (isDirectEntrypoint()) {
  main().catch((err) => {
    console.error(err && err.stack ? err.stack : String(err));
    process.exit(1);
  });
}
