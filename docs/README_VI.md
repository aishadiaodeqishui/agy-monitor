<div align="center">
  <img src="../assets/logo.svg" width="76" height="76" alt="AGY Console Logo" />
  <h1>AGY Console (<code>agy-monitor</code>)</h1>
  <p><strong>Biến Google Antigravity thành trung tâm điều khiển toàn diện: theo dõi hạn mức trực tiếp, tiết kiệm 81% token khi chuyển cửa sổ, hình nền trong suốt, 12 giao diện khung nhập phát sáng &amp; thú cưng AI trên màn hình</strong></p>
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
    <strong>Tiếng Việt</strong> |
    <a href="README_PT_BR.md">Português (BR)</a> |
    <a href="README_TR.md">Türkçe</a> |
    <a href="README_TH.md">ไทย</a>
  </p>
</div>

<p align="center">
  <img src="demos/hero-demo.webp" alt="Demo trực tiếp AGY Console" width="100%" />
</p>

> **Không phụ thuộc npm ngoài · Chế độ an toàn không xâm lấn mặc định** (không sửa `app.asar`, không đụng OAuth ngoài). Mọi cấu hình được tự động lưu cục bộ.

---

## Điểm nổi bật (Có số liệu đo đạc)

- **Tiết kiệm Token &amp; giảm độ trễ thực tế**:
  - **Tối ưu ngữ cảnh**: tiết kiệm **~226 KB (88K–90K token, giảm 26%–27% ngữ cảnh động)** trong phiên dài 132 lượt.
  - **Chuyển tiếp phiên (`sessionHandoff`)**: đo trên phiên 56,4 MB / 391 lượt — **giảm 81,1% token bàn giao (5,3×)** và nhẹ hơn **5,5×** ở cửa sổ mới.
  - **Nén media TTFT (`ttftBoost`)**: tự động nén ảnh/video/audio khi dán vào (**nhanh hơn 42,1% TTFT**, video **17,43 MB → 0,52 MB / -97%**).
- **Studio tùy biến giao diện toàn cửa sổ**:
  - **Hình nền trong suốt không che trình duyệt con**: 5 hình nền HD tích hợp với cơ chế cắt `clip-path` thời gian thực giúp trình duyệt tích hợp của Antigravity 2.0 hiển thị sắc nét.
  - **12 kiểu khung nhập + 7 hiệu ứng CSS GPU**: tuyết rơi, hoa anh đào, mưa, đom đóm, lá phong, cực quang, ma trận số không tốn vòng lặp rAF.
- **Thú cưng AI 6 kênh gắn rời**: bong bóng `{in}/{out}/{tps}/{5h}/{7d}`, phóng to `60%–500%`, khóa xuyên chuột khi chơi game và tạo sprite tự động bằng Gemini MCP.
- **Bảo vệ cục bộ &amp; đồng bộ đa thiết bị**: chặn `rm -rf` và lộ key trước khi commit, kiểm tra vùng IP proxy, két đa tài khoản mã hóa (tùy chọn), chuyển phiên `.agysess.zip` và `agym` CLI.

---

## Cài đặt trong 10 giây

> **Yêu cầu**: **Node.js >= 22.5.0** (bộ cài Windows tự động gợi ý cài qua `winget` nếu thiếu).

- **Windows (PowerShell)**:
  ```powershell
  irm https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/scripts/install.ps1 | iex
  ```
- **macOS / Linux**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/install.sh | bash
  ```
- **Gói Release**: tải ZIP tại [Latest Releases](https://github.com/aishadiaodeqishui/agy-monitor/releases/latest), chạy `install.cmd` (Win) hoặc `./install.sh` (macOS/Linux) rồi bật **`agy-monitor`** trong Antigravity.

---

## Ảnh &amp; Demo trực quan

<table>
  <tr>
    <th width="50%">Chủ đề &amp; Hình nền toàn cửa sổ</th>
    <th width="50%">12 Khung nhập &amp; 7 Hiệu ứng môi trường</th>
  </tr>
  <tr>
    <td><img src="demos/demo-themes-wallpapers.webp" width="100%" /></td>
    <td><img src="demos/demo-composer-ambient.webp" width="100%" /></td>
  </tr>
  <tr>
    <th>Thú cưng AI 6 kênh (Thu phóng &amp; Xuyên chuột)</th>
    <th>Ảnh chụp giao diện đầy đủ</th>
  </tr>
  <tr>
    <td><img src="demos/demo-desktop-pet.webp" width="100%" /></td>
    <td><img src="demos/pet-cover.jpg" width="100%" /></td>
  </tr>
  <tr>
    <th>Đo đạc · Vòng 5h/7d · Bản đồ nhiệt 53 tuần</th>
    <th>Sơ đồ cộng tác đa Agent</th>
  </tr>
  <tr>
    <td><img src="https://github.com/user-attachments/assets/f45a5312-cacb-4816-a047-f77c683f0cf0" width="100%" /></td>
    <td><img src="https://github.com/user-attachments/assets/2294b5e6-d128-41d6-96fe-4483f32cc8af" width="100%" /></td>
  </tr>
</table>

<table>
  <tr>
    <th width="33.3%">Tối ưu ngữ cảnh (-26%~27%)</th>
    <th width="33.3%">Chuyển tiếp phiên (-81,1%)</th>
    <th width="33.3%">Nén TTFT (-42,1%)</th>
  </tr>
  <tr>
    <td><img src="../assets/boost_context_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_handoff_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_ttft_benchmark.jpg" width="100%" /></td>
  </tr>
</table>

---

## Tuân thủ &amp; Cộng đồng

- Mặc định hoạt động an toàn không chỉnh sửa tệp nhị phân của Antigravity. Việc mở khóa đa tài khoản hoặc tiêm giao diện gốc yêu cầu xác nhận thông báo theo [Mục 6 Điều khoản Antigravity](https://antigravity.google/terms/).
- Tài liệu thú cưng: [`desktop_pet/README.md`](../sidecars/agy_monitor/extensions/desktop_pet/README.md) · MCP: [`mcp_config.json`](../mcp_config.json) / [`desktop-pet-animator`](../skills/desktop-pet-animator/SKILL.md).
- **Chủ đề LINUX DO**: [https://linux.do/t/topic/3208181](https://linux.do/t/topic/3208181) ｜ **GitHub Issues**: [Issues](https://github.com/aishadiaodeqishui/agy-monitor/issues)
- Tài liệu đầy đủ: [English](../README_EN.md) · [简体中文](../README.md)
