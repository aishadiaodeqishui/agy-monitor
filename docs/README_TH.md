<div align="center">
  <img src="../assets/logo.svg" width="76" height="76" alt="AGY Console Logo" />
  <h1>AGY Console (<code>agy-monitor</code>)</h1>
  <p><strong>เปลี่ยน Google Antigravity ให้เป็นคอนโซลครบวงจร: HUD ติดตามโควตาแบบเรียลไทม์, ประหยัดโทเค็น 81% เมื่อย้ายหน้าต่าง, วอลเปเปอร์โปร่งใสทั้งหน้าต่าง, ช่องพิมพ์เรืองแสง 12 สไตล์ และสัตว์เลี้ยง AI บนเดสก์ท็อป</strong></p>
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
    <a href="README_TR.md">Türkçe</a> |
    <strong>ไทย</strong>
  </p>
</div>

<p align="center">
  <img src="demos/hero-demo.webp" alt="ตัวอย่างการทำงานจริงของ AGY Console" width="100%" />
</p>

> **ไม่พึ่งพาแพ็กเกจ npm ภายนอก · โหมดปลอดภัยไม่แก้ไขไฟล์ระบบเป็นค่าเริ่มต้น** (ไม่แก้ `app.asar` และไม่อ่าน OAuth ภายนอก) การตั้งค่าทั้งหมดบันทึกอัตโนมัติในเครื่อง

---

## จุดเด่นพร้อมผลทดสอบจริง

- **ประหยัดโทเค็นและลดความหน่วงจริง**:
  - **Context Optimizer**: ประหยัดได้ **~226 KB (88K–90K โทเค็น, ลดบริบทไดนามิก 26%–27%)** จากการทดสอบเซสชันยาว 132 รอบ
  - **Session Handoff (`sessionHandoff`)**: ทดสอบบนเซสชัน 56.4 MB / 391 รอบ — **ลดการใช้โทเค็นเมื่อย้ายหน้าต่าง 81.1% (5.3×)** และเบาลง **5.5×**
  - **บีบอัดสื่อ TTFT (`ttftBoost`)**: บีบอัดรูปภาพ วิดีโอ และเสียงที่วางลงไปอัตโนมัติ (**ลด TTFT ลง 42.1%**, วิดีโอ **17.43 MB → 0.52 MB / -97%**)
- **สตูดิโอปรับแต่งภาพเต็มหน้าต่าง**:
  - **วอลเปเปอร์พร้อมเจาะช่องเบราว์เซอร์อัจฉริยะ**: วอลเปเปอร์ HD ในตัว 5 ชุด พร้อม `clip-path` แบบเรียลไทม์ให้เบราว์เซอร์ของ Subagent ใน Antigravity 2.0 ไม่ขาวทับ
  - **ช่องพิมพ์เรืองแสง 12 สไตล์ + เอฟเฟกต์ CSS GPU 7 แบบ**: หิมะ ซากุระ ฝน หิ่งห้อย ใบเมเปิล ออโรรา และดิจิทัลเมทริกซ์
- **สัตว์เลี้ยง AI 6 แทร็กแบบถอดประกอบได้**: บับเบิลแสดง `{in}/{out}/{tps}/{5h}/{7d}` แบบเรียลไทม์, ย่อขยาย `60%–500%`, ล็อกคลิกทะลุขณะเล่นเกม และสร้างสไปรต์ด้วย Gemini ผ่าน MCP
- **ความปลอดภัยในเครื่องและย้ายข้ามอุปกรณ์**: ป้องกัน `rm -rf` และคีย์หลุดก่อน commit, ตรวจจับความเสี่ยงประเทศ Proxy, ตู้เซฟหลายบัญชีเข้ารหัส (เลือกเปิดได้), ส่งออก `.agysess.zip` และ `agym` CLI

---

## ติดตั้งใน 10 วินาที

> **ความต้องการ**: **Node.js >= 22.5.0** (ตัวติดตั้ง Windows มีตัวช่วยติดตั้งผ่าน `winget` อัตโนมัติหากยังไม่มี)

- **Windows (PowerShell)**:
  ```powershell
  irm https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/scripts/install.ps1 | iex
  ```
- **macOS / Linux**:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/aishadiaodeqishui/agy-monitor/main/install.sh | bash
  ```
- **ไฟล์ Release**: ดาวน์โหลด ZIP จาก [Latest Releases](https://github.com/aishadiaodeqishui/agy-monitor/releases/latest) แล้วรัน `install.cmd` (Win) หรือ `./install.sh` (macOS/Linux) จากนั้นเปิดปลั๊กอิน **`agy-monitor`** ใน Antigravity

---

## ตัวอย่างและภาพหน้าจอ

<table>
  <tr>
    <th width="50%">ธีมและวอลเปเปอร์เต็มหน้าต่าง</th>
    <th width="50%">ช่องพิมพ์ 12 สไตล์และเอฟเฟกต์ 7 แบบ</th>
  </tr>
  <tr>
    <td><img src="demos/demo-themes-wallpapers.webp" width="100%" /></td>
    <td><img src="demos/demo-composer-ambient.webp" width="100%" /></td>
  </tr>
  <tr>
    <th>สัตว์เลี้ยง AI 6 แทร็ก (ย่อขยาย &amp; คลิกทะลุ)</th>
    <th>ภาพหน้าจอใช้งานจริงแบบเต็มรูปแบบ</th>
  </tr>
  <tr>
    <td><img src="demos/demo-desktop-pet.webp" width="100%" /></td>
    <td><img src="demos/pet-cover.jpg" width="100%" /></td>
  </tr>
  <tr>
    <th>Telemetry · วงแหวน 5ชม./7วัน · ฮีตแมป 53 สัปดาห์</th>
    <th>แผนผังการทำงานร่วมกันหลาย Agent</th>
  </tr>
  <tr>
    <td><img src="https://github.com/user-attachments/assets/f45a5312-cacb-4816-a047-f77c683f0cf0" width="100%" /></td>
    <td><img src="https://github.com/user-attachments/assets/2294b5e6-d128-41d6-96fe-4483f32cc8af" width="100%" /></td>
  </tr>
</table>

<table>
  <tr>
    <th width="33.3%">ลดบริบท (-26%–27%)</th>
    <th width="33.3%">ย้ายเซสชัน (-81.1%)</th>
    <th width="33.3%">ลด TTFT (-42.1%)</th>
  </tr>
  <tr>
    <td><img src="../assets/boost_context_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_handoff_benchmark.jpg" width="100%" /></td>
    <td><img src="../assets/boost_ttft_benchmark.jpg" width="100%" /></td>
  </tr>
</table>

---

## ข้อกำหนดและชุมชน

- ค่าเริ่มต้นทำงานแบบไม่ดัดแปลงไฟล์ติดตั้งของ Antigravity การปลดล็อกฟีเจอร์หลายบัญชีหรือการฉีดระบบจะแสดงคำเตือนตาม [ข้อกำหนดการใช้งาน Antigravity ส่วนที่ 6](https://antigravity.google/terms/) เพื่อยืนยันก่อนใช้งาน
- เอกสารสัตว์เลี้ยง: [`desktop_pet/README.md`](../sidecars/agy_monitor/extensions/desktop_pet/README.md) · MCP: [`mcp_config.json`](../mcp_config.json) / [`desktop-pet-animator`](../skills/desktop-pet-animator/SKILL.md)
- **กระทู้ LINUX DO**: [https://linux.do/t/topic/3208181](https://linux.do/t/topic/3208181) ｜ **GitHub Issues**: [Issues](https://github.com/aishadiaodeqishui/agy-monitor/issues)
- เอกสารฉบับเต็ม: [English](../README_EN.md) · [简体中文](../README.md)
