/**
 * Cross-device Antigravity conversation export & import engine.
 *
 * Produces standard, zero-dependency `.agysess.zip` archives containing:
 *   - `manifest.json` (bundle schema v1, conversation & project catalog)
 *   - `conversations/<convId>/conversation.db` (WAL-checkpointed, integrity-verified SQLite snapshot)
 *   - `conversations/<convId>/summary.json` + `raw_summary.pb` (normalized to IDLE status)
 *   - `conversations/<convId>/fts.json` + `parents.json` (search & subagent hierarchy)
 *   - `conversations/<convId>/annotation.pbtxt` + `chapter_titles.pb` (titles, pins, stars, tags)
 *   - `conversations/<convId>/brain/...` (artifacts, uploads, transcripts — configurable mode)
 *   - `projects/<projectId>.json` (sanitized project metadata hint, never exporting permissionGrants)
 *
 * On import, safely handles cross-machine project/workspace remapping, ID conflict
 * resolution (`clone` / `skip` / `overwrite` with automatic backup), wire-level
 * protobuf rewriting (preserving unknown fields byte-for-byte), WAL-safe SQLite
 * transactions, and atomic `agyhub_summaries_proto.pb` synchronization.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { atomicWriteBuffer, atomicWriteJson } from './paths.mjs';
import { extractWorkspaceLabel } from './sessions.mjs';

export const BUNDLE_FORMAT = 'agy-session-bundle';
export const BUNDLE_VERSION = 1;
export const OUTSIDE_OF_PROJECT_ID = 'outside-of-project';
export const MAX_ARCHIVE_BYTES = 512 * 1024 * 1024; // 512 MB compressed cap
export const MAX_UNCOMPRESSED_BYTES = 1536 * 1024 * 1024; // 1.5 GB total extracted cap
export const MAX_ZIP_ENTRIES = 30_000;
export const MAX_UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB raw per chunk
export const VALID_BRAIN_MODES = new Set(['standard', 'full', 'slim']);
export const VALID_CONFLICT_POLICIES = new Set(['clone', 'skip', 'overwrite']);
export const VALID_TARGET_PROJECT_MODES = new Set(['auto', 'existing', 'keep_create']);

const SAFE_ID_RE = /^[a-zA-Z0-9._-]{1,128}$/;
const SAFE_TOKEN_RE = /^[a-zA-Z0-9_-]{8,96}$/;
const ALREADY_COMPRESSED_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif',
  '.zip', '.gz', '.br', '.zst', '.7z', '.rar',
  '.mp4', '.webm', '.mov', '.mp3', '.ogg', '.woff2', '.pdf',
]);
const STANDARD_BRAIN_SKIP_DIRS = new Set([
  'scratch',
  'browser_sandbox',
  'browser_evidence',
]);
const STANDARD_SYSGEN_SKIP_DIRS = new Set([
  'steps',
]);

// ============================================================================
// Pure-Node Zero-Dependency Standard ZIP Writer & Reader (File-Backed)
// ============================================================================

let crc32Table = null;
function computeCrc32(buf) {
  if (typeof zlib.crc32 === 'function') {
    return zlib.crc32(buf) >>> 0;
  }
  if (!crc32Table) {
    crc32Table = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
      let c = i;
      for (let k = 0; k < 8; k += 1) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      crc32Table[i] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = crc32Table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function encodeDosTimeDate(date = new Date()) {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

export function normalizeZipEntryName(rawName) {
  const cleaned = String(rawName || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('\x00') || cleaned.endsWith('/')) return '';
  const segments = cleaned.split('/');
  const safe = [];
  for (const seg of segments) {
    if (!seg || seg === '.') continue;
    if (seg === '..' || seg.includes(':')) return '';
    safe.push(seg);
  }
  return safe.join('/');
}

/**
 * Streaming file-backed standard ZIP writer (STORE + DEFLATE, UTF-8 names).
 */
export async function createZipFileWriter(outPath) {
  await fsp.mkdir(path.dirname(outPath), { recursive: true });
  const fh = await fsp.open(outPath, 'w');
  let offset = 0;
  let closed = false;
  const records = [];

  async function writeBuf(buf) {
    if (!buf || buf.length === 0) return;
    let pos = 0;
    while (pos < buf.length) {
      const { bytesWritten } = await fh.write(buf, pos, buf.length - pos);
      pos += bytesWritten;
      offset += bytesWritten;
    }
  }

  return {
    async addBuffer(rawName, rawBuf, { mtime = new Date(), compress = true } = {}) {
      if (closed) throw new Error('ZIP writer is already closed');
      const name = normalizeZipEntryName(rawName);
      if (!name) throw new Error(`Invalid ZIP entry name: ${rawName}`);
      if (records.length >= MAX_ZIP_ENTRIES) {
        throw new Error(`Archive exceeds max entry limit (${MAX_ZIP_ENTRIES})`);
      }
      const data = Buffer.isBuffer(rawBuf) ? rawBuf : Buffer.from(rawBuf);
      const nameBuf = Buffer.from(name, 'utf8');
      const crc = computeCrc32(data);
      const ext = path.extname(name).toLowerCase();
      const wantDeflate = Boolean(compress && data.length >= 64 && !ALREADY_COMPRESSED_EXTS.has(ext));
      let method = 0;
      let payload = data;
      if (wantDeflate) {
        const deflated = zlib.deflateRawSync(data, { level: 6 });
        if (deflated.length < data.length) {
          method = 8;
          payload = deflated;
        }
      }
      const { dosTime, dosDate } = encodeDosTimeDate(mtime instanceof Date ? mtime : new Date());
      const localHeaderOffset = offset;
      const flags = 0x0800; // UTF-8 filename encoding

      const localHeader = Buffer.alloc(30);
      localHeader.writeUInt32LE(0x04034b50, 0);
      localHeader.writeUInt16LE(20, 4); // version needed 2.0
      localHeader.writeUInt16LE(flags, 6);
      localHeader.writeUInt16LE(method, 8);
      localHeader.writeUInt16LE(dosTime, 10);
      localHeader.writeUInt16LE(dosDate, 12);
      localHeader.writeUInt32LE(crc, 14);
      localHeader.writeUInt32LE(payload.length, 18);
      localHeader.writeUInt32LE(data.length, 22);
      localHeader.writeUInt16LE(nameBuf.length, 26);
      localHeader.writeUInt16LE(0, 28); // extra len

      await writeBuf(localHeader);
      await writeBuf(nameBuf);
      await writeBuf(payload);

      records.push({
        name,
        nameBuf,
        crc,
        method,
        flags,
        dosTime,
        dosDate,
        compressedSize: payload.length,
        uncompressedSize: data.length,
        localHeaderOffset,
      });
    },

    async addFile(rawName, filePath, opts = {}) {
      const [buf, st] = await Promise.all([fsp.readFile(filePath), fsp.stat(filePath)]);
      await this.addBuffer(rawName, buf, { mtime: st.mtime, ...opts });
    },

    async finalize() {
      if (closed) return { entryCount: records.length, totalBytes: offset };
      closed = true;
      try {
        const cdStart = offset;
        for (const rec of records) {
          const cd = Buffer.alloc(46);
          cd.writeUInt32LE(0x02014b50, 0);
          cd.writeUInt16LE(20, 4); // version made by
          cd.writeUInt16LE(20, 6); // version needed
          cd.writeUInt16LE(rec.flags, 8);
          cd.writeUInt16LE(rec.method, 10);
          cd.writeUInt16LE(rec.dosTime, 12);
          cd.writeUInt16LE(rec.dosDate, 14);
          cd.writeUInt32LE(rec.crc, 16);
          cd.writeUInt32LE(rec.compressedSize, 20);
          cd.writeUInt32LE(rec.uncompressedSize, 24);
          cd.writeUInt16LE(rec.nameBuf.length, 28);
          cd.writeUInt16LE(0, 30); // extra len
          cd.writeUInt16LE(0, 32); // comment len
          cd.writeUInt16LE(0, 34); // disk start
          cd.writeUInt16LE(0, 36); // internal attrs
          cd.writeUInt32LE(0, 38); // external attrs
          cd.writeUInt32LE(rec.localHeaderOffset, 42);
          await writeBuf(cd);
          await writeBuf(rec.nameBuf);
        }
        const cdSize = offset - cdStart;
        const eocd = Buffer.alloc(22);
        eocd.writeUInt32LE(0x06054b50, 0);
        eocd.writeUInt16LE(0, 4);
        eocd.writeUInt16LE(0, 6);
        eocd.writeUInt16LE(Math.min(0xffff, records.length), 8);
        eocd.writeUInt16LE(Math.min(0xffff, records.length), 10);
        eocd.writeUInt32LE(cdSize, 12);
        eocd.writeUInt32LE(cdStart, 16);
        eocd.writeUInt16LE(0, 20);
        await writeBuf(eocd);
        return { entryCount: records.length, totalBytes: offset };
      } finally {
        await fh.close().catch(() => {});
      }
    },

    async abort() {
      if (closed) return;
      closed = true;
      await fh.close().catch(() => {});
      await fsp.rm(outPath, { force: true }).catch(() => {});
    },
  };
}

/**
 * File-backed random-access ZIP reader (reads Central Directory first without
 * loading the entire archive into memory; enforces Zip-Slip & zip-bomb guards).
 */
export async function openZipFileReader(zipPath) {
  const st = await fsp.stat(zipPath);
  if (!st.isFile() || st.size < 22) {
    throw new Error('无效的会话归档文件（文件过小或损坏）');
  }
  if (st.size > MAX_ARCHIVE_BYTES) {
    throw new Error(`会话归档体积超过上限（${Math.round(MAX_ARCHIVE_BYTES / (1024 * 1024))} MB）`);
  }

  const fh = await fsp.open(zipPath, 'r');
  try {
    const tailLen = Math.min(st.size, 65557);
    const tailBuf = Buffer.alloc(tailLen);
    await fh.read(tailBuf, 0, tailLen, st.size - tailLen);

    let eocdOffsetInTail = -1;
    for (let i = tailLen - 22; i >= 0; i -= 1) {
      if (tailBuf.readUInt32LE(i) === 0x06054b50) {
        const commentLen = tailBuf.readUInt16LE(i + 20);
        if (i + 22 + commentLen === tailLen) {
          eocdOffsetInTail = i;
          break;
        }
      }
    }
    if (eocdOffsetInTail < 0) {
      throw new Error('无法解析 ZIP 归档（未找到 EOCD 目录尾）');
    }

    const totalEntries = tailBuf.readUInt16LE(eocdOffsetInTail + 10);
    const cdSize = tailBuf.readUInt32LE(eocdOffsetInTail + 12);
    const cdOffset = tailBuf.readUInt32LE(eocdOffsetInTail + 16);
    if (cdOffset + cdSize > st.size) {
      throw new Error('ZIP 中央目录偏移越界，归档可能已截断');
    }
    if (totalEntries > MAX_ZIP_ENTRIES) {
      throw new Error(`归档内文件数量超过上限（${MAX_ZIP_ENTRIES}）`);
    }

    const cdBuf = Buffer.alloc(cdSize);
    await fh.read(cdBuf, 0, cdSize, cdOffset);

    const entries = new Map();
    let pos = 0;
    let totalUncompressed = 0;
    while (pos + 46 <= cdBuf.length) {
      if (cdBuf.readUInt32LE(pos) !== 0x02014b50) break;
      const method = cdBuf.readUInt16LE(pos + 10);
      const crc = cdBuf.readUInt32LE(pos + 16);
      const compressedSize = cdBuf.readUInt32LE(pos + 20);
      const uncompressedSize = cdBuf.readUInt32LE(pos + 24);
      const nameLen = cdBuf.readUInt16LE(pos + 28);
      const extraLen = cdBuf.readUInt16LE(pos + 30);
      const commentLen = cdBuf.readUInt16LE(pos + 32);
      const localHeaderOffset = cdBuf.readUInt32LE(pos + 42);
      if (pos + 46 + nameLen + extraLen + commentLen > cdBuf.length) {
        throw new Error('ZIP 中央目录项已截断');
      }
      const rawName = cdBuf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
      pos += 46 + nameLen + extraLen + commentLen;

      if (rawName.endsWith('/')) continue; // skip explicit directory markers
      const safeName = normalizeZipEntryName(rawName);
      if (!safeName) {
        throw new Error(`归档包含非法路径条目：${rawName.slice(0, 80)}`);
      }
      totalUncompressed += uncompressedSize;
      if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
        throw new Error('归档解压后总大小超过安全上限');
      }
      entries.set(safeName, {
        name: safeName,
        method,
        crc,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
      });
    }

    async function readEntryBuffer(entryName) {
      const rec = entries.get(entryName);
      if (!rec) return null;
      if (rec.method !== 0 && rec.method !== 8) {
        throw new Error(`不支持的 ZIP 压缩算法 (${rec.method})：${entryName}`);
      }
      const lh = Buffer.alloc(30);
      await fh.read(lh, 0, 30, rec.localHeaderOffset);
      if (lh.readUInt32LE(0) !== 0x04034b50) {
        throw new Error(`归档条目头损坏：${entryName}`);
      }
      const lhNameLen = lh.readUInt16LE(26);
      const lhExtraLen = lh.readUInt16LE(28);
      const dataOffset = rec.localHeaderOffset + 30 + lhNameLen + lhExtraLen;
      if (dataOffset + rec.compressedSize > st.size) {
        throw new Error(`归档条目数据越界：${entryName}`);
      }
      const compBuf = Buffer.alloc(rec.compressedSize);
      if (rec.compressedSize > 0) {
        await fh.read(compBuf, 0, rec.compressedSize, dataOffset);
      }
      const out = rec.method === 0
        ? compBuf
        : zlib.inflateRawSync(compBuf, { maxOutputLength: Math.max(rec.uncompressedSize + 1024, 1024) });
      if (out.length !== rec.uncompressedSize) {
        throw new Error(`归档条目解压长度不匹配：${entryName}`);
      }
      if (computeCrc32(out) !== rec.crc) {
        throw new Error(`归档条目 CRC 校验失败：${entryName}`);
      }
      return out;
    }

    return {
      sizeBytes: st.size,
      totalUncompressed,
      entries,
      has(name) {
        return entries.has(name);
      },
      listByPrefix(prefix) {
        const res = [];
        for (const key of entries.keys()) {
          if (key.startsWith(prefix)) res.push(key);
        }
        return res;
      },
      readBuffer: readEntryBuffer,
      async readJson(name) {
        const buf = await readEntryBuffer(name);
        if (!buf) return null;
        return JSON.parse(buf.toString('utf8'));
      },
      async close() {
        await fh.close().catch(() => {});
      },
    };
  } catch (err) {
    await fh.close().catch(() => {});
    throw err;
  }
}

// ============================================================================
// Wire-Level Protobuf Reader / Rewriter (Preserves All Unknown Fields Intact)
// ============================================================================

function encodeVarint(num) {
  let n = typeof num === 'bigint' ? num : BigInt(Math.max(0, Math.trunc(Number(num) || 0)));
  const out = [];
  do {
    let byte = Number(n & 0x7fn);
    n >>= 7n;
    if (n > 0n) byte |= 0x80;
    out.push(byte);
  } while (n > 0n);
  return Buffer.from(out);
}

function encodeProtoField(fieldNum, wireType, payload) {
  const tag = encodeVarint((BigInt(fieldNum) << 3n) | BigInt(wireType));
  if (wireType === 0) {
    return Buffer.concat([tag, encodeVarint(payload)]);
  }
  if (wireType === 2) {
    const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload ?? ''), 'utf8');
    return Buffer.concat([tag, encodeVarint(buf.length), buf]);
  }
  return Buffer.concat([tag, Buffer.isBuffer(payload) ? payload : Buffer.alloc(0)]);
}

/**
 * Parse raw protobuf bytes into lossless raw chunks [{ field, wire, raw, val?, buf? }].
 */
export function parseProtoWireFields(rawBuf) {
  if (!rawBuf || rawBuf.length === 0) return [];
  const buf = Buffer.isBuffer(rawBuf) ? rawBuf : Buffer.from(rawBuf);
  const fields = [];
  let pos = 0;
  while (pos < buf.length) {
    const start = pos;
    let tag = 0n;
    let shift = 0n;
    while (pos < buf.length) {
      const b = buf[pos++];
      tag |= BigInt(b & 0x7f) << shift;
      if (!(b & 0x80)) break;
      shift += 7n;
      if (shift > 63n) return fields;
    }
    const field = Number(tag >> 3n);
    const wire = Number(tag & 7n);
    if (field <= 0) break;

    if (wire === 0) {
      let val = 0n;
      let s = 0n;
      while (pos < buf.length) {
        const b = buf[pos++];
        val |= BigInt(b & 0x7f) << s;
        if (!(b & 0x80)) break;
        s += 7n;
        if (s > 63n) break;
      }
      fields.push({ field, wire, val, raw: buf.subarray(start, pos) });
    } else if (wire === 1) {
      if (pos + 8 > buf.length) break;
      const sub = buf.subarray(pos, pos + 8);
      pos += 8;
      fields.push({ field, wire, buf: sub, raw: buf.subarray(start, pos) });
    } else if (wire === 2) {
      let len = 0n;
      let s = 0n;
      while (pos < buf.length) {
        const b = buf[pos++];
        len |= BigInt(b & 0x7f) << s;
        if (!(b & 0x80)) break;
        s += 7n;
        if (s > 35n) break;
      }
      const nLen = Number(len);
      if (!Number.isFinite(nLen) || nLen < 0 || pos + nLen > buf.length) break;
      const sub = buf.subarray(pos, pos + nLen);
      pos += nLen;
      fields.push({ field, wire, buf: sub, raw: buf.subarray(start, pos) });
    } else if (wire === 5) {
      if (pos + 4 > buf.length) break;
      const sub = buf.subarray(pos, pos + 4);
      pos += 4;
      fields.push({ field, wire, buf: sub, raw: buf.subarray(start, pos) });
    } else {
      break;
    }
  }
  return fields;
}

function buildWorkspaceMsgBytes(rawUri) {
  // Matches Antigravity workspace entry message: { #1: uri (string), #3: empty }
  return encodeProtoField(1, 2, rawUri);
}

/**
 * Convert a local filesystem path or file:// URI into Antigravity's pair of
 * (encodedUri for JSON/field #7, rawUri for protobuf workspace #1/#9).
 */
export function normalizeWorkspaceUriPair(rawInput) {
  const s = String(rawInput || '').trim();
  if (!s) return null;
  let encodedUri = '';
  if (/^file:\/\//i.test(s)) {
    try {
      const fsPath = fileURLToPath(s);
      encodedUri = pathToFileURL(fsPath).href;
    } catch {
      encodedUri = s;
    }
  } else {
    try {
      encodedUri = pathToFileURL(path.resolve(s)).href;
    } catch {
      return null;
    }
  }
  // Antigravity stores Windows drive letter lowercase + %3A in encodedUri (file:///d%3A/...)
  // and unencoded drive colon in rawUri (file:///d:/...).
  encodedUri = encodedUri.replace(/^file:\/\/\/([A-Za-z]):/i, (_, d) => `file:///${d.toLowerCase()}%3A`);
  const rawUri = encodedUri.replace(/^file:\/\/\/([A-Za-z])%3A/i, (_, d) => `file:///${d.toLowerCase()}:`);
  return { encodedUri, rawUri };
}

/**
 * Rewrite Antigravity TrajectoryMetadata protobuf bytes (`trajectory_metadata_blob`
 * and `raw_summary.#17`), preserving every other field byte-for-byte.
 */
export function rewriteTrajectoryMetadataProto(rawBuf, { convId, projectId, workspacePairs } = {}) {
  const fields = parseProtoWireFields(rawBuf);
  const kept = [];
  for (const f of fields) {
    if (convId !== undefined && f.field === 6 && f.wire === 2) continue;
    if (projectId !== undefined && f.field === 18 && f.wire === 2) continue;
    if (workspacePairs !== undefined && (f.field === 1 || f.field === 7) && f.wire === 2) continue;
    kept.push(f.raw);
  }
  if (workspacePairs !== undefined) {
    for (const pair of workspacePairs) {
      if (pair?.rawUri) kept.push(encodeProtoField(1, 2, buildWorkspaceMsgBytes(pair.rawUri)));
    }
    if (workspacePairs[0]?.encodedUri) {
      kept.push(encodeProtoField(7, 2, workspacePairs[0].encodedUri));
    }
  }
  if (convId !== undefined && convId) {
    kept.push(encodeProtoField(6, 2, convId));
  }
  if (projectId !== undefined && projectId) {
    kept.push(encodeProtoField(18, 2, projectId));
  }
  return Buffer.concat(kept);
}

/**
 * Rewrite Antigravity CascadeTrajectorySummary protobuf bytes (`conversation_summaries.raw_summary`
 * and `agyhub_summaries_proto.pb` value), normalizing run status to IDLE (#5 = 1) and updating
 * convId / projectId / workspace URIs / optional title cleanly.
 */
export function rewriteRawSummaryProto(rawBuf, { title, convId, projectId, workspacePairs, forceIdle = true } = {}) {
  const fields = parseProtoWireFields(rawBuf);
  const kept = [];
  let hasEmbeddedMeta = false;

  for (const f of fields) {
    if (title !== undefined && f.field === 1 && f.wire === 2) continue;
    if (forceIdle && f.field === 5 && f.wire === 0) continue;
    if (workspacePairs !== undefined && f.field === 9 && f.wire === 2) continue;
    if (f.field === 17 && f.wire === 2) {
      hasEmbeddedMeta = true;
      const rewrittenMeta = rewriteTrajectoryMetadataProto(f.buf, { convId, projectId, workspacePairs });
      kept.push(encodeProtoField(17, 2, rewrittenMeta));
      continue;
    }
    kept.push(f.raw);
  }
  if (title !== undefined) {
    kept.push(encodeProtoField(1, 2, title));
  }
  if (forceIdle) {
    kept.push(encodeProtoField(5, 0, 1)); // CASCADE_RUN_STATUS_IDLE
  }
  if (workspacePairs !== undefined) {
    for (const pair of workspacePairs) {
      if (pair?.rawUri) kept.push(encodeProtoField(9, 2, buildWorkspaceMsgBytes(pair.rawUri)));
    }
  }
  if (!hasEmbeddedMeta && (convId || projectId || (workspacePairs && workspacePairs.length > 0))) {
    const builtMeta = rewriteTrajectoryMetadataProto(Buffer.alloc(0), { convId, projectId, workspacePairs });
    kept.push(encodeProtoField(17, 2, builtMeta));
  }
  return Buffer.concat(kept);
}

/**
 * Upsert one or more `(convId -> rawSummaryBuf)` entries into `agyhub_summaries_proto.pb`
 * while preserving all existing entries and clearing any stale tombstone in field #2.
 */
export async function upsertAgyHubSummariesProto(protoPath, entriesMap) {
  if (!protoPath || !entriesMap || entriesMap.size === 0) return false;
  if (!fs.existsSync(protoPath)) return false;

  const origBuf = await fsp.readFile(protoPath);
  const parsed = parseProtoWireFields(origBuf);
  const targetIds = new Set(entriesMap.keys());
  const kept = [];

  for (const f of parsed) {
    if ((f.field === 1 || f.field === 2) && f.wire === 2) {
      const inner = parseProtoWireFields(f.buf);
      const keyField = inner.find((x) => x.field === 1 && x.wire === 2);
      const entryId = keyField ? keyField.buf.toString('utf8') : '';
      if (entryId && targetIds.has(entryId)) {
        continue; // replace old summary (#1) or clear tombstone (#2)
      }
    }
    kept.push(f.raw);
  }

  for (const [convId, rawSummaryBuf] of entriesMap.entries()) {
    if (!convId || !rawSummaryBuf || rawSummaryBuf.length === 0) continue;
    const mapEntry = Buffer.concat([
      encodeProtoField(1, 2, convId),
      encodeProtoField(2, 2, rawSummaryBuf),
    ]);
    kept.push(encodeProtoField(1, 2, mapEntry));
  }

  await atomicWriteBuffer(protoPath, Buffer.concat(kept));
  return true;
}

// ============================================================================
// Local Projects & Conversation Discovery
// ============================================================================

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

function parseWorkspaceUrisColumn(raw) {
  if (!raw || typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    } catch {
      return [trimmed];
    }
  }
  return trimmed.split(/[\r\n,;]+/).map((s) => s.trim()).filter(Boolean);
}

function extractProjectFolderUris(projObj) {
  const uris = [];
  const resources = projObj?.projectResources?.resources;
  if (Array.isArray(resources)) {
    for (const r of resources) {
      const uri = r?.folderUri || r?.gitFolder?.folderUri || '';
      if (typeof uri === 'string' && uri.trim()) uris.push(uri.trim());
    }
  }
  return [...new Set(uris)];
}

/**
 * List local Antigravity projects from `<geminiConfigDir>/projects/*.json`.
 * Excludes internal plugin sidecar projects (`proj.sidecar`) and always ensures
 * `outside-of-project` is available as a safe universal target.
 */
export async function listLocalProjects(geminiConfigDir) {
  const projectsDir = geminiConfigDir ? path.join(geminiConfigDir, 'projects') : '';
  const items = [];
  let hasOutside = false;

  if (projectsDir && fs.existsSync(projectsDir)) {
    const files = await fsp.readdir(projectsDir).catch(() => []);
    for (const fname of files) {
      if (!fname.endsWith('.json')) continue;
      const fp = path.join(projectsDir, fname);
      try {
        const raw = JSON.parse(await fsp.readFile(fp, 'utf8'));
        const id = String(raw?.id || fname.slice(0, -5)).trim();
        if (!id || !SAFE_ID_RE.test(id)) continue;
        if (raw?.sidecar && typeof raw.sidecar === 'object' && Object.keys(raw.sidecar).length > 0) {
          continue; // skip internal plugin sidecar projects
        }
        const folderUris = extractProjectFolderUris(raw);
        const name = String(raw?.name || '').trim() || extractWorkspaceLabel(folderUris[0] || '') || id;
        if (id === OUTSIDE_OF_PROJECT_ID) hasOutside = true;
        items.push({
          id,
          name,
          folderUris,
          workspaceLabel: extractWorkspaceLabel(folderUris[0] || ''),
          isWorkspaceOnly: Boolean(raw?.isWorkspaceOnly),
        });
      } catch {
        // Ignore malformed project JSON
      }
    }
  }

  if (!hasOutside) {
    items.push({
      id: OUTSIDE_OF_PROJECT_ID,
      name: 'Outside of Project',
      folderUris: [],
      workspaceLabel: '',
      isWorkspaceOnly: false,
    });
  }

  items.sort((a, b) => {
    if (a.id === OUTSIDE_OF_PROJECT_ID) return 1;
    if (b.id === OUTSIDE_OF_PROJECT_ID) return -1;
    return a.name.localeCompare(b.name, 'zh-CN');
  });
  return items;
}

function getTransferDirs(paths) {
  const base = path.join(paths.pluginDataDir, 'session_transfers');
  return {
    base,
    exportsDir: path.join(base, 'exports'),
    uploadsDir: path.join(base, 'uploads'),
    backupsDir: path.join(base, 'backups'),
  };
}

function resolveSummariesDbPath(paths) {
  return paths?.summariesDbPath || paths?.summariesDb || path.join(paths.appDataDir, 'conversation_summaries.db');
}

function openSqliteRetry(dbPath, opts = {}, attempts = 4) {
  let lastErr;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return new DatabaseSync(dbPath, { timeout: 4000, ...opts });
    } catch (err) {
      lastErr = err;
      if (!String(err?.message || '').includes('SQLITE_BUSY') || i === attempts - 1) {
        throw err;
      }
      const waitUntil = Date.now() + 60 * (i + 1);
      while (Date.now() < waitUntil) { /* brief busy retry */ }
    }
  }
  throw lastErr;
}

async function computeDirStats(dirPath, { maxDepth = 6 } = {}) {
  let bytes = 0;
  let files = 0;
  const walk = async (cur, depth) => {
    if (depth > maxDepth) return;
    let ents;
    try {
      ents = await fsp.readdir(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of ents) {
      const fp = path.join(cur, ent.name);
      if (ent.isSymbolicLink()) continue;
      if (ent.isDirectory()) {
        await walk(fp, depth + 1);
      } else if (ent.isFile()) {
        const st = await fsp.stat(fp).catch(() => null);
        if (st) {
          bytes += st.size;
          files += 1;
        }
      }
    }
  };
  await walk(dirPath, 0);
  return { bytes, files };
}

/**
 * List all local top-level conversations available for export, along with local projects.
 */
export async function listExportableConversations(paths, { limit = 500 } = {}) {
  const summariesDbPath = resolveSummariesDbPath(paths);
  const localProjects = await listLocalProjects(paths.geminiConfigDir);
  const projectMap = new Map(localProjects.map((p) => [p.id, p]));

  if (!summariesDbPath || !fs.existsSync(summariesDbPath)) {
    return { ok: true, conversations: [], localProjects };
  }

  let db = null;
  let rows = [];
  const childCountByParent = new Map();
  try {
    db = openSqliteRetry(summariesDbPath, { readOnly: true });
    const cols = new Set(
      db.prepare('PRAGMA table_info(conversation_summaries)').all().map((c) => c.name),
    );
    const selectCols = [
      'conversation_id',
      cols.has('title') ? 'title' : `'' AS title`,
      cols.has('preview') ? 'preview' : `'' AS preview`,
      cols.has('step_count') ? 'step_count' : `0 AS step_count`,
      cols.has('last_modified_time') ? 'last_modified_time' : `'' AS last_modified_time`,
      cols.has('workspace_uris') ? 'workspace_uris' : `'' AS workspace_uris`,
      cols.has('status') ? 'status' : `'' AS status`,
      cols.has('project_id') ? 'project_id' : `'' AS project_id`,
      cols.has('parent_conversation_id') ? 'parent_conversation_id' : `'' AS parent_conversation_id`,
      cols.has('killed') ? 'killed' : `0 AS killed`,
    ];
    const whereClause = [
      cols.has('parent_conversation_id') ? `COALESCE(parent_conversation_id, '') = ''` : '1=1',
      cols.has('killed') ? `COALESCE(killed, 0) = 0` : '1=1',
    ].join(' AND ');
    rows = db
      .prepare(
        `SELECT ${selectCols.join(', ')}
         FROM conversation_summaries
         WHERE ${whereClause}
         ORDER BY last_modified_time DESC
         LIMIT ?`,
      )
      .all(Math.max(1, Math.min(2000, Number(limit) || 500)));

    if (cols.has('parent_conversation_id')) {
      const childCounts = db
        .prepare(
          `SELECT parent_conversation_id, COUNT(*) AS cnt
           FROM conversation_summaries
           WHERE COALESCE(parent_conversation_id, '') != ''
           GROUP BY parent_conversation_id`,
        )
        .all();
      for (const c of childCounts) {
        if (c?.parent_conversation_id) {
          childCountByParent.set(String(c.parent_conversation_id), Number(c.cnt || 0));
        }
      }
    }
  } finally {
    db?.close();
  }

  const conversations = [];
  for (const r of rows) {
    const id = String(r.conversation_id || '').trim();
    if (!id || !SAFE_ID_RE.test(id)) continue;
    const dbPath = path.join(paths.conversationsDir, `${id}.db`);
    const walPath = `${dbPath}-wal`;
    const dbStat = await fsp.stat(dbPath).catch(() => null);
    const walStat = await fsp.stat(walPath).catch(() => null);
    const dbBytes = (dbStat?.size || 0) + (walStat?.size || 0);
    const brainPath = path.join(paths.brainDir, id);
    const hasBrain = fs.existsSync(brainPath);
    const title =
      (typeof r.title === 'string' && r.title.trim()) ||
      (typeof r.preview === 'string' && r.preview.trim().slice(0, 60)) ||
      id.slice(0, 8);
    const projectId = String(r.project_id || '').trim() || OUTSIDE_OF_PROJECT_ID;
    const proj = projectMap.get(projectId);
    const workspace = extractWorkspaceLabel(r.workspace_uris || '') || proj?.workspaceLabel || '';
    conversations.push({
      id,
      title,
      stepCount: Number(r.step_count || 0),
      modifiedMs: parseTimestampMs(r.last_modified_time),
      projectId,
      projectName: proj?.name || (projectId === OUTSIDE_OF_PROJECT_ID ? 'Outside of Project' : workspace || projectId.slice(0, 8)),
      workspace,
      childCount: childCountByParent.get(id) || 0,
      hasDb: Boolean(dbStat?.isFile()),
      hasBrain,
      dbBytes,
    });
  }

  return { ok: true, conversations, localProjects };
}

// ============================================================================
// Safe Export Engine (WAL Checkpoint Snapshot -> .agysess.zip)
// ============================================================================

/**
 * Create a self-contained, WAL-checkpointed, integrity-verified copy of a live
 * Antigravity `conversations/<convId>.db` without ever modifying or locking the live file.
 */
async function snapshotConversationDb(srcDbPath, destDbPath) {
  await fsp.mkdir(path.dirname(destDbPath), { recursive: true });
  await fsp.copyFile(srcDbPath, destDbPath);
  for (const suffix of ['-wal', '-shm']) {
    const srcSide = `${srcDbPath}${suffix}`;
    if (fs.existsSync(srcSide)) {
      await fsp.copyFile(srcSide, `${destDbPath}${suffix}`).catch(() => {});
    }
  }
  let db = null;
  try {
    db = new DatabaseSync(destDbPath, { timeout: 5000 });
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    db.exec('PRAGMA journal_mode=DELETE;');
    const check = db.prepare('PRAGMA quick_check;').get();
    const okVal = check ? Object.values(check)[0] : '';
    if (String(okVal).toLowerCase() !== 'ok') {
      throw new Error(`SQLite quick_check failed: ${okVal}`);
    }
  } finally {
    db?.close();
  }
  await fsp.rm(`${destDbPath}-wal`, { force: true }).catch(() => {});
  await fsp.rm(`${destDbPath}-shm`, { force: true }).catch(() => {});
}

async function addBrainDirectoryToZip(zip, brainDir, zipPrefix, brainMode) {
  if (!brainDir || !fs.existsSync(brainDir) || brainMode === 'slim') {
    return { files: 0, bytes: 0 };
  }
  let files = 0;
  let bytes = 0;

  const walk = async (curDir, relParts) => {
    let ents;
    try {
      ents = await fsp.readdir(curDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of ents) {
      if (ent.isSymbolicLink()) continue;
      const name = ent.name;
      if (brainMode === 'standard') {
        if (relParts.length === 0 && STANDARD_BRAIN_SKIP_DIRS.has(name)) continue;
        if (relParts.length === 1 && relParts[0] === '.system_generated' && STANDARD_SYSGEN_SKIP_DIRS.has(name)) {
          continue;
        }
      }
      const fullPath = path.join(curDir, name);
      const nextRel = [...relParts, name];
      if (ent.isDirectory()) {
        await walk(fullPath, nextRel);
      } else if (ent.isFile()) {
        const st = await fsp.stat(fullPath).catch(() => null);
        if (!st) continue;
        // Skip absurdly huge single temp artifacts (>128MB) in standard mode
        if (brainMode === 'standard' && st.size > 128 * 1024 * 1024) continue;
        const entryName = `${zipPrefix}/${nextRel.join('/')}`;
        await zip.addFile(entryName, fullPath);
        files += 1;
        bytes += st.size;
      }
    }
  };

  await walk(brainDir, []);
  return { files, bytes };
}

async function pruneOldArtifacts(dirPath, { keepLatest = 10, maxAgeMs = 24 * 3600 * 1000 } = {}) {
  if (!dirPath || !fs.existsSync(dirPath)) return;
  const ents = await fsp.readdir(dirPath, { withFileTypes: true }).catch(() => []);
  const items = [];
  for (const ent of ents) {
    if (!ent.isFile()) continue;
    const fp = path.join(dirPath, ent.name);
    const st = await fsp.stat(fp).catch(() => null);
    if (st) items.push({ fp, mtimeMs: st.mtimeMs });
  }
  items.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const now = Date.now();
  for (let i = 0; i < items.length; i += 1) {
    if (i >= keepLatest || now - items[i].mtimeMs > maxAgeMs) {
      await fsp.rm(items[i].fp, { force: true }).catch(() => {});
    }
  }
}

function buildExportFilename(selectedTitles, count) {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  if (count === 1 && selectedTitles[0]) {
    const clean = selectedTitles[0]
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 32);
    if (clean) return `agy-session-${clean}-${stamp}.agysess.zip`;
  }
  return `agy-sessions-${count}items-${stamp}.agysess.zip`;
}

/**
 * Export one or more local Antigravity conversations into a portable `.agysess.zip` archive.
 */
export async function exportConversationsBundle(
  paths,
  {
    conversationIds = [],
    brainMode = 'standard',
    includeSubagents = true,
    pluginVersion = '',
  } = {},
) {
  const cleanIds = [
    ...new Set(
      (Array.isArray(conversationIds) ? conversationIds : [])
        .map((id) => String(id || '').trim())
        .filter((id) => id && SAFE_ID_RE.test(id)),
    ),
  ];
  if (cleanIds.length === 0) {
    return { ok: false, status: 400, error: '请至少选择一条要导出的会话' };
  }
  const resolvedBrainMode = VALID_BRAIN_MODES.has(brainMode) ? brainMode : 'standard';
  const summariesDbPath = resolveSummariesDbPath(paths);
  const { exportsDir } = getTransferDirs(paths);
  await fsp.mkdir(exportsDir, { recursive: true });
  await pruneOldArtifacts(exportsDir, { keepLatest: 12 }).catch(() => {});

  const localProjects = await listLocalProjects(paths.geminiConfigDir);
  const projectMap = new Map(localProjects.map((p) => [p.id, p]));

  // 1. Query summary rows + recursive child subagents + FTS + parent mappings
  const summaryById = new Map();
  const ftsById = new Map();
  const parentsById = new Map();
  const childIdsByRoot = new Map();

  if (summariesDbPath && fs.existsSync(summariesDbPath)) {
    const db = openSqliteRetry(summariesDbPath, { readOnly: true });
    try {
      const hasTable = (tbl) =>
        Boolean(db.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name=?`).get(tbl));
      const hasFts = hasTable('conversations_fts');
      const hasParents = hasTable('conversation_parents');

      const loadSummary = (cid) =>
        db.prepare('SELECT * FROM conversation_summaries WHERE conversation_id = ?').get(cid);

      const queue = [...cleanIds];
      const visited = new Set();
      while (queue.length > 0) {
        const curId = queue.shift();
        if (visited.has(curId)) continue;
        visited.add(curId);
        const row = loadSummary(curId);
        if (row) summaryById.set(curId, row);

        if (includeSubagents) {
          let childRows = [];
          try {
            childRows = db
              .prepare('SELECT conversation_id FROM conversation_summaries WHERE parent_conversation_id = ?')
              .all(curId);
          } catch {
            childRows = [];
          }
          for (const cr of childRows) {
            const chId = String(cr?.conversation_id || '').trim();
            if (chId && SAFE_ID_RE.test(chId) && !visited.has(chId)) {
              queue.push(chId);
              if (!childIdsByRoot.has(curId)) childIdsByRoot.set(curId, []);
              childIdsByRoot.get(curId).push(chId);
            }
          }
        }
      }

      for (const cid of visited) {
        if (hasFts) {
          try {
            const ftsRows = db
              .prepare(
                `SELECT conversation_id, chunk_index, chunk_first_step, chunk_last_step,
                        last_modified_time, step_count, last_step_created_at, archived,
                        user_step_byte_offsets, agent_step_byte_offsets,
                        title, workspace, project, user_body, agent_body
                 FROM conversations_fts
                 WHERE conversation_id = ?`,
              )
              .all(cid);
            if (ftsRows.length > 0) ftsById.set(cid, ftsRows);
          } catch {
            // Optional FTS schema differences
          }
        }
        if (hasParents) {
          try {
            const pRow = db
              .prepare('SELECT conversation_id, parent_id FROM conversation_parents WHERE conversation_id = ?')
              .get(cid);
            if (pRow) parentsById.set(cid, pRow);
          } catch {
            // Optional table
          }
        }
      }
    } finally {
      db.close();
    }
  }

  // Collect all conversation IDs to bundle (selected top-level + discovered subagents)
  const allBundleIds = [...cleanIds];
  const bundleIdSet = new Set(cleanIds);
  if (includeSubagents) {
    const walkChildren = (pid) => {
      for (const ch of childIdsByRoot.get(pid) || []) {
        if (!bundleIdSet.has(ch)) {
          bundleIdSet.add(ch);
          allBundleIds.push(ch);
          walkChildren(ch);
        }
      }
    };
    for (const rootId of cleanIds) walkChildren(rootId);
  }

  // Ensure at least one conversation actually has local data (db or summary)
  const validBundleIds = allBundleIds.filter((cid) => {
    const dbPath = path.join(paths.conversationsDir, `${cid}.db`);
    return summaryById.has(cid) || fs.existsSync(dbPath);
  });
  if (validBundleIds.length === 0) {
    return { ok: false, status: 404, error: '未找到所选会话的本地数据文件' };
  }

  const exportId = `exp_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
  const selectedTitles = cleanIds.map((id) => {
    const row = summaryById.get(id);
    return (typeof row?.title === 'string' && row.title.trim()) || '';
  });
  const filename = buildExportFilename(selectedTitles, cleanIds.length);
  const outZipPath = path.join(exportsDir, `${exportId}__${filename}`);
  const stageDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'agy-sess-export-'));

  const zip = await createZipFileWriter(outZipPath);
  const manifestConversations = [];
  const referencedProjectIds = new Set();
  let totalBrainFiles = 0;
  let totalDbBytes = 0;

  try {
    for (const cid of validBundleIds) {
      const prefix = `conversations/${cid}`;
      const row = summaryById.get(cid) || null;
      const isTopLevel = cleanIds.includes(cid);

      // 1. WAL-safe SQLite DB snapshot
      const srcDbPath = path.join(paths.conversationsDir, `${cid}.db`);
      let hasDb = false;
      let dbSize = 0;
      if (fs.existsSync(srcDbPath)) {
        const tmpDb = path.join(stageDir, `${cid}.db`);
        await snapshotConversationDb(srcDbPath, tmpDb);
        const st = await fsp.stat(tmpDb);
        dbSize = st.size;
        totalDbBytes += dbSize;
        await zip.addFile(`${prefix}/conversation.db`, tmpDb);
        await fsp.rm(tmpDb, { force: true }).catch(() => {});
        hasDb = true;
      }

      // 2. Summary metadata + normalized IDLE raw_summary.pb
      let normalizedRawSummary = null;
      let summaryPayload = null;
      if (row) {
        const cleanSummary = { ...row };
        delete cleanSummary.raw_summary;
        cleanSummary.status = 'CASCADE_RUN_STATUS_IDLE';
        cleanSummary.not_fully_idle = 0;
        summaryPayload = cleanSummary;
        await zip.addBuffer(
          `${prefix}/summary.json`,
          Buffer.from(JSON.stringify(cleanSummary, null, 2), 'utf8'),
        );
        if (row.raw_summary && row.raw_summary.length > 0) {
          normalizedRawSummary = rewriteRawSummaryProto(Buffer.from(row.raw_summary), { forceIdle: true });
          await zip.addBuffer(`${prefix}/raw_summary.pb`, normalizedRawSummary);
        }
      }

      // 3. FTS & parent map
      if (ftsById.has(cid)) {
        await zip.addBuffer(
          `${prefix}/fts.json`,
          Buffer.from(JSON.stringify(ftsById.get(cid)), 'utf8'),
        );
      }
      if (parentsById.has(cid)) {
        await zip.addBuffer(
          `${prefix}/parents.json`,
          Buffer.from(JSON.stringify(parentsById.get(cid)), 'utf8'),
        );
      }

      // 4. Annotation (.pbtxt) & chapter_titles (.pb)
      const annPath = path.join(paths.appDataDir, 'annotations', `${cid}.pbtxt`);
      let hasAnnotation = false;
      if (fs.existsSync(annPath)) {
        await zip.addFile(`${prefix}/annotation.pbtxt`, annPath);
        hasAnnotation = true;
      }
      const chapPath = path.join(paths.appDataDir, 'chapter_titles', `${cid}.pb`);
      let hasChapterTitles = false;
      if (fs.existsSync(chapPath)) {
        await zip.addFile(`${prefix}/chapter_titles.pb`, chapPath);
        hasChapterTitles = true;
      }

      // 5. Brain folder
      const brainDir = path.join(paths.brainDir, cid);
      const brainStats = await addBrainDirectoryToZip(zip, brainDir, `${prefix}/brain`, resolvedBrainMode);
      totalBrainFiles += brainStats.files;

      const projectId = String(summaryPayload?.project_id || '').trim() || OUTSIDE_OF_PROJECT_ID;
      referencedProjectIds.add(projectId);
      const projMeta = projectMap.get(projectId);
      const workspaceUris = parseWorkspaceUrisColumn(summaryPayload?.workspace_uris || '');
      const title =
        (typeof summaryPayload?.title === 'string' && summaryPayload.title.trim()) ||
        (typeof summaryPayload?.preview === 'string' && summaryPayload.preview.trim().slice(0, 60)) ||
        cid.slice(0, 8);

      manifestConversations.push({
        id: cid,
        isTopLevel,
        parentConversationId: String(summaryPayload?.parent_conversation_id || '').trim(),
        title,
        stepCount: Number(summaryPayload?.step_count || 0),
        modifiedMs: parseTimestampMs(summaryPayload?.last_modified_time),
        sourceProjectId: projectId,
        sourceProjectName:
          projMeta?.name ||
          (projectId === OUTSIDE_OF_PROJECT_ID ? 'Outside of Project' : extractWorkspaceLabel(workspaceUris[0] || '') || projectId.slice(0, 8)),
        sourceWorkspaceUris: workspaceUris,
        sourceWorkspaceLabel: extractWorkspaceLabel(workspaceUris[0] || '') || projMeta?.workspaceLabel || '',
        hasDb,
        dbBytes: dbSize,
        hasSummary: Boolean(summaryPayload),
        hasRawSummary: Boolean(normalizedRawSummary),
        hasFts: ftsById.has(cid),
        hasAnnotation,
        hasChapterTitles,
        hasBrain: brainStats.files > 0,
        brainFileCount: brainStats.files,
        brainBytes: brainStats.bytes,
      });
    }

    // 6. Export sanitized source project hints (NEVER export permissionGrants)
    const manifestProjects = [];
    for (const pid of referencedProjectIds) {
      const p = projectMap.get(pid);
      const sanitized = {
        id: pid,
        name: p?.name || (pid === OUTSIDE_OF_PROJECT_ID ? 'Outside of Project' : pid),
        folderUris: Array.isArray(p?.folderUris) ? p.folderUris : [],
        workspaceLabel: p?.workspaceLabel || '',
        isWorkspaceOnly: Boolean(p?.isWorkspaceOnly),
      };
      manifestProjects.push(sanitized);
      if (pid !== OUTSIDE_OF_PROJECT_ID && SAFE_ID_RE.test(pid)) {
        await zip.addBuffer(
          `projects/${pid}.json`,
          Buffer.from(JSON.stringify(sanitized, null, 2), 'utf8'),
        );
      }
    }

    const manifest = {
      format: BUNDLE_FORMAT,
      version: BUNDLE_VERSION,
      exportedAt: new Date().toISOString(),
      sourcePlatform: process.platform,
      pluginVersion: String(pluginVersion || ''),
      brainMode: resolvedBrainMode,
      includeSubagents: Boolean(includeSubagents),
      conversations: manifestConversations,
      projects: manifestProjects,
    };
    await zip.addBuffer('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));

    const finalized = await zip.finalize();
    const topCount = manifestConversations.filter((c) => c.isTopLevel).length;
    const childCount = manifestConversations.length - topCount;

    return {
      ok: true,
      exportId,
      filename,
      filePath: outZipPath,
      sizeBytes: finalized.totalBytes,
      entryCount: finalized.entryCount,
      stats: {
        topLevelCount: topCount,
        subagentCount: childCount,
        totalConversations: manifestConversations.length,
        totalDbBytes,
        totalBrainFiles,
        brainMode: resolvedBrainMode,
      },
    };
  } catch (err) {
    await zip.abort();
    throw err;
  } finally {
    await fsp.rm(stageDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Resolve an exported archive safely by `exportId` inside `<pluginDataDir>/session_transfers/exports`.
 */
export async function resolveExportFileById(paths, exportId) {
  const cleanId = String(exportId || '').trim();
  if (!SAFE_TOKEN_RE.test(cleanId)) return null;
  const { exportsDir } = getTransferDirs(paths);
  if (!fs.existsSync(exportsDir)) return null;
  const files = await fsp.readdir(exportsDir).catch(() => []);
  const prefix = `${cleanId}__`;
  const match = files.find((f) => f.startsWith(prefix) && f.endsWith('.agysess.zip'));
  if (!match) return null;
  const fullPath = path.join(exportsDir, match);
  const st = await fsp.stat(fullPath).catch(() => null);
  if (!st || !st.isFile()) return null;
  return {
    exportId: cleanId,
    filename: match.slice(prefix.length),
    filePath: fullPath,
    sizeBytes: st.size,
  };
}

// ============================================================================
// Chunked Upload Staging (Works Seamlessly Over JSON Sidecar API for Large Files)
// ============================================================================

export async function saveImportUploadChunk(
  paths,
  { uploadId = '', chunkIndex = 0, totalChunks = 1, base64 = '', filename = '' } = {},
) {
  const idx = Math.trunc(Number(chunkIndex));
  const total = Math.trunc(Number(totalChunks));
  if (!Number.isFinite(idx) || !Number.isFinite(total) || idx < 0 || total < 1 || idx >= total || total > 512) {
    return { ok: false, status: 400, error: '无效的上传分片序号' };
  }
  if (typeof base64 !== 'string' || !base64) {
    return { ok: false, status: 400, error: '分片内容为空' };
  }
  const chunkBuf = Buffer.from(base64, 'base64');
  if (chunkBuf.length === 0 || chunkBuf.length > MAX_UPLOAD_CHUNK_BYTES) {
    return { ok: false, status: 400, error: '单分片体积超出限制' };
  }

  const { uploadsDir } = getTransferDirs(paths);
  await fsp.mkdir(uploadsDir, { recursive: true });

  let id = String(uploadId || '').trim();
  if (idx === 0) {
    await pruneOldArtifacts(uploadsDir, { keepLatest: 8, maxAgeMs: 6 * 3600 * 1000 }).catch(() => {});
    if (!id || !SAFE_TOKEN_RE.test(id)) {
      id = `upl_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
    }
  } else if (!SAFE_TOKEN_RE.test(id)) {
    return { ok: false, status: 400, error: '无效的 uploadId' };
  }

  const targetFile = path.join(uploadsDir, `${id}.agysess.zip`);
  if (idx === 0) {
    await fsp.writeFile(targetFile, chunkBuf);
  } else {
    const st = await fsp.stat(targetFile).catch(() => null);
    if (!st || !st.isFile()) {
      return { ok: false, status: 404, error: '上传会话已过期，请重新选择文件' };
    }
    if (st.size + chunkBuf.length > MAX_ARCHIVE_BYTES) {
      await fsp.rm(targetFile, { force: true }).catch(() => {});
      return { ok: false, status: 413, error: '归档体积超出 512 MB 上限' };
    }
    await fsp.appendFile(targetFile, chunkBuf);
  }

  const finalStat = await fsp.stat(targetFile);
  return {
    ok: true,
    uploadId: id,
    filename: String(filename || '').slice(0, 180),
    chunkIndex: idx,
    totalChunks: total,
    receivedBytes: finalStat.size,
    complete: idx + 1 >= total,
  };
}

function resolveImportArchivePath(paths, { uploadId = '', filePath = '' } = {}) {
  const cleanUpload = String(uploadId || '').trim();
  if (cleanUpload) {
    if (!SAFE_TOKEN_RE.test(cleanUpload)) {
      throw Object.assign(new Error('无效的 uploadId'), { status: 400 });
    }
    const { uploadsDir } = getTransferDirs(paths);
    const full = path.join(uploadsDir, `${cleanUpload}.agysess.zip`);
    if (!fs.existsSync(full)) {
      throw Object.assign(new Error('已上传的归档不存在或已过期，请重新上传'), { status: 404 });
    }
    return { archivePath: full, source: 'upload', uploadId: cleanUpload };
  }

  const cleanFilePath = String(filePath || '').trim().replace(/^["']|["']$/g, '');
  if (!cleanFilePath) {
    throw Object.assign(new Error('请先选择归档文件或输入本地 .agysess.zip 路径'), { status: 400 });
  }
  if (cleanFilePath.includes('\x00')) {
    throw Object.assign(new Error('文件路径包含非法字符'), { status: 400 });
  }
  const resolved = path.resolve(cleanFilePath);
  if (!fs.existsSync(resolved)) {
    throw Object.assign(new Error('指定路径的文件不存在'), { status: 404 });
  }
  const st = fs.statSync(resolved);
  if (!st.isFile()) {
    throw Object.assign(new Error('指定路径不是有效文件'), { status: 400 });
  }
  return { archivePath: resolved, source: 'local_path', uploadId: '' };
}

// ============================================================================
// Archive Inspector & Smart Local Project Matcher
// ============================================================================

function findAutoMatchedLocalProject(conv, localProjects) {
  const srcProjId = String(conv?.sourceProjectId || '').trim();
  if (srcProjId && srcProjId !== OUTSIDE_OF_PROJECT_ID) {
    const exactId = localProjects.find((p) => p.id === srcProjId);
    if (exactId) return { projectId: exactId.id, matchKind: 'id' };
  }
  const srcName = String(conv?.sourceProjectName || '').trim().toLowerCase();
  const srcWs = String(conv?.sourceWorkspaceLabel || '').trim().toLowerCase();
  if (srcName && srcName !== 'outside of project') {
    const byName = localProjects.find(
      (p) => p.id !== OUTSIDE_OF_PROJECT_ID && p.name.trim().toLowerCase() === srcName,
    );
    if (byName) return { projectId: byName.id, matchKind: 'name' };
  }
  if (srcWs) {
    const byWs = localProjects.find(
      (p) =>
        p.id !== OUTSIDE_OF_PROJECT_ID &&
        (p.workspaceLabel.trim().toLowerCase() === srcWs || p.name.trim().toLowerCase() === srcWs),
    );
    if (byWs) return { projectId: byWs.id, matchKind: 'workspace' };
  }
  return { projectId: OUTSIDE_OF_PROJECT_ID, matchKind: 'fallback' };
}

function getExistingLocalConversationIds(paths) {
  const existing = new Set();
  const summariesDbPath = resolveSummariesDbPath(paths);
  if (summariesDbPath && fs.existsSync(summariesDbPath)) {
    let db = null;
    try {
      db = openSqliteRetry(summariesDbPath, { readOnly: true });
      for (const r of db.prepare('SELECT conversation_id FROM conversation_summaries').all()) {
        if (r?.conversation_id) existing.add(String(r.conversation_id));
      }
    } catch {
      // Ignore if DB missing/empty
    } finally {
      db?.close();
    }
  }
  if (paths.conversationsDir && fs.existsSync(paths.conversationsDir)) {
    try {
      for (const f of fs.readdirSync(paths.conversationsDir)) {
        if (f.endsWith('.db')) existing.add(f.slice(0, -3));
      }
    } catch {
      // Ignore read error
    }
  }
  return existing;
}

/**
 * Inspect a `.agysess.zip` archive before importing: validates schema, checks local ID
 * collisions, and proposes local project mappings.
 */
export async function inspectSessionBundle(paths, { uploadId = '', filePath = '' } = {}) {
  const { archivePath, source } = resolveImportArchivePath(paths, { uploadId, filePath });
  const zip = await openZipFileReader(archivePath);
  try {
    const manifest = await zip.readJson('manifest.json');
    if (!manifest || manifest.format !== BUNDLE_FORMAT || Number(manifest.version) !== BUNDLE_VERSION) {
      throw Object.assign(new Error('不是有效的 AGY 会话导出包（manifest.json 格式不匹配）'), { status: 400 });
    }
    if (!Array.isArray(manifest.conversations) || manifest.conversations.length === 0) {
      throw Object.assign(new Error('会话包中不包含任何可导入的会话记录'), { status: 400 });
    }

    const localProjects = await listLocalProjects(paths.geminiConfigDir);
    const localExistingIds = getExistingLocalConversationIds(paths);

    // Count children per top-level conversation
    const allConvs = manifest.conversations.filter((c) => c && SAFE_ID_RE.test(String(c.id || '')));
    const childCountMap = new Map();
    for (const c of allConvs) {
      if (!c.isTopLevel && c.parentConversationId) {
        childCountMap.set(c.parentConversationId, (childCountMap.get(c.parentConversationId) || 0) + 1);
      }
    }

    const topLevelConvs = allConvs
      .filter((c) => c.isTopLevel !== false)
      .map((c) => {
        const match = findAutoMatchedLocalProject(c, localProjects);
        return {
          id: c.id,
          title: String(c.title || c.id.slice(0, 8)),
          stepCount: Number(c.stepCount || 0),
          modifiedMs: Number(c.modifiedMs || 0),
          sourceProjectId: String(c.sourceProjectId || OUTSIDE_OF_PROJECT_ID),
          sourceProjectName: String(c.sourceProjectName || 'Outside of Project'),
          sourceWorkspaceLabel: String(c.sourceWorkspaceLabel || ''),
          hasDb: Boolean(c.hasDb && zip.has(`conversations/${c.id}/conversation.db`)),
          hasBrain: Boolean(c.hasBrain),
          brainFileCount: Number(c.brainFileCount || 0),
          dbBytes: Number(c.dbBytes || 0),
          childCount: childCountMap.get(c.id) || 0,
          existsLocally: localExistingIds.has(c.id),
          autoMatchedProjectId: match.projectId,
          autoMatchKind: match.matchKind,
        };
      });

    return {
      ok: true,
      source,
      uploadId: source === 'upload' ? uploadId : '',
      filePath: source === 'local_path' ? archivePath : '',
      archiveSizeBytes: zip.sizeBytes,
      exportedAt: String(manifest.exportedAt || ''),
      sourcePlatform: String(manifest.sourcePlatform || ''),
      brainMode: String(manifest.brainMode || 'standard'),
      includeSubagents: Boolean(manifest.includeSubagents),
      totalEntriesInArchive: allConvs.length,
      conversations: topLevelConvs,
      localProjects,
      conflictCount: topLevelConvs.filter((c) => c.existsLocally).length,
    };
  } finally {
    await zip.close();
  }
}

// ============================================================================
// Safe Cross-Device Import Executor
// ============================================================================

function ensureSummariesDbInitialized(summariesDbPath) {
  fs.mkdirSync(path.dirname(summariesDbPath), { recursive: true });
  const db = openSqliteRetry(summariesDbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS conversation_summaries (
      conversation_id text PRIMARY KEY,
      title text NOT NULL DEFAULT "",
      preview text NOT NULL DEFAULT "",
      step_count integer NOT NULL DEFAULT 0,
      last_modified_time datetime NOT NULL DEFAULT "",
      workspace_uris text NOT NULL DEFAULT "",
      status text NOT NULL DEFAULT "CASCADE_RUN_STATUS_IDLE",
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
  `);
  return db;
}

async function ensureLocalProjectCreated(geminiConfigDir, projHint, customFolderPath = '') {
  if (!geminiConfigDir || !projHint?.id || projHint.id === OUTSIDE_OF_PROJECT_ID || !SAFE_ID_RE.test(projHint.id)) {
    return null;
  }
  const projectsDir = path.join(geminiConfigDir, 'projects');
  await fsp.mkdir(projectsDir, { recursive: true });
  const filePath = path.join(projectsDir, `${projHint.id}.json`);
  if (fs.existsSync(filePath)) {
    try {
      const existing = JSON.parse(await fsp.readFile(filePath, 'utf8'));
      const uris = extractProjectFolderUris(existing);
      return {
        id: projHint.id,
        name: String(existing?.name || projHint.name || projHint.id),
        folderUris: uris,
        created: false,
      };
    } catch {
      // Recreate if corrupted
    }
  }
  const folderPair = customFolderPath ? normalizeWorkspaceUriPair(customFolderPath) : null;
  const projectObj = {
    id: projHint.id,
    name: String(projHint.name || projHint.workspaceLabel || projHint.id).slice(0, 120),
    projectResources: folderPair
      ? { resources: [{ folderUri: folderPair.encodedUri }] }
      : {},
    permissionGrants: { v2Migrated: true },
    settings: {},
    isWorkspaceOnly: false,
  };
  await atomicWriteJson(filePath, projectObj);
  return {
    id: projHint.id,
    name: projectObj.name,
    folderUris: folderPair ? [folderPair.encodedUri] : [],
    created: true,
  };
}

/**
 * Rewrite conversation DB internals (`trajectory_meta.cascade_id` & `trajectory_metadata_blob`)
 * when cloning to a new ID or remapping to a new target project/workspace.
 */
function rewriteConversationDbMetadata(dbPath, { convId, projectId, workspacePairs }) {
  let db = null;
  try {
    db = new DatabaseSync(dbPath, { timeout: 5000 });
    const tables = new Set(
      db.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all().map((t) => t.name),
    );
    if (tables.has('trajectory_meta') && convId) {
      db.prepare('UPDATE trajectory_meta SET cascade_id = ?').run(convId);
    }
    if (tables.has('trajectory_metadata_blob')) {
      const row = db.prepare(`SELECT data FROM trajectory_metadata_blob WHERE id = 'main'`).get();
      if (row?.data) {
        const updated = rewriteTrajectoryMetadataProto(Buffer.from(row.data), {
          convId,
          projectId,
          workspacePairs,
        });
        db.prepare(`UPDATE trajectory_metadata_blob SET data = ? WHERE id = 'main'`).run(updated);
      }
    }
  } finally {
    db?.close();
  }
}

async function backupExistingConversation(paths, convId, backupRootDir) {
  const dst = path.join(backupRootDir, convId);
  await fsp.mkdir(dst, { recursive: true });
  const srcDb = path.join(paths.conversationsDir, `${convId}.db`);
  if (fs.existsSync(srcDb)) {
    await snapshotConversationDb(srcDb, path.join(dst, 'conversation.db')).catch(async () => {
      await fsp.copyFile(srcDb, path.join(dst, 'conversation.db')).catch(() => {});
    });
  }
  const srcAnn = path.join(paths.appDataDir, 'annotations', `${convId}.pbtxt`);
  if (fs.existsSync(srcAnn)) {
    await fsp.copyFile(srcAnn, path.join(dst, 'annotation.pbtxt')).catch(() => {});
  }
}

/**
 * Import selected conversations from a `.agysess.zip` archive into this machine's
 * Antigravity data directories and SQLite / protobuf summary indexes.
 */
export async function importSessionBundle(
  paths,
  {
    uploadId = '',
    filePath = '',
    selectedIds = null,
    conflictPolicy = 'clone',
    targetProjectMode = 'auto',
    targetProjectId = '',
    customFolderPath = '',
  } = {},
) {
  const policy = VALID_CONFLICT_POLICIES.has(conflictPolicy) ? conflictPolicy : 'clone';
  const projMode = VALID_TARGET_PROJECT_MODES.has(targetProjectMode) ? targetProjectMode : 'auto';
  const { archivePath } = resolveImportArchivePath(paths, { uploadId, filePath });
  const zip = await openZipFileReader(archivePath);

  const stageDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'agy-sess-import-'));
  try {
    const manifest = await zip.readJson('manifest.json');
    if (!manifest || manifest.format !== BUNDLE_FORMAT || Number(manifest.version) !== BUNDLE_VERSION) {
      throw Object.assign(new Error('不是有效的 AGY 会话导出包'), { status: 400 });
    }
    const allManifestConvs = Array.isArray(manifest.conversations)
      ? manifest.conversations.filter((c) => c && SAFE_ID_RE.test(String(c.id || '')))
      : [];
    if (allManifestConvs.length === 0) {
      throw Object.assign(new Error('会话包内没有可导入的会话'), { status: 400 });
    }

    const selectedTopSet = Array.isArray(selectedIds) && selectedIds.length > 0
      ? new Set(selectedIds.map((x) => String(x || '').trim()).filter((x) => SAFE_ID_RE.test(x)))
      : new Set(allManifestConvs.filter((c) => c.isTopLevel !== false).map((c) => c.id));

    if (selectedTopSet.size === 0) {
      return { ok: false, status: 400, error: '请至少选择一条要导入的会话' };
    }

    // Include selected top-level conversations + all their descendant subagents
    const byId = new Map(allManifestConvs.map((c) => [c.id, c]));
    const includedIds = new Set();
    for (const id of selectedTopSet) {
      if (byId.has(id)) includedIds.add(id);
    }
    let addedChild = true;
    while (addedChild) {
      addedChild = false;
      for (const c of allManifestConvs) {
        if (!includedIds.has(c.id) && c.parentConversationId && includedIds.has(c.parentConversationId)) {
          includedIds.add(c.id);
          addedChild = true;
        }
      }
    }

    const localProjects = await listLocalProjects(paths.geminiConfigDir);
    const localProjectMap = new Map(localProjects.map((p) => [p.id, p]));
    const manifestProjectMap = new Map(
      (Array.isArray(manifest.projects) ? manifest.projects : [])
        .filter((p) => p && p.id)
        .map((p) => [p.id, p]),
    );
    const localExistingIds = getExistingLocalConversationIds(paths);

    // Pre-assign final IDs for every included conversation (so parent/child links stay 100% consistent)
    const idMap = new Map();
    const skipped = [];
    const overwriteIds = new Set();
    const orderedIds = [
      ...[...includedIds].filter((id) => selectedTopSet.has(id)),
      ...[...includedIds].filter((id) => !selectedTopSet.has(id)),
    ];

    for (const origId of orderedIds) {
      const conv = byId.get(origId);
      const exists = localExistingIds.has(origId);
      // If a parent was skipped, skip its children too
      if (conv.parentConversationId && !selectedTopSet.has(origId) && !idMap.has(conv.parentConversationId)) {
        continue;
      }
      if (exists && policy === 'skip') {
        if (selectedTopSet.has(origId)) {
          skipped.push({ id: origId, title: conv.title || origId.slice(0, 8), reason: 'exists' });
        }
        continue;
      }
      if (exists && policy === 'clone') {
        idMap.set(origId, crypto.randomUUID());
      } else {
        idMap.set(origId, origId);
        if (exists && policy === 'overwrite') overwriteIds.add(origId);
      }
    }

    if (idMap.size === 0) {
      return {
        ok: true,
        imported: [],
        skipped,
        createdProjects: [],
        warnings: ['所选会话在本机均已存在且策略为跳过，未写入新记录'],
        restartRecommended: false,
      };
    }

    // Resolve target project & workspace URI pair per conversation
    const createdProjects = [];
    const createdProjectCache = new Map();

    const resolveTargetBinding = async (conv) => {
      if (projMode === 'existing') {
        const chosen = localProjectMap.get(String(targetProjectId || '').trim()) || localProjectMap.get(OUTSIDE_OF_PROJECT_ID);
        const uris = chosen?.folderUris || [];
        return {
          projectId: chosen?.id || OUTSIDE_OF_PROJECT_ID,
          projectName: chosen?.name || 'Outside of Project',
          workspacePairs: uris.map(normalizeWorkspaceUriPair).filter(Boolean),
        };
      }
      if (projMode === 'keep_create') {
        const srcPid = String(conv.sourceProjectId || '').trim();
        if (!srcPid || srcPid === OUTSIDE_OF_PROJECT_ID) {
          return { projectId: OUTSIDE_OF_PROJECT_ID, projectName: 'Outside of Project', workspacePairs: [] };
        }
        if (localProjectMap.has(srcPid)) {
          const lp = localProjectMap.get(srcPid);
          return {
            projectId: lp.id,
            projectName: lp.name,
            workspacePairs: (lp.folderUris || []).map(normalizeWorkspaceUriPair).filter(Boolean),
          };
        }
        if (!createdProjectCache.has(srcPid)) {
          const hint = manifestProjectMap.get(srcPid) || {
            id: srcPid,
            name: conv.sourceProjectName || conv.sourceWorkspaceLabel || srcPid.slice(0, 8),
            workspaceLabel: conv.sourceWorkspaceLabel || '',
          };
          const created = await ensureLocalProjectCreated(paths.geminiConfigDir, hint, customFolderPath);
          if (created) {
            createdProjectCache.set(srcPid, created);
            if (created.created) createdProjects.push({ id: created.id, name: created.name });
          }
        }
        const resolvedProj = createdProjectCache.get(srcPid);
        if (resolvedProj) {
          return {
            projectId: resolvedProj.id,
            projectName: resolvedProj.name,
            workspacePairs: (resolvedProj.folderUris || []).map(normalizeWorkspaceUriPair).filter(Boolean),
          };
        }
      }
      // Default: 'auto'
      const autoMatch = findAutoMatchedLocalProject(conv, localProjects);
      const matchedProj = localProjectMap.get(autoMatch.projectId) || localProjectMap.get(OUTSIDE_OF_PROJECT_ID);
      return {
        projectId: matchedProj?.id || OUTSIDE_OF_PROJECT_ID,
        projectName: matchedProj?.name || 'Outside of Project',
        workspacePairs: (matchedProj?.folderUris || []).map(normalizeWorkspaceUriPair).filter(Boolean),
      };
    };

    const { backupsDir } = getTransferDirs(paths);
    const backupRunDir = overwriteIds.size > 0
      ? path.join(backupsDir, `bak_${Date.now().toString(36)}`)
      : '';

    await fsp.mkdir(paths.conversationsDir, { recursive: true });
    await fsp.mkdir(paths.brainDir, { recursive: true });
    await fsp.mkdir(path.join(paths.appDataDir, 'annotations'), { recursive: true });
    await fsp.mkdir(path.join(paths.appDataDir, 'chapter_titles'), { recursive: true });

    const summaryWrites = [];
    const ftsWrites = [];
    const parentWrites = [];
    const hubProtoUpserts = new Map();
    const imported = [];
    const warnings = [];

    for (const [origId, finalId] of idMap.entries()) {
      const conv = byId.get(origId);
      const prefix = `conversations/${origId}`;
      const binding = await resolveTargetBinding(conv);
      const encodedUris = binding.workspacePairs.map((p) => p.encodedUri);
      const workspaceUrisCol = encodedUris.length > 0 ? JSON.stringify(encodedUris) : '';
      const workspaceLabel = extractWorkspaceLabel(encodedUris[0] || '');
      const mappedParentId = conv.parentConversationId && idMap.has(conv.parentConversationId)
        ? idMap.get(conv.parentConversationId)
        : '';

      if (overwriteIds.has(origId) && backupRunDir) {
        await backupExistingConversation(paths, origId, backupRunDir);
      }

      // 1. Extract & rewrite conversation.db
      const dbEntry = `${prefix}/conversation.db`;
      if (zip.has(dbEntry)) {
        const dbBuf = await zip.readBuffer(dbEntry);
        const tmpDbPath = path.join(stageDir, `${finalId}.db`);
        await fsp.writeFile(tmpDbPath, dbBuf);
        rewriteConversationDbMetadata(tmpDbPath, {
          convId: finalId,
          projectId: binding.projectId,
          workspacePairs: binding.workspacePairs,
        });
        const finalDbPath = path.join(paths.conversationsDir, `${finalId}.db`);
        // Remove stale WAL/SHM before atomic swap on overwrite
        await fsp.rm(`${finalDbPath}-wal`, { force: true }).catch(() => {});
        await fsp.rm(`${finalDbPath}-shm`, { force: true }).catch(() => {});
        await atomicWriteBuffer(finalDbPath, await fsp.readFile(tmpDbPath));
        await fsp.rm(tmpDbPath, { force: true }).catch(() => {});
      } else {
        warnings.push(`会话「${conv.title || origId.slice(0, 8)}」缺少 conversation.db，仅恢复元数据`);
      }

      // 2. Extract brain/<finalId>/**
      const brainPrefix = `${prefix}/brain/`;
      const brainEntries = zip.listByPrefix(brainPrefix);
      const destBrainRoot = path.resolve(paths.brainDir, finalId);
      if (brainEntries.length > 0) {
        if (overwriteIds.has(origId)) {
          await fsp.rm(destBrainRoot, { recursive: true, force: true }).catch(() => {});
        }
        await fsp.mkdir(destBrainRoot, { recursive: true });
        for (const entryName of brainEntries) {
          const relSub = entryName.slice(brainPrefix.length);
          const safeSub = normalizeZipEntryName(relSub);
          if (!safeSub) continue;
          const outFile = path.resolve(destBrainRoot, safeSub);
          const prefixCheck = destBrainRoot.endsWith(path.sep) ? destBrainRoot : destBrainRoot + path.sep;
          if (!outFile.startsWith(prefixCheck)) continue;
          const fileBuf = await zip.readBuffer(entryName);
          if (fileBuf) {
            await fsp.mkdir(path.dirname(outFile), { recursive: true });
            await fsp.writeFile(outFile, fileBuf);
          }
        }
      }

      // 3. Extract annotation.pbtxt & chapter_titles.pb
      const annEntry = `${prefix}/annotation.pbtxt`;
      if (zip.has(annEntry)) {
        const annBuf = await zip.readBuffer(annEntry);
        if (annBuf) {
          await atomicWriteBuffer(path.join(paths.appDataDir, 'annotations', `${finalId}.pbtxt`), annBuf);
        }
      }
      const chapEntry = `${prefix}/chapter_titles.pb`;
      if (zip.has(chapEntry)) {
        const chapBuf = await zip.readBuffer(chapEntry);
        if (chapBuf) {
          await atomicWriteBuffer(path.join(paths.appDataDir, 'chapter_titles', `${finalId}.pb`), chapBuf);
        }
      }

      // 4. Prepare conversation_summaries row + rewritten raw_summary protobuf
      const rawSummaryRow = zip.has(`${prefix}/summary.json`)
        ? await zip.readJson(`${prefix}/summary.json`)
        : null;
      const rawProtoBuf = zip.has(`${prefix}/raw_summary.pb`)
        ? await zip.readBuffer(`${prefix}/raw_summary.pb`)
        : null;

      const nowIso = new Date().toISOString();
      const baseSummary = rawSummaryRow && typeof rawSummaryRow === 'object' ? { ...rawSummaryRow } : {};
      const finalTitle = String(baseSummary.title || conv.title || finalId.slice(0, 8));
      const finalRawSummary = rewriteRawSummaryProto(rawProtoBuf || Buffer.alloc(0), {
        title: finalTitle,
        convId: finalId,
        projectId: binding.projectId,
        workspacePairs: binding.workspacePairs,
        forceIdle: true,
      });

      const finalSummaryRow = {
        ...baseSummary,
        conversation_id: finalId,
        title: finalTitle,
        preview: String(baseSummary.preview || finalTitle),
        step_count: Number(baseSummary.step_count ?? conv.stepCount ?? 0),
        last_modified_time: String(baseSummary.last_modified_time || nowIso),
        workspace_uris: workspaceUrisCol,
        status: 'CASCADE_RUN_STATUS_IDLE',
        source: String(baseSummary.source || ''),
        project_id: binding.projectId,
        agent_name: String(baseSummary.agent_name || ''),
        parent_conversation_id: mappedParentId,
        nesting_depth: mappedParentId ? Math.max(1, Number(baseSummary.nesting_depth || 1)) : 0,
        battle_id: String(baseSummary.battle_id || ''),
        winning_conversation_id: String(baseSummary.winning_conversation_id || ''),
        not_fully_idle: 0,
        killed: 0,
        last_user_input_time: String(baseSummary.last_user_input_time || baseSummary.last_modified_time || nowIso),
        last_user_input_step_index: Number(baseSummary.last_user_input_step_index ?? -1),
        app_data_dir: String(baseSummary.app_data_dir || 'antigravity'),
        raw_summary: finalRawSummary,
        group_id: String(baseSummary.group_id || ''),
      };
      summaryWrites.push(finalSummaryRow);
      hubProtoUpserts.set(finalId, finalRawSummary);

      // 5. Prepare FTS rows
      if (zip.has(`${prefix}/fts.json`)) {
        const ftsRows = await zip.readJson(`${prefix}/fts.json`).catch(() => null);
        if (Array.isArray(ftsRows) && ftsRows.length > 0) {
          ftsWrites.push({
            convId: finalId,
            rows: ftsRows.map((fr) => ({
              ...fr,
              conversation_id: finalId,
              workspace: workspaceLabel || String(fr.workspace || ''),
              project: binding.projectName || String(fr.project || ''),
            })),
          });
        }
      }

      if (mappedParentId) {
        parentWrites.push({ conversation_id: finalId, parent_id: mappedParentId });
      }

      if (selectedTopSet.has(origId)) {
        imported.push({
          originalId: origId,
          id: finalId,
          cloned: finalId !== origId,
          overwritten: overwriteIds.has(origId),
          title: finalTitle,
          projectId: binding.projectId,
          projectName: binding.projectName,
          stepCount: finalSummaryRow.step_count,
        });
      }
    }

    // 6. Commit all summary / FTS / parent records atomically to conversation_summaries.db
    const summariesDbPath = resolveSummariesDbPath(paths);
    const db = ensureSummariesDbInitialized(summariesDbPath);
    try {
      const tableCols = db.prepare('PRAGMA table_info(conversation_summaries)').all().map((c) => c.name);
      const hasTable = (tbl) =>
        Boolean(db.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name=?`).get(tbl));
      const hasFts = hasTable('conversations_fts');
      const hasParents = hasTable('conversation_parents');

      db.exec('BEGIN IMMEDIATE;');
      try {
        const colNames = tableCols.filter((c) => c in summaryWrites[0]);
        const placeholders = colNames.map(() => '?').join(', ');
        const upsertSql = `INSERT OR REPLACE INTO conversation_summaries (${colNames.map((c) => `"${c}"`).join(', ')}) VALUES (${placeholders})`;
        const upsertStmt = db.prepare(upsertSql);
        for (const row of summaryWrites) {
          upsertStmt.run(...colNames.map((c) => row[c] ?? null));
        }

        if (hasFts && ftsWrites.length > 0) {
          const ftsCols = db.prepare('PRAGMA table_info(conversations_fts)').all().map((c) => c.name);
          const delFts = db.prepare('DELETE FROM conversations_fts WHERE conversation_id = ?');
          const validFtsCols = ftsCols.filter(Boolean);
          if (validFtsCols.length > 0) {
            const insFts = db.prepare(
              `INSERT INTO conversations_fts (${validFtsCols.map((c) => `"${c}"`).join(', ')}) VALUES (${validFtsCols.map(() => '?').join(', ')})`,
            );
            for (const fw of ftsWrites) {
              delFts.run(fw.convId);
              for (const r of fw.rows) {
                insFts.run(...validFtsCols.map((c) => r[c] ?? ''));
              }
            }
          }
        }

        if (hasParents && parentWrites.length > 0) {
          const insParent = db.prepare(
            'INSERT OR REPLACE INTO conversation_parents (conversation_id, parent_id) VALUES (?, ?)',
          );
          for (const pw of parentWrites) {
            insParent.run(pw.conversation_id, pw.parent_id);
          }
        }

        db.exec('COMMIT;');
      } catch (txErr) {
        try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
        throw txErr;
      }
    } finally {
      db.close();
    }

    // 7. Best-effort sync of agyhub_summaries_proto.pb (if present on this host)
    const hubProtoPath = path.join(paths.appDataDir, 'agyhub_summaries_proto.pb');
    try {
      await upsertAgyHubSummariesProto(hubProtoPath, hubProtoUpserts);
    } catch (protoErr) {
      warnings.push(`同步 agyhub_summaries_proto.pb 跳过：${protoErr?.message || '未知错误'}`);
    }

    return {
      ok: true,
      imported,
      importedSubagentCount: idMap.size - imported.length,
      skipped,
      createdProjects,
      backupDir: backupRunDir,
      warnings,
      restartRecommended: true,
    };
  } finally {
    await zip.close();
    await fsp.rm(stageDir, { recursive: true, force: true }).catch(() => {});
  }
}
