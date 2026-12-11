<div align="center">
  <img src="../assets/logo.svg" width="76" height="76" alt="AGY Console Logo" />
  <h1>AGY Console (<code>agy-monitor</code>)</h1>
  <p><strong>將 Antigravity 改造成集「省 81% 接力額度 · 即時配額遙測 · 全視窗透明桌布 · 12 套發光輸入框 · AI 桌寵 · 4 檔防封與多號熱切」於一體的全能控制台</strong></p>
  <p>
    <a href="https://github.com/aishadiaodeqishui/agy-monitor/releases/latest"><img src="https://img.shields.io/github/v/release/aishadiaodeqishui/agy-monitor?label=Release&color=2563eb" height="20" alt="Release" /></a>
    <a href="https://github.com/aishadiaodeqishui/agy-monitor/stargazers"><img src="https://img.shields.io/github/stars/aishadiaodeqishui/agy-monitor?label=Stars&color=f59e0b" height="20" alt="Stars" /></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/aishadiaodeqishui/agy-monitor?label=License&color=16a34a" height="20" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Zero_Dependencies-Pure_Node.js_%3E%3D22.5-0f766e" height="20" alt="Zero Dependencies Node >= 22.5" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2%20%7C%20SSH-475569" height="20" alt="Platform" />
  </p>
  <p>
    <a href="../README.md">简体中文</a> |
    <strong>繁體中文</strong> |
    <a href="../README_EN.md">English</a> |
    <a href="README_FR.md">Français</a> |
    <a href="README_JA.md">日本語</a> |
    <a href="README_KO.md">한국어</a> |
    <a href="README_DE.md">Deutsch</a> |
    <a href="README_ES.md">Español</a> |
    <a href="README_RU.md">Русский</a> |
    <a href="README_VI.md">Tiếng Việt</a> |
    <a href="README_PT_BR.md">Português (BR)</a> |
    <a href="README_TR.md">Türkçe</a> |
    <a href="README_TH.md">ไทย</a>
  </p>
</div>

<p align="center">
  <img src="demos/hero-demo.webp" alt="AGY Console 即時主題切換、氛圍特效與 AI 桌寵示範" width="100%" />
</p>

> **零外部 npm 相依 · 預設以「禁中高危」零侵入安全模式運作（不改動 `app.asar`、不讀取外部 OAuth）**，開箱即用且設定即時儲存；亦支援於確認風險後依需求解鎖 4 檔防封策略、免重啟多帳號熱切與原生持久化美化。

---

## 核心亮點（實測數據）

- **實測省額與提速**：
  - **上下文最佳化**：132 輪長對話回放單視窗淨省 **226 KB（88K–90K tokens，動態上下文降 26%–27%）**。
  - **跨視窗接力（`sessionHandoff`）**：56.4 MB / 391 輪主對話實測，新視窗接力**節省 81.1%（5.3×）額度**，上下文輕 **5.5×**。
  - **首字最佳化（`ttftBoost`）**：貼上圖片/錄影/音訊前自動原地無損壓縮，4 張 2.5K 截圖實測首字延遲 **9.76s → 5.65s（-42.1%）**，錄影實測 **17.43 MB → 0.52 MB（-97%）**。
- **全視窗視覺工作室**：
  - **全視窗透明桌布 + 瀏覽器精準挖空**：內建 5 套高畫質桌布並支援自訂上傳，適配 Antigravity 2.0 三層原生視圖，子 Agent 操作內建瀏覽器時自動精準挖空不白屏。
  - **12 套發光輸入框 + 7 套氛圍特效**：覆蓋全部附著浮窗，搭配初雪、落櫻、細雨、流螢、楓葉、極光與數字矩陣純 CSS GPU 特效。
- **可插拔 6 軌 AI 桌寵**：內建「Gemini 貓娘」等造型，即時彈出 `{in}/{out}/{tps}/{5h}/{7d}` 氣泡，支援 `60%~500%` 縮放、遊戲防誤觸滑鼠穿透鎖定與 Gemini AI 自動生圖製幀。
- **本地防護與跨裝置遷移**：毫秒級硬攔截 `rm -rf` / 提交前明文金鑰外洩、代理出口地區防風控體檢、DPAPI/Keychain/AES-256-GCM 帳號保險庫、`.agysess.zip` 跨系統無損遷移、`agym` CLI 與飛書/企業微信/釘釘/Bark 推播。

---

## 10 秒一鍵安裝

> **前置環境**：僅需 **Node.js >= 22.5.0**（Windows 安裝程式偵測缺失時可透過 `winget` 一鍵安裝）。

- **Windows (PowerShell)**：
  ```powershell
  irm https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/scripts/install.ps1 | iex
  ```
- **macOS / Linux**：
  ```bash
  curl -fsSL https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/install.sh | bash
  ```
- **離線壓縮包**：至 [Releases](https://github.com/aishadiaodeqishui/agy-monitor/releases/latest) 下載解壓後執行 `install.cmd`（Win）或 `./install.sh`（macOS/Linux），再於 Antigravity 開啟 **`agy-monitor`** 外掛開關。

---

## 畫面與動圖演示

<table>
  <tr>
    <th width="50%">撞色主題與全視窗桌布切換</th>
    <th width="50%">12 套發光輸入框與 7 套氛圍特效</th>
  </tr>
  <tr>
    <td><img src="demos/demo-themes-wallpapers.webp" width="100%" /></td>
    <td><img src="demos/demo-composer-ambient.webp" width="100%" /></td>
  </tr>
  <tr>
    <th>6 軌透明 AI 桌寵（縮放 &amp; 穿透鎖定）</th>
    <th>滿配星空夜行電車 + 初雪屋簷實拍</th>
  </tr>
  <tr>
    <td><img src="demos/demo-desktop-pet.webp" width="100%" /></td>
    <td><img src="demos/pet-cover.jpg" width="100%" /></td>
  </tr>
  <tr>
    <th>通用遙測 · 5h/7d 雙環 · 53 週熱力圖</th>
    <th>多 Agent 協作拓撲與歷程追蹤</th>
  </tr>
  <tr>
    <td><img src="https://github.com/user-attachments/assets/f45a5312-cacb-4816-a047-f77c683f0cf0" width="100%" /></td>
    <td><img src="https://github.com/user-attachments/assets/2294b5e6-d128-41d6-96fe-4483f32cc8af" width="100%" /></td>
  </tr>
</table>

<table>
  <tr>
    <th width="33.3%">上下文最佳化 (-26%~27%)</th>
    <th width="33.3%">跨窗接力 (-81.1%)</th>
    <th width="33.3%">首字壓縮 (-42.1% TTFT)</th>
  </tr>
  <tr>
    <td><img src="../assets/boost_context_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_handoff_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_ttft_benchmark.jpg" width="100%" /></td>
  </tr>
</table>

---

## 五大核心模組與擴展

- **通用**：上下文圓環/餅圖與 Top 5 熱點、53 週用量熱力圖、8 類快取失效歸因、4 池配額與共享預算本地估算、`Ctrl+K` 全文檢索及 `.agysess.zip` 跨裝置無損遷移。
- **掌握**：主次協作關係網、類 Codex 操作分組與一鍵 Diff 撤回、零歷史「金魚復審」、改後未測提醒、本地高危命令/金鑰防誤推護欄及雙模式進度總結。
- **美化**：5 套主題與 6 色自訂、3 檔桌布通道（貼背透明 / CDP / 持久化原生注入）、12 套輸入框與 7 套動態特效。
- **帳號（需確認風險解鎖）**：DPAPI / Keychain / AES-256-GCM 本地保險庫、官方 PKCE OAuth、免重啟熱切、耗盡自動切號與重置續跑。
- **桌寵**：收攏於 [desktop_pet 擴展目錄](../sidecars/agy_monitor/extensions/desktop_pet/README.md)，支援 [`agy-monitor_desktop_pet_mcp`](../mcp_config.json) 與 [`desktop-pet-animator`](../skills/desktop-pet-animator/SKILL.md) 讓 Gemini 自動生圖製幀；CLI 伴侶 `agym` 同步支援終端與 SSH Web 面板。

---

## 合規聲明與社群支持

- 預設處於零侵入「禁中高危」模式，不改動官方檔案、不外傳任何憑證。解鎖多帳號或注入功能需於 UI 主動確認 [Google Antigravity 服務條款第 6 條](https://antigravity.google/terms/) 相關風險。
- **LINUX DO 討論串**：[https://linux.do/t/topic/3208181](https://linux.do/t/topic/3208181) ｜ **問題回報**：[GitHub Issues](https://github.com/aishadiaodeqishui/agy-monitor/issues)
- 完整逐版本更新日誌請參閱 [简体中文主文檔](../README.md) · [English](../README_EN.md)。
