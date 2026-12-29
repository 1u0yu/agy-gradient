/**
 * Periodic CDP target discovery & multi-window session manager for AGY Gradient.
 * Keeps timers unref'd, deduplicates concurrent syncs, skips non-host pages,
 * and tears down cleanly on stop.
 */
import { discoverAntigravityTargets } from './discover.mjs';
import { createCdpSession } from './attach.mjs';

const NON_HOST_SKIP_TTL_MS = 15000;
const DEFAULT_STOP_TEARDOWN_TIMEOUT_MS = 1500;

/**
 * Create a CDP manager coordinating discovery, session attachment, and live prefs push.
 */
export function createCdpManager({
  getBundle,
  getPrefs,
  getWallpaper,
  onBridgeRequest,
  discoverOpts = {},
  WebSocketCtor = globalThis.WebSocket,
  platform = process.platform,
  pollMs = 3000,
  autoStart = true,
  discoverFn = discoverAntigravityTargets,
  createSessionFn = createCdpSession,
} = {}) {
  const sessions = new Map();
  const attaching = new Set();
  const skippedNonHost = new Map();

  let pollTimer = null;
  let stopped = false;
  let syncInFlight = null;
  let syncQueued = false;

  let lastPort = null;
  let lastReason = 'idle';
  let lastCheckedAt = 0;

  const clearPollTimer = () => {
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  };

  const pruneClosedSessions = () => {
    for (const [id, session] of sessions.entries()) {
      const info = session.getInfo();
      if (info.closed || !info.connected) {
        sessions.delete(id);
      }
    }
  };

  const getStatus = () => {
    pruneClosedSessions();
    const targets = [];
    let connectedCount = 0;
    let yieldedCount = 0;
    let agyStudioDetected = false;

    for (const session of sessions.values()) {
      const info = session.getInfo();
      if (!info.hostConfirmed || info.closed || !info.connected) continue;
      connectedCount += 1;
      if (info.yieldedToStudio) yieldedCount += 1;
      if (info.agyStudioDetected || info.yieldedToStudio) agyStudioDetected = true;
      targets.push({
        id: info.id,
        title: info.title,
        url: info.url,
        active: Boolean(info.active),
        yieldedToStudio: Boolean(info.yieldedToStudio),
        themeMode: info.themeMode,
        singleRowActive: Boolean(info.singleRowActive),
        lastInjectedAt: info.lastInjectedAt,
      });
    }

    return {
      connectedCount,
      port: lastPort,
      reason: lastReason,
      agyStudioDetected,
      yieldedCount,
      targets,
      lastCheckedAt,
    };
  };

  const pushPrefs = async (prefsArg) => {
    pruneClosedSessions();
    const prefs = prefsArg !== undefined ? prefsArg : (typeof getPrefs === 'function' ? getPrefs() : {});
    const activeSessions = Array.from(sessions.values()).filter((s) => {
      const info = s.getInfo();
      return info.hostConfirmed && !info.closed && info.connected;
    });
    if (activeSessions.length > 0) {
      await Promise.allSettled(activeSessions.map((s) => s.pushPrefs(prefs)));
    }
    pruneClosedSessions();
    return getStatus();
  };

  const pushWallpaper = async (wallpaperArg) => {
    pruneClosedSessions();
    const wallpaper = wallpaperArg !== undefined
      ? wallpaperArg
      : (typeof getWallpaper === 'function' ? getWallpaper() : { hasCustom: false, dataUrl: '' });
    const activeSessions = Array.from(sessions.values()).filter((s) => {
      const info = s.getInfo();
      return info.hostConfirmed && !info.closed && info.connected && typeof s.pushWallpaper === 'function';
    });
    if (activeSessions.length > 0) {
      await Promise.allSettled(activeSessions.map((s) => s.pushWallpaper(wallpaper)));
    }
    pruneClosedSessions();
    return getStatus();
  };

  const runSyncOnce = async () => {
    if (stopped) return getStatus();
    pruneClosedSessions();

    const now = Date.now();
    for (const [id, entry] of skippedNonHost.entries()) {
      if (entry.expiresAt <= now) skippedNonHost.delete(id);
    }

    let result;
    try {
      result = await discoverFn(discoverOpts);
    } catch {
      result = { ok: false, port: lastPort, reason: 'discover_error', targets: [] };
    }

    lastCheckedAt = Date.now();
    lastPort = result?.port ?? null;
    lastReason = result?.reason || (result?.ok ? 'ok' : 'discover_failed');

    if (!result?.ok || !Array.isArray(result.targets)) {
      pruneClosedSessions();
      return getStatus();
    }

    const liveIds = new Set(result.targets.map((t) => String(t.id || '')));

    // Close and drop sessions for targets that disappeared from /json/list.
    for (const [id, session] of sessions.entries()) {
      if (!liveIds.has(id)) {
        sessions.delete(id);
        try { session.close(); } catch {}
      }
    }

    const preExistingSessions = Array.from(sessions.values());
    const newlyAttaching = [];

    for (const target of result.targets) {
      if (stopped) break;
      const id = String(target.id || '');
      if (!id) continue;
      if (sessions.has(id) || attaching.has(id)) continue;

      const skip = skippedNonHost.get(id);
      if (skip && skip.url === target.url && skip.expiresAt > Date.now()) {
        continue;
      }

      attaching.add(id);
      newlyAttaching.push(
        (async () => {
          try {
            const session = await createSessionFn({
              target,
              getBundle,
              getPrefs,
              getWallpaper,
              onBridgeRequest,
              WebSocketCtor,
              platform,
              onClose: () => {
                if (sessions.get(id) === session) {
                  sessions.delete(id);
                }
              },
            });
            if (stopped) {
              try { session.close(); } catch {}
              return;
            }
            const info = session.getInfo();
            if (info.nonHost) {
              skippedNonHost.set(id, {
                url: target.url,
                expiresAt: Date.now() + NON_HOST_SKIP_TTL_MS,
              });
              try { session.close(); } catch {}
              return;
            }
            if (info.hostConfirmed && !info.closed && info.connected) {
              sessions.set(id, session);
            } else {
              try { session.close(); } catch {}
            }
          } catch {
            // Best-effort attach; next poll will retry if target remains alive.
          } finally {
            attaching.delete(id);
          }
        })()
      );
    }

    if (newlyAttaching.length > 0) {
      await Promise.allSettled(newlyAttaching);
    }

    if (!stopped && preExistingSessions.length > 0) {
      const latestPrefs = typeof getPrefs === 'function' ? getPrefs() : {};
      await Promise.allSettled(
        preExistingSessions
          .filter((s) => {
            const info = s.getInfo();
            return info.hostConfirmed && !info.closed && info.connected;
          })
          .map((s) => s.pushPrefs(latestPrefs))
      );
    }

    pruneClosedSessions();
    return getStatus();
  };

  const scheduleNextPoll = () => {
    clearPollTimer();
    if (stopped || !Number.isFinite(pollMs) || pollMs <= 0) return;
    pollTimer = setTimeout(async () => {
      pollTimer = null;
      if (stopped) return;
      await syncNow().catch(() => {});
      scheduleNextPoll();
    }, pollMs);
    pollTimer.unref?.();
  };

  const syncNow = async () => {
    if (stopped) return getStatus();
    if (syncInFlight) {
      syncQueued = true;
      await syncInFlight;
      return getStatus();
    }
    syncInFlight = (async () => {
      try {
        do {
          syncQueued = false;
          await runSyncOnce();
        } while (syncQueued && !stopped);
      } finally {
        syncInFlight = null;
        syncQueued = false;
      }
    })();
    await syncInFlight;
    return getStatus();
  };

  const stop = async ({ teardown = true, timeoutMs = DEFAULT_STOP_TEARDOWN_TIMEOUT_MS } = {}) => {
    stopped = true;
    clearPollTimer();

    const activeList = Array.from(sessions.values());
    sessions.clear();

    if (teardown && activeList.length > 0) {
      let deadlineTimer = null;
      try {
        await Promise.race([
          Promise.allSettled(activeList.map((s) => s.teardown(timeoutMs))),
          new Promise((resolve) => {
            deadlineTimer = setTimeout(resolve, timeoutMs);
            deadlineTimer.unref?.();
          }),
        ]);
      } finally {
        if (deadlineTimer !== null) clearTimeout(deadlineTimer);
      }
    }

    for (const session of activeList) {
      try { session.close(); } catch {}
    }
  };

  if (autoStart && Number.isFinite(pollMs) && pollMs > 0) {
    scheduleNextPoll();
  }

  return {
    syncNow,
    pushPrefs,
    pushWallpaper,
    getStatus,
    stop,
  };
}
