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
const figmaNodeCache = new Map(); // `${fileKey}:${nodeId}` -> { data, cachedAt }
const FIGMA_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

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
    return `${providerLabel} Gateway Timeout (${status}): The AI provider responded too slowly. Please try again or switch Provider/Model in AI settings.`;
  }
  if (status === 502 || status === 503) {
    return `${providerLabel} is temporarily unavailable (${status}). Please try again.`;
  }
  if (status === 429) {
    return `${providerLabel} rate limit reached (429). Please wait a moment and try again.`;
  }
  if (status === 401 || status === 403) {
    return `${providerLabel} API Key is invalid or unauthorized (${status}). Please verify your API Key.`;
  }
  return `${providerLabel} API Error (${status}): Please check your API Key or Model.`;
}

export function parseFigmaUrl(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) {
    return { ok: false, error: 'Please paste a Section or Frame link from FigJam / Figma.' };
  }

  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return { ok: false, error: 'Invalid URL format. Please paste a full link from FigJam / Figma.' };
  }

  if (!parsed.hostname.includes('figma.com')) {
    return { ok: false, error: 'Only figma.com links are supported (FigJam Board or Figma Design).' };
  }

  // Matches /board/{key}/..., /file/{key}/..., /design/{key}/..., /proto/{key}/...
  const segments = parsed.pathname.split('/').filter(Boolean);
  const typeIdx = segments.findIndex((s) =>
    ['board', 'file', 'design', 'proto'].includes(s.toLowerCase())
  );
  const fileKey = typeIdx >= 0 ? segments[typeIdx + 1] : '';
  if (!fileKey || !/^[a-zA-Z0-9_-]{8,}$/.test(fileKey)) {
    return {
      ok: false,
      error: 'File Key not found in Figma link. Please copy the link from FigJam Board again.',
    };
  }

  const rawNodeId = parsed.searchParams.get('node-id') || '';
  if (!rawNodeId) {
    return {
      ok: false,
      error:
        'Please select a specific Section or group of cards in FigJam, then right-click → "Copy link to selection" (link must include ?node-id=... to avoid fetching an entire board).',
    };
  }

  // Figma URLs use 123-456 while REST API expects 123:456
  const nodeId = decodeURIComponent(rawNodeId).trim().replace(/-/g, ':');
  return { ok: true, fileKey, nodeId };
}

export function parseFigJamNodeTree(rootNode) {
  const cleanText = (str) =>
    String(str || '')
      .replace(/\r\n/g, '\n')
      .replace(/\u2028|\u2029/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

  const collectDeepText = (node) => {
    if (!node || node.visible === false) return '';
    if (typeof node.characters === 'string' && node.characters.trim()) {
      return cleanText(node.characters);
    }
    if (!Array.isArray(node.children)) return '';
    return cleanText(
      node.children
        .map((ch) => collectDeepText(ch))
        .filter(Boolean)
        .join('\n')
    );
  };

  const shortLabel = (text, fallback = 'Untitled') => {
    const single = cleanText(text).replace(/\n+/g, ' / ');
    if (!single) return fallback;
    return single.length > 72 ? `${single.slice(0, 69)}...` : single;
  };

  const nodeLabelById = new Map();
  const sectionsMap = new Map(); // sectionName -> { stickies: [], shapes: [], tables: [], texts: [] }
  const connectors = [];
  const stats = {
    sections: 0,
    stickies: 0,
    shapes: 0,
    connectors: 0,
    tables: 0,
    texts: 0,
    frames: 0,
  };

  const ensureSection = (secName) => {
    const key = secName || rootNode?.name || 'General';
    if (!sectionsMap.has(key)) {
      sectionsMap.set(key, {
        stickies: [],
        shapes: [],
        tables: [],
        texts: [],
      });
    }
    return sectionsMap.get(key);
  };

  const parseTableNode = (tableNode) => {
    const cells = (tableNode.children || []).filter(
      (c) => c && c.visible !== false && c.type === 'TABLE_CELL'
    );
    if (cells.length === 0) return '';

    // Group cells into rows by Y coordinate (tolerance 8px)
    const positioned = cells.map((c) => ({
      x: c.absoluteBoundingBox?.x ?? 0,
      y: c.absoluteBoundingBox?.y ?? 0,
      text: cleanText(collectDeepText(c)).replace(/\n+/g, ' ').replace(/\|/g, '\\|'),
    }));
    positioned.sort((a, b) => a.y - b.y || a.x - b.x);

    const rows = [];
    for (const cell of positioned) {
      const lastRow = rows[rows.length - 1];
      if (lastRow && Math.abs(lastRow.y - cell.y) <= 12) {
        lastRow.cells.push(cell);
      } else {
        rows.push({ y: cell.y, cells: [cell] });
      }
    }

    const matrix = rows
      .map((r) => r.cells.sort((a, b) => a.x - b.x).map((c) => c.text || '—'))
      .filter((row) => row.some((v) => v && v !== '—'));

    if (matrix.length === 0) return '';
    const colCount = Math.max(...matrix.map((r) => r.length));
    const padRow = (r) => {
      const copy = [...r];
      while (copy.length < colCount) copy.push('—');
      return `| ${copy.join(' | ')} |`;
    };

    const header = padRow(matrix[0]);
    const sep = `| ${Array(colCount).fill('---').join(' | ')} |`;
    const body = matrix.slice(1).map(padRow);
    return [header, sep, ...body].join('\n');
  };

  // Pass 1: Walk tree to extract items & build node ID -> label lookup for connectors
  const walk = (node, currentSection) => {
    if (!node || node.visible === false) return;
    const type = node.type;

    if (type === 'SECTION') {
      stats.sections++;
      const secTitle = cleanText(node.name) || `Section ${stats.sections}`;
      nodeLabelById.set(node.id, secTitle);
      ensureSection(secTitle);
      if (Array.isArray(node.children)) {
        for (const ch of node.children) walk(ch, secTitle);
      }
      return;
    }

    if (type === 'STICKY') {
      const text = collectDeepText(node);
      if (text) {
        stats.stickies++;
        nodeLabelById.set(node.id, shortLabel(text, 'Sticky'));
        ensureSection(currentSection).stickies.push({
          id: node.id,
          text,
          author: node.authorName || '',
        });
      }
      return;
    }

    if (type === 'SHAPE_WITH_TEXT') {
      const text = collectDeepText(node);
      if (text) {
        stats.shapes++;
        const shapeKind = String(node.shapeType || '').toUpperCase();
        const kindTag =
          shapeKind === 'DIAMOND'
            ? 'Decision'
            : shapeKind === 'ELLIPSE'
            ? 'Start/End'
            : 'Step';
        nodeLabelById.set(node.id, shortLabel(text, kindTag));
        ensureSection(currentSection).shapes.push({
          id: node.id,
          kind: kindTag,
          text,
        });
      }
      return;
    }

    if (type === 'CONNECTOR') {
      const startId = node.connectorStart?.endpointNodeId || null;
      const endId = node.connectorEnd?.endpointNodeId || null;
      const label = collectDeepText(node);
      if (startId || endId || label) {
        stats.connectors++;
        connectors.push({
          section: currentSection || rootNode?.name || 'General',
          startId,
          endId,
          label: cleanText(label).replace(/\n+/g, ' '),
        });
      }
      return;
    }

    if (type === 'TABLE') {
      const mdTable = parseTableNode(node);
      if (mdTable) {
        stats.tables++;
        nodeLabelById.set(node.id, cleanText(node.name) || `Table ${stats.tables}`);
        ensureSection(currentSection).tables.push({
          name: cleanText(node.name) || `Table ${stats.tables}`,
          markdown: mdTable,
        });
      }
      return;
    }

    if (type === 'TEXT') {
      const text = cleanText(node.characters);
      if (text && text.length >= 2) {
        stats.texts++;
        nodeLabelById.set(node.id, shortLabel(text, 'Text'));
        ensureSection(currentSection).texts.push(text);
      }
      return;
    }

    if (type === 'FRAME' || type === 'COMPONENT' || type === 'INSTANCE') {
      stats.frames++;
      const frameName = cleanText(node.name);
      if (frameName) {
        nodeLabelById.set(node.id, shortLabel(frameName, 'Frame'));
      }
      // If a named frame contains UI screen texts, use its name as subsection context when no deeper section exists
      const nextSection =
        type === 'FRAME' && frameName && !/^frame\s*\d*$/i.test(frameName)
          ? currentSection
            ? `${currentSection} › ${frameName}`
            : frameName
          : currentSection;
      if (Array.isArray(node.children)) {
        for (const ch of node.children) walk(ch, nextSection);
      }
      return;
    }

    if (Array.isArray(node.children)) {
      for (const ch of node.children) walk(ch, currentSection);
    }
  };

  walk(rootNode, rootNode?.type === 'SECTION' ? cleanText(rootNode.name) : cleanText(rootNode?.name) || 'FigJam');

  // Pass 2: Assemble concise, readable Markdown grouped by Section + Flowchart Arrows
  const lines = [];
  lines.push(`# FigJam Selection: ${cleanText(rootNode?.name) || 'Selection'}`);
  lines.push('');

  // Flowchart connections first (highest value for flow understanding)
  const resolvedFlows = connectors
    .map((c) => {
      const src = c.startId ? nodeLabelById.get(c.startId) : null;
      const dst = c.endId ? nodeLabelById.get(c.endId) : null;
      if (!src && !dst) return null;
      const arrow = c.label ? `--(${c.label})-->` : '-->';
      return `- [${src || 'Start'}] ${arrow} [${dst || 'Next'}]`;
    })
    .filter(Boolean);

  if (resolvedFlows.length > 0) {
    lines.push('## Flowchart Connections');
    lines.push(...resolvedFlows);
    lines.push('');
  }

  for (const [secName, bucket] of sectionsMap.entries()) {
    const hasContent =
      bucket.shapes.length > 0 ||
      bucket.stickies.length > 0 ||
      bucket.tables.length > 0 ||
      bucket.texts.length > 0;
    if (!hasContent) continue;

    lines.push(`## Section: ${secName}`);

    if (bucket.shapes.length > 0) {
      lines.push('### Flow Steps & Decisions');
      for (const s of bucket.shapes) {
        lines.push(`- [${s.kind}] ${s.text.replace(/\n+/g, ' / ')}`);
      }
    }

    if (bucket.stickies.length > 0) {
      lines.push('### Sticky Notes / Spec & Cards');
      for (const st of bucket.stickies) {
        const formatted = st.text.replace(/\n+/g, ' | ');
        lines.push(`- ${formatted}`);
      }
    }

    if (bucket.tables.length > 0) {
      lines.push('### Tables');
      for (const tbl of bucket.tables) {
        lines.push(tbl.markdown);
        lines.push('');
      }
    }

    if (bucket.texts.length > 0) {
      // Deduplicate identical labels (common in repeated icons/buttons)
      const uniqueTexts = Array.from(new Set(bucket.texts));
      lines.push('### Text Notes / Screen Labels');
      for (const t of uniqueTexts) {
        lines.push(`- ${t.replace(/\n+/g, ' | ')}`);
      }
    }

    lines.push('');
  }

  let markdown = lines.join('\n').trim();
  const MAX_CHARS = 24000;
  let truncated = false;
  if (markdown.length > MAX_CHARS) {
    markdown = `${markdown.slice(0, MAX_CHARS)}\n\n... (Content truncated because the Section is too large. Please select a smaller sub-section.)`;
    truncated = true;
  }

  return { markdown, stats, truncated };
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
          `Unable to authenticate with Azure DevOps (${res.status}). Please verify Organization, Project, or Personal Access Token (PAT).`
        );
      } else if (res.status === 404) {
        err = new Error(
          `Organization "${org}" or Project "${project}" not found on Azure DevOps (404).`
        );
      } else if (res.status === 429) {
        err = new Error(
          `Azure DevOps API rate limit reached (429 Too Many Requests). Please wait a moment and click Sync again.`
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
        'Unable to access Azure DevOps. Please verify your Personal Access Token (PAT) or Organization name.'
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

  // Normalize Vercel single-function rewrite: /api/(.*) -> /api/index?__path=$1
  const rewritePath = parsedUrl.searchParams.get('__path') || req.query?.__path;
  if (rewritePath) {
    const cleanRewrite = Array.isArray(rewritePath)
      ? rewritePath.join('/')
      : String(rewritePath);
    pathname = '/' + cleanRewrite.replace(/^\/+/, '');
  }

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

  async function verifyAccessCode(rawCode) {
    const inputCode = String(rawCode || '').trim();
    if (!inputCode) return false;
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

    if (envCode && inputCode === envCode) {
      return true;
    }
    if (
      envHash &&
      (inputHash === envHash || inputCode.toLowerCase() === envHash)
    ) {
      return true;
    }
    if (!envCode && !envHash) {
      // If neither code nor hash configured in env, allow default secure demo code
      if (
        inputCode === 'MeowSprint2026!' ||
        inputCode === 'meow-sprint-secret'
      ) {
        return true;
      }
    }
    return false;
  }

  function resolveSonarConfig() {
    const url = String(
      process.env.SONARCLOUD_URL ||
        process.env.SONARQUBE_URL ||
        'https://sonarcloud.io'
    )
      .trim()
      .replace(/\/+$/, '');
    const org = String(
      process.env.SONARCLOUD_ORG || process.env.SONARQUBE_ORG || ''
    ).trim();
    const token = String(
      process.env.SONARCLOUD_TOKEN || process.env.SONARQUBE_TOKEN || ''
    ).trim();
    const projectsRaw = String(
      process.env.SONARCLOUD_PROJECTS || process.env.SONARQUBE_PROJECTS || ''
    ).trim();
    const pinnedProjects = projectsRaw
      ? projectsRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    const configured = Boolean(token && (org || pinnedProjects.length > 0));
    return { url, org, token, pinnedProjects, configured };
  }

  // Access Code Auth Verification
  if (
    (route === '/auth/code' || route === '/auth/verify-code' || route === '/auth') &&
    req.method === 'POST'
  ) {
    if (!isAccessCodeEnabled()) {
      sendJson(res, 403, {
        error: 'Access Code login is disabled by server configuration (ENABLE_ACCESS_CODE=false).',
      });
      return;
    }
    try {
      const body = await readJsonBody(req);
      const isValid = await verifyAccessCode(body.code);

      if (!isValid) {
        sendJson(res, 401, {
          error: 'Invalid Access Code. Please check your password and try again.',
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

  // SonarCloud / SonarQube Proxy (Strictly restricted to valid Access Code sessions)
  if (
    (route === '/sonarqube' || route === '/sonarcloud') &&
    req.method === 'GET'
  ) {
    if (!isAccessCodeEnabled()) {
      sendJson(res, 403, {
        error: 'SonarQube integration is only available when Access Code login is enabled.',
      });
      return;
    }

    const accessCodeHeader = String(req.headers['x-access-code'] || '').trim();
    const hasValidCode = await verifyAccessCode(accessCodeHeader);
    if (!hasValidCode) {
      sendJson(res, 403, {
        error: 'SonarQube integration is restricted to Access Code login sessions.',
      });
      return;
    }

    const sonarCfg = resolveSonarConfig();
    if (!sonarCfg.configured) {
      sendJson(res, 200, {
        configured: false,
        sonarUrl: sonarCfg.url,
        organization: sonarCfg.org,
        projects: [],
      });
      return;
    }

    const sonarAuthHeader =
      'Basic ' + Buffer.from(`${sonarCfg.token}:`).toString('base64');

    const sonarFetch = async (apiPath) => {
      const targetUrl = `${sonarCfg.url}${apiPath}`;
      const upstream = await fetchWithTimeout(
        targetUrl,
        {
          headers: {
            Authorization: sonarAuthHeader,
            Accept: 'application/json',
          },
        },
        20000
      );
      const payload = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        const msg =
          payload?.errors?.[0]?.msg ||
          payload?.message ||
          `SonarCloud API error (${upstream.status})`;
        const err = new Error(msg);
        err.status = upstream.status;
        throw err;
      }
      return payload;
    };

    const getSonarParam = (name) =>
      req.query?.[name] || parsedUrl.searchParams.get(name) || '';

    const action = String(getSonarParam('action') || '').trim().toLowerCase();
    const projectKeyParam = String(getSonarParam('projectKey') || '').trim();

    try {
      // 1. List available projects in SonarCloud organization (or pinned projects from env)
      if (action === 'projects' || !projectKeyParam) {
        let projects = [];

        if (sonarCfg.pinnedProjects.length > 0) {
          projects = await mapWithConcurrency(
            sonarCfg.pinnedProjects,
            5,
            async (key) => {
              let name = key;
              let lastAnalysisDate = null;
              let qualityGate = 'NONE';
              try {
                const [compData, qgData] = await Promise.allSettled([
                  sonarFetch(
                    `/api/components/show?component=${encodeURIComponent(key)}`
                  ),
                  sonarFetch(
                    `/api/qualitygates/project_status?projectKey=${encodeURIComponent(key)}`
                  ),
                ]);
                if (compData.status === 'fulfilled' && compData.value?.component) {
                  name = compData.value.component.name || key;
                  lastAnalysisDate =
                    compData.value.component.analysisDate || null;
                }
                if (
                  qgData.status === 'fulfilled' &&
                  qgData.value?.projectStatus?.status
                ) {
                  qualityGate = qgData.value.projectStatus.status;
                }
              } catch {
                // fallback to key
              }
              return {
                key,
                name,
                lastAnalysisDate,
                qualityGate,
                dashboardUrl: `${sonarCfg.url}/dashboard?id=${encodeURIComponent(key)}`,
              };
            }
          );
        } else {
          const searchData = await sonarFetch(
            `/api/components/search_projects?organization=${encodeURIComponent(
              sonarCfg.org
            )}&f=analysisDate&ps=100`
          );
          const rawComponents = Array.isArray(searchData?.components)
            ? searchData.components
            : [];

          // Enrich up to first 24 projects with Quality Gate status concurrently
          const gateLimit = Math.min(rawComponents.length, 24);
          const gateStatuses = await mapWithConcurrency(
            rawComponents.slice(0, gateLimit),
            6,
            async (comp) => {
              try {
                const qg = await sonarFetch(
                  `/api/qualitygates/project_status?projectKey=${encodeURIComponent(
                    comp.key
                  )}`
                );
                return qg?.projectStatus?.status || 'NONE';
              } catch {
                return 'NONE';
              }
            }
          );

          projects = rawComponents.map((comp, idx) => ({
            key: comp.key,
            name: comp.name || comp.key,
            visibility: comp.visibility || 'private',
            lastAnalysisDate: comp.analysisDate || null,
            qualityGate: idx < gateStatuses.length ? gateStatuses[idx] : 'NONE',
            dashboardUrl: `${sonarCfg.url}/dashboard?id=${encodeURIComponent(comp.key)}`,
          }));
        }

        projects.sort((a, b) => a.name.localeCompare(b.name));

        sendJson(res, 200, {
          configured: true,
          sonarUrl: sonarCfg.url,
          organization: sonarCfg.org,
          projects,
        });
        return;
      }

      // 2. Fetch full project overview: Quality Gate, Overall + New Code metrics, Branches, Issues, Hotspots
      if (
        sonarCfg.pinnedProjects.length > 0 &&
        !sonarCfg.pinnedProjects.includes(projectKeyParam)
      ) {
        sendJson(res, 403, {
          error: 'Requested project is not in the allowed list (SONARCLOUD_PROJECTS).',
        });
        return;
      }

      const branchParam = String(getSonarParam('branch') || '').trim();
      const modeParam =
        String(getSonarParam('mode') || 'overall').trim().toLowerCase() === 'new'
          ? 'new'
          : 'overall';

      const branchQuery = branchParam
        ? `&branch=${encodeURIComponent(branchParam)}`
        : '';
      const newCodeQuery = modeParam === 'new' ? '&inNewCodePeriod=true' : '';

      const metricKeys = [
        'bugs',
        'vulnerabilities',
        'code_smells',
        'security_hotspots',
        'security_hotspots_reviewed',
        'coverage',
        'duplicated_lines_density',
        'duplicated_lines',
        'duplicated_blocks',
        'duplicated_files',
        'sqale_index',
        'reliability_rating',
        'security_rating',
        'sqale_rating',
        'ncloc',
        'new_bugs',
        'new_vulnerabilities',
        'new_code_smells',
        'new_security_hotspots',
        'new_security_hotspots_reviewed',
        'new_coverage',
        'new_duplicated_lines_density',
        'new_duplicated_lines',
        'new_lines',
        'new_technical_debt',
        'new_reliability_rating',
        'new_security_rating',
        'new_maintainability_rating',
      ].join(',');

      const dupSortMetric =
        modeParam === 'new'
          ? 'new_duplicated_lines_density&metricPeriodSort=1'
          : 'duplicated_lines_density';

      const [
        qgRes,
        measuresRes,
        branchesRes,
        issuesRes,
        hotspotsRes,
        duplicationsRes,
      ] = await Promise.allSettled([
          sonarFetch(
            `/api/qualitygates/project_status?projectKey=${encodeURIComponent(
              projectKeyParam
            )}${branchQuery}`
          ),
          sonarFetch(
            `/api/measures/component?component=${encodeURIComponent(
              projectKeyParam
            )}&metricKeys=${metricKeys}${branchQuery}`
          ),
          sonarFetch(
            `/api/project_branches/list?project=${encodeURIComponent(
              projectKeyParam
            )}`
          ),
          sonarFetch(
            `/api/issues/search?componentKeys=${encodeURIComponent(
              projectKeyParam
            )}&resolved=false&ps=40&s=SEVERITY&asc=false${branchQuery}${newCodeQuery}`
          ),
          sonarFetch(
            `/api/hotspots/search?projectKey=${encodeURIComponent(
              projectKeyParam
            )}&status=TO_REVIEW&ps=25${branchQuery}${newCodeQuery}`
          ),
          sonarFetch(
            `/api/measures/component_tree?component=${encodeURIComponent(
              projectKeyParam
            )}&metricKeys=duplicated_lines_density,duplicated_lines,duplicated_blocks,ncloc,new_duplicated_lines_density,new_duplicated_lines&strategy=leaves&s=metric&metricSort=${dupSortMetric}&metricSortFilter=withMeasuresOnly&asc=false&ps=40${branchQuery}`
          ),
        ]);

      // If primary measures call failed with auth/not-found, bubble clear error
      if (
        measuresRes.status === 'rejected' &&
        qgRes.status === 'rejected'
      ) {
        const err = measuresRes.reason || qgRes.reason;
        sendJson(res, err?.status || 502, {
          error:
            err?.message ||
            'Unable to fetch data from SonarCloud. Please verify SONARCLOUD_TOKEN or Project Key.',
        });
        return;
      }

      const rawMeasures =
        measuresRes.status === 'fulfilled'
          ? measuresRes.value?.component?.measures || []
          : [];
      const projectName =
        (measuresRes.status === 'fulfilled' &&
          measuresRes.value?.component?.name) ||
        projectKeyParam;

      const measureMap = {};
      for (const m of rawMeasures) {
        if (!m?.metric) continue;
        // SonarCloud puts new_* values inside m.period.value (or m.periods[0].value)
        const periodVal =
          m.period?.value ??
          (Array.isArray(m.periods) && m.periods[0]?.value);
        measureMap[m.metric] =
          m.value !== undefined && m.value !== null ? m.value : periodVal;
      }

      const toNum = (v) => {
        if (v === undefined || v === null || v === '') return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      };

      const ratingToLetter = (v) => {
        const n = Number(v);
        if (n === 1) return 'A';
        if (n === 2) return 'B';
        if (n === 3) return 'C';
        if (n === 4) return 'D';
        if (n === 5) return 'E';
        return null;
      };

      const overallMetrics = {
        bugs: toNum(measureMap.bugs) ?? 0,
        vulnerabilities: toNum(measureMap.vulnerabilities) ?? 0,
        codeSmells: toNum(measureMap.code_smells) ?? 0,
        securityHotspots: toNum(measureMap.security_hotspots) ?? 0,
        securityHotspotsReviewed: toNum(measureMap.security_hotspots_reviewed),
        coverage: toNum(measureMap.coverage),
        duplication: toNum(measureMap.duplicated_lines_density),
        duplicatedLines: toNum(measureMap.duplicated_lines) ?? 0,
        duplicatedBlocks: toNum(measureMap.duplicated_blocks) ?? 0,
        duplicatedFiles: toNum(measureMap.duplicated_files) ?? 0,
        techDebtMinutes: toNum(measureMap.sqale_index) ?? 0,
        reliabilityRating: ratingToLetter(measureMap.reliability_rating),
        securityRating: ratingToLetter(measureMap.security_rating),
        maintainabilityRating: ratingToLetter(measureMap.sqale_rating),
        linesOfCode: toNum(measureMap.ncloc) ?? 0,
      };

      const newCodeMetrics = {
        bugs: toNum(measureMap.new_bugs) ?? 0,
        vulnerabilities: toNum(measureMap.new_vulnerabilities) ?? 0,
        codeSmells: toNum(measureMap.new_code_smells) ?? 0,
        securityHotspots: toNum(measureMap.new_security_hotspots) ?? 0,
        securityHotspotsReviewed: toNum(
          measureMap.new_security_hotspots_reviewed
        ),
        coverage: toNum(measureMap.new_coverage),
        duplication: toNum(measureMap.new_duplicated_lines_density),
        duplicatedLines: toNum(measureMap.new_duplicated_lines) ?? 0,
        duplicatedBlocks: overallMetrics.duplicatedBlocks,
        duplicatedFiles: overallMetrics.duplicatedFiles,
        newLines: toNum(measureMap.new_lines) ?? 0,
        techDebtMinutes: toNum(measureMap.new_technical_debt) ?? 0,
        reliabilityRating: ratingToLetter(measureMap.new_reliability_rating),
        securityRating: ratingToLetter(measureMap.new_security_rating),
        maintainabilityRating: ratingToLetter(
          measureMap.new_maintainability_rating
        ),
        linesOfCode: overallMetrics.linesOfCode,
      };

      const qgStatusObj =
        qgRes.status === 'fulfilled' ? qgRes.value?.projectStatus || null : null;

      const qualityGate = {
        status: qgStatusObj?.status || 'NONE',
        conditions: Array.isArray(qgStatusObj?.conditions)
          ? qgStatusObj.conditions.map((c) => ({
              status: c.status,
              metricKey: c.metricKey,
              comparator: c.comparator,
              errorThreshold: c.errorThreshold,
              actualValue: c.actualValue,
            }))
          : [],
        period: qgStatusObj?.period || null,
      };

      const branches =
        branchesRes.status === 'fulfilled' &&
        Array.isArray(branchesRes.value?.branches)
          ? branchesRes.value.branches
              .map((b) => ({
                name: b.name,
                isMain: Boolean(b.isMain),
                type: b.type || 'BRANCH',
                analysisDate: b.analysisDate || null,
                qualityGate: b.status?.qualityGateStatus || 'NONE',
              }))
              .sort((a, b) => Number(b.isMain) - Number(a.isMain))
          : [];

      const activeBranch =
        branchParam ||
        branches.find((b) => b.isMain)?.name ||
        branches[0]?.name ||
        '';

      const dashboardUrl = `${sonarCfg.url}/dashboard?id=${encodeURIComponent(
        projectKeyParam
      )}${activeBranch ? `&branch=${encodeURIComponent(activeBranch)}` : ''}`;

      const rawIssues =
        issuesRes.status === 'fulfilled' &&
        Array.isArray(issuesRes.value?.issues)
          ? issuesRes.value.issues
          : [];
      const issuesTotal =
        issuesRes.status === 'fulfilled'
          ? issuesRes.value?.total ?? rawIssues.length
          : 0;

      const extractShortFilePath = (componentKey) => {
        if (!componentKey) return '';
        const idx = componentKey.indexOf(':');
        return idx >= 0 ? componentKey.slice(idx + 1) : componentKey;
      };

      const issues = rawIssues.map((iss) => ({
        key: iss.key,
        rule: iss.rule || '',
        severity: iss.severity || 'MAJOR',
        type: iss.type || 'CODE_SMELL',
        message: iss.message || '',
        filePath: extractShortFilePath(iss.component),
        line: iss.line || iss.textRange?.startLine || null,
        effort: iss.effort || iss.debt || '',
        author: iss.author || '',
        status: iss.status || 'OPEN',
        creationDate: iss.creationDate || null,
        tags: Array.isArray(iss.tags) ? iss.tags : [],
        url: `${sonarCfg.url}/project/issues?id=${encodeURIComponent(
          projectKeyParam
        )}&open=${encodeURIComponent(iss.key)}${
          activeBranch ? `&branch=${encodeURIComponent(activeBranch)}` : ''
        }`,
      }));

      const rawHotspots =
        hotspotsRes.status === 'fulfilled' &&
        Array.isArray(hotspotsRes.value?.hotspots)
          ? hotspotsRes.value.hotspots
          : [];
      const hotspotsTotal =
        hotspotsRes.status === 'fulfilled'
          ? hotspotsRes.value?.paging?.total ?? rawHotspots.length
          : 0;

      const hotspots = rawHotspots.map((hs) => ({
        key: hs.key,
        message: hs.message || '',
        vulnerabilityProbability: hs.vulnerabilityProbability || 'MEDIUM',
        securityCategory: hs.securityCategory || '',
        filePath: extractShortFilePath(hs.component),
        line: hs.line || null,
        author: hs.author || '',
        creationDate: hs.creationDate || null,
        status: hs.status || 'TO_REVIEW',
        url: `${sonarCfg.url}/security_hotspots?id=${encodeURIComponent(
          projectKeyParam
        )}&hotspots=${encodeURIComponent(hs.key)}${
          activeBranch ? `&branch=${encodeURIComponent(activeBranch)}` : ''
        }`,
      }));

      const rawDupComponents =
        duplicationsRes.status === 'fulfilled' &&
        Array.isArray(duplicationsRes.value?.components)
          ? duplicationsRes.value.components
          : [];

      const duplicatedFilesList = rawDupComponents
        .map((comp) => {
          const mMap = {};
          for (const m of comp.measures || []) {
            if (!m?.metric) continue;
            const pVal =
              m.period?.value ??
              (Array.isArray(m.periods) && m.periods[0]?.value);
            mMap[m.metric] =
              m.value !== undefined && m.value !== null ? m.value : pVal;
          }
          const overallDensity = toNum(mMap.duplicated_lines_density) ?? 0;
          const overallLines = toNum(mMap.duplicated_lines) ?? 0;
          const newDensity = toNum(mMap.new_duplicated_lines_density) ?? 0;
          const newLines = toNum(mMap.new_duplicated_lines) ?? 0;
          const density = modeParam === 'new' ? newDensity : overallDensity;
          const lines = modeParam === 'new' ? newLines : overallLines;
          return {
            key: comp.key,
            name: comp.name || extractShortFilePath(comp.key),
            path: comp.path || extractShortFilePath(comp.key),
            language: comp.language || '',
            duplicatedDensity: density,
            duplicatedLines: lines,
            duplicatedBlocks: toNum(mMap.duplicated_blocks) ?? 0,
            linesOfCode: toNum(mMap.ncloc) ?? 0,
            overallDuplicatedDensity: overallDensity,
            overallDuplicatedLines: overallLines,
            url: `${sonarCfg.url}/code?id=${encodeURIComponent(
              projectKeyParam
            )}&selected=${encodeURIComponent(comp.key)}${
              activeBranch ? `&branch=${encodeURIComponent(activeBranch)}` : ''
            }`,
          };
        })
        .filter((f) => f.duplicatedDensity > 0 || f.duplicatedLines > 0)
        .sort(
          (a, b) =>
            b.duplicatedDensity - a.duplicatedDensity ||
            b.duplicatedLines - a.duplicatedLines
        );

      sendJson(res, 200, {
        configured: true,
        sonarUrl: sonarCfg.url,
        organization: sonarCfg.org,
        projectKey: projectKeyParam,
        projectName,
        branch: activeBranch,
        mode: modeParam,
        dashboardUrl,
        lastAnalysisDate:
          branches.find((b) => b.name === activeBranch)?.analysisDate ||
          qualityGate.period?.date ||
          null,
        branches,
        qualityGate,
        metrics: {
          overall: overallMetrics,
          newCode: newCodeMetrics,
        },
        issues,
        issuesTotal,
        hotspots,
        hotspotsTotal,
        duplications: duplicatedFilesList,
        duplicationsTotal:
          modeParam === 'new'
            ? duplicatedFilesList.length
            : overallMetrics.duplicatedFiles || duplicatedFilesList.length,
      });
      return;
    } catch (sonarErr) {
      const isTimeout = sonarErr?.name === 'AbortError';
      sendJson(res, isTimeout ? 504 : sonarErr?.status || 502, {
        error: isTimeout
          ? 'SonarCloud Gateway Timeout (504): Unable to reach SonarCloud in time.'
          : sonarErr?.message || 'Failed to fetch data from SonarCloud.',
      });
      return;
    }
  }

  // Figma / FigJam Semantic Importer for Card Studio (Strictly restricted to valid Access Code sessions)
  if (
    (route === '/figma' || route === '/figjam') &&
    (req.method === 'GET' || req.method === 'POST')
  ) {
    if (!isAccessCodeEnabled()) {
      sendJson(res, 403, {
        error: 'FigJam import is only available when Access Code login is enabled.',
      });
      return;
    }

    const accessCodeHeader = String(req.headers['x-access-code'] || '').trim();
    const hasValidCode = await verifyAccessCode(accessCodeHeader);
    if (!hasValidCode) {
      sendJson(res, 403, {
        error: 'FigJam import is restricted to Access Code login sessions.',
      });
      return;
    }

    const figmaToken = String(
      process.env.FIGMA_ACCESS_TOKEN || process.env.FIGMA_TOKEN || ''
    ).trim();
    const allowedKeysRaw = String(
      process.env.FIGMA_ALLOWED_FILE_KEYS || ''
    ).trim();
    const allowedFileKeys = allowedKeysRaw
      ? allowedKeysRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    const getFigmaParam = (name) =>
      req.query?.[name] || parsedUrl.searchParams.get(name) || '';

    if (req.method === 'GET' && getFigmaParam('action') === 'status') {
      sendJson(res, 200, {
        configured: Boolean(figmaToken),
        allowlistEnabled: allowedFileKeys.length > 0,
        allowedCount: allowedFileKeys.length,
      });
      return;
    }

    if (!figmaToken) {
      sendJson(res, 200, {
        configured: false,
        allowlistEnabled: allowedFileKeys.length > 0,
      });
      return;
    }

    try {
      const body = req.method === 'POST' ? await readJsonBody(req) : {};
      const rawUrl = String(body.url || getFigmaParam('url') || '').trim();
      const parsedLink = parseFigmaUrl(rawUrl);

      if (!parsedLink.ok) {
        sendJson(res, 400, { error: parsedLink.error });
        return;
      }

      const { fileKey, nodeId } = parsedLink;

      // Enforce allowlist so personal Figma PAT cannot be used to read unrelated/private files
      if (
        allowedFileKeys.length > 0 &&
        !allowedFileKeys.includes(fileKey)
      ) {
        sendJson(res, 403, {
          error: `FigJam file (${fileKey}) is not in the allowed list (FIGMA_ALLOWED_FILE_KEYS). Please add this File Key in .env / Vercel first.`,
        });
        return;
      }

      const forceRefresh =
        Boolean(body.forceRefresh) ||
        String(getFigmaParam('forceRefresh') || '').toLowerCase() === 'true';
      const cacheKey = `${fileKey}:${nodeId}`;
      const cachedEntry = !forceRefresh ? figmaNodeCache.get(cacheKey) : null;
      if (cachedEntry && Date.now() - cachedEntry.cachedAt < FIGMA_CACHE_TTL_MS) {
        sendJson(res, 200, { ...cachedEntry.data, fromCache: true });
        return;
      }

      const figmaApiUrl = `https://api.figma.com/v1/files/${encodeURIComponent(
        fileKey
      )}/nodes?ids=${encodeURIComponent(nodeId)}`;

      let upstream = await fetchWithTimeout(
        figmaApiUrl,
        {
          headers: {
            'X-Figma-Token': figmaToken,
            Accept: 'application/json',
          },
        },
        25000
      );

      // Auto-retry once ONLY if Figma asks for a very short Retry-After (<= 4s)
      if (upstream.status === 429) {
        const shortRetry = Number(upstream.headers.get('retry-after') || 0);
        if (Number.isFinite(shortRetry) && shortRetry > 0 && shortRetry <= 4) {
          await sleep(shortRetry * 1000);
          upstream = await fetchWithTimeout(
            figmaApiUrl,
            {
              headers: {
                'X-Figma-Token': figmaToken,
                Accept: 'application/json',
              },
            },
            25000
          );
        }
      }

      const payload = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        let msg = payload?.err || payload?.message || `Figma API error (${upstream.status})`;
        if (upstream.status === 403) {
          msg =
            'Figma Token lacks access to this file or has expired (check FIGMA_ACCESS_TOKEN with File content: Read-only scope).';
        } else if (upstream.status === 404) {
          msg = 'File or Node ID not found on Figma/FigJam. Please verify the link.';
        } else if (upstream.status === 429) {
          const retryAfterSec = Number(upstream.headers.get('retry-after') || 0);
          const planTier = upstream.headers.get('x-figma-plan-tier') || '';
          const limitType = upstream.headers.get('x-figma-rate-limit-type') || '';

          const formatWait = (sec) => {
            if (!Number.isFinite(sec) || sec <= 0) return '';
            if (sec < 60) return `${Math.ceil(sec)}s`;
            if (sec < 3600) return `${Math.ceil(sec / 60)}m`;
            if (sec < 86400) return `${(sec / 3600).toFixed(1).replace(/\.0$/, '')}h`;
            return `${Math.ceil(sec / 86400)}d`;
          };

          const waitLabel = formatWait(retryAfterSec);
          const metaParts = [
            planTier ? `plan: ${planTier}` : '',
            limitType ? `tier: ${limitType}` : '',
            waitLabel ? `wait ~${waitLabel}` : '',
          ].filter(Boolean);
          const metaStr = metaParts.length > 0 ? ` (${metaParts.join(' · ')})` : '';

          if (limitType === 'low' || retryAfterSec > 3600) {
            msg = `Figma API quota exceeded for this account (429)${metaStr} — Starter / View / Collab Figma seats have strict monthly REST API limits. Export the Section as PDF or PNG and upload it instead.`;
          } else {
            msg = `Figma API rate limit reached (429)${metaStr}. Please wait a moment and try again, or export the Section as PDF/PNG and upload it instead.`;
          }
        }
        sendJson(res, upstream.status, {
          error: msg,
          retryAfterSec: Number(upstream.headers.get('retry-after') || 0) || null,
          planTier: upstream.headers.get('x-figma-plan-tier') || null,
          rateLimitType: upstream.headers.get('x-figma-rate-limit-type') || null,
        });
        return;
      }

      const nodeEntry =
        payload?.nodes?.[nodeId] ||
        Object.values(payload?.nodes || {})[0] ||
        null;

      if (!nodeEntry || !nodeEntry.document) {
        sendJson(res, 404, {
          error: `Section/Node (${nodeId}) not found in this file. Right-click the Section in FigJam → Copy link to selection and try again.`,
        });
        return;
      }

      const parsed = parseFigJamNodeTree(nodeEntry.document);

      const responseData = {
        configured: true,
        fileName: payload?.name || 'FigJam Board',
        fileKey,
        nodeId,
        rootName: nodeEntry.document.name || 'Selection',
        rootType: nodeEntry.document.type || 'SECTION',
        sourceUrl: rawUrl,
        lastModified: payload?.lastModified || null,
        stats: parsed.stats,
        extractedMarkdown: parsed.markdown,
        truncated: parsed.truncated,
      };

      // Cache successful response to save Figma API quota
      if (figmaNodeCache.size > 30) {
        const oldestKey = figmaNodeCache.keys().next().value;
        figmaNodeCache.delete(oldestKey);
      }
      figmaNodeCache.set(cacheKey, { data: responseData, cachedAt: Date.now() });

      sendJson(res, 200, responseData);
      return;
    } catch (figmaErr) {
      const isTimeout = figmaErr?.name === 'AbortError';
      sendJson(res, isTimeout ? 504 : 500, {
        error: isTimeout
          ? 'Figma API Timeout (504): This Section is too large. Try selecting a smaller sub-section and copy its link.'
          : figmaErr?.message || 'Failed to fetch data from FigJam.',
      });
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
      sonarConfigured: resolveSonarConfig().configured,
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
        jsonMode = false,
        maxTokens = null,
        reasoningEffort = '',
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
            ? 'OPENAI_API_KEY or AI_API_KEY'
            : effectiveProvider === 'claude'
            ? 'ANTHROPIC_API_KEY or AI_API_KEY'
            : effectiveProvider === 'gemini'
            ? 'GEMINI_API_KEY or AI_API_KEY'
            : 'AI_API_KEY, GROQ_API_KEY, or DEEPSEEK_API_KEY';
        sendJson(res, 400, {
          error: `API Key not found for ${effectiveProvider} (please enter it in AI Settings or set ${keyHint} in .env).`,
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
            'Unable to parse response from Claude.',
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
            ...(jsonMode || maxTokens
              ? {
                  generationConfig: {
                    ...(jsonMode
                      ? { responseMimeType: 'application/json', temperature: 0.2 }
                      : {}),
                    ...(maxTokens ? { maxOutputTokens: Number(maxTokens) } : {}),
                  },
                }
              : {}),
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
            'Unable to parse response from Gemini.',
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
              `${systemInstruction}\n\n---\nUser request: ${userPrompt}`
            ),
          },
        ];
      };

      const isGemmaModel = (effectiveModel || '').toLowerCase().includes('gemma');
      const requestedEffort = String(reasoningEffort || '').trim().toLowerCase();
      const wantReasoningEffort = Boolean(jsonMode || requestedEffort);
      const effortValue = requestedEffort || 'low';

      const buildOpenAiBody = ({
        useSystemRole,
        useJsonFormat,
        useReasoningEffort,
        tokensLimit,
      }) => ({
        model: effectiveModel || 'gpt-4o-mini',
        messages: buildChatMessages(useSystemRole),
        ...(useJsonFormat ? { response_format: { type: 'json_object' } } : {}),
        ...(useReasoningEffort ? { reasoning_effort: effortValue } : {}),
        ...(jsonMode || requestedEffort ? { temperature: 0.2 } : {}),
        ...(tokensLimit ? { max_tokens: Number(tokensLimit) } : {}),
      });

      const requestedTokens = maxTokens ? Number(maxTokens) : null;
      const attemptConfigs = jsonMode
        ? [
            {
              useSystemRole: !isGemmaModel,
              useJsonFormat: true,
              useReasoningEffort: true,
              tokensLimit: requestedTokens,
            },
            {
              useSystemRole: !isGemmaModel,
              useJsonFormat: true,
              useReasoningEffort: false,
              tokensLimit: requestedTokens,
            },
            {
              useSystemRole: !isGemmaModel,
              useJsonFormat: false,
              useReasoningEffort: false,
              tokensLimit: requestedTokens,
            },
            {
              useSystemRole: false,
              useJsonFormat: false,
              useReasoningEffort: false,
              tokensLimit: null,
            },
          ]
        : [
            ...(wantReasoningEffort
              ? [
                  {
                    useSystemRole: !isGemmaModel,
                    useJsonFormat: false,
                    useReasoningEffort: true,
                    tokensLimit: requestedTokens,
                  },
                ]
              : []),
            {
              useSystemRole: !isGemmaModel,
              useJsonFormat: false,
              useReasoningEffort: false,
              tokensLimit: requestedTokens,
            },
            ...(!isGemmaModel
              ? [
                  {
                    useSystemRole: false,
                    useJsonFormat: false,
                    useReasoningEffort: false,
                    tokensLimit: requestedTokens,
                  },
                ]
              : []),
          ];

      let upstreamRes = null;
      for (let i = 0; i < attemptConfigs.length; i++) {
        upstreamRes = await fetchWithTimeout(
          chatEndpoint,
          {
            method: 'POST',
            headers,
            body: JSON.stringify(buildOpenAiBody(attemptConfigs[i])),
          },
          55000
        );
        // Only fall back to simpler payload shapes when gateway returns 400/422 (unsupported param)
        if (
          upstreamRes.ok ||
          (upstreamRes.status !== 400 && upstreamRes.status !== 422)
        ) {
          break;
        }
      }

      const data = await upstreamRes.json().catch(() => ({}));
      if (!upstreamRes.ok) {
        sendJson(res, upstreamRes.status, {
          error: formatAiUpstreamError(upstreamRes.status, data, 'AI'),
        });
        return;
      }

      const firstChoice = data.choices?.[0] || {};
      const replyText =
        firstChoice?.message?.content ||
        firstChoice?.text ||
        data.reply ||
        data.output ||
        'Unable to parse response from the AI provider.';

      sendJson(res, 200, {
        reply: replyText,
        finishReason: firstChoice?.finish_reason || null,
        usage: data.usage || null,
      });
      return;
    } catch (aiErr) {
      const isTimeout = aiErr?.name === 'AbortError';
      sendJson(res, isTimeout ? 504 : 500, {
        error: isTimeout
          ? 'AI Gateway Timeout (504): The AI provider responded too slowly. Please try again or switch Provider/Model in AI settings.'
          : aiErr.message || 'Unable to connect to the specified AI endpoint.',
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
          'AZURE_DEVOPS_PAT not found in server .env. Please set AZURE_DEVOPS_PAT in .env to use Access Code login.',
      });
      return;
    }
    sendJson(res, 401, {
      error:
        'Please sign in with Organization, Project, and Personal Access Token (PAT).',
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

    if (route === '/wiki') {
      // If using server-side PAT (no x-ado-pat header), enforce valid Access Code
      if (!req.headers['x-ado-pat']) {
        if (!isAccessCodeEnabled() || !(await verifyAccessCode(accessCodeHeader))) {
          sendJson(res, 403, {
            error: 'Unauthorized access to Azure DevOps Wiki. Please sign in with a valid Access Code.',
          });
          return;
        }
      }

      const wikiAction = String(getParam('action') || 'list').trim().toLowerCase();
      const wikiId = String(getParam('wikiId') || '').trim();
      const baseWikiApi = `https://dev.azure.com/${encodeURIComponent(
        org
      )}/${encodeURIComponent(project)}/_apis/wiki/wikis`;

      try {
        // 1. List available Wikis in this Azure DevOps project
        if (wikiAction === 'list' || !wikiId) {
          const data = await adoFetch(`${baseWikiApi}?api-version=7.1`);
          const wikis = (data.value || []).map((w) => ({
            id: w.id,
            name: w.name,
            type: w.type || 'projectWiki',
            remoteUrl: w.remoteUrl || '',
          }));
          sendJson(res, 200, { wikis });
          return;
        }

        // 2. List all pages in a Wiki (flattened tree)
        if (wikiAction === 'pages') {
          const data = await adoFetch(
            `${baseWikiApi}/${encodeURIComponent(
              wikiId
            )}/pages?path=%2F&recursionLevel=full&api-version=7.1`
          );

          const pages = [];
          const flatten = (node, depth = 0) => {
            if (!node) return;
            const p = node.path || '/';
            if (p && p !== '/') {
              const segs = p.split('/').filter(Boolean);
              pages.push({
                path: p,
                title: segs[segs.length - 1] || p,
                depth: Math.max(0, depth - 1),
                isParentPage: Boolean(node.isParentPage || node.subPages?.length),
                remoteUrl: node.remoteUrl || '',
              });
            }
            if (Array.isArray(node.subPages)) {
              for (const child of node.subPages) {
                flatten(child, depth + 1);
              }
            }
          };
          flatten(data, 0);

          sendJson(res, 200, { wikiId, pages });
          return;
        }

        // 3. Fetch Markdown content of one or multiple selected Wiki pages
        if (wikiAction === 'content') {
          const rawPaths = String(
            getParam('paths') || getParam('path') || ''
          ).trim();
          const pathList = rawPaths
            .split('||')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 12);

          if (pathList.length === 0) {
            sendJson(res, 400, { error: 'Please select at least 1 Wiki page.' });
            return;
          }

          const fetched = await mapWithConcurrency(pathList, 4, async (pagePath) => {
            const pageData = await adoFetch(
              `${baseWikiApi}/${encodeURIComponent(
                wikiId
              )}/pages?path=${encodeURIComponent(
                pagePath
              )}&includeContent=true&api-version=7.1`
            );
            return {
              path: pageData.path || pagePath,
              content: String(pageData.content || '').trim(),
              remoteUrl: pageData.remoteUrl || '',
            };
          });

          const combinedMarkdown = fetched
            .filter((p) => p.content)
            .map((p) => `## Azure Wiki: ${p.path}\n${p.content}`)
            .join('\n\n---\n\n');

          sendJson(res, 200, {
            wikiId,
            pages: fetched,
            combinedMarkdown,
          });
          return;
        }

        sendJson(res, 400, { error: 'Invalid wiki action' });
        return;
      } catch (wikiErr) {
        const msg = String(wikiErr?.message || '');
        if (msg.includes('401') || msg.includes('403') || msg.includes('authenticate')) {
          sendJson(res, 403, {
            error:
              'Current PAT lacks permission to read Azure DevOps Wiki. Please ensure "Wiki: Read" scope is enabled in AZURE_DEVOPS_PAT.',
          });
          return;
        }
        sendJson(res, 502, {
          error: msg || 'Unable to fetch data from Azure DevOps Wiki.',
        });
        return;
      }
    }

    if (route === '/repo-map') {
      // Enforce valid Access Code when using server-side PAT
      if (!req.headers['x-ado-pat']) {
        if (!isAccessCodeEnabled() || !(await verifyAccessCode(accessCodeHeader))) {
          sendJson(res, 403, {
            error: 'Unauthorized access to Git Repository. Please sign in with a valid Access Code.',
          });
          return;
        }
      }

      const repoAction = String(getParam('action') || 'list').trim().toLowerCase();
      const repoId = String(getParam('repoId') || '').trim();
      const baseGitApi = `https://dev.azure.com/${encodeURIComponent(
        org
      )}/${encodeURIComponent(project)}/_apis/git/repositories`;

      try {
        // 1. List all Git repositories in project
        if (repoAction === 'list' || !repoId) {
          const data = await adoFetch(`${baseGitApi}?api-version=7.1`);
          const repos = (data.value || [])
            .filter((r) => !r.isDisabled)
            .map((r) => ({
              id: r.id,
              name: r.name,
              defaultBranch: String(r.defaultBranch || '').replace(/^refs\/heads\//, ''),
              webUrl: r.webUrl || '',
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
          sendJson(res, 200, { repos });
          return;
        }

        // 2. Fetch 100% complete deterministic module-grouped folder & file structure (+ Tech Stack extraction)
        if (repoAction === 'tree') {
          const itemsData = await adoFetch(
            `${baseGitApi}/${encodeURIComponent(
              repoId
            )}/items?recursionLevel=Full&includeContentMetadata=false&api-version=7.1`
          );

          const rawItems = Array.isArray(itemsData.value) ? itemsData.value : [];

          const IGNORE_DIR_REGEX =
            /(^|\/)(node_modules|\.git|\.github|\.vscode|\.idea|dist|build|out|\.next|\.nuxt|coverage|Pods|DerivedData|\.gradle|gradle|\.dart_tool|__pycache__|venv|\.venv|vendor|target|bin|obj|assets|images|img|fonts|drawable[^/]*|mipmap[^/]*|values[^/]*|color[^/]*|anim|animator|menu|interpolator|raw|locales|i18n|__mocks__|__tests__|test|tests|androidTest|unitTest|generated|migrations|fixtures|storybook|\.storybook|[^/]+\.xcassets|[^/]+\.xcodeproj|[^/]+\.xcworkspace|[^/]+\.lproj)(\/|$)/i;
          const SOURCE_EXT_REGEX =
            /\.(ts|tsx|js|jsx|mjs|cjs|kt|kts|java|swift|m|h|dart|py|go|cs|vue|svelte|rb|php|rs|sql|graphql|proto)$/i;
          const IGNORE_FILE_REGEX =
            /(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|Podfile\.lock|composer\.lock|Cargo\.lock|\.min\.(js|css)|\.map|\.d\.ts|\.g\.dart|\.freezed\.dart|\.pb\.go|\.generated\.)/i;
          const MANIFEST_NAMES = new Set([
            'package.json',
            'pubspec.yaml',
            'settings.gradle',
            'settings.gradle.kts',
            'build.gradle',
            'build.gradle.kts',
            'pom.xml',
            'go.mod',
            'requirements.txt',
            'pyproject.toml',
            'readme.md',
          ]);

          const folderFilesMap = new Map(); // folderPath -> string[] (filenames)
          const allFilePaths = [];
          const extCounts = new Map();
          const manifestPaths = [];
          const docFiles = [];
          let totalSourceFiles = 0;

          for (const item of rawItems) {
            const p = String(item?.path || '').replace(/^\/+/, '');
            if (!p) continue;
            if (IGNORE_DIR_REGEX.test(p)) continue;

            if (item.isFolder) {
              continue;
            }

            const segs = p.split('/');
            const fileName = segs[segs.length - 1] || '';
            const lowerName = fileName.toLowerCase();
            if (IGNORE_FILE_REGEX.test(lowerName)) continue;

            if (MANIFEST_NAMES.has(lowerName) && segs.length <= 2) {
              manifestPaths.push(p);
            }

            if (
              (lowerName.endsWith('.md') ||
                lowerName.endsWith('.markdown') ||
                lowerName.endsWith('.txt')) &&
              lowerName !== 'license.txt' &&
              lowerName !== 'license.md'
            ) {
              docFiles.push({
                path: p,
                name: fileName,
                depth: segs.length,
                isReadme: lowerName.startsWith('readme'),
              });
            }

            if (SOURCE_EXT_REGEX.test(lowerName)) {
              totalSourceFiles++;
              allFilePaths.push(p);
              const ext = lowerName.includes('.')
                ? lowerName.slice(lowerName.lastIndexOf('.'))
                : '';
              if (ext) extCounts.set(ext, (extCounts.get(ext) || 0) + 1);
              const folderKey =
                segs.length > 1 ? segs.slice(0, -1).join('/') : '(root)';
              if (!folderFilesMap.has(folderKey)) {
                folderFilesMap.set(folderKey, []);
              }
              folderFilesMap.get(folderKey).push(fileName);
            }
          }

          const sortedFolders = Array.from(folderFilesMap.entries())
            .filter(([, files]) => files.length > 0)
            .sort(([a], [b]) => a.localeCompare(b));

          // Detect common single-wrapper source root (e.g. "src", "lib", "app/src/main/java/com/company/app")
          const nonRootFolders = sortedFolders
            .map(([f]) => f)
            .filter((f) => f !== '(root)');
          const rootPrefixSegs = [];
          if (nonRootFolders.length > 1) {
            for (let depth = 0; depth < 7; depth++) {
              const counts = new Map();
              for (const f of nonRootFolders) {
                const seg = f.split('/')[depth];
                if (!seg) continue;
                counts.set(seg, (counts.get(seg) || 0) + 1);
              }
              let topSeg = '';
              let topCount = 0;
              for (const [seg, cnt] of counts.entries()) {
                if (cnt > topCount) {
                  topSeg = seg;
                  topCount = cnt;
                }
              }
              if (topSeg && topCount / nonRootFolders.length >= 0.8) {
                rootPrefixSegs.push(topSeg);
              } else {
                break;
              }
            }
          }
          const sourceRoot = rootPrefixSegs.join('/');

          // Group EVERY folder into clean selectable modules
          const FEATURE_CONTAINERS = new Set([
            'feature',
            'features',
            'module',
            'modules',
            'screen',
            'screens',
            'page',
            'pages',
            'ui',
            'domain',
            'data',
            'presentation',
          ]);

          const modulesMap = new Map(); // moduleKey -> { id, label, folderCount, fileCount, lines: [] }
          for (const [folder, files] of sortedFolders) {
            files.sort((a, b) => a.localeCompare(b));
            let relFolder = folder;
            if (sourceRoot && folder.startsWith(`${sourceRoot}/`)) {
              relFolder = folder.slice(sourceRoot.length + 1);
            } else if (sourceRoot && folder === sourceRoot) {
              relFolder = '(root)';
            }

            const relSegs =
              relFolder === '(root)' ? ['(root)'] : relFolder.split('/').filter(Boolean);

            let modId = relSegs[0] || '(root)';
            if (
              relSegs.length >= 2 &&
              FEATURE_CONTAINERS.has(relSegs[0].toLowerCase())
            ) {
              modId = `${relSegs[0]}/${relSegs[1]}`;
            }

            if (!modulesMap.has(modId)) {
              modulesMap.set(modId, {
                id: modId,
                label: modId,
                folderCount: 0,
                fileCount: 0,
                folders: [],
                lines: [],
              });
            }
            const mod = modulesMap.get(modId);
            mod.folderCount++;
            mod.fileCount += files.length;
            const displayPath = relFolder === '(root)' ? '(root)' : `${relFolder}/`;
            mod.folders.push({ path: displayPath, files });
            mod.lines.push(`- ${displayPath} (${files.length}): ${files.join(', ')}`);
          }

          const modules = Array.from(modulesMap.values()).sort((a, b) => {
            if (a.id === '(root)') return -1;
            if (b.id === '(root)') return 1;
            return a.label.localeCompare(b.label);
          });

          // Extract deterministic Tech Stack summary from manifests + file extensions
          const EXT_LANG = {
            '.kt': 'Kotlin',
            '.java': 'Java',
            '.ts': 'TypeScript',
            '.tsx': 'TypeScript/React',
            '.js': 'JavaScript',
            '.jsx': 'JavaScript/React',
            '.dart': 'Dart/Flutter',
            '.swift': 'Swift',
            '.cs': 'C#/.NET',
            '.go': 'Go',
            '.py': 'Python',
            '.vue': 'Vue',
            '.php': 'PHP',
            '.rb': 'Ruby',
          };
          const detectedLangs = Array.from(extCounts.entries())
            .filter(([ext]) => EXT_LANG[ext])
            .sort((a, b) => b[1] - a[1])
            .slice(0, 4)
            .map(([ext, cnt]) => `${EXT_LANG[ext]} (${cnt} files)`);

          const techStackLines = [];
          if (detectedLangs.length > 0) {
            techStackLines.push(`- Languages: ${detectedLangs.join(', ')}`);
          }

          const candidateManifests = [
            manifestPaths.find((p) => p.toLowerCase().endsWith('package.json')),
            manifestPaths.find((p) => p.toLowerCase().endsWith('pubspec.yaml')),
            manifestPaths.find((p) => p.toLowerCase().includes('settings.gradle')),
            manifestPaths.find((p) => p.toLowerCase().endsWith('go.mod')),
            manifestPaths.find((p) => p.toLowerCase().endsWith('requirements.txt')),
          ]
            .filter(Boolean)
            .slice(0, 2);

          for (const mPath of candidateManifests) {
            try {
              const rawRes = await fetchWithTimeout(
                `${baseGitApi}/${encodeURIComponent(
                  repoId
                )}/items?path=${encodeURIComponent(
                  '/' + mPath
                )}&api-version=7.1`,
                {
                  headers: {
                    Authorization:
                      'Basic ' + Buffer.from(':' + pat).toString('base64'),
                    Accept: 'text/plain',
                  },
                },
                10000
              );
              if (!rawRes.ok) continue;
              const txt = await rawRes.text();
              const lower = mPath.toLowerCase();
              if (lower.endsWith('package.json')) {
                try {
                  const pkg = JSON.parse(txt);
                  const deps = Object.keys(pkg.dependencies || {});
                  const devDeps = Object.keys(pkg.devDependencies || {});
                  if (deps.length > 0) {
                    techStackLines.push(
                      `- Dependencies (${mPath}): ${deps.slice(0, 25).join(', ')}`
                    );
                  }
                  if (devDeps.length > 0) {
                    techStackLines.push(
                      `- Dev/Build Tools: ${devDeps.slice(0, 12).join(', ')}`
                    );
                  }
                } catch {
                  // ignore
                }
              } else if (lower.includes('settings.gradle')) {
                const includes = Array.from(
                  txt.matchAll(/include\s*\(?\s*['"]([^'"]+)['"]/g)
                ).map((m) => m[1]);
                if (includes.length > 0) {
                  techStackLines.push(
                    `- Gradle Modules (${mPath}): ${includes.join(', ')}`
                  );
                }
              } else if (lower.endsWith('pubspec.yaml')) {
                const depMatch = txt.match(/dependencies:\s*([\s\S]*?)(\n\w+:|$)/);
                if (depMatch?.[1]) {
                  const pkgs = depMatch[1]
                    .split('\n')
                    .map((l) => l.match(/^\s{2}([a-zA-Z0-9_]+):/)?.[1])
                    .filter(Boolean);
                  if (pkgs.length > 0) {
                    techStackLines.push(
                      `- Flutter/Dart Packages: ${pkgs.slice(0, 25).join(', ')}`
                    );
                  }
                }
              } else if (lower.endsWith('requirements.txt')) {
                const pkgs = txt
                  .split('\n')
                  .map((l) => l.trim().split(/[=<>!~]/)[0])
                  .filter((l) => l && !l.startsWith('#'));
                if (pkgs.length > 0) {
                  techStackLines.push(
                    `- Python Packages: ${pkgs.slice(0, 25).join(', ')}`
                  );
                }
              }
            } catch {
              // non-blocking
            }
          }

          docFiles.sort(
            (a, b) =>
              Number(b.isReadme) - Number(a.isReadme) ||
              a.depth - b.depth ||
              a.path.localeCompare(b.path)
          );

          // Infer primary role of this repository for targeted auto-verification
          const countExts = (exts) =>
            exts.reduce((sum, e) => sum + (extCounts.get(e) || 0), 0);
          const mobileCount = countExts(['.kt', '.kts', '.java', '.swift', '.dart', '.m', '.h']);
          const frontendCount = countExts(['.tsx', '.jsx', '.vue', '.svelte']);
          const backendCount = countExts(['.go', '.py', '.cs', '.rb', '.php', '.rs', '.sql']);
          let detectedRole = 'ALL';
          if (mobileCount > frontendCount && mobileCount > backendCount && mobileCount >= 3) {
            detectedRole = 'Mobile';
          } else if (frontendCount > mobileCount && frontendCount > backendCount && frontendCount >= 3) {
            detectedRole = 'Frontend';
          } else if (backendCount > mobileCount && backendCount > frontendCount && backendCount >= 3) {
            detectedRole = 'Backend';
          }

          sendJson(res, 200, {
            repoId,
            sourceRoot,
            detectedRole,
            folderCount: sortedFolders.length,
            totalSourceFiles,
            techStackLines,
            modules,
            allFilePaths,
            docFiles: docFiles.slice(0, 60).map(({ path: dp, name }) => ({
              path: dp,
              name,
            })),
          });
          return;
        }

        // 3. Fetch raw text/markdown/source content of selected files (doc files or code verification)
        if (repoAction === 'file' || repoAction === 'files') {
          const rawPaths = String(
            getParam('paths') || getParam('path') || ''
          ).trim();
          const maxCharsPerFile = Math.min(
            14000,
            Math.max(2000, Number(getParam('maxChars')) || 14000)
          );
          const pathList = rawPaths
            .split('||')
            .map((s) => s.trim().replace(/^\/+/, ''))
            .filter(Boolean)
            .slice(0, 10);

          if (pathList.length === 0) {
            sendJson(res, 400, { error: 'Please select at least 1 file.' });
            return;
          }

          const fetched = await mapWithConcurrency(pathList, 5, async (filePath) => {
            const rawRes = await fetchWithTimeout(
              `${baseGitApi}/${encodeURIComponent(
                repoId
              )}/items?path=${encodeURIComponent(
                '/' + filePath
              )}&api-version=7.1`,
              {
                headers: {
                  Authorization:
                    'Basic ' + Buffer.from(':' + pat).toString('base64'),
                  Accept: 'text/plain',
                },
              },
              12000
            );
            if (!rawRes.ok) {
              return { path: filePath, content: '' };
            }
            const txt = await rawRes.text();
            return {
              path: filePath,
              content: String(txt || '').trim().slice(0, maxCharsPerFile),
            };
          });

          const combinedMarkdown = fetched
            .filter((f) => f.content)
            .map((f) => `### File: ${f.path}\n${f.content}`)
            .join('\n\n---\n\n');

          sendJson(res, 200, {
            repoId,
            files: fetched,
            combinedMarkdown,
          });
          return;
        }

        sendJson(res, 400, { error: 'Invalid repo-map action' });
        return;
      } catch (repoErr) {
        const msg = String(repoErr?.message || '');
        if (msg.includes('401') || msg.includes('403') || msg.includes('authenticate')) {
          sendJson(res, 403, {
            error:
              'Current PAT lacks permission to read Git Repositories. Please ensure "Code: Read" scope is enabled in AZURE_DEVOPS_PAT.',
          });
          return;
        }
        sendJson(res, 502, {
          error: msg || 'Unable to fetch repository structure from Azure DevOps.',
        });
        return;
      }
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
        name: d.name || 'Team Day Off (Azure DevOps)',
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
