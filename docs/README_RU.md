<div align="center">
  <img src="../assets/logo.svg" width="76" height="76" alt="AGY Console Logo" />
  <h1>AGY Console (<code>agy-monitor</code>)</h1>
  <p><strong>Превратите Google Antigravity в универсальную консоль: телеметрия квот в реальном времени, экономия 81 % токенов при переносе сессий, прозрачные обои, 12 стилей ввода и ИИ-питомец на рабочем столе</strong></p>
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
    <strong>Русский</strong> |
    <a href="README_VI.md">Tiếng Việt</a> |
    <a href="README_PT_BR.md">Português (BR)</a> |
    <a href="README_TR.md">Türkçe</a> |
    <a href="README_TH.md">ไทย</a>
  </p>
</div>

<p align="center">
  <img src="demos/hero-demo.webp" alt="Демонстрация AGY Console" width="100%" />
</p>

> **Ноль внешних npm-зависимостей · По умолчанию безопасный неинвазивный режим** (`app.asar` не изменяется, внешние OAuth-токены не читаются). Настройки сохраняются локально автоматически.

---

## Ключевые преимущества (по замерам)

- **Реальная экономия токенов и времени отклика**:
  - **Оптимизатор контекста**: экономия **~226 КБ (88K–90K токенов, -26 %…-27 % динамического контекста)** в длинной сессии из 132 шагов.
  - **Межоконный перенос (`sessionHandoff`)**: тест на 56,4 МБ / 391 шаге — **на 81,1 % меньше токенов (5,3×)** и **в 5,5×** легче контекст нового окна.
  - **Сжатие медиа TTFT (`ttftBoost`)**: сжимает вставленные скриншоты, видео и аудио (**-42,1 % TTFT**, видео **17,43 МБ → 0,52 МБ / -97 %**).
- **Визуальная студия**:
  - **Обои окна с вырезом под браузер**: 5 встроенных HD-обоев (плюс загрузка своих) с динамическим вырезом `clip-path`, чтобы встроенный браузер субагентов не становился белым.
  - **12 стилей поля ввода + 7 эффектов CSS GPU**: снег, сакура, дождь, светлячки, осенние листья, полярное сияние и матрица без циклов rAF.
- **Модульный 6-дорожечный ИИ-питомец**: живые пузыри (`{in}/{out}/{tps}/{5h}/{7d}`), масштаб `60 %–500 %`, режим сквозного клика для игр и генерация спрайтов через MCP + Gemini.
- **Локальная защита и перенос**: блокировка `rm -rf` и утечки ключей перед коммитом, проверка страны прокси, шифрованное хранилище аккаунтов (по желанию), экспорт `.agysess.zip` и CLI `agym`.

---

## Установка за 10 секунд

> **Требования**: **Node.js >= 22.5.0** (установщик Windows автоматически предложит установку через `winget`).

- **Windows (PowerShell)**:
  ```powershell
  irm https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/scripts/install.ps1 | iex
  ```
- **macOS / Linux**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/install.sh | bash
  ```
- **Архив Release**: скачайте ZIP со страницы [Latest Releases](https://github.com/aishadiaodeqishui/agy-monitor/releases/latest), запустите `install.cmd` (Win) или `./install.sh` (macOS/Linux) и включите **`agy-monitor`** в Antigravity.

---

## Демонстрации и скриншоты

<table>
  <tr>
    <th width="50%">Темы и обои во всё окно</th>
    <th width="50%">12 стилей ввода и 7 эффектов</th>
  </tr>
  <tr>
    <td><img src="demos/demo-themes-wallpapers.webp" width="100%" /></td>
    <td><img src="demos/demo-composer-ambient.webp" width="100%" /></td>
  </tr>
  <tr>
    <th>ИИ-питомец (масштаб и сквозной клик)</th>
    <th>Полная настройка рабочего пространства</th>
  </tr>
  <tr>
    <td><img src="demos/demo-desktop-pet.webp" width="100%" /></td>
    <td><img src="demos/pet-cover.jpg" width="100%" /></td>
  </tr>
  <tr>
    <th>Телеметрия · Кольца 5h/7d · Карта за 53 недели</th>
    <th>Граф совместной работы субагентов</th>
  </tr>
  <tr>
    <td><img src="https://github.com/user-attachments/assets/f45a5312-cacb-4816-a047-f77c683f0cf0" width="100%" /></td>
    <td><img src="https://github.com/user-attachments/assets/2294b5e6-d128-41d6-96fe-4483f32cc8af" width="100%" /></td>
  </tr>
</table>

<table>
  <tr>
    <th width="33.3%">Контекст (-26 %…-27 %)</th>
    <th width="33.3%">Перенос (-81,1 % токенов)</th>
    <th width="33.3%">TTFT (-42,1 %)</th>
  </tr>
  <tr>
    <td><img src="../assets/boost_context_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_handoff_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_ttft_benchmark.jpg" width="100%" /></td>
  </tr>
</table>

---

## Соответствие правилам и сообщество

- По умолчанию плагин работает в неинвазивном режиме без правки бинарных файлов Antigravity. Разблокировка мультиаккаунта или инъекций требует подтверждения уведомления по [разделу 6 условий использования Antigravity](https://antigravity.google/terms/).
- Документация питомца: [`desktop_pet/README.md`](../sidecars/agy_monitor/extensions/desktop_pet/README.md) · MCP: [`mcp_config.json`](../mcp_config.json) / [`desktop-pet-animator`](../skills/desktop-pet-animator/SKILL.md).
- **Тема на LINUX DO**: [https://linux.do/t/topic/3208181](https://linux.do/t/topic/3208181) ｜ **GitHub Issues**: [Issues](https://github.com/aishadiaodeqishui/agy-monitor/issues)
- Полная документация: [English](../README_EN.md) · [简体中文](../README.md)
