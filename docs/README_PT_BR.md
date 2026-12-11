<div align="center">
  <img src="../assets/logo.svg" width="76" height="76" alt="AGY Console Logo" />
  <h1>AGY Console (<code>agy-monitor</code>)</h1>
  <p><strong>Transforme o Google Antigravity em um console completo com HUD de cota em tempo real, economia de 81% de tokens na troca de janela, papéis de parede transparentes, 12 estilos de entrada e mascote IA de mesa</strong></p>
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
    <strong>Português (BR)</strong> |
    <a href="README_TR.md">Türkçe</a> |
    <a href="README_TH.md">ไทย</a>
  </p>
</div>

<p align="center">
  <img src="demos/hero-demo.webp" alt="Demo ao vivo do AGY Console" width="100%" />
</p>

> **Zero dependências npm externas · Modo seguro não invasivo por padrão** (`app.asar` intacto, sem leitura de OAuth externo). Todas as configurações são salvas localmente de forma automática.

---

## Destaques com Benchmarks Reais

- **Economia comprovada de tokens e latência**:
  - **Otimizador de Contexto**: economiza **~226 KB (88K–90K tokens, -26% a -27% no contexto dinâmico)** em sessões longas de 132 turnos.
  - **Transferência de Sessão (`sessionHandoff`)**: testado em 56,4 MB / 391 turnos — **81,1% menos tokens na retomada (5,3×)** e nova janela **5,5×** mais leve.
  - **Compressão de Mídia TTFT (`ttftBoost`)**: otimiza imagens, vídeos e áudio colados antes do envio (**-42,1% TTFT**, vídeo **17,43 MB → 0,52 MB / -97%**).
- **Estúdio Visual Completo**:
  - **Papéis de parede com recorte de navegador**: 5 fundos HD (ou imagem própria) com recorte `clip-path` em tempo real para manter o navegador integrado dos subagentes sempre visível.
  - **12 estilos de campo de entrada + 7 efeitos CSS GPU**: neve, cerejeiras, chuva, vaga-lumes, folhas de outono, aurora e matriz digital sem rAF.
- **Mascote IA modular de 6 faixas**: balões ao vivo (`{in}/{out}/{tps}/{5h}/{7d}`), zoom `60%–500%`, bloqueio click-through para jogos e criação de sprites via MCP + Gemini.
- **Segurança local e migração entre dispositivos**: proteção contra `rm -rf` e vazamento de chaves em commits, verificação de país do proxy, cofre multiconta criptografado (opcional), exportação `.agysess.zip` e CLI `agym`.

---

## Instalação em 10 Segundos

> **Requisito**: **Node.js >= 22.5.0** (o instalador do Windows oferece instalação automática via `winget` se necessário).

- **Windows (PowerShell)**:
  ```powershell
  irm https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/scripts/install.ps1 | iex
  ```
- **macOS / Linux**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/install.sh | bash
  ```
- **Pacote Release**: baixe o ZIP em [Latest Releases](https://github.com/aishadiaodeqishui/agy-monitor/releases/latest), execute `install.cmd` (Win) ou `./install.sh` (macOS/Linux) e ative **`agy-monitor`** no Antigravity.

---

## Demos e Capturas de Tela

<table>
  <tr>
    <th width="50%">Temas e Papéis de Parede em Tela Cheia</th>
    <th width="50%">12 Estilos de Entrada e 7 Efeitos Ambientais</th>
  </tr>
  <tr>
    <td><img src="demos/demo-themes-wallpapers.webp" width="100%" /></td>
    <td><img src="demos/demo-composer-ambient.webp" width="100%" /></td>
  </tr>
  <tr>
    <th>Mascote IA de 6 Faixas (Zoom e Click-Through)</th>
    <th>Visual Completo no Dia a Dia</th>
  </tr>
  <tr>
    <td><img src="demos/demo-desktop-pet.webp" width="100%" /></td>
    <td><img src="demos/pet-cover.jpg" width="100%" /></td>
  </tr>
  <tr>
    <th>Telemetria · Anéis 5h/7d · Mapa de 53 Semanas</th>
    <th>Topologia de Colaboração Multiagente</th>
  </tr>
  <tr>
    <td><img src="https://github.com/user-attachments/assets/f45a5312-cacb-4816-a047-f77c683f0cf0" width="100%" /></td>
    <td><img src="https://github.com/user-attachments/assets/2294b5e6-d128-41d6-96fe-4483f32cc8af" width="100%" /></td>
  </tr>
</table>

<table>
  <tr>
    <th width="33.3%">Contexto (-26% a -27%)</th>
    <th width="33.3%">Handoff (-81,1% tokens)</th>
    <th width="33.3%">TTFT (-42,1%)</th>
  </tr>
  <tr>
    <td><img src="../assets/boost_context_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_handoff_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_ttft_benchmark.jpg" width="100%" /></td>
  </tr>
</table>

---

## Conformidade e Comunidade

- Por padrão opera de forma não invasiva sem alterar binários oficiais. Desbloquear multicontas ou injeções exige confirmação referente à [Seção 6 dos Termos do Antigravity](https://antigravity.google/terms/).
- Documentação do mascote: [`desktop_pet/README.md`](../sidecars/agy_monitor/extensions/desktop_pet/README.md) · MCP: [`mcp_config.json`](../mcp_config.json) / [`desktop-pet-animator`](../skills/desktop-pet-animator/SKILL.md).
- **Tópico LINUX DO**: [https://linux.do/t/topic/3208181](https://linux.do/t/topic/3208181) ｜ **GitHub Issues**: [Issues](https://github.com/aishadiaodeqishui/agy-monitor/issues)
- Documentação completa: [English](../README_EN.md) · [简体中文](../README.md)
