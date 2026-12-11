<div align="center">
  <img src="../assets/logo.svg" width="76" height="76" alt="AGY Console Logo" />
  <h1>AGY Console (<code>agy-monitor</code>)</h1>
  <p><strong>Antigravity를「세션 인계 토큰 81% 절감 · 실시간 할당량 텔레메트리 · 전체 창 투명 배경화면 · 12종 발광 입력창 · AI 데스크톱 펫 · 4단계 보호」통합 콘솔로 업그레이드하세요</strong></p>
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
    <strong>한국어</strong> |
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
  <img src="demos/hero-demo.webp" alt="AGY Console 라이브 데모" width="100%" />
</p>

> **외부 npm 의존성 제로 · 기본 비침투 안전 모드(`app.asar` 수정 없음, 외부 OAuth 미접근)** 로 동작하며 모든 설정이 로컬에 자동 저장됩니다. 위험 확인 후 고급 테마·계정 전환 기능을 선택적으로 해제할 수 있습니다.

---

## 핵심 하이라이트 (실측 벤치마크)

- **검증된 토큰 및 지연 시간 절감**:
  - **컨텍스트 최적화**: 132턴 장기 세션 기준 단일 창당 **~226 KB(88K–90K 토큰, 동적 컨텍스트 -26%~27%)** 절감.
  - **세션 인계 (`sessionHandoff`)**: 56.4 MB / 391턴 세션 실측 기준 새 창 인계 시 **토큰 81.1% 절감(5.3배)** 및 컨텍스트 크기 **5.5배 경량화**.
  - **미디어 자동 압축 (`ttftBoost`)**: 이미지·화면 녹화·오디오 첨부 시 자동 경량화로 첫 토큰 지연(TTFT) **42.1% 단축(9.76s → 5.65s)** 및 동영상 크기 **-97%** 절감.
- **전체 창 비주얼 스튜디오**:
  - **내장 브라우저 컷아웃 배경화면**: 5종 고화질 배경화면(사용자 지정 업로드 가능) 및 Antigravity 2.0 내장 브라우저가 백화되지 않도록 실시간 `clip-path` 마스킹 제공.
  - **12종 입력창 테마 + 7종 앰비언트 효과**: 모든 팝오버(`/`, `@`, 모델 선택기) 연동 및 눈·벚꽃·비·반딧불·단풍·오로라·매트릭스 CSS GPU 효과 지원.
- **플러그인형 6트랙 AI 데스크톱 펫**: 실시간 `{in}/{out}/{tps}/{5h}/{7d}` 말풍선, `60%–500%` 크기 조절, 게임 방해 방지 마우스 통과 잠금, Gemini 이미지 생성 기반 스프라이트 제작 MCP 내장.
- **로컬 보안 가드 & 기기 간 마이그레이션**: `rm -rf`/비밀 키 커밋 차단, 프록시 출구 지역 위험 점검, 하드웨어 암호화 계정 볼트(옵션), `.agysess.zip` 세션 내보내기/가져오기, `agym` CLI & Web UI 지원.

---

## 10초 원클릭 설치

> **필수 환경**: **Node.js >= 22.5.0** (Windows 설치기는 누락 시 `winget` 자동 설치를 안내합니다).

- **Windows (PowerShell)**:
  ```powershell
  irm https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/scripts/install.ps1 | iex
  ```
- **macOS / Linux**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/install.sh | bash
  ```
- **수동 설치**: [Releases](https://github.com/aishadiaodeqishui/agy-monitor/releases/latest)에서 ZIP 압축 해제 후 `install.cmd`(Win) 또는 `./install.sh`(macOS/Linux) 실행, Antigravity에서 **`agy-monitor`** 플러그인을 켜세요.

---

## 라이브 데모 및 스크린샷

<table>
  <tr>
    <th width="50%">테마 &amp; 전체 창 배경화면 전환</th>
    <th width="50%">12종 입력창 스타일 &amp; 7종 파티클 효과</th>
  </tr>
  <tr>
    <td><img src="demos/demo-themes-wallpapers.webp" width="100%" /></td>
    <td><img src="demos/demo-composer-ambient.webp" width="100%" /></td>
  </tr>
  <tr>
    <th>6트랙 AI 데스크톱 펫 (확대 &amp; 클릭 통과)</th>
    <th>풀 세팅 데스크톱 미리보기</th>
  </tr>
  <tr>
    <td><img src="demos/demo-desktop-pet.webp" width="100%" /></td>
    <td><img src="demos/pet-cover.jpg" width="100%" /></td>
  </tr>
  <tr>
    <th>실시간 텔레메트리 · 5h/주간 링 · 53주 히트맵</th>
    <th>멀티 에이전트 협업 토폴로지</th>
  </tr>
  <tr>
    <td><img src="https://github.com/user-attachments/assets/f45a5312-cacb-4816-a047-f77c683f0cf0" width="100%" /></td>
    <td><img src="https://github.com/user-attachments/assets/2294b5e6-d128-41d6-96fe-4483f32cc8af" width="100%" /></td>
  </tr>
</table>

<table>
  <tr>
    <th width="33.3%">컨텍스트 최적화 (-26%~27%)</th>
    <th width="33.3%">세션 인계 (-81.1%)</th>
    <th width="33.3%">TTFT 압축 (-42.1%)</th>
  </tr>
  <tr>
    <td><img src="../assets/boost_context_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_handoff_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_ttft_benchmark.jpg" width="100%" /></td>
  </tr>
</table>

---

## 규정 준수 및 커뮤니티

- 기본 설치 상태에서는 `app.asar`나 외부 OAuth 토큰을 변경하지 않습니다. 고급 모드는 UI에서 [Google Antigravity 서비스 약관 제6조](https://antigravity.google/terms/) 안내를 확인한 뒤 선택적으로 활성화됩니다.
- 데스크톱 펫 확장은 [`desktop_pet/README.md`](../sidecars/agy_monitor/extensions/desktop_pet/README.md), MCP 도구는 [`mcp_config.json`](../mcp_config.json) / [`desktop-pet-animator`](../skills/desktop-pet-animator/SKILL.md)를 참고하세요.
- **커뮤니티 스레드**: [https://linux.do/t/topic/3208181](https://linux.do/t/topic/3208181) ｜ **이슈 제보**: [GitHub Issues](https://github.com/aishadiaodeqishui/agy-monitor/issues)
- 전체 영문/중문 문서: [English](../README_EN.md) · [简体中文](../README.md)
