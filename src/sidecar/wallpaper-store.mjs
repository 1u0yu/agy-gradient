/**
 * Atomic, magic-byte-verified custom wallpaper persistence for AGY Gradient sidecar.
 * Stores user-uploaded PNG/JPEG/WebP wallpapers under `<dataDir>/custom-wallpaper.{png,jpg,webp}`.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_WALLPAPER_MIMES,
  MAX_CUSTOM_WALLPAPER_BYTES,
} from '../shared/prefs.mjs';
import { resolveDataDir } from './prefs-store.mjs';

const DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/;
const BASE64_BODY_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const MAX_BASE64_LENGTH = Math.ceil(MAX_CUSTOM_WALLPAPER_BYTES / 3) * 4 + 4;

const MIME_TO_EXT = Object.freeze({
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
});

const KNOWN_EXTENSIONS = Object.freeze(['png', 'jpg', 'webp']);
const ALLOWED_MIME_SET = new Set(ALLOWED_WALLPAPER_MIMES);
const WALLPAPER_FILE_PREFIX = 'custom-wallpaper.';

/**
 * Inspect real binary magic bytes for PNG, JPEG, or WebP.
 * Never trusts MIME headers or file extensions alone.
 */
function detectImageMagic(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'image/jpeg';
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

/**
 * Parse and strictly validate a base64 image data URL against allowed MIME types,
 * byte size cap (8 MB), and real binary magic bytes.
 */
export function parseAndValidateImageDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') {
    return { ok: false, error: 'invalid_data_url' };
  }

  const trimmed = dataUrl.trim();
  const match = DATA_URL_RE.exec(trimmed);
  if (!match) {
    return { ok: false, error: 'invalid_data_url' };
  }

  const declaredMime = match[1];
  if (!ALLOWED_MIME_SET.has(declaredMime)) {
    return { ok: false, error: 'unsupported_mime' };
  }

  const cleanBase64 = match[2].replace(/\s+/g, '');
  if (!cleanBase64 || cleanBase64.length % 4 === 1 || !BASE64_BODY_RE.test(cleanBase64)) {
    return { ok: false, error: 'invalid_base64' };
  }
  if (cleanBase64.length > MAX_BASE64_LENGTH) {
    return { ok: false, error: 'image_too_large' };
  }

  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0) {
    return { ok: false, error: 'empty_image' };
  }
  if (buffer.length > MAX_CUSTOM_WALLPAPER_BYTES) {
    return { ok: false, error: 'image_too_large' };
  }

  const detectedMime = detectImageMagic(buffer);
  if (!detectedMime) {
    return { ok: false, error: 'invalid_image_magic' };
  }
  if (detectedMime !== declaredMime) {
    return { ok: false, error: 'mime_magic_mismatch' };
  }

  const ext = MIME_TO_EXT[detectedMime];
  const normalizedDataUrl = `data:${detectedMime};base64,${buffer.toString('base64')}`;

  return {
    ok: true,
    mime: detectedMime,
    ext,
    buffer,
    bytes: buffer.length,
    dataUrl: normalizedDataUrl,
  };
}

function atomicWriteBuffer(filePath, dataDir, buffer) {
  fs.mkdirSync(dataDir, { recursive: true });
  const tmpName = `.custom-wallpaper.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const tmpPath = path.join(dataDir, tmpName);

  fs.writeFileSync(tmpPath, buffer, { mode: 0o600 });
  try {
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    if (err && (err.code === 'EPERM' || err.code === 'EACCES' || err.code === 'EBUSY')) {
      try {
        fs.copyFileSync(tmpPath, filePath);
      } catch {
        fs.writeFileSync(filePath, buffer, { mode: 0o600 });
      } finally {
        try { fs.unlinkSync(tmpPath); } catch {}
      }
      return;
    }
    try { fs.unlinkSync(tmpPath); } catch {}
    throw err;
  }
}

function removeWallpaperFiles(dataDir, keepFileName = '') {
  const candidates = new Set(KNOWN_EXTENSIONS.map((ext) => `${WALLPAPER_FILE_PREFIX}${ext}`));
  try {
    const entries = fs.readdirSync(dataDir);
    for (const name of entries) {
      if (name.startsWith(WALLPAPER_FILE_PREFIX) && name.length > WALLPAPER_FILE_PREFIX.length) {
        candidates.add(name);
      }
    }
  } catch {
    // Directory may not exist yet.
  }

  for (const name of candidates) {
    if (keepFileName && name === keepFileName) continue;
    try {
      fs.unlinkSync(path.join(dataDir, name));
    } catch {
      // Ignore missing or already removed files.
    }
  }
}

/**
 * Create a cached, atomically persisted custom wallpaper store under `<dataDir>`.
 */
export function createWallpaperStore({ dataDir } = {}) {
  const resolvedDir = typeof dataDir === 'string' && dataDir.trim()
    ? dataDir.trim()
    : resolveDataDir();

  let cache = {
    hasCustom: false,
    mime: '',
    bytes: 0,
    filePath: '',
    dataUrl: '',
  };

  const resetCache = () => {
    cache = {
      hasCustom: false,
      mime: '',
      bytes: 0,
      filePath: '',
      dataUrl: '',
    };
  };

  const loadFromDisk = () => {
    resetCache();
    const candidates = [];
    for (const ext of KNOWN_EXTENSIONS) {
      const candidatePath = path.join(resolvedDir, `${WALLPAPER_FILE_PREFIX}${ext}`);
      try {
        const stat = fs.statSync(candidatePath);
        if (stat.isFile() && stat.size > 0 && stat.size <= MAX_CUSTOM_WALLPAPER_BYTES) {
          candidates.push({ filePath: candidatePath, mtimeMs: stat.mtimeMs });
        }
      } catch {
        // Ignore missing files.
      }
    }

    candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);

    for (const item of candidates) {
      try {
        const buf = fs.readFileSync(item.filePath);
        if (buf.length === 0 || buf.length > MAX_CUSTOM_WALLPAPER_BYTES) continue;
        const mime = detectImageMagic(buf);
        if (!mime || !ALLOWED_MIME_SET.has(mime)) continue;
        cache = {
          hasCustom: true,
          mime,
          bytes: buf.length,
          filePath: item.filePath,
          dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
        };
        return;
      } catch {
        // Try next candidate.
      }
    }
  };

  loadFromDisk();

  const getInfo = () => ({
    hasCustom: cache.hasCustom,
    mime: cache.mime,
    bytes: cache.bytes,
    filePath: cache.filePath,
  });

  const getDataUrl = () => (cache.hasCustom ? cache.dataUrl : '');

  const saveFromDataUrl = (dataUrl) => {
    const parsed = parseAndValidateImageDataUrl(dataUrl);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }

    const fileName = `${WALLPAPER_FILE_PREFIX}${parsed.ext}`;
    const targetPath = path.join(resolvedDir, fileName);

    try {
      atomicWriteBuffer(targetPath, resolvedDir, parsed.buffer);
      removeWallpaperFiles(resolvedDir, fileName);
    } catch (err) {
      return { ok: false, error: err?.message || 'wallpaper_write_failed' };
    }

    cache = {
      hasCustom: true,
      mime: parsed.mime,
      bytes: parsed.bytes,
      filePath: targetPath,
      dataUrl: parsed.dataUrl,
    };

    return {
      ok: true,
      hasCustom: true,
      mime: parsed.mime,
      bytes: parsed.bytes,
      dataUrl: parsed.dataUrl,
    };
  };

  const clear = () => {
    removeWallpaperFiles(resolvedDir);
    resetCache();
    return { ok: true, hasCustom: false };
  };

  return {
    getInfo,
    getDataUrl,
    saveFromDataUrl,
    clear,
    dataDir: resolvedDir,
  };
}
