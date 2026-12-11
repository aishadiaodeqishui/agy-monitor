<div align="center">
  <img src="../assets/logo.svg" width="76" height="76" alt="AGY Console Logo" />
  <h1>AGY Console (<code>agy-monitor</code>)</h1>
  <p><strong>Google Antigravity'yi canlı kota HUD'u, %81 token tasarruflu oturum aktarımı, şeffaf duvar kağıtları, 12 parlak giriş stili ve yapay zeka masaüstü evcil hayvanıyla hepsi bir arada bir konsola dönüştürün</strong></p>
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
    <a href="README_DE.md">Deutsch</a> |
    <a href="README_ES.md">Español</a> |
    <a href="README_RU.md">Русский</a> |
    <a href="README_VI.md">Tiếng Việt</a> |
    <a href="README_PT_BR.md">Português (BR)</a> |
    <strong>Türkçe</strong> |
    <a href="README_TH.md">ไทย</a>
  </p>
</div>

<p align="center">
  <img src="demos/hero-demo.webp" alt="AGY Console canlı demo" width="100%" />
</p>

> **Harici npm bağımlılığı yok · Varsayılan olarak müdahalesiz güvenli mod** (`app.asar` değiştirilmez, harici OAuth bilgilerine dokunulmaz). Tüm ayarlar otomatik olarak yerel diske kaydedilir.

---

## Ölçülmüş Öne Çıkanlar

- **Kanıtlanmış Token ve Gecikme Tasarrufu**:
  - **Bağlam İyileştirici**: 132 turluk uzun oturumda **~226 KB (88K–90K token, %26–%27 daha az dinamik bağlam)** tasarruf sağlar.
  - **Pencere Devri (`sessionHandoff`)**: 56,4 MB / 391 turluk oturumda **devir token tüketimini %81,1 (5,3×) azaltır** ve yeni pencereyi **5,5×** hafifletir.
  - **Medya TTFT Sıkıştırması (`ttftBoost`)**: yapıştırılan görsel, video ve sesleri otomatik optimize ederek ilk token süresini **%42,1 kısaltır** (video **17,43 MB → 0,52 MB / -%97**).
- **Tam Pencere Görsel Stüdyosu**:
  - **Tarayıcı Kesimli Duvar Kağıtları**: 5 yerleşik HD duvar kağıdı (veya özel görsel) + alt ajan tarayıcısının beyazlaşmaması için gerçek zamanlı `clip-path` kesimi.
  - **12 Giriş Kutusu Stili + 7 CSS GPU Efekti**: kar, kiraz çiçeği, yağmur, ateş böceği, sonbahar yaprağı, aurora ve dijital matris efektleri.
- **Tak-Çıkar 6 Kanallı Yapay Zeka Evcil Hayvanı**: canlı `{in}/{out}/{tps}/{5h}/{7d}` balonları, `%60–%500` ölçekleme, oyunlar için tıklama geçirgenliği kilidi ve MCP + Gemini sprite üretimi.
- **Yerel Güvenlik ve Cihazlar Arası Taşıma**: `rm -rf` ve commit öncesi gizli anahtar engelleyici, proxy ülke riski taraması, şifreli çoklu hesap kasası (isteğe bağlı), `.agysess.zip` aktarımı ve `agym` CLI.

---

## 10 Saniyede Kurulum

> **Gereksinim**: **Node.js >= 22.5.0** (Windows yükleyicisi eksikse `winget` ile otomatik kurulum sunar).

- **Windows (PowerShell)**:
  ```powershell
  irm https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/scripts/install.ps1 | iex
  ```
- **macOS / Linux**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/install.sh | bash
  ```
- **Sürüm Paketi**: [Latest Releases](https://github.com/aishadiaodeqishui/agy-monitor/releases/latest) üzerinden ZIP indirin, `install.cmd` (Win) veya `./install.sh` (macOS/Linux) çalıştırın ve Antigravity içinde **`agy-monitor`** eklentisini açın.

---

## Canlı Demolar ve Ekran Görüntüleri

<table>
  <tr>
    <th width="50%">Tema &amp; Tam Pencere Duvar Kağıtları</th>
    <th width="50%">12 Giriş Stili &amp; 7 Ortam Efekti</th>
  </tr>
  <tr>
    <td><img src="demos/demo-themes-wallpapers.webp" width="100%" /></td>
    <td><img src="demos/demo-composer-ambient.webp" width="100%" /></td>
  </tr>
  <tr>
    <th>6 Kanallı Yapay Zeka Evcil Hayvanı</th>
    <th>Tam Kurulum Görünümü</th>
  </tr>
  <tr>
    <td><img src="demos/demo-desktop-pet.webp" width="100%" /></td>
    <td><img src="demos/pet-cover.jpg" width="100%" /></td>
  </tr>
  <tr>
    <th>Telemetri · 5s/7g Halkaları · 53 Haftalık Isı Haritası</th>
    <th>Çoklu Ajan İş Birliği Ağı</th>
  </tr>
  <tr>
    <td><img src="https://github.com/user-attachments/assets/f45a5312-cacb-4816-a047-f77c683f0cf0" width="100%" /></td>
    <td><img src="https://github.com/user-attachments/assets/2294b5e6-d128-41d6-96fe-4483f32cc8af" width="100%" /></td>
  </tr>
</table>

<table>
  <tr>
    <th width="33.3%">Bağlam (-%26~%27)</th>
    <th width="33.3%">Oturum Devri (-%81,1)</th>
    <th width="33.3%">TTFT (-%42,1)</th>
  </tr>
  <tr>
    <td><img src="../assets/boost_context_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_handoff_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_ttft_benchmark.jpg" width="100%" /></td>
  </tr>
</table>

---

## Uyumluluk ve Topluluk

- Varsayılan olarak resmi Antigravity dosyalarını değiştirmeden güvenli modda çalışır. Çoklu hesap veya yerel enjeksiyon kilidini açmak [Antigravity Hizmet Şartları Bölüm 6](https://antigravity.google/terms/) uyarısının onaylanmasını gerektirir.
- Evcil hayvan belgeleri: [`desktop_pet/README.md`](../sidecars/agy_monitor/extensions/desktop_pet/README.md) · MCP: [`mcp_config.json`](../mcp_config.json) / [`desktop-pet-animator`](../skills/desktop-pet-animator/SKILL.md).
- **LINUX DO Konusu**: [https://linux.do/t/topic/3208181](https://linux.do/t/topic/3208181) ｜ **GitHub Issues**: [Issues](https://github.com/aishadiaodeqishui/agy-monitor/issues)
- Tam belgeler: [English](../README_EN.md) · [简体中文](../README.md)
