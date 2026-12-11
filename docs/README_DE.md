<div align="center">
  <img src="../assets/logo.svg" width="76" height="76" alt="AGY Console Logo" />
  <h1>AGY Console (<code>agy-monitor</code>)</h1>
  <p><strong>Verwandle Google Antigravity in eine All-in-One-Konsole mit Live-Quota-HUD, 81 % Token-Ersparnis beim Session-Wechsel, transparenten Hintergrundbildern, 12 Eingabe-Styles &amp; KI-Desktop-Pet</strong></p>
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
    <a href="README_JA.md">日本語</a> |
    <a href="README_KO.md">한국어</a> |
    <strong>Deutsch</strong> |
    <a href="README_ES.md">Español</a> |
    <a href="README_RU.md">Русский</a> |
    <a href="README_VI.md">Tiếng Việt</a> |
    <a href="README_PT_BR.md">Português (BR)</a> |
    <a href="README_TR.md">Türkçe</a> |
    <a href="README_TH.md">ไทย</a>
  </p>
</div>

<p align="center">
  <img src="demos/hero-demo.webp" alt="AGY Console Live-Demo" width="100%" />
</p>

> **Keine externen npm-Abhängigkeiten · Standardmäßig im nicht-invasiven Sicherheitsmodus** (`app.asar` bleibt unverändert, kein externer OAuth-Zugriff). Alle Einstellungen werden lokal gespeichert; erweiterte Modi lassen sich optional nach ausdrücklicher Bestätigung freischalten.

---

## Messbare Vorteile

- **Nachgewiesene Token- &amp; Latenzersparnis**:
  - **Kontext-Optimierer**: Spart **~226 KB (88K–90K Tokens, -26 % bis -27 % dynamischer Kontext)** in einer 132-Turn-Benchmark-Session.
  - **Session-Handoff (`sessionHandoff`)**: Getestet bei 56,4 MB / 391 Turns — **81,1 % weniger Übergabe-Tokens (5,3×)** und **5,5×** kleineres neues Fenster.
  - **Medien-TTFT-Kompression (`ttftBoost`)**: Komprimiert eingefügte Bilder, Videos und Audio automatisch (**-42,1 % TTFT**, Video **17,43 MB → 0,52 MB / -97 %**).
- **Visuelles Studio**:
  - **Fenster-Hintergründe mit Browser-Cutout**: 5 HD-Wallpaper (plus eigener Upload) mit dynamischem `clip-path`-Ausschnitt für den integrierten Subagent-Browser.
  - **12 Eingabe-Themes + 7 CSS-GPU-Effekte**: Schnee, Kirschblüten, Regen, Glühwürmchen, Herbstlaub, Polarlicht-Meteore und Digital-Matrix ohne rAF-Overhead.
- **Modulares 6-Track-Desktop-Pet**: Live-Sprechblasen (`{in}/{out}/{tps}/{5h}/{7d}`), `60 %–500 %` Skalierung, Click-Through-Sperre fürs Gaming sowie Gemini-Sprite-Generator via MCP.
- **Lokaler Schutz &amp; Gerätewechsel**: Schutz vor `rm -rf` und Secret-Commits, Proxy-Region-Check, verschlüsselter Multi-Account-Tresor (Opt-in), `.agysess.zip`-Export/Import und `agym` CLI / Web UI.

---

## 10-Sekunden-Installation

> **Voraussetzung**: **Node.js >= 22.5.0** (der Windows-Installer bietet bei Bedarf eine automatische `winget`-Installation an).

- **Windows (PowerShell)**:
  ```powershell
  irm https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/scripts/install.ps1 | iex
  ```
- **macOS / Linux**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/install.sh | bash
  ```
- **Release-ZIP**: Von [Latest Releases](https://github.com/aishadiaodeqishui/agy-monitor/releases/latest) herunterladen, `install.cmd` (Win) bzw. `./install.sh` (macOS/Linux) starten und **`agy-monitor`** in Antigravity aktivieren.

---

## Live-Demos &amp; Screenshots

<table>
  <tr>
    <th width="50%">Live-Themes &amp; Vollbild-Hintergründe</th>
    <th width="50%">12 Eingabe-Styles &amp; 7 Partikel-Effekte</th>
  </tr>
  <tr>
    <td><img src="demos/demo-themes-wallpapers.webp" width="100%" /></td>
    <td><img src="demos/demo-composer-ambient.webp" width="100%" /></td>
  </tr>
  <tr>
    <th>6-Track-Desktop-Pet (Zoom &amp; Click-Through)</th>
    <th>Komplettes Desktop-Setup</th>
  </tr>
  <tr>
    <td><img src="demos/demo-desktop-pet.webp" width="100%" /></td>
    <td><img src="demos/pet-cover.jpg" width="100%" /></td>
  </tr>
  <tr>
    <th>Telemetrie · 5h/7d Ringe · 53-Wochen-Heatmap</th>
    <th>Multi-Agent-Kollaborationsgraph</th>
  </tr>
  <tr>
    <td><img src="https://github.com/user-attachments/assets/f45a5312-cacb-4816-a047-f77c683f0cf0" width="100%" /></td>
    <td><img src="https://github.com/user-attachments/assets/2294b5e6-d128-41d6-96fe-4483f32cc8af" width="100%" /></td>
  </tr>
</table>

<table>
  <tr>
    <th width="33.3%">Kontext-Ersparnis (-26 % bis -27 %)</th>
    <th width="33.3%">Session-Handoff (-81,1 %)</th>
    <th width="33.3%">TTFT-Kompression (-42,1 %)</th>
  </tr>
  <tr>
    <td><img src="../assets/boost_context_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_handoff_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_ttft_benchmark.jpg" width="100%" /></td>
  </tr>
</table>

---

## Compliance &amp; Community

- Standardmäßig läuft das Plugin im nicht-invasiven Modus ohne Änderungen an offiziellen Dateien. Das Entsperren von Multi-Account- oder Injektionsfunktionen erfordert die Bestätigung der Hinweise zu [Abschnitt 6 der Antigravity-Nutzungsbedingungen](https://antigravity.google/terms/).
- Desktop-Pet-Doku: [`desktop_pet/README.md`](../sidecars/agy_monitor/extensions/desktop_pet/README.md) · MCP: [`mcp_config.json`](../mcp_config.json) / [`desktop-pet-animator`](../skills/desktop-pet-animator/SKILL.md).
- **LINUX DO Thread**: [https://linux.do/t/topic/3208181](https://linux.do/t/topic/3208181) ｜ **Issues**: [GitHub Issues](https://github.com/aishadiaodeqishui/agy-monitor/issues)
- Vollständige Dokumentation: [English](../README_EN.md) · [简体中文](../README.md)
