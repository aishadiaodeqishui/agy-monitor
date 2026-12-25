import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  clearHostLocaleCache,
  normalizeRawHostLocale,
  readAntigravityOfficialLocale,
  resolveUiLanguageFromLocale,
} from '../sidecars/agy_monitor/backend/host_locale.mjs';
import { resolvePaths } from '../sidecars/agy_monitor/backend/paths.mjs';
import { createStorage } from '../sidecars/agy_monitor/backend/storage.mjs';
import {
  buildMainHookScript,
  buildNativeHudRendererScript,
  NATIVE_HUD_VERSION,
  stageLiveHudAssets,
} from '../sidecars/agy_monitor/backend/hud_injector.mjs';
import { createMonitorHandlers } from '../sidecars/agy_monitor/main.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const FRONTEND_DIR = path.join(ROOT_DIR, 'sidecars', 'agy_monitor', 'frontend');

test('host_locale: normalizes BCP-47 locales and maps Chinese vs non-Chinese accurately', () => {
  assert.equal(normalizeRawHostLocale('zh-CN'), 'zh-CN');
  assert.equal(normalizeRawHostLocale('zh_TW'), 'zh-TW');
  assert.equal(normalizeRawHostLocale('auto'), '');
  assert.equal(normalizeRawHostLocale(''), '');
  assert.equal(normalizeRawHostLocale('bad;locale'), '');

  assert.equal(resolveUiLanguageFromLocale('zh-CN', 'en-US'), 'zh-CN');
  assert.equal(resolveUiLanguageFromLocale('zh-TW', 'en-US'), 'zh-CN');
  assert.equal(resolveUiLanguageFromLocale('zh-Hans', 'en-US'), 'zh-CN');
  assert.equal(resolveUiLanguageFromLocale('zh_HK', 'en-US'), 'zh-CN');
  assert.equal(resolveUiLanguageFromLocale('en', 'zh-CN'), 'en');
  assert.equal(resolveUiLanguageFromLocale('en-US', 'zh-CN'), 'en');
  assert.equal(resolveUiLanguageFromLocale('ja', 'zh-CN'), 'en');
  assert.equal(resolveUiLanguageFromLocale('fr-FR', 'zh-CN'), 'en');

  // Empty / auto falls back to provided fallbackLocale
  assert.equal(resolveUiLanguageFromLocale('', 'en-US'), 'en');
  assert.equal(resolveUiLanguageFromLocale('auto', 'en-GB'), 'en');
  assert.equal(resolveUiLanguageFromLocale(null, 'zh-CN'), 'zh-CN');
});

test('host_locale: reads official app_storage.json["agy.locale"], invalidates cache on disk update, and falls back when removed', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-host-locale-'));
  try {
    const appStorageFile = path.join(tmpDir, 'app_storage.json');
    const paths = resolvePaths({
      appDataDir: path.join(tmpDir, 'appdata'),
      geminiConfigDir: path.join(tmpDir, 'config'),
      antigravityAppStorageFile: appStorageFile,
    });
    clearHostLocaleCache();

    // Missing file -> system_auto fallback
    const missing = readAntigravityOfficialLocale(paths, { fallbackLocale: 'en-US' });
    assert.equal(missing.hostLocale, '');
    assert.equal(missing.uiLanguage, 'en');
    assert.equal(missing.source, 'system_auto');

    // Explicit English in Antigravity Settings
    fs.writeFileSync(appStorageFile, JSON.stringify({ 'agy.locale': 'en' }), 'utf8');
    const enInfo = readAntigravityOfficialLocale(paths, { fallbackLocale: 'zh-CN' });
    assert.equal(enInfo.hostLocale, 'en');
    assert.equal(enInfo.uiLanguage, 'en');
    assert.equal(enInfo.source, 'antigravity_settings');
    assert.equal(enInfo.stamp, 'en');

    // Switch to Simplified Chinese (different size + mtime -> cache invalidates immediately)
    fs.writeFileSync(appStorageFile, JSON.stringify({ 'agy.locale': 'zh-CN', other: 1 }), 'utf8');
    const zhInfo = readAntigravityOfficialLocale(paths, { fallbackLocale: 'en-US' });
    assert.equal(zhInfo.hostLocale, 'zh-CN');
    assert.equal(zhInfo.uiLanguage, 'zh-CN');
    assert.equal(zhInfo.source, 'antigravity_settings');
    assert.equal(zhInfo.stamp, 'zh-CN');

    // Switch to Japanese -> maps AGY Console UI to English
    fs.writeFileSync(appStorageFile, JSON.stringify({ 'agy.locale': 'ja', other: 12 }), 'utf8');
    const jaInfo = readAntigravityOfficialLocale(paths, { fallbackLocale: 'zh-CN' });
    assert.equal(jaInfo.hostLocale, 'ja');
    assert.equal(jaInfo.uiLanguage, 'en');
    assert.equal(jaInfo.source, 'antigravity_settings');

    // Switch back to Auto (official Antigravity removes the agy.locale key)
    fs.writeFileSync(appStorageFile, JSON.stringify({ other: 123 }), 'utf8');
    const autoInfo = readAntigravityOfficialLocale(paths, { fallbackLocale: 'zh-CN' });
    assert.equal(autoInfo.hostLocale, '');
    assert.equal(autoInfo.uiLanguage, 'zh-CN');
    assert.equal(autoInfo.source, 'system_auto');
    assert.equal(autoInfo.stamp, 'auto');
  } finally {
    clearHostLocaleCache();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('monitor routes: removes POST /api/language and follows official agy.locale live in /api/preferences and /api/snapshot', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-locale-routes-'));
  try {
    const appStorageFile = path.join(tmpDir, 'app_storage.json');
    fs.writeFileSync(appStorageFile, JSON.stringify({ 'agy.locale': 'en' }), 'utf8');

    const paths = resolvePaths({
      appDataDir: path.join(tmpDir, 'appdata'),
      geminiConfigDir: path.join(tmpDir, 'config'),
      hostAsarPath: path.join(tmpDir, 'missing-app.asar'),
      antigravityAppStorageFile: appStorageFile,
    });
    clearHostLocaleCache();
    const storage = createStorage(paths);
    const routes = createMonitorHandlers({ paths, storage });

    assert.equal(routes.has('POST /api/language'), false, 'POST /api/language route must be removed');

    const getPrefs = routes.get('GET /api/preferences');
    const getSnapshot = routes.get('GET /api/snapshot');

    const prefsEn = await getPrefs();
    assert.equal(prefsEn.language, 'en');
    assert.equal(prefsEn.hostLocale, 'en');
    assert.equal(prefsEn.languageSource, 'antigravity_settings');
    assert.equal('hostI18n' in prefsEn, false, 'Obsolete hostI18n payload must be removed');

    const snap1 = await getSnapshot({});
    assert.equal(snap1.unchanged, false);
    assert.equal(snap1.hostLocale, 'en');
    assert.equal(snap1.uiLanguage, 'en');
    assert.equal(snap1.languageSource, 'antigravity_settings');

    // User switches official Antigravity language to zh-CN while polling with same telemetry ETag
    fs.writeFileSync(appStorageFile, JSON.stringify({ 'agy.locale': 'zh-CN', seq: 2 }), 'utf8');
    const snap2 = await getSnapshot({ etag: snap1.etag });
    assert.equal(snap2.unchanged, true);
    assert.equal(snap2.hostLocale, 'zh-CN');
    assert.equal(snap2.uiLanguage, 'zh-CN');
    assert.equal(snap2.languageSource, 'antigravity_settings');
    assert.notEqual(snap2.configStamp, snap1.configStamp, 'configStamp must change when official agy.locale changes');

    const prefsZh = await getPrefs();
    assert.equal(prefsZh.language, 'zh-CN');
    assert.equal(prefsZh.hostLocale, 'zh-CN');
    assert.equal(prefsZh.languageSource, 'antigravity_settings');
  } finally {
    clearHostLocaleCache();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('hud_injector v2.8.0: drops host i18n hijacking and cleans up stale legacy i18n staged files', async () => {
  assert.equal(NATIVE_HUD_VERSION, '2.8.0');

  const mainHookSrc = buildMainHookScript();
  assert.doesNotThrow(() => new Function('require', 'module', 'exports', mainHookSrc));
  assert.doesNotMatch(mainHookSrc, /installOfficialI18nInterceptor/);
  assert.doesNotMatch(mainHookSrc, /native_host_i18n\.js/);
  assert.doesNotMatch(mainHookSrc, /official_i18n_meta\.json/);
  assert.doesNotMatch(mainHookSrc, /chrome\.i18n\.getMessage/);
  assert.match(mainHookSrc, /readOfficialHostLocaleInline/);

  const rendererSrc = buildNativeHudRendererScript();
  assert.doesNotThrow(() => new Function(rendererSrc));
  assert.match(rendererSrc, /document\.documentElement\.lang/);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-hud-clean-'));
  try {
    const paths = resolvePaths({
      appDataDir: path.join(tmpDir, 'appdata'),
      geminiConfigDir: path.join(tmpDir, 'config'),
    });
    fs.mkdirSync(paths.pluginDataDir, { recursive: true });
    const staleI18nJs = path.join(paths.pluginDataDir, 'native_host_i18n.js');
    const staleMetaJson = path.join(paths.pluginDataDir, 'official_i18n_meta.json');
    fs.writeFileSync(staleI18nJs, '// stale', 'utf8');
    fs.writeFileSync(staleMetaJson, '{}', 'utf8');

    const storage = createStorage(paths);
    const themes = await storage.getThemes();
    await stageLiveHudAssets(paths, themes);

    assert.equal(fs.existsSync(staleI18nJs), false, 'Stale native_host_i18n.js must be cleaned up');
    assert.equal(fs.existsSync(staleMetaJson), false, 'Stale official_i18n_meta.json must be cleaned up');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('frontend i18n & HTML: removes host language switcher UI and resolves follow-host language properly', async () => {
  const html = fs.readFileSync(path.join(FRONTEND_DIR, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /theme-language-section/);
  assert.doesNotMatch(html, /id="languageSelector"/);
  assert.doesNotMatch(html, /id="hostLanguageSelect"/);

  const i18nMod = await import(pathToFileURL(path.join(FRONTEND_DIR, 'i18n.js')).href);
  assert.equal(i18nMod.normalizeLang('zh-CN'), 'zh-CN');
  assert.equal(i18nMod.normalizeLang('zh-TW'), 'zh-CN');
  assert.equal(i18nMod.normalizeLang('en'), 'en');
  assert.equal(i18nMod.normalizeLang('en-US'), 'en');
  assert.equal(i18nMod.normalizeLang('ja'), 'en');
  assert.equal(i18nMod.normalizeLang(''), 'zh-CN');

  assert.equal(i18nMod.resolveFollowHostLanguage('en', 'zh-CN'), 'en');
  assert.equal(i18nMod.resolveFollowHostLanguage('ja', 'zh-CN'), 'en');
  assert.equal(i18nMod.resolveFollowHostLanguage('zh-TW', 'en-US'), 'zh-CN');
  assert.equal(i18nMod.resolveFollowHostLanguage('', 'en-US'), 'en');
  assert.equal(i18nMod.resolveFollowHostLanguage('auto', 'zh-CN'), 'zh-CN');
  assert.equal(i18nMod.resolveFollowHostLanguage('', ''), 'zh-CN');
});
