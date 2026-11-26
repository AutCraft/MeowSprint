import fs from 'node:fs';
import path from 'node:path';

let lastEnvMtime = 0;

/**
 * Synchronizes environment variables from .env file into process.env.
 * Checks file modification time so changes to .env take effect immediately
 * without requiring server restart.
 */
export function syncEnvFile() {
  try {
    const envPath = path.resolve(process.cwd(), '.env');
    if (!fs.existsSync(envPath)) return;
    const stat = fs.statSync(envPath);
    if (stat.mtimeMs === lastEnvMtime) return;
    lastEnvMtime = stat.mtimeMs;

    const content = fs.readFileSync(envPath, 'utf8');
    const lines = content.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
  } catch {
    // ignore file read error
  }
}

// Initial sync on module load
syncEnvFile();

const DONE_STATES = new Set(['Done', 'Closed', 'Resolved', 'Completed']);
const REVIEW_STATES = new Set(['Code Review', 'In Review']);

function isCodeReviewState(state) {
  if (!state) return false;
  const s = String(state).trim();
  if (REVIEW_STATES.has(s)) return true;
  return s.toLowerCase().includes('review');
}

function toLocalDayKey(dateInput) {
  if (!dateInput) return null;
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return y && m && day ? `${y}-${m}-${day}` : null;
}

function diffDaysBetweenKeys(laterKey, earlierKey) {
  if (!laterKey || !earlierKey) return 0;
  const d1 = new Date(`${laterKey}T00:00:00Z`);
  const d2 = new Date(`${earlierKey}T00:00:00Z`);
  return Math.round((d1.getTime() - d2.getTime()) / 86400000);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function mapWithConcurrency(items, concurrency, fn) {
  if (!items || items.length === 0) return [];
  const results = new Array(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < items.length) {
        const idx = nextIndex++;
        results[idx] = await fn(items[idx], idx);
      }
    })
  );
  return results;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 45000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function formatAiUpstreamError(status, data, providerLabel = 'AI') {
  const upstreamMsg =
    typeof data?.error === 'string'
      ? data.error
      : data?.error?.message || data?.message || data?.detail || '';
  if (upstreamMsg) return upstreamMsg;

  if (status === 524 || status === 504 || status === 408) {
    return `${providerLabel} Gateway Timeout (${status}): ผู้ให้บริการ AI ตอบสนองช้าเกินกำหนด กรุณาลองใหม่อีกครั้ง หรือเปลี่ยน Provider/Model ในตั้งค่า AI`;
  }
  if (status === 502 || status === 503) {
    return `${providerLabel} ไม่พร้อมใช้งานชั่วคราว (${status}) กรุณาลองใหม่อีกครั้ง`;
  }
  if (status === 429) {
    return `${providerLabel} ถูกจำกัดคำขอชั่วคราว (429 Rate Limit) กรุณารอสักครู่แล้วลองใหม่อีกครั้ง`;
  }
  if (status === 401 || status === 403) {
    return `${providerLabel} API Key ไม่ถูกต้องหรือไม่มีสิทธิ์เข้าถึง (${status}) กรุณาตรวจสอบ API Key`;
  }
  return `${providerLabel} API Error (${status}): กรุณาตรวจสอบ API Key หรือ Model`;
}

function createAdoRequestHelpers({ org, project, pat }) {
  const authHeader = 'Basic ' + Buffer.from(':' + pat).toString('base64');

  const adoFetch = async (url, options = {}) => {
    const maxRetries = 3;
    let res;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      res = await fetch(url, {
        ...options,
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          ...(options.headers || {}),
        },
      });
      if ((res.status === 429 || res.status === 503) && attempt < maxRetries) {
        const retryAfterHeader = res.headers.get('retry-after');
        const retryAfterSec = Number(retryAfterHeader);
        const delayMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(retryAfterSec, 10) * 1000
            : Math.min(1000 * 2 ** attempt, 8000);
        await sleep(delayMs);
        continue;
      }
      break;
    }

    if (!res.ok) {
      const text = await res.text();
      let err;
      if (res.status === 401 || res.status === 203 || res.status === 403) {
        err = new Error(
          `ไม่สามารถยืนยันตัวตนกับ Azure DevOps ได้ (${res.status}) กรุณาตรวจสอบ Organization, Project หรือ Personal Access Token (PAT)`
        );
      } else if (res.status === 404) {
        err = new Error(
          `ไม่พบข้อมูล Organization "${org}" หรือ Project "${project}" บน Azure DevOps (404)`
        );
      } else if (res.status === 429) {
        err = new Error(
          `Azure DevOps API ถูกจำกัดคำขอชั่วคราว (429 Too Many Requests) กรุณารอสักครู่แล้วกด Sync ใหม่อีกครั้ง`
        );
      } else {
        err = new Error(`Azure DevOps API error (${res.status}): ${text}`);
      }
      err.status = res.status;
      throw err;
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error(
        'ไม่สามารถเข้าถึง Azure DevOps ได้ กรุณาตรวจสอบ Personal Access Token (PAT) หรือชื่อ Organization'
      );
    }
    return res.json();
  };

  // Fetch work items in chunks of 200 with bounded concurrency to avoid ADO 429 rate limits
  const fetchWorkItemsByIds = async (ids) => {
    if (!ids || ids.length === 0) return [];
    const uniqueIds = [...new Set(ids)];
    const chunks = [];
    for (let i = 0; i < uniqueIds.length; i += 200) {
      chunks.push(uniqueIds.slice(i, i + 200));
    }
    const results = await mapWithConcurrency(chunks, 3, async (chunk) => {
      const url = `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/_apis/wit/workitems?ids=${chunk.join(',')}&$expand=all&api-version=7.1`;
      const data = await adoFetch(url);
      return data.value || [];
    });
    return results.flat();
  };

  function stripHtml(html) {
    if (!html) return '';
    return String(html)
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<\/div>/gi, '\n')
      .replace(/<\/li>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\r\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  const mapWorkItem = (item) => {
    const f = item.fields || {};
    const assigned = f['System.AssignedTo'];
    const state = f['System.State'] || 'Unknown';
    const isDone = DONE_STATES.has(state);
    const isReview = isCodeReviewState(state);

    const rawWorkItemType = String(f['System.WorkItemType'] || 'Unknown').trim();
    const normalizedWorkItemType = rawWorkItemType.toLowerCase().includes('bug')
      ? 'Bug'
      : rawWorkItemType;
    const isTestCard = rawWorkItemType.toLowerCase().includes('test');

    const plannedEffort =
      Number(
        f['Microsoft.VSTS.Scheduling.Effort'] ??
          f['Microsoft.VSTS.Scheduling.StoryPoints'] ??
          f['Microsoft.VSTS.Scheduling.OriginalEstimate'] ??
          0
      ) || 0;
    const actualEffort =
      Number(
        f['Custom.ActualEffort'] ??
          f['Microsoft.VSTS.Scheduling.CompletedWork'] ??
          0
      ) || 0;
    const remainingWork =
      Number(f['Microsoft.VSTS.Scheduling.RemainingWork'] ?? 0) || 0;

    let customStartDate =
      f['Custom.StartDate'] ||
      f['Custom.PlanStartDate'] ||
      f['Custom.PlannedStartDate'] ||
      f['Custom.Start_Date'] ||
      null;
    let customEndDate =
      f['Custom.FinishDate'] ||
      f['Custom.DueDate'] ||
      f['Custom.EndDate'] ||
      f['Custom.TargetDate'] ||
      f['Custom.PlanEndDate'] ||
      f['Custom.PlannedEndDate'] ||
      f['Custom.End_Date'] ||
      null;

    if (!customStartDate || !customEndDate) {
      for (const [k, v] of Object.entries(f)) {
        if (!v || typeof v !== 'string') continue;
        if (!customStartDate && /^Custom\..*(StartDate|Start_Date)$/i.test(k)) {
          customStartDate = v;
        }
        if (
          !customEndDate &&
          /^Custom\..*(DueDate|FinishDate|EndDate|TargetDate|Due_Date|Finish_Date|End_Date)$/i.test(
            k
          )
        ) {
          customEndDate = v;
        }
      }
    }

    const rawStartDate =
      f['Microsoft.VSTS.Scheduling.StartDate'] || customStartDate || null;
    const rawFinishDate =
      f['Microsoft.VSTS.Scheduling.FinishDate'] || customEndDate || null;
    const rawDueDate = f['Microsoft.VSTS.Scheduling.DueDate'] || null;
    const rawTargetDate = f['Microsoft.VSTS.Scheduling.TargetDate'] || null;
    const activatedDate = f['Microsoft.VSTS.Common.ActivatedDate'] || null;
    const closedDate = f['Microsoft.VSTS.Common.ClosedDate'] || null;
    const stateChangeDate = f['Microsoft.VSTS.Common.StateChangeDate'] || null;

    const explicitStartCandidates = [rawStartDate, customStartDate]
      .map(toLocalDayKey)
      .filter(Boolean)
      .sort();
    const explicitEndCandidates = [
      rawDueDate,
      rawFinishDate,
      rawTargetDate,
      customEndDate,
    ]
      .map(toLocalDayKey)
      .filter(Boolean)
      .sort();

    const explicitStartDayKey = explicitStartCandidates[0] || null;
    const explicitDueDayKey =
      explicitEndCandidates[explicitEndCandidates.length - 1] || null;
    const activatedDayKey = toLocalDayKey(activatedDate);
    const closedDayKey = toLocalDayKey(
      closedDate || (isDone ? stateChangeDate : null)
    );
    const todayDayKey = toLocalDayKey(new Date());

    const effectiveStartDate =
      rawStartDate ||
      activatedDate ||
      rawDueDate ||
      rawFinishDate ||
      rawTargetDate ||
      null;
    const effectiveDueDate =
      rawDueDate ||
      rawFinishDate ||
      rawTargetDate ||
      customEndDate ||
      closedDate ||
      rawStartDate ||
      null;

    let startDayKey =
      explicitStartDayKey ||
      activatedDayKey ||
      explicitDueDayKey ||
      closedDayKey ||
      null;
    if (
      activatedDayKey &&
      startDayKey &&
      explicitDueDayKey &&
      startDayKey === explicitDueDayKey &&
      activatedDayKey < startDayKey
    ) {
      startDayKey = activatedDayKey;
    }

    const dueDayKey =
      explicitDueDayKey || closedDayKey || explicitStartDayKey || null;

    let delayDays = 0;
    let delayStatus = 'no-date';

    const delayRefDueKey = explicitDueDayKey || dueDayKey;

    // Test cards are NEVER counted as delayed; Code Review cards show as 'in-review'
    if (isTestCard) {
      delayStatus = isDone ? 'completed-ontime' : 'on-track';
      delayDays = 0;
    } else if (isReview) {
      delayStatus = 'in-review';
      if (delayRefDueKey) {
        const diff = diffDaysBetweenKeys(todayDayKey, delayRefDueKey);
        delayDays = Math.max(0, diff);
      }
    } else if (assigned && delayRefDueKey && state !== 'Removed') {
      if (!isDone) {
        const diff = diffDaysBetweenKeys(todayDayKey, delayRefDueKey);
        delayDays = diff;
        if (diff > 0) {
          delayStatus = 'overdue';
        } else if (diff === 0) {
          delayStatus = 'due-today';
        } else {
          delayStatus = 'on-track';
        }
      } else {
        const endRefKey = closedDayKey || todayDayKey;
        const diff = diffDaysBetweenKeys(endRefKey, delayRefDueKey);
        if (diff > 0) {
          delayDays = diff;
          delayStatus = 'completed-late';
        } else {
          delayDays = 0;
          delayStatus = 'completed-ontime';
        }
      }
    }

    let parentId = null;
    if (f['System.Parent']) {
      parentId = Number(f['System.Parent']) || null;
    }
    if (!parentId && f['System.ParentWorkItemId']) {
      parentId = Number(f['System.ParentWorkItemId']) || null;
    }
    if (!parentId && f['Custom.Parent']) {
      parentId = Number(f['Custom.Parent']) || null;
    }
    if (!parentId && f['Custom.ParentId']) {
      parentId = Number(f['Custom.ParentId']) || null;
    }
    if (!parentId && f['Custom.PBI']) {
      parentId = Number(f['Custom.PBI']) || null;
    }
    if (!parentId && f['Custom.PBI_ID']) {
      parentId = Number(f['Custom.PBI_ID']) || null;
    }
    if (!parentId) {
      for (const [k, v] of Object.entries(f)) {
        if (!v) continue;
        if (
          /^(System|Custom|Microsoft\.VSTS)\..*(Parent|ParentId|Parent_Id|ParentWorkItemId)$/i.test(
            k
          )
        ) {
          const num = Number(v);
          if (num && num > 0) {
            parentId = num;
            break;
          }
        }
      }
    }

    if (!parentId && Array.isArray(item.relations)) {
      for (const rel of item.relations) {
        const isParentRel =
          rel.rel === 'System.LinkTypes.Hierarchy-Reverse' ||
          rel.attributes?.name === 'Parent' ||
          rel.attributes?.name?.toLowerCase() === 'parent';
        if (isParentRel && rel.url) {
          const m = rel.url.match(/workItems\/(\d+)$/i);
          if (m) {
            const num = Number(m[1]);
            if (num && num > 0) {
              parentId = num;
              break;
            }
          }
        }
      }
    }

    const tags = f['System.Tags']
      ? f['System.Tags']
          .split(';')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

    let hasPr = false;
    let prCount = 0;
    if (Array.isArray(item.relations)) {
      for (const rel of item.relations) {
        const url = String(rel.url || '');
        const relName = String(rel.attributes?.name || '');
        if (
          url.includes('PullRequestId') ||
          url.includes('CodeReviewId') ||
          rel.rel?.toLowerCase().includes('pullrequest') ||
          relName.toLowerCase().includes('pull request')
        ) {
          hasPr = true;
          prCount++;
        }
      }
    }
    if (!hasPr) {
      hasPr =
        tags.some((t) => /^pr\b|pull\s*request|pr#\d+/i.test(t)) ||
        /review\s*\(\s*pr\s*\)/i.test(state);
    }

    const titleStr = f['System.Title'] || '(No Title)';
    const stateLower = state.toLowerCase();
    const titleLower = titleStr.toLowerCase();
    const isDraft =
      stateLower === 'draft' ||
      stateLower === 'new' ||
      stateLower === 'proposed' ||
      titleLower.startsWith('[draft]') ||
      titleLower.startsWith('draft:') ||
      titleLower.includes('(draft)') ||
      tags.some((t) => t.toLowerCase().includes('draft'));

    const rawDescription =
      f['System.Description'] ||
      f['Microsoft.VSTS.TCM.ReproSteps'] ||
      f['Custom.Description'] ||
      f['Custom.Details'] ||
      '';
    const rawAcceptanceCriteria =
      f['Microsoft.VSTS.Common.AcceptanceCriteria'] ||
      f['Custom.AcceptanceCriteria'] ||
      '';
    const description = stripHtml(rawDescription);
    const acceptanceCriteria = stripHtml(rawAcceptanceCriteria);
    const activity = f['Microsoft.VSTS.Common.Activity'] || null;
    const severity = f['Microsoft.VSTS.Common.Severity'] || null;

    // Parse Azure DevOps Test Steps (XML in Microsoft.VSTS.TCM.Steps or custom text field)
    const rawTcmSteps = f['Microsoft.VSTS.TCM.Steps'] || '';
    const testSteps = [];
    if (rawTcmSteps && typeof rawTcmSteps === 'string') {
      const stepMatches = rawTcmSteps.matchAll(/<step\b[^>]*>([\s\S]*?)<\/step>/gi);
      for (const m of stepMatches) {
        const inner = m[1] || '';
        const params = [...inner.matchAll(/<parameterizedString[^>]*>([\s\S]*?)<\/parameterizedString>/gi)].map(
          (pm) => {
            // Unescape XML entities before stripping HTML
            const unescaped = (pm[1] || '')
              .replace(/&lt;/gi, '<')
              .replace(/&gt;/gi, '>')
              .replace(/&amp;/gi, '&')
              .replace(/&quot;/gi, '"')
              .replace(/&#39;/gi, "'");
            return stripHtml(unescaped);
          }
        );
        const action = params[0] || '';
        const expected = params[1] || '';
        if (action || expected) {
          testSteps.push({ action, expected });
        }
      }
    }
    const rawCustomSteps =
      f['Custom.TestSteps'] ||
      f['Custom.Test_Steps'] ||
      f['Custom.Steps'] ||
      '';
    const testStepsText =
      testSteps.length === 0 && rawCustomSteps ? stripHtml(rawCustomSteps) : '';

    return {
      id: item.id,
      title: titleStr,
      description,
      rawDescription,
      acceptanceCriteria,
      type: normalizedWorkItemType,
      rawType: rawWorkItemType,
      state,
      isDraft,
      hasPr,
      prCount,
      reason: f['System.Reason'] || '',
      boardColumn: f['System.BoardColumn'] || '',
      areaPath: f['System.AreaPath'] || '',
      iterationPath: f['System.IterationPath'] || '',
      parentId,
      priority: f['Microsoft.VSTS.Common.Priority'] ?? null,
      backlogPriority:
        f['Microsoft.VSTS.Common.BacklogPriority'] ??
        f['Microsoft.VSTS.Common.StackRank'] ??
        null,
      severity,
      activity,
      tags,
      assignedTo: assigned
        ? {
            name: assigned.displayName,
            email: assigned.uniqueName || '',
            avatar: assigned.imageUrl || '',
          }
        : null,
      plannedEffort,
      actualEffort,
      remainingWork,
      createdDate: f['System.CreatedDate'] || null,
      changedDate: f['System.ChangedDate'] || null,
      activatedDate,
      closedDate,
      startDate: effectiveStartDate,
      finishDate: rawFinishDate,
      dueDate: effectiveDueDate,
      rawStartDate,
      rawFinishDate,
      rawDueDate,
      rawTargetDate,
      explicitStartDayKey,
      explicitDueDayKey,
      activatedDayKey,
      startDayKey,
      dueDayKey,
      closedDayKey,
      delayDays,
      delayStatus,
      pbiValidatorStatus: f['Custom.PBIValidatorStatus'] || null,
      testResult: f['Custom.Testresult'] || null,
      testType: f['Custom.Test_type'] || null,
      testSteps,
      testStepsText,
      webUrl: `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/_workitems/edit/${item.id}`,
    };
  };

  return { adoFetch, fetchWorkItemsByIds, mapWorkItem };
}

function sendJson(res, statusCode, data) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, x-ado-org, x-ado-project, x-ado-pat, x-access-code'
  );
  if (typeof res.json === 'function') {
    res.status(statusCode).json(data);
    return;
  }
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object') {
      return resolve(req.body);
    }
    if (typeof req.body === 'string' && req.body.trim()) {
      try {
        return resolve(JSON.parse(req.body));
      } catch (e) {
        return reject(e);
      }
    }
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

/**
 * Resolves AI provider configuration from environment variables (.env),
 * supporting any provider (Gemini, Claude, OpenAI, Custom/Groq/DeepSeek/TokenMe/Ollama).
 */
export function resolveAiServerConfig() {
  syncEnvFile();
  const env = process.env;
  const rawProvider = String(
    env.AI_PROVIDER || env.VITE_AI_PROVIDER || ''
  ).trim().toLowerCase();

  const genericKey = String(env.AI_API_KEY || env.VITE_AI_API_KEY || '').trim();
  const geminiKey = String(
    env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || genericKey || ''
  ).trim();
  const openAiKey = String(
    env.OPENAI_API_KEY || env.VITE_OPENAI_API_KEY || genericKey || ''
  ).trim();
  const claudeKey = String(
    env.ANTHROPIC_API_KEY ||
      env.CLAUDE_API_KEY ||
      env.VITE_ANTHROPIC_API_KEY ||
      env.VITE_CLAUDE_API_KEY ||
      genericKey ||
      ''
  ).trim();
  const customKey = String(
    env.CUSTOM_AI_API_KEY ||
      env.GROQ_API_KEY ||
      env.DEEPSEEK_API_KEY ||
      env.TOKENME_API_KEY ||
      env.OPENROUTER_API_KEY ||
      genericKey ||
      ''
  ).trim();

  let defaultProvider = 'gemini';
  if (['gemini', 'openai', 'claude', 'custom'].includes(rawProvider)) {
    defaultProvider = rawProvider;
  } else if ((env.ANTHROPIC_API_KEY || env.CLAUDE_API_KEY) && !env.GEMINI_API_KEY) {
    defaultProvider = 'claude';
  } else if (env.OPENAI_API_KEY && !env.GEMINI_API_KEY) {
    defaultProvider = 'openai';
  } else if (
    (env.GROQ_API_KEY ||
      env.DEEPSEEK_API_KEY ||
      env.TOKENME_API_KEY ||
      env.CUSTOM_AI_API_KEY ||
      env.AI_ENDPOINT) &&
    !env.GEMINI_API_KEY
  ) {
    defaultProvider = 'custom';
  }

  const defaultModel = String(
    env.AI_MODEL || env.VITE_AI_MODEL || ''
  ).trim();
  const defaultEndpoint = String(
    env.AI_ENDPOINT || env.VITE_AI_ENDPOINT || ''
  ).trim();

  const hasServerKeyByProvider = {
    gemini: Boolean(geminiKey),
    openai: Boolean(openAiKey),
    claude: Boolean(claudeKey),
    custom: Boolean(customKey),
  };

  return {
    defaultProvider,
    defaultModel,
    defaultEndpoint,
    hasServerKey: Boolean(hasServerKeyByProvider[defaultProvider]),
    hasServerKeyByProvider,
  };
}

export async function handleApiRequest(req, res) {
  // Sync environment variables from .env on every incoming request
  syncEnvFile();

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, x-ado-org, x-ado-project, x-ado-pat, x-access-code'
    );
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url, 'http://localhost');
  let pathname = parsedUrl.pathname;

  // Normalize Vercel catch-all [...all].js where req.query.all contains segment array
  if (pathname.includes('[...all]') && req.query?.all) {
    const allSegments = Array.isArray(req.query.all)
      ? req.query.all.join('/')
      : req.query.all;
    pathname = '/' + allSegments;
  }

  // Normalize route name regardless of whether called via /api/xyz, /xyz, or /xyz.js
  const route =
    pathname
      .replace(/^\/api/, '')
      .replace(/\.js$/, '')
      .replace(/\/$/, '') || '/';

  function isAccessCodeEnabled() {
    const envFlag = String(
      process.env.ENABLE_ACCESS_CODE ??
        process.env.MEOW_ENABLE_ACCESS_CODE ??
        process.env.VITE_ENABLE_ACCESS_CODE ??
        ''
    ).trim().toLowerCase();

    // Default is false: ONLY enabled when explicitly set to 'true', '1', 'yes', or 'on'
    return envFlag === 'true' || envFlag === '1' || envFlag === 'yes' || envFlag === 'on';
  }

  // Access Code Auth Verification
  if (
    (route === '/auth/code' || route === '/auth/verify-code' || route === '/auth') &&
    req.method === 'POST'
  ) {
    if (!isAccessCodeEnabled()) {
      sendJson(res, 403, {
        error: 'ระบบปิดการเข้าใช้งานด้วย Access Code ไว้ตามการตั้งค่า (ENABLE_ACCESS_CODE=false)',
      });
      return;
    }
    try {
      const body = await readJsonBody(req);
      const inputCode = String(body.code || '').trim();
      const envCode = String(process.env.MEOW_ACCESS_CODE || '').trim();
      const envHash = String(
        process.env.MEOW_ACCESS_CODE_HASH || ''
      ).trim().toLowerCase();

      let inputHash = '';
      try {
        const crypto = await import('node:crypto');
        inputHash = crypto
          .createHash('sha256')
          .update(inputCode)
          .digest('hex')
          .toLowerCase();
      } catch {
        // ignore
      }

      let isValid = false;
      if (envCode && inputCode === envCode) {
        isValid = true;
      } else if (
        envHash &&
        (inputHash === envHash || inputCode.toLowerCase() === envHash)
      ) {
        isValid = true;
      } else if (!envCode && !envHash) {
        // If neither code nor hash configured in env, allow default secure demo code
        if (
          inputCode === 'MeowSprint2026!' ||
          inputCode === 'meow-sprint-secret'
        ) {
          isValid = true;
        }
      }

      if (!isValid) {
        sendJson(res, 401, {
          error: 'Access Code ไม่ถูกต้อง กรุณาตรวจสอบรหัสผ่านอีกครั้ง',
        });
        return;
      }

      const org = process.env.AZURE_DEVOPS_ORG || 'DefaultOrg';
      const project = process.env.AZURE_DEVOPS_PROJECT || 'DefaultProject';

      sendJson(res, 200, {
        success: true,
        mode: 'code',
        org,
        project,
      });
      return;
    } catch (err) {
      sendJson(res, 500, { error: err.message || 'Verification failed' });
      return;
    }
  }

  // Public AI Configuration endpoint (exposes default provider, model, and server key availability without exposing actual keys)
  if (route === '/ai-config' && req.method === 'GET') {
    sendJson(res, 200, resolveAiServerConfig());
    return;
  }

  // Public Configuration & Auth status endpoint (accessible without PAT for LoginView)
  if (route === '/config' && req.method === 'GET') {
    const org = process.env.AZURE_DEVOPS_ORG || '';
    const project = process.env.AZURE_DEVOPS_PROJECT || '';
    sendJson(res, 200, {
      org,
      project,
      enableAccessCode: isAccessCodeEnabled(),
      hasEnvCode: Boolean(
        process.env.MEOW_ACCESS_CODE || process.env.MEOW_ACCESS_CODE_HASH
      ),
      aiConfig: resolveAiServerConfig(),
    });
    return;
  }

  if (
    (route === '/auth' || route === '/auth/status' || route === '/auth/code') &&
    req.method === 'GET'
  ) {
    sendJson(res, 200, {
      enableAccessCode: isAccessCodeEnabled(),
      hasEnvCode: Boolean(
        process.env.MEOW_ACCESS_CODE || process.env.MEOW_ACCESS_CODE_HASH
      ),
    });
    return;
  }

  // Stateless AI Chat Proxy (avoids browser CORS blocks for TokenMe, Claude, DeepSeek, Custom endpoints; stores nothing)
  // Seamlessly resolves AI API Key, Provider, Model, and Endpoint from .env when not supplied in request body
  if (route === '/ai-chat' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const {
        provider = '',
        endpoint = '',
        apiKey = '',
        model = '',
        systemInstruction = '',
        messages = [],
        userPrompt = '',
        attachment = null,
      } = body;

      const serverCfg = resolveAiServerConfig();
      const rawProvider = String(provider || '').trim().toLowerCase();
      const isDefault = !rawProvider || rawProvider === 'default';
      const effectiveProvider = (
        isDefault
          ? (serverCfg.defaultProvider || 'gemini')
          : rawProvider
      ).toLowerCase();

      const cleanKey = String(apiKey || '').trim();
      const cleanModel = String(model || '').trim();
      const cleanEndpoint = String(endpoint || '').trim();

      // Resolve API Key: request body takes priority (if not default), then generic AI_API_KEY, then provider-specific env keys
      let effectiveKey = isDefault ? '' : cleanKey;
      if (!effectiveKey) {
        if (effectiveProvider === 'gemini') {
          effectiveKey =
            process.env.GEMINI_API_KEY ||
            process.env.VITE_GEMINI_API_KEY ||
            process.env.AI_API_KEY ||
            process.env.VITE_AI_API_KEY ||
            '';
        } else if (effectiveProvider === 'openai') {
          effectiveKey =
            process.env.OPENAI_API_KEY ||
            process.env.VITE_OPENAI_API_KEY ||
            process.env.AI_API_KEY ||
            process.env.VITE_AI_API_KEY ||
            '';
        } else if (effectiveProvider === 'claude') {
          effectiveKey =
            process.env.ANTHROPIC_API_KEY ||
            process.env.CLAUDE_API_KEY ||
            process.env.VITE_ANTHROPIC_API_KEY ||
            process.env.VITE_CLAUDE_API_KEY ||
            process.env.AI_API_KEY ||
            process.env.VITE_AI_API_KEY ||
            '';
        } else if (effectiveProvider === 'custom') {
          effectiveKey =
            process.env.CUSTOM_AI_API_KEY ||
            process.env.GROQ_API_KEY ||
            process.env.DEEPSEEK_API_KEY ||
            process.env.TOKENME_API_KEY ||
            process.env.OPENROUTER_API_KEY ||
            process.env.OPENAI_API_KEY ||
            process.env.AI_API_KEY ||
            process.env.VITE_AI_API_KEY ||
            '';
        }
      }

      // Resolve Model: request body takes priority (if not default), then AI_MODEL from env, then provider default
      let effectiveModel =
        (!isDefault ? cleanModel : '') ||
        process.env.AI_MODEL ||
        process.env.VITE_AI_MODEL ||
        '';
      if (!effectiveModel) {
        if (effectiveProvider === 'gemini') {
          effectiveModel = 'gemini-2.0-flash';
        } else if (effectiveProvider === 'claude') {
          effectiveModel = 'claude-3-5-sonnet-latest';
        } else if (effectiveProvider === 'openai') {
          effectiveModel = 'gpt-4o-mini';
        } else if (effectiveProvider === 'custom') {
          const ep = ((!isDefault ? cleanEndpoint : '') || process.env.AI_ENDPOINT || '').toLowerCase();
          if (ep.includes('groq.com') || process.env.GROQ_API_KEY) {
            effectiveModel = 'llama-3.3-70b-versatile';
          } else if (ep.includes('deepseek.com') || process.env.DEEPSEEK_API_KEY) {
            effectiveModel = 'deepseek-chat';
          } else {
            effectiveModel = 'nvidia/glm-5.3-flash-nvfp4';
          }
        }
      }

      // Resolve Endpoint: request body takes priority (if not default), then AI_ENDPOINT from env, then provider default
      let effectiveEndpoint =
        (!isDefault ? cleanEndpoint : '') ||
        process.env.AI_ENDPOINT ||
        process.env.VITE_AI_ENDPOINT ||
        '';
      if (!effectiveEndpoint) {
        if (effectiveProvider === 'gemini') {
          effectiveEndpoint = 'https://generativelanguage.googleapis.com/v1beta';
        } else if (effectiveProvider === 'claude') {
          effectiveEndpoint = 'https://api.anthropic.com/v1/messages';
        } else if (effectiveProvider === 'openai') {
          effectiveEndpoint = 'https://api.openai.com/v1/chat/completions';
        } else if (effectiveProvider === 'custom') {
          if (process.env.GROQ_API_KEY) {
            effectiveEndpoint = 'https://api.groq.com/openai/v1/chat/completions';
          } else if (process.env.DEEPSEEK_API_KEY) {
            effectiveEndpoint = 'https://api.deepseek.com/v1/chat/completions';
          } else {
            effectiveEndpoint = 'https://api.tokenme.limited/api/v1/chat/completions';
          }
        }
      }

      const isLocalhost =
        effectiveEndpoint.includes('localhost') ||
        effectiveEndpoint.includes('127.0.0.1');

      if (!effectiveKey && !isLocalhost) {
        const keyHint =
          effectiveProvider === 'openai'
            ? 'OPENAI_API_KEY หรือ AI_API_KEY'
            : effectiveProvider === 'claude'
            ? 'ANTHROPIC_API_KEY หรือ AI_API_KEY'
            : effectiveProvider === 'gemini'
            ? 'GEMINI_API_KEY หรือ AI_API_KEY'
            : 'AI_API_KEY, GROQ_API_KEY หรือ DEEPSEEK_API_KEY';
        sendJson(res, 400, {
          error: `ไม่พบ API Key สำหรับ ${effectiveProvider} (กรุณาระบุในหน้าต่างตั้งค่า AI หรือกำหนด ${keyHint} ในไฟล์ .env)`,
        });
        return;
      }

      if (effectiveProvider === 'claude') {
        const targetUrl =
          effectiveEndpoint || 'https://api.anthropic.com/v1/messages';
        const claudeUserContent =
          attachment?.base64 && attachment?.mimeType
            ? [
                attachment.mimeType === 'application/pdf'
                  ? {
                      type: 'document',
                      source: {
                        type: 'base64',
                        media_type: 'application/pdf',
                        data: attachment.base64,
                      },
                    }
                  : {
                      type: 'image',
                      source: {
                        type: 'base64',
                        media_type: attachment.mimeType,
                        data: attachment.base64,
                      },
                    },
                { type: 'text', text: userPrompt || 'Extract holiday dates.' },
              ]
            : userPrompt;
        const upstreamRes = await fetchWithTimeout(targetUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': effectiveKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: effectiveModel || 'claude-3-5-sonnet-latest',
            max_tokens: 1024,
            system: systemInstruction,
            messages: [
              ...messages.map((m) => ({
                role: m.role === 'assistant' ? 'assistant' : 'user',
                content: m.text || m.content || '',
              })),
              { role: 'user', content: claudeUserContent },
            ],
          }),
        });
        const data = await upstreamRes.json().catch(() => ({}));
        if (!upstreamRes.ok) {
          sendJson(res, upstreamRes.status, {
            error: formatAiUpstreamError(upstreamRes.status, data, 'Claude'),
          });
          return;
        }
        sendJson(res, 200, {
          reply:
            data.content?.[0]?.text ||
            'ไม่สามารถประมวลผลคำตอบจาก Claude ได้',
        });
        return;
      }

      if (effectiveProvider === 'gemini') {
        const geminiModel = effectiveModel || 'gemini-2.0-flash';
        const baseUrl = effectiveEndpoint.replace(/\/$/, '');
        const targetUrl = `${baseUrl}/models/${encodeURIComponent(
          geminiModel
        )}:generateContent?key=${encodeURIComponent(effectiveKey)}`;

        // Gemini contents MUST begin with role 'user' and alternate properly
        const rawTurns = messages
          .map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: String(m.text || m.content || '').trim() }],
          }))
          .filter((t) => t.parts[0].text);

        // Strip leading 'model' messages before the first user message
        const firstUserIdx = rawTurns.findIndex((t) => t.role === 'user');
        const validTurns =
          firstUserIdx >= 0 ? rawTurns.slice(firstUserIdx) : [];

        // Merge adjacent turns of the same role
        const contents = [];
        for (const t of validTurns) {
          if (
            contents.length > 0 &&
            contents[contents.length - 1].role === t.role
          ) {
            contents[contents.length - 1].parts[0].text +=
              '\n\n' + t.parts[0].text;
          } else {
            contents.push(t);
          }
        }

        // Add the current user prompt (and optional multimodal attachment)
        const currentUserParts = [{ text: String(userPrompt || '').trim() || 'Extract holiday dates.' }];
        if (attachment?.base64 && attachment?.mimeType) {
          currentUserParts.push({
            inlineData: {
              mimeType: attachment.mimeType,
              data: attachment.base64,
            },
          });
        }
        if (
          contents.length > 0 &&
          contents[contents.length - 1].role === 'user'
        ) {
          contents[contents.length - 1].parts.push(...currentUserParts);
        } else {
          contents.push({
            role: 'user',
            parts: currentUserParts,
          });
        }

        const upstreamRes = await fetchWithTimeout(targetUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(systemInstruction
              ? {
                  systemInstruction: {
                    parts: [{ text: systemInstruction }],
                  },
                }
              : {}),
            contents,
          }),
        });
        const data = await upstreamRes.json().catch(() => ({}));
        if (!upstreamRes.ok) {
          sendJson(res, upstreamRes.status, {
            error: formatAiUpstreamError(upstreamRes.status, data, 'Gemini'),
          });
          return;
        }
        sendJson(res, 200, {
          reply:
            data.candidates?.[0]?.content?.parts?.[0]?.text ||
            'ไม่สามารถประมวลผลคำตอบจาก Gemini ได้',
        });
        return;
      }

      // OpenAI / TokenMe / OpenRouter / Groq / DeepSeek / Custom OpenAI-Compatible
      let chatEndpoint = effectiveEndpoint;
      if (!chatEndpoint) {
        chatEndpoint = 'https://api.openai.com/v1/chat/completions';
      } else if (
        !chatEndpoint.endsWith('/chat/completions') &&
        !chatEndpoint.includes('/chat/completions?')
      ) {
        // Auto-append /chat/completions if user only pasted base URL
        chatEndpoint = chatEndpoint.replace(/\/$/, '') + '/chat/completions';
      }

      const headers = {
        'Content-Type': 'application/json',
      };
      if (effectiveKey) {
        headers.Authorization = `Bearer ${effectiveKey}`;
      }

      // Build messages payload; some models (e.g. google/gemma-*-it on OpenAI-compatible gateways) reject "system" role,
      // so we try with system role first and automatically fallback to merging system instruction into user message if 400 occurs.
      const buildChatMessages = (useSystemRole) => {
        const history = messages.map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.text || m.content || '',
        }));
        const buildUserContent = (textContent) => {
          if (!attachment?.base64 || !attachment?.mimeType) return textContent;
          const dataUrl = `data:${attachment.mimeType};base64,${attachment.base64}`;
          if (attachment.mimeType === 'application/pdf') {
            return [
              { type: 'text', text: textContent },
              {
                type: 'file',
                file: {
                  filename: attachment.name || 'holidays.pdf',
                  file_data: dataUrl,
                },
              },
            ];
          }
          return [
            { type: 'text', text: textContent },
            { type: 'image_url', image_url: { url: dataUrl } },
          ];
        };
        if (useSystemRole) {
          return [
            { role: 'system', content: systemInstruction },
            ...history,
            { role: 'user', content: buildUserContent(userPrompt) },
          ];
        }
        return [
          ...history,
          {
            role: 'user',
            content: buildUserContent(
              `${systemInstruction}\n\n---\nคำถามจากผู้ใช้: ${userPrompt}`
            ),
          },
        ];
      };

      const isGemmaModel = (effectiveModel || '').toLowerCase().includes('gemma');
      let upstreamRes = await fetchWithTimeout(chatEndpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: effectiveModel || 'gpt-4o-mini',
          messages: buildChatMessages(!isGemmaModel),
        }),
      });

      // Fallback without system role if 400 Bad Request returned
      if (!upstreamRes.ok && upstreamRes.status === 400 && !isGemmaModel) {
        upstreamRes = await fetchWithTimeout(chatEndpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: effectiveModel || 'gpt-4o-mini',
            messages: buildChatMessages(false),
          }),
        });
      }

      const data = await upstreamRes.json().catch(() => ({}));
      if (!upstreamRes.ok) {
        sendJson(res, upstreamRes.status, {
          error: formatAiUpstreamError(upstreamRes.status, data, 'AI'),
        });
        return;
      }

      const replyText =
        data.choices?.[0]?.message?.content ||
        data.choices?.[0]?.text ||
        data.reply ||
        data.output ||
        'ไม่สามารถประมวลผลคำตอบจากผู้ให้บริการ AI ได้';

      sendJson(res, 200, { reply: replyText });
      return;
    } catch (aiErr) {
      const isTimeout = aiErr?.name === 'AbortError';
      sendJson(res, isTimeout ? 504 : 500, {
        error: isTimeout
          ? 'AI Gateway Timeout (504): ผู้ให้บริการ AI ตอบสนองช้าเกินกำหนด กรุณาลองใหม่อีกครั้ง หรือเปลี่ยน Provider/Model ในตั้งค่า AI'
          : aiErr.message || 'ไม่สามารถเชื่อมต่อกับ AI Endpoint ที่ระบุได้',
      });
      return;
    }
  }

  const getParam = (name) =>
    req.query?.[name] || parsedUrl.searchParams.get(name) || '';

  const rawOrg =
    req.headers['x-ado-org'] ||
    getParam('org') ||
    process.env.AZURE_DEVOPS_ORG ||
    '';
  const rawProject =
    req.headers['x-ado-project'] ||
    getParam('project') ||
    process.env.AZURE_DEVOPS_PROJECT ||
    '';
  const pat = String(
    req.headers['x-ado-pat'] ||
      getParam('pat') ||
      process.env.AZURE_DEVOPS_PAT ||
      ''
  ).trim();

  let org = '';
  let project = '';
  try {
    org = decodeURIComponent(String(rawOrg)).trim();
    project = decodeURIComponent(String(rawProject)).trim();
  } catch {
    org = String(rawOrg).trim();
    project = String(rawProject).trim();
  }

  const accessCodeHeader = String(req.headers['x-access-code'] || '').trim();

  if (!org || !project || !pat) {
    if (accessCodeHeader && !pat) {
      sendJson(res, 401, {
        error:
          'ไม่พบ AZURE_DEVOPS_PAT ในไฟล์ .env ของเซิร์ฟเวอร์ กรุณากำหนด AZURE_DEVOPS_PAT ใน .env เพื่อเข้าใช้งานด้วย Access Code',
      });
      return;
    }
    sendJson(res, 401, {
      error:
        'กรุณาเข้าสู่ระบบด้วย Organization, Project และ Personal Access Token (PAT)',
    });
    return;
  }

  const { adoFetch, fetchWorkItemsByIds, mapWorkItem } =
    createAdoRequestHelpers({ org, project, pat });

  try {
    if (route === '/config') {
      sendJson(res, 200, {
        org,
        project,
        enableAccessCode: isAccessCodeEnabled(),
        hasEnvCode: Boolean(
          process.env.MEOW_ACCESS_CODE || process.env.MEOW_ACCESS_CODE_HASH
        ),
        aiConfig: resolveAiServerConfig(),
      });
      return;
    }

    if (route === '/teams') {
      const data = await adoFetch(
        `https://dev.azure.com/${encodeURIComponent(org)}/_apis/projects/${encodeURIComponent(project)}/teams?$top=100&api-version=7.1`
      );
      const teams = (data.value || []).sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      sendJson(res, 200, { teams });
      return;
    }

    if (route === '/iterations') {
      const teamParam = getParam('team');
      const teamList = teamParam
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const primaryTeam = teamList[0] || '';
      if (!primaryTeam) {
        sendJson(res, 400, { error: 'Missing team parameter' });
        return;
      }
      const [iterData, fieldData] = await Promise.all([
        adoFetch(
          `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/${encodeURIComponent(primaryTeam)}/_apis/work/teamsettings/iterations?api-version=7.1`
        ),
        adoFetch(
          `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/${encodeURIComponent(primaryTeam)}/_apis/work/teamsettings/teamfieldvalues?api-version=7.1`
        ).catch(() => ({ values: [] })),
      ]);

      const iterations = (iterData.value || []).map((it) => ({
        id: it.id,
        name: it.name,
        path: it.path,
        startDate: it.attributes?.startDate || null,
        finishDate: it.attributes?.finishDate || null,
        timeFrame: it.attributes?.timeFrame || 'unknown',
      }));

      sendJson(res, 200, {
        iterations,
        areaPaths: fieldData.values || [],
        defaultAreaPath: fieldData.defaultValue || '',
      });
      return;
    }

    if (route === '/sprint-items') {
      const teamsParam = getParam('teams') || getParam('team');
      const teamList = teamsParam
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const iterationPath = getParam('iterationPath');
      const iterationId = getParam('iterationId');
      const allSprints = getParam('allSprints') === 'true' || getParam('all') === 'true';

      if (!iterationPath && !allSprints) {
        sendJson(res, 400, { error: 'Missing iterationPath parameter' });
        return;
      }

      // Fetch AreaPaths, Capacities, and DaysOff across selected teams with bounded concurrency
      const perTeamMeta = await mapWithConcurrency(teamList, 3, async (tName) => {
        // Resolve team-specific iterationId if multiple teams are selected (not needed for allSprints)
        let resolvedIterId = allSprints ? '' : iterationId;
        if (!allSprints && (teamList.length > 1 || !resolvedIterId)) {
          const tIters = await adoFetch(
            `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/${encodeURIComponent(tName)}/_apis/work/teamsettings/iterations?api-version=7.1`
          ).catch(() => ({ value: [] }));
          const matched = (tIters.value || []).find(
            (x) => x.path === iterationPath || x.name === iterationPath.split('\\').pop()
          );
          if (matched?.id) resolvedIterId = matched.id;
        }

        const [fieldData, capData, daysOffData] = await Promise.all([
          adoFetch(
            `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/${encodeURIComponent(tName)}/_apis/work/teamsettings/teamfieldvalues?api-version=7.1`
          ).catch(() => ({ values: [] })),
          resolvedIterId
            ? adoFetch(
                `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/${encodeURIComponent(tName)}/_apis/work/teamsettings/iterations/${encodeURIComponent(resolvedIterId)}/capacities?api-version=7.1`
              ).catch(() => ({ teamMembers: [] }))
            : Promise.resolve({ teamMembers: [] }),
          resolvedIterId
            ? adoFetch(
                `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/${encodeURIComponent(tName)}/_apis/work/teamsettings/iterations/${encodeURIComponent(resolvedIterId)}/teamdaysoff?api-version=7.1`
              ).catch(() => ({ daysOff: [] }))
            : Promise.resolve({ daysOff: [] }),
        ]);

        return {
          teamName: tName,
          areaPaths: fieldData.values || [],
          teamMembers: capData.teamMembers || [],
          daysOff: daysOffData.daysOff || [],
        };
      });

      const allAreaPaths = perTeamMeta.flatMap((m) => m.areaPaths);
      let areaClause = '';
      if (allAreaPaths.length > 0) {
        const clauses = allAreaPaths.map((ap) => {
          const escaped = ap.value.replace(/'/g, "''");
          const op = ap.includeChildren ? 'UNDER' : '=';
          return `[System.AreaPath] ${op} '${escaped}'`;
        });
        areaClause = ` AND (${clauses.join(' OR ')})`;
      }

      const escapedIter = (iterationPath || '').replace(/'/g, "''");
      const iterClause = allSprints
        ? ''
        : ` AND [System.IterationPath] UNDER '${escapedIter}'`;
      const wiqlUrl = `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/_apis/wit/wiql?api-version=7.1`;
      const runWiql = async (extraClause = '') => {
        const query = `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project${iterClause}${areaClause}${extraClause} ORDER BY [Microsoft.VSTS.Common.BacklogPriority] ASC, [System.Id] ASC`;
        return adoFetch(wiqlUrl, {
          method: 'POST',
          body: JSON.stringify({ query }),
        });
      };

      let wiqlData;
      try {
        wiqlData = await runWiql();
      } catch (wiqlErr) {
        const msg = String(wiqlErr?.message || '');
        const isSizeLimit =
          msg.includes('VS402337') ||
          msg.includes('WorkItemTrackingQueryResultSizeLimitExceededException');
        if (!isSizeLimit) throw wiqlErr;

        // Narrow query by recent ChangedDate windows when project/area exceeds Azure DevOps 20,000 item limit
        for (const days of [180, 90, 30, 7]) {
          try {
            wiqlData = await runWiql(` AND [System.ChangedDate] >= @today - ${days}`);
            break;
          } catch (retryErr) {
            const retryMsg = String(retryErr?.message || '');
            const stillTooLarge =
              retryMsg.includes('VS402337') ||
              retryMsg.includes('WorkItemTrackingQueryResultSizeLimitExceededException');
            if (!stillTooLarge) throw retryErr;
          }
        }
        if (!wiqlData) {
          wiqlData = { workItems: [] };
        }
      }

      const workItemIds = (wiqlData.workItems || []).map((w) => w.id);
      const rawItems = await fetchWorkItemsByIds(workItemIds);
      const items = rawItems.map(mapWorkItem);

      // Cross-reference any child links defined on parent items (Hierarchy-Forward)
      const childToParentMap = new Map();
      for (const raw of rawItems) {
        if (Array.isArray(raw.relations)) {
          for (const rel of raw.relations) {
            const isChildRel =
              rel.rel === 'System.LinkTypes.Hierarchy-Forward' ||
              rel.attributes?.name === 'Child' ||
              rel.attributes?.name?.toLowerCase() === 'child';
            if (isChildRel && rel.url) {
              const m = rel.url.match(/workItems\/(\d+)$/i);
              if (m) {
                const childId = Number(m[1]);
                if (childId && !childToParentMap.has(childId)) {
                  childToParentMap.set(childId, raw.id);
                }
              }
            }
          }
        }
      }

      for (const it of items) {
        if (!it.parentId && childToParentMap.has(it.id)) {
          it.parentId = childToParentMap.get(it.id);
        }
      }

      // Also fetch any missing Parent items
      const itemIdSet = new Set(items.map((i) => i.id));
      const missingParentIds = [
        ...new Set(
          items
            .map((i) => i.parentId)
            .filter((pid) => pid && !itemIdSet.has(pid))
        ),
      ];
      const rawExternalParents =
        await fetchWorkItemsByIds(missingParentIds);
      const externalParents = rawExternalParents.map(mapWorkItem);

      // Merge capacities across all selected teams by member displayName
      const mergedCapMap = new Map();
      for (const meta of perTeamMeta) {
        for (const tm of meta.teamMembers) {
          const name = tm.teamMember?.displayName || 'Unknown';
          const capacityPerDay = (tm.activities || []).reduce(
            (sum, a) => sum + (Number(a.capacityPerDay) || 0),
            0
          );
          const activities = (tm.activities || [])
            .map((a) => a.name)
            .filter(Boolean);

          if (!mergedCapMap.has(name)) {
            mergedCapMap.set(name, {
              id: tm.teamMember?.id || '',
              name,
              email: tm.teamMember?.uniqueName || '',
              avatar: tm.teamMember?.imageUrl || '',
              capacityPerDay,
              activities: [...new Set(activities)],
              daysOff: [...(tm.daysOff || [])],
            });
          } else {
            const existing = mergedCapMap.get(name);
            existing.capacityPerDay = Math.max(
              existing.capacityPerDay,
              capacityPerDay
            );
            existing.activities = [
              ...new Set([...existing.activities, ...activities]),
            ];
            existing.daysOff = [...existing.daysOff, ...(tm.daysOff || [])];
          }
        }
      }
      const capacities = Array.from(mergedCapMap.values());

      // Azure DevOps teamDaysOff (user-configured holidays are managed on client)
      const allAdoDaysOff = perTeamMeta.flatMap((m) => m.daysOff);
      const mergedTeamDaysOff = allAdoDaysOff.map((d) => ({
        ...d,
        name: d.name || 'วันหยุดทีม (Azure DevOps)',
        type: 'team-dayoff',
      }));

      sendJson(res, 200, {
        team: teamList.join(', '),
        teams: teamList,
        iterationPath,
        iterationId,
        areaPaths: allAreaPaths,
        totalCount: items.length,
        items,
        externalParents,
        capacities,
        teamDaysOff: mergedTeamDaysOff,
        publicHolidays: [],
      });
      return;
    }

    if (route === '/pull-requests') {
      const teamsParam = getParam('teams') || getParam('team');
      const teamList = teamsParam
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const status = getParam('status') || 'active';
      const extraMembersParam = getParam('extraMembers');
      const extraMemberNames = extraMembersParam
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

      const [projData, teamMembersDataList, prsData] = await Promise.all([
        adoFetch(
          `https://dev.azure.com/${encodeURIComponent(org)}/_apis/projects/${encodeURIComponent(project)}?api-version=7.1`
        ),
        teamList.length > 0
          ? mapWithConcurrency(teamList, 3, (tName) =>
              adoFetch(
                `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/teams/${encodeURIComponent(tName)}/members?api-version=7.1`
              ).catch(() => ({ value: [] }))
            )
          : Promise.resolve([]),
        adoFetch(
          `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/_apis/git/pullrequests?searchCriteria.status=${encodeURIComponent(status)}&$top=100&api-version=7.1`
        ),
      ]);

      const projectId = projData.id;
      const teamMembers = teamMembersDataList
        .flatMap((d) => d.value || [])
        .map((m) => ({
          id: m.identity?.id || '',
          name: m.identity?.displayName || '',
          email: m.identity?.uniqueName || '',
          avatar: m.identity?.imageUrl || '',
        }));

      const teamMemberIds = new Set(
        teamMembers.map((m) => m.id).filter(Boolean)
      );
      const teamMemberNamesLower = new Set([
        ...teamMembers.map((m) => m.name.toLowerCase()).filter(Boolean),
        ...extraMemberNames,
      ]);

      const isInTeam = (identity) => {
        if (!identity) return false;
        if (identity.id && teamMemberIds.has(identity.id)) return true;
        const nameLower = (identity.displayName || '').toLowerCase();
        return Boolean(nameLower && teamMemberNamesLower.has(nameLower));
      };

      const allPrs = prsData.value || [];
      const teamMatchedPrs =
        teamList.length === 0
          ? allPrs
          : allPrs.filter(
              (pr) =>
                isInTeam(pr.createdBy) ||
                (pr.reviewers || []).some((r) => isInTeam(r))
            );
      // Fallback to allPrs if no team member match found
      const filteredPrs = (
        teamMatchedPrs.length > 0 ? teamMatchedPrs : allPrs
      ).slice(0, 40);

      // Fetch Policy Evaluations, PR Statuses, and Work Item refs for each PR with bounded concurrency
      const prDetailsList = await mapWithConcurrency(
        filteredPrs,
        4,
        async (pr) => {
          const artifactId = `vstfs:///CodeReview/CodeReviewId/${projectId}/${pr.pullRequestId}`;
          const repoId = pr.repository?.id;
          const [policiesData, statusesData, wiRefsData] =
            await Promise.all([
              projectId
                ? adoFetch(
                    `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/_apis/policy/evaluations?artifactId=${encodeURIComponent(artifactId)}&api-version=7.1-preview.1`
                  ).catch(() => ({ value: [] }))
                : Promise.resolve({ value: [] }),
              repoId
                ? adoFetch(
                    `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/_apis/git/repositories/${encodeURIComponent(repoId)}/pullRequests/${pr.pullRequestId}/statuses?api-version=7.1`
                  ).catch(() => ({ value: [] }))
                : Promise.resolve({ value: [] }),
              repoId
                ? adoFetch(
                    `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/_apis/git/repositories/${encodeURIComponent(repoId)}/pullRequests/${pr.pullRequestId}/workitems?api-version=7.1`
                  ).catch(() => ({ value: [] }))
                : Promise.resolve({ value: [] }),
            ]);

          return {
            pr,
            policies: policiesData.value || [],
            statuses: statusesData.value || [],
            workItemRefs: wiRefsData.value || [],
          };
        }
      );

      // Collect all buildIds and workItemIds to batch fetch
      const allBuildIds = new Set();
      const allWorkItemIds = new Set();
      for (const entry of prDetailsList) {
        for (const pol of entry.policies) {
          if (pol.context?.buildId) {
            allBuildIds.add(pol.context.buildId);
          }
        }
        for (const wi of entry.workItemRefs) {
          if (wi.id) allWorkItemIds.add(Number(wi.id));
        }
      }

      const [buildsRes, linkedRawWorkItems] = await Promise.all([
        allBuildIds.size > 0
          ? adoFetch(
              `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/_apis/build/builds?buildIds=${[...allBuildIds].join(',')}&api-version=7.1`
            ).catch(() => ({ value: [] }))
          : Promise.resolve({ value: [] }),
        allWorkItemIds.size > 0
          ? fetchWorkItemsByIds([...allWorkItemIds]).catch(() => [])
          : Promise.resolve([]),
      ]);

      const buildMap = new Map();
      for (const b of buildsRes.value || []) {
        buildMap.set(b.id, {
          id: b.id,
          buildNumber: b.buildNumber || '',
          status: b.status || '',
          result: b.result || '',
          definitionName: b.definition?.name || '',
          startTime: b.startTime || null,
          finishTime: b.finishTime || null,
          webUrl:
            b._links?.web?.href ||
            `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/_build/results?buildId=${b.id}`,
        });
      }

      const workItemMap = new Map();
      for (const rawWi of linkedRawWorkItems) {
        const mapped = mapWorkItem(rawWi);
        workItemMap.set(String(mapped.id), {
          id: mapped.id,
          title: mapped.title,
          type: mapped.type,
          state: mapped.state,
          isDraft: mapped.isDraft,
          tags: mapped.tags || [],
          webUrl: mapped.webUrl,
        });
      }

      const pullRequests = prDetailsList.map(
        ({ pr, policies, statuses, workItemRefs }) => {
          const repoName = pr.repository?.name || '';
          const webUrl = `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/_git/${encodeURIComponent(repoName)}/pullrequest/${pr.pullRequestId}`;

          const reviewers = (pr.reviewers || []).map((r) => {
            const vote = Number(r.vote || 0);
            let voteStatus = 'pending';
            if (vote === 10) voteStatus = 'approved';
            else if (vote === 5) voteStatus = 'approved-suggestions';
            else if (vote === -5) voteStatus = 'waiting-for-author';
            else if (vote === -10) voteStatus = 'rejected';

            return {
              id: r.id,
              name: r.displayName || 'Unknown',
              email: r.uniqueName || '',
              avatar: r.imageUrl || '',
              vote,
              voteStatus,
              isRequired: Boolean(r.isRequired),
              isContainer: Boolean(r.isContainer),
              isTeamMember: isInTeam(r),
            };
          });

          const minReviewersPolicy = policies.find(
            (p) =>
              p.configuration?.type?.displayName ===
              'Minimum number of reviewers'
          );
          const minimumApproverCount =
            minReviewersPolicy?.configuration?.settings
              ?.minimumApproverCount ||
            reviewers.filter((r) => r.isRequired).length ||
            1;

          const approvedReviewers = reviewers.filter((r) => r.vote > 0);
          const rejectedReviewers = reviewers.filter((r) => r.vote < 0);
          const pendingReviewers = reviewers.filter((r) => r.vote === 0);
          const requiredPendingReviewers = pendingReviewers.filter(
            (r) => r.isRequired
          );

          const pipelines = [];
          for (const pol of policies) {
            if (pol.configuration?.isEnabled === false) continue;
            const pType = pol.configuration?.type?.displayName || '';
            if (pType === 'Build') {
              const buildId = pol.context?.buildId || null;
              const buildObj = buildId ? buildMap.get(buildId) : null;
              const isExpired = Boolean(pol.context?.isExpired);
              const polStatus = (pol.status || 'queued').toLowerCase();
              const buildStatus = (buildObj?.status || '').toLowerCase();
              const buildResult = (buildObj?.result || '').toLowerCase();

              // Accurate pipeline state matching Azure DevOps UI (do not falsely show 'expired' when build succeeded/passed or not triggered)
              let state = 'queued';
              if (
                buildResult === 'failed' ||
                buildResult === 'canceled' ||
                polStatus === 'broken' ||
                (polStatus === 'rejected' && !isExpired && buildResult !== 'succeeded')
              ) {
                state = 'failed';
              } else if (
                buildStatus === 'inprogress' ||
                buildStatus === 'postponed' ||
                polStatus === 'running'
              ) {
                state = 'running';
              } else if (
                polStatus === 'approved' ||
                buildResult === 'succeeded' ||
                buildResult === 'partiallysucceeded'
              ) {
                state = 'passed';
              } else {
                state = 'queued';
              }

              pipelines.push({
                id: pol.evaluationId || `build-${buildId || Math.random()}`,
                name:
                  pol.context?.buildDefinitionName ||
                  buildObj?.definitionName ||
                  pol.configuration?.settings?.displayName ||
                  'PR Build Pipeline',
                type: 'build-policy',
                state,
                policyStatus: polStatus,
                isBlocking: Boolean(pol.configuration?.isBlocking),
                isExpired,
                buildId,
                buildNumber: buildObj?.buildNumber || null,
                buildResult: buildObj?.result || null,
                buildStatus: buildObj?.status || null,
                startTime:
                  buildObj?.startTime ||
                  pol.context?.buildStartedUtc ||
                  null,
                finishTime: buildObj?.finishTime || null,
                webUrl:
                  buildObj?.webUrl ||
                  (buildId
                    ? `https://dev.azure.com/${encodeURIComponent(org)}/${encodeURIComponent(project)}/_build/results?buildId=${buildId}`
                    : webUrl),
              });
            }
          }

          const latestStatusByKey = new Map();
          for (const st of statuses) {
            const key = `${st.context?.genre || ''}/${st.context?.name || 'status'}`;
            const prev = latestStatusByKey.get(key);
            if (!prev || (st.id || 0) >= (prev.id || 0)) {
              latestStatusByKey.set(key, st);
            }
          }

          for (const st of latestStatusByKey.values()) {
            const rawState = (st.state || 'pending').toLowerCase();
            if (rawState === 'notapplicable') continue;
            let state = 'running';
            if (rawState === 'succeeded') state = 'passed';
            else if (rawState === 'failed' || rawState === 'error')
              state = 'failed';
            else if (rawState === 'pending') state = 'queued';

            pipelines.push({
              id: `status-${st.id}`,
              name: st.context?.genre
                ? `${st.context.genre} · ${st.context?.name || 'check'}`
                : st.context?.name || 'Status Check',
              type: 'status-check',
              state,
              description: st.description || '',
              updatedDate: st.updatedDate || st.creationDate || null,
              webUrl: st.targetUrl || webUrl,
            });
          }

          let pipelineHealth = 'none';
          if (pipelines.some((p) => p.state === 'failed')) {
            pipelineHealth = 'failed';
          } else if (pipelines.some((p) => p.state === 'running')) {
            pipelineHealth = 'running';
          } else if (pipelines.some((p) => p.state === 'queued')) {
            pipelineHealth = 'queued';
          } else if (pipelines.length > 0) {
            pipelineHealth = 'passed';
          }

          const linkedWorkItems = workItemRefs
            .map((ref) => workItemMap.get(String(ref.id)))
            .filter(Boolean);

          const hasDraftCards = linkedWorkItems.some((wi) => wi.isDraft);

          return {
            pullRequestId: pr.pullRequestId,
            title: pr.title || '(No Title)',
            description: pr.description || '',
            status: pr.status || 'active',
            isDraft: Boolean(pr.isDraft),
            hasDraftCards,
            creationDate: pr.creationDate || null,
            closedDate: pr.closedDate || null,
            mergeStatus: pr.mergeStatus || 'unknown',
            sourceBranch: (pr.sourceRefName || '').replace(
              /^refs\/heads\//,
              ''
            ),
            targetBranch: (pr.targetRefName || '').replace(
              /^refs\/heads\//,
              ''
            ),
            repository: {
              id: pr.repository?.id || '',
              name: repoName,
            },
            createdBy: {
              id: pr.createdBy?.id || '',
              name: pr.createdBy?.displayName || 'Unknown',
              email: pr.createdBy?.uniqueName || '',
              avatar: pr.createdBy?.imageUrl || '',
              isTeamMember: isInTeam(pr.createdBy),
            },
            reviewers,
            minimumApproverCount,
            approvedCount: approvedReviewers.length,
            rejectedCount: rejectedReviewers.length,
            pendingReviewers,
            requiredPendingReviewers,
            isApprovalComplete:
              rejectedReviewers.length === 0 &&
              requiredPendingReviewers.length === 0 &&
              approvedReviewers.length >= minimumApproverCount,
            pipelines,
            pipelineHealth,
            linkedWorkItems,
            webUrl,
          };
        }
      );

      sendJson(res, 200, {
        team: teamList.join(', '),
        status,
        totalProjectActivePrs: allPrs.length,
        teamMembersCount: teamMembers.length,
        pullRequests,
      });
      return;
    }

    sendJson(res, 404, { error: 'API route not found' });
  } catch (err) {
    console.error('API Error:', err);
    sendJson(res, err.status || 500, {
      error: err.message || 'Internal Server Error',
    });
  }
}
