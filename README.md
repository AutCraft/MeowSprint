# MeowSprint 🐱✨

<div align="center">
  <img src="./src/img/Banner.png" alt="MeowSprint Banner" width="100%" />
  <br /><br />
  <img src="./src/img/Logo.png" alt="MeowSprint Logo" width="140" />
  <br />
  <h3>Modern, Fast & Elegant Azure DevOps Sprint Management Dashboard</h3>
  <p>แดชบอร์ดบริหารจัดการ Sprint และติดตามสถานะงานบน Azure DevOps (รองรับโหมด Access Code, อัปโหลด CSV และเชื่อมต่อ API)<br/>ใช้งานง่าย สวยงาม วิเคราะห์รอบ Sprint, ตารางงานทีม, วันหยุด, Workload รายบุคคล, Pull Requests และ AI Assistant เจาะลึกได้ในที่เดียว</p>

  <p>
    <img src="https://img.shields.io/badge/Version-Beta_1.2-blue?style=flat-square" alt="Beta 1.2" />
    <img src="https://img.shields.io/badge/React-18.3.1-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React" />
    <img src="https://img.shields.io/badge/Vite-5.4.21-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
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
- [การกำหนดค่าสภาพแวดล้อม (.env Configuration)](#-การกำหนดค่าสภาพแวดล้อม-env-configuration)
- [ช่องทางการเข้าใช้งาน (Access Code, CSV & PAT)](#-ช่องทางการเข้าใช้งาน-access-code-csv--pat)
- [การใช้งาน AI Sprint Assistant (Deep Context & Privacy)](#-การใช้งาน-ai-sprint-assistant-deep-context--privacy)
- [การ Deploy](#-การ-deploy)
- [Tech Stack](#-tech-stack)
- [License](#-license)

---

## 🌟 จุดเด่นและฟีเจอร์หลัก (Key Features)

MeowSprint ออกแบบมาเพื่อแก้ปัญหาความซับซ้อนและการแสดงผลที่ดูยากของเครื่องมือทั่วไป ด้วย UI ที่คลีน เรียบง่าย สลับแท็บลื่นไหล และตอบโจทย์การทำงานแบบ Agile/Scrum:

### 1. 🔐 ช่องทางเข้าใช้งานที่ยืดหยุ่น (Access Code, CSV & Read-Only PAT)
- **เข้าใช้งานด้วย Access Code (โหมดทีม):** สมาชิกในทีมใส่เพียง Access Code ประจำทีมก็สามารถเข้าดูข้อมูลโปรเจกต์สดได้ทันที โดยที่หัวหน้าทีมไม่ต้องแชร์ Personal Access Token (PAT) ให้ทุกคน
  - รองรับทั้งรหัสตรง `MEOW_ACCESS_CODE` และแบบเข้ารหัสแฮช SHA-256 `MEOW_ACCESS_CODE_HASH`
  - สามารถเปิดหรือปิดการแสดงช่องใส่ Access Code บนหน้า Login ได้อย่างอิสระผ่านตัวแปร `ENABLE_ACCESS_CODE=true/false` ใน `.env`
- **CSV Offline Mode (ความปลอดภัยระดับสูงสุด):** ลากและวางไฟล์ `.csv` ที่ Export จาก Azure Boards เพื่อวิเคราะห์ข้อมูลแบบ Local 100% โดยไม่ต้องเชื่อมต่อเน็ตเวิร์ก
- **Azure DevOps Token (PAT):** รองรับการเชื่อมต่อผ่าน REST API v7.1 พร้อมระบบซ่อนแบบพับเก็บและเน้นย้ำความปลอดภัยแบบ Read-Only
- **เลือกสรุปรวมหลายทีม (Multi-Team Checkbox):** ติ๊กเลือกดูหลายทีมพร้อมกันเพื่อดูผลสรุปรวมของการ์ดงาน, ความจุทีม (Capacity), และ Pull Requests ได้ทันที

### 2. 📊 Executive Overview, Animated Charts & Auto-Refresh
- สรุปตัวชี้วัดสำคัญของ Sprint: การ์ดทั้งหมด, งานที่เสร็จแล้ว (`Done`), กำลังทำ (`In Progress`), ติดรีวิว (`Code Review` / `QA Review`), และรอดำเนินการ (`To Do`)
- **Animated Rolling Numbers & Smooth Charts:** ตัวเลขสรุป (`AnimatedCounter`), แผนภูมิวงกลม (`DonutChart`), แถบ Progress Bar แนวนอน และแผนภูมิแท่ง Workload แนวตั้ง แสดงผลพร้อมแอนิเมชันลื่นไหล
- **Auto-Refresh เมื่อกลับมาที่แท็บ:** หากเปิดแท็บทิ้งไว้นานเกิน 3 นาทีหรือเกิด Error โหลดข้อมูล เมื่อกลับมาที่แท็บจะโหลดข้อมูลล่าสุดให้อัตโนมัติ
- **การ์ดข้อมูลไม่ครบ (Incomplete Data Tracker):** กรองเฉพาะการ์ด **Task** และ **Bug** ที่ยังไม่ได้ระบุผู้รับผิดชอบ (`Unassigned`) หรือยังไม่ได้กรอกชั่วโมง `Planned Effort` (`0h`) พร้อมปุ่มคลิกไปดูตารางการ์ดเหล่านั้นได้ทันที
- **แผนภูมิวงกลม (Donut / Pie Charts):** แสดงสัดส่วนสถานะงานและประเภทการ์ด (`Task` / `Bug` / `Test` / `PBI`)

### 3. 📅 Team Schedule, Timeline เส้นตารางต่อเนื่อง & Hybrid Holiday Import
- **Timeline Table ดีไซน์ประณีต:** เส้นแบ่งคอลัมน์วันแนวตั้ง (`border-hairline`) วิ่งต่อเนื่องตลอดทั้งแนวตารางอยู่ข้างหลังแถบงาน โดยแถบงานสีจะลอยอยู่ด้านหน้า (`z-10`) เชื่อมต่อกันแบบไร้รอยต่อ
- **ตั้งค่าวันหยุดและชั่วโมงทำงาน (Custom Holidays & Daily Hours Modal):**
  - ดึงวันหยุดราชการไทยอัตโนมัติจาก MyHora API
  - **นำเข้าวันหยุดแบบ Hybrid (Hybrid Holiday Import):** รองรับการอัปโหลดไฟล์ปฏิทินมาตรฐาน (`.ics`, `.json` พร้อมตัวอย่างรูปแบบใน UI) และเมื่อยืนยันใช้งานใน AI Chat แล้ว สามารถอัปโหลดไฟล์ข้อความ (`.csv`, `.txt`, `.md`), **รูปภาพ (`.png`, `.jpg`, `.webp`)**, **PDF (`.pdf`)** หรือวางประกาศวันหยุดทุกภาษาให้ AI แกะพร้อมหน้า Preview ติ๊กเลือกก่อนบันทึก
  - มีหน้าต่างปฏิทินให้คลิกเลือก/ยกเลิกวันหยุดพิเศษของทีมได้เอง พร้อมตั้งค่าชั่วโมงทำงานต่อวัน (Default Hours/Day)
- **คำนวณชั่วโมงคงเหลือตามจริง:**
  - หักชั่วโมงของวันทำงานที่ผ่านไปแล้วออกอัตโนมัติ
  - หักชั่วโมงของงานที่ทำเสร็จแล้ว (`Done`) ออกจากเวลาที่ต้องทำทั้งหมด
- **การ์ด Test ไม่นับว่าช้า:** ยกเว้นการ์ดประเภท **Test** ไม่ให้นับเป็นงานล่าช้า (`Overdue`)

### 4. 🌳 PBIs Hierarchy, Smart Test Grouping & QA Review
- แสดงลำดับชั้นความสัมพันธ์ของงานตั้งแต่ระดับ **PBI / User Story ➜ Task / Bug** โดยเรียงลำดับตาม **Sprint Backlog (`BacklogPriority` / `StackRank`)** และคลิกเปิด **Card Detail Dialog** ได้ทุกแถว
- **จัดกลุ่ม Test Card ใต้ Task เทสต์อัตโนมัติ:** ตรวจจับชื่องานรันเทสต์ (`Execute Test`, `Dev-Test`, `QA-Test`, `SIT-Test`, `UAT-Test`, `Testing`, `ทดสอบ`, `เทสระบบ`) และเสริมการจับคู่ย่อยด้วย Prefix `[...]` ด้านหน้าชื่อการ์ด (เช่น `[FE]`, `[BE]`, `[Android]`, `[iOS]`) เมื่อใน PBI มี ExecuteTest หลายใบ
- **QA Review (ช่วย QA ติดตามงานรอตรวจ):** การ์ด Test ที่อยู่สถานะ `Code Review` จะแสดงป้าย **`QA Review`** โดยอัตโนมัติ พร้อมปุ่ม Filter ด่วน **`รอ QA ตรวจ`** และตัวเลขสรุป `· N รอ QA` บนหัวกลุ่ม ExecuteTest

### 5. 🔍 Card Detail Modal (รองรับมุมมองเฉพาะการ์ด Test)
- คลิกดูรายละเอียดการ์ดงานได้จากทุกหน้าจอ (รวมถึงหน้า PBI Hierarchy)
- **แสดงข้อมูลครบถ้วน:** แสดง **Description (รายละเอียดงาน)** และ **Acceptance Criteria (เงื่อนไขตรวจรับ)** ที่ถอดรหัส HTML Tag ออกให้อ่านง่าย
- **มุมมองเฉพาะการ์ด Test:** ซ่อนส่วน Hours/Effort และ Schedule ที่ไม่จำเป็น แล้วแสดง **Test Result**, **Test Type** และ **Test Steps (Action + Expected)** แทน
- **Avatar & Initials Fallback:** หากไม่มีรูปโปรไฟล์ จะแสดงไอคอนชื่อย่อของสมาชิก
- ปิดหน้าต่างได้ง่ายด้วยปุ่มกากบาทมุมบนขวา, คลิกพื้นที่ด้านนอก หรือกดปุ่ม `Esc`

### 6. 🔀 Pull Requests & Pipelines Tracker
- ติดตาม Pull Requests ทั้งที่กำลังเปิดอยู่ (`Active`) และที่ `Merge แล้ว (Completed)`
- แสดงป้ายแจ้งเตือนทั้ง **PR ที่เป็น `DRAFT`** และ **การ์ดงานที่ยังเป็น `DRAFT`**
- ประเมินสถานะ CI/CD Build Policies และ Pipeline Evaluation อย่างแม่นยำ

### 7. 🤖 AI Sprint Assistant เจาะลึกระดับลึก (Deep Context, PRs & Multimodal)
- **Pop-in Animation:** หน้าต่าง AI Chat เด้งเปิดขึ้นมาจากมุมล่างขวาด้วยแอนิเมชัน Pop Spring นุ่มนวล
- **บริบทข้อมูลเจาะลึก (Deep Workspace Context):**
  - เข้าถึง **Description** และ **Acceptance Criteria** ของการ์ด
  - ทราบข้อมูล **Pull Requests ที่เปิดอยู่** ว่าการ์ด `#ID` ไหนเปิด PR แล้ว PR เกี่ยวกับอะไร อยู่ Repo/Branch ไหน และใครสร้าง (ผ่าน Context + Tool `get_pull_requests`)
  - ทราบโครงสร้างลำดับชั้น (Parent PBI และ Child Tasks)
  - วิเคราะห์เปรียบเทียบข้อมูลย้อนหลังข้าม Sprint ได้อย่างแม่นยำ
  - ข้อมูลชั่วโมงงาน วันเริ่มต้น วันส่งมอบ และสถานะ Overdue
- **Clickable Card References:** เมื่อ AI เอ่ยถึงการ์ด จะทำเป็นลิงก์ `#<id>` สีฟ้า ที่คลิกเพื่อเปิด Modal ดูการ์ดได้ทันที
- **Default System Provider:** รองรับการเชื่อมต่อ AI ค่าเริ่มต้นของเซิร์ฟเวอร์จาก `.env` โดยผู้ใช้ไม่ต้องกรอก API Key เอง
- **รองรับ Multi-Provider:** Gemini, Claude, OpenAI, TokenMe, OpenRouter, Groq, DeepSeek และ Ollama Local

### 8. 🛡️ Zero-Trace Privacy & Data Cleanup
- ข้อมูลทั้งหมดประมวลผลแบบ Local บนเบราว์เซอร์ของผู้ใช้
- **ล้างข้อมูลหมดจด 100%:** เมื่อกดปุ่ม **"ล้างข้อมูล (Clean Data)"** ในหน้า Login หรือกด **"ออกจากระบบ (Logout)"** ระบบจะสั่ง `localStorage.clear()` และ `sessionStorage.clear()` ทั้งหมด ลบข้อมูล Credentials, Session, ทีมที่เลือก และ API Keys โดยไม่มีค่าใดๆ หลงเหลือค้างในเครื่อง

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
│  - LocalStorage Session      │  │  - Access Code Auth (SHA256) │
│  - Direct AI Provider Calls  │  │  - Multi-Team Aggregator     │
│  - Zero-Trace Storage Wipe   │  │  - MyHora Thai Holidays API  │
└──────────────────────────────┘  └──────────────────────────────┘
```

---

## 📁 โครงสร้างโปรเจกต์ (Project Structure)

```text
MeowSprint/
├── api/                          # Backend API & Serverless Handlers
│   ├── _handler.js               # Core Business Logic, Azure DevOps Client, Auth & AI Proxy
│   ├── auth.js                   # Endpoint: ตรวจสอบ Access Code (Plain/SHA-256)
│   ├── config.js                 # Endpoint: คอนฟิกทั่วไป & สถานะการเปิด/ปิด Access Code
│   ├── iterations.js             # Endpoint: ข้อมูล Sprints & Area Paths
│   ├── pull-requests.js          # Endpoint: ข้อมูล Pull Requests & CI Pipelines
│   ├── sprint-items.js           # Endpoint: ดึง Work Items, Capacity & วันหยุด
│   ├── teams.js                  # Endpoint: รายชื่อ Teams
│   └── [...all].js               # Catch-all Route สำหรับ Serverless
├── src/
│   ├── components/               # React Components
│   │   ├── LoginView.jsx             # หน้า Login (Access Code, CSV Upload, Read-Only PAT)
│   │   ├── TeamScheduleView.jsx      # ตารางเวลาทีม, Timeline เส้นต่อเนื่อง, จัดกลุ่ม Dev-Test
│   │   ├── CardDetailModal.jsx       # Modal รายละเอียดการ์ด (Description, AC, Initials, Link)
│   │   ├── ConfigModal.jsx           # Modal จัดการวันหยุดพิเศษและชั่วโมงทำงานรายวัน
│   │   ├── MemberProfileModal.jsx    # หน้าโปรไฟล์สรุปภาระงานและบันทึกเวลาของสมาชิก
│   │   ├── PullRequestsView.jsx      # ติดตาม PRs, Drafts และ CI Checks
│   │   ├── SprintCompareView.jsx     # เปรียบเทียบผลงาน 2 Sprints
│   │   ├── SprintReportView.jsx      # สรุปรายงาน Sprint พร้อมปุ่ม Copy & Print
│   │   ├── AIChatBot.jsx             # ผู้ช่วย AI เจาะลึก (Pop-in, Context ครบ, Token 1024)
│   │   ├── AnimatedCounter.jsx       # แอนิเมชันนับตัวเลขวิ่ง 60 FPS
│   │   ├── CustomDropdown.jsx        # ดรอปดาวน์เลือกตัวเลือกแบบคัสตอม
│   │   ├── TabSkeletonLoader.jsx     # โครงร่างจำลองโหลดหน้าตอนสลับแท็บ
│   │   └── SlidingTabs.jsx           # แถบสลับแท็บ Navbar วิ่งลื่นไหลด้วย CSS Transition
│   ├── img/                      # โลโก้ MeowSprint
│   ├── utils/
│   │   ├── auth.js                   # จัดการ Session และการล้างหน่วยความจำปลอดภัย
│   │   ├── csvParser.js              # แปลงไฟล์ CSV พร้อมดึง Description และ Acceptance Criteria
│   │   └── workItemHelpers.js        # ฟังก์ชันตรวจจับ Test/Dev-Test, สีสถานะ, ล้าง HTML
│   ├── App.jsx                   # คอมโพเนนต์หลัก (Overview, PBIs, Workload, Navbar Decoupler)
│   ├── index.css                 # Custom Tailwind Styles, Pop Animations & Print Rules
│   └── main.jsx                  # React Entry Point
├── .env.example                  # ตัวอย่างการกำหนดค่า Environment Variables
├── package.json                  # Dependencies และ Scripts (v1.2.0-beta.1)
├── tailwind.config.js            # การตั้งค่าธีม โทนสี และฟอนต์
├── vite.config.js                # การตั้งค่า Vite และ Hot-sync .env API Middleware
└── vercel.json                   # การตั้งค่า Deploy Serverless บน Vercel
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

### 2. กำหนดค่าไฟล์ `.env` (ตัวเลือกเสริมสำหรับโหมด API หรือ Access Code)

```bash
cp .env.example .env
```

### 3. รันโปรเจกต์ในโหมด Development

```bash
npm run dev
```

เปิดเบราว์เซอร์ไปที่ **`http://localhost:5173`**

### 4. Build สำหรับ Production

```bash
npm run build
npm run preview
```

---

## ⚙️ การกำหนดค่าสภาพแวดล้อม (.env Configuration)

ตัวอย่างการตั้งค่าในไฟล์ `.env`:

```env
# Azure DevOps Credentials (ใช้สำหรับการดึงข้อมูลสดผ่านเซิร์ฟเวอร์)
AZURE_DEVOPS_ORG=YourOrg
AZURE_DEVOPS_PROJECT=YourProject
AZURE_DEVOPS_PAT=your_azure_personal_access_token

# Access Code สำหรับให้ทีมเข้าใช้งานได้โดยไม่ต้องใส่ PAT
# เปิดหรือปิดการแสดงช่องใส่ Access Code บนหน้า Login (ค่าเริ่มต้นคือ false: จะซ่อนไว้จนกว่าจะตั้งเป็น true)
ENABLE_ACCESS_CODE=false
MEOW_ACCESS_CODE=your_secret_team_code
# หรือระบุเป็น SHA-256 Hash ของรหัสผ่าน
MEOW_ACCESS_CODE_HASH=

# ผู้ช่วย AI ประจำระบบ (Default AI Provider)
AI_PROVIDER=gemini
AI_API_KEY=your_gemini_or_ai_key
AI_MODEL=gemini-2.0-flash
AI_ENDPOINT=
```

---

## 🔐 ช่องทางการเข้าใช้งาน (Access Code, CSV & PAT)

### วิธีที่ 1: เข้าใช้งานด้วย Access Code (สะดวกและปลอดภัยสำหรับทีม)
1. ใส่รหัสผ่านประจำทีมที่หน้าแรก
2. ระบบจะเข้าสู่แดชบอร์ดของโปรเจกต์ทันที โดยที่สมาชิกไม่ต้องถือ Token ส่วนตัว

### วิธีที่ 2: อัปโหลดไฟล์ CSV (Offline Mode — ปลอดภัย 100%)
1. Export รายการ Work Items จาก **Azure Boards ➜ Queries** เป็นไฟล์ `.csv`
2. ลากและวางไฟล์ลงในหน้าแรกของ MeowSprint ข้อมูลทั้งหมดประมวลผลอยู่บนเบราว์เซอร์ของคุณเท่านั้น

### วิธีที่ 3: เชื่อมต่อด้วย Personal Access Token (Read-Only)
1. คลิกแท็บ **Azure PAT**
2. ใส่ Organization, Project และ PAT ที่มีสิทธิ์เฉพาะ **Read-Only**

---

## 🤖 การใช้งาน AI Sprint Assistant (Deep Context & Privacy)

1. คลิกปุ่ม **`AI Chat`** ที่มุมขวาล่างของหน้าจอ หน้าต่างแชตจะเด้งเปิดด้วย **Pop-in Animation**
2. กด **"ยืนยันและเริ่มใช้งาน"** ในหน้าต่างข้อตกลงความเป็นส่วนตัว
3. สามารถเลือกใช้งาน:
   - **Default (ค่าเริ่มต้น):** ใช้โมเดล AI ของระบบที่เซิร์ฟเวอร์ตั้งค่าไว้ใน `.env` ทันทีโดยไม่ต้องใส่ Token
   - **Google Gemini API** (`gemini-2.0-flash`, `gemini-1.5-pro`)
   - **Anthropic Claude API** (`claude-3-5-sonnet-latest`)
   - **OpenAI API** (`gpt-4o-mini`, `gpt-4o`)
   - **Custom / Local:** TokenMe, OpenRouter, Groq, DeepSeek, หรือ Ollama Local
4. เมื่อ AI ตอบถึงการ์ดใด สามารถคลิกที่รหัส `#12345` เพื่อเปิดดูรายละเอียดการ์ดได้ทันที

---

## ☁️ การ Deploy

รองรับการ Deploy ทั้งแบบ Static Frontend และ Serverless Functions บน **Vercel**:

```bash
vercel
```

หรือเชื่อมต่อผ่าน GitHub Repository โดยเลือก Framework Preset เป็น **Vite** และกำหนด Environment Variables ตามที่ระบุใน `.env.example`

---

## 🛠️ Tech Stack

- **Framework & Core**: [React 18](https://react.dev/), [Vite 5](https://vitejs.dev/)
- **Styling**: [Tailwind CSS 3](https://tailwindcss.com/)
- **Icons**: [Lucide React](https://lucide.dev/)
- **APIs**: Azure DevOps REST API (v7.1), MyHora Public Holiday API, Direct/Proxy AI Stream SDK
- **Animation**: CSS Transition / Bezier curves, Animated Counter (60 FPS)

---

## 📄 License

โปรเจกต์นี้เผยแพร่ภายใต้สัญญาอนุญาต [MIT License](./LICENSE)
