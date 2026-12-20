import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { readSqliteFileFingerprint, resolvePaths } from '../sidecars/agy_monitor/backend/paths.mjs';
import { scanOnce } from '../sidecars/agy_monitor/backend/scan_worker.mjs';
import {
  clearSessionsTransientCaches,
  getSessionsCacheStats,
  markRead,
  querySessionsHub,
  setFavorites,
} from '../sidecars/agy_monitor/backend/sessions.mjs';
import { createStorage } from '../sidecars/agy_monitor/backend/storage.mjs';
import {
  clearTelemetryTransientCaches,
  getTelemetryCacheStats,
  queryBatchConvHudMetrics,
  queryTelemetrySnapshot,
} from '../sidecars/agy_monitor/backend/telemetry.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_DIR = path.resolve(__dirname, '../sidecars/agy_monitor/backend');

function writeTranscriptLines(brainDir, convId, lines) {
  const logsDir = path.join(brainDir, convId, '.system_generated', 'logs');
  fs.mkdirSync(logsDir, { recursive: true });
  fs.writeFileSync(
    path.join(logsDir, 'transcript.jsonl'),
    `${lines.map((row) => JSON.stringify(row)).join('\n')}\n`,
    'utf8',
  );
}

test('SQLite temp_store contract: backend never uses PRAGMA temp_store = FILE', () => {
  const files = fs.readdirSync(BACKEND_DIR).filter((f) => f.endsWith('.mjs'));
  assert.ok(files.length > 0);
  for (const file of files) {
    const src = fs.readFileSync(path.join(BACKEND_DIR, file), 'utf8');
    assert.equal(
      /temp_store\s*=\s*FILE/i.test(src),
      false,
      `${file} must not set PRAGMA temp_store = FILE (causes SSD temp sort file churn)`,
    );
  }
  const telemetrySrc = fs.readFileSync(path.join(BACKEND_DIR, 'telemetry.mjs'), 'utf8');
  const sessionsSrc = fs.readFileSync(path.join(BACKEND_DIR, 'sessions.mjs'), 'utf8');
  const workerSrc = fs.readFileSync(path.join(BACKEND_DIR, 'scan_worker.mjs'), 'utf8');
  assert.match(telemetrySrc, /PRAGMA\s+temp_store\s*=\s*MEMORY/i);
  assert.match(sessionsSrc, /PRAGMA\s+temp_store\s*=\s*MEMORY/i);
  assert.match(workerSrc, /PRAGMA\s+temp_store\s*=\s*MEMORY/i);
});

test('telemetry.mjs caches snapshots & batch HUD by fstat fingerprint + scanEtag and invalidates on updates', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-telem-cache-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const paths = resolvePaths({
    pluginRoot: path.join(root, 'plugin'),
    appDataDir: path.join(root, 'agy'),
    geminiConfigDir: path.join(root, 'cfg'),
  });
  const storage = createStorage(paths);
  const convId = 'conv-cache-01';
  const nowIso = new Date(Date.now() - 5_000).toISOString().replace(/\.\d{3}Z$/, 'Z');

  writeTranscriptLines(paths.brainDir, convId, [
    {
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: nowIso,
      model: 'gemini-4-neon-xhigh',
      input_tokens: 10_000,
      cache_read_tokens: 40_000,
      output_tokens: 1_500,
    },
  ]);
  await scanOnce(paths.brainDir, paths.telemetryCacheDb);
  clearTelemetryTransientCaches();

  // 1. lightHudOnly populates latestMetrics without running full GROUP BY; full poll populates & caches GROUP BY
  const light1 = await queryTelemetrySnapshot(paths.telemetryCacheDb, storage, paths, {
    convId,
    isExplicitConvId: true,
    scope: 'global',
    range: '30d',
    lightHudOnly: true,
  });
  assert.equal(light1.availableModelsFromLogs.length, 0);
  assert.equal(light1.tokenUsage.models.length, 0);

  const full1 = await queryTelemetrySnapshot(paths.telemetryCacheDb, storage, paths, {
    convId,
    isExplicitConvId: true,
    scope: 'global',
    range: '30d',
  });
  assert.equal(full1.availableModelsFromLogs.length, 1);
  assert.equal(full1.tokenUsage.totalTokens, 51_500);

  // 2. Repeated live idle polls MUST NOT reopen SQLite at all
  const beforeIdle = getTelemetryCacheStats();
  const full2 = await queryTelemetrySnapshot(paths.telemetryCacheDb, storage, paths, {
    convId,
    isExplicitConvId: true,
    scope: 'global',
    range: '30d',
  });
  const full3 = await queryTelemetrySnapshot(paths.telemetryCacheDb, storage, paths, {
    convId,
    isExplicitConvId: true,
    scope: 'global',
    range: '30d',
  });
  const afterIdle = getTelemetryCacheStats();
  assert.equal(afterIdle.dbOpens, beforeIdle.dbOpens, 'idle polls must not open SQLite');
  assert.equal(afterIdle.snapshotHits - beforeIdle.snapshotHits, 2);
  assert.equal(full2.etag, full1.etag);
  assert.equal(full3.tokenUsage.totalTokens, 51_500);

  // Caller mutation of returned arrays must not corrupt cached snapshot
  full2.tokenUsage.models[0].totalTokens = 999_999_999;
  const full4 = await queryTelemetrySnapshot(paths.telemetryCacheDb, storage, paths, {
    convId,
    isExplicitConvId: true,
    scope: 'global',
    range: '30d',
  });
  assert.equal(full4.tokenUsage.models[0].totalTokens, 51_500);

  // 3. Batch HUD metrics also skip SQLite open on repeat polls
  const batch1 = queryBatchConvHudMetrics(paths.telemetryCacheDb, [{ id: convId, title: 'T', workspace: 'W' }], 512000);
  assert.equal(batch1[0].totalUsed, 51_500);
  const beforeBatchHit = getTelemetryCacheStats();
  const batch2 = queryBatchConvHudMetrics(paths.telemetryCacheDb, [{ id: convId, title: 'T2', workspace: 'W2' }], 256000);
  const afterBatchHit = getTelemetryCacheStats();
  assert.equal(afterBatchHit.dbOpens, beforeBatchHit.dbOpens, 'cached batch HUD must not reopen SQLite');
  assert.equal(afterBatchHit.batchHudHits - beforeBatchHit.batchHudHits, 1);
  assert.equal(batch2[0].title, 'T2');
  assert.equal(batch2[0].percent, Math.round((51_500 / 256_000) * 100));

  // 4. Harmless WAL checkpoint (fileFp changes, scanEtag unchanged) reuses heavy step_ledger GROUP BY cache
  const rw = new DatabaseSync(paths.telemetryCacheDb);
  rw.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  rw.close();
  const beforeCkpt = getTelemetryCacheStats();
  const afterCkptSnap = await queryTelemetrySnapshot(paths.telemetryCacheDb, storage, paths, {
    convId,
    isExplicitConvId: true,
    scope: 'global',
    range: '30d',
  });
  const afterCkpt = getTelemetryCacheStats();
  assert.equal(afterCkptSnap.tokenUsage.totalTokens, 51_500);
  assert.equal(afterCkpt.aggMisses, beforeCkpt.aggMisses, 'unchanged scanEtag across WAL checkpoint must reuse GROUP BY cache');
  assert.ok(afterCkpt.aggHits > beforeCkpt.aggHits);

  // 5. Real data update via scanOnce invalidates immediately
  writeTranscriptLines(paths.brainDir, convId, [
    {
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: nowIso,
      model: 'gemini-4-neon-xhigh',
      input_tokens: 10_000,
      cache_read_tokens: 40_000,
      output_tokens: 1_500,
    },
    {
      step_index: 2,
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      model: 'claude-opus-4-6',
      input_tokens: 2_000,
      cache_read_tokens: 50_000,
      output_tokens: 500,
    },
  ]);
  await scanOnce(paths.brainDir, paths.telemetryCacheDb);
  const updatedSnap = await queryTelemetrySnapshot(paths.telemetryCacheDb, storage, paths, {
    convId,
    isExplicitConvId: true,
    scope: 'global',
    range: '30d',
  });
  assert.notEqual(updatedSnap.etag, full1.etag);
  assert.equal(updatedSnap.tokenUsage.totalTokens, 104_000);
  assert.equal(updatedSnap.availableModelsFromLogs.length, 2);

  // 6. Explicit opts.nowMs remains exact (no 60s bucketing distortion for deterministic window boundary checks)
  const farFuture = await queryTelemetrySnapshot(paths.telemetryCacheDb, storage, paths, {
    convId,
    isExplicitConvId: true,
    scope: 'global',
    range: '7d',
    nowMs: Date.now() + 20 * 86_400_000,
  });
  assert.equal(farFuture.tokenUsage.totalTokens, 0);

  // 7. clearTelemetryTransientCaches resets cache so next call opens SQLite again
  clearTelemetryTransientCaches();
  const beforeClear = getTelemetryCacheStats();
  await queryTelemetrySnapshot(paths.telemetryCacheDb, storage, paths, {
    convId,
    isExplicitConvId: true,
    scope: 'global',
    range: '30d',
  });
  assert.equal(getTelemetryCacheStats().dbOpens, beforeClear.dbOpens + 1);
});

test('sessions.mjs caches conversation_summaries by .db/-wal/-shm fingerprint and invalidates on rollback & WAL commits', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-sess-cache-'));
  let writer = null;
  let rb = null;
  t.after(() => {
    try {
      writer?.close();
    } catch {
      // ignore
    }
    try {
      rb?.close();
    } catch {
      // ignore
    }
    fs.rmSync(root, { recursive: true, force: true });
  });

  const paths = resolvePaths({
    pluginRoot: path.join(root, 'plugin'),
    appDataDir: path.join(root, 'agy'),
    geminiConfigDir: path.join(root, 'cfg'),
  });
  const storage = createStorage(paths);
  const baseNow = Date.now();
  await storage.updateSessionsMeta({ initializedAtMs: baseNow - 60_000, firstTrackWatermarkMs: baseNow - 60_000 });

  fs.mkdirSync(path.dirname(paths.summariesDbPath), { recursive: true });
  writer = new DatabaseSync(paths.summariesDbPath);
  writer.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE conversation_summaries (
      conversation_id TEXT PRIMARY KEY,
      title TEXT,
      preview TEXT,
      step_count INTEGER,
      last_modified_time INTEGER,
      workspace_uris TEXT,
      status TEXT,
      not_fully_idle INTEGER,
      parent_conversation_id TEXT,
      nesting_depth INTEGER DEFAULT 0,
      killed INTEGER DEFAULT 0
    );
  `);
  const ins = writer.prepare(`
    INSERT INTO conversation_summaries (
      conversation_id, title, preview, step_count, last_modified_time,
      workspace_uris, status, not_fully_idle, parent_conversation_id, nesting_depth, killed
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  ins.run('conv-1', 'Alpha', 'p1', 3, baseNow - 10_000, 'file:///d:/work/proj-a', 'CASCADE_RUN_STATUS_IDLE', 0, '', 0, 0);
  // Seed 205 newer rows so conv-older sits outside top-200 LIMIT for extraFav lookup testing
  ins.run('conv-older', 'Ancient Fav', 'old', 5, baseNow - 900_000, 'file:///d:/work/proj-z', 'CASCADE_RUN_STATUS_IDLE', 0, '', 0, 0);
  for (let i = 0; i < 205; i += 1) {
    ins.run(`conv-fill-${i}`, `Fill ${i}`, '', 1, baseNow - 20_000 - i * 1000, 'file:///d:/work/fill', 'CASCADE_RUN_STATUS_IDLE', 0, '', 0, 0);
  }

  clearSessionsTransientCaches();
  const hub1 = await querySessionsHub(paths.summariesDbPath, storage, { nowMs: baseNow });
  assert.equal(hub1.unread.some((s) => s.id === 'conv-1'), true);
  assert.equal(hub1.recent[0].agoText, '刚刚');

  // 1. Repeat calls on unchanged DB must NOT reopen SQLite, yet still refresh agoText / markRead / in-top-200 favorites
  const statsBefore = getSessionsCacheStats();
  await markRead(storage, { conversationId: 'conv-1', modifiedMs: baseNow });
  await setFavorites(storage, { favoriteIds: ['conv-1'] });
  const hub2 = await querySessionsHub(paths.summariesDbPath, storage, { nowMs: baseNow + 5 * 60_000 });
  const statsAfter = getSessionsCacheStats();
  assert.equal(statsAfter.dbOpens, statsBefore.dbOpens, 'cached sessions hub must not reopen SQLite for storage/time updates');
  assert.equal(statsAfter.hits, statsBefore.hits + 1);
  assert.equal(hub2.unread.some((s) => s.id === 'conv-1'), false);
  assert.equal(hub2.recent[0].agoText, '5分钟');
  assert.equal(hub2.favorites[0].title, 'Alpha');

  // 2. Favoriting a row outside top-200 resolves via targeted PK lookup once, then caches
  await setFavorites(storage, { favoriteIds: ['conv-1', 'conv-older'] });
  const beforeFav = getSessionsCacheStats();
  const hubFav1 = await querySessionsHub(paths.summariesDbPath, storage, { nowMs: baseNow });
  assert.equal(hubFav1.favorites[1].title, 'Ancient Fav');
  assert.equal(getSessionsCacheStats().extraFavLookups, beforeFav.extraFavLookups + 1);
  const afterFav1 = getSessionsCacheStats();
  const hubFav2 = await querySessionsHub(paths.summariesDbPath, storage, { nowMs: baseNow });
  assert.equal(hubFav2.favorites[1].title, 'Ancient Fav');
  assert.equal(getSessionsCacheStats().dbOpens, afterFav1.dbOpens, 'extra favorite lookup result must be cached');

  // 3. WAL mode commit + PASSIVE checkpoint + post-checkpoint same-size overwrites ALL invalidate immediately
  writer.exec(`UPDATE conversation_summaries SET status = 'CASCADE_RUN_STATUS_RUNNING' WHERE conversation_id = 'conv-1'`);
  const hubRunning = await querySessionsHub(paths.summariesDbPath, storage, { nowMs: baseNow });
  assert.equal(hubRunning.active.some((s) => s.id === 'conv-1'), true);

  writer.exec('PRAGMA wal_checkpoint(PASSIVE);');
  writer.exec(`UPDATE conversation_summaries SET title = 'Alpha-v2', status = 'CASCADE_RUN_STATUS_IDLE' WHERE conversation_id = 'conv-1'`);
  const fpA = readSqliteFileFingerprint(paths.summariesDbPath);
  const hubV2 = await querySessionsHub(paths.summariesDbPath, storage, { nowMs: baseNow });
  assert.equal(hubV2.recent[0].title, 'Alpha-v2');
  assert.equal(hubV2.active.length, 0);

  // Second post-checkpoint overwrite (same -wal file size and same WAL salt, only -shm iChange/mxFrame advances)
  writer.exec(`UPDATE conversation_summaries SET title = 'Alpha-v3' WHERE conversation_id = 'conv-1'`);
  const fpB = readSqliteFileFingerprint(paths.summariesDbPath);
  assert.notEqual(fpB, fpA, 'post-checkpoint same-size WAL overwrite must advance fingerprint');
  const hubV3 = await querySessionsHub(paths.summariesDbPath, storage, { nowMs: baseNow });
  assert.equal(hubV3.recent[0].title, 'Alpha-v3');

  // 4. Same-millisecond rollback-journal in-place UPDATE also invalidates via SQLite file change counter
  const rbPath = path.join(root, 'rollback_summaries.db');
  rb = new DatabaseSync(rbPath);
  rb.exec(`
    PRAGMA journal_mode = DELETE;
    CREATE TABLE conversation_summaries (
      conversation_id TEXT PRIMARY KEY,
      title TEXT,
      preview TEXT,
      step_count INTEGER,
      last_modified_time INTEGER,
      workspace_uris TEXT,
      status TEXT,
      not_fully_idle INTEGER,
      parent_conversation_id TEXT,
      killed INTEGER DEFAULT 0
    );
    INSERT INTO conversation_summaries VALUES ('c-rb', 'TitleA', '', 1, ${baseNow}, 'file:///d:/p', 'CASCADE_RUN_STATUS_IDLE', 0, '', 0);
  `);
  const rbHub1 = await querySessionsHub(rbPath, null, { nowMs: baseNow });
  assert.equal(rbHub1.recent[0].title, 'TitleA');
  rb.exec(`UPDATE conversation_summaries SET title = 'TitleB' WHERE conversation_id = 'c-rb'`);
  const rbHub2 = await querySessionsHub(rbPath, null, { nowMs: baseNow });
  assert.equal(rbHub2.recent[0].title, 'TitleB');

  // 5. clearSessionsTransientCaches resets cache
  clearSessionsTransientCaches();
  const beforeClear = getSessionsCacheStats();
  await querySessionsHub(rbPath, null, { nowMs: baseNow });
  assert.equal(getSessionsCacheStats().dbOpens, beforeClear.dbOpens + 1);
});
