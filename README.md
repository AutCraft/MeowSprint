# MeowSprint 🐱✨

<div align="center">
  <img src="./src/img/Logo.png" alt="MeowSprint Logo" width="160" />
  <br />
  <h3>Modern, Fast & Elegant Azure DevOps Sprint Management Dashboard</h3>
  <p>แดชบอร์ดบริหารจัดการ Sprint และติดตามสถานะงานบน Azure DevOps สไตล์ Vercel Design System<br/>ใช้งานง่าย สวยงาม วิเคราะห์รอบ Sprint, ตารางงานทีม, Workload และ Pull Requests ได้ในที่เดียว</p>

  <p>
    <img src="https://img.shields.io/badge/React-18.3.1-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React" />
    <img src="https://img.shields.io/badge/Vite-5.4.10-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-3.4.14-06B6D4?style=flat-square&logo=tailwind-css&logoColor=white" alt="Tailwind CSS" />
    <img src="https://img.shields.io/badge/Azure_DevOps-API_v7.1-0078D7?style=flat-square&logo=azure-devops&logoColor=white" alt="Azure DevOps" />
    <img src="https://img.shields.io/badge/Deployment-Vercel_Ready-000000?style=flat-square&logo=vercel&logoColor=white" alt="Vercel" />
    <img src="https://img.shields.io/badge/License-MIT-green?style=flat-square" alt="License" />
  </p>
</div>

---

## 📖 สารบัญ (Table of Contents)

- [จุดเด่นและฟีเจอร์หลัก (Key Features)](#-จุดเด่นและฟีเจอร์หลัก-key-features)
- [ภาพรวมสถาปัตยกรรม (Architecture)](#-ภาพรวมสถาปัตยกรรม-architecture)
- [โครงสร้างโปรเจกต์ (Project Structure)](#-โครงสร้างโปรเจกต์-project-structure)
- [การติดตั้งและเริ่มต้นใช้งาน (Getting Started)](#-การติดตั้งและเริ่มต้นใช้งาน-getting-started)
- [การตั้งค่า Azure DevOps PAT (Authentication)](#-การตั้งค่า-azure-devops-pat)
- [การ Deploy บน Vercel](#-การ-deploy-บน-vercel)
- [Tech Stack](#-tech-stack)

---

## 🌟 จุดเด่นและฟีเจอร์หลัก (Key Features)

MeowSprint ออกแบบมาเพื่อแก้ปัญหาความซับซ้อนและการแสดงผลที่ดูยากของเครื่องมือทั่วไป ด้วย UI ที่คลีน เรียบง่าย ตอบสนองเร็ว และตอบโจทย์การทำงานแบบ Agile/Scrum อย่างแท้จริง:

### 1. 📊 Executive Overview & Sprint Health
- สรุปตัวชี้วัดสำคัญของ Sprint แบบเรียลไทม์: การ์ดทั้งหมด, งานที่เสร็จแล้ว (Done), กำลังทำ (Active), และรอดำเนินการ (To Do)
- คำนวณ Story Points / Planned Effort เทียบกับ Actual Effort และ Remaining Work
- คำนวณเปอร์เซ็นต์ความคืบหน้า (Completion Rate) พร้อมประเมินสุขภาพของ Sprint (On Track / At Risk)

### 2. 📅 Team Schedule & Interactive Timeline (Gantt Chart)
- แสดงไทม์ไลน์การทำงานของสมาชิกในทีมแบบแยกรายบุคคล (Per-assignee schedule)
- รองรับ Custom Start Date และ Finish / Due Date บน Azure DevOps
- **ระบบปฏิทินวันหยุดอัตโนมัติ**: ดึงข้อมูลวันหยุดราชการไทยและวันตรุษจีนจาก MyHora อัตโนมัติ ผสานกับ Team Days Off บน Azure DevOps
- แจ้งเตือนงานที่มีแนวโน้มล่าช้า (Delay Badge) และงานที่ชนช่วงวันหยุด

### 3. 🔀 Pull Requests Tracker
- ตรวจสอบ Pull Requests ทั้งหมดในโปรเจกต์ พร้อมตัวกรองเฉพาะสมาชิกในทีม
- แสดงสถานะการ Review (Approved, Waiting, Rejected, Conflicts)
- ตรวจสอบสถานะ CI/CD Build Policies และ Pipeline Evaluation ได้แบบเรียลไทม์
- เชื่อมโยง Pull Request เข้ากับ Work Items ที่เกี่ยวข้อง

### 4. ⚖️ Sprint Compare (เปรียบเทียบรอบ Sprint)
- เปรียบเทียบข้อมูลระหว่าง 2 Sprints (เช่น Sprint ปัจจุบัน vs Sprint ก่อนหน้า) ได้ในหน้าเดียว
- เปรียบเทียบ Velocity, ความเร็วในการส่งมอบงาน, และปริมาณงานที่สำเร็จ
- สรุปความเปลี่ยนแปลงของขอบเขตงาน (Scope Creep & Spilled Items)

### 5. 🌳 Hierarchy & Work Item Tree View
- แสดงลำดับชั้นความสัมพันธ์ของงานตั้งแต่ระดับ **Epic ➜ Feature ➜ PBI / User Story ➜ Task / Bug**
- สรุปความคืบหน้าราย Parent Item พร้อมปุ่ม Expand/Collapse ทั้งหมดในคลิกเดียว

### 6. 👥 Workload & Capacity Balancing
- วิเคราะห์ความจุและภาระงานของสมาชิกแต่ละคน (Assigned Effort vs Team Member Capacity)
- ระบุสมาชิกที่กำลัง Overload หรืองานกระจายตัวไม่สมดุลได้อย่างรวดเร็ว

### 7. 📋 Comprehensive Work Item Table
- ตารางรวม Work Items ทุกรายการ พร้อมระบบค้นหาแบบ Full-text ค้นหาได้ทั้ง ID, ชื่องาน, และ Assignee
- ตัวกรองแยกตามประเภทงาน (PBI, Bug, Task, Feature) และสถานะ (State)
- ลิงก์ตรงเปิดไปยังหน้ารายการงานบน Azure DevOps ทันที

### 8. 📄 Sprint Report & Ready-to-Share Summary
- สร้างรายงานสรุปผลงานประจำ Sprint พร้อมนำไปทำ Retrospective หรือนำเสนอผู้บริหาร
- ปุ่ม **One-Click Copy Markdown / Text** จัดฟอร์แมตสวยงามพร้อมส่งลง Slack, Microsoft Teams หรือ Email
- รองรับโหมด Print / Export สำหรับจัดทำเอกสาร

### 9. 🎨 Vercel-Inspired Design Language
- ดีไซน์คลีน ทันสมัย ใช้โทนสีและการจัดวางที่สบายตา สไตล์ Vercel
- รองรับ **Light Mode** และ **Dark Mode** แบบไร้รอยต่อ บันทึกธีมลงเครื่องอัตโนมัติ
- Sliding animated tabs และ responsive layout ใช้งานได้ทั้งบน Desktop และ Tablet

---

## 🏗️ ภาพรวมสถาปัตยกรรม (Architecture)

MeowSprint ถูกออกแบบให้ใช้งานได้อย่างง่ายดายทั้งแบบ Local Development และ Production บน Serverless:

```
┌────────────────────────────────────────────────────────┐
│                   MeowSprint Frontend                  │
│       React 18 + Vite + Tailwind CSS + Lucide Icons     │
└───────────────────────────┬────────────────────────────┘
                            │
               HTTP Requests to /api/*
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│               Unified API Proxy Handler                │
│  Local: Vite Custom Middleware Plugin (vite.config.js) │
│  Production: Vercel Serverless Function (api/*)        │
└───────────────┬────────────────────────┬───────────────┘
                │                        │
                ▼                        ▼
┌──────────────────────────────┐  ┌──────────────────────┐
│       Azure DevOps API       │  │      MyHora API      │
│  - WIQL / Work Items (200/c) │  │  - วันหยุดราชการไทย  │
│  - Iterations & Capacity     │  │  - เทศกาลตรุษจีน     │
│  - Git Pull Requests & Build │  │                      │
└──────────────────────────────┘  └──────────────────────┘
```

> **หมายเหตุ:** ไม่ต้องเปิดรัน Backend Server แยกต่างหาก และไม่ต้องตั้งค่าไฟล์ Environment Variables ในการรันแบบ Local ตัว Vite Plugin จะรัน `api/_handler.js` ให้โดยอัตโนมัติ และเมื่อ Deploy ขึ้น Vercel ตัว Handler จะทำงานเป็น Serverless Function โดยไม่มีปัญหาเรื่อง CORS

---

## 📁 โครงสร้างโปรเจกต์ (Project Structure)

```text
MeowSprint/
├── api/                       # API Proxy & Serverless Functions
│   ├── _handler.js            # Core Business Logic & Azure DevOps REST client
│   ├── config.js              # Endpoint: ตรวจสอบ Config
│   ├── iterations.js          # Endpoint: ข้อมูล Iteration/Sprint และ Area Paths
│   ├── pull-requests.js       # Endpoint: ข้อมูล PRs, Reviewers & CI Pipeline status
│   ├── sprint-items.js        # Endpoint: ดึง Work Items, Capacity & วันหยุด
│   ├── teams.js               # Endpoint: รายชื่อ Teams ในโปรเจกต์
│   └── [...all].js            # Catch-all Route สำหรับ Serverless
├── src/
│   ├── components/            # React Components หลัก
│   │   ├── LoginView.jsx          # หน้าล็อกอิน กรอก Organization, Project, PAT
│   │   ├── TeamScheduleView.jsx   # ปฏิทินไทม์ไลน์รายบุคคล, วันหยุด, Delay Badges
│   │   ├── PullRequestsView.jsx   # แดชบอร์ดติดตาม PRs และสถานะ Policy Checks
│   │   ├── SprintCompareView.jsx  # มุมมองเปรียบเทียบระหว่าง 2 Sprints
│   │   ├── SprintReportView.jsx   # สรุปรายงาน Sprint พร้อมปุ่ม Copy สำหรับส่งสรุป
│   │   └── SlidingTabs.jsx        # แถบ Navigation แท็บแอนิเมชันสไตล์ Vercel
│   ├── icon/                  # ไอคอน Dark / Light Mode Switch
│   ├── img/                   # โลโก้ MeowSprint และรูปภาพประกอบ
│   ├── utils/
│   │   └── auth.js            # การจัดการ Session, Headers, LocalStorage และ Clipboard
│   ├── App.jsx                # Component หลัก รวม State, Overview, PBIs, Workload
│   ├── index.css              # Custom Tailwind Styles, Theme Variables, Keyframes
│   └── main.jsx               # React Entry Point
├── vercel.json                # Vercel Configuration & Rewrites
├── tailwind.config.js         # การตั้งค่าโทนสี Vercel Palette และฟอนต์
├── vite.config.js             # การตั้งค่า Vite และ Azure DevOps Middleware Plugin
└── package.json               # Dependencies และ Scripts
```

---

## 🚀 การติดตั้งและเริ่มต้นใช้งาน (Getting Started)

### ความต้องการขั้นต่ำ (Prerequisites)
- [Node.js](https://nodejs.org/) เวอร์ชั่น 18.0.0 หรือใหม่กว่า
- บัญชี [Azure DevOps](https://dev.azure.com/) พร้อมสิทธิ์เข้าถึงโปรเจกต์และ Personal Access Token (PAT)

### 1. Clone และติดตั้ง Dependencies

```bash
# Clone โปรเจกต์
git clone https://github.com/your-username/MeowSprint.git

# เข้าสู่โฟลเดอร์โปรเจกต์
cd MeowSprint

# ติดตั้งแพ็กเกจ
npm install
```

### 2. สั่งรันโปรเจกต์ (Development Mode)

```bash
npm run dev
```

เปิดบราวเซอร์ไปที่: **`http://localhost:5173`**

### 3. เข้าสู่ระบบผ่านหน้าเว็บ (Web Login)

เมื่อเปิดหน้าเว็บขึ้นมา สามารถกรอกข้อมูลเพื่อเชื่อมต่อกับ Azure DevOps ได้ทันที:
- **Organization**: ชื่อองค์กรบน Azure DevOps
- **Project**: ชื่อโปรเจกต์
- **Personal Access Token (PAT)**: Token สำหรับยืนยันตัวตน

> 💡 **ไม่ต้องตั้งค่า Environment Variables**: ข้อมูลทั้งหมดสามารถระบุผ่านหน้าเว็บได้โดยตรง พร้อมระบบ **"Remember Me"** บันทึกการเข้าสู่ระบบไว้ใน LocalStorage บนเครื่องของคุณอย่างปลอดภัย

### 4. Build สำหรับ Production

```bash
# ทดสอบ Build ไฟล์ static
npm run build

# พรีวิวผลลัพธ์ Production Build
npm run preview
```

---

## 🔑 การตั้งค่า Azure DevOps PAT

ในการเชื่อมต่อกับ Azure DevOps แนะนำให้สร้าง **Personal Access Token (PAT)** ดังนี้:

1. ล็อกอินเข้าสู่ [Azure DevOps](https://dev.azure.com/)
2. คลิกที่รูปโปรไฟล์มุมขวาบน ➜ เลือก **User settings** ➜ **Personal access tokens**
3. คลิก **+ New Token**
4. ตั้งชื่อ Token เช่น `MeowSprint-Dashboard`
5. กำหนดสิทธิ์ (**Scopes**) ขั้นต่ำที่จำเป็น:
   - **Work Items**: `Read`
   - **Project and Team**: `Read`
   - **Code**: `Read` (จำเป็นสำหรับเมนู Pull Requests)
6. คลิก **Create** และคัดลอก Token มาใส่ในหน้า Login ของ MeowSprint ได้ทันที

> 💡 **ฟีเจอร์ Smart URL Paste**: ในช่องกรอก Organization หากคุณวาง URL โปรเจกต์เต็ม เช่น `https://dev.azure.com/my-org/my-project` ตัวระบบจะแยกชื่อ Org และ Project ให้โดยอัตโนมัติ!

---

## ☁️ การ Deploy บน Vercel

โปรเจกต์นี้ได้รับการตั้งค่าพร้อม Deploy บน [Vercel](https://vercel.com/) ได้ทันทีด้วยไฟล์ `vercel.json` โดยไม่ต้องตั้งค่า Environment Variables ใดๆ เพิ่มเติม:

### วิธีที่ 1: Deploy ผ่าน Vercel CLI
```bash
# ติดตั้ง Vercel CLI (หากยังไม่มี)
npm i -g vercel

# สั่ง Deploy
vercel
```

### วิธีที่ 2: Deploy ผ่าน GitHub / GitLab
1. Push โปรเจกต์นี้ขึ้น GitHub Repo ของคุณ
2. ไปที่ [Vercel Dashboard](https://vercel.com/dashboard) ➜ คลิก **Add New...** ➜ **Project**
3. เลือก Import จาก Repository ของคุณ
4. กำหนด Framework Preset เป็น **Vite**
5. กด **Deploy** 🚀 ได้ทันที

---

## 🛠️ Tech Stack

- **Framework & Core**: [React 18](https://react.dev/), [Vite 5](https://vitejs.dev/)
- **Styling**: [Tailwind CSS 3](https://tailwindcss.com/), [PostCSS](https://postcss.org/), [Autoprefixer](https://github.com/postcss/autoprefixer)
- **Icons**: [Lucide React](https://lucide.dev/)
- **Typography**: [Geist Sans](https://vercel.com/font), Inter, JetBrains Mono
- **APIs**: Azure DevOps REST API (v7.1), MyHora Public Holiday iCal/JSON API

---

## 📄 License

โปรเจกต์นี้เผยแพร่ภายใต้สัญญาอนุญาต [MIT License](./LICENSE)
