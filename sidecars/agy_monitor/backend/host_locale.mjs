/**
 * Read Antigravity's official UI language setting (`agy.locale` in `app_storage.json`)
 * and map it cleanly to AGY Monitor's supported console UI languages (`zh-CN` / `en`).
 *
 * Cross-platform paths (via `resolveAntigravityUserDataDir`):
 * - Windows: `%APPDATA%\Antigravity\app_storage.json`
 * - macOS:   `~/Library/Application Support/Antigravity/app_storage.json`
 * - Linux:   `$XDG_CONFIG_HOME/Antigravity/app_storage.json` (fallback `~/.config/Antigravity/app_storage.json`)
 */

import fs from 'node:fs';
import path from 'node:path';
import { resolveAntigravityUserDataDir } from './account_driver_posix.mjs';

const SAFE_LOCALE_RE = /^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8}){0,2}$/;

let cachedFileKey = '';
let cachedRawLocale = '';

export function clearHostLocaleCache() {
  cachedFileKey = '';
  cachedRawLocale = '';
}

export function normalizeRawHostLocale(raw) {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim().replace(/_/g, '-');
  if (!clean || clean.toLowerCase() === 'auto') return '';
  if (!SAFE_LOCALE_RE.test(clean)) return '';
  return clean;
}

export function detectRuntimeSystemLocale() {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale;
    return normalizeRawHostLocale(loc);
  } catch {
    return '';
  }
}

/**
 * Map a BCP-47 locale (from Antigravity's `agy.locale`, or fallback OS/browser locale)
 * to AGY Monitor's supported UI languages (`zh-CN` | `en`).
 */
export function resolveUiLanguageFromLocale(rawLocale, fallbackLocale = '') {
  const explicit = normalizeRawHostLocale(rawLocale);
  if (explicit) {
    return /^zh(?:-|$)/i.test(explicit) ? 'zh-CN' : 'en';
  }
  const fallback = normalizeRawHostLocale(fallbackLocale) || detectRuntimeSystemLocale();
  if (fallback) {
    return /^zh(?:-|$)/i.test(fallback) ? 'zh-CN' : 'en';
  }
  return 'zh-CN';
}

export function resolveAntigravityAppStoragePath(paths = null, opts = {}) {
  if (paths && typeof paths.antigravityAppStorageFile === 'string') {
    return paths.antigravityAppStorageFile.trim();
  }
  const userDataDir = resolveAntigravityUserDataDir(opts);
  return userDataDir ? path.join(userDataDir, 'app_storage.json') : '';
}

/**
 * Read Antigravity's official `agy.locale` setting from `app_storage.json` with a zero-write
 * `statSync(mtimeMs:size)` cache so polling endpoints incur negligible I/O.
 */
export function readAntigravityOfficialLocale(paths = null, { fallbackLocale = '' } = {}) {
  const storagePath = resolveAntigravityAppStoragePath(paths);
  let hostLocale = '';
  let stamp = 'none';

  if (storagePath) {
    try {
      const st = fs.statSync(storagePath);
      if (st.isFile()) {
        const key = `${storagePath}|${Math.round(st.mtimeMs)}|${st.size}`;
        if (key === cachedFileKey) {
          hostLocale = cachedRawLocale;
        } else {
          const parsed = JSON.parse(fs.readFileSync(storagePath, 'utf8'));
          const rawVal =
            parsed && typeof parsed === 'object' && !Array.isArray(parsed)
              ? parsed['agy.locale']
              : '';
          hostLocale = normalizeRawHostLocale(typeof rawVal === 'string' ? rawVal : '');
          cachedFileKey = key;
          cachedRawLocale = hostLocale;
        }
        stamp = `${hostLocale || 'auto'}`;
      }
    } catch {
      hostLocale = '';
      stamp = 'missing';
    }
  }

  const uiLanguage = resolveUiLanguageFromLocale(hostLocale, fallbackLocale);
  return {
    hostLocale,
    uiLanguage,
    source: hostLocale ? 'antigravity_settings' : 'system_auto',
    storagePath,
    stamp,
  };
}
