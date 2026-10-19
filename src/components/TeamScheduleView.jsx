import React, { useMemo, useState, useEffect, useCallback } from 'react';
import {
  Calendar,
  Clock,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';

const DONE_STATES = new Set(['Done', 'Closed', 'Resolved', 'Completed']);
const ACTIVE_STATES = new Set([
  'In Progress',
  'Active',
  'Code Review',
  'Committed',
  'Ready for Test',
  'Testing',
  'In Review',
]);

function getStateCategory(state) {
  if (!state) return 'todo';
  if (DONE_STATES.has(state)) return 'done';
  if (ACTIVE_STATES.has(state)) return 'active';
  return 'todo';
}

function toDateKey(dateInput) {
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

function findMatchingRange(dayKey, ranges = []) {
  if (!dayKey || !ranges || ranges.length === 0) return null;
  for (const r of ranges) {
    const startKey = toDateKey(r.start || r.date);
    const endKey = toDateKey(r.end || r.date || r.start);
    if (startKey && endKey && dayKey >= startKey && dayKey <= endKey) {
      return r;
    }
  }
  return null;
}

function formatNumber(n) {
  if (!n && n !== 0) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

function formatShortDate(dateKey) {
  if (!dateKey) return '—';
  const d = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleDateString('th-TH', {
    day: '2-digit',
    month: 'short',
  });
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

export function WorkItemTypeBadge({ type, showFull = false, className = '' }) {
  const meta = getWorkItemTypeMeta(type);
  const displayLabel =
    showFull && meta.fullLabel.toUpperCase() !== meta.shortLabel
      ? `${meta.shortLabel} · ${meta.fullLabel}`
      : meta.shortLabel;

  return (
    <span
      title={type || 'Work Item'}
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-xs font-mono text-[11px] font-medium shrink-0 ${meta.badgeClass} ${className}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dotClass}`} />
      <span>{displayLabel}</span>
    </span>
  );
}

export function DelayBadge({ item }) {
  if (getWorkItemTypeMeta(item?.type).category === 'pbi') {
    const isDone = getStateCategory(item?.state) === 'done';
    return isDone ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-link-bg-soft text-link-deep text-caption-mono font-medium">
        ✓ เสร็จแล้ว
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-canvas-soft text-ink border border-hairline-strong text-caption-mono font-medium">
        ยังไม่เสร็จ
      </span>
    );
  }
  if (!item?.assignedTo?.name || item.assignedTo.name === 'Unassigned') {
    return <span className="text-caption-mono text-mute">—</span>;
  }
  const { delayStatus, delayDays } = item;
  if (!delayStatus || delayStatus === 'no-date') {
    return (
      <span className="text-caption-mono text-mute">ไม่ระบุ Due Date</span>
    );
  }
  if (delayStatus === 'overdue') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-error-soft text-error-deep border border-error/30 text-caption-mono font-medium">
        <AlertTriangle className="w-3 h-3" />
        ช้าไป {delayDays} วัน
      </span>
    );
  }
  if (delayStatus === 'completed-late') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep border border-warning/30 text-caption-mono font-medium">
        เสร็จช้าไป {delayDays} วัน
      </span>
    );
  }
  if (delayStatus === 'due-today') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep text-caption-mono font-medium">
        ครบกำหนดวันนี้
      </span>
    );
  }
  if (delayStatus === 'on-track') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-canvas-soft-2 text-body border border-hairline text-caption-mono">
        เหลืออีก {Math.abs(delayDays)} วัน
      </span>
    );
  }
  if (delayStatus === 'completed-ontime') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-link-bg-soft text-link-deep text-caption-mono">
        เสร็จทันกำหนด
      </span>
    );
  }
  return null;
}

export default function TeamScheduleView({
  iteration,
  items = [],
  externalParents = [],
  capacities = [],
  teamDaysOff = [],
  onSelectAssignee,
}) {
  const [expandedMembers, setExpandedMembers] = useState(() => new Set());
  const [expandedPbiGroups, setExpandedPbiGroups] = useState(() => new Set());
  const [showWeekends, setShowWeekends] = useState(false);
  const [scheduleMode, setScheduleMode] = useState('matrix'); // 'matrix' | 'cards'
  const [onlyDelayed, setOnlyDelayed] = useState(false);
  // Multi-select type filter: defaults to Task and Bug paired together
  const [selectedTypeCategories, setSelectedTypeCategories] = useState(
    () => new Set(['task', 'bug'])
  );

  const isAllTypeSelected = useMemo(
    () => selectedTypeCategories.has('ALL'),
    [selectedTypeCategories]
  );

  const isTypeMatch = useCallback(
    (type) => {
      if (isAllTypeSelected) return true;
      const cat = getWorkItemTypeMeta(type).category;
      return selectedTypeCategories.has(cat);
    },
    [isAllTypeSelected, selectedTypeCategories]
  );

  const handleTypeToggle = useCallback((id) => {
    setSelectedTypeCategories((prev) => {
      if (id === 'ALL') {
        return new Set(['ALL']);
      }
      const next = new Set(prev);
      if (next.has('ALL')) {
        // Switch from ALL to clicked category
        return new Set([id]);
      }
      if (next.has(id)) {
        next.delete(id);
        // If nothing is selected, fallback to ALL
        if (next.size === 0) {
          return new Set(['ALL']);
        }
      } else {
        next.add(id);
        // If all 4 specific categories are active, revert to ALL
        const allTypes = ['task', 'bug', 'test', 'pbi'];
        if (allTypes.every((t) => next.has(t))) {
          return new Set(['ALL']);
        }
      }
      return next;
    });
  }, []);

  const todayKey = useMemo(() => toDateKey(new Date()), []);

  // 1. Generate list of days in the Sprint (marking Weekends + Thai Public Holidays + Chinese New Year + Team Days Off)
  const sprintDays = useMemo(() => {
    let startStr = iteration?.startDate;
    let endStr = iteration?.finishDate;

    if (!startStr || !endStr) {
      const allKeys = items
        .flatMap((i) => [i.startDayKey, i.dueDayKey])
        .filter(Boolean)
        .sort();
      if (allKeys.length > 0) {
        startStr = allKeys[0];
        endStr = allKeys[allKeys.length - 1];
      }
    }

    if (!startStr || !endStr) return [];
    const start = new Date(startStr);
    const end = new Date(endStr);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [];

    const days = [];
    const cursor = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate()
    );
    const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());

    let count = 0;
    while (cursor <= last && count < 35) {
      const yyyy = cursor.getFullYear();
      const mm = String(cursor.getMonth() + 1).padStart(2, '0');
      const dd = String(cursor.getDate()).padStart(2, '0');
      const key = `${yyyy}-${mm}-${dd}`;
      const dow = cursor.getDay();
      const isWeekend = dow === 0 || dow === 6;
      const matchedHoliday = findMatchingRange(key, teamDaysOff);
      const isTeamHoliday = Boolean(matchedHoliday);
      const holidayName = matchedHoliday?.name || 'วันหยุดราชการ/บริษัท';

      days.push({
        key,
        date: new Date(cursor),
        dayNumber: cursor.getDate(),
        weekdayShort: cursor.toLocaleDateString('th-TH', { weekday: 'short' }),
        monthShort: cursor.toLocaleDateString('th-TH', { month: 'short' }),
        isWeekend,
        isTeamHoliday,
        holidayName: isTeamHoliday ? holidayName : null,
        isToday: key === todayKey,
      });
      cursor.setDate(cursor.getDate() + 1);
      count++;
    }
    return days;
  }, [iteration, items, teamDaysOff, todayKey]);

  const holidaysInSprint = useMemo(
    () => sprintDays.filter((d) => !d.isWeekend && d.isTeamHoliday),
    [sprintDays]
  );

  const visibleDays = useMemo(
    () =>
      showWeekends ? sprintDays : sprintDays.filter((d) => !d.isWeekend),
    [sprintDays, showWeekends]
  );

  // 2. Build Member Schedule Rows: Total Sprint Cap = Working Days * 6 hrs/day
  const scheduleRows = useMemo(() => {
    const memberMap = new Map();

    // Seed from capacities API (if the team uses Dropplan / Capacity)
    for (const cap of capacities) {
      memberMap.set(cap.name, {
        name: cap.name,
        email: cap.email,
        avatar: cap.avatar,
        capacityPerDay: cap.capacityPerDay || 0,
        activities: cap.activities || [],
        daysOff: cap.daysOff || [],
        items: [],
      });
    }

    // Merge all cards by Owner (AssignedTo)
    for (const item of items) {
      const assigneeName = item.assignedTo?.name || 'Unassigned';
      if (!memberMap.has(assigneeName)) {
        memberMap.set(assigneeName, {
          name: assigneeName,
          email: item.assignedTo?.email || '',
          avatar: item.assignedTo?.avatar || '',
          capacityPerDay: 0,
          activities: [],
          daysOff: [],
          items: [],
        });
      }
      memberMap.get(assigneeName).items.push(item);
    }

    const sprintStartKey = sprintDays[0]?.key || null;
    const sprintEndKey = sprintDays[sprintDays.length - 1]?.key || null;

    const rows = [];
    for (const member of memberMap.values()) {
      if (member.capacityPerDay === 0 && member.items.length === 0) {
        continue;
      }

      let workingDaysCount = 0;
      let leaveDaysCount = 0;

      const dayCells = {};
      for (const d of sprintDays) {
        const isPersonalLeave = Boolean(findMatchingRange(d.key, member.daysOff));
        if (!d.isWeekend && !d.isTeamHoliday) {
          if (isPersonalLeave) {
            leaveDaysCount++;
          } else {
            workingDaysCount++;
          }
        }
        dayCells[d.key] = {
          isWeekend: d.isWeekend,
          isTeamHoliday: d.isTeamHoliday,
          holidayName: d.holidayName,
          isPersonalLeave,
          scheduledItems: [],
          plannedDayEffort: 0,
          actualDayEffort: 0,
          overdueCount: 0,
        };
      }

      const sprintWorkingDays = sprintDays.filter(
        (d) => !d.isWeekend && !d.isTeamHoliday
      );
      const memberWorkingDays = sprintWorkingDays.filter(
        (d) => !dayCells[d.key]?.isPersonalLeave
      );
      const usableWorkDays =
        memberWorkingDays.length > 0 ? memberWorkingDays : sprintWorkingDays;

      // Map each card owned by this member across its full multi-day span
      const itemSpans = member.items.map((it) => {
        const cat = getStateCategory(it.state);
        const explicitStart =
          it.explicitStartDayKey || toDateKey(it.rawStartDate);
        const explicitDue =
          it.explicitDueDayKey ||
          [
            toDateKey(it.rawDueDate),
            toDateKey(it.rawFinishDate),
            toDateKey(it.rawTargetDate),
          ]
            .filter(Boolean)
            .sort()
            .pop() ||
          null;
        const activatedKey =
          it.activatedDayKey || toDateKey(it.activatedDate);
        const closedKey =
          it.closedDayKey ||
          toDateKey(it.closedDate) ||
          (cat === 'done' ? toDateKey(it.changedDate) : null);

        let startCandidate =
          explicitStart ||
          activatedKey ||
          it.startDayKey ||
          explicitDue ||
          closedKey;
        if (
          activatedKey &&
          startCandidate &&
          explicitDue &&
          startCandidate === explicitDue &&
          activatedKey < startCandidate
        ) {
          startCandidate = activatedKey;
        }

        const dueCandidate =
          explicitDue || it.dueDayKey || closedKey || startCandidate;

        let normStart =
          startCandidate && dueCandidate && startCandidate > dueCandidate
            ? dueCandidate
            : startCandidate;
        let plannedEnd =
          startCandidate && dueCandidate && dueCandidate < startCandidate
            ? startCandidate
            : dueCandidate;

        // If Start and Due fall on the same single day (or only 1 date was specified),
        // expand the span by the card's effort working days (6h = 1 working day)
        const effortHours = Math.max(
          it.plannedEffort || 0,
          it.actualEffort || 0
        );
        const effortWorkingDays =
          effortHours > 0 ? Math.max(1, Math.ceil(effortHours / 6)) : 1;

        if (
          normStart &&
          plannedEnd &&
          normStart === plannedEnd &&
          effortWorkingDays > 1 &&
          usableWorkDays.length > 0
        ) {
          if (explicitDue && !explicitStart) {
            // Only Due/Finish Date was given -> span backwards by effortWorkingDays
            let endIdx = -1;
            for (let i = usableWorkDays.length - 1; i >= 0; i--) {
              if (usableWorkDays[i].key <= plannedEnd) {
                endIdx = i;
                break;
              }
            }
            if (endIdx !== -1) {
              const targetStartIdx = Math.max(
                0,
                endIdx - (effortWorkingDays - 1)
              );
              normStart = usableWorkDays[targetStartIdx].key;
            }
          } else {
            // Start Date was given (or Start == Due with >6h effort) -> span forwards by effortWorkingDays
            const startIdx = usableWorkDays.findIndex(
              (d) => d.key >= normStart
            );
            if (startIdx !== -1) {
              const targetEndIdx = Math.min(
                usableWorkDays.length - 1,
                startIdx + (effortWorkingDays - 1)
              );
              plannedEnd = usableWorkDays[targetEndIdx].key;
            }
          }
        }

        // Stretch end date if the card dragged on (Completed Late or Overdue / Active past plannedEnd)
        let normEnd = plannedEnd;
        const isUnassignedItem =
          member.name === 'Unassigned' ||
          !it.assignedTo?.name ||
          it.assignedTo.name === 'Unassigned';

        if (!isUnassignedItem) {
          if (cat === 'done' && closedKey && normEnd && closedKey > normEnd) {
            normEnd = closedKey;
          } else if (
            cat !== 'done' &&
            todayKey &&
            normStart &&
            todayKey >= normStart &&
            normEnd &&
            todayKey > normEnd &&
            (it.delayStatus === 'overdue' || cat === 'active')
          ) {
            normEnd = todayKey;
          }
        }

        const clampedStart =
          normStart && sprintStartKey && sprintEndKey
            ? normStart < sprintStartKey
              ? sprintStartKey
              : normStart > sprintEndKey
              ? sprintEndKey
              : normStart
            : normStart;
        const clampedEnd =
          normEnd && sprintStartKey && sprintEndKey
            ? normEnd > sprintEndKey
              ? sprintEndKey
              : normEnd < sprintStartKey
              ? sprintStartKey
              : normEnd
            : clampedStart;

        const activeDayKeys = [];
        if (clampedStart && clampedEnd) {
          for (const d of sprintDays) {
            if (
              d.key >= clampedStart &&
              d.key <= clampedEnd &&
              !d.isWeekend &&
              !d.isTeamHoliday &&
              !dayCells[d.key]?.isPersonalLeave
            ) {
              activeDayKeys.push(d.key);
            }
          }
          // Fallback if all spanned days happened to be personal leave / holiday / weekend
          if (activeDayKeys.length === 0) {
            for (const d of sprintDays) {
              if (
                d.key >= clampedStart &&
                d.key <= clampedEnd &&
                !d.isWeekend &&
                !d.isTeamHoliday
              ) {
                activeDayKeys.push(d.key);
              }
            }
          }
          if (activeDayKeys.length === 0 && dayCells[clampedStart]) {
            activeDayKeys.push(clampedStart);
          }
        }

        const spanItem = {
          ...it,
          startKey: normStart,
          plannedEndKey: plannedEnd,
          endKey: normEnd,
          clampedStartKey: clampedStart,
          clampedEndKey: clampedEnd,
          activeDayKeys,
          isDraggedBeyondPlan: Boolean(
            normEnd && plannedEnd && normEnd > plannedEnd
          ),
        };

        const spanLen = activeDayKeys.length || 1;
        for (const k of activeDayKeys) {
          if (dayCells[k]) {
            dayCells[k].scheduledItems.push(spanItem);
            dayCells[k].plannedDayEffort += (it.plannedEffort || 0) / spanLen;
            dayCells[k].actualDayEffort += (it.actualEffort || 0) / spanLen;
            if (
              !isUnassignedItem &&
              (it.delayStatus === 'overdue' ||
                it.delayStatus === 'completed-late')
            ) {
              dayCells[k].overdueCount++;
            }
          }
        }

        return spanItem;
      });

      // Total Sprint Cap = Working Days in Sprint * 6 hours/day
      const dailyCap = 6;
      const totalCapacityHours = workingDaysCount * dailyCap;
      const minFitHours = Math.max(0, totalCapacityHours - 6);
      const totalPlannedEffort = member.items.reduce(
        (s, i) => s + (i.plannedEffort || 0),
        0
      );
      const totalActualEffort = member.items.reduce(
        (s, i) => s + (i.actualEffort || 0),
        0
      );
      // Status based on [maxCap - 6, maxCap] range:
      // - < maxCap - 6 : 'can-take-more' (รับงานเพิ่มได้)
      // - [maxCap - 6, maxCap] : 'fit' (พอดี)
      // - > maxCap : 'overloaded' (งานล้น)
      const isUnassignedMember = member.name === 'Unassigned';
      const capStatus = isUnassignedMember
        ? 'unassigned'
        : totalPlannedEffort > totalCapacityHours
        ? 'overloaded'
        : totalPlannedEffort >= minFitHours
        ? 'fit'
        : 'can-take-more';

      const doneCards = member.items.filter(
        (i) => getStateCategory(i.state) === 'done'
      ).length;
      const overdueCards = isUnassignedMember
        ? 0
        : member.items.filter((i) => i.delayStatus === 'overdue').length;
      const completedLateCards = isUnassignedMember
        ? 0
        : member.items.filter((i) => i.delayStatus === 'completed-late').length;
      const maxDelayDays = isUnassignedMember
        ? 0
        : member.items.reduce(
            (max, i) =>
              i.delayStatus === 'overdue' || i.delayStatus === 'completed-late'
                ? Math.max(max, i.delayDays || 0)
                : max,
            0
          );

      const typeCounts = { pbi: 0, task: 0, bug: 0, test: 0, other: 0 };
      for (const it of member.items) {
        const cat = getWorkItemTypeMeta(it.type).category;
        if (typeCounts[cat] !== undefined) typeCounts[cat]++;
        else typeCounts.other++;
      }

      const utilizationPct =
        totalCapacityHours > 0
          ? Math.round((totalPlannedEffort / totalCapacityHours) * 100)
          : null;

      rows.push({
        ...member,
        dailyCap,
        workingDaysCount,
        leaveDaysCount,
        totalCapacityHours,
        minFitHours,
        totalPlannedEffort,
        totalActualEffort,
        capStatus,
        doneCards,
        overdueCards,
        completedLateCards,
        maxDelayDays,
        typeCounts,
        utilizationPct,
        dayCells,
        itemSpans: itemSpans.sort((a, b) => {
          const aDelayed = isUnassignedMember
            ? 0
            : a.delayStatus === 'overdue'
            ? 2
            : a.delayStatus === 'completed-late'
            ? 1
            : 0;
          const bDelayed = isUnassignedMember
            ? 0
            : b.delayStatus === 'overdue'
            ? 2
            : b.delayStatus === 'completed-late'
            ? 1
            : 0;
          if (bDelayed !== aDelayed) return bDelayed - aDelayed;
          if (a.startKey && b.startKey)
            return a.startKey.localeCompare(b.startKey);
          if (a.startKey) return -1;
          if (b.startKey) return 1;
          return a.id - b.id;
        }),
      });
    }

    return rows.sort((a, b) => {
      if (a.name === 'Unassigned') return 1;
      if (b.name === 'Unassigned') return -1;
      return (
        b.overdueCards - a.overdueCards ||
        b.items.length - a.items.length ||
        b.totalPlannedEffort - a.totalPlannedEffort
      );
    });
  }, [capacities, items, sprintDays, todayKey]);

  const typeSummaryCounts = useMemo(() => {
    const counts = { ALL: items.length, task: 0, bug: 0, test: 0, pbi: 0, other: 0 };
    for (const it of items) {
      const cat = getWorkItemTypeMeta(it.type).category;
      if (counts[cat] !== undefined) counts[cat]++;
      else counts.other++;
    }
    return counts;
  }, [items]);

  const teamTotals = useMemo(() => {
    const activeMembers = scheduleRows.filter((r) => r.name !== 'Unassigned');
    const totalCapacity = activeMembers.reduce(
      (s, r) => s + r.totalCapacityHours,
      0
    );
    const totalPlanned = scheduleRows.reduce(
      (s, r) => s + r.totalPlannedEffort,
      0
    );
    const totalActual = scheduleRows.reduce(
      (s, r) => s + r.totalActualEffort,
      0
    );
    const membersCanTakeMore = activeMembers.filter(
      (r) => r.capStatus === 'can-take-more'
    ).length;
    const membersFit = activeMembers.filter(
      (r) => r.capStatus === 'fit'
    ).length;
    const membersOverloaded = activeMembers.filter(
      (r) => r.capStatus === 'overloaded'
    ).length;
    const totalLeaveDays = scheduleRows.reduce(
      (s, r) => s + r.leaveDaysCount,
      0
    );
    const overdueCount = items.filter(
      (i) =>
        i.assignedTo?.name &&
        i.assignedTo.name !== 'Unassigned' &&
        i.delayStatus === 'overdue'
    ).length;
    const completedLateCount = items.filter(
      (i) =>
        i.assignedTo?.name &&
        i.assignedTo.name !== 'Unassigned' &&
        i.delayStatus === 'completed-late'
    ).length;
    const cardsWithDates = items.filter(
      (i) => i.startDayKey || i.dueDayKey
    ).length;

    const utilization =
      totalCapacity > 0 ? Math.round((totalPlanned / totalCapacity) * 100) : 0;

    return {
      totalCapacity,
      totalPlanned,
      totalActual,
      membersCanTakeMore,
      membersFit,
      membersOverloaded,
      totalLeaveDays,
      utilization,
      overdueCount,
      completedLateCount,
      cardsWithDates,
    };
  }, [scheduleRows, items]);

  const allItemSpans = useMemo(
    () => scheduleRows.flatMap((r) => r.itemSpans || []),
    [scheduleRows]
  );

  // Build Parent PBI / KPI lookup with aggregated date spans across all child cards in the sprint
  const pbiLookupMap = useMemo(() => {
    const sprintStartKey = sprintDays[0]?.key || null;
    const sprintEndKey = sprintDays[sprintDays.length - 1]?.key || null;
    const spanById = new Map(allItemSpans.map((s) => [s.id, s]));
    const rawParentMap = new Map();

    const registerParent = (parentObj, isExternal = false) => {
      if (!parentObj || parentObj.id == null) return;
      const entry = { ...parentObj, isExternal };
      rawParentMap.set(parentObj.id, entry);
      rawParentMap.set(String(parentObj.id), entry);
      const numId = Number(parentObj.id);
      if (!isNaN(numId)) rawParentMap.set(numId, entry);
    };

    for (const it of items) {
      const cat = getWorkItemTypeMeta(it.type).category;
      if (cat === 'pbi' || cat === 'feature') {
        registerParent(it, false);
      }
    }
    for (const ext of externalParents) {
      if (!rawParentMap.has(ext.id) && !rawParentMap.has(String(ext.id))) {
        registerParent(ext, true);
      }
    }
    // Also index any item referenced as parentId even if its type is non-standard
    for (const it of items) {
      const rawPid = it.parentId ?? it.parent?.id ?? null;
      if (rawPid && !rawParentMap.has(rawPid) && !rawParentMap.has(String(rawPid))) {
        const foundInSprint = items.find((x) => x.id === rawPid || String(x.id) === String(rawPid));
        if (foundInSprint) {
          registerParent(foundInSprint, false);
        } else {
          const numPid = Number(rawPid);
          const pid = !isNaN(numPid) ? numPid : rawPid;
          registerParent(
            {
              id: pid,
              title: it.parentTitle || `Parent PBI #${rawPid}`,
              type: 'Product Backlog Item',
              state: 'Active',
              webUrl: it.webUrl ? it.webUrl.replace(/\/\d+$/, `/${rawPid}`) : '#',
            },
            true
          );
        }
      }
    }

    const childrenByParentId = new Map();
    for (const sp of allItemSpans) {
      const spId = sp.id;
      if (rawParentMap.has(spId) || rawParentMap.has(String(spId))) {
        const key = String(spId);
        if (!childrenByParentId.has(key)) {
          childrenByParentId.set(key, []);
        }
        continue;
      }
      const rawPid = sp.parentId ?? sp.parent?.id ?? null;
      if (rawPid) {
        const key = String(rawPid);
        if (!childrenByParentId.has(key)) {
          childrenByParentId.set(key, []);
        }
        childrenByParentId.get(key).push(sp);
      }
    }

    const computeAggregatedPbiSpan = (pbiObj, children = []) => {
      const selfSpan = pbiObj?.id ? spanById.get(pbiObj.id) : null;
      const startCandidates = [
        selfSpan?.startKey,
        pbiObj?.explicitStartDayKey || toDateKey(pbiObj?.rawStartDate),
        pbiObj?.startDayKey,
        ...children.map((c) => c.startKey),
      ]
        .filter(Boolean)
        .sort();
      const plannedEndCandidates = [
        selfSpan?.plannedEndKey,
        pbiObj?.explicitDueDayKey || toDateKey(pbiObj?.rawDueDate),
        pbiObj?.dueDayKey,
        ...children.map((c) => c.plannedEndKey),
      ]
        .filter(Boolean)
        .sort();
      const endCandidates = [
        selfSpan?.endKey,
        pbiObj?.dueDayKey,
        ...children.map((c) => c.endKey),
      ]
        .filter(Boolean)
        .sort();

      const startKey = startCandidates[0] || endCandidates[0] || null;
      const plannedEndKey =
        plannedEndCandidates[plannedEndCandidates.length - 1] || startKey;
      const endKey =
        endCandidates[endCandidates.length - 1] || plannedEndKey || startKey;

      const clampedStartKey =
        startKey && sprintStartKey && sprintEndKey
          ? startKey < sprintStartKey
            ? sprintStartKey
            : startKey > sprintEndKey
            ? sprintEndKey
            : startKey
          : startKey;
      const clampedEndKey =
        endKey && sprintStartKey && sprintEndKey
          ? endKey > sprintEndKey
            ? sprintEndKey
            : endKey < sprintStartKey
            ? sprintStartKey
            : endKey
          : clampedStartKey;

      const activeDayKeys = [];
      if (clampedStartKey && clampedEndKey) {
        for (const d of sprintDays) {
          if (
            d.key >= clampedStartKey &&
            d.key <= clampedEndKey &&
            !d.isWeekend &&
            !d.isTeamHoliday
          ) {
            activeDayKeys.push(d.key);
          }
        }
      }

      const relevantItems = children.length > 0 ? children : selfSpan ? [selfSpan] : [];
      const doneCount = relevantItems.filter(
        (c) => getStateCategory(c.state) === 'done'
      ).length;
      const totalCount = relevantItems.length;
      const totalPlannedEffort = relevantItems.reduce(
        (s, c) => s + (c.plannedEffort || 0),
        0
      );
      const totalActualEffort = relevantItems.reduce(
        (s, c) => s + (c.actualEffort || 0),
        0
      );
      const hasOverdue = relevantItems.some((c) => c.delayStatus === 'overdue');
      const hasLate = relevantItems.some(
        (c) => c.delayStatus === 'completed-late'
      );
      const maxDelayDays = relevantItems.reduce(
        (m, c) =>
          c.delayStatus === 'overdue' || c.delayStatus === 'completed-late'
            ? Math.max(m, c.delayDays || 0)
            : m,
        0
      );
      const isAllDone =
        totalCount > 0
          ? doneCount === totalCount
          : getStateCategory(pbiObj?.state) === 'done';

      return {
        ...pbiObj,
        startKey,
        plannedEndKey,
        endKey,
        clampedStartKey,
        clampedEndKey,
        activeDayKeys,
        isDraggedBeyondPlan: false,
        isAllDone,
        doneCount,
        totalCount,
        totalPlannedEffort,
        totalActualEffort,
        delayStatus: isAllDone ? 'done' : 'not-done',
        delayDays: 0,
      };
    };

    const map = new Map();
    for (const [pid, parent] of rawParentMap.entries()) {
      const pidStr = String(pid);
      const children = childrenByParentId.get(pidStr) || [];
      const agg = computeAggregatedPbiSpan(parent, children);
      map.set(pid, agg);
      map.set(pidStr, agg);
      const numId = Number(pid);
      if (!isNaN(numId)) map.set(numId, agg);
    }
    for (const [pidStr, children] of childrenByParentId.entries()) {
      if (!map.has(pidStr)) {
        const numId = Number(pidStr);
        const resolvedId = !isNaN(numId) ? numId : pidStr;
        const fallbackAgg = computeAggregatedPbiSpan(
          {
            id: resolvedId,
            title: children[0]?.parentTitle || `Parent PBI #${pidStr}`,
            type: 'Product Backlog Item',
            state: 'Active',
            isExternal: true,
            webUrl: children[0]?.webUrl?.replace(/\/\d+$/, `/${pidStr}`) || '#',
          },
          children
        );
        map.set(pidStr, fallbackAgg);
        map.set(resolvedId, fallbackAgg);
      }
    }
    return map;
  }, [allItemSpans, items, externalParents, sprintDays]);

  const scheduledCardList = useMemo(() => {
    return allItemSpans
      .filter((it) => {
        if (!isTypeMatch(it.type)) {
          return false;
        }
        if (onlyDelayed) {
          if (getWorkItemTypeMeta(it.type).category === 'pbi') return false;
          return (
            Boolean(it.assignedTo?.name) &&
            it.assignedTo.name !== 'Unassigned' &&
            (it.delayStatus === 'overdue' ||
              it.delayStatus === 'completed-late')
          );
        }
        return true;
      })
      .sort((a, b) => {
        const aScore =
          a.delayStatus === 'overdue'
            ? 1000 + (a.delayDays || 0)
            : a.delayStatus === 'completed-late'
            ? 500 + (a.delayDays || 0)
            : a.delayStatus === 'due-today'
            ? 200
            : 0;
        const bScore =
          b.delayStatus === 'overdue'
            ? 1000 + (b.delayDays || 0)
            : b.delayStatus === 'completed-late'
            ? 500 + (b.delayDays || 0)
            : b.delayStatus === 'due-today'
            ? 200
            : 0;
        if (bScore !== aScore) return bScore - aScore;
        return (a.endKey || a.dueDayKey || '9999').localeCompare(
          b.endKey || b.dueDayKey || '9999'
        );
      });
  }, [allItemSpans, onlyDelayed, isTypeMatch]);

  // Helper to group any array of spanItems by their Parent PBI / KPI
  const buildPbiGroupsFromSpans = (spans) => {
    const sprintStartKey = sprintDays[0]?.key || null;
    const sprintEndKey = sprintDays[sprintDays.length - 1]?.key || null;
    const groupMap = new Map();

    for (const sp of spans) {
      const cat = getWorkItemTypeMeta(sp.type).category;
      const isSelfPbi = cat === 'pbi' || cat === 'feature';
      const rawPid = isSelfPbi ? null : (sp.parentId ?? sp.parent?.id ?? null);
      const pid = rawPid != null ? (Number(rawPid) || rawPid) : null;
      const groupId = isSelfPbi
        ? `pbi-${sp.id}`
        : pid
        ? `pbi-${pid}`
        : 'standalone';

      if (!groupMap.has(groupId)) {
        const pbiMeta = isSelfPbi
          ? pbiLookupMap.get(sp.id) || pbiLookupMap.get(String(sp.id)) || sp
          : pid
          ? pbiLookupMap.get(pid) || pbiLookupMap.get(String(pid)) || pbiLookupMap.get(rawPid)
          : null;

        groupMap.set(groupId, {
          groupId,
          isStandalone: groupId === 'standalone',
          pbi: pbiMeta || {
            id: pid || '—',
            title:
              groupId === 'standalone'
                ? 'การ์ดเดี่ยวที่ไม่ได้ผูกใต้ PBI (Standalone Cards)'
                : sp.parentTitle || `PBI #${pid}`,
            type: 'Product Backlog Item',
            state: '',
            webUrl: sp.webUrl && pid ? sp.webUrl.replace(/\/\d+$/, `/${pid}`) : '#',
          },
          selfPbiSpan: isSelfPbi ? sp : null,
          children: [],
        });
      }

      const grp = groupMap.get(groupId);
      if (isSelfPbi) {
        grp.selfPbiSpan = sp;
      } else {
        grp.children.push(sp);
      }
    }

    const result = [];
    for (const grp of groupMap.values()) {
      const childList =
        grp.children.length > 0
          ? grp.children
          : grp.selfPbiSpan
          ? [grp.selfPbiSpan]
          : [];

      const pbiBase = grp.pbi;
      const startCandidates = [
        pbiBase?.startKey,
        ...childList.map((c) => c.startKey),
      ]
        .filter(Boolean)
        .sort();
      const plannedEndCandidates = [
        pbiBase?.plannedEndKey,
        ...childList.map((c) => c.plannedEndKey),
      ]
        .filter(Boolean)
        .sort();
      const endCandidates = [
        pbiBase?.endKey,
        ...childList.map((c) => c.endKey),
      ]
        .filter(Boolean)
        .sort();

      const startKey = startCandidates[0] || endCandidates[0] || null;
      const plannedEndKey =
        plannedEndCandidates[plannedEndCandidates.length - 1] || startKey;
      const endKey =
        endCandidates[endCandidates.length - 1] || plannedEndKey || startKey;

      const clampedStartKey =
        startKey && sprintStartKey && sprintEndKey
          ? startKey < sprintStartKey
            ? sprintStartKey
            : startKey > sprintEndKey
            ? sprintEndKey
            : startKey
          : startKey;
      const clampedEndKey =
        endKey && sprintStartKey && sprintEndKey
          ? endKey > sprintEndKey
            ? sprintEndKey
            : endKey < sprintStartKey
            ? sprintStartKey
            : endKey
          : clampedStartKey;

      const activeDayKeys = [];
      if (clampedStartKey && clampedEndKey) {
        for (const d of sprintDays) {
          if (
            d.key >= clampedStartKey &&
            d.key <= clampedEndKey &&
            !d.isWeekend &&
            !d.isTeamHoliday
          ) {
            activeDayKeys.push(d.key);
          }
        }
      }

      const doneCount = childList.filter(
        (c) => getStateCategory(c.state) === 'done'
      ).length;
      const totalCount = childList.length;
      const totalPlannedEffort = childList.reduce(
        (s, c) => s + (c.plannedEffort || 0),
        0
      );
      const totalActualEffort = childList.reduce(
        (s, c) => s + (c.actualEffort || 0),
        0
      );
      const isAllDone =
        totalCount > 0
          ? doneCount === totalCount
          : getStateCategory(grp.pbi?.state) === 'done';

      result.push({
        ...grp,
        startKey,
        plannedEndKey,
        endKey,
        clampedStartKey,
        clampedEndKey,
        activeDayKeys,
        isDraggedBeyondPlan: false,
        isAllDone,
        doneCount,
        totalCount,
        totalPlannedEffort,
        totalActualEffort,
        delayStatus: isAllDone ? 'done' : 'not-done',
        delayDays: 0,
      });
    }

    return result.sort((a, b) => {
      if (a.isStandalone !== b.isStandalone) return a.isStandalone ? 1 : -1;
      // Incomplete PBIs first, then completed PBIs, then by start date
      if (a.isAllDone !== b.isAllDone) return a.isAllDone ? 1 : -1;
      return (a.startKey || '9999').localeCompare(b.startKey || '9999');
    });
  };

  const scheduledPbiGroups = useMemo(
    () => buildPbiGroupsFromSpans(scheduledCardList),
    [scheduledCardList, pbiLookupMap, sprintDays]
  );

  // Reset PBI groups expansion when iteration changes (start collapsed by default)
  useEffect(() => {
    setExpandedPbiGroups(new Set());
  }, [iteration?.id, iteration?.path]);

  const toggleMemberExpand = (name) => {
    setExpandedMembers((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const expandableMembers = useMemo(
    () => scheduleRows.filter((r) => r.itemSpans && r.itemSpans.length > 0),
    [scheduleRows]
  );

  const isAllMembersExpanded =
    expandableMembers.length > 0 &&
    expandableMembers.every((r) => expandedMembers.has(r.name));

  const toggleAllMembersSwitch = () => {
    if (isAllMembersExpanded) {
      setExpandedMembers(new Set());
    } else {
      setExpandedMembers(new Set(expandableMembers.map((r) => r.name)));
    }
  };

  const togglePbiGroupExpand = (groupId) => {
    setExpandedPbiGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const isAllPbiGroupsExpanded =
    scheduledPbiGroups.length > 0 &&
    scheduledPbiGroups.every((g) => expandedPbiGroups.has(g.groupId));

  const toggleAllPbiGroupsSwitch = () => {
    if (isAllPbiGroupsExpanded) {
      setExpandedPbiGroups(new Set());
    } else {
      setExpandedPbiGroups(new Set(scheduledPbiGroups.map((g) => g.groupId)));
    }
  };

  const baseWorkingDays = useMemo(
    () => sprintDays.filter((d) => !d.isWeekend && !d.isTeamHoliday).length,
    [sprintDays]
  );

  // Helper to render fixed-width day cells with a connected horizontal line (no text inside the bar)
  const renderConnectedTimelineCells = (spanObj, variant = 'card', titlePrefix = '') => {
    const cat = getStateCategory(spanObj.state);
    const isAllDone =
      variant === 'pbi'
        ? spanObj.isAllDone ?? (spanObj.totalCount > 0 ? spanObj.doneCount === spanObj.totalCount : cat === 'done')
        : cat === 'done';

    const dateLabel =
      spanObj.startKey === spanObj.endKey
        ? formatShortDate(spanObj.startKey)
        : `${formatShortDate(spanObj.startKey)} → ${formatShortDate(spanObj.endKey)}`;

    const hoverTitle =
      variant === 'pbi'
        ? `${titlePrefix}${
            spanObj.startKey
              ? `\nช่วงเวลา PBI: ${dateLabel} (${spanObj.activeDayKeys?.length || 1} วันทำการ)`
              : ''
          }\nสถานะ PBI: ${isAllDone ? 'เสร็จสิ้น (Done)' : 'ยังไม่เสร็จ (Incomplete)'} (เสร็จแล้ว ${spanObj.doneCount || 0}/${spanObj.totalCount || 0} ใบ)`
        : `${titlePrefix}${
            spanObj.startKey
              ? `\nช่วงเวลา: ${dateLabel} (${spanObj.activeDayKeys?.length || 1} วันทำการ)`
              : ''
          }${
            spanObj.isDraggedBeyondPlan && spanObj.plannedEndKey
              ? `\nกำหนดเดิม: ${formatShortDate(spanObj.plannedEndKey)} (ลากยาวเกินแผน ${spanObj.delayDays || 0} วัน)`
              : ''
          }`;

    return visibleDays.map((d, dIdx) => {
      const isInSpan =
        Boolean(spanObj.clampedStartKey && spanObj.clampedEndKey) &&
        d.key >= spanObj.clampedStartKey &&
        d.key <= spanObj.clampedEndKey;

      const continuesLeft =
        isInSpan &&
        dIdx > 0 &&
        visibleDays[dIdx - 1].key >= spanObj.clampedStartKey;
      const continuesRight =
        isInSpan &&
        dIdx < visibleDays.length - 1 &&
        visibleDays[dIdx + 1].key <= spanObj.clampedEndKey;

      let barColor = 'bg-warning';
      if (variant === 'pbi') {
        // PBI has ONLY 2 states: เสร็จ (isAllDone -> bg-link) vs ยังไม่เสร็จ (bg-ink: black in light mode, contrast in dark mode)
        barColor = isAllDone ? 'bg-link' : 'bg-ink';
      } else {
        const isDraggedDay =
          isInSpan &&
          spanObj.isDraggedBeyondPlan &&
          spanObj.plannedEndKey &&
          d.key > spanObj.plannedEndKey;

        if (spanObj.delayStatus === 'overdue' || isDraggedDay) {
          barColor = 'bg-error';
        } else if (isAllDone) {
          barColor = 'bg-link';
        } else {
          barColor = 'bg-warning';
        }
      }

      return (
        <td
          key={d.key}
          title={isInSpan ? hoverTitle : d.holidayName || ''}
          className={`p-0 relative align-middle w-[54px] min-w-[54px] max-w-[54px] sm:w-[58px] sm:min-w-[58px] sm:max-w-[58px] border-r border-hairline last:border-r-0 ${
            d.isTeamHoliday
              ? 'bg-error-soft/30'
              : d.isWeekend
              ? 'bg-canvas-soft-2/50'
              : d.isToday
              ? 'bg-brand-soft/10'
              : ''
          }`}
        >
          {isInSpan && (
            <div className="w-full py-2 flex items-center">
              <div
                className={`w-full ${
                  variant === 'pbi' ? 'h-2.5' : 'h-2'
                } ${barColor} ${
                  continuesLeft
                    ? '-ml-[1px] rounded-l-none'
                    : 'ml-1.5 rounded-l-full'
                } ${
                  continuesRight
                    ? '-mr-[1px] rounded-r-none'
                    : 'mr-1.5 rounded-r-full'
                } ${d.isTeamHoliday ? 'opacity-65' : ''}`}
              />
            </div>
          )}
        </td>
      );
    });
  };

  return (
    <section className="space-y-4 sm:space-y-6">
      {/* Header & Team Capacity + Delay Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4">
        <div className="bg-canvas rounded-md p-4 sm:p-5 shadow-level-3">
          <div className="text-caption-mono uppercase text-mute">
            SPRINT WORKING DAYS
          </div>
          <div className="text-display-md text-ink mt-1 font-mono">
            {baseWorkingDays} วันทำการ{' '}
            <span className="text-body-sm text-body font-mono">
              ({baseWorkingDays * 6}h/คน)
            </span>
          </div>
          <div className="text-caption text-body mt-1">
            {holidaysInSprint.length > 0 ? (
              <span className="text-error-deep font-medium">
                หยุดราชการ/ตรุษจีน {holidaysInSprint.length} วัน (
                {holidaysInSprint.map((h) => h.holidayName).join(', ')})
              </span>
            ) : (
              <span>ไม่มีวันหยุดราชการใน Sprint นี้ (คิดวันละ 6 ชม.)</span>
            )}
          </div>
        </div>

        <div className="bg-primary text-on-primary rounded-md p-4 sm:p-5 shadow-level-3">
          <div className="text-caption-mono uppercase text-mute">
            WORKLOAD STATUS (เกณฑ์ ±6 ชม.)
          </div>
          <div className="text-display-md text-on-primary mt-1 font-mono">
            {teamTotals.membersCanTakeMore} คน{' '}
            <span className="text-body-sm text-cyan font-mono">
              รับงานเพิ่มได้
            </span>
          </div>
          <div className="text-caption text-mute mt-1 font-mono">
            พอดี {teamTotals.membersFit} คน · งานล้น {teamTotals.membersOverloaded} คน
          </div>
        </div>

        <div className="bg-canvas rounded-md p-4 sm:p-5 shadow-level-3">
          <div className="text-caption-mono uppercase text-mute">
            TOTAL SPRINT EFFORT VS CAP
          </div>
          <div className="text-display-md text-ink mt-1 font-mono">
            {formatNumber(teamTotals.totalPlanned)}h{' '}
            <span className="text-body-sm text-mute">
              / {formatNumber(teamTotals.totalCapacity)}h
            </span>
          </div>
          <div className="text-caption text-body mt-1">
            ทำจริงแล้ว {formatNumber(teamTotals.totalActual)} ชม. ({teamTotals.utilization}% ของ Cap รวม)
          </div>
        </div>

        {/* Overdue Cards Highlight Card */}
        <div
          onClick={() => {
            setOnlyDelayed(true);
            setScheduleMode('cards');
          }}
          className={`rounded-md p-4 sm:p-5 shadow-level-3 cursor-pointer transition-all ${
            teamTotals.overdueCount > 0
              ? 'bg-error-soft/50 border border-error/30'
              : 'bg-canvas'
          }`}
        >
          <div className="text-caption-mono uppercase text-error-deep flex items-center justify-between">
            <span>OVERDUE (ยังไม่เสร็จแต่เลยกำหนด)</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="text-display-md text-error-deep mt-1 font-mono">
            {teamTotals.overdueCount} ใบ
          </div>
          <div className="text-caption text-body mt-1">
            คลิกเพื่อดูการ์ดที่เลย Due/Finish Date
          </div>
        </div>

        {/* Completed Late Cards Highlight Card */}
        <div
          onClick={() => {
            setOnlyDelayed(true);
            setScheduleMode('cards');
          }}
          className="bg-canvas rounded-md p-4 sm:p-5 shadow-level-3 cursor-pointer hover:bg-canvas-soft transition-colors"
        >
          <div className="text-caption-mono uppercase text-warning-deep">
            COMPLETED LATE (เสร็จช้ากว่ากำหนด)
          </div>
          <div className="text-display-md text-warning-deep mt-1 font-mono">
            {teamTotals.completedLateCount} ใบ
          </div>
          <div className="text-caption text-body mt-1">
            ปิดงานหลังวัน Due/Finish Date ที่ตั้งไว้
          </div>
        </div>
      </div>

      {/* Main Team Schedule & Card Timeline Container */}
      <div className="bg-canvas rounded-md shadow-level-3 overflow-hidden">
        <div className="p-4 sm:p-6 border-b border-hairline space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
            <div>
              <div className="text-caption-mono uppercase text-mute">
                TEAM SCHEDULE
              </div>
              <h2 className="text-display-sm text-ink mt-0.5">
                ตารางเวลาทีม ({iteration?.name || 'Sprint'}).
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Mode Switcher */}
              <div className="inline-flex flex-wrap bg-canvas-soft p-1 rounded-pill-sm border border-hairline w-full sm:w-auto">
                <button
                  onClick={() => setScheduleMode('matrix')}
                  className={`flex-1 sm:flex-initial px-2.5 sm:px-3 py-1.5 sm:py-1 rounded-pill-sm text-caption-mono transition-colors ${
                    scheduleMode === 'matrix'
                      ? 'bg-primary text-on-primary font-medium'
                      : 'text-body hover:text-ink'
                  }`}
                >
                  ตารางรายคน (Matrix)
                </button>
                <button
                  onClick={() => setScheduleMode('cards')}
                  className={`flex-1 sm:flex-initial px-2.5 sm:px-3 py-1.5 sm:py-1 rounded-pill-sm text-caption-mono transition-colors ${
                    scheduleMode === 'cards'
                      ? 'bg-primary text-on-primary font-medium'
                      : 'text-body hover:text-ink'
                  }`}
                >
                  ตารางเวลาการ์ดตาม PBI ({scheduledPbiGroups.length} กลุ่ม · {scheduledCardList.length} ใบ)
                </button>
              </div>

              {scheduleMode === 'matrix' ? (
                /* Single Switch Button for Expand / Collapse All Members */
                <button
                  type="button"
                  role="switch"
                  aria-checked={isAllMembersExpanded}
                  onClick={toggleAllMembersSwitch}
                  className={`h-8 px-3 rounded-pill-sm border text-caption-mono inline-flex items-center gap-2 transition-colors ${
                    isAllMembersExpanded
                      ? 'bg-primary text-on-primary border-ink font-medium'
                      : 'bg-canvas-soft hover:bg-canvas-soft-2 text-ink border-hairline'
                  }`}
                >
                  <span
                    className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                      isAllMembersExpanded
                        ? 'bg-cyan justify-end'
                        : 'bg-hairline-strong justify-start'
                    }`}
                  >
                    <span className="w-3 h-3 rounded-full bg-white shadow-2xs" />
                  </span>
                  <span>
                    {isAllMembersExpanded ? 'กางดูการ์ดทุกคนอยู่' : 'กางดูการ์ดทุกคน'}
                  </span>
                </button>
              ) : (
                <>
                  {/* Single Switch Button for Expand / Collapse All PBI Groups */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isAllPbiGroupsExpanded}
                    onClick={toggleAllPbiGroupsSwitch}
                    className={`h-8 px-3 rounded-pill-sm border text-caption-mono inline-flex items-center gap-2 transition-colors ${
                      isAllPbiGroupsExpanded
                        ? 'bg-primary text-on-primary border-ink font-medium'
                        : 'bg-canvas-soft hover:bg-canvas-soft-2 text-ink border-hairline'
                    }`}
                  >
                    <span
                      className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                        isAllPbiGroupsExpanded
                          ? 'bg-cyan justify-end'
                          : 'bg-hairline-strong justify-start'
                      }`}
                    >
                      <span className="w-3 h-3 rounded-full bg-white shadow-2xs" />
                    </span>
                    <span>
                      {isAllPbiGroupsExpanded ? 'กางดูทุก PBI อยู่' : 'กางดูทุก PBI'}
                    </span>
                  </button>

                  <button
                    onClick={() => setOnlyDelayed((v) => !v)}
                    className={`h-8 px-3 rounded-sm border text-caption-mono transition-colors ${
                      onlyDelayed
                        ? 'bg-error-soft text-error-deep border-error/40 font-medium'
                        : 'bg-canvas-soft text-ink border-hairline'
                    }`}
                  >
                    {onlyDelayed
                      ? '★ แสดงเฉพาะการ์ดที่ล่าช้า'
                      : 'กรองเฉพาะการ์ดที่ล่าช้า'}
                  </button>
                </>
              )}

              <button
                onClick={() => setShowWeekends((v) => !v)}
                className="h-8 px-3 rounded-sm bg-canvas-soft hover:bg-canvas-soft-2 border border-hairline text-caption-mono text-ink"
              >
                {showWeekends ? 'ซ่อน ส.-อา.' : 'แสดง ส.-อา.'}
              </button>
            </div>
          </div>

          {/* Card Type Filter & Legend Bar (PBI / TASK / BUG / TEST) */}
          <div className="pt-3 border-t border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0 sm:flex-wrap">
              <span className="text-caption-mono uppercase text-mute mr-1 shrink-0">
                TYPE:
              </span>
              {[
                { id: 'ALL', label: 'ทั้งหมด (All)', count: typeSummaryCounts.ALL, dot: 'bg-ink' },
                { id: 'task', label: 'TASK (งานย่อย)', count: typeSummaryCounts.task, dot: 'bg-link' },
                { id: 'bug', label: 'BUG (บั๊ก)', count: typeSummaryCounts.bug, dot: 'bg-error' },
                { id: 'test', label: 'TEST (ทดสอบ)', count: typeSummaryCounts.test, dot: 'bg-violet' },
                { id: 'pbi', label: 'PBI (Backlog)', count: typeSummaryCounts.pbi, dot: 'bg-cyan' },
              ].map((btn) => {
                const active =
                  btn.id === 'ALL'
                    ? isAllTypeSelected
                    : !isAllTypeSelected && selectedTypeCategories.has(btn.id);
                return (
                  <button
                    key={btn.id}
                    onClick={() => handleTypeToggle(btn.id)}
                    className={`h-7 px-2.5 rounded-full text-caption-mono inline-flex items-center gap-1.5 border transition-colors shrink-0 cursor-pointer ${
                      active
                        ? 'bg-primary text-on-primary border-ink font-medium shadow-xs'
                        : 'bg-canvas-soft text-body border-hairline hover:text-ink hover:border-hairline-strong'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${btn.dot}`} />
                    <span>{btn.label}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                        active ? 'bg-white/20 text-white' : 'bg-canvas text-ink'
                      }`}
                    >
                      {btn.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-caption text-mute">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-2.5 rounded-full bg-ink inline-block" />
                <span>PBI (ยังไม่เสร็จ)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-2.5 rounded-full bg-link inline-block" />
                <span>PBI / การ์ดเสร็จแล้ว</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-2 rounded-full bg-warning inline-block" />
                <span>การ์ดย่อยกำลังทำ</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-2 rounded-full bg-error inline-block" />
                <span>การ์ดย่อยล่าช้า/เลยกำหนด</span>
              </span>
            </div>
          </div>
        </div>

        {/* MODE 1: MEMBER DAILY MATRIX + EXPANDABLE PBI & CARD TIMELINE LINES */}
        {scheduleMode === 'matrix' && (
          <div className="overflow-x-auto">
            <table className="w-full table-fixed border-collapse min-w-[820px] sm:min-w-[1000px]">
              <thead>
                <tr className="bg-canvas-soft border-b border-hairline text-left">
                  <th className="py-2.5 px-2.5 sm:py-3 sm:px-4 text-caption-mono uppercase text-body sticky left-0 bg-canvas-soft z-10 w-[175px] min-w-[175px] max-w-[175px] sm:w-[245px] sm:min-w-[245px] sm:max-w-[245px] lg:w-[290px] lg:min-w-[290px] lg:max-w-[290px] border-r border-hairline">
                    OWNER / TEAM MEMBER
                  </th>
                  <th className="py-2.5 px-2.5 sm:py-3 sm:px-3 text-caption-mono uppercase text-body text-right w-[155px] min-w-[155px] max-w-[155px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[190px] border-r border-hairline">
                    SPRINT CAP ({baseWorkingDays}D × 6H) & DELAY
                  </th>
                  {visibleDays.map((d) => (
                    <th
                      key={d.key}
                      title={d.holidayName || ''}
                      className={`py-2 px-1 text-center w-[54px] min-w-[54px] max-w-[54px] sm:w-[58px] sm:min-w-[58px] sm:max-w-[58px] border-r border-hairline last:border-r-0 ${
                        d.isToday
                          ? 'bg-link-bg-soft/60 text-link-deep'
                          : d.isTeamHoliday
                          ? 'bg-error-soft/60 text-error-deep'
                          : d.isWeekend
                          ? 'bg-canvas-soft-2 text-mute'
                          : 'text-body'
                      }`}
                    >
                      <div className="text-[10px] font-mono uppercase">
                        {d.weekdayShort}
                      </div>
                      <div className="text-caption-mono font-medium text-ink">
                        {d.dayNumber} {d.monthShort}
                      </div>
                      {d.isTeamHoliday && (
                        <div className="text-[9px] text-error-deep truncate max-w-[50px] mx-auto font-medium">
                          {d.holidayName}
                        </div>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-hairline text-body-sm">
                {scheduleRows.map((member) => {
                  const isExpanded = expandedMembers.has(member.name);
                  const isUnassigned = member.name === 'Unassigned';
                  const filteredMemberSpans = member.itemSpans.filter((t) =>
                    isTypeMatch(t.type)
                  );

                  if (
                    !isAllTypeSelected &&
                    filteredMemberSpans.length === 0
                  ) {
                    return null;
                  }

                  const memberPbiGroups = isExpanded
                    ? buildPbiGroupsFromSpans(filteredMemberSpans)
                    : [];

                  return (
                    <React.Fragment key={member.name}>
                      <tr
                        onClick={() => toggleMemberExpand(member.name)}
                        className="hover:bg-canvas-soft/80 cursor-pointer transition-colors"
                      >
                        {/* Sticky Owner Name Cell + Card Type Breakdown Badges */}
                        <td className="py-2.5 px-2.5 sm:py-3 sm:px-4 sticky left-0 bg-canvas z-10 border-r border-hairline w-[175px] min-w-[175px] max-w-[175px] sm:w-[245px] sm:min-w-[245px] sm:max-w-[245px] lg:w-[290px] lg:min-w-[290px] lg:max-w-[290px]">
                          <div className="flex items-start gap-1.5 sm:gap-2.5">
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4 text-body shrink-0 mt-0.5" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-body shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="text-body-sm-strong text-ink truncate">
                                {member.name}
                              </div>
                              <div className="text-caption-mono text-mute flex flex-wrap items-center gap-1 mt-0.5">
                                <span>
                                  เสร็จ {member.doneCards}/{member.items.length} ใบ
                                </span>
                                {!isUnassigned && (
                                  <span className="hidden sm:inline">
                                    · {member.workingDaysCount} วันทำการ (Cap{' '}
                                    {formatNumber(member.totalCapacityHours)}h)
                                  </span>
                                )}
                                {member.leaveDaysCount > 0 && (
                                  <span className="text-error-deep font-medium">
                                    · ลา {member.leaveDaysCount} วัน
                                  </span>
                                )}
                              </div>

                              {/* Per-member breakdown of Task / Bug / Test / PBI */}
                              {member.items.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                  {member.typeCounts.task > 0 && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-xs bg-link-bg-soft text-link-deep border border-link/25 font-mono text-[10px] font-medium">
                                      <span className="w-1.5 h-1.5 rounded-full bg-link" />
                                      TASK {member.typeCounts.task}
                                    </span>
                                  )}
                                  {member.typeCounts.bug > 0 && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-xs bg-error-soft text-error-deep border border-error/25 font-mono text-[10px] font-medium">
                                      <span className="w-1.5 h-1.5 rounded-full bg-error" />
                                      BUG {member.typeCounts.bug}
                                    </span>
                                  )}
                                  {member.typeCounts.test > 0 && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-xs bg-violet-soft text-violet-deep border border-violet/25 font-mono text-[10px] font-medium">
                                      <span className="w-1.5 h-1.5 rounded-full bg-violet" />
                                      TEST {member.typeCounts.test}
                                    </span>
                                  )}
                                  {member.typeCounts.pbi > 0 && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-xs bg-primary text-on-primary font-mono text-[10px] font-medium">
                                      <span className="w-1.5 h-1.5 rounded-full bg-cyan" />
                                      PBI {member.typeCounts.pbi}
                                    </span>
                                  )}
                                  {member.typeCounts.other > 0 && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-xs bg-canvas-soft-2 text-body border border-hairline font-mono text-[10px]">
                                      OTHER {member.typeCounts.other}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Total Sprint Cap (Working Days * 6h) & Delay Summary Cell */}
                        <td className="py-2.5 px-2.5 sm:px-3 text-right font-mono border-r border-hairline whitespace-nowrap w-[155px] min-w-[155px] max-w-[155px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[190px] space-y-1">
                          <div className="flex items-center justify-end gap-2">
                            {!isUnassigned && (
                              <span className="text-caption text-ink font-medium">
                                {formatNumber(member.totalPlannedEffort)}h /{' '}
                                {formatNumber(member.totalCapacityHours)}h
                              </span>
                            )}
                            {isUnassigned ? (
                              <span className="text-caption text-mute">
                                ยังไม่ระบุเจ้าของ
                              </span>
                            ) : member.capStatus === 'can-take-more' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-soft/70 text-cyan-deep border border-cyan-deep/30 text-[11px] font-medium">
                                รับงานเพิ่มได้
                              </span>
                            ) : member.capStatus === 'overloaded' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-error-soft text-error-deep text-[11px] font-medium">
                                งานล้น
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-link-bg-soft text-link-deep text-[11px] font-medium">
                                พอดี
                              </span>
                            )}
                          </div>

                          <div>
                            {member.overdueCards > 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-error-soft text-error-deep text-[10px] font-medium">
                                <AlertTriangle className="w-2.5 h-2.5" />
                                การ์ดช้า {member.overdueCards} ใบ (สูงสุด{' '}
                                {member.maxDelayDays}d)
                              </span>
                            ) : member.completedLateCards > 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep text-[10px]">
                                เสร็จช้า {member.completedLateCards} ใบ
                              </span>
                            ) : (
                              <span className="text-[10px] text-mute">
                                ทำจริงแล้ว {formatNumber(member.totalActualEffort)} ชม.
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Day-by-Day Summary Cells (Fixed width matching header & expanded rows) */}
                        {visibleDays.map((d) => {
                          const cell = member.dayCells[d.key];
                          if (!cell)
                            return (
                              <td
                                key={d.key}
                                className="w-[54px] min-w-[54px] max-w-[54px] sm:w-[58px] sm:min-w-[58px] sm:max-w-[58px] border-r border-hairline last:border-r-0"
                              />
                            );

                          if (cell.isTeamHoliday) {
                            return (
                              <td
                                key={d.key}
                                className="py-2 px-1 text-center w-[54px] min-w-[54px] max-w-[54px] sm:w-[58px] sm:min-w-[58px] sm:max-w-[58px] bg-error-soft/40 border-r border-hairline last:border-r-0"
                                title={cell.holidayName || 'วันหยุดราชการ/บริษัท'}
                              >
                                <span className="text-[10px] font-mono text-error-deep font-medium block">
                                  หยุด
                                </span>
                              </td>
                            );
                          }

                          if (cell.isPersonalLeave) {
                            return (
                              <td
                                key={d.key}
                                className="py-2 px-1 text-center w-[54px] min-w-[54px] max-w-[54px] sm:w-[58px] sm:min-w-[58px] sm:max-w-[58px] bg-error-soft/70 border-r border-hairline last:border-r-0"
                                title={`${member.name} ลางาน`}
                              >
                                <span className="text-[10px] font-mono text-error-deep font-medium">
                                  ลา
                                </span>
                              </td>
                            );
                          }

                          if (d.isWeekend) {
                            return (
                              <td
                                key={d.key}
                                className="py-2 px-1 text-center w-[54px] min-w-[54px] max-w-[54px] sm:w-[58px] sm:min-w-[58px] sm:max-w-[58px] bg-canvas-soft-2/60 border-r border-hairline last:border-r-0"
                              />
                            );
                          }

                          const visibleScheduledItems = cell.scheduledItems.filter(
                            (si) => isTypeMatch(si.type)
                          );
                          const count = visibleScheduledItems.length;
                          const hrs = isAllTypeSelected
                            ? Number(cell.plannedDayEffort.toFixed(1))
                            : Number(
                                visibleScheduledItems
                                  .reduce(
                                    (acc, si) =>
                                      acc +
                                      (si.plannedEffort || 0) /
                                        Math.max(1, si.activeDayKeys?.length || 1),
                                    0
                                  )
                                  .toFixed(1)
                              );
                          const hasOverdue = visibleScheduledItems.some(
                            (i) => i.delayStatus === 'overdue'
                          );
                          const allDone =
                            count > 0 &&
                            visibleScheduledItems.every(
                              (i) => getStateCategory(i.state) === 'done'
                            );
                          const continuesLeft = visibleScheduledItems.some(
                            (si) => si.clampedStartKey && si.clampedStartKey < d.key
                          );
                          const continuesRight = visibleScheduledItems.some(
                            (si) => si.clampedEndKey && si.clampedEndKey > d.key
                          );

                          return (
                            <td
                              key={d.key}
                              className={`relative py-2 px-1 text-center w-[54px] min-w-[54px] max-w-[54px] sm:w-[58px] sm:min-w-[58px] sm:max-w-[58px] border-r border-hairline last:border-r-0 transition-colors ${
                                count > 0
                                  ? hasOverdue
                                    ? 'bg-error-soft/50'
                                    : allDone
                                    ? 'bg-link-bg-soft/40'
                                    : 'bg-warning-soft/50'
                                  : ''
                              }`}
                              title={
                                count > 0
                                  ? visibleScheduledItems
                                      .map(
                                        (i) =>
                                          `[${getWorkItemTypeMeta(i.type).shortLabel}] #${i.id} ${i.title} (${formatShortDate(i.startKey)} → ${formatShortDate(i.endKey)} · ${i.state})${
                                            i.delayDays > 0
                                              ? ` [ช้า ${i.delayDays} วัน]`
                                              : ''
                                          }`
                                      )
                                      .join('\n')
                                  : 'ไม่มีการ์ดที่ระบุวันทำงานตรงกับวันนี้'
                              }
                            >
                              {count > 0 ? (
                                <>
                                  <div className="flex flex-col items-center leading-tight">
                                    <span
                                      className={`text-[11px] font-mono font-medium ${
                                        hasOverdue
                                          ? 'text-error-deep'
                                          : allDone
                                          ? 'text-link-deep'
                                          : 'text-warning-deep'
                                      }`}
                                    >
                                      {hrs > 0
                                        ? `${formatNumber(hrs)}h`
                                        : `${count} ใบ`}
                                    </span>
                                    {hrs > 0 && (
                                      <span className="text-[10px] font-mono text-mute">
                                        {count} ใบ
                                      </span>
                                    )}
                                    {/* Colored dots indicating card types active on this day */}
                                    <div className="flex items-center justify-center gap-0.5 mt-0.5">
                                      {visibleScheduledItems.slice(0, 4).map((si) => (
                                        <span
                                          key={si.id}
                                          className={`w-1.5 h-1.5 rounded-full ${
                                            getWorkItemTypeMeta(si.type).dotClass
                                          }`}
                                        />
                                      ))}
                                    </div>
                                  </div>
                                  {/* Connected multi-day bottom timeline strip */}
                                  <div
                                    className={`absolute bottom-0.5 h-1 ${
                                      continuesLeft ? 'left-0 rounded-l-none' : 'left-1 rounded-l-full'
                                    } ${
                                      continuesRight ? 'right-0 rounded-r-none' : 'right-1 rounded-r-full'
                                    } ${
                                      hasOverdue
                                        ? 'bg-error'
                                        : allDone
                                        ? 'bg-link'
                                        : 'bg-warning'
                                    }`}
                                  />
                                </>
                              ) : (
                                <span className="text-hairline-strong font-mono text-[10px]">
                                  ·
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>

                      {/* Expanded Rows: Grouped by PBI (with PBI Timeline Bar + Child Card Connected Timeline Bars, NO TEXT inside bars) */}
                      {isExpanded &&
                        memberPbiGroups.map((pbiGrp) => {
                          const pbiItem = pbiGrp.pbi;
                          return (
                            <React.Fragment
                              key={`${member.name}-${pbiGrp.groupId}`}
                            >
                              {/* PBI / KPI Timeline Row */}
                              {!pbiGrp.isStandalone && (
                                <tr className="bg-canvas-soft-2/70 text-caption">
                                  <td className="py-1.5 px-2.5 pl-4 sm:px-3 sm:pl-6 sticky left-0 bg-canvas-soft-2 z-10 border-r border-hairline w-[175px] min-w-[175px] max-w-[175px] sm:w-[245px] sm:min-w-[245px] sm:max-w-[245px] lg:w-[290px] lg:min-w-[290px] lg:max-w-[290px]">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <WorkItemTypeBadge
                                        type={pbiItem.type || 'Product Backlog Item'}
                                      />
                                      {pbiItem.webUrl ? (
                                        <a
                                          href={pbiItem.webUrl}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="font-mono text-ink font-semibold hover:text-link hover:underline shrink-0"
                                        >
                                          #{pbiItem.id}
                                        </a>
                                      ) : (
                                        <span className="font-mono text-ink font-semibold shrink-0">
                                          #{pbiItem.id}
                                        </span>
                                      )}
                                      <span
                                        className="text-ink font-medium truncate"
                                        title={pbiItem.title}
                                      >
                                        {pbiItem.title}
                                      </span>
                                    </div>
                                    <div className="font-mono text-[10px] text-mute mt-0.5 truncate">
                                      ช่วงวัน PBI: {formatShortDate(pbiGrp.startKey)} →{' '}
                                      {formatShortDate(pbiGrp.endKey)}
                                    </div>
                                  </td>

                                  <td className="py-1.5 px-2.5 sm:px-3 text-right border-r border-hairline whitespace-nowrap w-[155px] min-w-[155px] max-w-[155px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[190px]">
                                    <div className="text-[11px] font-mono text-ink font-medium">
                                      {pbiGrp.isAllDone ? (
                                        <span className="text-link font-semibold">✓ เสร็จ</span>
                                      ) : (
                                        <span className="text-ink font-semibold">ยังไม่เสร็จ</span>
                                      )}{' '}
                                      {pbiGrp.doneCount}/{pbiGrp.totalCount} ใบ
                                    </div>
                                    <div className="text-[10px] font-mono text-mute">
                                      รวม {formatNumber(pbiGrp.totalPlannedEffort)}h
                                    </div>
                                  </td>

                                  {renderConnectedTimelineCells(
                                    pbiGrp,
                                    'pbi',
                                    `[PBI] #${pbiItem.id} ${pbiItem.title}`
                                  )}
                                </tr>
                              )}

                              {/* Child Cards under this PBI */}
                              {(pbiGrp.children.length > 0
                                ? pbiGrp.children
                                : pbiGrp.selfPbiSpan
                                ? [pbiGrp.selfPbiSpan]
                                : []
                              ).map((task) => {
                                const typeMeta = getWorkItemTypeMeta(task.type);
                                return (
                                  <tr
                                    key={`${member.name}-${task.id}`}
                                    className="bg-canvas-soft/60 hover:bg-canvas-soft text-caption"
                                  >
                                    <td className="py-2 px-2.5 pl-6 sm:px-4 sm:pl-10 sticky left-0 bg-canvas-soft z-10 border-r border-hairline w-[175px] min-w-[175px] max-w-[175px] sm:w-[245px] sm:min-w-[245px] sm:max-w-[245px] lg:w-[290px] lg:min-w-[290px] lg:max-w-[290px]">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <WorkItemTypeBadge type={task.type} />
                                        <a
                                          href={task.webUrl}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="font-mono text-link hover:underline shrink-0"
                                        >
                                          #{task.id}
                                        </a>
                                        <span
                                          className="text-ink truncate font-medium"
                                          title={task.title}
                                        >
                                          {task.title}
                                        </span>
                                      </div>
                                      <div className="font-mono text-[11px] text-mute mt-0.5 truncate">
                                        {formatShortDate(task.startKey)} →{' '}
                                        {formatShortDate(task.endKey)}{' '}
                                        <span className="text-[10px] text-ink/70">
                                          ({task.activeDayKeys.length} วัน)
                                        </span>
                                      </div>
                                    </td>

                                    <td className="py-2 px-2.5 sm:px-3 text-right border-r border-hairline whitespace-nowrap w-[155px] min-w-[155px] max-w-[155px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[190px]">
                                      <DelayBadge item={task} />
                                      <div className="text-[10px] font-mono text-mute mt-0.5">
                                        {task.state} · Planned{' '}
                                        {formatNumber(task.plannedEffort)}h
                                      </div>
                                    </td>

                                    {renderConnectedTimelineCells(
                                      task,
                                      'card',
                                      `[${typeMeta.shortLabel}] #${task.id} ${task.title}`
                                    )}
                                  </tr>
                                );
                              })}
                            </React.Fragment>
                          );
                        })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* MODE 2: CARD SCHEDULE GROUPED BY PBI (KPI) WITH DAILY PBI & CARD TIMELINE BARS */}
        {scheduleMode === 'cards' && (
          <>
            {/* Mobile Grouped Card List (< md) */}
            <div className="md:hidden divide-y divide-hairline">
              {scheduledPbiGroups.map((grp) => {
                const isGrpExpanded = expandedPbiGroups.has(grp.groupId);
                const pbi = grp.pbi;
                return (
                  <div key={grp.groupId} className="bg-canvas">
                    {/* Mobile PBI Group Header */}
                    <div
                      onClick={() => togglePbiGroupExpand(grp.groupId)}
                      className="p-3.5 bg-canvas-soft-2/80 flex flex-col gap-2 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-1.5 min-w-0">
                          {isGrpExpanded ? (
                            <ChevronDown className="w-4 h-4 text-body shrink-0 mt-0.5" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-body shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <WorkItemTypeBadge
                                type={pbi.type || 'Product Backlog Item'}
                              />
                              {!grp.isStandalone && (
                                <span className="font-mono text-caption text-ink font-semibold">
                                  #{pbi.id}
                                </span>
                              )}
                            </div>
                            <div className="text-body-sm-strong text-ink mt-1 leading-snug">
                              {pbi.title}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full border font-mono text-[11px] shrink-0 ${
                            grp.isAllDone
                              ? 'bg-link-bg-soft text-link-deep border-link/30 font-medium'
                              : 'bg-canvas text-ink border-hairline-strong font-medium'
                          }`}
                        >
                          {grp.isAllDone ? '✓ เสร็จแล้ว' : 'ยังไม่เสร็จ'} ({grp.doneCount}/{grp.totalCount})
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] font-mono text-mute pl-5">
                        <span>
                          ช่วงวัน PBI: {formatShortDate(grp.startKey)} →{' '}
                          {formatShortDate(grp.endKey)} ({grp.activeDayKeys.length}d)
                        </span>
                        <span>Planned {formatNumber(grp.totalPlannedEffort)}h</span>
                      </div>
                    </div>

                    {/* Mobile Child Cards */}
                    {isGrpExpanded && (
                      <div className="divide-y divide-hairline border-t border-hairline">
                        {(grp.children.length > 0
                          ? grp.children
                          : grp.selfPbiSpan
                          ? [grp.selfPbiSpan]
                          : []
                        ).map((item) => (
                          <div
                            key={item.id}
                            className={`p-3.5 pl-6 space-y-2 ${
                              item.delayStatus === 'overdue'
                                ? 'bg-error-soft/20'
                                : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <WorkItemTypeBadge type={item.type} />
                                <a
                                  href={item.webUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-mono text-caption text-link hover:underline shrink-0 inline-flex items-center gap-1"
                                >
                                  #{item.id}
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                              <DelayBadge item={item} />
                            </div>

                            <div className="text-body-sm-strong text-ink leading-snug">
                              {item.title}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-caption">
                              <div className="text-ink font-medium">
                                {item.assignedTo?.name || (
                                  <span className="text-mute font-normal">
                                    Unassigned
                                  </span>
                                )}
                              </div>
                              <span className="px-2 py-0.5 rounded-full bg-canvas-soft border border-hairline text-caption">
                                {item.state}
                              </span>
                            </div>

                            <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-hairline font-mono text-[11px]">
                              <div>
                                <div className="text-[10px] text-mute uppercase">
                                  START
                                </div>
                                <div className="text-body mt-0.5">
                                  {formatShortDate(item.startKey || item.startDayKey)}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] text-mute uppercase">
                                  DUE / END
                                </div>
                                <div className="text-ink font-medium mt-0.5">
                                  {formatShortDate(
                                    item.endKey || item.plannedEndKey || item.dueDayKey
                                  )}
                                  {item.activeDayKeys?.length > 1 && (
                                    <span className="ml-1 text-[10px] text-mute">
                                      ({item.activeDayKeys.length}d)
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="text-[10px] text-mute uppercase">
                                  CLOSED
                                </div>
                                <div className="text-mute mt-0.5">
                                  {formatShortDate(item.closedDayKey)}
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {scheduledPbiGroups.length === 0 && (
                <div className="py-10 px-4 text-center text-body-md text-mute">
                  ไม่พบการ์ดที่ตรงกับเงื่อนไขใน Sprint นี้
                </div>
              )}
            </div>

            {/* Tablet & Desktop PBI-Grouped Schedule Table with Daily Timeline Bars (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full table-fixed border-collapse min-w-[920px]">
                <thead>
                  <tr className="bg-canvas-soft border-b border-hairline text-left">
                    <th className="py-2.5 px-4 text-caption-mono uppercase text-body sticky left-0 bg-canvas-soft z-10 w-[260px] min-w-[260px] max-w-[260px] lg:w-[310px] lg:min-w-[310px] lg:max-w-[310px] border-r border-hairline">
                      PBI (KPI) & CHILD CARDS
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body w-[150px] min-w-[150px] max-w-[150px] border-r border-hairline">
                      OWNER & STATE
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right w-[170px] min-w-[170px] max-w-[170px] border-r border-hairline">
                      START → DUE & DELAY
                    </th>
                    {visibleDays.map((d) => (
                      <th
                        key={d.key}
                        title={d.holidayName || ''}
                        className={`py-2 px-1 text-center w-[54px] min-w-[54px] max-w-[54px] sm:w-[58px] sm:min-w-[58px] sm:max-w-[58px] border-r border-hairline last:border-r-0 ${
                          d.isToday
                            ? 'bg-link-bg-soft/60 text-link-deep'
                            : d.isTeamHoliday
                            ? 'bg-error-soft/60 text-error-deep'
                            : d.isWeekend
                            ? 'bg-canvas-soft-2 text-mute'
                            : 'text-body'
                        }`}
                      >
                        <div className="text-[10px] font-mono uppercase">
                          {d.weekdayShort}
                        </div>
                        <div className="text-caption-mono font-medium text-ink">
                          {d.dayNumber} {d.monthShort}
                        </div>
                        {d.isTeamHoliday && (
                          <div className="text-[9px] text-error-deep truncate max-w-[50px] mx-auto font-medium">
                            {d.holidayName}
                          </div>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-body-sm">
                  {scheduledPbiGroups.map((grp) => {
                    const isGrpExpanded = expandedPbiGroups.has(grp.groupId);
                    const pbi = grp.pbi;

                    return (
                      <React.Fragment key={grp.groupId}>
                        {/* PBI / KPI Group Header Row with Connected PBI Daily Timeline Bar */}
                        <tr
                          onClick={() => togglePbiGroupExpand(grp.groupId)}
                          className="bg-canvas-soft-2/75 hover:bg-canvas-soft-2 cursor-pointer transition-colors"
                        >
                          <td className="py-2.5 px-3.5 sticky left-0 bg-canvas-soft-2 z-10 border-r border-hairline w-[260px] min-w-[260px] max-w-[260px] lg:w-[310px] lg:min-w-[310px] lg:max-w-[310px]">
                            <div className="flex items-start gap-2 min-w-0">
                              {isGrpExpanded ? (
                                <ChevronDown className="w-4 h-4 text-ink shrink-0 mt-0.5" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-ink shrink-0 mt-0.5" />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <WorkItemTypeBadge
                                    type={pbi.type || 'Product Backlog Item'}
                                  />
                                  {!grp.isStandalone && (
                                    <a
                                      href={pbi.webUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      className="font-mono text-caption text-ink font-semibold hover:text-link hover:underline shrink-0 inline-flex items-center gap-1"
                                    >
                                      #{pbi.id}
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  )}
                                  {pbi.isExternal && !grp.isStandalone && (
                                    <span className="px-1.5 py-0.2 rounded-xs bg-canvas border border-hairline text-[10px] font-mono text-mute shrink-0">
                                      EXT
                                    </span>
                                  )}
                                </div>
                                <div
                                  className="text-body-sm-strong text-ink truncate mt-0.5"
                                  title={pbi.title}
                                >
                                  {pbi.title}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-2.5 px-3 border-r border-hairline w-[150px] min-w-[150px] max-w-[150px]">
                            <div className="font-mono text-caption text-ink font-medium">
                              {grp.isAllDone ? (
                                <span className="text-link font-semibold">✓ เสร็จแล้ว</span>
                              ) : (
                                <span className="text-ink font-semibold">ยังไม่เสร็จ</span>
                              )}{' '}
                              ({grp.doneCount}/{grp.totalCount} ใบ)
                            </div>
                            <div className="text-[11px] font-mono text-mute mt-0.5">
                              Planned {formatNumber(grp.totalPlannedEffort)}h
                            </div>
                          </td>

                          <td className="py-2.5 px-3 text-right border-r border-hairline w-[170px] min-w-[170px] max-w-[170px] whitespace-nowrap">
                            <div className="font-mono text-caption text-ink font-medium">
                              {formatShortDate(grp.startKey)} →{' '}
                              {formatShortDate(grp.endKey)}
                            </div>
                            <div className="text-[10px] font-mono text-mute mt-0.5">
                              {grp.activeDayKeys.length > 0
                                ? `ระยะเวลา ${grp.activeDayKeys.length} วันทำการ`
                                : 'ไม่ระบุวัน'}
                            </div>
                          </td>

                          {renderConnectedTimelineCells(
                            grp,
                            'pbi',
                            `[PBI] #${pbi.id} ${pbi.title}`
                          )}
                        </tr>

                        {/* Child Card Rows under this PBI */}
                        {isGrpExpanded &&
                          (grp.children.length > 0
                            ? grp.children
                            : grp.selfPbiSpan
                            ? [grp.selfPbiSpan]
                            : []
                          ).map((item) => {
                            const typeMeta = getWorkItemTypeMeta(item.type);
                            return (
                              <tr
                                key={item.id}
                                className={`hover:bg-canvas-soft transition-colors ${
                                  item.delayStatus === 'overdue'
                                    ? 'bg-error-soft/15'
                                    : 'bg-canvas'
                                }`}
                              >
                                <td className="py-2 px-3.5 pl-9 sticky left-0 bg-canvas z-10 border-r border-hairline w-[260px] min-w-[260px] max-w-[260px] lg:w-[310px] lg:min-w-[310px] lg:max-w-[310px]">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <WorkItemTypeBadge type={item.type} />
                                    <a
                                      href={item.webUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="font-mono text-caption text-link hover:underline shrink-0"
                                    >
                                      #{item.id}
                                    </a>
                                    <span
                                      className="text-ink font-medium truncate text-caption"
                                      title={item.title}
                                    >
                                      {item.title}
                                    </span>
                                  </div>
                                  <div className="font-mono text-[10px] text-mute mt-0.5">
                                    Planned {formatNumber(item.plannedEffort)}h · Actual{' '}
                                    {formatNumber(item.actualEffort)}h
                                  </div>
                                </td>

                                <td className="py-2 px-3 border-r border-hairline w-[150px] min-w-[150px] max-w-[150px]">
                                  <div className="text-caption font-medium text-ink truncate">
                                    {item.assignedTo?.name || (
                                      <span className="text-mute font-normal">
                                        Unassigned
                                      </span>
                                    )}
                                  </div>
                                  <span className="inline-block mt-0.5 px-2 py-0.2 rounded-full bg-canvas-soft border border-hairline text-[10px]">
                                    {item.state}
                                  </span>
                                </td>

                                <td className="py-2 px-3 text-right border-r border-hairline w-[170px] min-w-[170px] max-w-[170px] whitespace-nowrap">
                                  <DelayBadge item={item} />
                                  <div className="font-mono text-[10px] text-mute mt-0.5">
                                    {formatShortDate(item.startKey)} →{' '}
                                    {formatShortDate(item.endKey)} (
                                    {item.activeDayKeys.length}d)
                                  </div>
                                </td>

                                {renderConnectedTimelineCells(
                                  item,
                                  'card',
                                  `[${typeMeta.shortLabel}] #${item.id} ${item.title}`
                                )}
                              </tr>
                            );
                          })}
                      </React.Fragment>
                    );
                  })}
                  {scheduledPbiGroups.length === 0 && (
                    <tr>
                      <td
                        colSpan={3 + visibleDays.length}
                        className="py-12 text-center text-body-md text-mute"
                      >
                        ไม่พบการ์ดที่ตรงกับเงื่อนไขใน Sprint นี้
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
