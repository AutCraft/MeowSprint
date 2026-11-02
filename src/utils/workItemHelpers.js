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

  if (lower === 'task') {
    return {
      category: 'task',
      shortLabel: 'TASK',
      fullLabel: 'Task',
      badgeClass: 'bg-link-bg-soft text-link-deep border border-link/30',
      dotClass: 'bg-link',
    };
  }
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
  const title = String(item.title || '').toLowerCase();
  const compact = title.replace(/[\s_-]+/g, '');
  return (
    compact.includes('executetest') ||
    compact.includes('testexecution') ||
    (title.includes('execute') && title.includes('test'))
  );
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
    reasons.push('ไม่มีผู้รับผิดชอบ');
  }
  if (!(Number(item.plannedEffort) > 0)) {
    reasons.push('0h Effort');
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
  return d.toLocaleDateString('th-TH', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatShortDate(dateKey) {
  if (!dateKey) return '—';
  const d = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleDateString('th-TH', {
    day: '2-digit',
    month: 'short',
  });
}

export function formatNumber(n) {
  if (!n && n !== 0) return '0';
  return Number.isInteger(n) ? String(n) : Number(n).toFixed(1).replace(/\.0$/, '');
}
