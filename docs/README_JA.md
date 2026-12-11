<div align="center">
  <img src="../assets/logo.svg" width="76" height="76" alt="AGY Console Logo" />
  <h1>AGY Console (<code>agy-monitor</code>)</h1>
  <p><strong>Antigravity を「引き継ぎトークン 81% 削減・リアルタイムクォータ監視・全面透過壁紙・12種の発光入力欄・AI デスクトップペット・4段階保護」を備えた統合コックピットへ拡張</strong></p>
  <p>
    <a href="https://github.com/aishadiaodeqishui/agy-monitor/releases/latest"><img src="https://img.shields.io/github/v/release/aishadiaodeqishui/agy-monitor?label=Release&color=2563eb" height="20" alt="Release" /></a>
    <a href="https://github.com/aishadiaodeqishui/agy-monitor/stargazers"><img src="https://img.shields.io/github/stars/aishadiaodeqishui/agy-monitor?label=Stars&color=f59e0b" height="20" alt="Stars" /></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/aishadiaodeqishui/agy-monitor?label=License&color=16a34a" height="20" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Zero_Dependencies-Pure_Node.js_%3E%3D22.5-0f766e" height="20" alt="Zero Dependencies" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2%20%7C%20SSH-475569" height="20" alt="Platform" />
  </p>
  <p>
    <a href="../README.md">简体中文</a> |
    <a href="README_ZH_TW.md">繁體中文</a> |
    <a href="../README_EN.md">English</a> |
    <a href="README_FR.md">Français</a> |
    <strong>日本語</strong> |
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
  <img src="demos/hero-demo.webp" alt="AGY Console ライブデモ" width="100%" />
</p>

> **外部 npm 依存ゼロ · デフォルトは非侵襲セーフモード（`app.asar` 未変更・外部 OAuth 非アクセス）**。設定はローカルへ自動保存され、リスク同意後に高度なカスタマイズやアカウント切替を段階的に有効化できます。

---

## 主な強み（実測ベンチマーク）

- **トークン＆レイテンシ削減**:
  - **コンテキスト最適化**: 132 ターンの長期セッション再生で **約 226 KB（88K–90K トークン、動的コンテキスト -26%〜27%）** を削減。
  - **クロスウィンドウ引き継ぎ (`sessionHandoff`)**: 56.4 MB / 391 ターン環境で **引き継ぎトークン消費 81.1% 削減（5.3倍）**・新規ウィンドウ負荷 **5.5倍軽量化** を達成。
  - **メディア自動圧縮 (`ttftBoost`)**: 貼り付け画像・録画・音声を自動で軽量化し、初回トークン遅延（TTFT）を **42.1% 短縮（9.76s → 5.65s）**、動画サイズを **-97%** 削減。
- **全面ビジュアルスタジオ**:
  - **ブラウザくり抜き対応の透過壁紙**: 5 種の内蔵壁紙（カスタム画像可）に加え、Antigravity 2.0 内蔵ブラウザ領域をリアルタイム `clip-path` で自動くり抜きし白画面を防止。
  - **12 種の入力欄スタイル + 7 種の CSS パーティクル**: 雪・桜・雨・蛍・紅葉・オーロラ流星・デジタルマトリックスをゼロ rAF の GPU 合成で描画。
- **プラグイン式 6 トラック AI デスクトップペット**: リアルタイム `{in}/{out}/{tps}/{5h}/{7d}` 吹き出し、`60%〜500%` 拡大縮小、ゲーム中の誤クリック防止クリックスルー、Gemini 画像生成によるフレーム作成 MCP を内蔵。
- **ローカル保護＆端末間移行**: `rm -rf`・秘密鍵コミット防止ガード、プロキシ出口国リスク診断、暗号化マルチアカウント管理（オプトイン）、`.agysess.zip` 端末間移行、`agym` CLI / Web UI に対応。

---

## 10 秒クイックインストール

> **必要環境**: **Node.js >= 22.5.0**（Windows 版インストーラーは不足時に `winget` での自動導入を案内します）。

- **Windows (PowerShell)**:
  ```powershell
  irm https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/scripts/install.ps1 | iex
  ```
- **macOS / Linux**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/install.sh | bash
  ```
- **手動アーカイブ**: [Latest Releases](https://github.com/aishadiaodeqishui/agy-monitor/releases/latest) から ZIP を取得・展開し、`install.cmd`（Win）または `./install.sh`（macOS/Linux）を実行して Antigravity 内で **`agy-monitor`** を有効化してください。

---

## ライブデモ・スクリーンショット

<table>
  <tr>
    <th width="50%">テーマ切替＆全面透過壁紙</th>
    <th width="50%">12 種の入力欄＆7 種の雰囲気エフェクト</th>
  </tr>
  <tr>
    <td><img src="demos/demo-themes-wallpapers.webp" width="100%" /></td>
    <td><img src="demos/demo-composer-ambient.webp" width="100%" /></td>
  </tr>
  <tr>
    <th>6 トラック AI デスクトップペット（拡大・透過ロック）</th>
    <th>フル装備デスクトップ表示例</th>
  </tr>
  <tr>
    <td><img src="demos/demo-desktop-pet.webp" width="100%" /></td>
    <td><img src="demos/pet-cover.jpg" width="100%" /></td>
  </tr>
  <tr>
    <th>テレメトリ・5h/週次クォータ・53 週ヒートマップ</th>
    <th>マルチエージェント協調トポロジー</th>
  </tr>
  <tr>
    <td><img src="https://github.com/user-attachments/assets/f45a5312-cacb-4816-a047-f77c683f0cf0" width="100%" /></td>
    <td><img src="https://github.com/user-attachments/assets/2294b5e6-d128-41d6-96fe-4483f32cc8af" width="100%" /></td>
  </tr>
</table>

<table>
  <tr>
    <th width="33.3%">コンテキスト削減 (-26%〜27%)</th>
    <th width="33.3%">セッション引き継ぎ (-81.1%)</th>
    <th width="33.3%">TTFT 短縮 (-42.1%)</th>
  </tr>
  <tr>
    <td><img src="../assets/boost_context_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_handoff_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_ttft_benchmark.jpg" width="100%" /></td>
  </tr>
</table>

---

## コンプライアンス・コミュニティ

- デフォルトでは `app.asar` や外部 OAuth に一切触れない安全な読み取り専用構成で動作します。高度な機能を有効化する際は UI 上で [Google Antigravity 利用規約第 6 条](https://antigravity.google/terms/) への同意確認が行われます。
- ペット拡張の詳細は [デスクトップペットドキュメント](../sidecars/agy_monitor/extensions/desktop_pet/README.md)、MCP 設定は [`mcp_config.json`](../mcp_config.json) / [`desktop-pet-animator`](../skills/desktop-pet-animator/SKILL.md) をご覧ください。
- **コミュニティスレッド**: [https://linux.do/t/topic/3208181](https://linux.do/t/topic/3208181) ｜ **GitHub Issues**: [Issues](https://github.com/aishadiaodeqishui/agy-monitor/issues)
- 完全な英語/中国語ドキュメント: [English](../README_EN.md) · [简体中文](../README.md)
