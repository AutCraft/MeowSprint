import {
  DONE_STATES,
  isCodeReviewState,
  getWorkItemTypeMeta,
  toDateKey,
  diffDaysBetweenKeys,
  stripHtml,
} from './workItemHelpers.js';
import { translate } from '../i18n/index.jsx';

// Parse RFC4180 CSV text into rows of string arrays
export function parseCsvRows(csvText) {
  const text = String(csvText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell !== ''));
}

function cleanAssigneeName(rawVal) {
  if (!rawVal) return null;
  const s = String(rawVal).trim();
  if (!s || s.toLowerCase() === 'unassigned') return null;
  // Azure DevOps CSV often exports "Display Name <email@domain.com>"
  const m = s.match(/^(.+?)\s*<([^>]+)>$/);
  if (m) {
    return {
      name: m[1].trim(),
      email: m[2].trim(),
      avatar: '',
    };
  }
  return {
    name: s,
    email: '',
    avatar: '',
  };
}

export function parseUploadedCsvData(csvText, fileName = 'Uploaded Sprint CSV') {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error(translate('CSV file has no work item rows or invalid format.'));
  }

  const rawHeaders = rows[0];
  const normHeaders = rawHeaders.map((h) =>
    String(h || '')
      .toLowerCase()
      .replace(/[\s_-]+/g, '')
  );

  const findColIdx = (candidates) => {
    for (const cand of candidates) {
      const idx = normHeaders.findIndex((h) => h === cand || h.includes(cand));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const colId = findColIdx(['id', 'workitemid']);
  const colType = findColIdx(['workitemtype', 'type']);
  const colTitle = findColIdx(['title', 'name']);
  const colState = findColIdx(['state', 'status']);
  const colAssigned = findColIdx(['assignedto', 'owner', 'assignee']);
  const colPlanned = findColIdx([
    'plannedeffort',
    'effort',
    'originalestimate',
    'storypoints',
  ]);
  const colActual = findColIdx(['actualeffort', 'completedwork', 'actual']);
  const colRemaining = findColIdx(['remainingwork', 'remaining']);
  const colStart = findColIdx(['startdate', 'planstartdate', 'plannedstartdate']);
  const colFinish = findColIdx([
    'finishdate',
    'duedate',
    'targetdate',
    'enddate',
  ]);
  const colClosed = findColIdx(['closeddate', 'resolveddate']);
  const colActivated = findColIdx(['activateddate']);
  const colParent = findColIdx(['parent', 'parentid', 'pbi', 'pbiid']);
  const colArea = findColIdx(['areapath', 'area', 'team']);
  const colIter = findColIdx(['iterationpath', 'iteration', 'sprint']);
  const colTags = findColIdx(['tags', 'tag']);
  const colUrl = findColIdx(['url', 'weburl', 'link']);
  const colDesc = findColIdx([
    'description',
    'desc',
    'details',
    'detail',
    'reprosteps',
  ]);
  const colAcceptance = findColIdx([
    'acceptancecriteria',
    'acceptance',
    'criteria',
    'ac',
  ]);
  const colPriority = findColIdx(['priority', 'prio']);
  const colSeverity = findColIdx(['severity', 'sev']);
  const colActivity = findColIdx(['activity']);

  // Also check if Azure DevOps hierarchical title columns exist (Title 1, Title 2, Title 3)
  const titleLevelCols = [];
  normHeaders.forEach((h, idx) => {
    if (/^title\d+$/.test(h)) {
      titleLevelCols.push(idx);
    }
  });

  const todayDayKey = toDateKey(new Date());
  const items = [];
  const teamsSet = new Set();
  const iterationsSet = new Set();

  let lastLevelIds = {};

  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    const getVal = (idx) => (idx >= 0 && idx < cells.length ? cells[idx] : '');

    const rawId = getVal(colId);
    const id = Number(rawId) || r;

    let title = getVal(colTitle);
    let inferredParentId = null;

    if (titleLevelCols.length > 0) {
      for (let lvl = 0; lvl < titleLevelCols.length; lvl++) {
        const cIdx = titleLevelCols[lvl];
        const tVal = getVal(cIdx);
        if (tVal) {
          title = tVal;
          lastLevelIds[lvl] = id;
          if (lvl > 0 && lastLevelIds[lvl - 1]) {
            inferredParentId = lastLevelIds[lvl - 1];
          }
          break;
        }
      }
    }

    if (!title && !rawId) continue;

    const rawType = getVal(colType) || 'Task';
    const type = rawType.toLowerCase().includes('bug') ? 'Bug' : rawType;
    const state = getVal(colState) || 'To Do';
    const isDone = DONE_STATES.has(state);
    const isReview = isCodeReviewState(state);
    const typeCategory = getWorkItemTypeMeta(type).category;
    const assignedTo = cleanAssigneeName(getVal(colAssigned));

    const plannedEffort = Number(getVal(colPlanned)) || 0;
    const actualEffort = Number(getVal(colActual)) || 0;
    const remainingWork = Number(getVal(colRemaining)) || 0;

    const rawStartDate = getVal(colStart) || null;
    const rawFinishDate = getVal(colFinish) || null;
    const closedDate = getVal(colClosed) || null;
    const activatedDate = getVal(colActivated) || null;

    const explicitStartDayKey = toDateKey(rawStartDate);
    const explicitDueDayKey = toDateKey(rawFinishDate);
    const activatedDayKey = toDateKey(activatedDate);
    const closedDayKey = toDateKey(closedDate);

    const startDayKey =
      explicitStartDayKey ||
      activatedDayKey ||
      explicitDueDayKey ||
      closedDayKey ||
      null;
    const dueDayKey =
      explicitDueDayKey || closedDayKey || explicitStartDayKey || null;

    let delayDays = 0;
    let delayStatus = 'no-date';

    // Test cards never count as delayed; Code Review shows as 'in-review' instead of overdue
    if (typeCategory === 'test') {
      delayStatus = isDone ? 'completed-ontime' : 'on-track';
    } else if (isReview) {
      delayStatus = 'in-review';
      if (dueDayKey) {
        const diff = diffDaysBetweenKeys(todayDayKey, dueDayKey);
        delayDays = Math.max(0, diff);
      }
    } else if (assignedTo && dueDayKey && state !== 'Removed') {
      if (!isDone) {
        const diff = diffDaysBetweenKeys(todayDayKey, dueDayKey);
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
        const diff = diffDaysBetweenKeys(endRefKey, dueDayKey);
        if (diff > 0) {
          delayDays = diff;
          delayStatus = 'completed-late';
        } else {
          delayDays = 0;
          delayStatus = 'completed-ontime';
        }
      }
    }

    const rawParent = getVal(colParent);
    const parentId = Number(rawParent) || inferredParentId || null;

    const areaPath = getVal(colArea) || 'Default Team';
    const teamName = areaPath.split('\\').pop().trim() || 'Default Team';
    teamsSet.add(teamName);

    const iterationPath = getVal(colIter) || 'Current Sprint';
    iterationsSet.add(iterationPath);

    const tags = getVal(colTags)
      ? getVal(colTags)
          .split(/[;,]/)
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

    const hasPr =
      tags.some((t) => /^pr\b|pull\s*request|pr#\d+/i.test(t)) ||
      /review\s*\(\s*pr\s*\)/i.test(state);

    const webUrl = getVal(colUrl) || '#';

    items.push({
      id,
      title: title || `Card #${id}`,
      description: stripHtml(getVal(colDesc)),
      acceptanceCriteria: stripHtml(getVal(colAcceptance)),
      type,
      rawType,
      state,
      hasPr,
      prCount: hasPr ? 1 : 0,
      reason: '',
      boardColumn: state,
      areaPath,
      teamName,
      iterationPath,
      parentId,
      priority: getVal(colPriority) || null,
      severity: getVal(colSeverity) || null,
      activity: getVal(colActivity) || null,
      tags,
      assignedTo,
      plannedEffort,
      actualEffort,
      remainingWork,
      createdDate: null,
      changedDate: null,
      activatedDate,
      closedDate,
      startDate: rawStartDate || activatedDate || rawFinishDate || null,
      finishDate: rawFinishDate,
      dueDate: rawFinishDate || closedDate || rawStartDate || null,
      rawStartDate,
      rawFinishDate,
      rawDueDate: rawFinishDate,
      rawTargetDate: rawFinishDate,
      explicitStartDayKey,
      explicitDueDayKey,
      activatedDayKey,
      startDayKey,
      dueDayKey,
      closedDayKey,
      delayDays,
      delayStatus,
      pbiValidatorStatus: null,
      testResult: null,
      testType: null,
      webUrl,
    });
  }

  // Infer sprint start & end dates from items or default to current 2-week window
  const allDateKeys = items
    .flatMap((i) => [i.startDayKey, i.dueDayKey, i.closedDayKey])
    .filter(Boolean)
    .sort();

  const today = new Date();
  const defaultStart = new Date(today);
  defaultStart.setDate(today.getDate() - ((today.getDay() + 6) % 7)); // Monday
  const defaultEnd = new Date(defaultStart);
  defaultEnd.setDate(defaultStart.getDate() + 11); // 2-week Friday

  const minDateKey = allDateKeys[0] || toDateKey(defaultStart);
  const maxDateKey =
    allDateKeys[allDateKeys.length - 1] || toDateKey(defaultEnd);

  // Guarantee all items have schedule dates within the sprint window so they appear in TeamScheduleView
  for (const it of items) {
    if (!it.startDayKey && !it.dueDayKey) {
      it.startDayKey = minDateKey;
      it.dueDayKey = maxDateKey;
      it.startDate = it.startDate || `${minDateKey}T00:00:00Z`;
      it.finishDate = it.finishDate || `${maxDateKey}T23:59:59Z`;
      it.dueDate = it.dueDate || `${maxDateKey}T23:59:59Z`;
    } else if (!it.startDayKey && it.dueDayKey) {
      it.startDayKey = it.dueDayKey;
      it.startDate = it.startDate || `${it.dueDayKey}T00:00:00Z`;
    } else if (it.startDayKey && !it.dueDayKey) {
      it.dueDayKey = it.startDayKey;
      it.finishDate = it.finishDate || `${it.startDayKey}T23:59:59Z`;
    }
  }

  // Build default capacity (6h/day) for every member found in the CSV
  const memberMap = new Map();
  for (const it of items) {
    if (it.assignedTo?.name && it.assignedTo.name !== 'Unassigned') {
      if (!memberMap.has(it.assignedTo.name)) {
        memberMap.set(it.assignedTo.name, {
          name: it.assignedTo.name,
          email: it.assignedTo.email || '',
          avatar: it.assignedTo.avatar || '',
          capacityPerDay: 6,
          activities: [{ name: 'Development', capacityPerDay: 6 }],
          daysOff: [],
        });
      }
    }
  }
  const capacities = Array.from(memberMap.values());

  const teams = Array.from(teamsSet).map((name, idx) => ({
    id: `csv-team-${idx + 1}`,
    name,
  }));
  if (teams.length === 0) {
    teams.push({ id: 'csv-team-1', name: 'All Team' });
  }

  const iterList = Array.from(iterationsSet);
  const iterations =
    iterList.length > 0
      ? iterList.map((path, idx) => {
          const shortName = path.split('\\').pop().trim() || path;
          return {
            id: `csv-iter-${idx + 1}`,
            name: shortName,
            path,
            startDate: `${minDateKey}T00:00:00Z`,
            finishDate: `${maxDateKey}T23:59:59Z`,
            timeFrame: idx === 0 ? 'current' : 'past',
          };
        })
      : [
          {
            id: 'csv-iter-1',
            name: fileName.replace(/\.csv$/i, ''),
            path: 'Current Sprint',
            startDate: `${minDateKey}T00:00:00Z`,
            finishDate: `${maxDateKey}T23:59:59Z`,
            timeFrame: 'current',
          },
        ];

  return {
    project: fileName.replace(/\.csv$/i, '') || 'CSV Sprint Workspace',
    org: 'CSV Mode',
    teams,
    iterations,
    items,
    capacities,
  };
}

export { parseUploadedCsvData as parseWorkItemsFromCsv };

