# MeowSprint 🐱✨

<div align="center">
  <img src="./src/img/Logo.png" alt="MeowSprint Logo" width="160" />
  <br />
  <h3>Modern, Fast & Elegant Azure DevOps Sprint Management Dashboard</h3>
  <p>แดชบอร์ดบริหารจัดการ Sprint และติดตามสถานะงานบน Azure DevOps (รองรับทั้งโหมดอัปโหลดไฟล์ CSV และเชื่อมต่อ API)<br/>ใช้งานง่าย สวยงาม วิเคราะห์รอบ Sprint, ตารางงานทีม, วันหยุด, Workload รายบุคคล, Pull Requests และ AI Assistant ได้ในที่เดียว</p>

  <p>
    <img src="https://img.shields.io/badge/React-18.3.1-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React" />
    <img src="https://img.shields.io/badge/Vite-5.4.10-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-3.4.14-06B6D4?style=flat-square&logo=tailwind-css&logoColor=white" alt="Tailwind CSS" />
    <img src="https://img.shields.io/badge/Azure_DevOps-API_v7.1_%26_CSV-0078D7?style=flat-square&logo=azure-devops&logoColor=white" alt="Azure DevOps" />
    <img src="https://img.shields.io/badge/AI_Assistant-Gemini_%7C_Claude_%7C_OpenAI_%7C_Custom-7928CA?style=flat-square" alt="AI Ready" />
    <img src="https://img.shields.io/badge/License-MIT-green?style=flat-square" alt="License" />
  </p>
</div>

---

## 📖 สารบัญ (Table of Contents)

- [จุดเด่นและฟีเจอร์หลัก (Key Features)](#-จุดเด่นและฟีเจอร์หลัก-key-features)
- [ภาพรวมสถาปัตยกรรม (Architecture)](#-ภาพรวมสถาปัตยกรรม-architecture)
- [โครงสร้างโปรเจกต์ (Project Structure)](#-โครงสร้างโปรเจกต์-project-structure)
- [การติดตั้งและเริ่มต้นใช้งาน (Getting Started)](#-การติดตั้งและเริ่มต้นใช้งาน-getting-started)
- [การเข้าใช้งาน (CSV Upload & Read-Only Token)](#-การเข้าใช้งาน-csv-upload--read-only-token)
- [การใช้งาน AI Sprint Assistant](#-การใช้งาน-ai-sprint-assistant)
- [การ Deploy](#-การ-deploy)
- [Tech Stack](#-tech-stack)

---

## 🌟 จุดเด่นและฟีเจอร์หลัก (Key Features)

MeowSprint ออกแบบมาเพื่อแก้ปัญหาความซับซ้อนและการแสดงผลที่ดูยากของเครื่องมือทั่วไป ด้วย UI ที่คลีน เรียบง่าย สลับแท็บลื่นไหล และตอบโจทย์การทำงานแบบ Agile/Scrum:

### 1. 📂 เข้าใช้งานได้ทันทีด้วย CSV Upload (หรือ Read-Only PAT)
- **CSV Offline Mode (ช่องทางหลัก):** ลากและวางไฟล์ `.csv` ที่ Export จาก Azure Boards Queries หรือจาก MeowSprint เพื่อวิเคราะห์ข้อมูลได้ทันทีแบบ Local 100% โดยไม่ต้องใช้ Token
- **Azure DevOps Token (ซ่อนไว้แบบพับเก็บ):** รองรับการเชื่อมต่อผ่าน REST API สำหรับดึงข้อมูลสด พร้อมคำแนะนำด้านความปลอดภัยให้กำหนดสิทธิ์เฉพาะ **Read-Only** เท่านั้น
- **เลือกสรุปรวมหลายทีม (Multi-Team Checkbox):** สามารถติ๊กเลือกทีมมากกว่า 1 ทีมเพื่อรวมผลสรุปของการ์ดงาน, ความจุทีม (Capacity), และ Pull Requests เข้าด้วยกันได้ทันที

### 2. 📊 Executive Overview, Pie Charts & Incomplete Data Tracker
- สรุปตัวชี้วัดสำคัญของ Sprint: การ์ดทั้งหมด, งานที่เสร็จแล้ว (`Done` สีเขียว), ติดรีวิว (`Code Review` สีส้ม), กำลังทำ (`In Progress` สีฟ้า), และรอดำเนินการ (`To Do` สีเทา)
- **การ์ดข้อมูลไม่ครบ (Incomplete Task & Bug Card):** แยกนับเฉพาะการ์ด **Task** และ **Bug** ที่ยังไม่ได้ระบุผู้รับผิดชอบ (`Unassigned`) หรือยังไม่ได้กรอกชั่วโมง `Planned Effort` (`0h`) เพื่อให้ทีมตรวจสอบความเรียบร้อยของบอร์ดได้ง่าย
- **แผนภูมิวงกลม (Donut / Pie Charts):** แสดงสัดส่วนสถานะของการ์ดงานและสัดส่วนประเภทการ์ด (`Task` / `Bug` / `Test` / `PBI`)

### 3. 📅 Team Schedule, Selectable Holidays & Smart Capacity
- แสดงไทม์ไลน์การทำงานของสมาชิกในทีมแบบแยกรายบุคคล พร้อมสีแถบเส้นตามสถานะจริง (`To Do` = สีเทา, `In Progress` = สีฟ้า, `Code Review` = สีส้ม, `Done` = สีเขียว)
- **เลือกปรับวันหยุดได้เอง (Selectable Holidays):** นอกจากดึงวันหยุดราชการไทยจาก MyHora และวันลาทีมจาก Azure DevOps แล้ว ผู้ใช้ยังสามารถคลิกที่หัวคอลัมน์วันหรือเปิดแผงจัดการวันหยุดเพื่อติ๊กเพิ่ม/ลดวันหยุดของทีมได้โดยตรง
- **คำนวณชั่วโมงคงเหลือตามจริง:**
  - แสดงชั่วโมงเต็มทั้ง Sprint ไว้ที่ `SPRINT CAP` ด้านบน
  - หักชั่วโมงของวันทำงานที่ผ่านไปแล้วออกอัตโนมัติ (`-6h` ต่อวันทำงานที่ผ่านไป เช่น วันอังคารจะหักชั่วโมงของวันจันทร์ออก 6 ชม.)
  - หักชั่วโมงของงานที่ทำเสร็จแล้ว (`Done`) ออกจากเวลาที่ต้องทำทั้งหมด
- **สถานะติด Review & การ์ด Test ไม่นับว่าช้า:**
  - แยกสถานะการ์ดที่อยู่ใน `Code Review` / `In Review` ออกเป็น **"ติด Review"** เพื่อสะท้อนกรณีที่ Dev ทำเสร็จแล้วแต่รอรีวิวหรือรอเปิด PR รวบยอด
  - ยกเว้นการ์ดประเภท **Test (`Test Scenario` / `Test Case`)** ไม่ให้นับรวมเป็นงานล่าช้า (`Overdue` / `Completed Late`)

### 4. 👥 Workload Bar Chart & หน้าโปรไฟล์สรุปงานรายบุคคล
- **แผนภูมิแท่ง (Workload Bar Chart):** เปรียบเทียบชั่วโมง `Planned Effort`, ชั่วโมงงานที่เสร็จแล้ว (`Done Effort`), ชั่วโมงงานคงเหลือ (`Remaining`), และ `Actual Effort` ของสมาชิกแต่ละคน
- **หน้าโปรไฟล์รายบุคคล (`MemberProfileModal`):** คลิกที่ชื่อหรือการ์ดของสมาชิกเพื่อดูสรุปภาพรวมภาระงาน และตารางบันทึกงานรายวันว่า **ใครทำการ์ดใบไหนในวันใดบ้าง วันละกี่ชั่วโมง และรวมทั้งหมดกี่ชั่วโมง**

### 5. 🌳 PBIs Hierarchy & การจัดกลุ่ม `ExecuteTest`
- แสดงลำดับชั้นความสัมพันธ์ของงานตั้งแต่ระดับ **PBI / User Story ➜ Task / Bug** โดยไม่มีปัญหาการแสดง PBI ซ้ำ
- **จัดกลุ่ม Test Card ใต้ Task `ExecuteTest`:** นำการ์ดประเภท `Test` มาซ้อนเป็นการ์ดย่อยภายใต้ Task `ExecuteTest` อัตโนมัติ พร้อมปุ่มพับ/กางดูรายการย่อย

### 6. 🔀 Pull Requests & Pipelines Tracker
- ตรวจสอบ Pull Requests ทั้งที่กำลังเปิดอยู่ (`Active`) และที่ `Merge แล้ว (Completed)`
- แสดงป้ายแจ้งเตือนทั้ง **PR ที่เป็น `DRAFT`** และ **การ์ดงานที่ยังเป็น `DRAFT`**
- ประเมินสถานะ CI/CD Build Policies และ Pipeline Evaluation อย่างแม่นยำ
- ระบบตัวกรองตามชื่อคนกด Confirm (`Reviewer`) และผู้เปิด PR (`Author`) ที่รีเซ็ตค่าอัตโนมัติเมื่อสลับแท็บ

### 7. 🤖 AI Sprint Assistant (รองรับ Gemini, Claude, OpenAI และ Custom / Local LLM)
- ผู้ช่วย AI อัจฉริยะสำหรับถาม-ตอบและวิเคราะห์ข้อมูลใน Sprint ปัจจุบัน
- **หน้าต่างยืนยันความเป็นส่วนตัว (Privacy Consent Gate):** แจ้งเตือนและให้ผู้ใช้กดยืนยันก่อนเริ่มใช้งานว่าข้อมูลทั้งหมดจัดเก็บแบบ Local บนเบราว์เซอร์ ไม่มีการบันทึกลง Database และจะส่งไปประมวลผลบน Platform ที่ผู้ใช้เลือกเท่านั้น
- รองรับ **Google Gemini**, **Anthropic Claude**, **OpenAI** และ **Custom Provider / เจ้าเล็กๆ** (เช่น **OpenRouter**, **Groq**, **DeepSeek**, **Mistral**, และ **Ollama Local**)

---

## 🏗️ ภาพรวมสถาปัตยกรรม (Architecture)

```
┌────────────────────────────────────────────────────────────────┐
│                       MeowSprint Frontend                      │
│   React 18 + Vite + Tailwind CSS + Shared Normalization Utils  │
└──────────────┬─────────────────────────────────┬───────────────┘
               │                                 │
     โหมด 1: CSV Upload (Local)         โหมด 2: HTTP Requests (/api/*)
               │                                 │
               ▼                                 ▼
┌──────────────────────────────┐  ┌──────────────────────────────┐
│   Browser Local Processing   │  │   Unified API Proxy Handler  │
│  - CSV Parser & Normalizer   │  │  - Azure DevOps REST v7.1    │
│  - LocalStorage Session      │  │  - Multi-Team Aggregator     │
│  - Direct AI Provider Calls  │  │  - MyHora Thai Holidays API  │
└──────────────────────────────┘  └──────────────────────────────┘
```

---

## 📁 โครงสร้างโปรเจกต์ (Project Structure)

```text
MeowSprint/
├── api/                          # API Proxy & Serverless Functions
│   ├── _handler.js               # Core Business Logic, Multi-Team & Azure DevOps REST client
│   ├── config.js                 # Endpoint: ตรวจสอบ Config
│   ├── iterations.js             # Endpoint: ข้อมูล Iteration/Sprint และ Area Paths
│   ├── pull-requests.js          # Endpoint: ข้อมูล PRs, Reviewers & CI Pipeline status
│   ├── sprint-items.js           # Endpoint: ดึง Work Items, Capacity & วันหยุด
│   ├── teams.js                  # Endpoint: รายชื่อ Teams ในโปรเจกต์
│   └── [...all].js               # Catch-all Route สำหรับ Serverless
├── src/
│   ├── components/               # React Components
│   │   ├── LoginView.jsx             # หน้าเข้าใช้งาน (CSV Upload หลัก + ซ่อนฟอร์ม Read-Only PAT)
│   │   ├── TeamScheduleView.jsx      # ตารางเวลาทีม, เลือกวันหยุด, หักชม.วันผ่านไป/งานเสร็จแล้ว
│   │   ├── MemberProfileModal.jsx    # หน้าโปรไฟล์สรุปภาระงานและบันทึกชั่วโมงรายวันของแต่ละคน
│   │   ├── PullRequestsView.jsx      # ติดตาม PRs, สถานะ Draft และ Pipeline Checks
│   │   ├── SprintCompareView.jsx     # เปรียบเทียบผลงานระหว่าง 2 Sprints
│   │   ├── SprintReportView.jsx      # สรุปรายงาน Sprint พร้อมปุ่ม Copy & Print
│   │   ├── AIChatBot.jsx             # ผู้ช่วย AI (Gemini / Claude / OpenAI / Custom) + Consent Gate
│   │   └── SlidingTabs.jsx           # แถบ Navigation แท็บแอนิเมชัน
│   ├── img/                      # โลโก้ MeowSprint
│   ├── utils/
│   │   ├── auth.js                   # จัดการ Session ทั้งโหมด CSV และโหมด Azure DevOps PAT
│   │   ├── csvParser.js              # ตัวแปลงไฟล์ CSV จาก Azure Boards / MeowSprint
│   │   └── workItemHelpers.js        # ฟังก์ชันกลางสำหรับสถานะการ์ด, สี UX, และการตรวจสอบข้อมูล
│   ├── App.jsx                   # คอมโพเนนต์หลัก (Overview, Donut Charts, PBIs, Workload Bar Chart)
│   ├── index.css                 # Custom Tailwind Styles & Theme Variables
│   └── main.jsx                  # React Entry Point
├── DESIGN.md                     # เอกสารข้อกำหนดระบบดีไซน์ (Design System Specification)
├── vercel.json                   # Serverless Rewrites Configuration
├── tailwind.config.js            # การตั้งค่าโทนสีและฟอนต์
├── vite.config.js                # การตั้งค่า Vite และ API Middleware Plugin
└── package.json                  # Dependencies และ Scripts
```

---

## 🚀 การติดตั้งและเริ่มต้นใช้งาน (Getting Started)

### ความต้องการขั้นต่ำ (Prerequisites)
- [Node.js](https://nodejs.org/) เวอร์ชัน 18.0.0 ขึ้นไป

### 1. Clone และติดตั้ง Dependencies

```bash
git clone https://github.com/your-username/MeowSprint.git
cd MeowSprint
npm install
```

### 2. สั่งรันโปรเจกต์ (Development Mode)

```bash
npm run dev
```

เปิดเบราว์เซอร์ไปที่ **`http://localhost:5173`**

### 3. Build สำหรับ Production

```bash
npm run build
npm run preview
```

---

## 🔐 การเข้าใช้งาน (CSV Upload & Read-Only Token)

### วิธีที่ 1: อัปโหลดไฟล์ CSV (แนะนำ — ปลอดภัยสูงสุด)
1. Export รายการ Work Items จาก **Azure Boards ➜ Queries** เป็นไฟล์ `.csv` (หรือใช้ไฟล์ CSV ที่ Export จาก MeowSprint)
2. ลากและวางไฟล์ลงในหน้าแรกของ MeowSprint เพื่อดูสรุปผลได้ทันที ข้อมูลทั้งหมดประมวลผลอยู่ในเบราว์เซอร์ของคุณเท่านั้น

### วิธีที่ 2: เชื่อมต่อผ่าน Azure DevOps PAT (Read-Only)
หากต้องการซิงก์ข้อมูลสดและดูสถานะ Pull Requests:
1. คลิกปุ่ม **"เชื่อมต่อผ่าน Azure DevOps Token (ขั้นสูง — เฉพาะสิทธิ์ Read เท่านั้น)"** ในหน้าเข้าสู่ระบบ
2. สร้าง Personal Access Token (PAT) บน Azure DevOps โดยเปิดสิทธิ์เฉพาะ **Read-Only** เท่านั้น:
   - **Work Items**: `Read`
   - **Code**: `Read`
   - **Build**: `Read`
   - **Project and Team**: `Read`

---

## 🤖 การใช้งาน AI Sprint Assistant

1. คลิกปุ่ม **`AI Chat`** ที่มุมขวาล่างของหน้าจอ
2. อ่านข้อตกลงความเป็นส่วนตัว (ข้อมูลทั้งหมดทำงานแบบ Local ไม่มีการบันทึกลง Database และจะส่งไปประมวลผลบน Platform ที่คุณเลือกเท่านั้น) แล้วกด **"ยืนยันและเริ่มใช้งาน"**
3. เลือกผู้ให้บริการ AI ที่ต้องการ:
   - **Google Gemini API** (เช่น `gemini-2.0-flash`)
   - **Anthropic Claude API** (เช่น `claude-3-5-sonnet-latest`)
   - **OpenAI API** (เช่น `gpt-4o-mini`, `gpt-4o`)
   - **Custom / เจ้าเล็กๆ** (มีปุ่มตั้งค่าด่วนสำหรับ **OpenRouter**, **Groq**, **DeepSeek**, **Mistral**, และ **Ollama Local** หรือกรอก Endpoint URL และ Model ID เองได้)

---

## ☁️ การ Deploy

โปรเจกต์นี้รองรับการ Deploy แบบ Static + Serverless Function ได้ทันที:

```bash
vercel
```

หรือเชื่อมต่อผ่าน GitHub Repository โดยเลือก Framework Preset เป็น **Vite**

---

## 🛠️ Tech Stack

- **Framework & Core**: [React 18](https://react.dev/), [Vite 5](https://vitejs.dev/)
- **Styling**: [Tailwind CSS 3](https://tailwindcss.com/) (อ้างอิงตามข้อกำหนดใน [`DESIGN.md`](./DESIGN.md))
- **Icons**: [Lucide React](https://lucide.dev/)
- **APIs**: Azure DevOps REST API (v7.1), MyHora Public Holiday API, Direct Browser AI SDK/Fetch (Gemini, Claude, OpenAI-Compatible)

---

## 📄 License

โปรเจกต์นี้เผยแพร่ภายใต้สัญญาอนุญาต [MIT License](./LICENSE)
