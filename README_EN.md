<div align="center">
  <img src="assets/logo.svg" width="76" height="76" alt="AGY Console Logo" />
  <h1>AGY Console (<code>agy-monitor</code>)</h1>
  <p><strong>Turn Google Antigravity into an All-in-One Telemetry HUD, 81% Token-Saving Workflow Engine, Custom Wallpaper Studio &amp; AI Desktop Pet</strong></p>
  <p>
    <a href="https://github.com/aishadiaodeqishui/agy-monitor/releases/latest"><img src="https://img.shields.io/github/v/release/aishadiaodeqishui/agy-monitor?label=Release&color=2563eb" height="20" alt="Release" /></a>
    <a href="https://github.com/aishadiaodeqishui/agy-monitor/stargazers"><img src="https://img.shields.io/github/stars/aishadiaodeqishui/agy-monitor?label=Stars&color=f59e0b" height="20" alt="Stars" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/github/license/aishadiaodeqishui/agy-monitor?label=License&color=16a34a" height="20" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Zero_Dependencies-Pure_Node.js_%3E%3D22.5-0f766e" height="20" alt="Zero Dependencies Node >= 22.5" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2%20%7C%20SSH-475569" height="20" alt="Platform" />
  </p>
  <p>
    <a href="README.md">简体中文</a> |
    <a href="docs/README_ZH_TW.md">繁體中文</a> |
    <strong>English</strong> |
    <a href="docs/README_FR.md">Français</a> |
    <a href="docs/README_JA.md">日本語</a> |
    <a href="docs/README_KO.md">한국어</a> |
    <a href="docs/README_DE.md">Deutsch</a> |
    <a href="docs/README_ES.md">Español</a> |
    <a href="docs/README_RU.md">Русский</a> |
    <a href="docs/README_VI.md">Tiếng Việt</a> |
    <a href="docs/README_PT_BR.md">Português (BR)</a> |
    <a href="docs/README_TR.md">Türkçe</a> |
    <a href="docs/README_TH.md">ไทย</a>
  </p>
  <p>
    <a href="#why-agy-console">Highlights</a> ·
    <a href="#10-second-install">Install</a> ·
    <a href="#visual-tour--live-demos">Live Demos</a> ·
    <a href="#feature-overview">Features</a> ·
    <a href="#defaults--auto-save">Defaults</a> ·
    <a href="#release-changelog">Changelog</a> ·
    <a href="#community--support">Community</a>
  </p>
</div>

<p align="center">
  <img src="docs/demos/hero-demo.webp" alt="AGY Console live theme switching, ambient effects, glowing composer, and AI desktop pet demo" width="100%" />
</p>

> **Zero external npm dependencies · Safe non-invasive mode by default** (does not modify `app.asar` or touch external OAuth credentials). Settings auto-save locally, with 4-tier protection policies and opt-in advanced customization unlocked only after explicit user confirmation.

---

## Why AGY Console?

- **Proven Token & Latency Savings**:
  - **Context Optimizer**: Incremental delta reads, search distillation, check folding, and state ledger anchoring save **~226 KB (88K–90K tokens, -26% to -27% dynamic context)** in a 132-turn benchmark replay.
  - **Cross-Window Handoff (`sessionHandoff`)**: Tested on a 56.4 MB / 391-turn session — **cuts handoff token usage by 81.1% (5.3×)** and trims new-window context size by **5.5× (34.6K vs 188.5K)**.
  - **Media TTFT Compression (`ttftBoost`)**: Automatically optimizes pasted/dropped images, screen recordings, and audio before ingestion — cutting 2.5K multi-image TTFT by **42.1% (9.76s → 5.65s)** and shrinking a 17.43 MB video capture to **0.52 MB (-97%)**.
- **Full-Stack Visual Studio**:
  - **Window Wallpapers + Browser Cutout**: 5 built-in HD wallpapers (custom uploads supported) with real-time `clip-path` viewport cutouts so Antigravity 2.0's built-in subagent browser stays sharp and never blanks out.
  - **12 Glowing Input Styles + 7 Ambient Effects**: Style the composer and every attached popover (`/`, `@`, model pickers), paired with pure-CSS GPU-composited Snow, Sakura, Rain, Fireflies, Maple Leaves, Aurora Meteors, and Digital Matrix effects.
- **Pluggable 6-Track AI Desktop Pet**:
  - Transparent companion process (zero overhead when disabled) featuring 6-track sprite animations, live `{in}/{out}/{tps}/{5h}/{7d}` status bubbles, `60%–500%` scaling, click-through lock for gaming, and built-in MCP + Gemini sprite-sheet generator.
- **Local Safety & Multi-Device Power Tools**:
  - Millisecond local `PreToolUse` guard against `rm -rf` / secret leaks, export-region proxy risk checks, local `DPAPI`/Keychain/AES-256-GCM multi-account vault (opt-in), `.agysess.zip` cross-OS session migration, `agym` CLI & Web UI, and Feishu/WeCom/DingTalk/Bark alerts.

---

## 10-Second Install

> **Prerequisite**: **Node.js >= 22.5.0** (the Windows installer automatically offers one-click installation via `winget` if missing).

### Option 1: One-Line Terminal Install (Fastest)

- **Windows (PowerShell)**:
  ```powershell
  irm https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/scripts/install.ps1 | iex
  ```
- **macOS / Linux**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/install.sh | bash
  ```

### Option 2: Release Archive (Zero CLI Required)

1. Download `agy-monitor-v*.zip` from [Latest Releases](https://github.com/aishadiaodeqishui/agy-monitor/releases/latest) and extract it anywhere.
2. Run the installer:
   - **Windows**: Double-click **`install.cmd`**
   - **macOS / Linux**: `chmod +x install.sh && ./install.sh`
3. Open **Antigravity** -> **Customizations -> Plugins** -> toggle **AGY Console (`agy-monitor`)** ON.

### Option 3: Git Clone (Developers)

```bash
git clone https://github.com/aishadiaodeqishui/agy-monitor.git
cd agy-monitor
node scripts/install.mjs
```

---

## Visual Tour & Live Demos

<table>
  <tr>
    <th width="50%">Live Theme Engine &amp; Full-Window Wallpapers</th>
    <th width="50%">12 Composer Styles &amp; 7 Ambient Effects</th>
  </tr>
  <tr>
    <td>
      <img src="docs/demos/demo-themes-wallpapers.webp" alt="Live contrast themes and full-window wallpaper switching" width="100%" />
      <p>Switch between 5 curated themes with 6 customizable accent channels and auto light/dark inversion, plus 5 HD wallpapers with blur/opacity/darkness/radius sliders and automatic browser cutouts.</p>
    </td>
    <td>
      <img src="docs/demos/demo-composer-ambient.webp" alt="12 glowing composer styles and 7 ambient particle effects" width="100%" />
      <p>12 built-in input themes (synchronized across <code>/</code>, <code>@</code>, and model popovers) paired with zero-rAF CSS GPU ambient overlays scoped independently to Console, Window, Composer, or Fullscreen.</p>
    </td>
  </tr>
  <tr>
    <th>Pluggable AI Desktop Pet (60%–500% Scale &amp; Click-Through)</th>
    <th>Full Setup Showcase (Snowy Eaves + Starry Train + Pet)</th>
  </tr>
  <tr>
    <td>
      <img src="docs/demos/demo-desktop-pet.webp" alt="Desktop pet context menu, scaling, drag physics, and click-through lock" width="100%" />
      <p>Theme-synced native WPF/Swift context menu with <code>60%–500%</code> live zoom, pendulum drag physics, autonomous desktop roaming, and non-focus hover 🔒 unlock when click-through is enabled.</p>
    </td>
    <td>
      <img src="docs/demos/pet-cover.jpg" alt="Snowy eaves input box with Night Train wallpaper and desktop pet" width="100%" />
      <p>Daily coding view featuring the Shadow DOM twin-ring quota &amp; live <code>tok/s</code> HUD bar, frosty eave composer styling, full-window backdrop, and scaled Gemini Neko companion.</p>
    </td>
  </tr>
  <tr>
    <th>General (Context Breakdown, 5h/7d Rings &amp; 53-Week Heatmap)</th>
    <th>Theme Studio &amp; Native HUD Bar</th>
  </tr>
  <tr>
    <td>
      <img src="https://github.com/user-attachments/assets/f45a5312-cacb-4816-a047-f77c683f0cf0" alt="Telemetry, 5h/weekly quota rings, and session panel" width="100%" />
      <p>Real-time context breakdown, 53-week token heatmap, 4-pool quota breakdown with shared-budget estimator, upstream <code>model_id</code> verification, and CSV export.</p>
    </td>
    <td>
      <img src="https://github.com/user-attachments/assets/d69f30ed-d0e4-417b-889b-2e02ed64dec6" alt="Theme studio and native HUD" width="100%" />
      <p>Lossless switching between Apple Minimal and Classic UI themes, with 3 backdrop modes: zero-intrusion overlay (default), CDP CSS, and persistent native injection.</p>
    </td>
  </tr>
  <tr>
    <th>Mastery (Multi-Agent Collaboration Graph)</th>
    <th>Mastery (Codex-Style Action Timeline)</th>
  </tr>
  <tr>
    <td>
      <img src="https://github.com/user-attachments/assets/2294b5e6-d128-41d6-96fe-4483f32cc8af" alt="Multi-agent topology graph" width="100%" />
      <p>Parses local <code>subagents / swarm / messages</code> to map parent-child topology, message arrows, and unread/idle completion rings.</p>
    </td>
    <td>
      <img src="https://github.com/user-attachments/assets/3806cd89-9ad9-4fb1-9163-c2bfa0466fb5" alt="Codex-style agent timeline" width="100%" />
      <p>Grouped collapsible action blocks (commands, file diffs <code>+add -del</code>, reads, searches) with one-click snapshot rollback and fresh-context "Goldfish" diff review.</p>
    </td>
  </tr>
</table>

### Measured Optimization Benchmarks

<table>
  <tr>
    <th width="33.3%">Context Optimizer (-26% to -27%)</th>
    <th width="33.3%">Session Handoff (-81.1% Tokens)</th>
    <th width="33.3%">Media Compression (-42.1% TTFT)</th>
  </tr>
  <tr>
    <td><img src="assets/boost_context_benchmark.jpg" alt="Context optimization benchmark" width="100%" /></td>
    <td><img src="assets/boost_handoff_benchmark.jpg" alt="Session handoff benchmark" width="100%" /></td>
    <td><img src="assets/boost_ttft_benchmark.jpg" alt="TTFT compression benchmark" width="100%" /></td>
  </tr>
</table>

---

## Feature Overview

- **General (Telemetry, Quotas & Cross-Device Transfer)**: Context pie/ring chart (`256k / 512k / 1M`) + Top 5 bloat hotspots, 53-week activity heatmap, 8-category Prompt Cache drop attribution, upstream `model_id` & safety-review separate cost tracking, 4-pool quota breakdown + shared-budget estimator, `Ctrl+K` full-history search, and cross-OS `.agysess.zip` session export/import.
- **Mastery (Multi-Agent Topology & Safety Guards)**: Live subagent/swarm graph, Codex-style grouped timeline with inline lightbox, one-click command diff/rollback (`shellSnapshot`), zero-history "Goldfish" red-team diff review, untested-edit reminders, local `rm -rf` / secret-push blocker (`dangerGuard`), and dual-mode scheduled progress summaries.
- **Appearance (Themes, Wallpapers & Composer Studio)**: 5 contrast themes + 6 color channels, 5 built-in wallpapers + browser cutout engine, 12 glowing composer styles + AI style creator MCP, 7 CSS ambient particle effects, and automatic UI language sync following official Antigravity Settings.
- **Accounts (Opt-In Encrypted Vault)**: Hardware-backed storage (Windows DPAPI, macOS Keychain, Linux AES-256-GCM), official browser PKCE OAuth, compliant local quota sync, optional hot-swap without restart, and quota-exhaustion auto-switch + reset auto-resume.
- **Desktop Pet (Pluggable Extension)**: Self-contained inside [`sidecars/agy_monitor/extensions/desktop_pet/`](sidecars/agy_monitor/extensions/desktop_pet/README.md) (removable with `AGY_DISABLE_EXTENSIONS=1`), featuring 6 animation tracks, 144-frame downloadable Gemini Neko pack, and [`agy-monitor_desktop_pet_mcp`](mcp_config.json) + [`desktop-pet-animator`](skills/desktop-pet-animator/SKILL.md) for AI-generated sprite sheets.
- **CLI Companion (`agym`)**: Zero-dependency CLI supporting `status`, `usage --drops`, `watch`, `boost`, `accounts`, `statusline`, `cdp`, and standalone `web` console over SSH.

---

## Defaults & Auto-Save

Every UI adjustment saves automatically to `~/.gemini/antigravity/plugin_data/agy-monitor/` and persists across upgrades:

- **Protection Policy**: Defaults to **Block Medium/High Risk** (multi-account OAuth/switching, `app.asar`/CDP injection, and TUN-free proxy remain locked & greyed out; official binaries stay untouched).
- **General / Mastery / Appearance / Pet**: Automatically follows official Antigravity UI language (`zh-CN` / `en`), `512k` context window, auto-follow latest session, scheduled summaries off by default, Daybreak theme, wallpaper & HUD off by default, and Desktop Pet off by default (zero background process).

## Upgrade, Uninstall & Build

- **Upgrade**: Re-run `install.cmd` / `./install.sh` / `node scripts/install.mjs` or use the in-app changelog modal.
- **Uninstall**: Use the **Uninstall** button at the bottom of the **Other** tab (restores `app.asar`, cleans CDP/statusLine hooks, keeps personal configs by default), or run `uninstall.cmd` / `./uninstall.sh` / `node scripts/uninstall.mjs --purge-data`.
- **Developer Commands**: `npm test` (zero-dependency unit tests) · `npm run sync` (sync to local Antigravity plugins dir) · `npm run pack` (build standalone release ZIP in `dist/`).

---

<details>
<summary><strong>Release Changelog (v1.0.0 – v1.6.6)</strong></summary>

- **v1.6.6 (2026-12-25)**: Full Antigravity `2.43.1` dual-slot unified credential support (`slottedTokenStorage`, `~/.gemini/antigravity-unified-session`, Unified OAuth Client refresh & rollback across Win/macOS/Linux); removed legacy host language override/injection (`host_i18n`, `POST /api/language`, `app.asar` i18n hook, HUD `v2.8.0`) and made AGY Console, Desktop Pet & native HUD pill automatically follow official Antigravity `app_storage.json["agy.locale"]`.
- **v1.6.5 (2026-12-20)**: Default composer HUD off on fresh installs (zero tray companion resident) & fixed `agy_backdrop.exe` residual tray icons on disable/mode switch.
- **v1.6.4 (2026-12-20)**: Eliminated polling SQLite temp-sort disk writes (`PRAGMA temp_store = MEMORY` + file-fingerprint caches, Issue #21) & GitHub update-check non-API rate-limit fallback (PR #20).
- **v1.6.3 (2026-12-17)**: Official 15-locale zero-unpack language pack switcher & retired TUN-free proxy (superseded by official system proxy).
- **v1.6.2 (2026-12-13)**: Four-layer SSD task-log write-amplification guard (16 MB sequential cap, long-line truncation, 15s burst monitor & safe old-log cleaner).
- **v1.6.1 (2026-12-11)**: Fix Issue #19 (Windows detached WMI/Task Scheduler `app.asar` apply worker bypassing Electron Job kill, Classic UI hydration fallback, non-default composer tooltip/popover tint leak, GPU auto-pause on blur), responsive narrow-topbar wrap, and cross-conversation real-time UI sync.
- **v1.6.0 (2026-12-10)**: Cross-device `.agysess.zip` session export & import (SQLite WAL checkpoint, 2 MB chunked upload, project/subagent chain remapping) + Antigravity 2.0 `clip-path` browser-hole cutout so built-in subagent browser stays visible under wallpapers.
- **v1.5.9 (2026-12-09)**: Global Rules custom preset manager modal, inline rename/delete, Markdown preview, and overwrite-on-same-name import.
- **v1.5.8 (2026-12-08)**: Opt-in 4-pool Shared Budget local estimator (PR #18) + single-pass SQLite scan reuse.
- **v1.5.7 (2026-12-07)**: Full light-mode visual polish (OKLCH/sRGB adaptive HUD, ceramic-white wallpaper scrim, PR #14 seam fix) & context chart style toggle.
- **v1.5.6 (2026-12-06)**: Opt-in high-risk hot-swap without restart & dark tooltip shadow fix under wallpaper mode.
- **v1.5.5 (2026-12-06)**: Full macOS & Linux/SSH headless support, `agym` CLI & web console, 8-category Prompt Cache drop attribution, and 51% lighter boost rules.
- **v1.5.0 (2026-12-06)**: "Goldfish" zero-history local Diff review, untested-edit reminder & error circuit breaker, pre-commit secret leak scanner, and plugin startup overhead audit.
- **v1.4.0 – v1.4.9 (2026-12-01 – 12-05)**: Context optimizer (-26%–27%), TTFT image/video/audio compression (-42.1%), 7 CSS ambient effects, 12 composer styles + AI creator, 53-week heatmap, `Ctrl+K` search, sandbox memory, nested rules, proxy region risk check, `shellSnapshot` rollback, Feishu/WeCom/DingTalk/Bark alerts, and Apple Minimal UI overhaul.
- **v1.0.0 – v1.3.9 (2026-11-20 – 12-01)**: Initial open-source release, telemetry & quota rings, multi-agent Mastery graph, DPAPI multi-account vault, pluggable 6-track AI Desktop Pet (Win WPF & macOS Swift), 4-tier anti-ban guard, and cross-window handoff (-81.1% tokens).

*(See [README.md](README.md) for the complete version-by-version Chinese changelog.)*

</details>

---

## Compliance & Disclaimer

- **Non-Invasive by Default**: Initial installs run in **Block Medium/High Risk** inside `~/.gemini/config/plugins/agy-monitor` without modifying Antigravity binaries (`app.asar`), host `config.json`, external OAuth tokens, or network traffic.
- **Opt-In Risk Notice**: Unlocking multi-account OAuth/switching (`6(a)`, `6(c)`) or persistent `app.asar` / CDP / proxy injection (`6(b)`) touches [Google Antigravity Terms of Service Section 6](https://antigravity.google/terms/) and requires explicit confirmation inside the plugin UI. All credentials remain strictly local; users assume full responsibility for opting out of the default safe mode.

## Community & Support

- **LINUX DO Discussion Thread**: [https://linux.do/t/topic/3208181](https://linux.do/t/topic/3208181)
- **Issues & Bug Reports**: [GitHub Issues](https://github.com/aishadiaodeqishui/agy-monitor/issues)
- If **AGY Console** improves your workflow or saves your quota, consider leaving a **Star ⭐**!
