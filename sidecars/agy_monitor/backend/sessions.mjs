import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { readSqliteFileFingerprint } from './paths.mjs';

const ONE_DAY_MS = 24 * 3600 * 1000;
const MAX_SESSIONS_CACHE_ENTRIES = 8;

const sessionsDbCache = new Map();
const sessionsCacheStats = {
  hits: 0,
  misses: 0,
  dbOpens: 0,
  extraFavLookups: 0,
};

export function clearSessionsTransientCaches() {
  sessionsDbCache.clear();
}

export function getSessionsCacheStats() {
  return { ...sessionsCacheStats };
}

function sleepSync(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // Brief spin only when SQLITE_BUSY happens on readOnly WAL open
  }
}

function parseTimestampMs(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 1e12 ? Math.trunc(raw) : Math.trunc(raw * 1000);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return Math.trunc(parsed);
  }
  return 0;
}

export function extractWorkspaceLabel(rawUris) {
  if (!rawUris || typeof rawUris !== 'string') return '';
  let uriList = [];
  const trimmed = rawUris.trim();
  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed);
      if (Array.isArray(arr)) uriList = arr.map(String);
    } catch {
      uriList = [trimmed];
    }
  } else {
    uriList = trimmed.split(/[\r\n,;]+/).map((s) => s.trim()).filter(Boolean);
  }

  for (const raw of uriList) {
    let cleaned = raw.replace(/^file:\/+/i, '');
    try {
      cleaned = decodeURIComponent(cleaned);
    } catch {
      // Keep raw if malformed URI encoding
    }
    cleaned = cleaned.replace(/[\\/]+$/, '');
    const parts = cleaned.split(/[\\/]+/).filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }
  return '';
}

export function formatAgoText(modifiedMs, nowMs = Date.now()) {
  if (!modifiedMs || modifiedMs <= 0) return '';
  const diff = Math.max(0, nowMs - modifiedMs);
  if (diff < 60_000) return '刚刚';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}分钟`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}小时`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}天`;
  if (days < 365) {
    const months = Math.max(1, Math.min(11, Math.floor(days / 30)));
    return `${months}个月`;
  }
  const years = Math.max(1, Math.floor(days / 365));
  return `${years}年`;
}

function openSummariesReadOnly(summariesDbPath) {
  if (!summariesDbPath || !fs.existsSync(summariesDbPath)) return null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const db = new DatabaseSync(summariesDbPath, { readOnly: true, timeout: 1500 });
      sessionsCacheStats.dbOpens += 1;
      try {
        db.exec('PRAGMA cache_size = -1000; PRAGMA temp_store = MEMORY;');
      } catch {
        // Ignore pragma restriction on read-only DB
      }
      return db;
    } catch (err) {
      if (err && String(err.message || '').includes('SQLITE_BUSY') && attempt < 2) {
        sleepSync(40 * (attempt + 1));
        continue;
      }
      return null;
    }
  }
  return null;
}

function mapBaseRow(row) {
  const modifiedMs = parseTimestampMs(row.last_modified_time);
  const title =
    typeof row.title === 'string' && row.title.trim()
      ? row.title.trim()
      : typeof row.preview === 'string' && row.preview.trim()
        ? row.preview.trim().slice(0, 60)
        : row.conversation_id.slice(0, 8);
  const workspace = extractWorkspaceLabel(row.workspace_uris);
  let status = 'idle';
  if (row.status === 'CASCADE_RUN_STATUS_RUNNING') {
    status = 'running';
  } else if (Number(row.not_fully_idle) === 1) {
    status = 'waiting';
  }

  return {
    id: row.conversation_id,
    title,
    workspace,
    status,
    stepCount: Number(row.step_count || 0),
    modifiedMs,
  };
}

function setBoundedSessionsCache(key, entry) {
  if (sessionsDbCache.has(key)) {
    sessionsDbCache.delete(key);
  } else if (sessionsDbCache.size >= MAX_SESSIONS_CACHE_ENTRIES) {
    const oldest = sessionsDbCache.keys().next().value;
    if (oldest !== undefined) sessionsDbCache.delete(oldest);
  }
  sessionsDbCache.set(key, entry);
}

function cloneSubStatusById(subStatusById) {
  const out = {};
  for (const [id, rec] of Object.entries(subStatusById || {})) {
    out[id] = { ...rec };
  }
  return out;
}

async function saveSessionsMetaCompat(storage, nextMeta) {
  if (!storage) return nextMeta;
  if (typeof storage.updateSessionsMeta === 'function') {
    return await storage.updateSessionsMeta(nextMeta);
  }
  if (typeof storage.saveSessionsMeta === 'function') {
    return await storage.saveSessionsMeta(nextMeta);
  }
  return nextMeta;
}

/**
 * Queries conversation_summaries.db strictly in read-only mode and aggregates sessions hub buckets.
 */
export async function querySessionsHub(summariesDbPath, storage, telemetryMeta = {}) {
  const nowMs = typeof telemetryMeta?.nowMs === 'number' ? telemetryMeta.nowMs : Date.now();
  const meta = (await storage?.getSessionsMeta?.()) || {};
  const favoriteIds = Array.isArray(meta.favoriteIds)
    ? [...new Set(meta.favoriteIds.map(String).filter(Boolean))]
    : [];
  const favoriteTitles =
    meta.favoriteTitles && typeof meta.favoriteTitles === 'object' ? meta.favoriteTitles : {};
  const favoriteSet = new Set(favoriteIds);
  const lastSeenByConv =
    meta.lastSeenByConv && typeof meta.lastSeenByConv === 'object' ? meta.lastSeenByConv : {};
  const initializedAtMs = Number(meta.initializedAtMs || 0);

  const resolveFavoriteFallbackTitle = (convId) => {
    const saved = typeof favoriteTitles[convId] === 'string' ? favoriteTitles[convId].trim() : '';
    return saved || convId.slice(0, 8);
  };

  const fallbackResult = () => ({
    active: [],
    waiting: [],
    unread: [],
    recent: [],
    favorites: favoriteIds.map((id) => ({
      id,
      title: resolveFavoriteFallbackTitle(id),
      workspace: '',
      modifiedMs: 0,
      agoText: '',
    })),
    allSelectable: [],
    subStatusById: {},
    projectLastActive: {},
  });

  const resolvedDbPath = summariesDbPath ? path.resolve(summariesDbPath) : '';
  const fileFp = resolvedDbPath ? readSqliteFileFingerprint(resolvedDbPath) : '';
  if (!fileFp && (!resolvedDbPath || !fs.existsSync(resolvedDbPath))) {
    if (resolvedDbPath) sessionsDbCache.delete(resolvedDbPath);
    return fallbackResult();
  }

  let dbSnapshot = resolvedDbPath && fileFp ? sessionsDbCache.get(resolvedDbPath) : null;
  if (dbSnapshot && dbSnapshot.fingerprint === fileFp) {
    sessionsCacheStats.hits += 1;
    const missingFavIds = favoriteIds.filter(
      (id) => !dbSnapshot.byId.has(id) && !dbSnapshot.extraFavById.has(id),
    );
    if (missingFavIds.length > 0) {
      const db = openSummariesReadOnly(summariesDbPath);
      if (db) {
        try {
          sessionsCacheStats.extraFavLookups += missingFavIds.length;
          const favStmt = db.prepare(
            `SELECT conversation_id, title, preview, step_count, last_modified_time,
                    workspace_uris, status, not_fully_idle
             FROM conversation_summaries
             WHERE conversation_id = ?`,
          );
          for (const favId of missingFavIds) {
            const extra = favStmt.get(favId);
            dbSnapshot.extraFavById.set(favId, extra ? mapBaseRow(extra) : null);
          }
        } catch {
          // Non-fatal fallback on extra favorite lookup
        } finally {
          try {
            db.close();
          } catch {
            // Ignore close error
          }
        }
      }
    }
  } else {
    sessionsCacheStats.misses += 1;
    const db = openSummariesReadOnly(summariesDbPath);
    if (!db) {
      return fallbackResult();
    }

    try {
      const rawRows = db
        .prepare(
          `SELECT conversation_id, title, preview, step_count, last_modified_time,
                  workspace_uris, status, not_fully_idle
           FROM conversation_summaries
           WHERE COALESCE(parent_conversation_id, '') = ''
             AND COALESCE(killed, 0) = 0
           ORDER BY last_modified_time DESC
           LIMIT 200`
        )
        .all();

      const subStatusById = {};
      try {
        const childRows = db
          .prepare(
            `SELECT conversation_id, parent_conversation_id, status, not_fully_idle,
                    killed, step_count, last_modified_time
             FROM conversation_summaries
             WHERE COALESCE(parent_conversation_id, '') != ''
                OR COALESCE(nesting_depth, 0) > 0
             ORDER BY last_modified_time DESC
             LIMIT 400`
          )
          .all();
        for (const r of childRows) {
          const cid = typeof r?.conversation_id === 'string' ? r.conversation_id.trim() : '';
          if (!cid) continue;
          subStatusById[cid] = {
            parentId: typeof r.parent_conversation_id === 'string' ? r.parent_conversation_id.trim() : '',
            status: typeof r.status === 'string' ? r.status : '',
            notFullyIdle: Number(r.not_fully_idle || 0) === 1,
            killed: Number(r.killed || 0) === 1,
            stepCount: Number(r.step_count || 0),
            modifiedMs: parseTimestampMs(r.last_modified_time),
          };
        }
      } catch {
        // Optional child-row index on older/minimal test schemas lacking nesting_depth
      }

      const mappedBase = rawRows
        .map((r) => mapBaseRow(r))
        .sort((a, b) => (b.modifiedMs || 0) - (a.modifiedMs || 0));
      const byId = new Map(mappedBase.map((m) => [m.id, m]));

      const extraFavById = new Map();
      const missingFavIds = favoriteIds.filter((id) => !byId.has(id));
      if (missingFavIds.length > 0) {
        const favStmt = db.prepare(
          `SELECT conversation_id, title, preview, step_count, last_modified_time,
                  workspace_uris, status, not_fully_idle
           FROM conversation_summaries
           WHERE conversation_id = ?`,
        );
        for (const favId of missingFavIds) {
          const extra = favStmt.get(favId);
          extraFavById.set(favId, extra ? mapBaseRow(extra) : null);
        }
      }

      // Aggregate latest activity timestamp per workspace label across all top-level conversations
      // (prefer unarchived conversations so archived chats don't mask a project's true idle age;
      // fall back to all conversations if every conversation in that project is archived).
      const projectLastActive = {};
      try {
        const archivedIds = new Set();
        try {
          const archRows = db
            .prepare(
              `SELECT conversation_id FROM conversations_fts
               WHERE archived = 1
               GROUP BY conversation_id`
            )
            .all();
          for (const ar of archRows) {
            if (ar?.conversation_id) archivedIds.add(String(ar.conversation_id));
          }
        } catch {
          // Minimal test schemas may not include conversations_fts
        }

        const projRows = db
          .prepare(
            `SELECT conversation_id, workspace_uris, last_modified_time
             FROM conversation_summaries
             WHERE COALESCE(parent_conversation_id, '') = ''
               AND COALESCE(killed, 0) = 0
               AND COALESCE(workspace_uris, '') != ''
             ORDER BY last_modified_time DESC
             LIMIT 1000`
          )
          .all();

        const unarchMax = new Map();
        const allMax = new Map();
        for (const pr of projRows) {
          const wsLabel = extractWorkspaceLabel(pr.workspace_uris);
          if (!wsLabel) continue;
          const ts = parseTimestampMs(pr.last_modified_time);
          if (ts <= 0) continue;
          if (ts > (allMax.get(wsLabel) || 0)) allMax.set(wsLabel, ts);
          if (!archivedIds.has(String(pr.conversation_id || '')) && ts > (unarchMax.get(wsLabel) || 0)) {
            unarchMax.set(wsLabel, ts);
          }
        }
        for (const [wsLabel, fallbackTs] of allMax.entries()) {
          projectLastActive[wsLabel] = unarchMax.get(wsLabel) || fallbackTs;
        }
      } catch {
        // Non-fatal fallback
      }

      dbSnapshot = {
        fingerprint: fileFp,
        mappedBase,
        byId,
        subStatusById,
        projectLastActive,
        extraFavById,
      };
      if (resolvedDbPath && fileFp) {
        setBoundedSessionsCache(resolvedDbPath, dbSnapshot);
      }
    } catch {
      return fallbackResult();
    } finally {
      try {
        db.close();
      } catch {
        // Ignore close error
      }
    }
  }

  const mapped = dbSnapshot.mappedBase.map((base) => ({
    ...base,
    agoText: formatAgoText(base.modifiedMs, nowMs),
    isFavorite: favoriteSet.has(base.id),
  }));

  const active = mapped
    .filter((m) => m.status === 'running')
    .map(({ id, title, workspace, status, modifiedMs, agoText, isFavorite }) => ({
      id,
      title,
      workspace,
      status,
      modifiedMs,
      agoText,
      isFavorite,
    }));

  const waiting = mapped
    .filter((m) => m.status === 'waiting')
    .map(({ id, title, workspace, status, modifiedMs, agoText, isFavorite }) => ({
      id,
      title,
      workspace,
      status,
      modifiedMs,
      agoText,
      isFavorite,
    }));

  const unread = mapped
    .filter((m) => {
      if (m.status === 'running' || m.status === 'waiting' || m.stepCount <= 0) return false;
      const seenMs = lastSeenByConv[m.id];
      if (typeof seenMs === 'number' && seenMs > 0) {
        return m.modifiedMs > seenMs;
      }
      if (initializedAtMs > 0) {
        return m.modifiedMs > initializedAtMs;
      }
      return m.modifiedMs >= nowMs - ONE_DAY_MS;
    })
    .slice(0, 12)
    .map(({ id, title, workspace, status, modifiedMs, agoText, isFavorite }) => ({
      id,
      title,
      workspace,
      status,
      modifiedMs,
      agoText,
      isFavorite,
    }));

  const recent = mapped
    .slice(0, 12)
    .map(({ id, title, workspace, status, modifiedMs, agoText, isFavorite }) => ({
      id,
      title,
      workspace,
      status,
      modifiedMs,
      agoText,
      isFavorite,
    }));

  const favorites = [];
  for (const favId of favoriteIds) {
    const baseItem = dbSnapshot.byId.get(favId) || dbSnapshot.extraFavById.get(favId) || null;
    if (baseItem) {
      const shortFallback = favId.slice(0, 8);
      const resolvedTitle =
        baseItem.title && baseItem.title !== shortFallback
          ? baseItem.title
          : resolveFavoriteFallbackTitle(favId);
      favorites.push({
        id: baseItem.id,
        title: resolvedTitle,
        workspace: baseItem.workspace,
        status: baseItem.status,
        modifiedMs: baseItem.modifiedMs,
        agoText: formatAgoText(baseItem.modifiedMs, nowMs),
      });
    } else {
      favorites.push({
        id: favId,
        title: resolveFavoriteFallbackTitle(favId),
        workspace: '',
        modifiedMs: 0,
      });
    }
  }

  const allSelectable = mapped
    .slice(0, 100)
    .map(({ id, title, workspace, status, modifiedMs }) => ({
      id,
      title,
      workspace,
      status,
      modifiedMs,
    }));

  return {
    active,
    waiting,
    unread,
    recent,
    favorites,
    allSelectable,
    subStatusById: cloneSubStatusById(dbSnapshot.subStatusById),
    projectLastActive: { ...dbSnapshot.projectLastActive },
  };
}

export async function markRead(storage, { conversationId, modifiedMs } = {}) {
  const id = typeof conversationId === 'string' ? conversationId.trim() : '';
  if (!id) {
    throw new Error('conversationId is required');
  }

  let resolvedTs = Number(modifiedMs) || Date.now();
  const buildNext = (meta = {}) => {
    const existingMap = meta.lastSeenModifiedMs || meta.lastSeenByConv || {};
    const prevMap = existingMap && typeof existingMap === 'object' ? { ...existingMap } : {};
    const ts = Math.max(Number(prevMap[id] || 0), Number(modifiedMs) || Date.now());
    resolvedTs = ts;
    prevMap[id] = ts;
    const watermark = Number(meta.firstTrackWatermarkMs || meta.initializedAtMs || 0) || Date.now();
    return {
      ...meta,
      favoriteIds: Array.isArray(meta.favoriteIds) ? meta.favoriteIds : [],
      favoriteTitles:
        meta.favoriteTitles && typeof meta.favoriteTitles === 'object' ? { ...meta.favoriteTitles } : {},
      lastSeenModifiedMs: prevMap,
      lastSeenByConv: { ...prevMap },
      lastSeenByAgent:
        meta.lastSeenByAgent && typeof meta.lastSeenByAgent === 'object' ? { ...meta.lastSeenByAgent } : {},
      firstTrackWatermarkMs: watermark,
      initializedAtMs: watermark,
    };
  };

  if (typeof storage?.updateSessionsMeta === 'function') {
    await storage.updateSessionsMeta(buildNext);
  } else {
    const meta = (await storage?.getSessionsMeta?.()) || {};
    await saveSessionsMetaCompat(storage, buildNext(meta));
  }
  return { ok: true, conversationId: id, modifiedMs: resolvedTs };
}

export async function setFavorites(storage, { favoriteIds, favoriteTitles } = {}) {
  if (!Array.isArray(favoriteIds)) {
    throw new Error('favoriteIds must be an array');
  }
  const cleaned = [...new Set(favoriteIds.map((x) => String(x || '').trim()).filter(Boolean))];
  const buildNext = (meta = {}) => {
    const existingMap = meta.lastSeenModifiedMs || meta.lastSeenByConv || {};
    const watermark = Number(meta.firstTrackWatermarkMs || meta.initializedAtMs || 0) || Date.now();
    return {
      ...meta,
      favoriteIds: cleaned,
      favoriteTitles: {
        ...(meta.favoriteTitles && typeof meta.favoriteTitles === 'object' ? meta.favoriteTitles : {}),
        ...(favoriteTitles && typeof favoriteTitles === 'object' ? favoriteTitles : {}),
      },
      lastSeenModifiedMs: { ...existingMap },
      lastSeenByConv: { ...existingMap },
      lastSeenByAgent:
        meta.lastSeenByAgent && typeof meta.lastSeenByAgent === 'object' ? { ...meta.lastSeenByAgent } : {},
      firstTrackWatermarkMs: watermark,
      initializedAtMs: watermark,
    };
  };

  if (typeof storage?.updateSessionsMeta === 'function') {
    await storage.updateSessionsMeta(buildNext);
  } else {
    const meta = (await storage?.getSessionsMeta?.()) || {};
    await saveSessionsMetaCompat(storage, buildNext(meta));
  }
  return { ok: true, favoriteIds: cleaned };
}
