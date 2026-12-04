import React, { useMemo } from 'react';
import {
  X,
  Calendar,
  ExternalLink,
  Layers,
} from 'lucide-react';
import {
  WorkItemTypeBadge,
  DelayBadge,
} from './TeamScheduleView.jsx';
import {
  getDetailedStateCategory,
  getStateBadgeStyle,
  getWorkItemTypeMeta,
  toDateKey,
  formatNumber,
  formatShortDate,
} from '../utils/workItemHelpers.js';
import { useI18n } from '../i18n/index.jsx';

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

export default function MemberProfileModal({
  member,
  iteration,
  sprintDays: propSprintDays = [],
  teamDaysOff = [],
  customHolidaysMap = {},
  iterationName: propIterationName,
  onClose,
}) {
  const { t, intlLocale } = useI18n();

  if (!member) return null;

  const iterationName = propIterationName || iteration?.name || t('Sprint');
  const todayKey = useMemo(() => toDateKey(new Date()), []);

  // Build sprint working days from propSprintDays or iteration dates
  const workingDays = useMemo(() => {
    if (propSprintDays && propSprintDays.length > 0) {
      return propSprintDays.filter((d) => !d.isWeekend);
    }

    const items = member.itemSpans || member.items || [];
    let startStr = iteration?.startDate;
    let endStr = iteration?.finishDate;

    if (!startStr || !endStr) {
      const allKeys = items
        .flatMap((i) => [
          i.clampedStartKey,
          i.clampedEndKey,
          i.startDayKey,
          i.dueDayKey,
        ])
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

      if (!isWeekend) {
        const matchedHoliday = findMatchingRange(key, teamDaysOff);
        const defaultIsHoliday = Boolean(matchedHoliday);
        const customOverride = customHolidaysMap?.[key];
        const isTeamHoliday =
          customOverride !== undefined
            ? Boolean(customOverride)
            : defaultIsHoliday;
        const holidayName = isTeamHoliday
          ? (typeof customOverride === 'string' && customOverride.trim()
              ? customOverride.trim()
              : matchedHoliday?.name || t('Additional Holiday'))
          : null;

        days.push({
          key,
          dayNumber: cursor.getDate(),
          weekdayShort: cursor.toLocaleDateString(intlLocale, { weekday: 'short' }),
          monthShort: cursor.toLocaleDateString(intlLocale, { month: 'short' }),
          isWeekend: false,
          isTeamHoliday,
          holidayName,
          isToday: key === todayKey,
        });
      }
      cursor.setDate(cursor.getDate() + 1);
      count++;
    }
    return days;
  }, [propSprintDays, iteration, member, teamDaysOff, customHolidaysMap, todayKey, intlLocale, t]);

  // Compute daily activity breakdown for this member
  const dailyBreakdown = useMemo(() => {
    const items = member.itemSpans || member.items || [];
    const dayCells = member.dayCells || {};

    return workingDays.map((d) => {
      const cell = dayCells[d.key];
      const scheduledItems =
        cell?.scheduledItems ||
        items.filter((it) => {
          const start =
            it.clampedStartKey || it.startKey || it.startDayKey || it.dueDayKey;
          const end =
            it.clampedEndKey || it.endKey || it.dueDayKey || start;
          return start && end && d.key >= start && d.key <= end;
        });

      let plannedHours = 0;
      let actualHours = 0;
      for (const si of scheduledItems) {
        const start =
          si.clampedStartKey || si.startKey || si.startDayKey || si.dueDayKey;
        const end = si.clampedEndKey || si.endKey || si.dueDayKey || start;
        const inferredSpanDays =
          si.activeDayKeys?.length ||
          Math.max(
            1,
            workingDays.filter(
              (wd) =>
                !wd.isTeamHoliday && start && end && wd.key >= start && wd.key <= end
            ).length
          );
        const spanLen = Math.max(1, inferredSpanDays);
        plannedHours += (Number(si.plannedEffort) || 0) / spanLen;
        actualHours += (Number(si.actualEffort) || 0) / spanLen;
      }

      return {
        ...d,
        isPersonalLeave: Boolean(cell?.isPersonalLeave),
        isTeamHoliday: Boolean(d.isTeamHoliday || cell?.isTeamHoliday),
        holidayName: d.holidayName || cell?.holidayName || null,
        items: scheduledItems,
        plannedHours: Number(plannedHours.toFixed(1)),
        actualHours: Number(actualHours.toFixed(1)),
      };
    });
  }, [member, workingDays]);

  const stats = useMemo(() => {
    const items = member.itemSpans || member.items || [];
    let done = 0;
    let review = 0;
    let inProgress = 0;
    let todo = 0;
    let plannedEffort = 0;
    let actualEffort = 0;
    let doneEffort = 0;
    let remainingEffort = 0;

    const byType = { task: 0, bug: 0, test: 0, pbi: 0, other: 0 };

    for (const it of items) {
      const detail = getDetailedStateCategory(it.state);
      const p = Number(it.plannedEffort) || 0;
      const a = Number(it.actualEffort) || 0;

      plannedEffort += p;
      actualEffort += a;

      if (detail === 'done') {
        done++;
        doneEffort += p;
      } else {
        remainingEffort += p;
        if (detail === 'review') review++;
        else if (detail === 'in-progress') inProgress++;
        else todo++;
      }

      const cat = getWorkItemTypeMeta(it.type).category;
      if (byType[cat] !== undefined) byType[cat]++;
      else byType.other++;
    }

    const total = items.length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    return {
      total,
      done,
      review,
      inProgress,
      todo,
      pct,
      plannedEffort: Number(plannedEffort.toFixed(1)),
      actualEffort: Number(actualEffort.toFixed(1)),
      doneEffort: Number(doneEffort.toFixed(1)),
      remainingEffort: Number(remainingEffort.toFixed(1)),
      byType,
      items,
    };
  }, [member]);

  const activeWorkDaysCount = useMemo(
    () => workingDays.filter((d) => !d.isTeamHoliday).length,
    [workingDays]
  );

  const initials = (member.name || 'U')
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-canvas text-ink rounded-lg shadow-level-5 border border-hairline w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="p-3.5 sm:p-6 bg-canvas-soft border-b border-hairline flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-primary text-on-primary flex items-center justify-center font-mono text-body-sm-strong sm:text-body-md-strong shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h2 className="text-body-md-strong sm:text-display-sm text-ink truncate">
                  {member.name}
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-canvas border border-hairline text-caption-mono text-body shrink-0">
                  {iterationName}
                </span>
              </div>
              <p className="text-caption-mono text-mute truncate mt-0.5">
                {member.email || t('Team Member Profile · Workload & daily schedule summary')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-canvas hover:bg-canvas-soft-2 border border-hairline flex items-center justify-center text-body hover:text-ink transition-colors shrink-0"
            aria-label={t('Close modal')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="p-3.5 sm:p-6 overflow-y-auto space-y-5 sm:space-y-6">
          {/* 1. Workload Summary KPI Boxes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            <div className="p-3.5 rounded-md bg-canvas-soft border border-hairline">
              <div className="text-caption-mono uppercase text-mute">
                {t('Total Cards')}
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-display-md text-ink font-mono">
                  {stats.done}/{stats.total}
                </span>
                <span className="text-caption-mono text-success-deep font-medium">
                  ({stats.pct}%)
                </span>
              </div>
              <div className="text-[11px] font-mono text-mute mt-1">
                {t('In Progress {{inProgress}} · Review {{review}} · To Do {{todo}}', {
                  inProgress: stats.inProgress,
                  review: stats.review,
                  todo: stats.todo,
                })}
              </div>
            </div>

            <div className="p-3.5 rounded-md bg-primary text-on-primary">
              <div className="text-caption-mono uppercase text-mute">
                {t('Total Work Hours (Planned / Actual)')}
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-display-md text-on-primary font-mono">
                  {formatNumber(stats.plannedEffort)}h
                </span>
                <span className="text-caption-mono text-cyan">
                  {t('Actual {{hours}}h', { hours: formatNumber(stats.actualEffort) })}
                </span>
              </div>
              <div className="text-[11px] font-mono text-mute mt-1">
                {t('Completed {{hours}}h', { hours: formatNumber(stats.doneEffort) })} ·{' '}
                {t('Remaining')}{' '}
                <strong className="text-warning">{formatNumber(stats.remainingEffort)}h</strong>
              </div>
            </div>

            <div className="p-3.5 rounded-md bg-canvas-soft border border-hairline">
              <div className="text-caption-mono uppercase text-mute">
                {t('Sprint Capacity & Working Days')}
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-display-md text-ink font-mono">
                  {formatNumber(member.totalCapacityHours || activeWorkDaysCount * 6)}h
                </span>
                <span className="text-caption text-body">{t('Full Sprint')}</span>
              </div>
              <div className="text-[11px] font-mono text-mute mt-1">
                {t('Remaining capacity')}{' '}
                <strong className="text-ink">
                  {formatNumber(
                    member.remainingCapacityHours ??
                      member.totalCapacityHours ??
                      activeWorkDaysCount * 6
                  )}
                  h
                </strong>
                {member.leaveDaysCount > 0
                  ? ` · ${t('Leave {{days}}d', { days: member.leaveDaysCount })}`
                  : ''}
              </div>
            </div>

            <div className="p-3.5 rounded-md bg-canvas-soft border border-hairline">
              <div className="text-caption-mono uppercase text-mute">
                {t('Card Type Breakdown')}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                {stats.byType.task > 0 && (
                  <span className="px-2 py-0.5 rounded-xs bg-link-bg-soft text-link-deep font-mono text-[11px] font-medium">
                    TASK {stats.byType.task}
                  </span>
                )}
                {stats.byType.bug > 0 && (
                  <span className="px-2 py-0.5 rounded-xs bg-error-soft text-error-deep font-mono text-[11px] font-medium">
                    BUG {stats.byType.bug}
                  </span>
                )}
                {stats.byType.test > 0 && (
                  <span className="px-2 py-0.5 rounded-xs bg-violet-soft text-violet-deep font-mono text-[11px] font-medium">
                    TEST {stats.byType.test}
                  </span>
                )}
                {stats.byType.pbi > 0 && (
                  <span className="px-2 py-0.5 rounded-xs bg-primary text-on-primary font-mono text-[11px] font-medium">
                    PBI {stats.byType.pbi}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* 2. Daily Log Breakdown: Daily activities & hours */}
          {dailyBreakdown.length > 0 && (
            <div className="border border-hairline rounded-md overflow-hidden">
              <div className="px-3.5 sm:px-4 py-3 bg-canvas-soft border-b border-hairline flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-link shrink-0" />
                  <h3 className="text-body-sm-strong text-ink">
                    {t('Daily Activity Summary (Tasks & Hours per Day)')}
                  </h3>
                </div>
                <span className="text-caption-mono text-mute">
                  {t('Total Planned {{planned}}h · Actual {{actual}}h', {
                    planned: formatNumber(stats.plannedEffort),
                    actual: formatNumber(stats.actualEffort),
                  })}
                </span>
              </div>

              <div className="divide-y divide-hairline max-h-72 overflow-y-auto">
                {dailyBreakdown.map((day) => (
                  <div
                    key={day.key}
                    className={`px-3.5 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-body-sm ${
                      day.isToday
                        ? 'bg-link-bg-soft/25'
                        : day.isTeamHoliday || day.isPersonalLeave
                        ? 'bg-error-soft/20'
                        : 'bg-canvas'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2 shrink-0 sm:min-w-[140px]">
                      <span className="font-mono text-caption font-semibold text-ink">
                        {day.weekdayShort} {day.dayNumber} {day.monthShort}
                      </span>
                      {day.isToday && (
                        <span className="px-1.5 py-0.2 rounded-full bg-link text-white font-mono text-[10px]">
                          {t('Today')}
                        </span>
                      )}
                      {day.isTeamHoliday && (
                        <span className="px-2 py-0.5 rounded-full bg-error-soft text-error-deep font-mono text-[10px]">
                          {t('Holiday')}
                        </span>
                      )}
                      {day.isPersonalLeave && (
                        <span className="px-2 py-0.5 rounded-full bg-error-soft text-error-deep font-mono text-[10px]">
                          {t('Leave')}
                        </span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      {day.items.length === 0 ? (
                        <span className="text-caption text-mute">
                          {t('— No cards scheduled for this day')}
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {day.items.map((it) => (
                            <a
                              key={it.id}
                              href={it.webUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-xs bg-canvas-soft hover:bg-canvas-soft-2 border border-hairline text-caption max-w-full min-w-0"
                            >
                              <WorkItemTypeBadge type={it.type} />
                              <span className="font-mono text-link shrink-0">#{it.id}</span>
                              <span className="text-ink truncate max-w-[140px] sm:max-w-[200px]">
                                {it.title}
                              </span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="text-left sm:text-right font-mono text-caption shrink-0">
                      {day.items.length > 0 ? (
                        <div>
                          <span className="text-ink font-semibold">
                            {t('Planned {{hours}}h', { hours: formatNumber(day.plannedHours) })}
                          </span>
                          {day.actualHours > 0 && (
                            <span className="text-mute ml-1.5">
                              ({t('Actual {{hours}}h', { hours: formatNumber(day.actualHours) })})
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-mute">0h</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. Full List of Assigned Cards */}
          <div className="border border-hairline rounded-md overflow-hidden">
            <div className="px-3.5 sm:px-4 py-3 bg-canvas-soft border-b border-hairline flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-ink shrink-0" />
                <h3 className="text-body-sm-strong text-ink truncate">
                  {t('All Cards Assigned to {{name}} ({{count}})', {
                    name: member.name,
                    count: stats.items.length,
                  })}
                </h3>
              </div>
            </div>

            <div className="divide-y divide-hairline max-h-80 overflow-y-auto">
              {stats.items.map((item) => (
                <div
                  key={item.id}
                  className="px-3.5 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-canvas-soft/60 text-body-sm"
                >
                  <div className="flex items-start sm:items-center gap-2 min-w-0">
                    <WorkItemTypeBadge type={item.type} />
                    <a
                      href={item.webUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-mono text-caption text-link hover:underline shrink-0 inline-flex items-center gap-0.5"
                    >
                      #{item.id}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <span className="text-ink font-medium truncate">
                      {item.title}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(item.startKey || item.startDayKey) && (
                      <span className="font-mono text-[11px] text-mute">
                        {formatShortDate(item.startKey || item.startDayKey)} →{' '}
                        {formatShortDate(
                          item.endKey || item.dueDayKey || item.startKey
                        )}
                      </span>
                    )}
                    <DelayBadge item={item} />
                    <span className="font-mono text-caption text-body">
                      P:{formatNumber(item.plannedEffort)}h / A:
                      {formatNumber(item.actualEffort)}h
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-caption ${getStateBadgeStyle(
                        item.state
                      )}`}
                    >
                      {item.state}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
