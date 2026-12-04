# MeowSprint

<div align="center">
  <img src="./src/img/Banner.png" alt="MeowSprint Banner" width="100%" />
  <br /><br />
  <img src="./src/img/Logo.png" alt="MeowSprint Logo" width="140" />
  <br />
  <h3>Modern, Fast &amp; Privacy-First Azure DevOps Sprint Analytics Dashboard</h3>
  <p>
    Track sprint progress, team schedules, workload vs. capacity, Pull Requests, SonarCloud code quality,
    AI-assisted PBI/task planning (Card Studio), and executive sprint reports — all in one clean workspace.
  </p>

  <p>
    <img src="https://img.shields.io/badge/Version-Beta_1.3-blue?style=flat-square" alt="Beta 1.3" />
    <img src="https://img.shields.io/badge/Languages-EN_%7C_TH_%7C_ZH_%7C_JA_%7C_FR-171717?style=flat-square" alt="5 Languages" />
    <img src="https://img.shields.io/badge/React-18.3.1-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React" />
    <img src="https://img.shields.io/badge/Vite-5.4-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?style=flat-square&logo=tailwind-css&logoColor=white" alt="Tailwind CSS" />
    <img src="https://img.shields.io/badge/Azure_DevOps-REST_v7.1_%26_CSV-0078D7?style=flat-square&logo=azure-devops&logoColor=white" alt="Azure DevOps" />
    <img src="https://img.shields.io/badge/AI-Gemini_%7C_Claude_%7C_OpenAI_%7C_Custom-7928CA?style=flat-square" alt="AI Ready" />
    <img src="https://img.shields.io/badge/License-MIT-green?style=flat-square" alt="License" />
  </p>
</div>

---

## Table of Contents

- [What's New in Beta 1.3](#whats-new-in-beta-13)
- [Key Features](#key-features)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Configuration (.env)](#environment-configuration-env)
- [Login Modes (Access Code, CSV & Read-Only PAT)](#login-modes-access-code-csv--read-only-pat)
- [AI Sprint Assistant & Card Studio](#ai-sprint-assistant--card-studio)
- [Deploy on Vercel](#deploy-on-vercel)
- [Tech Stack](#tech-stack)
- [License](#license)

---

## What's New in Beta 1.3

- **5-Language Internationalization (i18n):** Full localization across the entire UI, date/calendar formatting, and AI prompts in **English (default)**, **Thai (ไทย)**, **Simplified Chinese (中文)**, **Japanese (日本語)**, and **French (Français)** — with a circular SVG flag switcher in **Settings / Holidays** and on the **Login** screen.
- **Card Studio (AI Sprint & PBI Planner):** Turn FigJam/Figma exports (Hybrid PDF with `pdfjs-dist` + AI vision, PNG/JPG, CSV, or raw notes) + Azure DevOps Wiki & Git Repo Compact Project Maps into calibrated PBIs and role-specific sub-tasks, automatically verified against real repository files and exportable as official Azure Boards Parent-Child CSV.
- **SonarCloud / SonarQube Integration:** Dedicated Code Quality tab (Access Code sessions) featuring Quality Gate status, **Overall Code** vs **New Code** toggle, Bugs / Vulnerabilities / Code Smells, Coverage, Security Hotspots, and **Duplications** breakdown.
- **Unified Report Hub:** **Sprint Report** and **Sprint Compare** grouped cleanly under the Report tab with interactive Burndown Chart/Table toggle and print/PDF layouts.
- **Single-Function Vercel Serverless API:** Consolidated all `/api/*` endpoints into one Vercel Serverless Function (`api/index.js` + `vercel.json` rewrites) — fully compatible with **Vercel Hobby (Free) Plan** limits.
- **Adaptive Glassmorphic Navigation:** Responsive top navigation bar with smooth translucent scroll compaction on secondary tab bars and animated Dark Mode transitions.

---

## Key Features

### 1. Flexible & Read-Only Access Modes
- **Access Code Mode (Team Sharing):** Team members enter a shared Access Code without exposing your Personal Access Token (PAT). Supports plaintext (`MEOW_ACCESS_CODE`) or SHA-256 hash (`MEOW_ACCESS_CODE_HASH`), toggleable via `ENABLE_ACCESS_CODE=true|false`.
- **CSV Offline Mode (100% Local):** Drag and drop Azure Boards Query `.csv` exports to analyze sprints locally in your browser with zero network requests.
- **Read-Only Azure DevOps PAT:** Connect directly using REST API v7.1 with a strictly Read-Only PAT.
- **Multi-Team Aggregation:** Select multiple teams simultaneously to inspect combined cards, capacity, and Pull Requests.

### 2. Multi-Language Support (EN / TH / ZH / JA / FR)
- Defaults to **English (`en`)** and persists the user's preferred language in `localStorage` (`meowsprint_lang_v1`), preserved cleanly across logout.
- Switch anytime via circular flag pills in **Settings & Holiday Calendar** or the **Login** header.
- Automatically adapts dates, calendar headers, weekdays, and AI chat / Card Studio response language.

### 3. Executive Overview & Incomplete Data Tracker
- Live sprint KPIs: Total Cards, Done, In Progress, Code Review / QA Review, and To Do, rendered with 60 FPS animated counters and Donut charts.
- Auto-refresh when returning to an idle tab (> 3 minutes) or recovering from a network error.
- One-click filter for incomplete **Task** and **Bug** items missing an Assignee (`Unassigned`) or Planned Effort (`0h`).

### 4. Team Schedule, Continuous Timeline & Hybrid Holiday Import
- Continuous hairline vertical day grid behind task bars with real remaining-capacity math (excluding elapsed days and completed tasks; exempting Test cards from overdue alerts).
- **Custom Holidays & Daily Capacity Modal:** Click any calendar date to toggle team holidays or import schedules via `.ics`, `.json`, or AI-assisted extraction from `.csv`, `.txt`, `.md`, images (`.png`, `.jpg`, `.webp`), and `.pdf` files.

### 5. PBIs Hierarchy, Smart Test Grouping & QA Review
- Parent-child **PBI / User Story → Task / Bug / Test** hierarchy ordered by Sprint Backlog priority, with instant Card Detail Modal inspection.
- Automatic Test card grouping under `Execute Test` / `Dev-Test` / `QA-Test` tasks (including `[FE]` / `[BE]` / `[Mobile]` prefix matching) and dedicated **QA Review** tracking.

### 6. Pull Requests, Pipelines & SonarCloud Quality
- Track Active and Completed Pull Requests, Draft PR/card badges, reviewer votes, linked work items, and CI/CD build policy evaluations.
- **SonarQube / SonarCloud Tab** *(Access Code mode)*: Inspect Quality Gates, Reliability/Security/Maintainability ratings, Coverage, Open Issues, Security Hotspots, and Duplications across projects and branches.

### 7. Card Studio (AI PBI & Sub-task Planner)
- *(Available in Access Code mode after accepting AI privacy consent)*
- **Step 1 — Context Input:** Upload FigJam PDF/Image/CSV exports (Hybrid local PDF text extraction + AI vision) or paste requirement notes, optionally attach Azure DevOps Wiki pages or a Git Repository Compact Project Map.
- **Step 2 — Clarify & Calibrate:** AI analyzes gaps against your codebase and past sprint velocity (Read-Only calibration), asking focused clarifying questions.
- **Step 3 — Generate, Auto-Verify & Export:** Generates structured PBIs and role-based Sub-tasks (`Mobile`, `Frontend`, `Backend`, `QA`), runs an automatic read-only codebase verification check to prune already-implemented tasks, and exports directly to **Azure Boards CSV** or Markdown.

### 8. AI Sprint Assistant & Zero-Trace Privacy
- Privacy-gated AI chat with deep sprint context (work item descriptions, acceptance criteria, active PRs, hierarchy, blockers) and clickable `#ID` card references.
- Supports **Gemini**, **Claude**, **OpenAI**, and any **OpenAI-compatible endpoint** (OpenRouter, Groq, DeepSeek, Mistral, Ollama, or custom gateways).
- **Zero-Trace Cleanup:** Clicking **Clear Data** wipes credentials, sessions, and API keys from browser storage (preserving only your UI language preference).

---

## Architecture

```text
┌────────────────────────────────────────────────────────────────┐
│                       MeowSprint Frontend                      │
│   React 18 + Vite + Tailwind CSS + 5-Language i18n + pdfjs     │
└──────────────┬─────────────────────────────────┬───────────────┘
               │                                 │
      Mode 1: CSV Upload (Local)         Mode 2: HTTP Requests (/api/*)
               │                                 │
               ▼                                 ▼
┌──────────────────────────────┐  ┌──────────────────────────────┐
│   Browser Local Processing   │  │   Single Serverless Router   │
│  - CSV Parser & Normalizer   │  │     api/index.js → _handler  │
│  - Local PDF Text Extractor  │  │  - Azure DevOps REST v7.1    │
│  - LocalStorage Session      │  │  - Access Code Auth (SHA256) │
│  - Direct AI Provider Calls  │  │  - SonarCloud Read-Only API  │
│  - Zero-Trace Data Wipe      │  │  - Azure Wiki & Git Repo Map │
└──────────────────────────────┘  └──────────────────────────────┘
```

---

## Project Structure

```text
MeowSprint/
├── api/
│   ├── index.js                      # Single Vercel Serverless Function entry point
│   └── _handler.js                   # Core router: Azure DevOps, Auth, SonarCloud, Wiki, Repo Map, Figma, AI Proxy
├── src/
│   ├── i18n/
│   │   ├── index.jsx                 # LanguageProvider, useI18n(), locale & AI language helpers
│   │   └── locales/                  # Full translations: en.js, th.js, zh.js, ja.js, fr.js
│   ├── components/
│   │   ├── LoginView.jsx             # Access Code, CSV Offline, and Read-Only PAT login + flag switcher
│   │   ├── TeamScheduleView.jsx      # Team timeline matrix & PBI schedule
│   │   ├── PullRequestsView.jsx      # Active/Completed PRs, reviewers & CI pipelines
│   │   ├── SonarQubeView.jsx         # SonarCloud Quality Gate, Issues, Hotspots & Duplications
│   │   ├── CardStudioView.jsx        # AI FigJam/PDF -> Azure Boards PBI & Sub-task Studio
│   │   ├── SprintReportView.jsx      # Executive Sprint Report, Burndown & PDF/Print view
│   │   ├── SprintCompareView.jsx     # Side-by-side 2-Sprint velocity comparison
│   │   ├── AIChatBot.jsx             # Privacy-first AI Sprint Assistant with tool calling
│   │   ├── ConfigModal.jsx           # Language switcher (circular flags), daily capacity & holiday calendar
│   │   ├── CardDetailModal.jsx       # Work item details (Description, AC, Test Steps)
│   │   ├── MemberProfileModal.jsx    # Individual workload & daily log summary
│   │   ├── LanguageFlag.jsx          # Pure SVG circular country flags (EN, TH, ZH, JA, FR)
│   │   ├── SlidingTabs.jsx           # Animated sliding pill tab bar
│   │   ├── CustomDropdown.jsx        # Searchable single/multi-select dropdown
│   │   ├── AnimatedCounter.jsx       # 60 FPS numeric counter animation
│   │   ├── SeasonalEffect.jsx        # Subtle seasonal canvas animation
│   │   └── TabSkeletonLoader.jsx     # Smooth tab transition skeleton
│   ├── utils/
│   │   ├── auth.js                   # Session management & API fetch helper
│   │   ├── csvParser.js              # Local Azure Boards CSV parser
│   │   ├── workItemHelpers.js        # Normalization, test grouping & status helpers
│   │   ├── cardPlannerPrompts.js     # Multilingual Card Studio prompts, parsers & CSV exporter
│   │   └── figJamFileImporter.js     # Hybrid PDF (pdfjs-dist) + image/CSV FigJam extractor
│   ├── App.jsx                       # Main shell, Overview, PBIs, Workload, All Cards & Report Hub
│   ├── index.css                     # Design tokens, Dark Mode & animations
│   └── main.jsx                      # React root wrapped with LanguageProvider
├── .env.example                      # Environment variables template
├── vercel.json                       # Single-function API rewrite + 60s maxDuration
├── vite.config.js                    # Vite config & local /api/* dev middleware
└── package.json                      # Dependencies & scripts (v1.3.0-beta.1)
```

---

## Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) 18.0.0 or higher

### 1. Clone & Install

```bash
git clone https://github.com/AutCraft/MeowSprint.git
cd MeowSprint
npm install
```

### 2. Configure `.env` (Optional for API / Access Code Mode)

```bash
cp .env.example .env
```

### 3. Run Locally

```bash
npm run dev
```

Open **`http://localhost:5173`** in your browser.

### 4. Production Build

```bash
npm run build
npm run preview
```

---

## Environment Configuration (`.env`)

All server credentials are strictly optional if you only use CSV Offline Mode or browser-supplied Read-Only PATs. See [`.env.example`](./.env.example) for the complete list:

```env
# Azure DevOps (Server-side Read-Only PAT for Access Code mode)
AZURE_DEVOPS_ORG=
AZURE_DEVOPS_PROJECT=
AZURE_DEVOPS_PAT=

# Access Code Login (hidden by default until ENABLE_ACCESS_CODE=true)
ENABLE_ACCESS_CODE=false
MEOW_ACCESS_CODE=
MEOW_ACCESS_CODE_HASH=

# SonarCloud / SonarQube (Access Code mode only)
SONARCLOUD_URL=https://sonarcloud.io
SONARCLOUD_ORG=
SONARCLOUD_TOKEN=
SONARCLOUD_PROJECTS=

# Optional Figma REST API (Access Code mode only; File content: Read-only scope)
FIGMA_ACCESS_TOKEN=
FIGMA_ALLOWED_FILE_KEYS=

# Default AI Provider (gemini | openai | claude | custom)
AI_PROVIDER=gemini
AI_API_KEY=
AI_MODEL=
AI_ENDPOINT=
```

> **Security Tip:** Always use a **Read-Only** `AZURE_DEVOPS_PAT` (`Work Items: Read`, `Code: Read`, `Build: Read`, and optionally `Wiki: Read` for Card Studio Wiki import). Never commit `.env` to version control.

---

## Login Modes (Access Code, CSV & Read-Only PAT)

1. **Access Code (Recommended for Teams):** Enable `ENABLE_ACCESS_CODE=true` and configure `MEOW_ACCESS_CODE` (or SHA-256 `MEOW_ACCESS_CODE_HASH`) on your server. Unlocks live Azure DevOps data, SonarCloud, and Card Studio without sharing PATs.
2. **CSV Offline Mode (Maximum Privacy):** Export work items from **Azure Boards → Queries** as `.csv` and drop the file onto the Login screen. Everything runs locally in your browser.
3. **Azure DevOps PAT:** Enter your Organization, Project, and a Read-Only Personal Access Token directly in the UI.

---

## AI Sprint Assistant & Card Studio

1. Click **AI Chat** at the bottom-right corner and review/accept the privacy notice.
2. Choose either the server's **Default** provider or configure your own **Gemini**, **Claude**, **OpenAI**, or **Custom OpenAI-compatible** key/endpoint.
3. Once consented in **Access Code** mode, the **Card Studio** tab unlocks in the top navigation bar for end-to-end FigJam/PDF → Azure Boards CSV sprint card generation.

---

## Deploy on Vercel

MeowSprint routes all `/api/*` requests through a **single Serverless Function** (`api/index.js`), making it fast and compatible with the **Vercel Hobby (Free)** plan out of the box:

```bash
vercel
```

Or connect your GitHub repository directly in the Vercel Dashboard:
- **Framework Preset:** `Vite`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:** Copy the keys you need from `.env.example` into Vercel Project Settings.

---

## Tech Stack

- **Frontend:** [React 18](https://react.dev/), [Vite 5](https://vitejs.dev/), [Tailwind CSS 3](https://tailwindcss.com/)
- **Icons & Visuals:** [Lucide React](https://lucide.dev/), custom circular SVG flags, 60 FPS CSS transitions
- **PDF Processing:** [pdfjs-dist](https://mozilla.github.io/pdf.js/) (client-side text extraction for Hybrid PDF Card Studio import)
- **Integrations:** Azure DevOps REST API v7.1, SonarCloud Web API, Figma Nodes API, Multi-Provider AI Proxy

---

## License

This project is licensed under the [MIT License](./LICENSE).
