#!/usr/bin/env node
/**
 * AGY Monitor — Transparent Command Output Slimmer Runner
 *
 * Executes the original shell command faithfully (preserving exact exit code):
 *  - If combined stdout+stderr <= 8.5KB: emits exact raw output unmodified.
 *  - If > 8.5KB: writes full raw log to <pluginDataDir>/slim_logs/ and outputs
 *    a high-signal folded summary (head + error/fail/warn highlights + tail + log path)
 *    keeping output safely under Antigravity's 10KB spill threshold.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const SLIM_THRESHOLD_BYTES = 8500;
export const MAX_LOG_FILE_BYTES = 16 * 1024 * 1024;
export const MAX_SINGLE_LINE_CHARS = 4000;
const HEAD_CAPTURE_BYTES = 1024 * 1024;
const TAIL_CAPTURE_BYTES = 1024 * 1024;
const HEAD_LINES = 22;
const TAIL_LINES = 32;
const MAX_SIGNAL_LINES = 40;
const SIGNAL_LINE_RE =
  /(?:\b(?:error|err!|fail|failed|failure|exception|traceback|panic|fatal|assert|AssertionError|TypeError|ReferenceError|SyntaxError|warning|warn|not ok|✖|✘|×|ERR_|ENOENT|EACCES|0xC0000142)\b|^\s*at\s+.+:\d+:\d+)/i;

export function truncateLongLine(line, maxChars = MAX_SINGLE_LINE_CHARS) {
  const s = String(line ?? '');
  if (s.length <= maxChars) return { text: s, truncated: false };
  const lineBytes = Buffer.byteLength(s, 'utf8');
  const headKeep = Math.min(600, Math.floor(maxChars * 0.6));
  const tailKeep = Math.min(300, Math.floor(maxChars * 0.25));
  const sizeLabel = lineBytes >= 1024 * 1024
    ? `${(lineBytes / (1024 * 1024)).toFixed(2)}MB`
    : `${(lineBytes / 1024).toFixed(1)}KB`;
  return {
    text: `${s.slice(0, headKeep)} ... [超长单行 ${sizeLabel} 已截断防写爆] ... ${s.slice(-tailKeep)}`,
    truncated: true,
  };
}

export function createBoundedStreamCollector({
  headLimitBytes = HEAD_CAPTURE_BYTES,
  tailLimitBytes = TAIL_CAPTURE_BYTES,
} = {}) {
  const headChunks = [];
  const tailChunks = [];
  let headBytes = 0;
  let tailBytes = 0;
  let totalBytes = 0;
  let overflowed = false;

  return {
    push(buf) {
      if (!Buffer.isBuffer(buf) || buf.length === 0) return;
      totalBytes += buf.length;
      if (!overflowed && headBytes + buf.length <= headLimitBytes) {
        headChunks.push(buf);
        headBytes += buf.length;
        return;
      }
      if (!overflowed && headBytes < headLimitBytes) {
        const remain = headLimitBytes - headBytes;
        headChunks.push(buf.subarray(0, remain));
        headBytes += remain;
        overflowed = true;
        const rest = buf.subarray(remain);
        if (rest.length > 0) {
          tailChunks.push(rest.length > tailLimitBytes ? rest.subarray(rest.length - tailLimitBytes) : rest);
          tailBytes = tailChunks[tailChunks.length - 1].length;
        }
        return;
      }
      overflowed = true;
      const chunk = buf.length > tailLimitBytes ? buf.subarray(buf.length - tailLimitBytes) : buf;
      tailChunks.push(chunk);
      tailBytes += chunk.length;
      while (tailBytes > tailLimitBytes && tailChunks.length > 1) {
        const dropped = tailChunks.shift();
        tailBytes -= dropped.length;
      }
      if (tailBytes > tailLimitBytes && tailChunks.length === 1) {
        const only = tailChunks[0];
        tailChunks[0] = only.subarray(only.length - tailLimitBytes);
        tailBytes = tailChunks[0].length;
      }
    },
    getTotalBytes() {
      return totalBytes;
    },
    isOverflowed() {
      return overflowed;
    },
    toText() {
      if (!overflowed) {
        return Buffer.concat(headChunks).toString('utf8');
      }
      const omittedBytes = Math.max(0, totalBytes - headBytes - tailBytes);
      const headText = Buffer.concat(headChunks).toString('utf8');
      const tailText = Buffer.concat(tailChunks).toString('utf8');
      const marker = `\n... [AGY SSD护盘：中间省略 ${(omittedBytes / (1024 * 1024)).toFixed(2)}MB 原始流以防内存与日志写爆] ...\n`;
      return `${headText}${marker}${tailText}`;
    },
  };
}

export function compressCommandOutput(
  rawText,
  {
    logFilePath = '',
    exitCode = 0,
    origTotalBytes = 0,
    logCapHit = false,
    maxLogBytes = MAX_LOG_FILE_BYTES,
  } = {},
) {
  const text = String(rawText || '');
  const rawBytes = Buffer.byteLength(text, 'utf8');
  const origBytes = Math.max(rawBytes, Math.max(0, Number(origTotalBytes) || 0));
  if (origBytes <= SLIM_THRESHOLD_BYTES && !logCapHit) {
    return {
      slimmed: false,
      origBytes,
      slimBytes: origBytes,
      longLineTruncatedCount: 0,
      logCapHit: false,
      output: text,
    };
  }

  const lines = text.split(/\r?\n/);
  const totalLines = lines.length;
  let longLineTruncatedCount = 0;
  const safeLine = (ln) => {
    const t = truncateLongLine(ln);
    if (t.truncated) longLineTruncatedCount += 1;
    return t.text;
  };

  const head = lines.slice(0, HEAD_LINES).map(safeLine);
  const tailStart = Math.max(HEAD_LINES, totalLines - TAIL_LINES);
  const tail = lines.slice(tailStart).map(safeLine);

  const signalLines = [];
  for (let i = HEAD_LINES; i < tailStart; i += 1) {
    const ln = lines[i];
    const probe = ln.length > MAX_SINGLE_LINE_CHARS ? ln.slice(0, MAX_SINGLE_LINE_CHARS) : ln;
    if (SIGNAL_LINE_RE.test(probe)) {
      signalLines.push(`[L${i + 1}] ${probe.slice(0, 260)}`);
      if (signalLines.length >= MAX_SIGNAL_LINES) break;
    } else if (ln.length > MAX_SINGLE_LINE_CHARS) {
      longLineTruncatedCount += 1;
    }
  }

  const parts = [];
  parts.push(...head);
  const omittedCount = Math.max(0, tailStart - HEAD_LINES);
  if (omittedCount > 0) {
    parts.push('');
    parts.push(`... [已折叠中间 ${omittedCount} 行常规输出] ...`);
    if (signalLines.length > 0) {
      parts.push(`[提取到 ${signalLines.length} 条关键报错/告警行]`);
      parts.push(...signalLines);
    }
    parts.push('');
  }
  parts.push(...tail);

  let folded = parts.join('\n');
  // Hard budget guard to guarantee output stays cleanly below 10KB spill cap
  const MAX_FOLDED_CHARS = 7400;
  if (folded.length > MAX_FOLDED_CHARS) {
    folded = `${folded.slice(0, 3200)}\n\n... [按 8.5KB 预算精简截断] ...\n\n${folded.slice(-3600)}`;
  }

  const slimBytesInitial = Buffer.byteLength(folded, 'utf8');
  const savedPct = origBytes > 0 ? Math.max(0, Math.round(((origBytes - slimBytesInitial) / origBytes) * 100)) : 0;
  const capMb = Math.max(1, Math.round((Number(maxLogBytes) || MAX_LOG_FILE_BYTES) / (1024 * 1024)));
  const ssdTag = logCapHit ? ` | [SSD护盘: 原始日志超 ${capMb}MB 已停写防写爆]` : '';
  const origSizeText =
    origBytes >= 1024 * 1024
      ? `${(origBytes / (1024 * 1024)).toFixed(2)}MB`
      : `${(origBytes / 1024).toFixed(1)}KB`;
  const footer = [
    '',
    `[AGY大日志瘦身] 原始 ${origSizeText} (${totalLines} 行) → ${(slimBytesInitial / 1024).toFixed(1)}KB（省 ${savedPct}%，exit=${exitCode}）${logFilePath ? ` | 完整日志: ${logFilePath}` : ''}${ssdTag}`,
  ].join('\n');
  const output = `${folded}${footer}\n`;
  const slimBytes = Buffer.byteLength(output, 'utf8');
  return {
    slimmed: true,
    origBytes,
    slimBytes,
    savedBytes: Math.max(0, origBytes - slimBytes),
    totalLines,
    longLineTruncatedCount,
    logCapHit: Boolean(logCapHit),
    output,
  };
}

function recordSlimStats(
  dataDir,
  { slimmed, origBytes, slimBytes, commandLine, logCapHit = false, longLineTruncatedCount = 0 },
) {
  if (!dataDir) return;
  const statsPath = path.join(dataDir, 'output_slim_stats.json');
  const nowMs = Date.now();
  let cur = {
    version: 1,
    totalIntercepted: 0,
    totalSlimmed: 0,
    totalSavedBytes: 0,
    totalLogCapHits: 0,
    totalLongLineTruncated: 0,
    recent: [],
    updatedAtMs: nowMs,
  };
  try {
    if (fs.existsSync(statsPath)) {
      const parsed = JSON.parse(fs.readFileSync(statsPath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        cur = {
          version: 1,
          totalIntercepted: Number(parsed.totalIntercepted || 0),
          totalSlimmed: Number(parsed.totalSlimmed || 0),
          totalSavedBytes: Number(parsed.totalSavedBytes || 0),
          totalLogCapHits: Number(parsed.totalLogCapHits || 0),
          totalLongLineTruncated: Number(parsed.totalLongLineTruncated || 0),
          recent: Array.isArray(parsed.recent) ? parsed.recent.slice(0, 12) : [],
          updatedAtMs: nowMs,
        };
      }
    }
  } catch {
    // ignore
  }
  cur.totalIntercepted += 1;
  if (logCapHit) cur.totalLogCapHits += 1;
  if (longLineTruncatedCount > 0) cur.totalLongLineTruncated += longLineTruncatedCount;
  if (slimmed) {
    const saved = Math.max(0, origBytes - slimBytes);
    cur.totalSlimmed += 1;
    cur.totalSavedBytes += saved;
    cur.recent.unshift({
      command: String(commandLine || '').replace(/\s+/g, ' ').trim().slice(0, 100),
      origBytes,
      slimBytes,
      savedBytes: saved,
      logCapHit: Boolean(logCapHit),
      atMs: nowMs,
    });
    cur.recent = cur.recent.slice(0, 12);
  }
  cur.updatedAtMs = nowMs;
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const tmp = `${statsPath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cur, null, 2), 'utf8');
    fs.renameSync(tmp, statsPath);
  } catch {
    // ignore
  }
}

function pruneOldLogs(logDir, maxFiles = 30) {
  try {
    if (!fs.existsSync(logDir)) return;
    const files = fs
      .readdirSync(logDir)
      .map((name) => {
        const fp = path.join(logDir, name);
        try {
          return { fp, mtimeMs: fs.statSync(fp).mtimeMs };
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const stale of files.slice(maxFiles)) {
      try {
        fs.unlinkSync(stale.fp);
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
}

async function runFromSpec(specPath) {
  let spec;
  try {
    spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
  } catch (err) {
    process.stderr.write(`AGY output slim runner: failed to read spec: ${err?.message || err}\n`);
    process.exit(1);
  }
  try {
    fs.unlinkSync(specPath);
  } catch {
    // ignore cleanup error
  }

  const commandLine = String(spec?.commandLine || '').trim();
  const dataDir = String(spec?.dataDir || '').trim();
  if (!commandLine) {
    process.exit(0);
  }

  let child;
  if (process.platform === 'win32') {
    const psPayload = `${commandLine}\n$__agy_ok = $?\n$__agy_ec = $LASTEXITCODE\nif ($null -ne $__agy_ec -and $__agy_ec -ne 0) { exit $__agy_ec }\nif (-not $__agy_ok) { exit 1 }\nexit 0`;
    const encoded = Buffer.from(psPayload, 'utf16le').toString('base64');
    child = spawn('powershell.exe', ['-NoProfile', '-EncodedCommand', encoded], {
      cwd: process.cwd(),
      env: process.env,
      windowsHide: true,
      stdio: ['inherit', 'pipe', 'pipe'],
    });
  } else {
    const userShell = typeof process.env.SHELL === 'string' ? process.env.SHELL.trim() : '';
    const userShellBase = userShell ? path.basename(userShell).toLowerCase() : '';
    const posixShell =
      userShell &&
      path.isAbsolute(userShell) &&
      (userShellBase === 'bash' || userShellBase === 'zsh' || userShellBase === 'sh') &&
      fs.existsSync(userShell)
        ? userShell
        : fs.existsSync('/bin/bash')
          ? '/bin/bash'
          : fs.existsSync('/bin/zsh')
            ? '/bin/zsh'
            : '/bin/sh';
    child = spawn(posixShell, ['-c', commandLine], {
      cwd: process.cwd(),
      env: process.env,
      stdio: ['inherit', 'pipe', 'pipe'],
    });
  }

  const maxLogBytesEnv = Number(process.env.AGY_SSD_MAX_LOG_BYTES);
  const maxLogBytes =
    Number.isFinite(maxLogBytesEnv) && maxLogBytesEnv >= 16_384
      ? Math.round(maxLogBytesEnv)
      : MAX_LOG_FILE_BYTES;
  const collector = createBoundedStreamCollector();
  const initialPreLogChunks = [];
  let totalBytes = 0;
  let logFileWrittenBytes = 0;
  let logCapHit = false;
  let logStream = null;
  let closingLogStream = null;
  let logFilePath = '';

  const closeLogStreamOnce = () => {
    if (!logStream) return;
    const s = logStream;
    logStream = null;
    closingLogStream = s;
    try {
      s.end(() => {
        if (closingLogStream === s) closingLogStream = null;
      });
    } catch {
      closingLogStream = null;
    }
  };

  const writeBoundedToLog = (buf) => {
    if (!logStream || logCapHit || !Buffer.isBuffer(buf) || buf.length === 0) return;
    const remaining = maxLogBytes - logFileWrittenBytes;
    if (remaining <= 0) {
      logCapHit = true;
      closeLogStreamOnce();
      return;
    }
    try {
      if (buf.length <= remaining) {
        logStream.write(buf);
        logFileWrittenBytes += buf.length;
      } else {
        logStream.write(buf.subarray(0, remaining));
        logFileWrittenBytes += remaining;
        const capMb = Math.max(1, Math.round(maxLogBytes / (1024 * 1024)));
        logStream.write(`\n... [AGY SSD护盘：单次顺序日志已达 ${capMb}MB 上限，后续输出仅计数不落盘] ...\n`);
        logCapHit = true;
        closeLogStreamOnce();
      }
    } catch {
      logStream = null;
    }
  };

  const ensureLogFile = () => {
    if (logStream || logCapHit || !dataDir) return;
    try {
      const logDir = path.join(dataDir, 'slim_logs');
      fs.mkdirSync(logDir, { recursive: true });
      logFilePath = path.join(logDir, `cmd_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.log`);
      logStream = fs.createWriteStream(logFilePath, { encoding: 'utf8' });
      for (const c of initialPreLogChunks) {
        writeBoundedToLog(c);
      }
      initialPreLogChunks.length = 0;
      pruneOldLogs(logDir, 30);
    } catch {
      logStream = null;
      logFilePath = '';
    }
  };

  const onChunk = (buf) => {
    const b = Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf ?? ''), 'utf8');
    totalBytes += b.length;
    collector.push(b);
    if (totalBytes > SLIM_THRESHOLD_BYTES) {
      if (!logStream && !logCapHit) {
        ensureLogFile();
      }
      writeBoundedToLog(b);
    } else if (!logCapHit) {
      initialPreLogChunks.push(b);
    }
  };

  child.stdout?.on('data', onChunk);
  child.stderr?.on('data', onChunk);

  child.on('error', (err) => {
    process.stderr.write(`${err?.message || err}\n`);
    process.exit(1);
  });

  child.on('close', (code) => {
    const exitCode = Number.isInteger(code) ? code : 1;
    const finish = () => {
      const combined = collector.toText();
      const res = compressCommandOutput(combined, {
        logFilePath,
        exitCode,
        origTotalBytes: totalBytes,
        logCapHit,
        maxLogBytes,
      });
      recordSlimStats(dataDir, {
        slimmed: res.slimmed,
        origBytes: Math.max(totalBytes, res.origBytes),
        slimBytes: res.slimBytes,
        commandLine,
        logCapHit: res.logCapHit,
        longLineTruncatedCount: res.longLineTruncatedCount,
      });
      process.stdout.write(res.output);
      process.exit(exitCode);
    };
    if (logStream) {
      logStream.end(finish);
    } else if (closingLogStream && !closingLogStream.writableFinished) {
      let done = false;
      const runOnce = () => {
        if (done) return;
        done = true;
        finish();
      };
      closingLogStream.once('finish', runOnce);
      closingLogStream.once('close', runOnce);
      setTimeout(runOnce, 500).unref?.();
    } else {
      finish();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const specIdx = process.argv.indexOf('--spec');
  const specPath = specIdx >= 0 ? process.argv[specIdx + 1] : '';
  if (!specPath) {
    process.exit(0);
  }
  runFromSpec(specPath).catch(() => process.exit(1));
}
