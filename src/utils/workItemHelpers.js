import { translate, getIntlLocale } from '../i18n/index.jsx';

export const DONE_STATES = new Set(['Done', 'Closed', 'Resolved', 'Completed']);
export const REVIEW_STATES = new Set(['Code Review', 'In Review']);
export const ACTIVE_STATES = new Set([
  'In Progress',
  'Active',
  'Code Review',
  'Committed',
  'Ready for Test',
  'Testing',
  'In Review',
]);

export function isCodeReviewState(state) {
  if (!state) return false;
  const s = String(state).trim();
  if (REVIEW_STATES.has(s)) return true;
  const lower = s.toLowerCase();
  return lower.includes('review');
}

export function isQaReviewCard(item) {
  if (!item) return false;
  return (
    getWorkItemTypeMeta(item.type).category === 'test' &&
    isCodeReviewState(item.state)
  );
}

export function getDisplayStateLabel(itemOrState, type) {
  if (itemOrState && typeof itemOrState === 'object') {
    if (isQaReviewCard(itemOrState)) return 'QA Review';
    return itemOrState.state || '—';
  }
  const state = itemOrState || '—';
  if (
    type &&
    getWorkItemTypeMeta(type).category === 'test' &&
    isCodeReviewState(state)
  ) {
    return 'QA Review';
  }
  return state;
}

export function getStateCategory(state) {
  if (!state) return 'todo';
  const s = String(state).trim();
  if (DONE_STATES.has(s)) return 'done';
  if (ACTIVE_STATES.has(s) || isCodeReviewState(s)) return 'active';
  if (s === 'Removed') return 'removed';
  return 'todo';
}

// Detailed 4-step status for schedule bars & charts:
// 'todo' | 'in-progress' | 'review' | 'done' | 'removed'
export function getDetailedStateCategory(state) {
  if (!state) return 'todo';
  const s = String(state).trim();
  if (DONE_STATES.has(s)) return 'done';
  if (isCodeReviewState(s)) return 'review';
  if (ACTIVE_STATES.has(s)) return 'in-progress';
  if (s === 'Removed') return 'removed';
  return 'todo';
}

export function isDraftWorkItem(item) {
  if (!item) return false;
  const state = String(item.state || '').trim().toLowerCase();
  const title = String(item.title || '').trim().toLowerCase();
  const tags = Array.isArray(item.tags)
    ? item.tags.map((t) => String(t).toLowerCase())
    : [];
  return (
    state === 'draft' ||
    state === 'new' ||
    state === 'proposed' ||
    state === 'to do' ||
    title.startsWith('[draft]') ||
    title.startsWith('draft:') ||
    title.includes('(draft)') ||
    tags.some((t) => t.includes('draft'))
  );
}

export function getStateBadgeStyle(state) {
  const detail = getDetailedStateCategory(state);
  if (detail === 'done') {
    return 'bg-success-soft text-success-deep border border-success/30';
  }
  if (detail === 'review') {
    return 'bg-warning-soft text-warning-deep border border-warning/30';
  }
  if (detail === 'in-progress') {
    return 'bg-link-bg-soft text-link-deep border border-link/25';
  }
  if (detail === 'removed') {
    return 'bg-error-soft text-error-deep border border-error/20';
  }
  return 'bg-canvas-soft-2 text-body border border-hairline';
}

export function normalizeWorkItemType(type) {
  const raw = String(type || '').trim();
  const lower = raw.toLowerCase();
  if (lower.includes('bug')) return 'Bug';
  return raw || 'Unknown';
}

export function getWorkItemTypeMeta(type) {
  const raw = String(type || '').trim();
  const lower = raw.toLowerCase();

  if (lower.includes('bug')) {
    return {
      category: 'bug',
      shortLabel: 'BUG',
      fullLabel: 'Bug',
      badgeClass: 'bg-error-soft text-error-deep border border-error/30',
      dotClass: 'bg-error',
    };
  }
  if (lower.includes('test')) {
    return {
      category: 'test',
      shortLabel: 'TEST',
      fullLabel: raw.replace(/^axons[-_\s]*/i, ''),
      badgeClass: 'bg-violet-soft text-violet-deep border border-violet/30',
      dotClass: 'bg-violet',
    };
  }
  if (lower === 'task' || lower.includes('task')) {
    return {
      category: 'task',
      shortLabel: 'TASK',
      fullLabel: 'Task',
      badgeClass: 'bg-link-bg-soft text-link-deep border border-link/30',
      dotClass: 'bg-link',
    };
  }
  const isPbi =
    lower === 'product backlog item' ||
    lower === 'user story' ||
    lower === 'requirement' ||
    lower === 'pbi' ||
    lower.includes('backlog item') ||
    lower.includes('user story') ||
    lower.includes('requirement');

  if (isPbi) {
    return {
      category: 'pbi',
      shortLabel: 'PBI',
      fullLabel: 'PBI',
      badgeClass: 'bg-primary text-on-primary border border-ink',
      dotClass: 'bg-cyan',
    };
  }
  if (
    lower === 'feature' ||
    lower === 'epic' ||
    lower.includes('feature') ||
    lower.includes('epic')
  ) {
    return {
      category: 'feature',
      shortLabel: raw.toUpperCase(),
      fullLabel: raw,
      badgeClass: 'bg-warning-soft text-warning-deep border border-warning/30',
      dotClass: 'bg-warning',
    };
  }
  return {
    category: 'other',
    shortLabel: (raw || 'CARD').toUpperCase(),
    fullLabel: raw || 'Work Item',
    badgeClass: 'bg-canvas-soft-2 text-ink border border-hairline-strong',
    dotClass: 'bg-body',
  };
}

export function isExecuteTestTask(item) {
  if (!item) return false;
  const cat = getWorkItemTypeMeta(item.type).category;
  if (cat !== 'task') return false;

  const title = String(item.title || '').toLowerCase().trim();
  const compact = title.replace(/[\s_\-\.\/]+/g, '');

  // 1. Direct Execution keywords: executetest, testexecution, etc.
  if (
    compact.includes('executetest') ||
    compact.includes('testexecution') ||
    compact.includes('executingtest') ||
    (title.includes('execute') && title.includes('test'))
  ) {
    return true;
  }

  // 2. Dev-Test keywords: dev-test, dev test, devtest, dev_test, development test
  if (
    compact.includes('devtest') ||
    compact.includes('developmenttest') ||
    /\bdev[\s_\-\.\/]+test/i.test(title)
  ) {
    return true;
  }

  // 3. QA / Team testing tasks: qa-test, sit-test, uat-test, e2e-test, auto-test, run-test, etc.
  if (
    compact.includes('qatest') ||
    compact.includes('sittest') ||
    compact.includes('uattest') ||
    compact.includes('e2etest') ||
    compact.includes('autotest') ||
    compact.includes('runtest') ||
    compact.includes('manualtest') ||
    compact.includes('smoketest') ||
    compact.includes('regressiontest') ||
    compact.includes('systemtest') ||
    compact.includes('integrationtest') ||
    /\b(qa|sit|uat|e2e|auto|run|smoke|regression|system|integration)[\s_\-\.\/]+test/i.test(title)
  ) {
    return true;
  }

  // 4. Exact or Prefix test task titles: "test", "testing", "[test]", "test:", "dev-test:"
  if (
    compact === 'test' ||
    compact === 'testing' ||
    /^(\[test\]|\[testing\]|\[dev-test\]|test\s*:|testing\s*:|test\s*-|dev-test\s*:)/i.test(title)
  ) {
    return true;
  }

  // 5. Localized test keywords (Thai)
  if (
    title.includes('\u0e17\u0e14\u0e2a\u0e2d\u0e1a') ||
    title.includes('\u0e23\u0e31\u0e19\u0e40\u0e17\u0e2a') ||
    title.includes('\u0e40\u0e17\u0e2a\u0e23\u0e30\u0e1a\u0e1a')
  ) {
    return true;
  }

  // 6. Activity is 'Testing' and title mentions test
  if (
    item.activity &&
    String(item.activity).toLowerCase().includes('test') &&
    title.includes('test')
  ) {
    return true;
  }

  return false;
}

export function extractLeadingBracketTags(title) {
  if (!title) return [];
  const tags = [];
  let rest = String(title).trim();
  while (rest.startsWith('[')) {
    const closeIdx = rest.indexOf(']');
    if (closeIdx === -1) break;
    const rawTag = rest.slice(1, closeIdx).trim().toLowerCase();
    if (rawTag) {
      tags.push(rawTag);
    }
    rest = rest.slice(closeIdx + 1).trim();
  }
  return tags;
}

export function findMatchingExecuteTestTask(testCard, execTasks) {
  if (!testCard || !Array.isArray(execTasks) || execTasks.length === 0) {
    return null;
  }
  const cardTags = extractLeadingBracketTags(testCard.title);
  if (cardTags.length === 0) return null;

  const cardTagSet = new Set(cardTags);
  let bestTask = null;
  let bestScore = 0;

  for (const et of execTasks) {
    const etTags = extractLeadingBracketTags(et.title);
    if (etTags.length === 0) continue;

    let score = 0;
    for (const t of etTags) {
      if (cardTagSet.has(t)) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestTask = et;
    }
  }

  return bestTask;
}

export function isIncompleteTaskOrBug(item) {
  if (!item || item.state === 'Removed') return false;
  const cat = getWorkItemTypeMeta(item.type).category;
  if (cat !== 'task' && cat !== 'bug') return false;
  const missingOwner =
    !item.assignedTo?.name || item.assignedTo.name === 'Unassigned';
  const missingEffort = !(Number(item.plannedEffort) > 0);
  return missingOwner || missingEffort;
}

export function getIncompleteReasons(item) {
  const reasons = [];
  if (!item.assignedTo?.name || item.assignedTo.name === 'Unassigned') {
    reasons.push(translate('Unassigned'));
  }
  if (!(Number(item.plannedEffort) > 0)) {
    reasons.push(translate('0h Effort'));
  }
  return reasons;
}

export function toDateKey(dateInput) {
  if (!dateInput) return null;
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    return dateInput.trim();
  }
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

export function diffDaysBetweenKeys(laterKey, earlierKey) {
  if (!laterKey || !earlierKey) return 0;
  const d1 = new Date(`${laterKey}T00:00:00Z`);
  const d2 = new Date(`${earlierKey}T00:00:00Z`);
  return Math.round((d1.getTime() - d2.getTime()) / 86400000);
}

export function formatDateShort(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(getIntlLocale(), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatShortDate(dateKey) {
  if (!dateKey) return '—';
  const d = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleDateString(getIntlLocale(), {
    day: '2-digit',
    month: 'short',
  });
}

export function formatNumber(n) {
  if (!n && n !== 0) return '0';
  return Number.isInteger(n) ? String(n) : Number(n).toFixed(1).replace(/\.0$/, '');
}

export function hasCardPr(item) {
  if (!item) return false;
  if (item.hasPr) return true;
  if (Number(item.prCount) > 0) return true;
  const s = String(item.state || '');
  if (/review\s*\(\s*pr\s*\)/i.test(s)) return true;
  if (Array.isArray(item.tags)) {
    if (item.tags.some((t) => /^pr\b|pull\s*request|pr#\d+/i.test(t))) return true;
  }
  return false;
}

export function cleanLatexMath(text) {
  if (!text) return '';
  return String(text)
    .replace(/\\rightarrow/g, '→')
    .replace(/\\leftarrow/g, '←')
    .replace(/\\Rightarrow/g, '⇒')
    .replace(/\\Leftarrow/g, '⇐')
    .replace(/\\leftrightarrow/g, '↔')
    .replace(/\\le\b/g, '≤')
    .replace(/\\ge\b/g, '≥')
    .replace(/\\approx/g, '≈')
    .replace(/\\times/g, '×')
    .replace(/\\div/g, '÷')
    .replace(/\\pm/g, '±')
    .replace(/\$\s*→\s*\$/g, '→')
    .replace(/\$\s*←\s*\$/g, '←')
    .replace(/\$\s*⇒\s*\$/g, '⇒')
    .replace(/\$\s*⇐\s*\$/g, '⇐')
    .replace(/\$\s*\\rightarrow\s*\$/g, '→')
    .replace(/\$\s*\\leftarrow\s*\$/g, '←')
    .replace(/\$\s*\\Rightarrow\s*\$/g, '⇒')
    .replace(/\$\s*\\Leftarrow\s*\$/g, '⇐')
    .replace(/\$([^\$\n]+)\$/g, '$1');
}

export function stripHtml(html) {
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
