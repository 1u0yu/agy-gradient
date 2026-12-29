/**
 * Atomic JSON preferences persistence for AGY Gradient sidecar.
 * Corrupt files are backed up cleanly rather than crashing or losing evidence.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_PREFS, sanitizePrefs } from '../shared/prefs.mjs';

function clonePrefs(prefs) {
  return {
    ...prefs,
    customGradient: {
      ...prefs.customGradient,
      colors: [...prefs.customGradient.colors],
    },
    savedGradients: Array.isArray(prefs.savedGradients)
      ? prefs.savedGradients.map((g) => ({ ...g, colors: [...g.colors] }))
      : [],
  };
}

/**
 * Resolve the persistent data directory for AGY Gradient preferences.
 */
export function resolveDataDir({
  env = process.env,
  homeDir = os.homedir(),
} = {}) {
  const safeEnv = env && typeof env === 'object' ? env : {};
  const explicit = typeof safeEnv.AGY_GRADIENT_DATA_DIR === 'string'
    ? safeEnv.AGY_GRADIENT_DATA_DIR.trim()
    : '';
  if (explicit) return explicit;

  const sidecarDir = typeof safeEnv.ANTIGRAVITY_SIDECAR_APP_DATA_DIR === 'string'
    ? safeEnv.ANTIGRAVITY_SIDECAR_APP_DATA_DIR.trim()
    : '';
  if (sidecarDir) return sidecarDir;

  const home = typeof homeDir === 'string' && homeDir ? homeDir : os.homedir();
  return path.join(home, '.gemini', 'antigravity', 'sidecar_data', 'agy-gradient');
}

function backupCorruptFile(filePath, dataDir) {
  const backupPath = path.join(dataDir, `prefs.corrupt-${Date.now()}.json`);
  try {
    fs.renameSync(filePath, backupPath);
    return backupPath;
  } catch {
    try {
      fs.copyFileSync(filePath, backupPath);
      return backupPath;
    } catch {
      return null;
    }
  }
}

function atomicWriteJson(filePath, dataDir, value) {
  fs.mkdirSync(dataDir, { recursive: true });
  const payload = `${JSON.stringify(value, null, 2)}\n`;
  const tmpName = `.prefs.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const tmpPath = path.join(dataDir, tmpName);

  fs.writeFileSync(tmpPath, payload, { encoding: 'utf8', mode: 0o600 });
  try {
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    if (err && (err.code === 'EPERM' || err.code === 'EACCES' || err.code === 'EBUSY')) {
      try {
        fs.copyFileSync(tmpPath, filePath);
      } catch {
        fs.writeFileSync(filePath, payload, { encoding: 'utf8', mode: 0o600 });
      } finally {
        try { fs.unlinkSync(tmpPath); } catch {}
      }
      return;
    }
    try { fs.unlinkSync(tmpPath); } catch {}
    throw err;
  }
}

/**
 * Create a sanitized, atomically persisted preferences store backed by `<dataDir>/prefs.json`.
 */
export function createPrefsStore({ dataDir } = {}) {
  const resolvedDir = typeof dataDir === 'string' && dataDir.trim()
    ? dataDir.trim()
    : resolveDataDir();
  const filePath = path.join(resolvedDir, 'prefs.json');

  let current = sanitizePrefs(DEFAULT_PREFS, DEFAULT_PREFS);

  const loadFromDisk = () => {
    let rawText;
    try {
      rawText = fs.readFileSync(filePath, 'utf8');
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        current = sanitizePrefs(DEFAULT_PREFS, DEFAULT_PREFS);
        return;
      }
      current = sanitizePrefs(DEFAULT_PREFS, DEFAULT_PREFS);
      return;
    }

    try {
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('prefs_not_object');
      }
      current = sanitizePrefs(parsed, DEFAULT_PREFS);
    } catch {
      backupCorruptFile(filePath, resolvedDir);
      current = sanitizePrefs(DEFAULT_PREFS, DEFAULT_PREFS);
    }
  };

  loadFromDisk();

  const get = () => clonePrefs(current);

  const update = (patch) => {
    const safePatch = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
    const next = sanitizePrefs({ ...safePatch, updatedAt: Date.now() }, current);
    atomicWriteJson(filePath, resolvedDir, next);
    current = next;
    return clonePrefs(current);
  };

  const reset = () => {
    const next = sanitizePrefs({ ...DEFAULT_PREFS, updatedAt: Date.now() }, DEFAULT_PREFS);
    atomicWriteJson(filePath, resolvedDir, next);
    current = next;
    return clonePrefs(current);
  };

  return {
    get,
    update,
    reset,
    filePath,
    dataDir: resolvedDir,
  };
}
