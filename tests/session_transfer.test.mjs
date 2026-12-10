import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import { resolvePaths } from '../sidecars/agy_monitor/backend/paths.mjs';
import { createStorage } from '../sidecars/agy_monitor/backend/storage.mjs';
import {
  BUNDLE_FORMAT,
  BUNDLE_VERSION,
  OUTSIDE_OF_PROJECT_ID,
  createZipFileWriter,
  exportConversationsBundle,
  importSessionBundle,
  inspectSessionBundle,
  listExportableConversations,
  normalizeWorkspaceUriPair,
  openZipFileReader,
  parseProtoWireFields,
  rewriteRawSummaryProto,
  rewriteTrajectoryMetadataProto,
  saveImportUploadChunk,
  upsertAgyHubSummariesProto,
} from '../sidecars/agy_monitor/backend/session_transfer.mjs';
import { createMonitorHandlers } from '../sidecars/agy_monitor/main.mjs';

function encodeVarint(num) {
  let n = BigInt(num);
  const out = [];
  do {
    let b = Number(n & 0x7fn);
    n >>= 7n;
    if (n > 0n) b |= 0x80;
    out.push(b);
  } while (n > 0n);
  return Buffer.from(out);
}

function pField(num, wire, payload) {
  const tag = encodeVarint((BigInt(num) << 3n) | BigInt(wire));
  if (wire === 0) return Buffer.concat([tag, encodeVarint(payload)]);
  const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
  return Buffer.concat([tag, encodeVarint(buf.length), buf]);
}

function buildMockConvFixture(paths, {
  convId,
  childId = '',
  projectId,
  projectName,
  folderUri,
  title = '中文跨设备测试会话',
  withUncommittedWal = false,
}) {
  fsSync.mkdirSync(paths.conversationsDir, { recursive: true });
  fsSync.mkdirSync(path.join(paths.brainDir, convId, '.user_uploaded'), { recursive: true });
  fsSync.mkdirSync(path.join(paths.brainDir, convId, '.system_generated', 'logs'), { recursive: true });
  fsSync.mkdirSync(path.join(paths.brainDir, convId, '.system_generated', 'steps', '1'), { recursive: true });
  fsSync.mkdirSync(path.join(paths.brainDir, convId, 'scratch'), { recursive: true });
  fsSync.mkdirSync(path.join(paths.appDataDir, 'annotations'), { recursive: true });
  fsSync.mkdirSync(path.join(paths.appDataDir, 'chapter_titles'), { recursive: true });
  fsSync.mkdirSync(path.join(paths.geminiConfigDir, 'projects'), { recursive: true });

  // Project JSON with sensitive permissionGrants (must NOT be leaked on export)
  if (projectId && projectId !== OUTSIDE_OF_PROJECT_ID) {
    fsSync.writeFileSync(
      path.join(paths.geminiConfigDir, 'projects', `${projectId}.json`),
      JSON.stringify({
        id: projectId,
        name: projectName,
        projectResources: folderUri ? { resources: [{ gitFolder: { folderUri } }] } : {},
        permissionGrants: { permissionGrants: { allow: ['read_file(C:\\secret\\local.txt)'] } },
        settings: {},
        isWorkspaceOnly: false,
      }),
      'utf8',
    );
  }

  const pair = folderUri ? normalizeWorkspaceUriPair(folderUri) : null;
  const metaBlob = Buffer.concat([
    ...(pair ? [pField(1, 2, pField(1, 2, pair.rawUri))] : []),
    pField(3, 2, 'unknown-preserved-uuid'),
    pField(6, 2, convId),
    ...(pair ? [pField(7, 2, pair.encodedUri)] : []),
    pField(18, 2, projectId),
    pField(25, 0, 1),
  ]);
  const rawSummary = Buffer.concat([
    pField(1, 2, title),
    pField(2, 0, 12),
    pField(5, 0, 2), // RUNNING — export must normalize to 1 (IDLE)
    ...(pair ? [pField(9, 2, pField(1, 2, pair.rawUri))] : []),
    pField(17, 2, metaBlob),
    pField(28, 0, 4),
  ]);

  // Create per-conversation SQLite DB (in WAL mode if requested to verify WAL snapshot!)
  const dbPath = path.join(paths.conversationsDir, `${convId}.db`);
  const cdb = new DatabaseSync(dbPath);
  cdb.exec(`
    PRAGMA journal_mode=WAL;
    CREATE TABLE trajectory_meta (trajectory_id text PRIMARY KEY, cascade_id text, trajectory_type integer, source integer);
    CREATE TABLE steps (idx integer PRIMARY KEY, step_type integer, status integer, step_payload blob);
    CREATE TABLE trajectory_metadata_blob (id text PRIMARY KEY, data blob);
  `);
  cdb.prepare('INSERT INTO trajectory_meta VALUES (?, ?, ?, ?)').run('traj-1', convId, 4, 1);
  cdb.prepare('INSERT INTO steps VALUES (?, ?, ?, ?)').run(0, 14, 5, Buffer.from('step-0-committed'));
  cdb.prepare('INSERT INTO trajectory_metadata_blob VALUES (?, ?)').run('main', metaBlob);

  // Keep a second connection holding WAL open if testing live WAL snapshot
  let walHoldConn = null;
  if (withUncommittedWal) {
    cdb.exec('PRAGMA wal_autocheckpoint=0;');
    cdb.prepare('INSERT INTO steps VALUES (?, ?, ?, ?)').run(1, 14, 5, Buffer.from('step-1-in-wal-only'));
    walHoldConn = cdb;
  } else {
    cdb.close();
  }

  // Brain files
  fsSync.writeFileSync(path.join(paths.brainDir, convId, 'plan.md'), '# Plan\nReal artifact', 'utf8');
  fsSync.writeFileSync(path.join(paths.brainDir, convId, '.user_uploaded', 'shot.png'), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2, 3]));
  fsSync.writeFileSync(path.join(paths.brainDir, convId, '.system_generated', 'logs', 'transcript.jsonl'), '{"step":0}\n', 'utf8');
  fsSync.writeFileSync(path.join(paths.brainDir, convId, '.system_generated', 'steps', '1', 'output.txt'), 'big step log', 'utf8');
  fsSync.writeFileSync(path.join(paths.brainDir, convId, 'scratch', 'huge.tmp'), 'temporary scratch cache', 'utf8');
  fsSync.writeFileSync(path.join(paths.appDataDir, 'annotations', `${convId}.pbtxt`), `title:"${title}" pinned:true\n`, 'utf8');
  fsSync.writeFileSync(path.join(paths.appDataDir, 'chapter_titles', `${convId}.pb`), Buffer.from([0x0a, 0x04, 0x74, 0x65, 0x73, 0x74]));

  // Optional child subagent conversation
  let childRawSummary = null;
  if (childId) {
    const childDbPath = path.join(paths.conversationsDir, `${childId}.db`);
    const chdb = new DatabaseSync(childDbPath);
    chdb.exec(`
      CREATE TABLE trajectory_meta (trajectory_id text PRIMARY KEY, cascade_id text, trajectory_type integer, source integer);
      CREATE TABLE trajectory_metadata_blob (id text PRIMARY KEY, data blob);
    `);
    const childMeta = Buffer.concat([pField(6, 2, childId), pField(18, 2, projectId)]);
    chdb.prepare('INSERT INTO trajectory_meta VALUES (?, ?, ?, ?)').run('traj-child', childId, 4, 1);
    chdb.prepare('INSERT INTO trajectory_metadata_blob VALUES (?, ?)').run('main', childMeta);
    chdb.close();
    fsSync.mkdirSync(path.join(paths.brainDir, childId), { recursive: true });
    fsSync.writeFileSync(path.join(paths.brainDir, childId, 'sub_note.md'), 'subagent output', 'utf8');
    childRawSummary = Buffer.concat([pField(1, 2, 'Subagent Task'), pField(5, 0, 1), pField(17, 2, childMeta)]);
  }

  // conversation_summaries.db
  const sdb = new DatabaseSync(paths.summariesDbPath);
  sdb.exec(`
    CREATE TABLE IF NOT EXISTS conversation_summaries (
      conversation_id text PRIMARY KEY,
      title text NOT NULL DEFAULT "",
      preview text NOT NULL DEFAULT "",
      step_count integer NOT NULL DEFAULT 0,
      last_modified_time datetime NOT NULL DEFAULT "",
      workspace_uris text NOT NULL DEFAULT "",
      status text NOT NULL DEFAULT "",
      source text NOT NULL DEFAULT "",
      project_id text NOT NULL DEFAULT "",
      agent_name text NOT NULL DEFAULT "",
      parent_conversation_id text NOT NULL DEFAULT "",
      nesting_depth integer NOT NULL DEFAULT 0,
      battle_id text NOT NULL DEFAULT "",
      winning_conversation_id text NOT NULL DEFAULT "",
      not_fully_idle numeric NOT NULL DEFAULT 0,
      killed numeric NOT NULL DEFAULT 0,
      last_user_input_time datetime NOT NULL DEFAULT "",
      last_user_input_step_index integer NOT NULL DEFAULT -1,
      app_data_dir text NOT NULL DEFAULT "antigravity",
      raw_summary blob,
      group_id TEXT NOT NULL DEFAULT ""
    );
    CREATE TABLE IF NOT EXISTS conversations_fts (
      conversation_id text,
      chunk_index integer,
      chunk_first_step integer,
      chunk_last_step integer,
      last_modified_time text,
      step_count integer,
      last_step_created_at text,
      archived integer,
      user_step_byte_offsets text,
      agent_step_byte_offsets text,
      title text,
      workspace text,
      project text,
      user_body text,
      agent_body text
    );
    CREATE TABLE IF NOT EXISTS conversation_parents (
      conversation_id TEXT PRIMARY KEY,
      parent_id TEXT NOT NULL
    ) WITHOUT ROWID;
  `);

  const wsJson = pair ? JSON.stringify([pair.encodedUri]) : '';
  sdb
    .prepare(
      `INSERT OR REPLACE INTO conversation_summaries
       (conversation_id, title, preview, step_count, last_modified_time, workspace_uris, status, project_id, parent_conversation_id, nesting_depth, not_fully_idle, killed, last_user_input_time, raw_summary)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(convId, title, title, 12, '2026-12-10T10:00:00.000Z', wsJson, 'CASCADE_RUN_STATUS_RUNNING', projectId, '', 0, 1, 0, '2026-12-10T10:00:00.000Z', rawSummary);

  sdb
    .prepare(
      `INSERT INTO conversations_fts
       (conversation_id, chunk_index, chunk_first_step, chunk_last_step, last_modified_time, step_count, last_step_created_at, archived, user_step_byte_offsets, agent_step_byte_offsets, title, workspace, project, user_body, agent_body)
       VALUES (?, 0, 0, 12, '2026-12-10T10:00:00.000Z', 12, '2026-12-10T10:00:00.000Z', 0, '', '', ?, ?, ?, 'hello user', 'hello agent')`,
    )
    .run(convId, title, projectName || '', projectName || '');

  if (childId && childRawSummary) {
    sdb
      .prepare(
        `INSERT OR REPLACE INTO conversation_summaries
         (conversation_id, title, preview, step_count, last_modified_time, workspace_uris, status, project_id, parent_conversation_id, nesting_depth, not_fully_idle, killed, last_user_input_time, raw_summary)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(childId, 'Subagent Task', 'Subagent Task', 4, '2026-12-10T10:01:00.000Z', wsJson, 'CASCADE_RUN_STATUS_IDLE', projectId, convId, 1, 0, 0, '2026-12-10T10:01:00.000Z', childRawSummary);
    sdb.prepare('INSERT OR REPLACE INTO conversation_parents VALUES (?, ?)').run(childId, convId);
  }
  sdb.close();

  return {
    closeWalHolder() {
      try { walHoldConn?.close(); } catch { /* ignore */ }
    },
  };
}

test('session_transfer: pure-Node ZIP writer/reader supports UTF-8, DEFLATE, CRC check, and Zip-Slip guard', async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agy-zip-test-'));
  t.after(() => fs.rm(tmpDir, { recursive: true, force: true }));

  const zipPath = path.join(tmpDir, 'sample.agysess.zip');
  const writer = await createZipFileWriter(zipPath);
  const bigText = Buffer.from('重复文本用于验证 DEFLATE 压缩率 '.repeat(200), 'utf8');
  await writer.addBuffer('中文目录/hello.txt', bigText);
  await writer.addBuffer('manifest.json', Buffer.from(JSON.stringify({ ok: true }), 'utf8'));
  await assert.rejects(() => writer.addBuffer('../escape.txt', Buffer.from('bad')), /Invalid ZIP entry name/);
  const fin = await writer.finalize();
  assert.equal(fin.entryCount, 2);
  assert.ok(fin.totalBytes < bigText.length, 'DEFLATE must compress repetitive text');

  const reader = await openZipFileReader(zipPath);
  try {
    assert.equal(reader.has('中文目录/hello.txt'), true);
    const out = await reader.readBuffer('中文目录/hello.txt');
    assert.deepEqual(out, bigText);
    const manifest = await reader.readJson('manifest.json');
    assert.equal(manifest.ok, true);
  } finally {
    await reader.close();
  }

  // Corrupt 1 payload byte -> CRC check must reject
  const raw = await fs.readFile(zipPath);
  raw[60] ^= 0xff;
  const corruptPath = path.join(tmpDir, 'corrupt.zip');
  await fs.writeFile(corruptPath, raw);
  const corruptReader = await openZipFileReader(corruptPath);
  try {
    await assert.rejects(() => corruptReader.readBuffer('中文目录/hello.txt'));
  } finally {
    await corruptReader.close();
  }
});

test('session_transfer: protobuf rewriters preserve unknown fields and agyhub_summaries_proto upsert clears tombstones', async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agy-proto-test-'));
  t.after(() => fs.rm(tmpDir, { recursive: true, force: true }));

  const origMeta = Buffer.concat([
    pField(1, 2, pField(1, 2, 'file:///d:/old/path')),
    pField(3, 2, 'keep-this-id-untouched'),
    pField(6, 2, 'old-conv-id'),
    pField(7, 2, 'file:///d%3A/old/path'),
    pField(18, 2, 'old-proj-id'),
    pField(25, 0, 1),
  ]);
  const origSummary = Buffer.concat([
    pField(1, 2, 'Old Title'),
    pField(5, 0, 2), // RUNNING
    pField(9, 2, pField(1, 2, 'file:///d:/old/path')),
    pField(17, 2, origMeta),
    pField(28, 0, 4),
  ]);

  const newPair = normalizeWorkspaceUriPair('/Users/alice/new-repo');
  const rewritten = rewriteRawSummaryProto(origSummary, {
    convId: 'new-conv-id',
    projectId: 'new-proj-id',
    workspacePairs: [newPair],
    forceIdle: true,
  });

  const fields = parseProtoWireFields(rewritten);
  assert.equal(fields.find((f) => f.field === 5)?.val, 1n, 'status #5 must be forced to IDLE (1)');
  assert.equal(fields.find((f) => f.field === 28)?.val, 4n, 'unknown field #28 must be preserved');
  const f17 = fields.find((f) => f.field === 17);
  assert.ok(f17);
  const metaFields = parseProtoWireFields(f17.buf);
  assert.equal(metaFields.find((f) => f.field === 3)?.buf.toString('utf8'), 'keep-this-id-untouched');
  assert.equal(metaFields.find((f) => f.field === 6)?.buf.toString('utf8'), 'new-conv-id');
  assert.equal(metaFields.find((f) => f.field === 18)?.buf.toString('utf8'), 'new-proj-id');
  assert.equal(metaFields.find((f) => f.field === 7)?.buf.toString('utf8'), newPair.encodedUri);

  // Test agyhub_summaries_proto.pb upsert + tombstone clearing
  const hubPath = path.join(tmpDir, 'agyhub_summaries_proto.pb');
  const existingEntry = pField(1, 2, Buffer.concat([pField(1, 2, 'keep-conv'), pField(2, 2, Buffer.from('abc'))]));
  const tombstoneEntry = pField(2, 2, Buffer.concat([pField(1, 2, 'new-conv-id'), pField(2, 0, 1700000000)]));
  await fs.writeFile(hubPath, Buffer.concat([existingEntry, tombstoneEntry]));

  const ok = await upsertAgyHubSummariesProto(hubPath, new Map([['new-conv-id', rewritten]]));
  assert.equal(ok, true);
  const afterFields = parseProtoWireFields(await fs.readFile(hubPath));
  const f1Keys = afterFields
    .filter((f) => f.field === 1)
    .map((f) => parseProtoWireFields(f.buf).find((x) => x.field === 1)?.buf.toString('utf8'));
  const f2Keys = afterFields
    .filter((f) => f.field === 2)
    .map((f) => parseProtoWireFields(f.buf).find((x) => x.field === 1)?.buf.toString('utf8'));
  assert.deepEqual(f1Keys.sort(), ['keep-conv', 'new-conv-id']);
  assert.deepEqual(f2Keys, [], 'tombstone for imported convId must be removed');
});

test('session_transfer: end-to-end Device A -> Device B export, WAL snapshot, project remapping, clone/skip/overwrite & API roundtrip', async (t) => {
  const rootTmp = await fs.mkdtemp(path.join(os.tmpdir(), 'agy-transfer-e2e-'));
  let fixtureA = null;
  t.after(async () => {
    fixtureA?.closeWalHolder?.();
    await fs.rm(rootTmp, { recursive: true, force: true });
  });

  const pathsA = resolvePaths({
    appDataDir: path.join(rootTmp, 'devA', 'antigravity'),
    geminiConfigDir: path.join(rootTmp, 'devA', 'config'),
  });
  const pathsB = resolvePaths({
    appDataDir: path.join(rootTmp, 'devB', 'antigravity'),
    geminiConfigDir: path.join(rootTmp, 'devB', 'config'),
  });

  const convId = '11111111-2222-4333-8444-555555555555';
  const childId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  const projAId = 'proj-a-1111';
  const projBId = 'proj-b-9999';

  fixtureA = buildMockConvFixture(pathsA, {
    convId,
    childId,
    projectId: projAId,
    projectName: 'agy-plugin',
    folderUri: 'file:///d%3A/devA/agy-plugin',
    title: '跨设备迁移主会话',
    withUncommittedWal: true,
  });

  // Device B has its own local project named 'agy-plugin' with a DIFFERENT project_id and local path!
  await fs.mkdir(path.join(pathsB.geminiConfigDir, 'projects'), { recursive: true });
  await fs.writeFile(
    path.join(pathsB.geminiConfigDir, 'projects', `${projBId}.json`),
    JSON.stringify({
      id: projBId,
      name: 'agy-plugin',
      projectResources: { resources: [{ folderUri: 'file:///Users/bob/agy-plugin' }] },
      permissionGrants: { v2Migrated: true },
      isWorkspaceOnly: false,
    }),
    'utf8',
  );

  // 1. Export catalog on Device A
  const catalogA = await listExportableConversations(pathsA);
  assert.equal(catalogA.ok, true);
  assert.equal(catalogA.conversations.length, 1);
  assert.equal(catalogA.conversations[0].id, convId);
  assert.equal(catalogA.conversations[0].childCount, 1);

  // 2. Export in 'standard' mode (must capture uncommitted WAL step 1, skip scratch/ and steps/, strip permissionGrants)
  const expStd = await exportConversationsBundle(pathsA, {
    conversationIds: [convId],
    brainMode: 'standard',
    includeSubagents: true,
  });
  assert.equal(expStd.ok, true);
  assert.equal(expStd.stats.topLevelCount, 1);
  assert.equal(expStd.stats.subagentCount, 1);

  const zipStd = await openZipFileReader(expStd.filePath);
  try {
    assert.equal(zipStd.has(`conversations/${convId}/brain/plan.md`), true);
    assert.equal(zipStd.has(`conversations/${convId}/brain/.user_uploaded/shot.png`), true);
    assert.equal(zipStd.has(`conversations/${convId}/brain/.system_generated/logs/transcript.jsonl`), true);
    assert.equal(zipStd.has(`conversations/${convId}/brain/scratch/huge.tmp`), false, 'standard mode must skip scratch/');
    assert.equal(zipStd.has(`conversations/${convId}/brain/.system_generated/steps/1/output.txt`), false, 'standard mode must skip steps/');
    const projHint = await zipStd.readJson(`projects/${projAId}.json`);
    assert.equal(projHint.permissionGrants, undefined, 'exported project hint must NEVER leak permissionGrants');
  } finally {
    await zipStd.close();
  }

  // 3. Verify 'full' and 'slim' brain modes
  const expFull = await exportConversationsBundle(pathsA, { conversationIds: [convId], brainMode: 'full', includeSubagents: false });
  const zipFull = await openZipFileReader(expFull.filePath);
  try {
    assert.equal(zipFull.has(`conversations/${convId}/brain/scratch/huge.tmp`), true, 'full mode must include scratch/');
    assert.equal(zipFull.has(`conversations/${childId}/conversation.db`), false, 'includeSubagents=false must omit children');
  } finally {
    await zipFull.close();
  }

  const expSlim = await exportConversationsBundle(pathsA, { conversationIds: [convId], brainMode: 'slim', includeSubagents: false });
  const zipSlim = await openZipFileReader(expSlim.filePath);
  try {
    assert.equal(zipSlim.has(`conversations/${convId}/brain/plan.md`), false, 'slim mode must omit brain/');
    assert.equal(zipSlim.has(`conversations/${convId}/conversation.db`), true);
  } finally {
    await zipSlim.close();
  }

  // 4. Chunked upload + inspect + import on Device B via real HTTP handlers!
  const storeB = createStorage(pathsB);
  const handlersB = createMonitorHandlers({ paths: pathsB, storage: storeB });

  const archiveBuf = await fs.readFile(expStd.filePath);
  const mid = Math.floor(archiveBuf.length / 2);
  const ch0 = await handlersB.get('POST /api/sessions/transfer/upload-chunk')({
    chunkIndex: 0,
    totalChunks: 2,
    base64: archiveBuf.subarray(0, mid).toString('base64'),
    filename: expStd.filename,
  });
  assert.equal(ch0.ok, true);
  assert.equal(ch0.complete, false);

  const ch1 = await handlersB.get('POST /api/sessions/transfer/upload-chunk')({
    uploadId: ch0.uploadId,
    chunkIndex: 1,
    totalChunks: 2,
    base64: archiveBuf.subarray(mid).toString('base64'),
    filename: expStd.filename,
  });
  assert.equal(ch1.ok, true);
  assert.equal(ch1.complete, true);

  const inspected = await handlersB.get('POST /api/sessions/transfer/inspect')({ uploadId: ch1.uploadId });
  assert.equal(inspected.ok, true);
  assert.equal(inspected.conversations.length, 1);
  assert.equal(inspected.conversations[0].existsLocally, false);
  assert.equal(inspected.conversations[0].autoMatchedProjectId, projBId, 'auto match must resolve Device B project by name');

  // 5. Import into Device B with targetProjectMode='auto' -> lands in projBId with Device B's folderUri AND uncommitted WAL step!
  const imp1 = await handlersB.get('POST /api/sessions/transfer/import')({
    uploadId: ch1.uploadId,
    selectedIds: [convId],
    conflictPolicy: 'clone',
    targetProjectMode: 'auto',
  });
  assert.equal(imp1.ok, true);
  assert.equal(imp1.imported.length, 1);
  assert.equal(imp1.imported[0].id, convId);
  assert.equal(imp1.imported[0].projectId, projBId);
  assert.equal(imp1.importedSubagentCount, 1);

  // Verify Device B DB captured BOTH committed step 0 AND WAL-only step 1, plus rewritten projectId!
  const importedDb = new DatabaseSync(path.join(pathsB.conversationsDir, `${convId}.db`), { readOnly: true });
  try {
    const steps = importedDb.prepare('SELECT idx, step_payload FROM steps ORDER BY idx').all();
    assert.equal(steps.length, 2, 'WAL-checkpointed export must include step 1 from WAL');
    assert.equal(Buffer.from(steps[1].step_payload).toString('utf8'), 'step-1-in-wal-only');
    const mb = importedDb.prepare(`SELECT data FROM trajectory_metadata_blob WHERE id = 'main'`).get();
    const mf = parseProtoWireFields(Buffer.from(mb.data));
    assert.equal(mf.find((f) => f.field === 18)?.buf.toString('utf8'), projBId);
  } finally {
    importedDb.close();
  }

  // Verify Device B conversation_summaries row normalized to IDLE and mapped to projBId
  const sdbB = new DatabaseSync(pathsB.summariesDbPath, { readOnly: true });
  try {
    const row = sdbB.prepare('SELECT * FROM conversation_summaries WHERE conversation_id = ?').get(convId);
    assert.equal(row.status, 'CASCADE_RUN_STATUS_IDLE');
    assert.equal(Number(row.not_fully_idle), 0);
    assert.equal(row.project_id, projBId);
    assert.ok(row.workspace_uris.includes('file:///Users/bob/agy-plugin'));
    const childRow = sdbB.prepare('SELECT * FROM conversation_summaries WHERE conversation_id = ?').get(childId);
    assert.equal(childRow.parent_conversation_id, convId);
  } finally {
    sdbB.close();
  }
  assert.equal(fsSync.existsSync(path.join(pathsB.brainDir, convId, 'plan.md')), true);
  assert.equal(fsSync.existsSync(path.join(pathsB.appDataDir, 'annotations', `${convId}.pbtxt`)), true);

  // 6. Re-import same archive with conflictPolicy='clone' -> must create brand-new UUID for parent & remapped child!
  const impClone = await importSessionBundle(pathsB, {
    filePath: expStd.filePath,
    conflictPolicy: 'clone',
    targetProjectMode: 'existing',
    targetProjectId: OUTSIDE_OF_PROJECT_ID,
  });
  assert.equal(impClone.ok, true);
  assert.equal(impClone.imported.length, 1);
  const clonedId = impClone.imported[0].id;
  assert.notEqual(clonedId, convId);
  assert.equal(impClone.imported[0].cloned, true);
  assert.equal(impClone.imported[0].projectId, OUTSIDE_OF_PROJECT_ID);

  const clonedDb = new DatabaseSync(path.join(pathsB.conversationsDir, `${clonedId}.db`), { readOnly: true });
  try {
    const tm = clonedDb.prepare('SELECT cascade_id FROM trajectory_meta').get();
    assert.equal(tm.cascade_id, clonedId, 'cloned DB trajectory_meta.cascade_id must match new UUID');
  } finally {
    clonedDb.close();
  }
  const sdbB2 = new DatabaseSync(pathsB.summariesDbPath, { readOnly: true });
  try {
    const clonedChild = sdbB2
      .prepare('SELECT conversation_id, parent_conversation_id FROM conversation_summaries WHERE parent_conversation_id = ?')
      .get(clonedId);
    assert.ok(clonedChild, 'cloned child subagent must point to cloned parent UUID');
    assert.notEqual(clonedChild.conversation_id, childId);
  } finally {
    sdbB2.close();
  }

  // 7. Re-import with conflictPolicy='skip' -> skips existing without writing
  const impSkip = await importSessionBundle(pathsB, {
    filePath: expStd.filePath,
    conflictPolicy: 'skip',
  });
  assert.equal(impSkip.ok, true);
  assert.equal(impSkip.imported.length, 0);
  assert.equal(impSkip.skipped.length, 1);

  // 8. Re-import with conflictPolicy='overwrite' + targetProjectMode='keep_create' -> creates backup + new project JSON
  const impOver = await importSessionBundle(pathsB, {
    filePath: expStd.filePath,
    conflictPolicy: 'overwrite',
    targetProjectMode: 'keep_create',
  });
  assert.equal(impOver.ok, true);
  assert.equal(impOver.imported[0].overwritten, true);
  assert.ok(impOver.backupDir && fsSync.existsSync(path.join(impOver.backupDir, convId, 'conversation.db')), 'overwrite must back up old DB');
  assert.equal(impOver.createdProjects.length, 1);
  assert.equal(fsSync.existsSync(path.join(pathsB.geminiConfigDir, 'projects', `${projAId}.json`)), true);

  // 9. Verify download endpoint returns binary ZIP
  const handlersA = createMonitorHandlers({ paths: pathsA, storage: createStorage(pathsA) });
  const dlRes = await handlersA.get('GET /api/sessions/transfer/download')({ id: expStd.exportId });
  assert.equal(dlRes.status, 200);
  assert.equal(dlRes.contentType, 'application/zip');
  assert.ok(Buffer.isBuffer(dlRes.body) && dlRes.body.length === expStd.sizeBytes);
});
