import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { shouldSlimCommand } from '../hooks/output_slim_hook.mjs';
import {
  compressCommandOutput,
  createBoundedStreamCollector,
  truncateLongLine,
} from '../hooks/output_slim_runner.mjs';
import {
  cleanupStaleTaskLogs,
  detectTaskLogWriteAmplification,
  scanTaskLogs,
} from '../sidecars/agy_monitor/backend/ssd_guard.mjs';
import { createAlertNotifier } from '../sidecars/agy_monitor/backend/alert_notifier.mjs';
import { createMemoryManager } from '../sidecars/agy_monitor/backend/memory_manager.mjs';
import { createMonitorHandlers } from '../sidecars/agy_monitor/main.mjs';
import { resolvePaths } from '../sidecars/agy_monitor/backend/paths.mjs';
import { createStorage } from '../sidecars/agy_monitor/backend/storage.mjs';
import { buildBoostRulesBlock } from '../sidecars/agy_monitor/backend/boost_tools.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const RUNNER_PATH = path.join(REPO_ROOT, 'hooks', 'output_slim_runner.mjs');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeSizedFile(filePath, sizeBytes, mtimeMs) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const fd = fs.openSync(filePath, 'w');
  try {
    if (sizeBytes > 0) {
      fs.writeSync(fd, Buffer.alloc(1, 0x61), 0, 1, sizeBytes - 1);
    }
  } finally {
    fs.closeSync(fd);
  }
  const sec = mtimeMs / 1000;
  fs.utimesSync(filePath, sec, sec);
}

test('SSD guard: output_slim_hook intercepts line-capped pipes and runaway search/script commands', () => {
  // Exact real-world repro from Google AI Forum #208954: line-capped pipe lets 245MB minified JSON through
  assert.equal(shouldSlimCommand('rg "pattern" . | head -n 60'), true);
  assert.equal(shouldSlimCommand('grep -rn "foo" ./data | head -n 20'), true);
  assert.equal(shouldSlimCommand('grep -rn "foo" ./data | tail -n 50'), true);
  assert.equal(shouldSlimCommand('Get-ChildItem -Recurse | Select-String "foo" | Select-Object -First 30'), true);
  assert.equal(shouldSlimCommand('python /tmp/trickle.py'), true);
  assert.equal(shouldSlimCommand('python3 scripts/dump.py'), true);
  assert.equal(shouldSlimCommand('cat huge.json'), true);
  assert.equal(shouldSlimCommand('Get-Content massive.log'), true);
  assert.equal(shouldSlimCommand('findstr /s /i "token" *.json'), true);

  // Explicit byte-capped pipes, pure counts, and lightweight commands stay untouched
  assert.equal(shouldSlimCommand('rg "pattern" . | head -c 65536'), false);
  assert.equal(shouldSlimCommand('grep -rn "foo" . | head --bytes=32768'), false);
  assert.equal(shouldSlimCommand('rg "pattern" . | wc -l'), false);
  assert.equal(shouldSlimCommand('Get-ChildItem -Recurse | Measure-Object'), false);
  assert.equal(shouldSlimCommand('curl -I https://example.com'), false);
  assert.equal(shouldSlimCommand('python --version'), false);
  assert.equal(shouldSlimCommand('git status'), false);
  assert.equal(shouldSlimCommand('git diff --stat'), false);
  assert.equal(shouldSlimCommand('git log -n 5'), false);
  assert.equal(shouldSlimCommand('npm run sync'), false);
  assert.equal(shouldSlimCommand('npm run dev', { IsDaemon: true }), false);

  // Boost rule includes SSD single-line search cap guardrail
  const rule = buildBoostRulesBlock({ contextOpt: true });
  assert.ok(rule.includes('--max-columns 300'));
});

test('SSD guard: output_slim_runner truncates minified single lines and enforces sequential log file byte cap', () => {
  const tmpDir = makeTempDir('agy-ssd-runner-');
  try {
    // 1. Single-line minified 200KB JSON truncation
    const hugeLine = `{"blob":"${'x'.repeat(200_000)}"}`;
    const lineRes = truncateLongLine(hugeLine);
    assert.equal(lineRes.truncated, true);
    assert.ok(lineRes.text.includes('已截断防写爆'));
    assert.ok(lineRes.text.length < 1500);

    const folded = compressCommandOutput(hugeLine, { logFilePath: 'C:/tmp/a.log', exitCode: 0 });
    assert.equal(folded.slimmed, true);
    assert.ok(folded.slimBytes < 9500);
    assert.ok(folded.longLineTruncatedCount >= 1);
    assert.ok(folded.output.includes('已截断防写爆'));

    // 2. Bounded stream collector preserves head + rolling tail
    const collector = createBoundedStreamCollector({ headLimitBytes: 128, tailLimitBytes: 128 });
    collector.push(Buffer.from('HEAD_MARKER_' + 'a'.repeat(200) + '\n'));
    collector.push(Buffer.from('m'.repeat(500) + '\n'));
    collector.push(Buffer.from('TAIL_FATAL_ERROR_MARKER\n'));
    assert.equal(collector.isOverflowed(), true);
    const merged = collector.toText();
    assert.ok(merged.includes('HEAD_MARKER_'));
    assert.ok(merged.includes('TAIL_FATAL_ERROR_MARKER'));
    assert.ok(merged.includes('AGY SSD护盘'));

    // 3. End-to-end child execution with 32KB sequential log cap against 160KB output burst
    const specPath = path.join(tmpDir, 'spec.json');
    const burstScript = path.join(tmpDir, 'burst.mjs');
    fs.writeFileSync(
      burstScript,
      "process.stdout.write('A'.repeat(160000) + '\\nTAIL_OK\\n'); process.exit(2);\n",
      'utf8',
    );
    const burstCmd = `node "${burstScript}"`;
    fs.writeFileSync(
      specPath,
      JSON.stringify({
        commandLine: burstCmd,
        dataDir: tmpDir,
        convId: 'conv-ssd-e2e',
        createdAtMs: Date.now(),
      }),
      'utf8',
    );

    let exitCode = 0;
    let stdout = '';
    try {
      stdout = execFileSync(process.execPath, [RUNNER_PATH, '--spec', specPath], {
        encoding: 'utf8',
        env: { ...process.env, AGY_SSD_MAX_LOG_BYTES: '32768' },
        windowsHide: true,
      });
    } catch (err) {
      exitCode = Number(err.status);
      stdout = String(err.stdout || '');
    }

    assert.equal(exitCode, 2, 'must preserve original child exit code');
    assert.ok(Buffer.byteLength(stdout, 'utf8') < 9500, 'stdout must stay under 10KB spill threshold');
    assert.ok(stdout.includes('SSD护盘'));
    assert.ok(stdout.includes('TAIL_OK'));

    const logDir = path.join(tmpDir, 'slim_logs');
    const logFiles = fs.readdirSync(logDir).filter((f) => f.endsWith('.log'));
    assert.equal(logFiles.length, 1);
    const logStat = fs.statSync(path.join(logDir, logFiles[0]));
    assert.ok(logStat.size <= 34_000, `sequential log file must stop near 32KB cap, got ${logStat.size}`);
    const logContent = fs.readFileSync(path.join(logDir, logFiles[0]), 'utf8');
    assert.ok(logContent.includes('AGY SSD护盘'));

    const stats = JSON.parse(fs.readFileSync(path.join(tmpDir, 'output_slim_stats.json'), 'utf8'));
    assert.equal(stats.totalLogCapHits, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SSD guard: scanTaskLogs, live write-amplification detection, and safe stale cleanup', async () => {
  const tmpDir = makeTempDir('agy-ssd-scan-');
  const brainDir = path.join(tmpDir, 'brain');
  const nowMs = Date.now();
  try {
    const activeLog = path.join(brainDir, 'conv-active', '.system_generated', 'tasks', 'task-101.log');
    const staleLargeLog = path.join(brainDir, 'conv-old', '.system_generated', 'tasks', 'task-202.log');
    const staleSmallLog = path.join(brainDir, 'conv-old', '.system_generated', 'tasks', 'task-203.log');
    const nonTaskFile = path.join(brainDir, 'conv-old', '.system_generated', 'tasks', 'keep-me.txt');
    const convDbFile = path.join(tmpDir, 'conversations', 'conv-old.db');

    writeSizedFile(activeLog, 6 * 1024 * 1024, nowMs - 20_000); // 6MB active (20s ago)
    writeSizedFile(staleLargeLog, 8 * 1024 * 1024, nowMs - 2 * 3600_000); // 8MB stale (2h ago)
    writeSizedFile(staleSmallLog, 20 * 1024, nowMs - 2 * 3600_000); // 20KB stale
    writeSizedFile(nonTaskFile, 7 * 1024 * 1024, nowMs - 2 * 3600_000); // Non task-*.log must never be touched
    writeSizedFile(convDbFile, 9 * 1024 * 1024, nowMs - 2 * 3600_000); // DB must never be touched

    const scan = await scanTaskLogs(brainDir, { nowMs });
    assert.equal(scan.totalFiles, 3);
    assert.equal(scan.oversizedCount, 2);
    assert.equal(scan.cleanableCount, 1);
    assert.equal(scan.activeOversized.length, 1);
    assert.equal(scan.activeOversized[0].convId, 'conv-active');
    assert.equal(scan.activeOversized[0].fileName, 'task-101.log');
    assert.equal(scan.status, 'danger');

    // Stateful write-amplification detection:
    // Poll 1: establishes baseline for 6MB active log (no false positive on single static check)
    const prevMap = new Map();
    const firstAnomalies = await detectTaskLogWriteAmplification(brainDir, prevMap, { nowMs });
    assert.equal(firstAnomalies.length, 0);

    // Poll 2: just +16 bytes appended 5s later -> quadratic write amplification alert fires
    writeSizedFile(activeLog, 6 * 1024 * 1024 + 16, nowMs + 5_000);
    const secondAnomalies = await detectTaskLogWriteAmplification(brainDir, prevMap, { nowMs: nowMs + 6_000 });
    assert.equal(secondAnomalies.length, 1);
    assert.equal(secondAnomalies[0].kind, 'ssd_write_amp');
    assert.equal(secondAnomalies[0].convId, 'conv-active');
    assert.ok(secondAnomalies[0].message.includes('task-101.log'));

    // Huge >=50MB active log triggers critical alert immediately on first observation
    const hugeActive = path.join(brainDir, 'conv-huge', '.system_generated', 'tasks', 'task-999.log');
    writeSizedFile(hugeActive, 52 * 1024 * 1024, nowMs + 10_000);
    const hugeAnomalies = await detectTaskLogWriteAmplification(brainDir, new Map(), { nowMs: nowMs + 15_000 });
    assert.equal(hugeAnomalies.length, 1);
    assert.equal(hugeAnomalies[0].severity, 'critical');
    assert.equal(hugeAnomalies[0].convId, 'conv-huge');

    // Safe cleanup (stale large only): deletes staleLargeLog, preserves activeLog, staleSmallLog, nonTaskFile, convDbFile
    const clean1 = await cleanupStaleTaskLogs(brainDir, { nowMs: nowMs + 15_000, allStale: false });
    assert.equal(clean1.ok, true);
    assert.equal(clean1.deletedCount, 1);
    assert.ok(clean1.freedMb >= 7.9);
    assert.equal(clean1.skippedActiveCount, 2);
    assert.equal(fs.existsSync(staleLargeLog), false);
    assert.equal(fs.existsSync(activeLog), true);
    assert.equal(fs.existsSync(hugeActive), true);
    assert.equal(fs.existsSync(staleSmallLog), true);
    assert.equal(fs.existsSync(nonTaskFile), true);
    assert.equal(fs.existsSync(convDbFile), true);

    // Safe cleanup (all stale): deletes staleSmallLog too, still protects active logs and non-task files
    const clean2 = await cleanupStaleTaskLogs(brainDir, { nowMs: nowMs + 15_000, allStale: true });
    assert.equal(clean2.ok, true);
    assert.equal(clean2.deletedCount, 1);
    assert.equal(fs.existsSync(staleSmallLog), false);
    assert.equal(fs.existsSync(activeLog), true);
    assert.equal(fs.existsSync(nonTaskFile), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SSD guard: integrates with alert_notifier and POST /api/memory/clean-task-logs', async () => {
  const tmpDir = makeTempDir('agy-ssd-int-');
  const appDataDir = path.join(tmpDir, 'antigravity');
  const pluginDataDir = path.join(tmpDir, 'pdata');
  const nowMs = Date.now();
  try {
    const paths = resolvePaths({ appDataDir, pluginDataDir, createDirs: true });
    const storage = createStorage(paths);

    const activeLog = path.join(paths.brainDir, 'conv-storm', '.system_generated', 'tasks', 'task-77.log');
    const staleLog = path.join(paths.brainDir, 'conv-old', '.system_generated', 'tasks', 'task-12.log');
    writeSizedFile(activeLog, 55 * 1024 * 1024, nowMs - 10_000);
    writeSizedFile(staleLog, 7 * 1024 * 1024, nowMs - 3 * 3600_000);

    // Alert notifier picks up SSD write-amplification storm and triggers banner/desktop/pet bubble
    const desktopCalls = [];
    const petBubbles = [];
    const notifier = createAlertNotifier({
      cacheDbPath: '',
      brainDir: paths.brainDir,
      getPrefs: () => storage.getPrefs(),
      stateFile: path.join(pluginDataDir, 'alert_dismiss_state.json'),
      desktopSender: (title, body) => desktopCalls.push({ title, body }),
      onPetAlertBubble: (b) => petBubbles.push(b),
    });

    const convTitleMap = new Map([['conv-storm', { title: '失控检索会话' }]]);
    const triggered = await notifier.evaluateBurnAnomalies({ convTitleMap, force: true, nowMs });
    assert.equal(triggered.length, 1);
    assert.equal(triggered[0].kind, 'ssd_write_amp');
    assert.equal(triggered[0].severity, 'critical');
    assert.ok(triggered[0].message.includes('失控检索会话'));
    assert.equal(desktopCalls.length, 1);
    assert.equal(petBubbles.length, 1);
    assert.equal(notifier.getActiveAlerts(nowMs).length, 1);

    // Dismissing silences repeat alerts
    notifier.dismissAlert(triggered[0].id, { nowMs });
    assert.equal(notifier.getActiveAlerts(nowMs).length, 0);

    // Memory manager & HTTP route expose taskLogs status and clean-task-logs endpoint
    const memoryManager = createMemoryManager({
      paths,
      storage,
      driver: {
        async captureSnapshot() {
          return {
            ok: true,
            ts: nowMs,
            supportedScope: 'full-windows',
            system: { totalMb: 16384, availableMb: 8192, loadPct: 50 },
            processes: [{ pid: process.pid, name: 'node.exe', privateWsMb: 120, workingSetMb: 140, privateCommitMb: 150 }],
          };
        },
        async trimMemory() {
          return { ok: true, trimmedCount: 1, failedCount: 0, beforeTotalPrivateWsMb: 120, afterTotalPrivateWsMb: 90, freedMb: 30 };
        },
      },
    });

    const statusBefore = await memoryManager.getStatus({ force: true });
    assert.equal(statusBefore.taskLogs.oversizedCount, 2);
    assert.equal(statusBefore.taskLogs.cleanableCount, 1);
    assert.ok(statusBefore.diagnostics.some((d) => d.code === 'ssd_task_log_active'));

    const routes = createMonitorHandlers({ paths, storage, memoryManager, alertNotifier: notifier });
    const cleanHandler = routes.get('POST /api/memory/clean-task-logs');
    assert.equal(typeof cleanHandler, 'function');
    const cleanRes = await cleanHandler({ minSizeMb: 5, allStale: false });
    assert.equal(cleanRes.ok, true);
    assert.equal(cleanRes.cleanup.deletedCount, 1);
    assert.equal(cleanRes.status.taskLogs.cleanableCount, 0);
    assert.equal(fs.existsSync(staleLog), false);
    assert.equal(fs.existsSync(activeLog), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
