/**
 * AGY Monitor — SSD Write-Amplification Guard for Antigravity Task Logs.
 *
 * Background:
 * Antigravity's background command handler checks accumulated stdout/stderr once per second
 * and passes the FULL buffer to LogProgress, overwriting the entire
 * `~/.gemini/antigravity/brain/<convId>/.system_generated/tasks/task-*.log` file whenever
 * even a few bytes are appended (quadratic write amplification: e.g. 1.7GB log -> ~1.7GB/s).
 *
 * This zero-dependency module provides:
 *   1. Fast metadata-only scan (`scanTaskLogs`, stat-only, zero file reads).
 *   2. Stateful live write-amplification detection (`detectTaskLogWriteAmplification`).
 *   3. Strictly bounded stale task-log cleanup (`cleanupStaleTaskLogs`) that never touches
 *      active logs, symlinks, conversations/*.db, or state.vscdb.
 */

import fsp from 'node:fs/promises';
import path from 'node:path';

export const TASK_LOG_NAME_RE = /^task-[A-Za-z0-9_.-]+\.log$/i;
export const DEFAULT_OVERSIZED_BYTES = 5 * 1024 * 1024; // 5 MB
export const DEFAULT_CRITICAL_BYTES = 50 * 1024 * 1024; // 50 MB
export const DEFAULT_ACTIVE_WINDOW_MS = 5 * 60_000; // 5 min
export const DEFAULT_ALERT_ACTIVE_WINDOW_MS = 3 * 60_000; // 3 min
export const DEFAULT_CLEANUP_MIN_AGE_MS = 10 * 60_000; // 10 min

function round2(n) {
  const v = Number(n);
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
}

function formatWriteVolumeMb(mb) {
  const v = Number(mb) || 0;
  if (v >= 1024 * 1024) return `${(v / (1024 * 1024)).toFixed(2)} TB`;
  if (v >= 1024) return `${(v / 1024).toFixed(1)} GB`;
  return `${Math.round(v)} MB`;
}

function isPathInsideDir(parentDir, childPath) {
  const parent = path.resolve(parentDir);
  const child = path.resolve(childPath);
  const rel = path.relative(parent, child);
  return Boolean(rel && !rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Scan `~/.gemini/antigravity/brain/<convId>/.system_generated/tasks/task-*.log` using stat only.
 */
export async function scanTaskLogs(
  brainDir,
  {
    nowMs = Date.now(),
    largeThresholdBytes = DEFAULT_OVERSIZED_BYTES,
    criticalThresholdBytes = DEFAULT_CRITICAL_BYTES,
    activeWindowMs = DEFAULT_ACTIVE_WINDOW_MS,
    cleanupMinAgeMs = DEFAULT_CLEANUP_MIN_AGE_MS,
    topLimit = 8,
  } = {},
) {
  const empty = {
    ok: true,
    brainDir: String(brainDir || ''),
    totalFiles: 0,
    totalBytes: 0,
    totalMb: 0,
    oversizedCount: 0,
    oversizedBytes: 0,
    oversizedMb: 0,
    cleanableCount: 0,
    cleanableBytes: 0,
    cleanableMb: 0,
    allStaleCount: 0,
    allStaleBytes: 0,
    allStaleMb: 0,
    activeOversized: [],
    topLarge: [],
    status: 'healthy',
    thresholdMb: round2(largeThresholdBytes / (1024 * 1024)),
    scannedAtMs: nowMs,
  };
  if (!brainDir || typeof brainDir !== 'string') return empty;

  let convEntries;
  try {
    convEntries = await fsp.readdir(brainDir, { withFileTypes: true });
  } catch {
    return empty;
  }

  let totalFiles = 0;
  let totalBytes = 0;
  let oversizedCount = 0;
  let oversizedBytes = 0;
  let cleanableCount = 0;
  let cleanableBytes = 0;
  let allStaleCount = 0;
  let allStaleBytes = 0;
  const activeOversized = [];
  const allFound = [];

  for (const convEnt of convEntries) {
    if (!convEnt.isDirectory()) continue;
    const convId = convEnt.name;
    const tasksDir = path.join(brainDir, convId, '.system_generated', 'tasks');
    let taskEntries;
    try {
      taskEntries = await fsp.readdir(tasksDir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const ent of taskEntries) {
      if (!TASK_LOG_NAME_RE.test(ent.name)) continue;
      if (ent.isSymbolicLink() || !ent.isFile()) continue;
      const fp = path.join(tasksDir, ent.name);
      let st;
      try {
        st = await fsp.lstat(fp);
        if (!st.isFile() || st.isSymbolicLink()) continue;
      } catch {
        continue;
      }

      const sizeBytes = Math.max(0, Number(st.size) || 0);
      const mtimeMs = Math.max(0, Number(st.mtimeMs) || 0);
      const ageMs = Math.max(0, nowMs - mtimeMs);
      const ageSec = Math.round(ageMs / 1000);
      const sizeMb = round2(sizeBytes / (1024 * 1024));
      const isOversized = sizeBytes >= largeThresholdBytes;
      const isActive = ageMs <= activeWindowMs;
      const isStale = ageMs >= cleanupMinAgeMs;
      const isCleanable = isOversized && isStale;

      totalFiles += 1;
      totalBytes += sizeBytes;
      if (isStale) {
        allStaleCount += 1;
        allStaleBytes += sizeBytes;
      }
      if (isOversized) {
        oversizedCount += 1;
        oversizedBytes += sizeBytes;
      }
      if (isCleanable) {
        cleanableCount += 1;
        cleanableBytes += sizeBytes;
      }

      const rec = {
        convId,
        fileName: ent.name,
        filePath: fp,
        sizeBytes,
        sizeMb,
        mtimeMs,
        ageSec,
        isOversized,
        isActive,
        isCleanable,
        estimatedWriteRateMbPerSec: isOversized && isActive ? sizeMb : 0,
        severity: sizeBytes >= criticalThresholdBytes || sizeMb >= 20 ? 'critical' : 'warning',
      };
      if (isOversized && isActive) {
        activeOversized.push(rec);
      }
      allFound.push(rec);
    }
  }

  activeOversized.sort((a, b) => b.sizeBytes - a.sizeBytes || b.mtimeMs - a.mtimeMs);
  allFound.sort((a, b) => b.sizeBytes - a.sizeBytes || b.mtimeMs - a.mtimeMs);

  const totalMb = round2(totalBytes / (1024 * 1024));
  const oversizedMb = round2(oversizedBytes / (1024 * 1024));
  const cleanableMb = round2(cleanableBytes / (1024 * 1024));
  const allStaleMb = round2(allStaleBytes / (1024 * 1024));

  let status = 'healthy';
  if (activeOversized.length > 0) {
    status = 'danger';
  } else if (cleanableCount > 0 || totalMb >= 100) {
    status = 'warn';
  }

  return {
    ok: true,
    brainDir,
    totalFiles,
    totalBytes,
    totalMb,
    oversizedCount,
    oversizedBytes,
    oversizedMb,
    cleanableCount,
    cleanableBytes,
    cleanableMb,
    allStaleCount,
    allStaleBytes,
    allStaleMb,
    activeOversized: activeOversized.slice(0, 6),
    topLarge: allFound.slice(0, Math.max(1, topLimit)),
    status,
    thresholdMb: round2(largeThresholdBytes / (1024 * 1024)),
    scannedAtMs: nowMs,
  };
}

/**
 * Detect active SSD write-amplification storms where a large task-*.log (>= 5MB)
 * is actively changing (triggering Antigravity's 1Hz full-buffer overwrite) or
 * jumped straight past criticalSizeBytes (>= 50MB).
 */
export async function detectTaskLogWriteAmplification(
  brainDir,
  prevStateMap,
  {
    nowMs = Date.now(),
    minSizeBytes = DEFAULT_OVERSIZED_BYTES,
    criticalSizeBytes = DEFAULT_CRITICAL_BYTES,
    activeWindowMs = DEFAULT_ALERT_ACTIVE_WINDOW_MS,
  } = {},
) {
  const stateMap = prevStateMap instanceof Map ? prevStateMap : new Map();
  if (!brainDir) return [];

  const scan = await scanTaskLogs(brainDir, {
    nowMs,
    largeThresholdBytes: minSizeBytes,
    criticalThresholdBytes: criticalSizeBytes,
    activeWindowMs,
  });

  const anomalies = [];
  const activeKeys = new Set();

  for (const item of scan.activeOversized) {
    const key = `${item.convId}:${item.fileName}`;
    activeKeys.add(key);
    const prev = stateMap.get(key);
    const isGrowing = Boolean(
      prev && (item.sizeBytes > prev.sizeBytes || item.mtimeMs > prev.mtimeMs),
    );
    const isHugeInstant = item.sizeBytes >= criticalSizeBytes && item.ageSec <= 120;

    stateMap.set(key, {
      sizeBytes: item.sizeBytes,
      mtimeMs: item.mtimeMs,
      seenAtMs: nowMs,
    });

    if (!isGrowing && !isHugeInstant) continue;

    const est10MinMb = item.sizeMb * 600;
    const est10MinLabel = formatWriteVolumeMb(est10MinMb);
    const severity = item.sizeBytes >= criticalSizeBytes || item.sizeMb >= 20 ? 'critical' : 'warning';

    anomalies.push({
      kind: 'ssd_write_amp',
      severity,
      convId: item.convId,
      dedupeKey: `ssd_write_amp:${item.convId}:${item.fileName}`,
      detectedAtMs: item.mtimeMs || nowMs,
      title: 'SSD 任务日志写爆预警',
      message: `后台日志 ${item.fileName} 已达 ${item.sizeMb} MB 且仍在写入，宿主每秒全量重写约 ${item.sizeMb} MB/s（10 分钟预计写盘 ~${est10MinLabel}），请立即取消该会话后台命令或重启 Antigravity 止血`,
      fileName: item.fileName,
      filePath: item.filePath,
      sizeBytes: item.sizeBytes,
      sizeMb: item.sizeMb,
      estimatedWriteRateMbPerSec: item.sizeMb,
    });
  }

  // Prune stale tracking entries (> 15 minutes untouched)
  for (const [key, rec] of stateMap.entries()) {
    if (!activeKeys.has(key) && nowMs - Number(rec?.seenAtMs || 0) > 15 * 60_000) {
      stateMap.delete(key);
    }
  }

  return anomalies;
}

/**
 * Safely delete stale (non-active) task-*.log files under `<brainDir>/<convId>/.system_generated/tasks/`.
 * Never touches active logs (< minAgeMs), symlinks, conversations/*.db, or state.vscdb.
 */
export async function cleanupStaleTaskLogs(
  brainDir,
  {
    minSizeBytes = DEFAULT_OVERSIZED_BYTES,
    minAgeMs = DEFAULT_CLEANUP_MIN_AGE_MS,
    allStale = false,
    nowMs = Date.now(),
  } = {},
) {
  if (!brainDir || typeof brainDir !== 'string') {
    return {
      ok: false,
      error: '未找到 brain 目录',
      deletedCount: 0,
      freedBytes: 0,
      freedMb: 0,
      skippedActiveCount: 0,
    };
  }

  let convEntries;
  try {
    convEntries = await fsp.readdir(brainDir, { withFileTypes: true });
  } catch {
    return {
      ok: true,
      deletedCount: 0,
      freedBytes: 0,
      freedMb: 0,
      skippedActiveCount: 0,
    };
  }

  let deletedCount = 0;
  let freedBytes = 0;
  let skippedActiveCount = 0;
  const resolvedBrain = path.resolve(brainDir);

  for (const convEnt of convEntries) {
    if (!convEnt.isDirectory()) continue;
    const tasksDir = path.join(resolvedBrain, convEnt.name, '.system_generated', 'tasks');
    let taskEntries;
    try {
      taskEntries = await fsp.readdir(tasksDir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const ent of taskEntries) {
      if (!TASK_LOG_NAME_RE.test(ent.name)) continue;
      if (ent.isSymbolicLink() || !ent.isFile()) continue;
      const fp = path.join(tasksDir, ent.name);
      if (!isPathInsideDir(resolvedBrain, fp)) continue;

      let st;
      try {
        st = await fsp.lstat(fp);
        if (!st.isFile() || st.isSymbolicLink()) continue;
      } catch {
        continue;
      }

      const ageMs = Math.max(0, nowMs - Number(st.mtimeMs || 0));
      const sizeBytes = Math.max(0, Number(st.size) || 0);
      if (!allStale && sizeBytes < minSizeBytes) continue;
      if (ageMs < minAgeMs) {
        skippedActiveCount += 1;
        continue;
      }

      try {
        await fsp.unlink(fp);
        deletedCount += 1;
        freedBytes += sizeBytes;
      } catch {
        // Ignore locked/already-removed files
      }
    }
  }

  return {
    ok: true,
    deletedCount,
    freedBytes,
    freedMb: round2(freedBytes / (1024 * 1024)),
    skippedActiveCount,
  };
}
