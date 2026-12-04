import React, { useMemo, useState, useEffect, useCallback } from 'react';
import {
  Calendar,
  Clock,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  Eye,
  RotateCcw,
  User,
  GitPullRequest,
} from 'lucide-react';
import AnimatedCounter from './AnimatedCounter.jsx';
import {
  DONE_STATES,
  getStateCategory,
  getDetailedStateCategory,
  isCodeReviewState,
  getWorkItemTypeMeta,
  normalizeWorkItemType,
  isExecuteTestTask,
  toDateKey,
  formatNumber,
  formatShortDate,
  hasCardPr,
} from '../utils/workItemHelpers.js';
import { useI18n } from '../i18n/index.jsx';

export { getWorkItemTypeMeta, normalizeWorkItemType };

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
  const { t } = useI18n();
  const cat = getWorkItemTypeMeta(item?.type).category;
  const isDone = getStateCategory(item?.state) === 'done';

  if (cat === 'pbi') {
    return isDone ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success-soft text-success-deep text-caption-mono font-medium">
        {t('✓ Done')}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-canvas-soft text-ink border border-hairline-strong text-caption-mono font-medium">
        {t('Incomplete')}
      </span>
    );
  }

  // Test cards NEVER count as delayed
  if (cat === 'test') {
    return isDone ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success-soft text-success-deep text-caption-mono font-medium">
        {t('✓ Test Done')}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-soft text-violet-deep text-caption-mono">
        {t('Test Card')}
      </span>
    );
  }

  // Code Review cards show as "Review" or "Review (PR)" instead of overdue
  if (isCodeReviewState(item?.state) || item?.delayStatus === 'in-review') {
    const cardHasPr = hasCardPr(item);
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep border border-warning/40 text-caption-mono font-medium shrink-0">
        <Eye className="w-3 h-3" />
        {cardHasPr ? t('Review (PR)') : t('Review')}
      </span>
    );
  }

  if (!item?.assignedTo?.name || item.assignedTo.name === 'Unassigned') {
    return <span className="text-caption-mono text-mute">—</span>;
  }
  const { delayStatus, delayDays } = item;
  if (!delayStatus || delayStatus === 'no-date') {
    return (
      <span className="text-caption-mono text-mute">{t('No Due Date')}</span>
    );
  }
  if (delayStatus === 'overdue') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-error-soft text-error-deep border border-error/30 text-caption-mono font-medium">
        <AlertTriangle className="w-3 h-3" />
        {t('Overdue {{days}}d', { days: delayDays })}
      </span>
    );
  }
  if (delayStatus === 'completed-late') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep border border-warning/30 text-caption-mono font-medium">
        {t('Done {{days}}d late', { days: delayDays })}
      </span>
    );
  }
  if (delayStatus === 'due-today') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep text-caption-mono font-medium">
        {t('Due today')}
      </span>
    );
  }
  if (delayStatus === 'on-track') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-canvas-soft-2 text-body border border-hairline text-caption-mono">
        {t('{{days}}d left', { days: Math.abs(delayDays) })}
      </span>
    );
  }
  if (delayStatus === 'completed-ontime') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success-soft text-success-deep text-caption-mono">
        {t('Completed on time')}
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
  customHolidaysMap = {},
  onToggleHolidayDate,
  onResetCustomHolidays,
  onOpenConfigModal,
  onOpenMemberProfile,
  onSelectAssignee,
  onSelectCard,
}) {
  const { t, intlLocale } = useI18n();
  const [expandedMembers, setExpandedMembers] = useState(() => new Set());
  const [expandedPbiGroups, setExpandedPbiGroups] = useState(() => new Set());
  const [expandedExecTasks, setExpandedExecTasks] = useState(() => new Set());
  const [showWeekends, setShowWeekends] = useState(false);
  const [showHolidayPicker, setShowHolidayPicker] = useState(false);
  const [scheduleMode, setScheduleMode] = useState('matrix'); // 'matrix' | 'cards'
  const [onlyDelayed, setOnlyDelayed] = useState(false);
  const [onlyReview, setOnlyReview] = useState(false);
  const [selectedTypeCategories, setSelectedTypeCategories] = useState(
    () => new Set(['ALL'])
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
        return new Set([id]);
      }
      if (next.has(id)) {
        next.delete(id);
        if (next.size === 0) {
          return new Set(['ALL']);
        }
      } else {
        next.add(id);
        const allTypes = ['task', 'bug', 'test', 'pbi'];
        if (allTypes.every((typeId) => next.has(typeId))) {
          return new Set(['ALL']);
        }
      }
      return next;
    });
  }, []);

  const todayKey = useMemo(() => toDateKey(new Date()), []);

  // 1. Generate list of days in the Sprint (applying user-selectable holiday overrides!)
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
      const defaultIsHoliday = Boolean(matchedHoliday);
      const customOverride = customHolidaysMap?.[key];

      // Allow user to toggle any day as holiday or working day
      const isTeamHoliday =
        customOverride !== undefined ? Boolean(customOverride) : defaultIsHoliday;
      const holidayName = isTeamHoliday
        ? (typeof customOverride === 'string' && customOverride.trim()
            ? customOverride.trim()
            : matchedHoliday?.name || t('Custom holiday'))
        : null;

      days.push({
        key,
        date: new Date(cursor),
        dayNumber: cursor.getDate(),
        weekdayShort: cursor.toLocaleDateString(intlLocale, { weekday: 'short' }),
        monthShort: cursor.toLocaleDateString(intlLocale, { month: 'short' }),
        isWeekend,
        defaultIsHoliday,
        defaultHolidayName: matchedHoliday?.name || null,
        isTeamHoliday,
        holidayName,
        isToday: key === todayKey,
        isPastDay: key < todayKey,
      });
      cursor.setDate(cursor.getDate() + 1);
      count++;
    }
    return days;
  }, [iteration, items, teamDaysOff, customHolidaysMap, todayKey, t, intlLocale]);

  const holidaysInSprint = useMemo(
    () => sprintDays.filter((d) => !d.isWeekend && d.isTeamHoliday),
    [sprintDays]
  );

  const visibleDays = useMemo(
    () =>
      showWeekends ? sprintDays : sprintDays.filter((d) => !d.isWeekend),
    [sprintDays, showWeekends]
  );

  const sprintEndKey = sprintDays[sprintDays.length - 1]?.key || null;
  const isCurrentOrFutureSprint = Boolean(
    sprintEndKey && todayKey && sprintEndKey >= todayKey
  );

  // 2. Build Member Schedule Rows:
  // - Full Sprint Cap = Working Days * 6 hrs/day (shown at top SPRINT CAP)
  // - Remaining Sprint Cap = deduct 6h for each working day already passed (< todayKey)
  // - Remaining Work Effort = deduct hours of cards that are already Done!
  const scheduleRows = useMemo(() => {
    const memberMap = new Map();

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

    const rows = [];
    for (const member of memberMap.values()) {
      if (member.capacityPerDay === 0 && member.items.length === 0) {
        continue;
      }

      let workingDaysCount = 0;
      let remainingWorkingDaysCount = 0;
      let elapsedWorkingDaysCount = 0;
      let leaveDaysCount = 0;

      const dayCells = {};
      for (const d of sprintDays) {
        const isPersonalLeave = Boolean(findMatchingRange(d.key, member.daysOff));
        if (!d.isWeekend && !d.isTeamHoliday) {
          if (isPersonalLeave) {
            leaveDaysCount++;
          } else {
            workingDaysCount++;
            if (isCurrentOrFutureSprint && d.key < todayKey) {
              elapsedWorkingDaysCount++;
            } else {
              remainingWorkingDaysCount++;
            }
          }
        }
        dayCells[d.key] = {
          isWeekend: d.isWeekend,
          isTeamHoliday: d.isTeamHoliday,
          holidayName: d.holidayName,
          isPersonalLeave,
          scheduledItems: [],
          plannedDayEffort: 0,
          remainingDayEffort: 0,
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

      const itemSpans = member.items.map((it) => {
        const cat = getStateCategory(it.state);
        const typeCat = getWorkItemTypeMeta(it.type).category;
        const isReview = isCodeReviewState(it.state);

        // Enforce: Test cards never count as delayed, and Code Review shows as 'in-review'
        const effectiveDelayStatus =
          typeCat === 'test'
            ? cat === 'done'
              ? 'completed-ontime'
              : 'on-track'
            : isReview
            ? 'in-review'
            : it.delayStatus;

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

        let normEnd = plannedEnd;
        const isUnassignedItem =
          member.name === 'Unassigned' ||
          !it.assignedTo?.name ||
          it.assignedTo.name === 'Unassigned';

        if (!isUnassignedItem && typeCat !== 'test') {
          if (cat === 'done' && closedKey && normEnd && closedKey > normEnd) {
            normEnd = closedKey;
          } else if (
            cat !== 'done' &&
            !isReview &&
            todayKey &&
            normStart &&
            todayKey >= normStart &&
            normEnd &&
            todayKey > normEnd &&
            (effectiveDelayStatus === 'overdue' || cat === 'active')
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
          delayStatus: effectiveDelayStatus,
          startKey: normStart,
          plannedEndKey: plannedEnd,
          endKey: normEnd,
          clampedStartKey: clampedStart,
          clampedEndKey: clampedEnd,
          activeDayKeys,
          isDraggedBeyondPlan: Boolean(
            typeCat !== 'test' &&
              !isReview &&
              normEnd &&
              plannedEnd &&
              normEnd > plannedEnd
          ),
        };

        const spanLen = activeDayKeys.length || 1;
        const isCardDone = cat === 'done';
        for (const k of activeDayKeys) {
          if (dayCells[k]) {
            dayCells[k].scheduledItems.push(spanItem);
            const dayPlanned = (it.plannedEffort || 0) / spanLen;
            dayCells[k].plannedDayEffort += dayPlanned;
            // Deduct completed cards from remaining active workload
            if (!isCardDone) {
              dayCells[k].remainingDayEffort += dayPlanned;
            }
            dayCells[k].actualDayEffort += (it.actualEffort || 0) / spanLen;
            if (
              !isUnassignedItem &&
              typeCat !== 'test' &&
              (effectiveDelayStatus === 'overdue' ||
                effectiveDelayStatus === 'completed-late')
            ) {
              dayCells[k].overdueCount++;
            }
          }
        }

        return spanItem;
      });

      const dailyCap = 6;
      const totalCapacityHours = workingDaysCount * dailyCap;
      const elapsedCapacityHours = elapsedWorkingDaysCount * dailyCap;
      const remainingCapacityHours = remainingWorkingDaysCount * dailyCap;

      const totalPlannedEffort = member.items.reduce(
        (s, i) => s + (i.plannedEffort || 0),
        0
      );
      const completedPlannedEffort = member.items
        .filter((i) => getStateCategory(i.state) === 'done')
        .reduce((s, i) => s + (i.plannedEffort || 0), 0);
      // Deduct completed work from total work!
      const remainingPlannedEffort = Math.max(
        0,
        Number((totalPlannedEffort - completedPlannedEffort).toFixed(1))
      );

      const totalActualEffort = member.items.reduce(
        (s, i) => s + (i.actualEffort || 0),
        0
      );

      // Compare Remaining Work Effort vs Remaining Sprint Capacity (or Total vs Total for past sprints)
      const capRef = isCurrentOrFutureSprint
        ? remainingCapacityHours
        : totalCapacityHours;
      const effortRef = isCurrentOrFutureSprint
        ? remainingPlannedEffort
        : totalPlannedEffort;
      const minFitHours = Math.max(0, capRef - 6);

      const isUnassignedMember = member.name === 'Unassigned';
      const capStatus = isUnassignedMember
        ? 'unassigned'
        : effortRef > capRef
        ? 'overloaded'
        : effortRef >= minFitHours
        ? 'fit'
        : 'can-take-more';

      const doneCards = member.items.filter(
        (i) => getStateCategory(i.state) === 'done'
      ).length;
      const reviewCards = member.items.filter((i) =>
        isCodeReviewState(i.state)
      ).length;
      const overdueCards = isUnassignedMember
        ? 0
        : itemSpans.filter(
            (i) =>
              getWorkItemTypeMeta(i.type).category !== 'test' &&
              i.delayStatus === 'overdue'
          ).length;
      const completedLateCards = isUnassignedMember
        ? 0
        : itemSpans.filter(
            (i) =>
              getWorkItemTypeMeta(i.type).category !== 'test' &&
              i.delayStatus === 'completed-late'
          ).length;
      const maxDelayDays = isUnassignedMember
        ? 0
        : itemSpans.reduce(
            (max, i) =>
              getWorkItemTypeMeta(i.type).category !== 'test' &&
              (i.delayStatus === 'overdue' || i.delayStatus === 'completed-late')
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
        elapsedWorkingDaysCount,
        remainingWorkingDaysCount,
        leaveDaysCount,
        totalCapacityHours,
        elapsedCapacityHours,
        remainingCapacityHours,
        minFitHours,
        totalPlannedEffort,
        completedPlannedEffort,
        remainingPlannedEffort,
        totalActualEffort,
        capStatus,
        doneCards,
        reviewCards,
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
  }, [capacities, items, sprintDays, todayKey, isCurrentOrFutureSprint, sprintEndKey]);

  const typeSummaryCounts = useMemo(() => {
    const counts = { ALL: items.length, task: 0, bug: 0, test: 0, pbi: 0, other: 0 };
    for (const it of items) {
      const cat = getWorkItemTypeMeta(it.type).category;
      if (counts[cat] !== undefined) counts[cat]++;
      else counts.other++;
    }
    return counts;
  }, [items]);

  const baseWorkingDays = useMemo(
    () => sprintDays.filter((d) => !d.isWeekend && !d.isTeamHoliday).length,
    [sprintDays]
  );

  const elapsedSprintWorkingDays = useMemo(
    () =>
      isCurrentOrFutureSprint
        ? sprintDays.filter(
            (d) => !d.isWeekend && !d.isTeamHoliday && d.key < todayKey
          ).length
        : 0,
    [sprintDays, isCurrentOrFutureSprint, todayKey]
  );

  const remainingSprintWorkingDays = Math.max(
    0,
    baseWorkingDays - elapsedSprintWorkingDays
  );

  const teamTotals = useMemo(() => {
    const activeMembers = scheduleRows.filter((r) => r.name !== 'Unassigned');
    const totalCapacity = activeMembers.reduce(
      (s, r) => s + r.totalCapacityHours,
      0
    );
    const remainingCapacity = activeMembers.reduce(
      (s, r) => s + r.remainingCapacityHours,
      0
    );
    const totalPlanned = scheduleRows.reduce(
      (s, r) => s + r.totalPlannedEffort,
      0
    );
    const completedPlanned = scheduleRows.reduce(
      (s, r) => s + r.completedPlannedEffort,
      0
    );
    const remainingPlanned = scheduleRows.reduce(
      (s, r) => s + r.remainingPlannedEffort,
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

    const allSpans = scheduleRows.flatMap((r) => r.itemSpans || []);
    const overdueCount = allSpans.filter(
      (i) =>
        i.assignedTo?.name &&
        i.assignedTo.name !== 'Unassigned' &&
        getWorkItemTypeMeta(i.type).category !== 'test' &&
        i.delayStatus === 'overdue'
    ).length;
    const reviewCount = allSpans.filter((i) =>
      isCodeReviewState(i.state)
    ).length;
    const completedLateCount = allSpans.filter(
      (i) =>
        i.assignedTo?.name &&
        i.assignedTo.name !== 'Unassigned' &&
        getWorkItemTypeMeta(i.type).category !== 'test' &&
        i.delayStatus === 'completed-late'
    ).length;

    const utilization =
      totalCapacity > 0 ? Math.round((totalPlanned / totalCapacity) * 100) : 0;

    return {
      totalCapacity,
      remainingCapacity,
      totalPlanned,
      completedPlanned,
      remainingPlanned,
      totalActual,
      membersCanTakeMore,
      membersFit,
      membersOverloaded,
      totalLeaveDays,
      utilization,
      overdueCount,
      reviewCount,
      completedLateCount,
    };
  }, [scheduleRows]);

  const allItemSpans = useMemo(
    () => scheduleRows.flatMap((r) => r.itemSpans || []),
    [scheduleRows]
  );

  const pbiLookupMap = useMemo(() => {
    const sprintStartKey = sprintDays[0]?.key || null;
    const spanById = new Map(allItemSpans.map((s) => [Number(s.id), s]));
    const rawParentMap = new Map();

    const registerParent = (parentObj, isExternal = false) => {
      if (!parentObj || parentObj.id == null) return;
      const numId = Number(parentObj.id);
      if (!isNaN(numId)) {
        rawParentMap.set(numId, { ...parentObj, id: numId, isExternal });
      }
    };

    for (const it of items) {
      const cat = getWorkItemTypeMeta(it.type).category;
      if (cat === 'pbi' || cat === 'feature') {
        registerParent(it, false);
      }
    }
    for (const ext of externalParents) {
      const numId = Number(ext.id);
      if (!rawParentMap.has(numId)) {
        registerParent(ext, true);
      }
    }
    for (const it of items) {
      const rawPid = it.parentId ?? it.parent?.id ?? null;
      const numPid = rawPid ? Number(rawPid) : null;
      if (numPid && !rawParentMap.has(numPid)) {
        const foundInSprint = items.find((x) => Number(x.id) === numPid);
        // Only register as PBI parent if the referenced parent is NOT a Task (since ExecuteTest Task can be parent of Test cards)
        if (foundInSprint) {
          const pCat = getWorkItemTypeMeta(foundInSprint.type).category;
          if (pCat !== 'task') {
            registerParent(foundInSprint, false);
          }
        } else {
          registerParent(
            {
              id: numPid,
              title: it.parentTitle || `Parent PBI #${numPid}`,
              type: 'Product Backlog Item',
              state: 'Active',
              webUrl: it.webUrl ? it.webUrl.replace(/\/\d+$/, `/${numPid}`) : '#',
            },
            true
          );
        }
      }
    }

    const childrenByParentId = new Map();
    for (const sp of allItemSpans) {
      const spId = Number(sp.id);
      if (rawParentMap.has(spId)) {
        if (!childrenByParentId.has(spId)) {
          childrenByParentId.set(spId, []);
        }
        continue;
      }
      const rawPid = sp.parentId ?? sp.parent?.id ?? null;
      const numPid = rawPid ? Number(rawPid) : null;
      if (numPid) {
        if (!childrenByParentId.has(numPid)) {
          childrenByParentId.set(numPid, []);
        }
        childrenByParentId.get(numPid).push(sp);
      }
    }

    const computeAggregatedPbiSpan = (pbiObj, children = []) => {
      const selfSpan = pbiObj?.id ? spanById.get(Number(pbiObj.id)) : null;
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
      const children = childrenByParentId.get(pid) || [];
      const agg = computeAggregatedPbiSpan(parent, children);
      map.set(pid, agg);
      map.set(String(pid), agg);
    }
    return map;
  }, [allItemSpans, items, externalParents, sprintDays, sprintEndKey]);

  const scheduledCardList = useMemo(() => {
    return allItemSpans
      .filter((it) => {
        if (!isTypeMatch(it.type)) {
          return false;
        }
        if (onlyReview) {
          return isCodeReviewState(it.state) || it.delayStatus === 'in-review';
        }
        if (onlyDelayed) {
          const cat = getWorkItemTypeMeta(it.type).category;
          if (cat === 'pbi' || cat === 'test') return false;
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
  }, [allItemSpans, onlyDelayed, onlyReview, isTypeMatch]);

  // Nest Test Cards under ExecuteTest Task within a group
  const nestExecuteTestChildren = (children = []) => {
    const execTasks = children.filter(isExecuteTestTask);
    if (execTasks.length === 0) {
      return children.map((c) => ({ ...c, nestedTestCards: [] }));
    }

    const execById = new Map(execTasks.map((t) => [Number(t.id), { ...t, nestedTestCards: [] }]));
    const firstExecId = Number(execTasks[0].id);
    const remaining = [];

    for (const child of children) {
      const cId = Number(child.id);
      if (execById.has(cId)) continue;
      const cat = getWorkItemTypeMeta(child.type).category;
      if (cat === 'test') {
        const targetId =
          child.parentId && execById.has(Number(child.parentId))
            ? Number(child.parentId)
            : firstExecId;
        execById.get(targetId).nestedTestCards.push(child);
      } else {
        remaining.push({ ...child, nestedTestCards: [] });
      }
    }

    return [...remaining, ...Array.from(execById.values())];
  };

  const buildPbiGroupsFromSpans = (spans) => {
    const sprintStartKey = sprintDays[0]?.key || null;
    const spanById = new Map(allItemSpans.map((s) => [Number(s.id), s]));
    const groupMap = new Map();

    // Resolve PBI group even if a Test Card's parentId points to an ExecuteTest Task
    const resolveRootPbiId = (sp) => {
      let rawPid = sp.parentId ?? sp.parent?.id ?? null;
      let numPid = rawPid ? Number(rawPid) : null;
      if (numPid && !pbiLookupMap.has(numPid)) {
        const parentSpan = spanById.get(numPid);
        if (parentSpan?.parentId) {
          numPid = Number(parentSpan.parentId);
        }
      }
      return numPid;
    };

    for (const sp of spans) {
      const cat = getWorkItemTypeMeta(sp.type).category;
      const isSelfPbi = cat === 'pbi' || cat === 'feature';
      const pid = isSelfPbi ? null : resolveRootPbiId(sp);
      const groupId = isSelfPbi
        ? `pbi-${sp.id}`
        : pid
        ? `pbi-${pid}`
        : 'standalone';

      if (!groupMap.has(groupId)) {
        const pbiMeta = isSelfPbi
          ? pbiLookupMap.get(Number(sp.id)) || sp
          : pid
          ? pbiLookupMap.get(pid)
          : null;

        groupMap.set(groupId, {
          groupId,
          isStandalone: groupId === 'standalone',
          pbi: pbiMeta || {
            id: pid || '—',
            title:
              groupId === 'standalone'
                ? t('Standalone Cards (No Parent PBI)')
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
      const rawChildList =
        grp.children.length > 0
          ? grp.children
          : grp.selfPbiSpan
          ? [grp.selfPbiSpan]
          : [];

      const structuredChildren = nestExecuteTestChildren(rawChildList);

      const pbiBase = grp.pbi;
      const startCandidates = [
        pbiBase?.startKey,
        ...rawChildList.map((c) => c.startKey),
      ]
        .filter(Boolean)
        .sort();
      const plannedEndCandidates = [
        pbiBase?.plannedEndKey,
        ...rawChildList.map((c) => c.plannedEndKey),
      ]
        .filter(Boolean)
        .sort();
      const endCandidates = [
        pbiBase?.endKey,
        ...rawChildList.map((c) => c.endKey),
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

      const doneCount = rawChildList.filter(
        (c) => getStateCategory(c.state) === 'done'
      ).length;
      const totalCount = rawChildList.length;
      const totalPlannedEffort = rawChildList.reduce(
        (s, c) => s + (c.plannedEffort || 0),
        0
      );
      const totalActualEffort = rawChildList.reduce(
        (s, c) => s + (c.actualEffort || 0),
        0
      );
      const isAllDone =
        totalCount > 0
          ? doneCount === totalCount
          : getStateCategory(grp.pbi?.state) === 'done';

      result.push({
        ...grp,
        children: structuredChildren,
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
      if (a.isAllDone !== b.isAllDone) return a.isAllDone ? 1 : -1;
      return (a.startKey || '9999').localeCompare(b.startKey || '9999');
    });
  };

  const scheduledPbiGroups = useMemo(
    () => buildPbiGroupsFromSpans(scheduledCardList),
    [scheduledCardList, pbiLookupMap, sprintDays]
  );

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

  const toggleExecTaskExpand = (taskId) => {
    setExpandedExecTasks((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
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

  // UX Status Colors for Schedule Bars:
  // To Do = Gray (bg-hairline-strong)
  // In Progress = Blue (bg-link)
  // Code Review = Amber (bg-warning)
  // Done = Green (bg-success)
  // Overdue = Red (bg-error)
  const getBarColorForSpan = (spanObj, variant = 'card', isDraggedDay = false) => {
    if (variant === 'pbi') {
      const isAllDone =
        spanObj.isAllDone ??
        (spanObj.totalCount > 0
          ? spanObj.doneCount === spanObj.totalCount
          : getStateCategory(spanObj.state) === 'done');
      return isAllDone ? 'bg-success' : 'bg-ink';
    }

    const detail = getDetailedStateCategory(spanObj.state);
    const typeCat = getWorkItemTypeMeta(spanObj.type).category;

    if (detail === 'done') {
      return 'bg-success';
    }
    if (detail === 'review') {
      return 'bg-warning';
    }
    if (
      typeCat !== 'test' &&
      (spanObj.delayStatus === 'overdue' || isDraggedDay)
    ) {
      return 'bg-error';
    }
    if (detail === 'in-progress') {
      return 'bg-link';
    }
    return 'bg-hairline-strong';
  };

  const renderConnectedTimelineCells = (spanObj, variant = 'card', titlePrefix = '') => {
    const detail = getDetailedStateCategory(spanObj.state);
    const isAllDone =
      variant === 'pbi'
        ? spanObj.isAllDone ??
          (spanObj.totalCount > 0
            ? spanObj.doneCount === spanObj.totalCount
            : detail === 'done')
        : detail === 'done';

    const dateLabel =
      spanObj.startKey === spanObj.endKey
        ? formatShortDate(spanObj.startKey)
        : `${formatShortDate(spanObj.startKey)} → ${formatShortDate(spanObj.endKey)}`;

    const hoverTitle =
      variant === 'pbi'
        ? `${titlePrefix}${
            spanObj.startKey
              ? `\n${t('PBI span: {{dates}} ({{days}} working days)', {
                  dates: dateLabel,
                  days: spanObj.activeDayKeys?.length || 1,
                })}`
              : ''
          }\n${t('PBI status: {{status}} ({{done}}/{{total}} done)', {
            status: isAllDone ? t('Done') : t('Incomplete'),
            done: spanObj.doneCount || 0,
            total: spanObj.totalCount || 0,
          })}`
        : `${titlePrefix}\n${t('State: {{state}}', { state: spanObj.state })}${
            spanObj.startKey
              ? `\n${t('Span: {{dates}} ({{days}} working days)', {
                  dates: dateLabel,
                  days: spanObj.activeDayKeys?.length || 1,
                })}`
              : ''
          }${
            spanObj.isDraggedBeyondPlan && spanObj.plannedEndKey
              ? `\n${t('Original due: {{date}} (extended {{days}}d past plan)', {
                  date: formatShortDate(spanObj.plannedEndKey),
                  days: spanObj.delayDays || 0,
                })}`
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

      const isDraggedDay =
        isInSpan &&
        spanObj.isDraggedBeyondPlan &&
        spanObj.plannedEndKey &&
        d.key > spanObj.plannedEndKey;

      const barColor = getBarColorForSpan(spanObj, variant, isDraggedDay);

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
              ? 'bg-link-bg-soft/20'
              : ''
          }`}
        >
          {isInSpan && (
            <div className="relative w-full py-2 flex items-center min-h-[28px]">
              <div
                className={`absolute top-1/2 -translate-y-1/2 z-10 ${
                  variant === 'pbi' ? 'h-2.5' : 'h-2'
                } ${barColor} ${
                  continuesLeft
                    ? '-left-[1px] rounded-l-none'
                    : 'left-1.5 rounded-l-full'
                } ${
                  continuesRight
                    ? '-right-[1px] rounded-r-none'
                    : 'right-1.5 rounded-r-full'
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
          <div className="flex items-center justify-between gap-2">
            <span className="text-caption-mono uppercase text-mute">
              {t('SPRINT CAP ({{days}}D × 6H)', { days: baseWorkingDays })}
            </span>
          </div>
          <div className="text-display-md text-ink mt-1 font-mono">
            <AnimatedCounter value={baseWorkingDays * 6} suffix={t('h/person')} />{' '}
            <span className="text-body-sm text-body font-mono">
              {t('({{days}}d)', { days: baseWorkingDays })}
            </span>
          </div>
          <div className="text-caption text-body mt-1">
            {isCurrentOrFutureSprint && elapsedSprintWorkingDays > 0 ? (
              <span>
                {t('{{days}}d elapsed (-{{hours}}h) ·', {
                  days: elapsedSprintWorkingDays,
                  hours: elapsedSprintWorkingDays * 6,
                })}{' '}
                <strong className="text-link-deep">
                  {t('{{hours}}h/person left', {
                    hours: remainingSprintWorkingDays * 6,
                  })}
                </strong>
              </span>
            ) : holidaysInSprint.length > 0 ? (
              <span className="text-error-deep font-medium">
                {t('{{count}} holiday(s) ({{dates}})', {
                  count: holidaysInSprint.length,
                  dates: holidaysInSprint
                    .map((h) => `${h.dayNumber} ${h.monthShort}`)
                    .join(', '),
                })}
              </span>
            ) : (
              <span>{t('No holidays in this sprint (6h/day)')}</span>
            )}
          </div>
        </div>

        <div className="bg-primary text-on-primary rounded-md p-4 sm:p-5 shadow-level-3">
          <div className="text-caption-mono uppercase text-mute">
            {t('WORKLOAD STATUS (REMAINING HRS)')}
          </div>
          <div className="text-display-md text-on-primary mt-1 font-mono">
            <AnimatedCounter value={teamTotals.membersCanTakeMore} suffix={t(' people')} />{' '}
            <span className="text-body-sm text-cyan font-mono">
              {t('can take more')}
            </span>
          </div>
          <div className="text-caption text-mute mt-1 font-mono">
            {t('Fit {{fit}} · Overloaded {{over}}', {
              fit: teamTotals.membersFit,
              over: teamTotals.membersOverloaded,
            })}
          </div>
        </div>

        <div className="bg-canvas rounded-md p-4 sm:p-5 shadow-level-3">
          <div className="text-caption-mono uppercase text-mute">
            {t('REMAINING EFFORT VS REMAINING CAP')}
          </div>
          <div className="text-display-md text-ink mt-1 font-mono">
            <AnimatedCounter value={teamTotals.remainingPlanned} decimals={1} suffix="h" />{' '}
            <span className="text-body-sm text-mute">
              / <AnimatedCounter value={teamTotals.remainingCapacity} decimals={1} suffix="h" />{' '}
              {t('left')}
            </span>
          </div>
          <div className="text-caption text-body mt-1">
            {t('Full sprint: Planned {{planned}}h (Done', {
              planned: formatNumber(teamTotals.totalPlanned),
            })}{' '}
            <span className="text-success-deep font-medium">
              -{formatNumber(teamTotals.completedPlanned)}h
            </span>{' '}
            {t('of {{cap}}h cap)', {
              cap: formatNumber(teamTotals.totalCapacity),
            })}
          </div>
        </div>

        {/* Code Review / Waiting for Review Card */}
        <div
          onClick={() => {
            setOnlyReview((v) => !v);
            setOnlyDelayed(false);
            setScheduleMode('cards');
          }}
          className={`rounded-md p-4 sm:p-5 shadow-level-3 cursor-pointer transition-all ${
            onlyReview
              ? 'bg-warning-soft border-2 border-warning shadow-level-4'
              : 'bg-warning-soft/50 border border-warning/30 hover:bg-warning-soft/70'
          }`}
        >
          <div className="text-caption-mono uppercase text-warning-deep flex items-center justify-between">
            <span className="font-semibold">
              {onlyReview ? t('REVIEW ★ FILTERED') : t('REVIEW')}
            </span>
            <Eye className="w-4 h-4 shrink-0" />
          </div>
          <div className="text-display-md text-warning-deep mt-1 font-mono">
            <AnimatedCounter value={teamTotals.reviewCount} suffix={t(' cards')} />
          </div>
          <div className="text-caption text-body mt-1">
            {t('Dev complete, awaiting PR / code review (click to filter)')}
          </div>
        </div>

        {/* Overdue Cards Highlight Card */}
        <div
          onClick={() => {
            setOnlyDelayed((v) => !v);
            setOnlyReview(false);
            setScheduleMode('cards');
          }}
          className={`rounded-md p-4 sm:p-5 shadow-level-3 cursor-pointer transition-all ${
            onlyDelayed
              ? 'bg-error-soft border-2 border-error shadow-level-4'
              : teamTotals.overdueCount > 0
              ? 'bg-error-soft/50 border border-error/30 hover:bg-error-soft/70'
              : 'bg-canvas hover:bg-canvas-soft'
          }`}
        >
          <div className="text-caption-mono uppercase text-error-deep flex items-center justify-between">
            <span className="font-semibold">
              {onlyDelayed ? t('OVERDUE ★ FILTERED') : t('OVERDUE')}
            </span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="text-display-md text-error-deep mt-1 font-mono">
            <AnimatedCounter value={teamTotals.overdueCount} suffix={t(' cards')} />
          </div>
          <div className="text-caption text-body mt-1">
            {t('Completed late: {{count}} cards (click to filter)', {
              count: teamTotals.completedLateCount,
            })}
          </div>
        </div>
      </div>

      {/* Interactive Holiday Selector Panel */}
      {showHolidayPicker && (
        <div className="bg-canvas rounded-md p-4 sm:p-5 shadow-level-3 border border-hairline space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-caption-mono uppercase text-mute">
                {t('SELECTABLE SPRINT HOLIDAYS')}
              </div>
              <h3 className="text-body-md-strong text-ink">
                {t('Click to toggle holidays in this sprint (recalculates working hours immediately)')}
              </h3>
            </div>
            {Object.keys(customHolidaysMap || {}).length > 0 &&
              onResetCustomHolidays && (
                <button
                  type="button"
                  onClick={onResetCustomHolidays}
                  className="h-8 px-3 rounded-sm bg-canvas-soft hover:bg-canvas-soft-2 border border-hairline text-caption-mono text-ink inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('Reset default holidays')}</span>
                </button>
              )}
          </div>

          <div className="flex flex-wrap gap-2">
            {sprintDays
              .filter((d) => !d.isWeekend)
              .map((d) => {
                const active = d.isTeamHoliday;
                return (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => onToggleHolidayDate?.(d.key, !active)}
                    className={`px-3 py-2 rounded-sm border text-left transition-all flex items-center gap-2 ${
                      active
                        ? 'bg-error-soft text-error-deep border-error/40 font-medium shadow-xs'
                        : 'bg-canvas-soft hover:bg-canvas-soft-2 text-ink border-hairline'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={active}
                      readOnly
                      className="w-3.5 h-3.5 rounded-xs accent-red-600 pointer-events-none"
                    />
                    <div className="text-caption-mono">
                      <div>
                        {d.weekdayShort} {d.dayNumber} {d.monthShort}
                      </div>
                      {d.defaultHolidayName && (
                        <div className="text-[10px] opacity-80 truncate max-w-[120px]">
                          {d.defaultHolidayName}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {/* Main Team Schedule & Card Timeline Container */}
      <div className="bg-canvas rounded-md shadow-level-3 overflow-hidden">
        <div className="p-4 sm:p-6 border-b border-hairline space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
            <div>
              <div className="text-caption-mono uppercase text-mute">
                {t('TEAM SCHEDULE · SPRINT CAP ({{hours}}H TOTAL)', {
                  hours: baseWorkingDays * 6,
                })}
              </div>
              <h2 className="text-display-sm text-ink mt-0.5">
                {t('Team Schedule ({{sprint}}) · Click any date header to toggle holidays', {
                  sprint: iteration?.name || 'Sprint',
                })}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex flex-wrap bg-canvas-soft p-1 rounded-pill-sm border border-hairline w-full sm:w-auto">
                <button
                  onClick={() => setScheduleMode('matrix')}
                  className={`flex-1 sm:flex-initial px-2.5 sm:px-3 py-1.5 sm:py-1 rounded-pill-sm text-caption-mono transition-colors ${
                    scheduleMode === 'matrix'
                      ? 'bg-primary text-on-primary font-medium'
                      : 'text-body hover:text-ink'
                  }`}
                >
                  {t('Member Matrix')}
                </button>
                <button
                  onClick={() => setScheduleMode('cards')}
                  className={`flex-1 sm:flex-initial px-2.5 sm:px-3 py-1.5 sm:py-1 rounded-pill-sm text-caption-mono transition-colors ${
                    scheduleMode === 'cards'
                      ? 'bg-primary text-on-primary font-medium'
                      : 'text-body hover:text-ink'
                  }`}
                >
                  {t('PBI Card Timeline ({{groups}} groups · {{cards}} cards)', {
                    groups: scheduledPbiGroups.length,
                    cards: scheduledCardList.length,
                  })}
                </button>
              </div>

              {scheduleMode === 'matrix' ? (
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
                    {isAllMembersExpanded
                      ? t('All members expanded')
                      : t('Expand all members')}
                  </span>
                </button>
              ) : (
                <>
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
                      {isAllPbiGroupsExpanded
                        ? t('All PBIs expanded')
                        : t('Expand all PBIs')}
                    </span>
                  </button>

                  <button
                    onClick={() => {
                      setOnlyDelayed((v) => !v);
                      setOnlyReview(false);
                    }}
                    className={`h-8 px-3 rounded-sm border text-caption-mono transition-colors ${
                      onlyDelayed
                        ? 'bg-error-soft text-error-deep border-error/40 font-medium'
                        : 'bg-canvas-soft text-ink border-hairline'
                    }`}
                  >
                    {onlyDelayed
                      ? t('★ Showing overdue only')
                      : t('Filter overdue only')}
                  </button>

                  <button
                    onClick={() => {
                      setOnlyReview((v) => !v);
                      setOnlyDelayed(false);
                    }}
                    className={`h-8 px-3 rounded-sm border text-caption-mono transition-colors ${
                      onlyReview
                        ? 'bg-warning-soft text-warning-deep border-warning/40 font-medium'
                        : 'bg-canvas-soft text-ink border-hairline'
                    }`}
                  >
                    {onlyReview
                      ? t('★ Showing review only')
                      : t('Filter review only')}
                  </button>
                </>
              )}

              <button
                onClick={() => setShowHolidayPicker((v) => !v)}
                className={`h-8 px-3 rounded-sm border text-caption-mono transition-colors ${
                  showHolidayPicker
                    ? 'bg-primary text-on-primary border-ink'
                    : 'bg-canvas-soft hover:bg-canvas-soft-2 border-hairline text-ink'
                }`}
              >
                {t('Holidays ({{count}})', { count: holidaysInSprint.length })}
              </button>

              <button
                onClick={() => setShowWeekends((v) => !v)}
                className="h-8 px-3 rounded-sm bg-canvas-soft hover:bg-canvas-soft-2 border border-hairline text-caption-mono text-ink"
              >
                {showWeekends ? t('Hide weekends') : t('Show weekends')}
              </button>
            </div>
          </div>

          {/* Card Type Filter & Status Color Legend Bar */}
          <div className="pt-3 border-t border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0 sm:flex-wrap">
              <span className="text-caption-mono uppercase text-mute mr-1 shrink-0">
                {t('TYPE:')}
              </span>
              {[
                { id: 'ALL', label: t('All'), count: typeSummaryCounts.ALL, dot: 'bg-ink' },
                { id: 'task', label: t('TASK'), count: typeSummaryCounts.task, dot: 'bg-link' },
                { id: 'bug', label: t('BUG'), count: typeSummaryCounts.bug, dot: 'bg-error' },
                { id: 'test', label: t('TEST'), count: typeSummaryCounts.test, dot: 'bg-violet' },
                { id: 'pbi', label: t('PBI'), count: typeSummaryCounts.pbi, dot: 'bg-cyan' },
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
                      <AnimatedCounter value={btn.count} />
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Status Legend: To Do = Gray, In Progress = Blue, Review = Amber, Done = Green, Overdue = Red */}
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 text-caption text-mute">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-2 rounded-full bg-hairline-strong inline-block" />
                <span>{t('To Do')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-2 rounded-full bg-link inline-block" />
                <span>{t('In Progress')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-2 rounded-full bg-warning inline-block" />
                <span>{t('Review')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-2 rounded-full bg-success inline-block" />
                <span>{t('Done')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-2 rounded-full bg-error inline-block" />
                <span>{t('Overdue')}</span>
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
                    {t('OWNER / TEAM MEMBER')}
                  </th>
                  <th className="py-2.5 px-2.5 sm:py-3 sm:px-3 text-caption-mono uppercase text-body text-right w-[170px] min-w-[170px] max-w-[170px] sm:w-[205px] sm:min-w-[205px] sm:max-w-[205px] border-r border-hairline">
                    <div>
                      {t('SPRINT CAP ({{hours}}H TOTAL)', {
                        hours: baseWorkingDays * 6,
                      })}
                    </div>
                    <div className="text-[10px] text-mute font-normal">
                      {t('Remaining work / Remaining cap')}
                    </div>
                  </th>
                  {visibleDays.map((d) => (
                    <th
                      key={d.key}
                      onClick={() => {
                        if (!d.isWeekend && onToggleHolidayDate) {
                          onToggleHolidayDate(d.key, !d.isTeamHoliday);
                        }
                      }}
                      title={
                        d.isWeekend
                          ? t('Weekend')
                          : d.isTeamHoliday
                          ? t('{{name}} (click to unset holiday)', {
                              name: d.holidayName,
                            })
                          : t('Click to mark as holiday')
                      }
                      className={`py-2 px-1 text-center w-[54px] min-w-[54px] max-w-[54px] sm:w-[58px] sm:min-w-[58px] sm:max-w-[58px] border-r border-hairline last:border-r-0 ${
                        !d.isWeekend ? 'cursor-pointer hover:bg-canvas-soft-2' : ''
                      } ${
                        d.isToday
                          ? 'bg-link-bg-soft/60 text-link-deep'
                          : d.isTeamHoliday
                          ? 'bg-error-soft/60 text-error-deep'
                          : d.isWeekend
                          ? 'bg-canvas-soft-2 text-mute'
                          : d.isPastDay && isCurrentOrFutureSprint
                          ? 'bg-canvas-soft-2/40 text-mute'
                          : 'text-body'
                      }`}
                    >
                      <div className="text-[10px] font-mono uppercase">
                        {d.weekdayShort}
                      </div>
                      <div className="text-caption-mono font-medium text-ink">
                        {d.dayNumber} {d.monthShort}
                      </div>
                      {d.isTeamHoliday ? (
                        <div className="text-[9px] text-error-deep truncate max-w-[50px] mx-auto font-medium">
                          {d.holidayName}
                        </div>
                      ) : (
                        d.isPastDay &&
                        isCurrentOrFutureSprint &&
                        !d.isWeekend && (
                          <div className="text-[9px] text-mute font-mono">-6h</div>
                        )
                      )}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-hairline text-body-sm">
                {scheduleRows.map((member) => {
                  const isExpanded = expandedMembers.has(member.name);
                  const isUnassigned = member.name === 'Unassigned';
                  const filteredMemberSpans = member.itemSpans.filter((sp) =>
                    isTypeMatch(sp.type)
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
                        {/* Sticky Owner Name Cell */}
                        <td className="py-2.5 px-2.5 sm:py-3 sm:px-4 sticky left-0 bg-canvas z-10 border-r border-hairline w-[175px] min-w-[175px] max-w-[175px] sm:w-[245px] sm:min-w-[245px] sm:max-w-[245px] lg:w-[290px] lg:min-w-[290px] lg:max-w-[290px]">
                          <div className="flex items-start gap-1.5 sm:gap-2.5">
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4 text-body shrink-0 mt-0.5" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-body shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-body-sm-strong text-ink truncate">
                                  {member.name}
                                </span>
                                {!isUnassigned && (onOpenMemberProfile || onSelectAssignee) && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (onOpenMemberProfile) {
                                        onOpenMemberProfile(member);
                                      } else if (onSelectAssignee) {
                                        onSelectAssignee(member.name);
                                      }
                                    }}
                                    title={t('View profile & workload for {{name}}', {
                                      name: member.name,
                                    })}
                                    className="p-1 rounded-xs bg-canvas-soft hover:bg-primary hover:text-on-primary border border-hairline text-ink shrink-0 transition-colors inline-flex items-center justify-center"
                                  >
                                    <User className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                              <div className="text-caption-mono text-mute flex flex-wrap items-center gap-1 mt-0.5">
                                <span>
                                  {t('Done {{done}}/{{total}}', {
                                    done: member.doneCards,
                                    total: member.items.length,
                                  })}
                                </span>
                                {!isUnassigned && (
                                  <span className="hidden sm:inline">
                                    {t('· Full sprint {{hours}}h', {
                                      hours: formatNumber(member.totalCapacityHours),
                                    })}
                                  </span>
                                )}
                                {member.leaveDaysCount > 0 && (
                                  <span className="text-error-deep font-medium">
                                    {t('· Leave {{days}}d', {
                                      days: member.leaveDaysCount,
                                    })}
                                  </span>
                                )}
                              </div>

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
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Remaining Effort (Done deducted) vs Remaining Cap (Elapsed days deducted) */}
                        <td className="py-2.5 px-2.5 sm:px-3 text-right font-mono border-r border-hairline whitespace-nowrap w-[170px] min-w-[170px] max-w-[170px] sm:w-[205px] sm:min-w-[205px] sm:max-w-[205px] space-y-1">
                          <div className="flex items-center justify-end gap-1.5">
                            {!isUnassigned && (
                              <span
                                className="text-caption text-ink font-semibold"
                                title={t(
                                  'Total work {{total}}h (Done -{{done}}h = {{rem}}h left) | Full sprint cap {{cap}}h (Elapsed -{{elapsed}}h = {{remCap}}h left)',
                                  {
                                    total: formatNumber(member.totalPlannedEffort),
                                    done: formatNumber(member.completedPlannedEffort),
                                    rem: formatNumber(member.remainingPlannedEffort),
                                    cap: formatNumber(member.totalCapacityHours),
                                    elapsed: formatNumber(member.elapsedCapacityHours),
                                    remCap: formatNumber(member.remainingCapacityHours),
                                  }
                                )}
                              >
                                {t('{{rem}}h / {{cap}}h left', {
                                  rem: formatNumber(member.remainingPlannedEffort),
                                  cap: formatNumber(member.remainingCapacityHours),
                                })}
                              </span>
                            )}
                            {isUnassigned ? (
                              <span className="text-caption text-mute">
                                {t('Unassigned')}
                              </span>
                            ) : member.capStatus === 'can-take-more' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-soft/70 text-cyan-deep border border-cyan-deep/30 text-[10px] font-medium">
                                {t('Can take more')}
                              </span>
                            ) : member.capStatus === 'overloaded' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-error-soft text-error-deep text-[10px] font-medium">
                                {t('Overloaded')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success-soft text-success-deep text-[10px] font-medium">
                                {t('Fit')}
                              </span>
                            )}
                          </div>

                          <div className="text-[10px] text-mute">
                            {t('Full sprint: {{planned}}h / Cap {{cap}}h', {
                              planned: formatNumber(member.totalPlannedEffort),
                              cap: formatNumber(member.totalCapacityHours),
                            })}
                          </div>

                          <div>
                            {member.overdueCards > 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-error-soft text-error-deep text-[10px] font-medium">
                                <AlertTriangle className="w-2.5 h-2.5" />
                                {t('{{count}} overdue', { count: member.overdueCards })}
                              </span>
                            ) : member.reviewCards > 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep text-[10px] font-medium">
                                {t('{{count}} in review', { count: member.reviewCards })}
                              </span>
                            ) : member.completedLateCards > 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep text-[10px]">
                                {t('{{count}} done late', { count: member.completedLateCards })}
                              </span>
                            ) : null}
                          </div>
                        </td>

                        {/* Day-by-Day Summary Cells */}
                        {visibleDays.map((d, dIdx) => {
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
                                title={cell.holidayName || t('Holiday')}
                              >
                                <span className="text-[10px] font-mono text-error-deep font-medium block">
                                  {t('Off')}
                                </span>
                              </td>
                            );
                          }

                          if (cell.isPersonalLeave) {
                            return (
                              <td
                                key={d.key}
                                className="py-2 px-1 text-center w-[54px] min-w-[54px] max-w-[54px] sm:w-[58px] sm:min-w-[58px] sm:max-w-[58px] bg-error-soft/70 border-r border-hairline last:border-r-0"
                                title={t('{{name}} on leave', { name: member.name })}
                              >
                                <span className="text-[10px] font-mono text-error-deep font-medium">
                                  {t('Leave')}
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
                            (i) =>
                              getWorkItemTypeMeta(i.type).category !== 'test' &&
                              i.delayStatus === 'overdue'
                          );
                          const hasReview = visibleScheduledItems.some((i) =>
                            isCodeReviewState(i.state)
                          );
                          const allDone =
                            count > 0 &&
                            visibleScheduledItems.every(
                              (i) => getStateCategory(i.state) === 'done'
                            );
                          const anyInProgress = visibleScheduledItems.some(
                            (i) =>
                              getDetailedStateCategory(i.state) === 'in-progress'
                          );
                          const continuesLeft =
                            dIdx > 0 &&
                            visibleScheduledItems.some(
                              (si) => si.clampedStartKey && si.clampedStartKey < d.key
                            );
                          const continuesRight =
                            dIdx < visibleDays.length - 1 &&
                            visibleScheduledItems.some(
                              (si) => si.clampedEndKey && si.clampedEndKey > d.key
                            );

                          let bottomStripColor = 'bg-hairline-strong';
                          if (hasOverdue) bottomStripColor = 'bg-error';
                          else if (allDone) bottomStripColor = 'bg-success';
                          else if (hasReview) bottomStripColor = 'bg-warning';
                          else if (anyInProgress) bottomStripColor = 'bg-link';

                          return (
                            <td
                              key={d.key}
                              className={`relative py-2 px-1 text-center w-[54px] min-w-[54px] max-w-[54px] sm:w-[58px] sm:min-w-[58px] sm:max-w-[58px] border-r border-hairline last:border-r-0 transition-colors ${
                                count > 0
                                  ? hasOverdue
                                    ? 'bg-error-soft/50'
                                    : allDone
                                    ? 'bg-success-soft/40'
                                    : hasReview
                                    ? 'bg-warning-soft/50'
                                    : anyInProgress
                                    ? 'bg-link-bg-soft/40'
                                    : 'bg-canvas-soft-2/40'
                                  : ''
                              }`}
                              title={
                                count > 0
                                  ? visibleScheduledItems
                                      .map(
                                        (i) =>
                                          `[${getWorkItemTypeMeta(i.type).shortLabel}] #${i.id} ${i.title} (${formatShortDate(i.startKey)} → ${formatShortDate(i.endKey)} · ${i.state})`
                                      )
                                      .join('\n')
                                  : t('No scheduled cards for this day')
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
                                          ? 'text-success-deep line-through opacity-75'
                                          : hasReview
                                          ? 'text-warning-deep'
                                          : anyInProgress
                                          ? 'text-link-deep'
                                          : 'text-body'
                                      }`}
                                    >
                                      {hrs > 0
                                        ? `${formatNumber(hrs)}h`
                                        : t('{{count}} cards', { count })}
                                    </span>
                                    {hrs > 0 && (
                                      <span className="text-[10px] font-mono text-mute">
                                        {t('{{count}} cards', { count })}
                                      </span>
                                    )}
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
                                  <div
                                    className={`absolute bottom-0.5 h-1 z-10 ${
                                      continuesLeft ? '-left-[1px] rounded-l-none' : 'left-1 rounded-l-full'
                                    } ${
                                      continuesRight ? '-right-[1px] rounded-r-none' : 'right-1 rounded-r-full'
                                    } ${bottomStripColor}`}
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

                      {/* Expanded Rows: Grouped by PBI & Nested ExecuteTest -> Test Cards */}
                      {isExpanded &&
                        memberPbiGroups.map((pbiGrp) => {
                          const pbiItem = pbiGrp.pbi;
                          return (
                            <React.Fragment
                              key={`${member.name}-${pbiGrp.groupId}`}
                            >
                              {!pbiGrp.isStandalone && (
                                <tr className="bg-canvas-soft-2/70 text-caption">
                                  <td className="py-1.5 px-2.5 pl-4 sm:px-3 sm:pl-6 sticky left-0 bg-canvas-soft-2 z-10 border-r border-hairline w-[175px] min-w-[175px] max-w-[175px] sm:w-[245px] sm:min-w-[245px] sm:max-w-[245px] lg:w-[290px] lg:min-w-[290px] lg:max-w-[290px]">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <WorkItemTypeBadge
                                        type={pbiItem.type || 'Product Backlog Item'}
                                      />
                                      <a
                                        href={pbiItem.webUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        onClick={(e) => {
                                          if (onSelectCard) {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            onSelectCard(pbiItem);
                                          }
                                        }}
                                        className="font-mono text-ink font-semibold hover:text-link hover:underline shrink-0"
                                      >
                                        #{pbiItem.id}
                                      </a>
                                      <span
                                        onClick={() => onSelectCard?.(pbiItem)}
                                        className="text-ink font-medium truncate cursor-pointer hover:text-link"
                                        title={pbiItem.title}
                                      >
                                        {pbiItem.title}
                                      </span>
                                    </div>
                                  </td>

                                  <td className="py-1.5 px-2.5 sm:px-3 text-right border-r border-hairline whitespace-nowrap w-[170px] min-w-[170px] max-w-[170px] sm:w-[205px] sm:min-w-[205px] sm:max-w-[205px]">
                                    <div className="text-[11px] font-mono text-ink font-medium">
                                      {pbiGrp.isAllDone ? (
                                        <span className="text-success-deep font-semibold">{t('✓ Done')}</span>
                                      ) : (
                                        <span className="text-ink font-semibold">{t('Incomplete')}</span>
                                      )}{' '}
                                      {pbiGrp.doneCount}/{pbiGrp.totalCount}
                                    </div>
                                  </td>

                                  {renderConnectedTimelineCells(
                                    pbiGrp,
                                    'pbi',
                                    `[PBI] #${pbiItem.id} ${pbiItem.title}`
                                  )}
                                </tr>
                              )}

                              {pbiGrp.children.map((task) => {
                                const typeMeta = getWorkItemTypeMeta(task.type);
                                const hasNestedTests =
                                  task.nestedTestCards &&
                                  task.nestedTestCards.length > 0;
                                const isExecExpanded = expandedExecTasks.has(
                                  task.id
                                );

                                return (
                                  <React.Fragment key={`${member.name}-${task.id}`}>
                                    <tr className="bg-canvas-soft/60 hover:bg-canvas-soft text-caption">
                                      <td className="py-2 px-2.5 pl-6 sm:px-4 sm:pl-10 sticky left-0 bg-canvas-soft z-10 border-r border-hairline w-[175px] min-w-[175px] max-w-[175px] sm:w-[245px] sm:min-w-[245px] sm:max-w-[245px] lg:w-[290px] lg:min-w-[290px] lg:max-w-[290px]">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          {hasNestedTests && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                toggleExecTaskExpand(task.id);
                                              }}
                                              className="text-ink hover:text-link shrink-0"
                                            >
                                              {isExecExpanded ? (
                                                <ChevronDown className="w-3.5 h-3.5" />
                                              ) : (
                                                <ChevronRight className="w-3.5 h-3.5" />
                                              )}
                                            </button>
                                          )}
                                          <WorkItemTypeBadge type={task.type} />
                                          <a
                                            href={task.webUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            onClick={(e) => {
                                              if (onSelectCard) {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                onSelectCard(task);
                                              }
                                            }}
                                            className="font-mono text-link hover:underline shrink-0"
                                          >
                                            #{task.id}
                                          </a>
                                          <span
                                            onClick={() => onSelectCard?.(task)}
                                            className="text-ink truncate font-medium cursor-pointer hover:text-link"
                                            title={task.title}
                                          >
                                            {task.title}
                                          </span>
                                          {hasNestedTests && (
                                            <span className="px-1.5 py-0.2 rounded-full bg-violet-soft text-violet-deep font-mono text-[10px] shrink-0">
                                              +{task.nestedTestCards.length} Test
                                            </span>
                                          )}
                                        </div>
                                        <div className="font-mono text-[11px] text-mute mt-0.5 truncate">
                                          {formatShortDate(task.startKey)} →{' '}
                                          {formatShortDate(task.endKey)}{' '}
                                          <span className="text-[10px] text-ink/70">
                                            {t('({{days}}d)', { days: task.activeDayKeys.length })}
                                          </span>
                                        </div>
                                      </td>

                                      <td className="py-2 px-2.5 sm:px-3 text-right border-r border-hairline whitespace-nowrap w-[170px] min-w-[170px] max-w-[170px] sm:w-[205px] sm:min-w-[205px] sm:max-w-[205px]">
                                        <DelayBadge item={task} />
                                        <div className="text-[10px] font-mono text-mute mt-0.5">
                                          {t('{{state}} · Planned {{hours}}h', {
                                            state: task.state,
                                            hours: formatNumber(task.plannedEffort),
                                          })}
                                        </div>
                                      </td>

                                      {renderConnectedTimelineCells(
                                        task,
                                        'card',
                                        `[${typeMeta.shortLabel}] #${task.id} ${task.title}`
                                      )}
                                    </tr>

                                    {/* Nested Test Cards under ExecuteTest Task */}
                                    {hasNestedTests &&
                                      isExecExpanded &&
                                      task.nestedTestCards.map((tc) => (
                                        <tr
                                          key={`${member.name}-test-${tc.id}`}
                                          className="bg-violet-soft/15 hover:bg-violet-soft/25 text-caption"
                                        >
                                          <td className="py-1.5 px-2.5 pl-10 sm:px-4 sm:pl-14 sticky left-0 bg-canvas z-10 border-r border-hairline">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                              <WorkItemTypeBadge type={tc.type} />
                                              <a
                                                href={tc.webUrl}
                                                target="_blank"
                                                rel="noreferrer"
                                                onClick={(e) => {
                                                  if (onSelectCard) {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    onSelectCard(tc);
                                                  }
                                                }}
                                                className="font-mono text-link hover:underline shrink-0"
                                              >
                                                #{tc.id}
                                              </a>
                                              <span
                                                onClick={() => onSelectCard?.(tc)}
                                                className="text-ink truncate cursor-pointer hover:text-link"
                                                title={tc.title}
                                              >
                                                {tc.title}
                                              </span>
                                            </div>
                                          </td>
                                          <td className="py-1.5 px-2.5 sm:px-3 text-right border-r border-hairline whitespace-nowrap">
                                            <DelayBadge item={tc} />
                                          </td>
                                          {renderConnectedTimelineCells(
                                            tc,
                                            'card',
                                            `[TEST] #${tc.id} ${tc.title}`
                                          )}
                                        </tr>
                                      ))}
                                  </React.Fragment>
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

        {/* MODE 2: CARD SCHEDULE GROUPED BY PBI (KPI) */}
        {scheduleMode === 'cards' && (
          <div className="overflow-x-auto">
            <table className="w-full table-fixed border-collapse min-w-[920px]">
              <thead>
                <tr className="bg-canvas-soft border-b border-hairline text-left">
                  <th className="py-2.5 px-4 text-caption-mono uppercase text-body sticky left-0 bg-canvas-soft z-10 w-[260px] min-w-[260px] max-w-[260px] lg:w-[310px] lg:min-w-[310px] lg:max-w-[310px] border-r border-hairline">
                    {t('PBI (KPI) & CHILD CARDS')}
                  </th>
                  <th className="py-2.5 px-3 text-caption-mono uppercase text-body w-[150px] min-w-[150px] max-w-[150px] border-r border-hairline">
                    {t('OWNER & STATE')}
                  </th>
                  <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right w-[170px] min-w-[170px] max-w-[170px] border-r border-hairline">
                    {t('START → DUE & STATUS')}
                  </th>
                  {visibleDays.map((d) => (
                    <th
                      key={d.key}
                      onClick={() => {
                        if (!d.isWeekend && onToggleHolidayDate) {
                          onToggleHolidayDate(d.key, !d.isTeamHoliday);
                        }
                      }}
                      title={d.holidayName || ''}
                      className={`py-2 px-1 text-center w-[54px] min-w-[54px] max-w-[54px] sm:w-[58px] sm:min-w-[58px] sm:max-w-[58px] border-r border-hairline last:border-r-0 ${
                        !d.isWeekend ? 'cursor-pointer hover:bg-canvas-soft-2' : ''
                      } ${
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
                                    onClick={(e) => {
                                      if (onSelectCard) {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        onSelectCard(pbi);
                                      }
                                    }}
                                    className="font-mono text-caption text-ink font-semibold hover:text-link hover:underline shrink-0 inline-flex items-center gap-1"
                                  >
                                    #{pbi.id}
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                              <div
                                onClick={() => onSelectCard?.(pbi)}
                                className="text-body-sm-strong text-ink truncate mt-0.5 cursor-pointer hover:text-link"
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
                              <span className="text-success-deep font-semibold">{t('✓ Done')}</span>
                            ) : (
                              <span className="text-ink font-semibold">{t('Incomplete')}</span>
                            )}{' '}
                            ({grp.doneCount}/{grp.totalCount})
                          </div>
                          <div className="text-[11px] font-mono text-mute mt-0.5">
                            {t('Planned {{hours}}h', {
                              hours: formatNumber(grp.totalPlannedEffort),
                            })}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-right border-r border-hairline w-[170px] min-w-[170px] max-w-[170px] whitespace-nowrap">
                          <div className="font-mono text-caption text-ink font-medium">
                            {formatShortDate(grp.startKey)} →{' '}
                            {formatShortDate(grp.endKey)}
                          </div>
                          <div className="text-[10px] font-mono text-mute mt-0.5">
                            {grp.activeDayKeys.length > 0
                              ? t('Duration {{days}} working days', {
                                  days: grp.activeDayKeys.length,
                                })
                              : t('No dates')}
                          </div>
                        </td>

                        {renderConnectedTimelineCells(
                          grp,
                          'pbi',
                          `[PBI] #${pbi.id} ${pbi.title}`
                        )}
                      </tr>

                      {isGrpExpanded &&
                        grp.children.map((item) => {
                          const typeMeta = getWorkItemTypeMeta(item.type);
                          const hasNestedTests =
                            item.nestedTestCards &&
                            item.nestedTestCards.length > 0;
                          const isExecExpanded = expandedExecTasks.has(item.id);

                          return (
                            <React.Fragment key={item.id}>
                              <tr
                                className={`hover:bg-canvas-soft transition-colors ${
                                  item.delayStatus === 'overdue'
                                    ? 'bg-error-soft/15'
                                    : 'bg-canvas'
                                }`}
                              >
                                <td className="py-2 px-3.5 pl-9 sticky left-0 bg-canvas z-10 border-r border-hairline w-[260px] min-w-[260px] max-w-[260px] lg:w-[310px] lg:min-w-[310px] lg:max-w-[310px]">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    {hasNestedTests && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          toggleExecTaskExpand(item.id)
                                        }
                                        className="text-ink hover:text-link shrink-0"
                                      >
                                        {isExecExpanded ? (
                                          <ChevronDown className="w-3.5 h-3.5" />
                                        ) : (
                                          <ChevronRight className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    )}
                                    <WorkItemTypeBadge type={item.type} />
                                    <a
                                      href={item.webUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      onClick={(e) => {
                                        if (onSelectCard) {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          onSelectCard(item);
                                        }
                                      }}
                                      className="font-mono text-caption text-link hover:underline shrink-0"
                                    >
                                      #{item.id}
                                    </a>
                                    <span
                                      onClick={() => onSelectCard?.(item)}
                                      className="text-ink font-medium truncate text-caption cursor-pointer hover:text-link"
                                      title={item.title}
                                    >
                                      {item.title}
                                    </span>
                                    {hasNestedTests && (
                                      <span className="px-1.5 py-0.2 rounded-full bg-violet-soft text-violet-deep font-mono text-[10px] shrink-0">
                                        +{item.nestedTestCards.length} Test
                                      </span>
                                    )}
                                  </div>
                                  <div className="font-mono text-[10px] text-mute mt-0.5">
                                    {t('Planned {{planned}}h · Actual {{actual}}h', {
                                      planned: formatNumber(item.plannedEffort),
                                      actual: formatNumber(item.actualEffort),
                                    })}
                                  </div>
                                </td>

                                <td className="py-2 px-3 border-r border-hairline w-[150px] min-w-[150px] max-w-[150px]">
                                  <div className="text-caption font-medium text-ink truncate">
                                    {item.assignedTo?.name || (
                                      <span className="text-mute font-normal">
                                        {t('Unassigned')}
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

                              {hasNestedTests &&
                                isExecExpanded &&
                                item.nestedTestCards.map((tc) => (
                                  <tr
                                    key={`cards-test-${tc.id}`}
                                    className="bg-violet-soft/15 hover:bg-violet-soft/25 text-caption"
                                  >
                                    <td className="py-1.5 px-3.5 pl-14 sticky left-0 bg-canvas z-10 border-r border-hairline">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <WorkItemTypeBadge type={tc.type} />
                                        <a
                                          href={tc.webUrl}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="font-mono text-link hover:underline shrink-0"
                                        >
                                          #{tc.id}
                                        </a>
                                        <span
                                          className="text-ink truncate"
                                          title={tc.title}
                                        >
                                          {tc.title}
                                        </span>
                                      </div>
                                    </td>
                                    <td className="py-1.5 px-3 border-r border-hairline">
                                      <span className="text-caption text-ink">
                                        {tc.assignedTo?.name || t('Unassigned')}
                                      </span>
                                    </td>
                                    <td className="py-1.5 px-3 text-right border-r border-hairline">
                                      <DelayBadge item={tc} />
                                    </td>
                                    {renderConnectedTimelineCells(
                                      tc,
                                      'card',
                                      `[TEST] #${tc.id} ${tc.title}`
                                    )}
                                  </tr>
                                ))}
                            </React.Fragment>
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
                      {t('No cards match the current filters in this sprint.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
