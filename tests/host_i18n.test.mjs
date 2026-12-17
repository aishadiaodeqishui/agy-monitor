import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

import {
  buildHostI18nApplyExpr,
  buildHostI18nRescanExpr,
  buildHostI18nRestoreExpr,
  buildHostI18nRuntimeScript,
  buildHostI18nSelfContainedScript,
  clearHostI18nCache,
  clearOfficialHostI18nCache,
  HOST_I18N_VERSION,
  inspectOfficialHostI18nSupport,
  loadHostI18nBundle,
  OFFICIAL_HOST_LANGUAGES,
  scanEmbeddedOfficialI18nZip,
  translateHostTextForTest,
} from '../sidecars/agy_monitor/backend/host_i18n.mjs';
import {
  buildMainHookScript,
  buildNativeHudRendererScript,
  readNativeHudHeartbeat,
  stageLiveHudAssets,
} from '../sidecars/agy_monitor/backend/hud_injector.mjs';
import { formatAgoText } from '../sidecars/agy_monitor/backend/sessions.mjs';
import { resolvePaths } from '../sidecars/agy_monitor/backend/paths.mjs';
import { createStorage } from '../sidecars/agy_monitor/backend/storage.mjs';
import { createMonitorHandlers } from '../sidecars/agy_monitor/main.mjs';

test('host_i18n dictionary integrity: MIT curated bundle covers screenshot UI terms and dynamic patterns', () => {
  clearHostI18nCache();
  const bundle = loadHostI18nBundle();
  assert.equal(bundle.version, HOST_I18N_VERSION);
  assert.ok(Object.keys(bundle.exact).length > 6000, 'merged MIT exact dictionary should exceed 6000 entries');
  assert.ok(bundle.patterns.length > 300, 'validated dynamic regex patterns should exceed 300 entries');

  // Verify all key UI terms reported missing in user screenshots
  const mustTranslate = [
    ['View', '视图'],
    ['Window', '窗口'],
    ['Pinned Conversations', '置顶对话'],
    ['Show All', '显示全部'],
    ['Not in Project', '未归入项目'],
    ['Conversations', '全部对话'],
    ['Give Feedback', '提交反馈'],
    ['Application', '应用设置'],
    ['Shortcuts', '快捷键'],
    ['Interface Layout', '界面布局'],
    ['Knowledge Work', '知识工作'],
    ['Software Engineering', '软件工程'],
    ['This computer', '本机'],
    ['Remote', '远程'],
    ['Input Box', '输入框'],
    ['Queued messages', '排队消息'],
    ['Queue', '排队发送'],
    ['Send Immediately', '立即发送'],
    ['Prevent sleep', '防止系统休眠'],
    ['Keep in menu bar', '常驻菜单栏/托盘'],
    ['Remote Control', '远程控制'],
    ['Enable Remote Control', '启用远程控制'],
    ['Device name', '设备名称'],
    ['Notification settings', '通知设置'],
    ['copy link', '复制链接'],
  ];
  for (const [en, expected] of mustTranslate) {
    assert.equal(translateHostTextForTest(en, bundle), expected, `expected "${en}" -> "${expected}"`);
  }

  // Dynamic patterns & duration formatters
  assert.equal(translateHostTextForTest('Thought for 4s', bundle), '已思考 4秒');
  assert.equal(translateHostTextForTest('Worked for 1m 12s', bundle), '已工作 1分12秒');
  assert.equal(translateHostTextForTest('3 files changed', bundle), '3 个文件已变更');
  assert.equal(translateHostTextForTest('Resets in 2h 15m', bundle), '2小时15分 后重置');
  assert.equal(translateHostTextForTest('Show 5 More', bundle), '再显示 5 项');
  assert.equal(translateHostTextForTest('2 selected', bundle), '已选 2 项');
  assert.equal(translateHostTextForTest('  Application  ', bundle), '  应用设置  ');
  // Pure non-English / empty text returns null
  assert.equal(translateHostTextForTest('已经翻译好了', bundle), null);
});

function createMiniDom() {
  class MiniClassList {
    constructor(el) {
      this._el = el;
    }
    _list() {
      return String(this._el.className || '').split(/\s+/).filter(Boolean);
    }
    contains(c) {
      return this._list().includes(c);
    }
  }

  class MiniNode {
    constructor(nodeType, tagName = '', value = '') {
      this.nodeType = nodeType;
      this.tagName = tagName;
      this.nodeValue = value;
      this.parentElement = null;
      this.childNodes = [];
      this.attributes = new Map();
      this.id = '';
      this.className = '';
      this.isConnected = true;
      this.isContentEditable = false;
      this.classList = new MiniClassList(this);
    }
    appendChild(child) {
      child.parentElement = this;
      this.childNodes.push(child);
      return child;
    }
    contains(target) {
      let cur = target;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentElement;
      }
      return false;
    }
    get firstChild() {
      return this.childNodes[0] || null;
    }
    get firstElementChild() {
      return this.childNodes.find((c) => c.nodeType === 1) || null;
    }
    get previousElementSibling() {
      if (!this.parentElement) return null;
      const sibs = this.parentElement.childNodes.filter((c) => c.nodeType === 1);
      const idx = sibs.indexOf(this);
      return idx > 0 ? sibs[idx - 1] : null;
    }
    get textContent() {
      if (this.nodeType === 3) return this.nodeValue;
      return this.childNodes.map((c) => c.textContent).join('');
    }
    setAttribute(k, v) {
      const s = String(v);
      this.attributes.set(k, s);
      if (k === 'id') this.id = s;
      if (k === 'class') this.className = s;
    }
    getAttribute(k) {
      return this.attributes.has(k) ? this.attributes.get(k) : null;
    }
    hasAttribute(k) {
      return this.attributes.has(k);
    }
    matches(sel) {
      return sel.split(',').some((part) => {
        const s = part.trim();
        if (!s) return false;
        if (s.startsWith('#')) return this.id === s.slice(1);
        const mTagAttr = /^([a-z0-9-]+)?\[([a-z0-9-]+)(?:(\^?=)"([^"]*)")?\]$/i.exec(s);
        if (mTagAttr) {
          if (mTagAttr[1] && this.tagName.toUpperCase() !== mTagAttr[1].toUpperCase()) return false;
          const attrVal = this.getAttribute(mTagAttr[2]);
          if (attrVal === null) return false;
          if (!mTagAttr[3]) return true;
          return mTagAttr[3] === '^=' ? attrVal.startsWith(mTagAttr[4]) : attrVal === mTagAttr[4];
        }
        return this.tagName.toUpperCase() === s.toUpperCase();
      });
    }
    closest(sel) {
      let cur = this;
      while (cur) {
        if (cur.nodeType === 1 && cur.matches(sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        for (const ch of n.childNodes) {
          if (ch.nodeType === 1) {
            if (ch.matches(sel)) out.push(ch);
            walk(ch);
          }
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) {
      if (sel.startsWith(':scope > ')) {
        const sub = sel.slice(':scope > '.length);
        return this.childNodes.find((c) => c.nodeType === 1 && c.matches(sub)) || null;
      }
      return this.querySelectorAll(sel)[0] || null;
    }
  }

  const el = (tag, attrs = {}, children = []) => {
    const node = new MiniNode(1, tag.toUpperCase());
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    for (const ch of children) {
      node.appendChild(typeof ch === 'string' ? new MiniNode(3, '', ch) : ch);
    }
    return node;
  };
  const body = el('body');
  const document = {
    body,
    documentElement: el('html', {}, [body]),
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
    createTreeWalker(root) {
      const list = [];
      const visit = (n) => {
        for (const ch of n.childNodes) {
          list.push(ch);
          if (ch.nodeType === 1) visit(ch);
        }
      };
      visit(root);
      let idx = 0;
      return {
        nextNode() {
          return idx < list.length ? list[idx++] : null;
        },
      };
    },
  };
  return { el, body, document };
}

test('host_i18n browser runtime protects code/chat/icons/projects, translates split sentences, and restores English cleanly', () => {
  const { el, body, document } = createMiniDom();

  // Translatable UI elements
  const navBtn = el('button', { 'data-testid': 'settings-nav-item-application' }, ['Application']);
  const searchInput = el('input', { placeholder: 'Search...' });
  const splitPara = el('p', {}, [
    'Scan the code to open this device in Remote Control, or ',
    el('a', {}, ['copy link']),
    '.',
  ]);
  const thinkTrigger = el('button', { 'data-testid': 'thinking-collapsible-trigger' }, ['Thought for 4s']);
  const thinkBody = el('div', {}, ['Application View Window']);
  const thinkWrap = el('div', {}, [thinkTrigger, thinkBody]);

  // Strictly protected elements (must NEVER be translated)
  const codeEl = el('code', {}, ['Application']);
  const userMsg = el('div', { 'data-testid': 'user-message-content' }, ['Application View Window']);
  const mdRoot = el('div', { 'data-markdown-root': 'true' }, [el('p', {}, ['Remote Control'])]);
  const fontIcon = el('span', { class: 'google-symbols' }, ['folder']);
  const userProjectCard = el('button', { 'data-project-card': 'true' }, ['Window']);
  const hudBox = el('div', { id: 'agy-monitor-native-hud' }, ['Application']);

  for (const node of [navBtn, searchInput, splitPara, thinkWrap, codeEl, userMsg, mdRoot, fontIcon, userProjectCard, hudBox]) {
    body.appendChild(node);
  }

  let legacyStopped = false;
  const sandbox = {
    document,
    NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    setTimeout,
    clearTimeout,
    addEventListener() {},
    removeEventListener() {},
  };
  sandbox.window = sandbox;
  sandbox.__agyMonI18n = {
    stop() {
      legacyStopped = true;
    },
  };

  vm.runInNewContext(buildHostI18nApplyExpr(), sandbox, { filename: 'host_i18n_apply.js' });

  assert.equal(legacyStopped, true, 'v2 installer must stop legacy v1 __agyMonI18n cleanly');
  assert.equal(sandbox.__agyHostI18nApplied, true);
  assert.equal(sandbox.__agyMonitorHostI18n.version, HOST_I18N_VERSION);

  // Translatable UI assertions
  assert.equal(navBtn.textContent, '应用设置');
  assert.equal(searchInput.getAttribute('placeholder'), '搜索...');
  assert.equal(splitPara.textContent, '扫码在远程控制中打开此设备，或复制链接。');
  assert.equal(splitPara.childNodes[1].tagName, 'A', 'inline <a> element must remain intact for React Fiber');
  assert.equal(thinkTrigger.textContent, '已思考 4秒');

  // Protected zone assertions
  assert.equal(thinkBody.textContent, 'Application View Window', 'thinking body sibling must stay untouched');
  assert.equal(codeEl.textContent, 'Application');
  assert.equal(userMsg.textContent, 'Application View Window');
  assert.equal(mdRoot.textContent, 'Remote Control');
  assert.equal(fontIcon.textContent, 'folder', 'google-symbols icon ligature must stay untouched');
  assert.equal(userProjectCard.textContent, 'Window', 'user project card name must stay untouched');
  assert.equal(hudBox.textContent, 'Application', 'AGY Monitor native HUD must stay untouched');

  // Rescan fast-path returns true
  const rescanOk = vm.runInNewContext(buildHostI18nRescanExpr(), sandbox, { filename: 'host_i18n_rescan.js' });
  assert.equal(rescanOk, true);

  // Restore cleanly returns everything to English
  vm.runInNewContext(buildHostI18nRestoreExpr(), sandbox, { filename: 'host_i18n_restore.js' });
  assert.equal(sandbox.__agyHostI18nApplied, undefined);
  assert.equal(navBtn.textContent, 'Application');
  assert.equal(searchInput.getAttribute('placeholder'), 'Search...');
  assert.equal(splitPara.textContent, 'Scan the code to open this device in Remote Control, or copy link.');
  assert.equal(thinkTrigger.textContent, 'Thought for 4s');
});

test('host_i18n scripts parse cleanly and stageLiveHudAssets writes native_host_i18n.js with hash skip', async (t) => {
  assert.doesNotThrow(() => new vm.Script(buildHostI18nRuntimeScript(), { filename: 'host_i18n_runtime.js' }));
  assert.doesNotThrow(() => new vm.Script(buildHostI18nSelfContainedScript(), { filename: 'host_i18n_self.js' }));
  const mainHook = buildMainHookScript();
  assert.doesNotThrow(() => new vm.Script(mainHook, { filename: 'agy-monitor-hud-main.js' }));
  assert.match(mainHook, /native_host_i18n\.js/);
  assert.match(mainHook, /wantHostI18n/);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-host-i18n-stage-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const paths = resolvePaths({
    appDataDir: path.join(tmp, 'appData'),
    geminiConfigDir: path.join(tmp, 'config'),
    pluginDataDir: path.join(tmp, 'pluginData'),
    sidecarDataDir: path.join(tmp, 'sidecarData'),
  });

  const first = await stageLiveHudAssets(paths, null, {});
  assert.equal(first.staged, true);
  const stagedFile = path.join(paths.pluginDataDir, 'native_host_i18n.js');
  assert.equal(fs.existsSync(stagedFile), true);
  assert.ok(fs.statSync(stagedFile).size > 200_000);

  const second = await stageLiveHudAssets(paths, null, {});
  assert.equal(second.skipped, true, 'unchanged native_host_i18n.js must not be rewritten');
});

test('sidebar relative time unification: project badges, sessions formatAgoText, and host_i18n sidebar timestamps all render unified Chinese', () => {
  const now = 1_800_000_000_000;
  const MIN = 60_000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;

  // 1. sessions.mjs formatAgoText
  assert.equal(formatAgoText(now - 20_000, now), '刚刚');
  assert.equal(formatAgoText(now - 15 * MIN, now), '15分钟');
  assert.equal(formatAgoText(now - 5 * HOUR, now), '5小时');
  assert.equal(formatAgoText(now - 18 * DAY, now), '18天');
  assert.equal(formatAgoText(now - 65 * DAY, now), '2个月');
  assert.equal(formatAgoText(now - 362 * DAY, now), '11个月');
  assert.equal(formatAgoText(now - 400 * DAY, now), '1年');

  // 2. hud_injector.mjs fmtProjectAgo
  const hudSrc = buildNativeHudRendererScript();
  const fnMatch = hudSrc.match(/function fmtProjectAgo\(modifiedMs, nowMs\) \{[\s\S]*?\n  \}/);
  assert.ok(fnMatch, 'expected fmtProjectAgo inside buildNativeHudRendererScript');
  const fmtProjectAgo = vm.runInNewContext(`(${fnMatch[0]})`);
  assert.deepEqual({ ...fmtProjectAgo(now - 15_000, now) }, { text: '刚刚', tier: 'active' });
  assert.deepEqual({ ...fmtProjectAgo(now - 12 * MIN, now) }, { text: '12分钟', tier: 'active' });
  assert.deepEqual({ ...fmtProjectAgo(now - 7 * HOUR, now) }, { text: '7小时', tier: 'active' });
  assert.deepEqual({ ...fmtProjectAgo(now - 18 * DAY, now) }, { text: '18天', tier: 'stale' });
  assert.deepEqual({ ...fmtProjectAgo(now - 68 * DAY, now) }, { text: '2个月', tier: 'dormant' });
  assert.deepEqual({ ...fmtProjectAgo(now - 420 * DAY, now) }, { text: '1年', tier: 'dormant' });

  // 3. host_i18n helper + live MiniDom sidebar compact time localization
  const bundle = loadHostI18nBundle();
  assert.equal(translateHostTextForTest('<1m', bundle), '刚刚');
  assert.equal(translateHostTextForTest('2mo', bundle), '2个月');
  assert.equal(translateHostTextForTest('14mo', bundle), '1年');
  assert.equal(translateHostTextForTest('5d', bundle), null, 'short unit outside sidebar stays untouched');
  assert.equal(translateHostTextForTest('5d', bundle, { sidebarTime: true }), '5天');
  assert.equal(translateHostTextForTest('65d', bundle, { sidebarTime: true }), '2个月');
  assert.equal(translateHostTextForTest('2w', bundle, { sidebarTime: true }), '2周');
  assert.equal(translateHostTextForTest('1y', bundle, { sidebarTime: true }), '1年');
  assert.equal(translateHostTextForTest('3D', bundle, { sidebarTime: true }), null, 'uppercase 3D must stay untouched');
  assert.equal(translateHostTextForTest('1M', bundle, { sidebarTime: true }), null, 'uppercase 1M must stay untouched');

  const { el, body, document } = createMiniDom();
  const sJust = el('span', {}, ['<1m']);
  const sMin = el('span', {}, ['12m']);
  const sHour = el('span', {}, ['5h']);
  const sDay = el('span', {}, ['19d']);
  const sBigDay = el('span', {}, ['68d']);
  const sMonth = el('span', {}, ['2mo']);
  const sYear = el('span', {}, ['1y']);
  const sUpper = el('span', {}, ['3D']);
  const sidebarNav = el('nav', { role: 'navigation' }, [sJust, sMin, sHour, sDay, sBigDay, sMonth, sYear, sUpper]);
  const outsideDay = el('span', {}, ['5d']);
  body.appendChild(sidebarNav);
  body.appendChild(outsideDay);

  const sandbox = {
    document,
    NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    setTimeout,
    clearTimeout,
    addEventListener() {},
    removeEventListener() {},
  };
  sandbox.window = sandbox;
  vm.runInNewContext(buildHostI18nApplyExpr(), sandbox, { filename: 'host_i18n_sidebar_time.js' });

  assert.equal(sJust.textContent, '刚刚');
  assert.equal(sMin.textContent, '12分钟');
  assert.equal(sHour.textContent, '5小时');
  assert.equal(sDay.textContent, '19天');
  assert.equal(sBigDay.textContent, '2个月');
  assert.equal(sMonth.textContent, '2个月');
  assert.equal(sYear.textContent, '1年');
  assert.equal(sUpper.textContent, '3D');
  assert.equal(outsideDay.textContent, '5d');

  vm.runInNewContext(buildHostI18nRestoreExpr(), sandbox, { filename: 'host_i18n_sidebar_restore.js' });
  assert.equal(sMonth.textContent, '2mo');
  assert.equal(sBigDay.textContent, '68d');
});

function buildSyntheticStoredZip(entries) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const dataBuf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0, 8);
    lh.writeUInt32LE(dataBuf.length, 18);
    lh.writeUInt32LE(dataBuf.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    localParts.push(lh, nameBuf, dataBuf);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 10);
    cd.writeUInt32LE(dataBuf.length, 20);
    cd.writeUInt32LE(dataBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    cdParts.push(cd, nameBuf);

    offset += lh.length + nameBuf.length + dataBuf.length;
  }
  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function buildSyntheticAsarForI18n(files) {
  const root = { files: {} };
  const chunks = [];
  let offset = 0;
  for (const [rel, content] of Object.entries(files)) {
    const buf = Buffer.from(content, 'utf8');
    const parts = rel.split('/');
    let cur = root;
    for (let i = 0; i < parts.length - 1; i += 1) {
      cur.files[parts[i]] = cur.files[parts[i]] || { files: {} };
      cur = cur.files[parts[i]];
    }
    cur.files[parts[parts.length - 1]] = { size: buf.length, offset: String(offset) };
    chunks.push(buf);
    offset += buf.length;
  }
  const jsonBuf = Buffer.from(JSON.stringify(root), 'utf8');
  const pad = (4 - (jsonBuf.length % 4)) % 4;
  const headerPadded = Buffer.concat([jsonBuf, Buffer.alloc(pad)]);
  const headerSize = 4 + 4 + headerPadded.length;
  const pre = Buffer.alloc(16);
  pre.writeUInt32LE(4, 0);
  pre.writeUInt32LE(headerSize, 4);
  pre.writeUInt32LE(headerSize - 4, 8);
  pre.writeUInt32LE(jsonBuf.length, 12);
  return Buffer.concat([pre, headerPadded, ...chunks]);
}

test('official host i18n detection: scans embedded ZIP locales, enforces version/pack fallback, and powers /api/language multi-language switching', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-official-i18n-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
  clearOfficialHostI18nCache();

  // 1. Synthetic modern language_server binary with embedded official WebUI ZIP (15 real locales + en-XA pseudo-locale)
  const modernLsPath = path.join(tmpDir, 'modern', 'bin', 'language_server.exe');
  fs.mkdirSync(path.dirname(modernLsPath), { recursive: true });
  const zipEntries = [
    ['index.html', '<!doctype html><html></html>'],
    ['main.js', 'console.log("jetski");'],
    ['i18n/en-XA.json', '{}'],
    ...OFFICIAL_HOST_LANGUAGES.map((item) => [`i18n/${item.code}.json`, '{}']),
  ];
  const fakeBinaryPrefix = Buffer.from('MZ' + 'x'.repeat(2048), 'utf8');
  const embeddedZip = buildSyntheticStoredZip(zipEntries);
  fs.writeFileSync(modernLsPath, Buffer.concat([fakeBinaryPrefix, embeddedZip, Buffer.from('TRAILER')]));

  const scanModern = scanEmbeddedOfficialI18nZip(modernLsPath);
  assert.equal(scanModern.found, true);
  assert.equal(scanModern.hasMainJs, true);
  assert.equal(scanModern.locales.length, OFFICIAL_HOST_LANGUAGES.length);
  assert.ok(!scanModern.locales.includes('en-XA'), 'pseudo-locale en-XA must be filtered out');
  assert.ok(scanModern.locales.includes('zh-CN') && scanModern.locales.includes('ja') && scanModern.locales.includes('ko'));

  // 2. Old Antigravity version (< 2.0.0) MUST fall back to legacy mode even if binary exists
  const oldVerRes = inspectOfficialHostI18nSupport({
    paths: { languageServerPath: modernLsPath, pluginDataDir: path.join(tmpDir, 'pd-oldver') },
    appVersion: '1.9.8',
    force: true,
  });
  assert.equal(oldVerRes.supported, false);
  assert.equal(oldVerRes.reason, 'app_version_too_old');
  assert.equal(oldVerRes.legacyFallback, true);
  assert.deepEqual(oldVerRes.languages.map((x) => x.code), ['zh-CN', 'en']);

  // 3. Old binary without embedded i18n/*.json MUST fall back to legacy mode
  const oldLsPath = path.join(tmpDir, 'old', 'bin', 'language_server.exe');
  fs.mkdirSync(path.dirname(oldLsPath), { recursive: true });
  fs.writeFileSync(oldLsPath, Buffer.from('MZ_NO_I18N_PACK_HERE'.repeat(128), 'utf8'));
  const missingPackRes = inspectOfficialHostI18nSupport({
    paths: { languageServerPath: oldLsPath, pluginDataDir: path.join(tmpDir, 'pd-nopack') },
    appVersion: '2.35.0',
    force: true,
  });
  assert.equal(missingPackRes.supported, false);
  assert.equal(missingPackRes.reason, 'no_official_pack');
  assert.equal(missingPackRes.legacyFallback, true);

  // 4. Missing binary MUST fall back to legacy mode
  const missingBinRes = inspectOfficialHostI18nSupport({
    paths: { languageServerPath: '', pluginDataDir: path.join(tmpDir, 'pd-missing') },
    appVersion: '2.41.2',
    force: true,
  });
  assert.equal(missingBinRes.supported, false);
  assert.equal(missingBinRes.reason, 'ls_not_found');
  assert.equal(missingBinRes.legacyFallback, true);

  // 5. Modern Antigravity 2.41.2 with official pack enables all 15 languages in GET /api/preferences & POST /api/language
  const modernAsar = path.join(tmpDir, 'modern', 'app.asar');
  fs.writeFileSync(
    modernAsar,
    buildSyntheticAsarForI18n({
      'package.json': JSON.stringify({ name: 'antigravity', version: '2.41.2', main: 'dist/main.js' }),
      'dist/main.js': '"use strict";\n',
    }),
  );
  const modernPaths = {
    ...resolvePaths({
      appDataDir: path.join(tmpDir, 'modern-appdata'),
      geminiConfigDir: path.join(tmpDir, 'modern-config'),
      hostAsarPath: modernAsar,
    }),
    languageServerPath: modernLsPath,
  };
  const modernStorage = createStorage(modernPaths);
  await modernStorage.updatePrefs({ antiBanLevel: 'off', antiBanMode: false });
  const modernRoutes = createMonitorHandlers({ paths: modernPaths, storage: modernStorage });

  const modernPrefs = await modernRoutes.get('GET /api/preferences')();
  assert.equal(modernPrefs.hostI18n.supported, true);
  assert.equal(modernPrefs.hostI18n.localeCount, 15);
  assert.equal(modernPrefs.hostI18n.legacyFallback, false);

  const jaRes = await modernRoutes.get('POST /api/language')({ language: 'ja' });
  assert.equal(jaRes.ok, true);
  assert.equal(jaRes.language, 'ja');
  assert.equal(jaRes.hostI18n.supported, true);
  assert.equal((await modernStorage.getPrefs()).language, 'ja');

  const badOfficialRes = await modernRoutes.get('POST /api/language')({ language: 'xx-INVALID' });
  assert.equal(badOfficialRes.status, 400);

  // 6. Legacy fallback API route: when official pack is absent, only zh-CN / en are accepted (keeps old behavior intact)
  const oldAsar = path.join(tmpDir, 'old', 'app.asar');
  fs.writeFileSync(
    oldAsar,
    buildSyntheticAsarForI18n({
      'package.json': JSON.stringify({ name: 'antigravity', version: '2.35.0', main: 'dist/main.js' }),
      'dist/main.js': '"use strict";\n',
    }),
  );
  const oldPaths = {
    ...resolvePaths({
      appDataDir: path.join(tmpDir, 'old-appdata'),
      geminiConfigDir: path.join(tmpDir, 'old-config'),
      hostAsarPath: oldAsar,
    }),
    languageServerPath: oldLsPath,
  };
  const oldStorage = createStorage(oldPaths);
  await oldStorage.updatePrefs({ antiBanLevel: 'off', antiBanMode: false });
  const oldRoutes = createMonitorHandlers({ paths: oldPaths, storage: oldStorage });

  const oldPrefs = await oldRoutes.get('GET /api/preferences')();
  assert.equal(oldPrefs.hostI18n.supported, false);
  assert.equal(oldPrefs.hostI18n.engine, 'legacy');
  const legacyZh = await oldRoutes.get('POST /api/language')({ language: 'zh-CN' });
  assert.equal(legacyZh.ok, true);
  assert.equal(legacyZh.hostI18n.engine, 'legacy');
  const legacyJaRejected = await oldRoutes.get('POST /api/language')({ language: 'ja' });
  assert.equal(legacyJaRejected.status, 400);
});

test('native Electron main hook: official i18n webRequest redirect, live reload on switch, anti-ban bypass, and automatic legacy fallback', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-hook-official-i18n-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const pluginDir = path.join(tmpDir, '.gemini', 'config', 'plugins', 'agy-monitor');
  const dataDir = path.join(tmpDir, '.gemini', 'antigravity', 'plugin_data', 'agy-monitor');
  const resDir = path.join(tmpDir, 'antigravity-res');
  const lsPath = path.join(resDir, 'bin', 'language_server.exe');
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(path.dirname(lsPath), { recursive: true });
  fs.writeFileSync(path.join(pluginDir, 'plugin.json'), '{"name":"agy-monitor"}', 'utf8');
  fs.writeFileSync(
    path.join(dataDir, 'user_prefs.json'),
    JSON.stringify({ antiBanLevel: 'off', antiBanMode: false, language: 'ja' }),
    'utf8',
  );
  fs.writeFileSync(path.join(dataDir, 'themes.json'), JSON.stringify({ hudEnabled: false }), 'utf8');

  const embeddedZip = buildSyntheticStoredZip([
    ['main.js', 'console.log(1);'],
    ['i18n/en.json', '{}'],
    ['i18n/zh-CN.json', '{}'],
    ['i18n/ja.json', '{}'],
    ['i18n/ko.json', '{}'],
  ]);
  fs.writeFileSync(lsPath, Buffer.concat([Buffer.from('MZ' + 'a'.repeat(512)), embeddedZip]));

  let beforeReqFilter = null;
  let beforeReqHandler = null;
  let readyCallback = null;
  let reloadCount = 0;
  const hubWc = {
    id: 101,
    isDestroyed: () => false,
    getType: () => 'window',
    getURL: () => 'https://127.0.0.1:54321/',
    on: () => {},
    once: () => {},
    reloadIgnoringCache: () => { reloadCount += 1; },
    executeJavaScript: async () => true,
  };
  const overlayWc = {
    id: 202,
    isDestroyed: () => false,
    getType: () => 'webview',
    getURL: () => 'https://127.0.0.1:54321/browser-overlay',
  };
  const fakeWin = { webContents: hubWc };

  let watchHandler = null;
  const fakeFs = {
    ...fs,
    watch: (_dir, cb) => {
      watchHandler = cb;
      return { unref() {}, close() {} };
    },
  };

  const timers = [];
  const fakeElectron = {
    app: {
      getVersion: () => '2.41.2',
      isReady: () => false,
      commandLine: { hasSwitch: () => false, appendSwitch: () => {} },
      whenReady: () => ({
        then: (fn) => {
          readyCallback = fn;
          return { catch: () => {} };
        },
      }),
      on: () => {},
    },
    BrowserWindow: {
      fromWebContents: (wc) => (wc === hubWc ? fakeWin : null),
    },
    webContents: {
      getAllWebContents: () => [hubWc],
      fromId: (id) => (id === 101 ? hubWc : id === 202 ? overlayWc : null),
    },
    session: {
      defaultSession: {
        webRequest: {
          onBeforeRequest: (filter, handler) => {
            beforeReqFilter = filter;
            beforeReqHandler = handler;
          },
        },
      },
    },
  };

  vm.runInNewContext(
    buildMainHookScript(),
    {
      require: (mod) => {
        if (mod === 'fs' || mod === 'original-fs') return fakeFs;
        if (mod === 'path') return path;
        if (mod === 'os') return { ...os, homedir: () => tmpDir };
        if (mod === 'electron') return fakeElectron;
        throw new Error(`Unexpected require: ${mod}`);
      },
      module: { exports: {} },
      exports: {},
      process: {
        env: {
          AGY_MONITOR_PLUGIN_DATA_DIR: dataDir,
          AGY_MONITOR_PLUGIN_ROOT: pluginDir,
          AGY_MONITOR_LS_PATH: lsPath,
        },
        resourcesPath: resDir,
        platform: process.platform,
        pid: 9876,
        on: () => {},
      },
      globalThis: {},
      Buffer,
      URL,
      setTimeout: (fn) => {
        timers.push(fn);
        return timers.length;
      },
      setInterval: () => 1,
      clearTimeout: () => {},
      clearInterval: () => {},
    },
    { filename: 'agy-monitor-hud-main-official-i18n.js' },
  );

  assert.equal(typeof readyCallback, 'function');
  readyCallback();
  await new Promise((r) => setTimeout(r, 25));

  assert.ok(beforeReqFilter && Array.isArray(beforeReqFilter.urls));
  assert.equal(typeof beforeReqHandler, 'function');

  // 1. Redirects /i18n/en.json?v=abc -> /i18n/ja.json?v=abc for Hub window
  let redirectOut = null;
  beforeReqHandler(
    { url: 'https://127.0.0.1:54321/i18n/en.json?v=2247c7df', webContentsId: 101 },
    (res) => { redirectOut = res; },
  );
  assert.equal(redirectOut?.redirectURL, 'https://127.0.0.1:54321/i18n/ja.json?v=2247c7df');

  // 2. Does NOT redirect when already requesting target locale (prevents infinite redirect loop)
  let sameOut = null;
  beforeReqHandler(
    { url: 'https://127.0.0.1:54321/i18n/ja.json?v=2247c7df', webContentsId: 101 },
    (res) => { sameOut = res; },
  );
  assert.equal(sameOut?.redirectURL, undefined);
  assert.equal(Object.keys(sameOut || {}).length, 0);

  // 3. Does NOT redirect non-Hub webContents (e.g. browser overlay webview)
  let nonHubOut = null;
  beforeReqHandler(
    { url: 'https://127.0.0.1:54321/i18n/en.json?v=2247c7df', webContentsId: 202 },
    (res) => { nonHubOut = res; },
  );
  assert.equal(nonHubOut?.redirectURL, undefined);
  assert.equal(Object.keys(nonHubOut || {}).length, 0);

  // 4. Heartbeat reports officialI18nCapable + officialI18nActive + locale='ja', zero cold-start reload
  const hb = readNativeHudHeartbeat({ nativeHudStatusFile: path.join(dataDir, 'native_hud_status.json') });
  assert.equal(hb.officialI18nCapable, true);
  assert.equal(hb.officialI18nSupported, true);
  assert.equal(hb.officialI18nActive, true);
  assert.equal(hb.officialI18nLocale, 'ja');
  assert.equal(hb.i18nMode, 'official');
  assert.equal(reloadCount, 0, 'cold start must not trigger redundant reload');

  // 5. Switching language live to 'ko' updates redirect target AND triggers cache-bypassing reload on Hub webContents
  fs.writeFileSync(
    path.join(dataDir, 'user_prefs.json'),
    JSON.stringify({ antiBanLevel: 'off', antiBanMode: false, language: 'ko' }),
    'utf8',
  );
  assert.equal(typeof watchHandler, 'function');
  watchHandler('change', 'user_prefs.json');
  while (timers.length > 0) {
    const fn = timers.shift();
    fn();
  }
  await new Promise((r) => setTimeout(r, 25));

  assert.equal(reloadCount, 1, 'live official language switch must trigger reloadIgnoringCache once');
  let koOut = null;
  beforeReqHandler(
    { url: 'https://127.0.0.1:54321/i18n/en.json?v=2247c7df', webContentsId: 101 },
    (res) => { koOut = res; },
  );
  assert.equal(koOut?.redirectURL, 'https://127.0.0.1:54321/i18n/ko.json?v=2247c7df');

  // 6. Turning Anti-Ban ON immediately stops intercepting /i18n/*.json
  fs.writeFileSync(
    path.join(dataDir, 'user_prefs.json'),
    JSON.stringify({ antiBanLevel: 'medium', antiBanMode: true, language: 'ko' }),
    'utf8',
  );
  watchHandler('change', 'user_prefs.json');
  while (timers.length > 0) {
    const fn = timers.shift();
    fn();
  }
  await new Promise((r) => setTimeout(r, 25));
  let antiBanOut = null;
  beforeReqHandler(
    { url: 'https://127.0.0.1:54321/i18n/en.json?v=2247c7df', webContentsId: 101 },
    (res) => { antiBanOut = res; },
  );
  assert.equal(antiBanOut?.redirectURL, undefined);
  assert.equal(Object.keys(antiBanOut || {}).length, 0);
});
