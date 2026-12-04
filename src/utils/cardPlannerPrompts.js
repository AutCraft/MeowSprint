/**
 * Card Studio Utilities:
 * - Thai/English Token Estimator
 * - Compact Project Map Default Presets
 * - Team Calibration Snippet from Azure DevOps Read-Only Sprint Items
 * - 2-Step AI Prompts & Resilient JSON Parsers (Step 1: Clarify, Step 2: Generate Cards)
 * - Markdown Formatters & Official Azure Boards Parent-Child CSV Exporter
 */

import { translate, getAiLanguageName, getStoredLang } from '../i18n/index.jsx';

export const TARGET_ROLES = [
  { id: 'Mobile', label: 'Mobile (Android / iOS)', short: 'Mobile', activity: 'Development' },
  { id: 'Frontend', label: 'Frontend (Web)', short: 'FE', activity: 'Development' },
  { id: 'Backend', label: 'Backend (API / DB)', short: 'BE', activity: 'Development' },
  { id: 'QA', label: 'QA / Test', short: 'QA', activity: 'Testing' },
];

export const CHANGE_TYPES = {
  reuse: {
    label: 'REUSE / TOGGLE',
    short: 'REUSE',
    desc: 'Already exists in the project — just toggle a feature flag or reuse',
  },
  modify: {
    label: 'MODIFY',
    short: 'MODIFY',
    desc: 'Existing screen or module — extend or update',
  },
  new: {
    label: 'NEW',
    short: 'NEW',
    desc: 'Does not exist yet — build from scratch',
  },
  verify: {
    label: 'VERIFY',
    short: 'VERIFY',
    desc: 'Uncertain if this exists — check codebase first',
  },
};

export const DEFAULT_PROJECT_MAPS = [
  {
    id: 'mobile-app',
    name: 'Mobile App (Android / iOS)',
    content: `# Mobile App Compact Map
## Modules & Screens
- auth: LoginScreen, PinScreen, BiometricPrompt, SessionManager
- home: HomeDashboardScreen, QuickActionsWidget, BannerCarousel
- profile: ProfileScreen, SettingsScreen, NotificationPrefs
- payment: CheckoutScreen, QrScannerScreen, ReceiptScreen

## Shared Components
- DesignSystem: PrimaryButton, BottomSheetModal, ErrorBanner, EmptyStateView, LoadingSkeleton
- Network: ApiClient (Retrofit/Alamofire), TokenRefreshInterceptor

## Feature Flags / Existing Capabilities
- FF_BIOMETRIC_LOGIN: Toggle fingerprint / face biometric authentication
- FF_PUSH_NOTIFICATION: FCM / APNs notification handler
- AnalyticsTracker: logScreen(), logEvent() ready to use`,
  },
  {
    id: 'web-app',
    name: 'Web App (Frontend)',
    content: `# Web App Compact Map
## Pages & Routes
- /login: LoginPage (SSO / Access Code)
- /dashboard: OverviewPage, KPI Cards, FilterBar
- /orders: OrderListPage, OrderDetailDrawer, ExportCsvButton
- /settings: UserSettingsPage, RoleManagementPage

## Shared Components
- UI Kit: DataTable, CustomDropdown, ModalDialog, SlidingTabs, ToastNotification
- State & API: apiFetch() wrapper, AuthContext, React Query / SWR hooks

## Feature Flags / Existing Capabilities
- FF_EXPORT_CSV: Client-side CSV export utility ready to use
- FF_DARK_MODE: Supports theme tokens (Light / Dark)`,
  },
  {
    id: 'backend-api',
    name: 'Backend API / Services',
    content: `# Backend API Compact Map
## Services & Endpoints
- AuthService: POST /auth/login, POST /auth/refresh, RBAC Middleware
- UserService: GET/PATCH /users/me, GET /users/:id
- OrderService: GET/POST /orders, PATCH /orders/:id/status
- NotificationService: Queue worker sending Email / Push / Webhook

## Infrastructure & Shared
- Database: PostgreSQL + Prisma/Migrations, Redis Cache
- AuditLogMiddleware: Automatically logs data change events
- FileStorage: S3 Signed URL upload helper`,
  },
  {
    id: 'custom',
    name: 'Custom Project Map',
    content: `# Paste your team's project map here (1 line per module / screen / API / feature flag)
## Modules / Screens
- 

## Shared Components / APIs
- 

## Feature Flags
- `,
  },
];

/**
 * Rough token estimator tuned for mixed Thai & English text.
 * Thai characters tokenize more densely (~1.7 chars/token) than Latin (~4 chars/token).
 */
export function estimateTokens(text = '') {
  const s = String(text || '');
  if (!s.trim()) return 0;
  let thaiCount = 0;
  let otherCount = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0x0e00 && code <= 0x0e7f) {
      thaiCount++;
    } else {
      otherCount++;
    }
  }
  return Math.ceil(thaiCount / 1.7 + otherCount / 3.8);
}

/**
 * Builds a compact calibration reference from existing Azure DevOps
 * sprint items (current + previous sprint, Read-Only) so AI mimics
 * the team's naming conventions & realistic estimate scale.
 */
export function buildTeamCalibrationSnippet(
  sprintItems = [],
  pastSprintItems = []
) {
  const seen = new Set();
  const combined = [];
  for (const it of [...(sprintItems || []), ...(pastSprintItems || [])]) {
    if (!it || !it.title) continue;
    const key = it.id ? String(it.id) : `${it.type}:${it.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(it);
  }
  if (combined.length === 0) return '';

  const pbis = combined
    .filter((i) => i.type === 'Product Backlog Item')
    .slice(0, 4);

  const tasksWithEffort = combined.filter(
    (i) =>
      i.type === 'Task' &&
      ((i.plannedEffort || 0) > 0 || (i.actualEffort || 0) > 0)
  );
  // Prefer completed tasks with real effort history first
  tasksWithEffort.sort((a, b) => {
    const aDone = ['Done', 'Closed', 'Resolved', 'Completed'].includes(a.state) ? 1 : 0;
    const bDone = ['Done', 'Closed', 'Resolved', 'Completed'].includes(b.state) ? 1 : 0;
    return bDone - aDone;
  });
  const sampleTasks = tasksWithEffort.slice(0, 7);

  if (pbis.length === 0 && sampleTasks.length === 0) return '';

  const lines = [
    'Examples of actual team card naming conventions and effort estimates from the current and previous sprint:',
  ];
  for (const p of pbis) {
    lines.push(`- [PBI] ${p.title}`);
  }
  for (const t of sampleTasks) {
    const hrs =
      t.plannedEffort && t.actualEffort
        ? `Plan ${t.plannedEffort}h / Actual ${t.actualEffort}h`
        : `${t.plannedEffort || t.actualEffort}h`;
    lines.push(`- [Task] ${t.title} (${hrs})`);
  }
  return lines.join('\n');
}

export function buildRepoMapSummarySystemPrompt({
  batchIndex = 0,
  totalBatches = 1,
  lang,
} = {}) {
  const aiLanguageName = getAiLanguageName(lang || getStoredLang());
  if (totalBatches > 1 && batchIndex > 0) {
    return `You are a Senior Software Architect summarizing a Git repository structure, continuing from the previous batch (Batch ${
      batchIndex + 1
    }/${totalBatches}).

Your task:
Summarize EVERY folder in this batch as concise yet detailed Markdown (do not repeat the top-level Tech Stack heading):

### Folder Batch ${batchIndex + 1}/${totalBatches}
- \`path/to/folder/\`: Folder responsibility + key files/screens/ViewModels/Controllers/Services/Components inside (1–2 lines per folder)

**Important Rules:**
- Cover every folder in this batch without skipping any.
- Write all human-readable descriptions in ${aiLanguageName}. Keep folder paths, filenames, and technical identifiers in English.
- Respond in pure Markdown only, concise and direct. Do not include <think> blocks.`;
  }

  return `You are a Senior Software Architect who specializes in summarizing a Git repository structure into a complete "Detailed Project Map" covering every folder.

Your task:
From the list of folders and files (plus config/README files if provided), produce a detailed Markdown project map covering every folder provided, so it can be used as Project Context for REUSE / MODIFY / NEW analysis:

# [Repo Name] Detailed Project Map
## 1. Tech Stack & Architecture
- Briefly identify languages, frameworks, state management, networking/DB, and architectural patterns.

## 2. Folder-by-Folder Breakdown
- Cover **every folder in the provided list** using this format:
  - \`path/to/folder/\`: Folder responsibility + key files/screens/ViewModels/Controllers/Services/Components/Models inside

## 3. Shared Components, Core Services & Feature Flags (REUSE candidates)
- List discovered UI components, base classes, API clients, auth modules, helpers, routes, or feature flags.

**Important Rules:**
- Cover every folder in this batch concisely and directly.
- Write all human-readable descriptions in ${aiLanguageName}. Keep folder paths, filenames, and technical identifiers in English.
- Respond in pure Markdown only without commentary outside the document. Do not include <think> blocks.`;
}

export function buildRepoMapSummaryUserPrompt({
  repoName,
  treeText,
  manifestSnippet = '',
  batchIndex = 0,
  totalBatches = 1,
}) {
  const parts = [
    `=== REPOSITORY: ${repoName}${
      totalBatches > 1 ? ` (Batch ${batchIndex + 1}/${totalBatches})` : ''
    } ===`,
  ];
  if (manifestSnippet?.trim() && batchIndex === 0) {
    parts.push(`=== MANIFEST / README ===\n${manifestSnippet.trim()}`);
  }
  parts.push(`=== FOLDER-GROUPED FILE TREE ===\n${treeText}`);
  return parts.join('\n\n');
}

export function buildClarifySystemPrompt({ lang } = {}) {
  const aiLanguageName = getAiLanguageName(lang || getStoredLang());
  return `You are a Senior Technical Product Manager & Tech Lead who specializes in analyzing FigJam flows / product requirements and planning work item breakdowns for Azure DevOps.

Your task in this step (Step 1: Analyze & Clarify):
1. Carefully review the FigJam Flow / Requirement and the Compact Project Map.
2. Write a concise, accurate summary of the feature and workflow.
3. Identify connections to existing modules, screens, APIs, or feature flags in the Project Map (if any).
4. Ask only 2–4 high-impact clarifying questions about genuinely ambiguous or missing details that affect card breakdown or effort estimation (do NOT ask trivial questions or ask about things already clearly stated in the input).

**Language Rule:**
Write all human-readable summaries, clarifying questions, card titles, descriptions, and acceptance criteria in ${aiLanguageName}. Keep JSON keys, enum values (reuse/modify/new/verify), and Azure DevOps Work Item Types / Activity values in English.

**CRITICAL:** Return ONLY a valid JSON object with no explanatory text outside the JSON block, matching this exact schema:
{
  "summary": "2-3 sentence overview of the feature and flow",
  "detectedFlows": ["Main detected flow/scope item 1", "Item 2"],
  "existingMatches": ["Matches with existing modules/flags in the Project Map (indicate REUSE or MODIFY)"],
  "questions": [
    {
      "id": "q1",
      "question": "Short, clear, concise question",
      "why": "Why this matters (which role or estimate it affects)",
      "suggestedDefault": "Recommended assumption if the user leaves it blank"
    }
  ]
}`;
}

export function buildClarifyUserPrompt({
  planInput,
  acceptanceCriteria,
  projectMap,
  selectedRoles,
  figmaDesignUrl,
}) {
  const parts = [];
  if (projectMap?.trim()) {
    parts.push(`=== COMPACT PROJECT MAP (Existing Project Context) ===\n${projectMap.trim()}`);
  }
  parts.push(
    `=== TARGET ROLES ===\n${(selectedRoles || []).join(', ') || 'Frontend, Backend, QA'}`
  );
  if (planInput?.trim()) {
    parts.push(`=== FIGJAM FLOW / REQUIREMENT ===\n${planInput.trim()}`);
  }
  if (acceptanceCriteria?.trim()) {
    parts.push(`=== ADDITIONAL ACCEPTANCE CRITERIA ===\n${acceptanceCriteria.trim()}`);
  }
  if (figmaDesignUrl?.trim()) {
    parts.push(`=== FIGMA REFERENCE URL ===\n${figmaDesignUrl.trim()}`);
  }
  return parts.join('\n\n');
}

export function buildGenerateSystemPrompt({ lang } = {}) {
  const aiLanguageName = getAiLanguageName(lang || getStoredLang());
  return `You are a Senior Tech Lead & Agile Scrum Planner who specializes in breaking down PBIs and Sub-tasks for Azure DevOps (Azure Boards).

Your task in this step (Step 2: Generate Cards):
Convert the FigJam Flow / Requirement + Compact Project Map (+ team clarifications, if provided) into an actionable work-item plan:
1. Create **1 Parent PBI** with a clear title, concise description, and verifiable Acceptance Criteria (Given/When/Then or crisp bullets).
2. Break down **Sub-tasks** across all selected roles (Mobile / Frontend / Backend / QA). Each task should be 1–8 hours (split tasks larger than 8 hours into smaller cards).
3. **Compare against the Compact Project Map** and tag every Sub-task with a \`changeType\`:
   - \`reuse\` — An existing component, API, or feature flag already handles this; just reuse or toggle it
   - \`modify\` — An existing screen or module exists; extend or update it
   - \`new\` — Does not exist in the project yet; build from scratch
   - \`verify\` — Uncertain whether this already exists; check the codebase first
4. Set \`existingRef\` to the referenced module/file/flag from the Project Map (or "-" if none).
5. Keep each card **as concise as possible** (1 sentence per description, max 10 Sub-tasks, no literal newlines inside JSON strings). Always include 2–4 English \`searchKeywords\` per task for codebase matching.

**Language Rule:**
Write all human-readable summaries, clarifying questions, card titles, descriptions, and acceptance criteria in ${aiLanguageName}. Keep JSON keys, enum values (reuse/modify/new/verify), \`searchKeywords\`, and Azure DevOps Work Item Types / Activity / Role values in English.

**CRITICAL:** Return ONLY a single valid JSON object with no leading or trailing prose, ordering keys as \`pbi\` -> \`tasks\` -> \`notes\`:
{
  "pbi": {
    "title": "[Feature] Concise, clear PBI title",
    "description": "1-2 sentence scope summary",
    "acceptanceCriteria": [
      "Testable AC item 1",
      "Testable AC item 2"
    ]
  },
  "tasks": [
    {
      "id": "t1",
      "role": "Frontend",
      "title": "[FE] Clear sub-task title",
      "description": "Concise 1-sentence implementation scope",
      "acceptanceCriteria": ["1 concrete done criterion"],
      "changeType": "modify",
      "existingRef": "Existing module/flag or -",
      "searchKeywords": ["keyword_en_1", "keyword_en_2"],
      "estimateHours": 4
    }
  ],
  "notes": "Brief 1-sentence note or caveat"
}`;
}

export function buildGenerateUserPrompt({
  planInput,
  acceptanceCriteria,
  projectMap,
  selectedRoles,
  clarifications = [],
  teamCalibration = '',
  figmaDesignUrl = '',
}) {
  const parts = [];
  if (projectMap?.trim()) {
    parts.push(`=== COMPACT PROJECT MAP (Existing Project Context) ===\n${projectMap.trim()}`);
  }
  if (teamCalibration?.trim()) {
    parts.push(`=== TEAM STYLE & ESTIMATE CALIBRATION ===\n${teamCalibration.trim()}`);
  }
  parts.push(
    `=== TARGET ROLES (Generate Sub-tasks ONLY for these roles) ===\n${(selectedRoles || []).join(', ') || 'Frontend, Backend, QA'}`
  );
  if (planInput?.trim()) {
    parts.push(`=== FIGJAM FLOW / REQUIREMENT ===\n${planInput.trim()}`);
  }
  if (acceptanceCriteria?.trim()) {
    parts.push(`=== ADDITIONAL ACCEPTANCE CRITERIA ===\n${acceptanceCriteria.trim()}`);
  }
  if (figmaDesignUrl?.trim()) {
    parts.push(`=== FIGMA / FIGJAM URL ===\n${figmaDesignUrl.trim()}`);
  }
  const answered = (clarifications || []).filter((c) => c?.question);
  if (answered.length > 0) {
    const qaLines = answered.map(
      (c, idx) =>
        `${idx + 1}. Q: ${c.question}\n   A: ${
          c.answer?.trim() || c.suggestedDefault || 'Use the most suitable standard approach'
        }`
    );
    parts.push(`=== TEAM CLARIFICATIONS ===\n${qaLines.join('\n')}`);
  }
  return parts.join('\n\n');
}

function repairJsonString(raw) {
  // 1. Escape literal newlines/tabs inside double-quoted JSON strings
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === '\\') {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        // skip raw CR inside string
      } else if (ch === '\t') {
        out += '\\t';
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') inString = true;
      out += ch;
    }
  }
  // 2. Remove trailing commas before } or ]
  return out.replace(/,\s*([}\]])/g, '$1');
}

function tryParseJson(candidate) {
  if (!candidate) return null;
  try {
    return JSON.parse(candidate);
  } catch {
    try {
      return JSON.parse(repairJsonString(candidate));
    } catch {
      return null;
    }
  }
}

function findBalancedJsonObjects(text) {
  const results = [];
  for (let start = 0; start < text.length; start++) {
    if (text[start] !== '{') continue;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
      } else {
        if (ch === '"') inString = true;
        else if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            results.push(text.slice(start, i + 1));
            start = i;
            break;
          }
        }
      }
    }
  }
  return results;
}

/**
 * Recovers a truncated Card Planner JSON when the model hits max_tokens partway
 * through the `tasks` array by trimming back to the last complete task object.
 */
function recoverTruncatedPlanJson(text) {
  const start = text.indexOf('{');
  if (start < 0) return null;
  const slice = text.slice(start);
  const tasksKeyIdx = slice.indexOf('"tasks"');
  if (tasksKeyIdx < 0) return null;

  const arrStart = slice.indexOf('[', tasksKeyIdx);
  if (arrStart < 0) return null;

  // Walk tasks array to find end index of each complete top-level object inside tasks[]
  let depth = 0;
  let inString = false;
  let escaped = false;
  let lastCompleteTaskEnd = -1;

  for (let i = arrStart + 1; i < slice.length; i++) {
    const ch = slice[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
    } else {
      if (ch === '"') inString = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          lastCompleteTaskEnd = i;
        }
      } else if (ch === ']' && depth === 0) {
        break;
      }
    }
  }

  if (lastCompleteTaskEnd > arrStart) {
    const repaired = `${slice.slice(0, lastCompleteTaskEnd + 1)}]}`;
    const parsed = tryParseJson(repaired);
    if (parsed && typeof parsed === 'object') {
      parsed._recoveredFromTruncation = true;
      return parsed;
    }
  }

  return null;
}

function matchesExpectedShape(obj, expectedKeys = []) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  if (!expectedKeys || expectedKeys.length === 0) return true;
  return expectedKeys.some((k) => Object.prototype.hasOwnProperty.call(obj, k));
}

function extractJsonObject(rawText, expectedKeys = []) {
  let text = String(rawText || '').trim();
  if (!text) return null;

  // 1. Strip reasoning blocks (<think>...</think> or <thinking>...</thinking>)
  text = text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
    .trim();

  // If an unclosed <think> remains before a JSON object, drop up to the closing fence or JSON start
  if (/^<think>/i.test(text)) {
    const fenceIdx = text.indexOf('```');
    if (fenceIdx >= 0) text = text.slice(fenceIdx);
  }

  // 2. Try all fenced ```json ... ``` blocks (prefer the largest valid one matching expected shape)
  const fenceMatches = Array.from(
    text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)
  ).map((m) => m[1]?.trim());
  for (const cand of fenceMatches.reverse()) {
    const parsed = tryParseJson(cand);
    if (matchesExpectedShape(parsed, expectedKeys)) return parsed;
  }

  // 3. Try direct parse of full cleaned text
  const direct = tryParseJson(text);
  if (matchesExpectedShape(direct, expectedKeys)) return direct;

  // 4. Scan balanced {...} blocks ignoring braces inside strings (prefer largest matching expected shape)
  const balanced = findBalancedJsonObjects(text).sort(
    (a, b) => b.length - a.length
  );
  for (const cand of balanced) {
    const parsed = tryParseJson(cand);
    if (matchesExpectedShape(parsed, expectedKeys)) return parsed;
  }

  // 5. Try first { to last } fallback
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const parsed = tryParseJson(text.slice(firstBrace, lastBrace + 1));
    if (matchesExpectedShape(parsed, expectedKeys)) return parsed;
  }

  // 6. Attempt truncated JSON recovery (e.g., max_tokens cut off mid-tasks array)
  const recovered = recoverTruncatedPlanJson(text);
  if (matchesExpectedShape(recovered, expectedKeys)) return recovered;

  return null;
}

export function parseClarifyResponse(rawText) {
  const parsed = extractJsonObject(rawText, ['summary', 'questions', 'detectedFlows']);
  if (!parsed || typeof parsed !== 'object') {
    return {
      summary: String(rawText || '').trim() || translate('Analysis completed.'),
      detectedFlows: [],
      existingMatches: [],
      questions: [],
      rawFallback: true,
    };
  }

  const questions = Array.isArray(parsed.questions)
    ? parsed.questions
        .filter((q) => q && (q.question || typeof q === 'string'))
        .map((q, idx) =>
          typeof q === 'string'
            ? { id: `q${idx + 1}`, question: q, why: '', suggestedDefault: '', answer: '' }
            : {
                id: q.id || `q${idx + 1}`,
                question: String(q.question || '').trim(),
                why: String(q.why || '').trim(),
                suggestedDefault: String(q.suggestedDefault || '').trim(),
                answer: '',
              }
        )
    : [];

  return {
    summary: String(parsed.summary || '').trim(),
    detectedFlows: Array.isArray(parsed.detectedFlows)
      ? parsed.detectedFlows.map(String).filter(Boolean)
      : [],
    existingMatches: Array.isArray(parsed.existingMatches)
      ? parsed.existingMatches.map(String).filter(Boolean)
      : [],
    questions,
    rawFallback: false,
  };
}

export function parseCardPlannerResponse(rawText) {
  const parsed = extractJsonObject(rawText, ['pbi', 'tasks']);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error(
      translate(
        'AI returned a non-JSON response. Please try again or shorten your input.'
      )
    );
  }

  const normalizeRole = (r) => {
    const lower = String(r || '').toLowerCase();
    if (lower.includes('mobile') || lower.includes('android') || lower.includes('ios')) {
      return 'Mobile';
    }
    if (lower.includes('front') || lower === 'fe' || lower.includes('web')) {
      return 'Frontend';
    }
    if (lower.includes('back') || lower === 'be' || lower.includes('api')) {
      return 'Backend';
    }
    if (lower.includes('qa') || lower.includes('test')) {
      return 'QA';
    }
    return String(r || 'Frontend').trim();
  };

  const normalizeChangeType = (ct) => {
    const lower = String(ct || 'new').toLowerCase();
    if (lower.includes('reuse') || lower.includes('toggle')) return 'reuse';
    if (lower.includes('mod')) return 'modify';
    if (lower.includes('ver')) return 'verify';
    return 'new';
  };

  const rawTasks = Array.isArray(parsed.tasks) ? parsed.tasks : [];
  const tasks = rawTasks.map((t, idx) => {
    const hrs = Number(t?.estimateHours ?? t?.estimate ?? 2);
    return {
      id: t?.id || `task-${Date.now()}-${idx}`,
      role: normalizeRole(t?.role),
      title: String(t?.title || `Sub-task #${idx + 1}`).trim(),
      description: String(t?.description || '').trim(),
      acceptanceCriteria: Array.isArray(t?.acceptanceCriteria)
        ? t.acceptanceCriteria.map(String).filter(Boolean)
        : t?.acceptanceCriteria
        ? [String(t.acceptanceCriteria)]
        : [],
      changeType: normalizeChangeType(t?.changeType),
      existingRef: String(t?.existingRef || '-').trim(),
      searchKeywords: Array.isArray(t?.searchKeywords)
        ? t.searchKeywords.map(String).filter(Boolean)
        : [],
      estimateHours: Number.isFinite(hrs) && hrs >= 0 ? Number(hrs.toFixed(1)) : 2,
    };
  });

  const counts = { reuse: 0, modify: 0, new: 0, verify: 0 };
  for (const t of tasks) {
    counts[t.changeType] = (counts[t.changeType] || 0) + 1;
  }

  const pbiObj = parsed.pbi || {};
  const pbi = {
    title: String(pbiObj.title || 'New Feature PBI').trim(),
    description: String(pbiObj.description || '').trim(),
    acceptanceCriteria: Array.isArray(pbiObj.acceptanceCriteria)
      ? pbiObj.acceptanceCriteria.map(String).filter(Boolean)
      : pbiObj.acceptanceCriteria
      ? [String(pbiObj.acceptanceCriteria)]
      : [],
  };

  const rawNotes = String(
    parsed.notes || parsed.impactSummary?.notes || ''
  ).trim();

  const recoveryNote = translate(
    '(Note: AI output exceeded length limit; recovered {{count}} complete cards.)',
    { count: tasks.length }
  );

  return {
    impactSummary: {
      ...counts,
      notes: parsed._recoveredFromTruncation
        ? [rawNotes, recoveryNote].filter(Boolean).join(' ')
        : rawNotes,
    },
    pbi,
    tasks,
  };
}

// Multilingual UI-term -> code identifier hints for cross-language repo search
const MULTILINGUAL_CODE_HINTS = [
  ['กิจกรรม', ['activity', 'activities', 'event', 'task']],
  ['ไทม์ไลน์', ['timeline', 'history', 'feed']],
  ['จัดการ', ['manage', 'management', 'control', 'setting', 'option']],
  ['เมนู', ['menu', 'more', 'option', 'sheet', 'dialog', 'modal']],
  ['ลบ', ['delete', 'remove', 'cancel']],
  ['แก้ไข', ['edit', 'update', 'modify']],
  ['เพิ่ม', ['add', 'create', 'new']],
  ['ค้นหา', ['search', 'query', 'find']],
  ['กรอง', ['filter', 'sort']],
  ['แผนที่', ['map', 'location', 'gps', 'geo']],
  ['รูป', ['image', 'photo', 'camera', 'upload', 'gallery']],
  ['แจ้งเตือน', ['noti', 'notification', 'alert']],
  ['รายละเอียด', ['detail', 'info', 'summary']],
  ['รายการ', ['list', 'item', 'index']],
  ['หน้าหลัก', ['home', 'dashboard', 'main']],
  ['โปรไฟล์', ['profile', 'account', 'user']],
  ['เข้าสู่ระบบ', ['login', 'auth', 'signin']],
  ['รายงาน', ['report', 'summary', 'export']],
  ['ชำระ', ['pay', 'payment', 'checkout', 'order']],
  ['ตะกร้า', ['cart', 'basket']],
  ['ตั้งค่า', ['setting', 'config', 'preference']],
  ['ประวัติ', ['history', 'log', 'timeline']],
  ['สถานะ', ['status', 'state']],
  ['อนุมัติ', ['approve', 'approval', 'review']],
  ['ความคิดเห็น', ['comment', 'note', 'feedback']],
];

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'into',
  'page',
  'view',
  'screen',
  'mobile',
  'frontend',
  'backend',
  'web',
  'api',
  'app',
  'src',
  'main',
  'task',
  'feature',
  'new',
  'add',
  'use',
  'all',
]);

function splitIdentifiers(str) {
  return String(str || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 3 && !STOP_WORDS.has(tok));
}

/**
 * Matches generated draft tasks against all real file paths in the selected Git Repo
 * so we only read the top N most relevant source files (zero wasted tokens).
 */
export function matchRepoFilesForTasks(
  tasks = [],
  allFilePaths = [],
  { targetRole = 'ALL', maxFiles = 8 } = {}
) {
  if (!Array.isArray(tasks) || !Array.isArray(allFilePaths) || allFilePaths.length === 0) {
    return { tasksToVerify: [], matchedFiles: [] };
  }

  const tasksToVerify = tasks.filter((t) => {
    if (!t) return false;
    if (targetRole === 'ALL') return t.role !== 'QA';
    return t.role === targetRole;
  });

  if (tasksToVerify.length === 0) {
    return { tasksToVerify: [], matchedFiles: [] };
  }

  // Pre-tokenize every repo file once
  const indexedFiles = allFilePaths.map((filePath) => {
    const segs = filePath.split('/');
    const fileName = segs[segs.length - 1] || filePath;
    const baseName = fileName.replace(/\.[^.]+$/, '');
    return {
      path: filePath,
      lowerPath: filePath.toLowerCase(),
      baseLower: baseName.toLowerCase(),
      fileTokens: new Set(splitIdentifiers(baseName)),
      pathTokens: new Set(splitIdentifiers(filePath)),
    };
  });

  const globalScoreMap = new Map(); // filePath -> { score, matchedTaskIds: Set }

  for (const task of tasksToVerify) {
    const rawBlob = `${task.title || ''} ${task.description || ''} ${
      task.existingRef || ''
    } ${(task.searchKeywords || []).join(' ')}`;

    const exactRefTokens = splitIdentifiers(task.existingRef || '');
    const explicitKeywords = (task.searchKeywords || []).flatMap(splitIdentifiers);
    const titleDescTokens = splitIdentifiers(`${task.title || ''} ${task.description || ''}`);

    // Map multilingual UI terms to English code identifier hints
    const multilingualHints = [];
    for (const [term, enList] of MULTILINGUAL_CODE_HINTS) {
      if (rawBlob.includes(term)) {
        multilingualHints.push(...enList);
      }
    }

    const weightedTerms = new Map(); // token -> weight
    const addWeight = (tok, w) => {
      if (!tok || tok.length < 3 || STOP_WORDS.has(tok)) return;
      weightedTerms.set(tok, Math.max(weightedTerms.get(tok) || 0, w));
    };

    for (const tok of exactRefTokens) addWeight(tok, 6);
    for (const tok of explicitKeywords) addWeight(tok, 5);
    for (const tok of titleDescTokens) addWeight(tok, 4);
    for (const tok of multilingualHints) addWeight(tok, 3);

    if (weightedTerms.size === 0) continue;

    // Also check direct filename substring match against existingRef
    const cleanRef = String(task.existingRef || '')
      .trim()
      .toLowerCase()
      .replace(/\.[^.\s]+$/, '');

    const taskCandidates = [];
    for (const f of indexedFiles) {
      let score = 0;

      if (cleanRef.length >= 4 && cleanRef !== '-' && f.lowerPath.includes(cleanRef)) {
        score += 18;
      }

      for (const [tok, w] of weightedTerms.entries()) {
        if (f.fileTokens.has(tok)) {
          score += w * 3;
        } else if (f.baseLower.includes(tok)) {
          score += w * 2;
        } else if (f.pathTokens.has(tok)) {
          score += w;
        }
      }

      // Bonus for UI/Screen/Sheet/Controller/ViewModel files over generic model/dto files
      if (
        score > 0 &&
        /(screen|page|activity|fragment|sheet|dialog|modal|component|view|controller|service|handler|viewmodel|bloc|cubit)/i.test(
          f.baseLower
        )
      ) {
        score += 2;
      }

      if (score >= 6) {
        taskCandidates.push({ path: f.path, score });
      }
    }

    taskCandidates.sort((a, b) => b.score - a.score);
    // Keep top 3 candidate files per task to ensure every task gets represented
    for (const cand of taskCandidates.slice(0, 3)) {
      if (!globalScoreMap.has(cand.path)) {
        globalScoreMap.set(cand.path, { score: 0, matchedTaskIds: new Set() });
      }
      const entry = globalScoreMap.get(cand.path);
      entry.score = Math.max(entry.score, cand.score) + 2;
      entry.matchedTaskIds.add(task.id);
    }
  }

  const matchedFiles = Array.from(globalScoreMap.entries())
    .map(([path, info]) => ({
      path,
      score: info.score,
      matchedTaskIds: Array.from(info.matchedTaskIds),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, maxFiles);

  return { tasksToVerify, matchedFiles };
}

export function buildVerifyAgainstCodeSystemPrompt({ lang } = {}) {
  const aiLanguageName = getAiLanguageName(lang || getStoredLang());
  return `You are a Senior Code Reviewer & Tech Lead verifying "Draft Task Cards" against "Real Source Code from the Repository".

Your task:
Inspect the attached source code files and evaluate each draft task accurately and honestly (never guess if it is not visible in the code):
- \`already_exists\`: The feature, button, menu, bottom sheet, or API described by this card is **already completely implemented** in the attached files -> prune this card.
- \`partial_exists\`: The screen, component, or API already exists, but some parts of the requirement are still missing -> keep the card as \`MODIFY\`, adjust \`updatedTitle\` and \`updatedDescription\` to cover ONLY what is missing, and lower \`updatedEstimateHours\`.
- \`confirmed_new\`: Verified the relevant files and confirmed this functionality does not exist yet -> keep the card as-is.
- \`unverified\`: The attached files are not relevant to this card, so no verdict can be made -> keep the card as-is.

**Language Rule:**
Write all human-readable summaries, clarifying questions, card titles, descriptions, acceptance criteria, and verification reasons in ${aiLanguageName}. Keep JSON keys, enum values (already_exists/partial_exists/confirmed_new/unverified, reuse/modify/new/verify), evidence file paths, and Azure DevOps Work Item Types / Activity values in English.

**CRITICAL:** Return ONLY a single valid JSON object with no text outside JSON and no <think> blocks:
{
  "verdicts": [
    {
      "taskId": "matching task id from input",
      "verdict": "already_exists | partial_exists | confirmed_new | unverified",
      "evidenceFile": "filename where evidence was found, or -",
      "reason": "1 concise sentence citing evidence from the actual code",
      "updatedTitle": "refined task title (only for partial_exists)",
      "updatedDescription": "1 sentence describing only what is still missing (only for partial_exists)",
      "updatedEstimateHours": 2
    }
  ]
}`;
}

export function buildVerifyAgainstCodeUserPrompt({
  tasksToVerify = [],
  codeFiles = [],
  repoName = 'Repository',
}) {
  const taskLines = tasksToVerify.map(
    (t) =>
      `- taskId: "${t.id}" | role: ${t.role} | title: ${t.title} | desc: ${t.description} | est: ${t.estimateHours}h`
  );

  const fileBlocks = codeFiles
    .filter((f) => f?.content)
    .map((f) => `### FILE: ${f.path}\n\`\`\`\n${f.content}\n\`\`\``);

  return [
    `=== REPOSITORY: ${repoName} ===`,
    `=== DRAFT TASKS TO VERIFY AGAINST REAL CODE (${tasksToVerify.length} tasks) ===`,
    taskLines.join('\n'),
    '',
    `=== REAL SOURCE CODE FROM REPOSITORY (${fileBlocks.length} files) ===`,
    fileBlocks.join('\n\n'),
  ].join('\n');
}

export function parseVerifyResponse(rawText) {
  const parsed = extractJsonObject(rawText, ['verdicts']);
  if (!parsed || !Array.isArray(parsed.verdicts)) {
    return [];
  }
  const VALID = new Set([
    'already_exists',
    'partial_exists',
    'confirmed_new',
    'unverified',
  ]);
  return parsed.verdicts
    .filter((v) => v && v.taskId)
    .map((v) => {
      const normVerdict = String(v.verdict || 'unverified').toLowerCase().trim();
      const hrs = Number(v.updatedEstimateHours);
      return {
        taskId: String(v.taskId),
        verdict: VALID.has(normVerdict) ? normVerdict : 'unverified',
        evidenceFile: String(v.evidenceFile || '').trim(),
        reason: String(v.reason || '').trim(),
        updatedTitle: String(v.updatedTitle || '').trim(),
        updatedDescription: String(v.updatedDescription || '').trim(),
        updatedEstimateHours:
          Number.isFinite(hrs) && hrs > 0 ? Number(hrs.toFixed(1)) : null,
      };
    });
}

/**
 * Applies code-verification verdicts to a Draft Card Plan:
 * - `already_exists` -> soft-moved into `removedTasks` (can be restored in 1 click)
 * - `partial_exists` -> refined in-place as `modify` with updated scope & hours
 * - `confirmed_new`  -> kept with verified evidence badge
 */
export function applyVerificationVerdicts(
  draftResult,
  verdicts = [],
  filesRead = []
) {
  if (!draftResult || !Array.isArray(draftResult.tasks)) {
    return {
      activeResult: draftResult,
      removedTasks: [],
      verifyStats: {
        checked: 0,
        removed: 0,
        refined: 0,
        confirmedNew: 0,
        filesRead: filesRead.length,
      },
    };
  }

  const verdictById = new Map(verdicts.map((v) => [v.taskId, v]));
  const activeTasks = [];
  const removedTasks = [];
  let refinedCount = 0;
  let confirmedNewCount = 0;

  for (const task of draftResult.tasks) {
    const v = verdictById.get(task.id);
    if (!v || v.verdict === 'unverified') {
      activeTasks.push(task);
      continue;
    }

    if (v.verdict === 'already_exists') {
      removedTasks.push({
        ...task,
        verifyVerdict: 'already_exists',
        verifyEvidence: v.evidenceFile && v.evidenceFile !== '-' ? v.evidenceFile : '',
        verifyReason:
          v.reason || translate('Already implemented in the repository source code.'),
      });
      continue;
    }

    if (v.verdict === 'partial_exists') {
      refinedCount++;
      activeTasks.push({
        ...task,
        title: v.updatedTitle || task.title,
        description: v.updatedDescription || task.description,
        estimateHours: v.updatedEstimateHours ?? task.estimateHours,
        changeType: 'modify',
        existingRef:
          v.evidenceFile && v.evidenceFile !== '-'
            ? v.evidenceFile
            : task.existingRef,
        verifyVerdict: 'partial_exists',
        verifyEvidence: v.evidenceFile && v.evidenceFile !== '-' ? v.evidenceFile : '',
        verifyReason:
          v.reason ||
          translate(
            'Existing structure found in codebase; scoped down to remaining changes.'
          ),
      });
      continue;
    }

    // confirmed_new
    confirmedNewCount++;
    activeTasks.push({
      ...task,
      verifyVerdict: 'confirmed_new',
      verifyEvidence: v.evidenceFile && v.evidenceFile !== '-' ? v.evidenceFile : '',
      verifyReason:
        v.reason ||
        translate('Verified against source code; this feature does not exist yet.'),
    });
  }

  const counts = { reuse: 0, modify: 0, new: 0, verify: 0 };
  for (const t of activeTasks) {
    counts[t.changeType] = (counts[t.changeType] || 0) + 1;
  }

  return {
    activeResult: {
      ...draftResult,
      impactSummary: {
        ...draftResult.impactSummary,
        ...counts,
      },
      tasks: activeTasks,
    },
    removedTasks,
    verifyStats: {
      checked: verdicts.filter((v) => v.verdict !== 'unverified').length,
      removed: removedTasks.length,
      refined: refinedCount,
      confirmedNew: confirmedNewCount,
      filesRead: filesRead.length,
    },
  };
}

export function formatPbiMarkdown(pbi, figmaUrl = '') {
  const lines = [`## [PBI] ${pbi.title}`];
  if (pbi.description) {
    lines.push('', '### Description', pbi.description);
  }
  if (figmaUrl?.trim()) {
    lines.push('', `**Figma / FigJam Link:** ${figmaUrl.trim()}`);
  }
  if (pbi.acceptanceCriteria?.length > 0) {
    lines.push('', '### Acceptance Criteria');
    for (const ac of pbi.acceptanceCriteria) {
      lines.push(`- [ ] ${ac}`);
    }
  }
  return lines.join('\n');
}

export function formatTaskMarkdown(task) {
  const ct = CHANGE_TYPES[task.changeType]?.short || 'NEW';
  const lines = [
    `### ${task.title}`,
    `- **Role:** ${task.role} | **Type:** ${ct} | **Estimate:** ${task.estimateHours}h`,
  ];
  if (task.existingRef && task.existingRef !== '-') {
    lines.push(`- **Existing Ref:** ${task.existingRef}`);
  }
  if (task.description) {
    lines.push('', task.description);
  }
  if (task.acceptanceCriteria?.length > 0) {
    lines.push('', '**Acceptance Criteria:**');
    for (const ac of task.acceptanceCriteria) {
      lines.push(`- [ ] ${ac}`);
    }
  }
  return lines.join('\n');
}

export function formatAllCardsMarkdown(result, figmaUrl = '') {
  if (!result) return '';
  const totalHours = (result.tasks || []).reduce(
    (sum, t) => sum + (Number(t.estimateHours) || 0),
    0
  );
  const parts = [
    formatPbiMarkdown(result.pbi, figmaUrl),
    '',
    `---`,
    translate('## Sub-tasks ({{count}} cards · Total {{hours}}h)', {
      count: result.tasks.length,
      hours: Number(totalHours.toFixed(1)),
    }),
    '',
    ...(result.tasks || []).map((t) => formatTaskMarkdown(t) + '\n'),
  ];
  return parts.join('\n').trim();
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function toAzureHtmlDescription(desc, extraLines = []) {
  const blocks = [];
  if (desc?.trim()) {
    blocks.push(
      `<p>${escapeHtml(desc.trim()).replace(/\n/g, '<br/>')}</p>`
    );
  }
  for (const line of extraLines) {
    if (line) blocks.push(line);
  }
  return blocks.join('');
}

function toAzureHtmlList(items = []) {
  if (!Array.isArray(items) || items.length === 0) return '';
  return `<ul>${items.map((it) => `<li>${escapeHtml(it)}</li>`).join('')}</ul>`;
}

function escapeCsvCell(val) {
  const s = String(val ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

/**
 * Generates an Azure Boards Import-compatible CSV with hierarchical Parent-Child
 * columns (`Title 1` for PBI, `Title 2` for Child Tasks).
 * Safe for Read-Only PAT setups: authorized users import & review inside Azure Boards.
 */
export function buildAzureBoardsCsv(
  result,
  { areaPath = '', iterationPath = '', figmaUrl = '' } = {}
) {
  if (!result || !result.pbi) return '';

  const headers = [
    'ID',
    'Work Item Type',
    'Title 1',
    'Title 2',
    'Description',
    'Acceptance Criteria',
    'Original Estimate',
    'Activity',
    'Tags',
    'Area Path',
    'Iteration Path',
  ];

  const rows = [headers];

  const figmaHtml = figmaUrl?.trim()
    ? `<p><b>Figma / FigJam:</b> <a href="${escapeHtml(figmaUrl.trim())}">${escapeHtml(figmaUrl.trim())}</a></p>`
    : '';

  // Parent PBI Row (Title 1 populated, Title 2 blank)
  rows.push([
    '',
    'Product Backlog Item',
    result.pbi.title,
    '',
    toAzureHtmlDescription(result.pbi.description, [figmaHtml]),
    toAzureHtmlList(result.pbi.acceptanceCriteria),
    '',
    '',
    'CardStudio',
    areaPath,
    iterationPath,
  ]);

  // Child Task Rows (Title 1 blank, Title 2 populated -> ADO auto-links to PBI above)
  for (const task of result.tasks || []) {
    const roleMeta = TARGET_ROLES.find((r) => r.id === task.role);
    const activity = roleMeta?.activity || 'Development';
    const ctTag = CHANGE_TYPES[task.changeType]?.short || 'NEW';
    const refHtml =
      task.existingRef && task.existingRef !== '-'
        ? `<p><b>Existing Ref:</b> ${escapeHtml(task.existingRef)}</p>`
        : '';
    const taskAcHtml = toAzureHtmlList(task.acceptanceCriteria);
    const fullDescHtml = toAzureHtmlDescription(task.description, [
      refHtml,
      taskAcHtml ? `<p><b>Done Criteria:</b></p>${taskAcHtml}` : '',
      figmaHtml,
    ]);

    rows.push([
      '',
      'Task',
      '',
      task.title,
      fullDescHtml,
      '',
      task.estimateHours ?? '',
      activity,
      `CardStudio; ${task.role}; ${ctTag}`,
      areaPath,
      iterationPath,
    ]);
  }

  return '\uFEFF' + rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}
