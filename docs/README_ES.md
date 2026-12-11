<div align="center">
  <img src="../assets/logo.svg" width="76" height="76" alt="AGY Console Logo" />
  <h1>AGY Console (<code>agy-monitor</code>)</h1>
  <p><strong>Convierte Google Antigravity en una consola todo en uno: telemetría de cuotas en vivo, ahorro del 81 % de tokens al transferir sesiones, fondos transparentes, 12 estilos de entrada y mascota IA de escritorio</strong></p>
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
    <strong>Español</strong> |
    <a href="README_RU.md">Русский</a> |
    <a href="README_VI.md">Tiếng Việt</a> |
    <a href="README_PT_BR.md">Português (BR)</a> |
    <a href="README_TR.md">Türkçe</a> |
    <a href="README_TH.md">ไทย</a>
  </p>
</div>

<p align="center">
  <img src="demos/hero-demo.webp" alt="Demo en vivo de AGY Console" width="100%" />
</p>

> **Cero dependencias npm externas · Modo seguro no invasivo por defecto** (sin modificar `app.asar` ni leer credenciales OAuth externas). Toda la configuración se guarda localmente de forma automática.

---

## Ventajas clave (con benchmarks reales)

- **Ahorro real de tokens y latencia**:
  - **Optimizador de contexto**: ahorra **~226 KB (88K–90K tokens, -26 % a -27 % de contexto dinámico)** en sesiones largas de 132 turnos.
  - **Transferencia entre ventanas (`sessionHandoff`)**: probado en 56,4 MB / 391 turnos — **reduce un 81,1 % el consumo de traspaso (5,3×)** y **5,5×** el tamaño del nuevo contexto.
  - **Compresión multimedia TTFT (`ttftBoost`)**: optimiza imágenes, vídeo y audio antes de enviarlos (**-42,1 % TTFT**; vídeo de **17,43 MB → 0,52 MB / -97 %**).
- **Estudio visual completo**:
  - **Fondos transparentes con recorte de navegador**: 5 fondos HD integrados (o imagen propia) con recorte `clip-path` en tiempo real para que el navegador integrado nunca quede en blanco.
  - **12 estilos de entrada + 7 efectos CSS GPU**: nieve, cerezos, lluvia, luciérnagas, otoño, aurora y lluvia digital sin bucles rAF.
- **Mascota IA modular de 6 pistas**: burbujas en vivo (`{in}/{out}/{tps}/{5h}/{7d}`), zoom `60 %–500 %`, bloqueo transparente al ratón para jugar y creación de sprites con Gemini vía MCP.
- **Protección local y migración multiplataforma**: bloqueo de `rm -rf` y secretos en commits, verificación de país de proxy, bóveda cifrada multi-cuenta (opcional), exportación `.agysess.zip` y CLI `agym`.

---

## Instalación en 10 segundos

> **Requisito**: **Node.js >= 22.5.0** (en Windows el instalador ofrece instalación automática con `winget` si falta).

- **Windows (PowerShell)**:
  ```powershell
  irm https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/scripts/install.ps1 | iex
  ```
- **macOS / Linux**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/install.sh | bash
  ```
- **Archivo Release**: descarga el ZIP en [Latest Releases](https://github.com/aishadiaodeqishui/agy-monitor/releases/latest), ejecuta `install.cmd` (Win) o `./install.sh` (macOS/Linux) y activa **`agy-monitor`** en Antigravity.

---

## Demos en vivo y capturas

<table>
  <tr>
    <th width="50%">Temas y fondos de pantalla completos</th>
    <th width="50%">12 estilos de entrada y 7 efectos ambientales</th>
  </tr>
  <tr>
    <td><img src="demos/demo-themes-wallpapers.webp" width="100%" /></td>
    <td><img src="demos/demo-composer-ambient.webp" width="100%" /></td>
  </tr>
  <tr>
    <th>Mascota IA de 6 pistas (Zoom y bloqueo)</th>
    <th>Vista completa con nieve y mascota</th>
  </tr>
  <tr>
    <td><img src="demos/demo-desktop-pet.webp" width="100%" /></td>
    <td><img src="demos/pet-cover.jpg" width="100%" /></td>
  </tr>
  <tr>
    <th>Telemetría · Anillos 5h/7d · Mapa de 53 semanas</th>
    <th>Topología de colaboración multi-agente</th>
  </tr>
  <tr>
    <td><img src="https://github.com/user-attachments/assets/f45a5312-cacb-4816-a047-f77c683f0cf0" width="100%" /></td>
    <td><img src="https://github.com/user-attachments/assets/2294b5e6-d128-41d6-96fe-4483f32cc8af" width="100%" /></td>
  </tr>
</table>

<table>
  <tr>
    <th width="33.3%">Contexto (-26 % a -27 %)</th>
    <th width="33.3%">Traspaso (-81,1 % tokens)</th>
    <th width="33.3%">TTFT (-42,1 %)</th>
  </tr>
  <tr>
    <td><img src="../assets/boost_context_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_handoff_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_ttft_benchmark.jpg" width="100%" /></td>
  </tr>
</table>

---

## Cumplimiento y comunidad

- Por defecto opera de forma no invasiva sin alterar binarios oficiales. Desbloquear funciones multi-cuenta o de inyección muestra los avisos de la [sección 6 de los términos de Antigravity](https://antigravity.google/terms/).
- Docs de mascota: [`desktop_pet/README.md`](../sidecars/agy_monitor/extensions/desktop_pet/README.md) · MCP: [`mcp_config.json`](../mcp_config.json) / [`desktop-pet-animator`](../skills/desktop-pet-animator/SKILL.md).
- **Hilo en LINUX DO**: [https://linux.do/t/topic/3208181](https://linux.do/t/topic/3208181) ｜ **GitHub Issues**: [Issues](https://github.com/aishadiaodeqishui/agy-monitor/issues)
- Guías completas: [English](../README_EN.md) · [简体中文](../README.md)
