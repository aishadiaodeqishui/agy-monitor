import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { resolvePaths } from '../sidecars/agy_monitor/backend/paths.mjs';
import {
  REPO_URL,
  applyPluginUpdate,
  checkForUpdates,
  compareSemver,
  listOfficialReleases,
  openRepoInBrowser,
  parseStrictSemver,
  resetUpdateCheckCache,
} from '../sidecars/agy_monitor/backend/updater.mjs';

const execFileAsync = promisify(execFile);

function makeFakePluginEnv(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-updater-test-'));
  const pluginRoot = path.join(root, 'installed');
  const pluginDataDir = path.join(root, 'data');
  fs.mkdirSync(path.join(pluginRoot, 'hooks'), { recursive: true });
  fs.mkdirSync(path.join(pluginRoot, 'rules'), { recursive: true });
  fs.mkdirSync(path.join(pluginRoot, 'sidecars', 'agy_monitor'), { recursive: true });
  fs.mkdirSync(pluginDataDir, { recursive: true });

  fs.writeFileSync(path.join(pluginRoot, 'plugin.json'), JSON.stringify({ name: 'agy-monitor', version: '1.0.0' }));
  fs.writeFileSync(path.join(pluginRoot, 'hooks.json'), '{}');
  fs.writeFileSync(path.join(pluginRoot, 'hooks', 'mastery_summary_hook.mjs'), '// old hook\n');
  fs.writeFileSync(path.join(pluginRoot, 'rules', 'AGENTS.md'), '# My Custom User Rule\n');
  fs.writeFileSync(path.join(pluginRoot, 'sidecars', 'agy_monitor', 'sidecar.json'), '{}');
  fs.writeFileSync(path.join(pluginRoot, 'sidecars', 'agy_monitor', 'main.mjs'), '// old main\n');
  fs.writeFileSync(path.join(pluginDataDir, 'themes.json'), JSON.stringify({ activeWallpaperId: 'wp-3' }));

  const paths = resolvePaths({
    pluginRoot,
    pluginDataDir,
    appDataDir: path.join(root, 'appData'),
    geminiConfigDir: path.join(root, 'config'),
    sidecarDataDir: path.join(root, 'sidecarData'),
  });

  t.after(() => {
    resetUpdateCheckCache();
    fs.rmSync(root, { recursive: true, force: true });
  });
  return { root, pluginRoot, pluginDataDir, paths };
}

test('compareSemver & checkForUpdates detect commit and semver updates accurately', async (t) => {
  assert.equal(compareSemver('1.0.1', '1.0.0'), 1);
  assert.equal(compareSemver('v1.0.0', '1.0.0'), 0);
  assert.equal(compareSemver('1.0.0', '1.2.0'), -1);

  const { paths, pluginDataDir } = makeFakePluginEnv(t);
  fs.writeFileSync(
    path.join(pluginDataDir, 'install_meta.json'),
    JSON.stringify({ version: '1.0.0', commitSha: 'aaaaaaa111111111111111111111111111111111', updatedAtMs: 1000 }),
  );

  const fakeFetchNewer = async (url) => {
    if (url.includes('/commits/main')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          sha: 'bbbbbbb222222222222222222222222222222222',
          commit: { message: 'fix: prevent ghost hud\ndetails', committer: { date: '2026-11-20T09:00:00Z' } },
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ tag_name: 'v1.0.1' }),
    };
  };

  const res = await checkForUpdates(paths, { force: true, fetchImpl: fakeFetchNewer, nowMs: 5000 });
  assert.equal(res.ok, true);
  assert.equal(res.hasUpdate, true);
  assert.equal(res.remoteSha, 'bbbbbbb');
  assert.equal(res.remoteVersion, '1.0.1');
  assert.equal(res.remoteMessage, 'fix: prevent ghost hud');
  assert.equal(res.repoUrl, REPO_URL);

  // Same SHA + same version -> up to date
  fs.writeFileSync(
    path.join(pluginDataDir, 'install_meta.json'),
    JSON.stringify({ version: '1.0.0', commitSha: 'bbbbbbb222222222222222222222222222222222', updatedAtMs: 5000 }),
  );
  const fakeFetchSame = async (url) => {
    if (url.includes('/commits/main')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          sha: 'bbbbbbb222222222222222222222222222222222',
          commit: { message: 'same', committer: { date: '2026-11-20T09:00:00Z' } },
        }),
      };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const sameRes = await checkForUpdates(paths, { force: true, fetchImpl: fakeFetchSame, nowMs: 6000 });
  assert.equal(sameRes.ok, true);
  assert.equal(sameRes.hasUpdate, false);

  // Same release semver (1.0.8 === 1.0.8) with a newer docs commit on main & stale 1.0.7 install_meta -> NOT an update
  fs.writeFileSync(path.join(paths.pluginRoot, 'plugin.json'), JSON.stringify({ name: 'agy-monitor', version: '1.0.8' }));
  fs.writeFileSync(
    path.join(pluginDataDir, 'install_meta.json'),
    JSON.stringify({ version: '1.0.7', commitSha: '078b23da94f272b459f289fefa799cda1b57006d', updatedAtMs: 1000 }),
  );
  const fakeFetchSameReleaseDiffSha = async (url) => {
    if (url.includes('/commits/main')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          sha: '1752032999999999999999999999999999999999',
          commit: { message: 'docs: update README', committer: { date: '2026-11-21T20:30:00Z' } },
        }),
      };
    }
    return { ok: true, status: 200, json: async () => ({ tag_name: 'v1.0.8' }) };
  };
  const sameVerRes = await checkForUpdates(paths, { force: true, fetchImpl: fakeFetchSameReleaseDiffSha, nowMs: 7000 });
  assert.equal(sameVerRes.ok, true);
  assert.equal(sameVerRes.hasUpdate, false);

  // Local version ahead of remote release (1.0.9 > 1.0.8) -> NEVER prompt downgrade
  fs.writeFileSync(path.join(paths.pluginRoot, 'plugin.json'), JSON.stringify({ name: 'agy-monitor', version: '1.0.9' }));
  const aheadRes = await checkForUpdates(paths, { force: true, fetchImpl: fakeFetchSameReleaseDiffSha, nowMs: 8000 });
  assert.equal(aheadRes.ok, true);
  assert.equal(aheadRes.hasUpdate, false);
});

test('applyPluginUpdate mirrors validated zip while preserving rules/AGENTS.md and user settings, and openRepoInBrowser uses official URL', async (t) => {
  const { root, pluginRoot, pluginDataDir, paths } = makeFakePluginEnv(t);

  // Build a real valid zip archive matching GitHub's agy-monitor-main/ layout (>10KB payload)
  const stageDir = path.join(root, 'stage', 'agy-monitor-main');
  fs.mkdirSync(path.join(stageDir, 'hooks'), { recursive: true });
  fs.mkdirSync(path.join(stageDir, 'rules'), { recursive: true });
  fs.mkdirSync(path.join(stageDir, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(stageDir, 'sidecars', 'agy_monitor'), { recursive: true });

  fs.writeFileSync(path.join(stageDir, 'plugin.json'), JSON.stringify({ name: 'agy-monitor', version: '1.1.0' }));
  fs.writeFileSync(path.join(stageDir, 'hooks.json'), '{"updated":true}');
  fs.writeFileSync(path.join(stageDir, 'hooks', 'mastery_summary_hook.mjs'), '// new hook v1.1.0\n');
  fs.writeFileSync(path.join(stageDir, 'rules', 'AGENTS.md'), '# Default Upstream Rule Should NOT Overwrite\n');
  fs.writeFileSync(path.join(stageDir, 'sidecars', 'agy_monitor', 'sidecar.json'), '{"v":2}');
  fs.writeFileSync(path.join(stageDir, 'sidecars', 'agy_monitor', 'main.mjs'), '// new main v1.1.0\n');
  // Pad an asset file with incompressible random bytes so zip exceeds 10KB minimum integrity guard
  fs.writeFileSync(path.join(stageDir, 'assets', 'payload.bin'), crypto.randomBytes(18 * 1024));

  const testZipPath = path.join(root, 'fake-release.zip');
  if (process.platform === 'win32') {
    await execFileAsync('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Compress-Archive -Path '${stageDir.replace(/'/g, "''")}' -DestinationPath '${testZipPath.replace(/'/g, "''")}' -Force`,
    ]);
  } else {
    await execFileAsync('zip', ['-rq', testZipPath, 'agy-monitor-main'], { cwd: path.join(root, 'stage') });
  }
  const zipBytes = fs.readFileSync(testZipPath);

  const fakeFetch = async (url) => {
    if (url.includes('/commits/main')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          sha: 'ccccccc333333333333333333333333333333333',
          commit: { message: 'feat: release v1.1.0', committer: { date: '2026-11-20T10:00:00Z' } },
        }),
      };
    }
    if (url.includes('/releases/latest')) {
      return { ok: true, status: 200, json: async () => ({ tag_name: 'v1.1.0' }) };
    }
    if (url.includes('/zip/refs/heads/main')) {
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => zipBytes.buffer.slice(zipBytes.byteOffset, zipBytes.byteOffset + zipBytes.byteLength),
      };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  let backdropCalled = false;
  const updRes = await applyPluginUpdate(paths, {
    fetchImpl: fakeFetch,
    ensureBackdropFn: async () => {
      backdropCalled = true;
      return { compiled: true };
    },
    nowMs: 999999,
  });

  assert.equal(updRes.ok, true);
  assert.equal(updRes.updated, true);
  assert.equal(updRes.version, '1.1.0');
  assert.equal(updRes.shortSha, 'ccccccc');
  if (process.platform === 'win32') {
    assert.equal(backdropCalled, true);
  }

  // Core files updated, user rules & user data strictly preserved
  assert.equal(fs.readFileSync(path.join(pluginRoot, 'sidecars', 'agy_monitor', 'main.mjs'), 'utf8'), '// new main v1.1.0\n');
  assert.equal(fs.readFileSync(path.join(pluginRoot, 'rules', 'AGENTS.md'), 'utf8'), '# My Custom User Rule\n');
  assert.equal(JSON.parse(fs.readFileSync(path.join(pluginDataDir, 'themes.json'), 'utf8')).activeWallpaperId, 'wp-3');
  const meta = JSON.parse(fs.readFileSync(path.join(pluginDataDir, 'install_meta.json'), 'utf8'));
  assert.equal(meta.commitSha, 'ccccccc333333333333333333333333333333333');

  // openRepoInBrowser strictly launches official REPO_URL
  const launched = [];
  const openRes = openRepoInBrowser({
    platform: 'win32',
    spawnImpl: (cmd, args) => {
      launched.push({ cmd, args });
      return { unref() {} };
    },
  });
  assert.equal(openRes.ok, true);
  assert.equal(openRes.url, REPO_URL);
  assert.equal(launched[0].cmd, 'rundll32.exe');
  assert.deepEqual(launched[0].args, ['url.dll,FileProtocolHandler', REPO_URL]);
});

test('listOfficialReleases & applyPluginUpdate(targetVersion) support exact version rollback/upgrade and reject invalid semver', async (t) => {
  const { root, pluginRoot, pluginDataDir, paths } = makeFakePluginEnv(t);
  fs.writeFileSync(path.join(pluginRoot, 'plugin.json'), JSON.stringify({ name: 'agy-monitor', version: '1.1.1' }));

  assert.equal(parseStrictSemver('v1.0.13'), '1.0.13');
  assert.equal(parseStrictSemver('1.1.1'), '1.1.1');
  assert.equal(parseStrictSemver('../evil'), '');
  assert.equal(parseStrictSemver('1.0.0;rm -rf'), '');

  // Reject invalid targetVersion before touching network
  const badRes = await applyPluginUpdate(paths, { targetVersion: '../evil' });
  assert.equal(badRes.ok, false);
  assert.equal(badRes.status, 400);

  // Build valid rollback tag zip for v1.0.13
  const stageDir = path.join(root, 'stage-rollback', 'agy-monitor-1.0.13');
  fs.mkdirSync(path.join(stageDir, 'hooks'), { recursive: true });
  fs.mkdirSync(path.join(stageDir, 'rules'), { recursive: true });
  fs.mkdirSync(path.join(stageDir, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(stageDir, 'sidecars', 'agy_monitor'), { recursive: true });
  fs.writeFileSync(path.join(stageDir, 'plugin.json'), JSON.stringify({ name: 'agy-monitor', version: '1.0.13' }));
  fs.writeFileSync(path.join(stageDir, 'hooks.json'), '{}');
  fs.writeFileSync(path.join(stageDir, 'hooks', 'mastery_summary_hook.mjs'), '// hook v1.0.13\n');
  fs.writeFileSync(path.join(stageDir, 'rules', 'AGENTS.md'), '# Upstream should not overwrite\n');
  fs.writeFileSync(path.join(stageDir, 'sidecars', 'agy_monitor', 'sidecar.json'), '{}');
  fs.writeFileSync(path.join(stageDir, 'sidecars', 'agy_monitor', 'main.mjs'), '// main v1.0.13\n');
  fs.writeFileSync(path.join(stageDir, 'assets', 'payload.bin'), crypto.randomBytes(18 * 1024));

  const rollbackZipPath = path.join(root, 'rollback-1.0.13.zip');
  if (process.platform === 'win32') {
    await execFileAsync('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Compress-Archive -Path '${stageDir.replace(/'/g, "''")}' -DestinationPath '${rollbackZipPath.replace(/'/g, "''")}' -Force`,
    ]);
  } else {
    await execFileAsync('zip', ['-rq', rollbackZipPath, 'agy-monitor-1.0.13'], {
      cwd: path.join(root, 'stage-rollback'),
    });
  }
  const zipBytes = fs.readFileSync(rollbackZipPath);

  const requestedUrls = [];
  const fakeFetch = async (url) => {
    const u = String(url);
    requestedUrls.push(u);
    if (u.includes('/releases?per_page=')) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { tag_name: 'v1.0.13', name: 'v1.0.13', body: '- TTFT exact', published_at: '2026-11-22T10:00:00Z' },
          { tag_name: 'v1.1.1', name: 'v1.1.1', body: '- Changelog modal', published_at: '2026-11-24T08:00:00Z' },
          { tag_name: 'v9.9.9', draft: true, name: 'draft' },
        ],
      };
    }
    if (u.includes('/commits/main')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          sha: 'ddddddd444444444444444444444444444444444',
          commit: { message: 'release v1.1.1', committer: { date: '2026-11-24T08:00:00Z' } },
        }),
      };
    }
    if (u.includes('/releases/latest')) {
      return { ok: true, status: 200, json: async () => ({ tag_name: 'v1.1.1' }) };
    }
    if (u.includes('/zip/refs/tags/v1.0.13')) {
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => zipBytes.buffer.slice(zipBytes.byteOffset, zipBytes.byteOffset + zipBytes.byteLength),
      };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const relList = await listOfficialReleases(paths, { force: true, fetchImpl: fakeFetch, nowMs: 10000 });
  assert.equal(relList.ok, true);
  assert.equal(relList.currentVersion, '1.1.1');
  assert.deepEqual(relList.releases.map((r) => r.version), ['1.1.1', '1.0.13']);

  const rbRes = await applyPluginUpdate(paths, {
    targetVersion: '1.0.13',
    fetchImpl: fakeFetch,
    ensureBackdropFn: async () => ({ compiled: true }),
    nowMs: 20000,
  });
  assert.equal(rbRes.ok, true);
  assert.equal(rbRes.action, 'rollback');
  assert.equal(rbRes.previousVersion, '1.1.1');
  assert.equal(rbRes.version, '1.0.13');
  assert.equal(rbRes.status.hasUpdate, true);
  assert.equal(rbRes.status.remoteVersion, '1.1.1');
  assert.ok(requestedUrls.some((u) => u.includes('/zip/refs/tags/v1.0.13')));
  assert.equal(fs.readFileSync(path.join(pluginRoot, 'sidecars', 'agy_monitor', 'main.mjs'), 'utf8'), '// main v1.0.13\n');
  assert.equal(fs.readFileSync(path.join(pluginRoot, 'rules', 'AGENTS.md'), 'utf8'), '# My Custom User Rule\n');
  assert.equal(JSON.parse(fs.readFileSync(path.join(pluginDataDir, 'themes.json'), 'utf8')).activeWallpaperId, 'wp-3');
});

test('applyPluginUpdate preserves hooks.json toggles and refreshes managed Boost rules block when user_prefs.json exists', async (t) => {
  const { root, pluginRoot, pluginDataDir, paths } = makeFakePluginEnv(t);

  fs.writeFileSync(path.join(pluginRoot, 'plugin.json'), JSON.stringify({ name: 'agy-monitor', version: '1.4.1' }));
  fs.writeFileSync(
    path.join(pluginRoot, 'hooks.json'),
    JSON.stringify({
      'agy-mastery-self-summary': { enabled: false, PreInvocation: [] },
      'agy-danger-guard': { enabled: true, PreToolUse: [] },
      'agy-session-handoff': { enabled: true, PreInvocation: [] },
    }),
  );
  fs.writeFileSync(
    path.join(pluginRoot, 'rules', 'AGENTS.md'),
    '# My Personal Rule\n\n<!-- AGY-MONITOR-BOOST:START -->\nOLD STALE BOOST RULE\n<!-- AGY-MONITOR-BOOST:END -->\n',
  );
  fs.writeFileSync(
    path.join(pluginDataDir, 'user_prefs.json'),
    JSON.stringify({ boost: { contextOpt: true, batchOps: true, dangerGuard: true, sessionHandoff: true } }),
  );
  fs.writeFileSync(
    path.join(pluginDataDir, 'mastery_config.json'),
    JSON.stringify({ enabled: false, source: 'self' }),
  );

  const stageDir = path.join(root, 'stage-hooks', 'agy-monitor-main');
  fs.mkdirSync(path.join(stageDir, 'hooks'), { recursive: true });
  fs.mkdirSync(path.join(stageDir, 'rules'), { recursive: true });
  fs.mkdirSync(path.join(stageDir, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(stageDir, 'sidecars', 'agy_monitor'), { recursive: true });
  fs.writeFileSync(path.join(stageDir, 'plugin.json'), JSON.stringify({ name: 'agy-monitor', version: '1.4.2' }));
  fs.writeFileSync(
    path.join(stageDir, 'hooks.json'),
    JSON.stringify({
      'agy-mastery-self-summary': { enabled: true, PreInvocation: [] },
      'agy-danger-guard': { enabled: false, PreToolUse: [] },
      'agy-session-handoff': { enabled: true, PreInvocation: [] },
    }),
  );
  fs.writeFileSync(path.join(stageDir, 'hooks', 'mastery_summary_hook.mjs'), '// new hook\n');
  fs.writeFileSync(path.join(stageDir, 'rules', 'AGENTS.md'), '# Default Upstream Rule\n');
  fs.writeFileSync(path.join(stageDir, 'sidecars', 'agy_monitor', 'sidecar.json'), '{}');
  fs.writeFileSync(path.join(stageDir, 'sidecars', 'agy_monitor', 'main.mjs'), '// new main\n');
  fs.writeFileSync(path.join(stageDir, 'assets', 'payload.bin'), crypto.randomBytes(18 * 1024));

  const testZipPath = path.join(root, 'fake-hooks-release.zip');
  if (process.platform === 'win32') {
    await execFileAsync('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Compress-Archive -Path '${stageDir.replace(/'/g, "''")}' -DestinationPath '${testZipPath.replace(/'/g, "''")}' -Force`,
    ]);
  } else {
    await execFileAsync('zip', ['-rq', testZipPath, 'agy-monitor-main'], { cwd: path.join(root, 'stage-hooks') });
  }
  const zipBytes = fs.readFileSync(testZipPath);

  const fakeFetch = async (url) => {
    const u = String(url);
    if (u.includes('/commits/main')) {
      return { ok: true, status: 200, json: async () => ({ sha: 'ddddddd444444444444444444444444444444444', commit: { committer: { date: '2026-12-03T12:00:00Z' } } }) };
    }
    if (u.includes('/releases/latest')) {
      return { ok: true, status: 200, json: async () => ({ tag_name: 'v1.4.2' }) };
    }
    if (u.includes('/zip/refs/heads/main')) {
      return { ok: true, status: 200, arrayBuffer: async () => zipBytes.buffer.slice(zipBytes.byteOffset, zipBytes.byteOffset + zipBytes.byteLength) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const updRes = await applyPluginUpdate(paths, {
    fetchImpl: fakeFetch,
    ensureBackdropFn: async () => ({ compiled: true }),
    nowMs: 500000,
  });
  assert.equal(updRes.ok, true);

  // Custom user rule preserved, stale Boost block upgraded to latest managed rules!
  const nextRules = fs.readFileSync(paths.rulesFile, 'utf8');
  assert.match(nextRules, /# My Personal Rule/);
  assert.equal(nextRules.includes('OLD STALE BOOST RULE'), false);
  assert.match(nextRules, /git_status\/git_log\/git_diff/);

  // User hooks.json toggles preserved (dangerGuard stays true, disabled mastery stays false)!
  const nextHooks = JSON.parse(fs.readFileSync(paths.hooksFile, 'utf8'));
  assert.equal(nextHooks['agy-danger-guard'].enabled, true);
  assert.equal(nextHooks['agy-mastery-self-summary'].enabled, false);
});

test('checkForUpdates and listOfficialReleases fall back cleanly when api.github.com is rate-limited (403/429)', async (t) => {
  const { pluginRoot, paths } = makeFakePluginEnv(t);
  fs.writeFileSync(path.join(pluginRoot, 'plugin.json'), JSON.stringify({ name: 'agy-monitor', version: '1.6.2' }));

  // 1) api.github.com returns 403 rate limit -> web releases/latest 302 Location fallback succeeds
  const fetchWebRedirect = async (url) => {
    const u = String(url);
    if (u.startsWith('https://api.github.com/')) {
      return { ok: false, status: 403, json: async () => ({ message: 'API rate limit exceeded' }) };
    }
    if (u === 'https://github.com/aishadiaodeqishui/agy-monitor/releases/latest') {
      return {
        ok: false,
        status: 302,
        headers: { location: 'https://github.com/aishadiaodeqishui/agy-monitor/releases/tag/v1.6.3' },
      };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const webRes = await checkForUpdates(paths, { force: true, fetchImpl: fetchWebRedirect, nowMs: 100000 });
  assert.equal(webRes.ok, true);
  assert.equal(webRes.hasUpdate, true);
  assert.equal(webRes.remoteVersion, '1.6.3');
  assert.equal(webRes.fallbackSource, 'github-web-release');

  // Same version -> no false update
  fs.writeFileSync(path.join(pluginRoot, 'plugin.json'), JSON.stringify({ name: 'agy-monitor', version: '1.6.3' }));
  const sameWebRes = await checkForUpdates(paths, { force: true, fetchImpl: fetchWebRedirect, nowMs: 100100 });
  assert.equal(sameWebRes.ok, true);
  assert.equal(sameWebRes.hasUpdate, false);

  // 2) api.github.com returns 429 & web release unavailable -> raw.githubusercontent.com plugin.json fallback succeeds
  const fetchRawManifest = async (url) => {
    const u = String(url);
    if (u.startsWith('https://api.github.com/')) {
      return { ok: false, status: 429, json: async () => ({}) };
    }
    if (u === 'https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/plugin.json') {
      return { ok: true, status: 200, json: async () => ({ name: 'agy-monitor', version: '1.6.4' }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const rawRes = await checkForUpdates(paths, { force: true, fetchImpl: fetchRawManifest, nowMs: 100200 });
  assert.equal(rawRes.ok, true);
  assert.equal(rawRes.hasUpdate, true);
  assert.equal(rawRes.remoteVersion, '1.6.4');
  assert.equal(rawRes.fallbackSource, 'raw-manifest');

  // 3) commits/main succeeds (200) while releases/latest API is 403 -> uses web 302 tag instead of false SHA update
  fs.writeFileSync(path.join(pluginRoot, 'plugin.json'), JSON.stringify({ name: 'agy-monitor', version: '1.6.3' }));
  const fetchMixedApi = async (url) => {
    const u = String(url);
    if (u.includes('/commits/main')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          sha: 'fffffff999999999999999999999999999999999',
          commit: { message: 'docs: typo', committer: { date: '2026-12-17T12:00:00Z' } },
        }),
      };
    }
    if (u.includes('api.github.com/') && u.includes('/releases/latest')) {
      return { ok: false, status: 403, json: async () => ({}) };
    }
    if (u === 'https://github.com/aishadiaodeqishui/agy-monitor/releases/latest') {
      return {
        ok: false,
        status: 302,
        headers: new Headers({ location: 'https://github.com/aishadiaodeqishui/agy-monitor/releases/tag/v1.6.3' }),
      };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const mixedRes = await checkForUpdates(paths, { force: true, fetchImpl: fetchMixedApi, nowMs: 100300 });
  assert.equal(mixedRes.ok, true);
  assert.equal(mixedRes.remoteVersion, '1.6.3');
  assert.equal(mixedRes.hasUpdate, false);

  // 4) All endpoints fail on rate limit -> preserves rate-limit error message
  const fetchAllRateLimited = async (url) => {
    if (String(url).startsWith('https://api.github.com/')) {
      return { ok: false, status: 403, json: async () => ({}) };
    }
    return { ok: false, status: 503, json: async () => ({}) };
  };

  const errRes = await checkForUpdates(paths, { force: true, fetchImpl: fetchAllRateLimited, nowMs: 100400 });
  assert.equal(errRes.ok, false);
  assert.equal(errRes.error, 'GitHub 接口限流，请稍后再试');

  // 5) listOfficialReleases falls back to releases.atom when /releases API returns 403
  const sampleAtom = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>tag:github.com,2008:Repository/1/v1.6.3</id>
    <updated>2026-12-17T03:44:10Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/aishadiaodeqishui/agy-monitor/releases/tag/v1.6.3"/>
    <title>v1.6.3 - Release &amp; Fix</title>
    <content type="html">&lt;h3&gt;主要更新&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;&lt;strong&gt;零解包&lt;/strong&gt;：支持 &lt;code&gt;15&lt;/code&gt; 种语言 &lt;code&gt;/i18n/&amp;lt;locale&amp;gt;.json&lt;/code&gt; &amp;amp; 安全热切&lt;/li&gt;&lt;/ul&gt;&lt;blockquote&gt;保留引用&lt;/blockquote&gt;&lt;p&gt;第1行&lt;br/&gt;&lt;b&gt;加粗&lt;/b&gt;&amp;#9999999;&lt;/p&gt;</content>
  </entry>
  <entry>
    <id>tag:github.com,2008:Repository/1/v1.6.2</id>
    <updated>2026-12-13T10:00:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/aishadiaodeqishui/agy-monitor/releases/tag/v1.6.2"/>
    <title>v1.6.2</title>
    <content type="html">&lt;p&gt;Bug fixes&lt;/p&gt;</content>
  </entry>
</feed>`;

  const fetchAtomFallback = async (url) => {
    const u = String(url);
    if (u.startsWith('https://api.github.com/')) {
      return { ok: false, status: 403, json: async () => ({}) };
    }
    if (u === 'https://github.com/aishadiaodeqishui/agy-monitor/releases.atom') {
      return { ok: true, status: 200, text: async () => sampleAtom };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const relRes = await listOfficialReleases(paths, { force: true, fetchImpl: fetchAtomFallback, nowMs: 100500 });
  assert.equal(relRes.ok, true);
  assert.deepEqual(
    relRes.releases.map((r) => ({ version: r.version, date: r.date, title: r.title })),
    [
      { version: '1.6.3', date: '2026-12-17', title: 'v1.6.3 - Release & Fix' },
      { version: '1.6.2', date: '2026-12-13', title: 'v1.6.2' },
    ],
  );
  assert.match(relRes.releases[0].body, /\*\*零解包\*\*：支持 `15` 种语言 `\/i18n\/<locale>\.json` & 安全热切/);
  assert.match(relRes.releases[0].body, /保留引用/);
  assert.match(relRes.releases[0].body, /第1行\n\*\*加粗\*\*/);

  // 6) applyPluginUpdate succeeds via codeload + web fallback even when api.github.com returns 403
  const { root: updRoot, pluginRoot: updPluginRoot, paths: updPaths } = makeFakePluginEnv(t);
  fs.writeFileSync(path.join(updPluginRoot, 'plugin.json'), JSON.stringify({ name: 'agy-monitor', version: '1.6.2' }));

  const stageDir = path.join(updRoot, 'stage-ratelimit', 'agy-monitor-1.6.3');
  fs.mkdirSync(path.join(stageDir, 'hooks'), { recursive: true });
  fs.mkdirSync(path.join(stageDir, 'rules'), { recursive: true });
  fs.mkdirSync(path.join(stageDir, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(stageDir, 'sidecars', 'agy_monitor'), { recursive: true });
  fs.writeFileSync(path.join(stageDir, 'plugin.json'), JSON.stringify({ name: 'agy-monitor', version: '1.6.3' }));
  fs.writeFileSync(path.join(stageDir, 'hooks.json'), '{}');
  fs.writeFileSync(path.join(stageDir, 'hooks', 'mastery_summary_hook.mjs'), '// hook v1.6.3\n');
  fs.writeFileSync(path.join(stageDir, 'rules', 'AGENTS.md'), '# Upstream\n');
  fs.writeFileSync(path.join(stageDir, 'sidecars', 'agy_monitor', 'sidecar.json'), '{}');
  fs.writeFileSync(path.join(stageDir, 'sidecars', 'agy_monitor', 'main.mjs'), '// main v1.6.3\n');
  fs.writeFileSync(path.join(stageDir, 'assets', 'payload.bin'), crypto.randomBytes(18 * 1024));

  const zipPath = path.join(updRoot, 'ratelimit-1.6.3.zip');
  if (process.platform === 'win32') {
    await execFileAsync('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Compress-Archive -Path '${stageDir.replace(/'/g, "''")}' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`,
    ]);
  } else {
    await execFileAsync('python3', ['-m', 'zipfile', '-c', zipPath, 'agy-monitor-1.6.3'], {
      cwd: path.join(updRoot, 'stage-ratelimit'),
    });
  }
  const zipBytes = fs.readFileSync(zipPath);

  const fetchUpdateUnderRateLimit = async (url) => {
    const u = String(url);
    if (u.startsWith('https://api.github.com/')) {
      return { ok: false, status: 403, json: async () => ({}) };
    }
    if (u === 'https://github.com/aishadiaodeqishui/agy-monitor/releases/latest') {
      return {
        ok: false,
        status: 302,
        headers: { location: 'https://github.com/aishadiaodeqishui/agy-monitor/releases/tag/v1.6.3' },
      };
    }
    if (u.includes('/zip/refs/heads/main')) {
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => zipBytes.buffer.slice(zipBytes.byteOffset, zipBytes.byteOffset + zipBytes.byteLength),
      };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const updRes = await applyPluginUpdate(updPaths, {
    fetchImpl: fetchUpdateUnderRateLimit,
    ensureBackdropFn: async () => ({ compiled: false }),
    nowMs: 100600,
  });
  assert.equal(updRes.ok, true);
  assert.equal(updRes.version, '1.6.3');
  assert.equal(updRes.status.hasUpdate, false);
  assert.equal(fs.readFileSync(path.join(updPluginRoot, 'sidecars', 'agy_monitor', 'main.mjs'), 'utf8'), '// main v1.6.3\n');
});
