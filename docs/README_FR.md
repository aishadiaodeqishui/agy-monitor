<div align="center">
  <img src="../assets/logo.svg" width="76" height="76" alt="AGY Console Logo" />
  <h1>AGY Console (<code>agy-monitor</code>)</h1>
  <p><strong>Transformez Google Antigravity en poste de pilotage complet : télémétrie de quota en direct, transfert de session économisant 81 % des tokens, fonds d'écran transparents, 12 styles de saisie &amp; compagnon IA de bureau</strong></p>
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
    <strong>Français</strong> |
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
  <img src="demos/hero-demo.webp" alt="Démonstration en direct AGY Console" width="100%" />
</p>

> **Zéro dépendance npm externe · Mode sûr non invasif par défaut** (`app.asar` intact, aucun accès OAuth externe). Tous les réglages sont enregistrés localement ; les fonctions avancées restent verrouillées jusqu'à confirmation explicite.

---

## Points forts mesurés

- **Économies réelles de tokens et de latence** :
  - **Optimiseur de contexte** : **~226 Ko économisés (88K–90K tokens, -26 % à -27 % de contexte dynamique)** sur une session de 132 tours.
  - **Transfert inter-fenêtres (`sessionHandoff`)** : testé sur une session de 56,4 Mo / 391 tours — **-81,1 % de tokens de reprise (5,3×)** et contexte réduit de **5,5×**.
  - **Compression média TTFT (`ttftBoost`)** : compresse images, captures vidéo et audio collés avant ingestion (**-42,1 % de TTFT**, vidéo **17,43 Mo → 0,52 Mo / -97 %**).
- **Studio visuel complet** :
  - **Fonds d'écran pleine fenêtre + découpe navigateur** : 5 fonds HD intégrés (import perso possible) avec masquage `clip-path` en direct pour préserver le navigateur intégré des sous-agents.
  - **12 styles de zone de saisie + 7 effets CSS GPU** : neige, cerisiers, pluie, lucioles, érable, aurore et pluie matricielle sans boucle rAF.
- **Compagnon IA 6 pistes modulaire** : bulles `{in}/{out}/{tps}/{5h}/{7d}`, zoom `60 %–500 %`, mode clic-traversant pour jouer et générateur de sprites via MCP + Gemini.
- **Sécurité locale & portabilité** : garde-fou `rm -rf` / fuite de secrets avant commit, contrôle géo-risque proxy, coffre multi-comptes chiffré (opt-in), migration `.agysess.zip` multi-OS et CLI `agym`.

---

## Installation en 10 secondes

> **Prérequis** : **Node.js >= 22.5.0** (l'installateur Windows propose `winget` automatiquement si absent).

- **Windows (PowerShell)** :
  ```powershell
  irm https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/scripts/install.ps1 | iex
  ```
- **macOS / Linux** :
  ```bash
  curl -fsSL https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/install.sh | bash
  ```
- **Archive Release** : téléchargez le ZIP depuis [Latest Releases](https://github.com/aishadiaodeqishui/agy-monitor/releases/latest), exécutez `install.cmd` (Win) ou `./install.sh` (macOS/Linux), puis activez **`agy-monitor`** dans Antigravity.

---

## Aperçu & Démonstrations

<table>
  <tr>
    <th width="50%">Thèmes &amp; Fonds d'écran pleine fenêtre</th>
    <th width="50%">12 Styles de saisie &amp; 7 Effets ambiants</th>
  </tr>
  <tr>
    <td><img src="demos/demo-themes-wallpapers.webp" width="100%" /></td>
    <td><img src="demos/demo-composer-ambient.webp" width="100%" /></td>
  </tr>
  <tr>
    <th>Compagnon IA 6 pistes (Zoom &amp; Verrouillage clic)</th>
    <th>Configuration complète en situation réelle</th>
  </tr>
  <tr>
    <td><img src="demos/demo-desktop-pet.webp" width="100%" /></td>
    <td><img src="demos/pet-cover.jpg" width="100%" /></td>
  </tr>
  <tr>
    <th>Télémétrie · Anneaux 5h/7j · Heatmap 53 semaines</th>
    <th>Graphe de collaboration multi-agents</th>
  </tr>
  <tr>
    <td><img src="https://github.com/user-attachments/assets/f45a5312-cacb-4816-a047-f77c683f0cf0" width="100%" /></td>
    <td><img src="https://github.com/user-attachments/assets/2294b5e6-d128-41d6-96fe-4483f32cc8af" width="100%" /></td>
  </tr>
</table>

<table>
  <tr>
    <th width="33.3%">Contexte (-26 % à -27 %)</th>
    <th width="33.3%">Reprise (-81,1 % tokens)</th>
    <th width="33.3%">TTFT (-42,1 %)</th>
  </tr>
  <tr>
    <td><img src="../assets/boost_context_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_handoff_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_ttft_benchmark.jpg" width="100%" /></td>
  </tr>
</table>

---

## Conformité & Communauté

- Fonctionne par défaut sans modifier les binaires officiels d'Antigravity. Le déblocage des fonctions multi-comptes ou d'injection affiche les avertissements liés à la [section 6 des conditions Antigravity](https://antigravity.google/terms/).
- Documentation compagnon : [`desktop_pet/README.md`](../sidecars/agy_monitor/extensions/desktop_pet/README.md) · MCP : [`mcp_config.json`](../mcp_config.json) / [`desktop-pet-animator`](../skills/desktop-pet-animator/SKILL.md).
- **Discussion LINUX DO** : [https://linux.do/t/topic/3208181](https://linux.do/t/topic/3208181) ｜ **GitHub Issues** : [Issues](https://github.com/aishadiaodeqishui/agy-monitor/issues)
- Versions complètes : [English](../README_EN.md) · [简体中文](../README.md)
