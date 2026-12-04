import React, { useState, useMemo } from 'react';
import {
  Copy,
  Check,
  Printer,
  Download,
  CheckCircle2,
  Clock,
  AlertCircle,
  ExternalLink,
  FileText,
  Sparkles,
  Users,
  Layers,
  Calendar,
  TrendingDown,
  Table2,
  LineChart,
} from 'lucide-react';
import { WorkItemTypeBadge } from './TeamScheduleView.jsx';
import AnimatedCounter from './AnimatedCounter.jsx';
import { copyTextToClipboard } from '../utils/auth.js';
import { useI18n, getIntlLocale } from '../i18n/index.jsx';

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

function formatNumber(n) {
  if (!n && n !== 0) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

function formatDateShort(dateStr, locale) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(locale || getIntlLocale(), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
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

function findMatchingHoliday(dayKey, ranges = []) {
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

// Build Daily Burndown Data for any sprint
function buildSprintBurndown(
  iterationObj,
  sprintItems = [],
  sprintDaysOff = [],
  todayKey,
  locale
) {
  let startStr = iterationObj?.startDate;
  let endStr = iterationObj?.finishDate;

  if (!startStr || !endStr) {
    const allKeys = sprintItems
      .flatMap((i) => [i.startDayKey, i.dueDayKey, i.closedDayKey])
      .filter(Boolean)
      .sort();
    if (allKeys.length > 0) {
      startStr = allKeys[0];
      endStr = allKeys[allKeys.length - 1];
    }
  }

  if (!startStr || !endStr) {
    return {
      days: [],
      totalHours: 0,
      totalCards: 0,
      workingDaysCount: 0,
      latestActualHours: 0,
      latestActualCards: 0,
    };
  }

  const start = new Date(startStr);
  const end = new Date(endStr);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return {
      days: [],
      totalHours: 0,
      totalCards: 0,
      workingDaysCount: 0,
      latestActualHours: 0,
      latestActualCards: 0,
    };
  }

  const rawDays = [];
  const cursor = new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate()
  );
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());

  let safety = 0;
  while (cursor <= last && safety < 40) {
    const yyyy = cursor.getFullYear();
    const mm = String(cursor.getMonth() + 1).padStart(2, '0');
    const dd = String(cursor.getDate()).padStart(2, '0');
    const key = `${yyyy}-${mm}-${dd}`;
    const dow = cursor.getDay();
    const isWeekend = dow === 0 || dow === 6;
    const matchedHoliday = findMatchingHoliday(key, sprintDaysOff);
    const isHoliday = Boolean(matchedHoliday);
    const isWorkingDay = !isWeekend && !isHoliday;

    const activeLocale = locale || getIntlLocale();
    rawDays.push({
      key,
      label: cursor.toLocaleDateString(activeLocale, {
        day: '2-digit',
        month: 'short',
      }),
      shortLabel: `/${cursor.getMonth() + 1}`,
      weekdayShort: cursor.toLocaleDateString(activeLocale, { weekday: 'short' }),
      isWeekend,
      isHoliday,
      holidayName: matchedHoliday?.name || null,
      isWorkingDay,
      isToday: key === todayKey,
    });

    cursor.setDate(cursor.getDate() + 1);
    safety++;
  }

  if (rawDays.length === 0) {
    return {
      days: [],
      totalHours: 0,
      totalCards: 0,
      workingDaysCount: 0,
      latestActualHours: 0,
      latestActualCards: 0,
    };
  }

  const firstDayKey = rawDays[0].key;
  const lastDayKey = rawDays[rawDays.length - 1].key;
  const isPastSprint = lastDayKey < todayKey;

  const validItems = sprintItems.filter((i) => i.state !== 'Removed');
  const totalHours = validItems.reduce(
    (sum, i) => sum + (Number(i.plannedEffort) || 0),
    0
  );
  const totalCards = validItems.length;

  // Group completed items by the day they were finished
  const completedByDayMap = new Map();
  for (const d of rawDays) {
    completedByDayMap.set(d.key, []);
  }

  let unmappedDoneHours = 0;
  let unmappedDoneCards = 0;

  for (const item of validItems) {
    if (getStateCategory(item.state) === 'done') {
      const doneDateKey =
        item.closedDayKey ||
        item.dueDayKey ||
        toDateKey(item.changedDate) ||
        firstDayKey;

      const clampedKey =
        doneDateKey < firstDayKey
          ? firstDayKey
          : doneDateKey > lastDayKey
          ? lastDayKey
          : doneDateKey;

      if (completedByDayMap.has(clampedKey)) {
        completedByDayMap.get(clampedKey).push(item);
      } else {
        unmappedDoneHours += Number(item.plannedEffort) || 0;
        unmappedDoneCards += 1;
      }
    }
  }

  const workingDaysCount =
    rawDays.filter((d) => d.isWorkingDay).length || rawDays.length;

  let cumulativeDoneHours = unmappedDoneHours;
  let cumulativeDoneCards = unmappedDoneCards;

  const days = rawDays.map((d, idx) => {
    const completedItemsToday = completedByDayMap.get(d.key) || [];
    const completedTodayHours = completedItemsToday.reduce(
      (s, it) => s + (Number(it.plannedEffort) || 0),
      0
    );
    const completedTodayCards = completedItemsToday.length;

    cumulativeDoneHours += completedTodayHours;
    cumulativeDoneCards += completedTodayCards;

    const isFutureDay = !isPastSprint && d.key > todayKey;

    const actualRemainingHours = isFutureDay
      ? null
      : Math.max(0, Number((totalHours - cumulativeDoneHours).toFixed(1)));
    const actualRemainingCards = isFutureDay
      ? null
      : Math.max(0, totalCards - cumulativeDoneCards);

    return {
      ...d,
      index: idx,
      isFutureDay,
      completedItemsToday,
      completedTodayHours: Number(completedTodayHours.toFixed(1)),
      completedTodayCards,
      cumulativeDoneHours: Number(cumulativeDoneHours.toFixed(1)),
      cumulativeDoneCards,
      actualRemainingHours,
      actualRemainingCards,
    };
  });

  const activeDaysWithActual = days.filter(
    (d) => d.actualRemainingHours !== null
  );
  const latestPoint =
    activeDaysWithActual[activeDaysWithActual.length - 1] || days[0];

  return {
    days,
    totalHours: Number(totalHours.toFixed(1)),
    totalCards,
    workingDaysCount,
    latestActualHours: latestPoint?.actualRemainingHours ?? totalHours,
    latestActualCards: latestPoint?.actualRemainingCards ?? totalCards,
  };
}

// Helper geometry computation for SVG Burndown Chart
function computeBurndownGeometry(burndownData, compareBurndown, metric) {
  const days = burndownData.days;
  const isHours = metric === 'hours';
  const primaryTotal = isHours
    ? burndownData.totalHours
    : burndownData.totalCards;
  const compareTotal =
    compareBurndown && compareBurndown.days.length > 0
      ? isHours
        ? compareBurndown.totalHours
        : compareBurndown.totalCards
      : 0;
  const maxVal = Math.max(1, primaryTotal, compareTotal);

  const width = 920;
  const height = 300;
  const padLeft = 54;
  const padRight = 28;
  const padTop = 24;
  const padBottom = 46;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const count = days.length;
  const getX = (idx) => {
    if (count <= 1) return padLeft + plotW / 2;
    return padLeft + ((idx + 1) / count) * plotW;
  };
  const startX = padLeft;
  const getY = (val) => padTop + plotH - (Math.max(0, val) / maxVal) * plotH;

  const actualPoints = [
    { x: startX, y: getY(primaryTotal), val: primaryTotal },
    ...days
      .map((d, i) => {
        const val = isHours ? d.actualRemainingHours : d.actualRemainingCards;
        if (val === null) return null;
        return { x: getX(i), y: getY(val), val, day: d, index: i };
      })
      .filter(Boolean),
  ];

  const actualPath = actualPoints
    .map(
      (p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`
    )
    .join(' ');

  const lastActual = actualPoints[actualPoints.length - 1] || {
    x: startX,
    y: getY(primaryTotal),
  };
  const actualAreaPath =
    actualPoints.length > 1
      ? `${actualPath} L ${lastActual.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${startX.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  let comparePoints = [];
  let comparePath = '';
  if (compareBurndown && compareBurndown.days.length > 0) {
    const compDays = compareBurndown.days;
    comparePoints = [
      { x: startX, y: getY(compareTotal), val: compareTotal },
      ...days
        .map((d, i) => {
          const compIdx = Math.min(
            compDays.length - 1,
            Math.round(
              (i / Math.max(1, days.length - 1)) * (compDays.length - 1)
            )
          );
          const compDay = compDays[compIdx];
          if (!compDay) return null;
          const val = isHours
            ? compDay.actualRemainingHours
            : compDay.actualRemainingCards;
          if (val === null) return null;
          return { x: getX(i), y: getY(val), val, day: compDay, index: i };
        })
        .filter(Boolean),
    ];

    comparePath = comparePoints
      .map(
        (p, i) =>
          `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`
      )
      .join(' ');
  }

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
    const val = Number((maxVal * ratio).toFixed(1));
    return {
      val,
      y: getY(val),
    };
  });

  return {
    width,
    height,
    padLeft,
    padRight,
    padTop,
    padBottom,
    plotW,
    plotH,
    maxVal,
    getX,
    getY,
    actualPoints,
    actualPath,
    actualAreaPath,
    comparePoints,
    comparePath,
    yTicks,
  };
}

function BurndownSvgChartBlock({
  burndownData,
  compareBurndown,
  metric = 'hours',
  currentIterationObj,
  compareIterationObj,
  idSuffix = '',
  interactive = true,
}) {
  const { t } = useI18n();
  const [hoveredDayIndex, setHoveredDayIndex] = useState(null);
  const isHours = metric === 'hours';
  const unitLabel = isHours ? t('h') : t('cards');
  const totalScopeVal = isHours
    ? burndownData.totalHours
    : burndownData.totalCards;
  const latestActualVal = isHours
    ? burndownData.latestActualHours
    : burndownData.latestActualCards;
  const compareTotalScopeVal = compareBurndown
    ? isHours
      ? compareBurndown.totalHours
      : compareBurndown.totalCards
    : 0;
  const compareLatestVal = compareBurndown
    ? isHours
      ? compareBurndown.latestActualHours
      : compareBurndown.latestActualCards
    : 0;
  const compareDiff =
    compareBurndown && latestActualVal !== null && compareLatestVal !== null
      ? Number((latestActualVal - compareLatestVal).toFixed(1))
      : null;

  const chartGeom = useMemo(
    () => computeBurndownGeometry(burndownData, compareBurndown, metric),
    [burndownData, compareBurndown, metric]
  );

  const gradId = `burndownActualGrad-${idSuffix || metric}`;

  return (
    <div>
      {/* Burndown Top Summary Strip */}
      <div className="px-4 py-3 bg-canvas-soft border-b border-hairline flex flex-wrap items-center justify-between gap-4 text-caption">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <span className="text-mute">
              {t('Initial scope ({{name}}):', {
                name: currentIterationObj?.name || t('Current'),
              })}{' '}
            </span>
            <strong className="font-mono text-ink">
              {formatNumber(totalScopeVal)} {unitLabel}
            </strong>
          </div>
          <span className="text-hairline-strong">•</span>
          <div>
            <span className="text-mute">{t('Actual remaining:')} </span>
            <strong className="font-mono text-link-deep">
              {formatNumber(latestActualVal)} {unitLabel}
            </strong>
          </div>
          {compareIterationObj && (
            <>
              <span className="text-hairline-strong">•</span>
              <div>
                <span className="text-mute">
                  {t('vs {{name}}:', { name: compareIterationObj.name })}{' '}
                </span>
                <strong className="font-mono text-violet">
                  {t('{{value}} {{unit}} remaining', {
                    value: formatNumber(compareLatestVal),
                    unit: unitLabel,
                  })}
                </strong>
                <span className="text-mute text-xs ml-1 font-mono">
                  {t('(of {{total}} {{unit}})', {
                    total: formatNumber(compareTotalScopeVal),
                    unit: unitLabel,
                  })}
                </span>
              </div>
              {compareDiff !== null && (
                <>
                  <span className="text-hairline-strong">•</span>
                  <div>
                    {compareDiff <= 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-link-bg-soft text-link-deep font-mono font-medium">
                        {t('✓ Less remaining than compare sprint ({{diff}} {{unit}})', {
                          diff: formatNumber(Math.abs(compareDiff)),
                          unit: unitLabel,
                        })}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep font-mono font-medium">
                        {t('More remaining +{{diff}} {{unit}}', {
                          diff: formatNumber(compareDiff),
                          unit: unitLabel,
                        })}
                      </span>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {/* Legend */}
        <div className="flex items-center gap-4 font-mono text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-ink">
            <span className="w-3 h-0.5 bg-link inline-block rounded-full" />
            <span>{currentIterationObj?.name || t('Current Sprint')}</span>
          </span>
          {compareIterationObj ? (
            <span className="inline-flex items-center gap-1.5 text-ink">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-violet inline-block" />
              <span className="text-violet">
                {t('vs {{name}}', { name: compareIterationObj.name })}
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-mute">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-mute inline-block" />
              <span>{t('(No compare sprint selected)')}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 text-body">
            <span className="w-2.5 h-2.5 rounded-xs bg-link/25 border border-link/50 inline-block" />
            <span>{t('Completed that day')}</span>
          </span>
        </div>
      </div>

      {/* SVG CHART */}
      <div className="p-4 sm:p-6">
        <div className="relative overflow-x-auto">
          <svg
            viewBox={`0 0 ${chartGeom.width} ${chartGeom.height}`}
            className="w-full min-w-[680px] h-auto select-none"
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0070f3" stopOpacity="0.20" />
                <stop offset="100%" stopColor="#0070f3" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal Grid Lines & Y-Axis Labels */}
            {chartGeom.yTicks.map((tick, idx) => (
              <g key={idx}>
                <line
                  x1={chartGeom.padLeft}
                  y1={tick.y}
                  x2={chartGeom.width - chartGeom.padRight}
                  y2={tick.y}
                  stroke="currentColor"
                  className="text-hairline"
                  strokeDasharray={idx === 0 ? undefined : '3 3'}
                />
                <text
                  x={chartGeom.padLeft - 8}
                  y={tick.y + 4}
                  textAnchor="end"
                  className="fill-mute font-mono text-[10px]"
                >
                  {formatNumber(tick.val)}
                </text>
              </g>
            ))}

            {/* Weekend / Holiday Vertical Shading & Daily Bars */}
            {burndownData.days.map((d, i) => {
              const x = chartGeom.getX(i);
              const colW =
                chartGeom.plotW / Math.max(1, burndownData.days.length);
              const doneVal = isHours
                ? d.completedTodayHours
                : d.completedTodayCards;
              const barH =
                chartGeom.maxVal > 0
                  ? (doneVal / chartGeom.maxVal) * chartGeom.plotH
                  : 0;
              const barY = chartGeom.padTop + chartGeom.plotH - barH;
              const isHovered = interactive && hoveredDayIndex === i;

              return (
                <g
                  key={d.key}
                  onMouseEnter={() => interactive && setHoveredDayIndex(i)}
                  onMouseLeave={() => interactive && setHoveredDayIndex(null)}
                  onClick={() =>
                    interactive &&
                    setHoveredDayIndex(hoveredDayIndex === i ? null : i)
                  }
                  className={interactive ? 'cursor-pointer' : ''}
                >
                  {(d.isWeekend || d.isHoliday) && (
                    <rect
                      x={x - colW / 2}
                      y={chartGeom.padTop}
                      width={colW}
                      height={chartGeom.plotH}
                      fill={
                        d.isHoliday
                          ? 'rgba(238, 0, 0, 0.12)'
                          : 'rgba(128, 128, 128, 0.08)'
                      }
                    />
                  )}

                  {isHovered && (
                    <rect
                      x={x - colW / 2}
                      y={chartGeom.padTop}
                      width={colW}
                      height={chartGeom.plotH}
                      fill="#0070f3"
                      opacity="0.06"
                    />
                  )}

                  {d.isToday && (
                    <line
                      x1={x}
                      y1={chartGeom.padTop}
                      x2={x}
                      y2={chartGeom.padTop + chartGeom.plotH}
                      stroke="#0070f3"
                      strokeWidth="1.5"
                      strokeDasharray="2 2"
                    />
                  )}

                  {doneVal > 0 && (
                    <rect
                      x={x - Math.min(12, colW * 0.35)}
                      y={barY}
                      width={Math.min(24, colW * 0.7)}
                      height={Math.max(3, barH)}
                      rx="2"
                      fill="#0070f3"
                      opacity="0.28"
                    />
                  )}

                  {(() => {
                    const step =
                      colW >= 26 ? 1 : Math.ceil(26 / Math.max(1, colW));
                    return step === 1 || i % step === 0 || d.isToday;
                  })() && (
                    <text
                      x={x}
                      y={chartGeom.height - 20}
                      textAnchor="middle"
                      className={`font-mono text-[10px] ${
                        d.isToday
                          ? 'fill-link font-bold'
                          : d.isHoliday
                          ? 'fill-error'
                          : d.isWeekend
                          ? 'fill-mute'
                          : 'fill-body'
                      }`}
                    >
                      {colW >= 44 ? d.label : d.shortLabel}
                    </text>
                  )}
                  {colW >= 30 && (
                    <text
                      x={x}
                      y={chartGeom.height - 7}
                      textAnchor="middle"
                      className="fill-mute font-mono text-[9px]"
                    >
                      {d.isToday
                        ? t('Today')
                        : d.isHoliday
                        ? t('Off')
                        : d.weekdayShort}
                    </text>
                  )}

                  {interactive && (
                    <rect
                      x={x - colW / 2}
                      y={chartGeom.padTop}
                      width={colW}
                      height={chartGeom.plotH + 35}
                      fill="transparent"
                    />
                  )}
                </g>
              );
            })}

            {chartGeom.actualAreaPath && (
              <path d={chartGeom.actualAreaPath} fill={`url(#${gradId})`} />
            )}

            {chartGeom.comparePath && (
              <path
                d={chartGeom.comparePath}
                fill="none"
                stroke="#7928ca"
                strokeWidth="2.5"
                strokeDasharray="6 4"
              />
            )}

            <path
              d={chartGeom.actualPath}
              fill="none"
              stroke="#0070f3"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {chartGeom.comparePoints.map((pt, idx) => (
              <circle
                key={`cmp-${idx}`}
                cx={pt.x}
                cy={pt.y}
                r={
                  pt.index !== undefined && hoveredDayIndex === pt.index
                    ? 5
                    : 3
                }
                fill="currentColor"
                stroke="#7928ca"
                strokeWidth="2"
                className="text-canvas pointer-events-none"
              />
            ))}

            {chartGeom.actualPoints.map((pt, idx) => (
              <circle
                key={`act-${idx}`}
                cx={pt.x}
                cy={pt.y}
                r={
                  pt.index !== undefined && hoveredDayIndex === pt.index
                    ? 5.5
                    : 3.5
                }
                fill="currentColor"
                stroke="#0070f3"
                strokeWidth="2.5"
                className="text-canvas pointer-events-none"
              />
            ))}
          </svg>
        </div>

        {/* Hovered Day Detail Strip below chart */}
        {interactive &&
          hoveredDayIndex !== null &&
          burndownData.days[hoveredDayIndex] && (
            <div className="mt-3 p-3 rounded-sm bg-canvas-soft border border-hairline flex flex-wrap items-center justify-between gap-3 text-caption">
              {(() => {
                const hd = burndownData.days[hoveredDayIndex];
                const actualVal = isHours
                  ? hd.actualRemainingHours
                  : hd.actualRemainingCards;
                const doneTodayVal = isHours
                  ? hd.completedTodayHours
                  : hd.completedTodayCards;
                let compVal = null;
                if (compareBurndown && compareBurndown.days.length > 0) {
                  const compIdx = Math.min(
                    compareBurndown.days.length - 1,
                    Math.round(
                      (hoveredDayIndex /
                        Math.max(1, burndownData.days.length - 1)) *
                        (compareBurndown.days.length - 1)
                    )
                  );
                  const compDay = compareBurndown.days[compIdx];
                  if (compDay) {
                    compVal = isHours
                      ? compDay.actualRemainingHours
                      : compDay.actualRemainingCards;
                  }
                }

                return (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-ink">
                        {hd.weekdayShort} {hd.label} ({hd.key})
                      </span>
                      {hd.isHoliday && (
                        <span className="px-2 py-0.5 rounded-full bg-error-soft text-error-deep font-mono text-[10px]">
                          {t('Holiday: {{name}}', { name: hd.holidayName })}
                        </span>
                      )}
                      {hd.isWeekend && (
                        <span className="px-2 py-0.5 rounded-full bg-canvas-soft-2 text-mute font-mono text-[10px]">
                          {t('Weekend')}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-4 font-mono">
                      <span>
                        {currentIterationObj?.name || t('Current Sprint')}:{' '}
                        <strong className="text-link-deep">
                          {actualVal !== null
                            ? `${formatNumber(actualVal)} ${unitLabel}`
                            : t('Upcoming')}
                        </strong>
                      </span>
                      {compareIterationObj && (
                        <span>
                          {t('vs {{name}}:', { name: compareIterationObj.name })}{' '}
                          <strong className="text-violet">
                            {compVal !== null
                              ? `${formatNumber(compVal)} ${unitLabel}`
                              : '—'}
                          </strong>
                        </span>
                      )}
                      <span>
                        {t('Completed today:')}{' '}
                        <strong className="text-ink">
                          {t('{{value}} {{unit}} ({{cards}} cards)', {
                            value: formatNumber(doneTodayVal),
                            unit: unitLabel,
                            cards: hd.completedItemsToday.length,
                          })}
                        </strong>
                      </span>
                    </div>
                  </>
                );
              })()}
            </div>
          )}
      </div>
    </div>
  );
}

export default function SprintReportView({
  config,
  selectedTeam,
  currentIterationObj,
  compareIterationObj,
  selectedIterationPath,
  compareIterationPath,
  analytics,
  compareQuickStats,
  items = [],
  teamDaysOff = [],
  compareSprintData = null,
  onExportCsv = null,
}) {
  const { t, intlLocale } = useI18n();
  const [copiedType, setCopiedType] = useState(null); // 'chat' | 'md' | null
  const [showRawText, setShowRawText] = useState(false);

  // Burndown states: 'chart' | 'table', and metric: 'hours' | 'cards'
  const [burndownMode, setBurndownMode] = useState('chart'); // 'chart' | 'table'
  const [burndownMetric, setBurndownMetric] = useState('hours'); // 'hours' | 'cards'
  const [hoveredDayIndex, setHoveredDayIndex] = useState(null);

  const todayKey = useMemo(() => toDateKey(new Date()), []);

  const pbis = useMemo(
    () => items.filter((i) => i.type === 'Product Backlog Item'),
    [items]
  );
  const completedPbis = useMemo(
    () => pbis.filter((i) => getStateCategory(i.state) === 'done'),
    [pbis]
  );
  const pendingPbis = useMemo(
    () => pbis.filter((i) => getStateCategory(i.state) !== 'done'),
    [pbis]
  );

  const bugs = useMemo(() => items.filter((i) => i.type === 'Bug'), [items]);
  const completedBugs = useMemo(
    () => bugs.filter((i) => getStateCategory(i.state) === 'done'),
    [bugs]
  );

  // Primary Sprint Burndown Data
  const burndownData = useMemo(() => {
    return buildSprintBurndown(
      currentIterationObj,
      items,
      teamDaysOff,
      todayKey,
      intlLocale
    );
  }, [currentIterationObj, items, teamDaysOff, todayKey, intlLocale]);

  // Compare Sprint Burndown Data
  const compareBurndown = useMemo(() => {
    if (!compareIterationObj || !compareSprintData?.items) return null;
    return buildSprintBurndown(
      compareIterationObj,
      compareSprintData.items,
      compareSprintData.teamDaysOff || [],
      todayKey,
      intlLocale
    );
  }, [compareIterationObj, compareSprintData, todayKey, intlLocale]);

  // Clean, human-friendly text for pasting into MS Teams / Slack / Email
  const chatSummaryText = useMemo(() => {
    const sprintName = currentIterationObj?.name || selectedIterationPath;
    const compareName = compareIterationObj?.name || t('Previous Sprint');
    const startStr = formatDateShort(currentIterationObj?.startDate, intlLocale);
    const endStr = formatDateShort(currentIterationObj?.finishDate, intlLocale);

    const lines = [
      t('📊 Sprint Summary {{sprintName}} — Team {{team}}', {
        sprintName,
        team: selectedTeam,
      }),
      t('Project: {{project}} | Period: {{start}} – {{end}}', {
        project: config.project,
        start: startStr,
        end: endStr,
      }),
      `────────────────────────────────────`,
      t('✅ Progress Overview:'),
      t('• Total cards: {{total}} (Done {{done}} = {{rate}}%)', {
        total: analytics.total,
        done: analytics.doneCount,
        rate: analytics.completionRate,
      }),
      t('• In Progress: {{active}} | To Do: {{todo}}', {
        active: analytics.activeCount,
        todo: analytics.todoCount,
      }),
      t('• Effort: Planned {{planned}}h | Actual {{actual}}h | Remaining {{remaining}}h', {
        planned: formatNumber(analytics.plannedEffort),
        actual: formatNumber(analytics.actualEffort),
        remaining: formatNumber(analytics.remainingWork),
      }),
      compareIterationObj
        ? t(
            '• vs {{compareName}}: Completion {{rate}}% (was {{prevRate}}%) | Planned {{planned}}h (was {{prevPlanned}}h)',
            {
              compareName,
              rate: analytics.completionRate,
              prevRate: compareQuickStats.pct,
              planned: formatNumber(analytics.plannedEffort),
              prevPlanned: formatNumber(compareQuickStats.planned),
            }
          )
        : null,
      ``,
      t('📦 Breakdown by Work Item Type:'),
      ...analytics.byType.map((typeRow) =>
        t('• {{type}}: Done {{done}}/{{total}} (Planned {{planned}}h / Actual {{actual}}h)', {
          type: typeRow.type,
          done: typeRow.done,
          total: typeRow.total,
          planned: formatNumber(typeRow.plannedEffort),
          actual: formatNumber(typeRow.actualEffort),
        })
      ),
      ``,
      t('🎯 Completed Product Backlog Items (PBIs) ({{done}}/{{total}}):', {
        done: completedPbis.length,
        total: pbis.length,
      }),
      ...(completedPbis.length > 0
        ? completedPbis.map((p) => `  ✓ [#${p.id}] ${p.title}`)
        : [t('  - No items marked Done yet')]),
    ].filter((l) => l !== null);

    if (pendingPbis.length > 0) {
      lines.push(
        ``,
        t('⏳ In-Progress / Carry-over PBIs ({{count}}):', {
          count: pendingPbis.length,
        }),
        ...pendingPbis.map((p) => `  • [#${p.id}] ${p.title} (${p.state})`)
      );
    }

    lines.push(
      ``,
      t('👥 Individual Summary ({{count}} members):', {
        count: analytics.assignees.length,
      }),
      ...analytics.assignees.map((m) =>
        t('• {{name}}: Done {{done}}/{{total}} (Planned {{planned}}h / Actual {{actual}}h)', {
          name: m.name,
          done: m.done,
          total: m.total,
          planned: formatNumber(m.plannedEffort),
          actual: formatNumber(m.actualEffort),
        })
      )
    );

    return lines.join('\n');
  }, [
    currentIterationObj,
    compareIterationObj,
    selectedIterationPath,
    selectedTeam,
    config,
    analytics,
    compareQuickStats,
    pbis,
    completedPbis,
    pendingPbis,
    t,
    intlLocale,
  ]);

  const handleCopy = async (type) => {
    const ok = await copyTextToClipboard(chatSummaryText);
    if (ok) {
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2200);
    }
  };

  // Prepare SVG Geometry for Burndown Chart
  const chartGeom = useMemo(() => {
    const days = burndownData.days;
    const isHours = burndownMetric === 'hours';
    const primaryTotal = isHours
      ? burndownData.totalHours
      : burndownData.totalCards;
    const compareTotal =
      compareBurndown && compareBurndown.days.length > 0
        ? isHours
          ? compareBurndown.totalHours
          : compareBurndown.totalCards
        : 0;
    const maxVal = Math.max(1, primaryTotal, compareTotal);

    const width = 920;
    const height = 300;
    const padLeft = 54;
    const padRight = 28;
    const padTop = 24;
    const padBottom = 46;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    // Include a Day 0 start point at top-left (full scope)
    const count = days.length;
    const getX = (idx) => {
      if (count <= 1) return padLeft + plotW / 2;
      return padLeft + ((idx + 1) / count) * plotW;
    };
    const startX = padLeft;
    const getY = (val) => padTop + plotH - (Math.max(0, val) / maxVal) * plotH;

    const actualPoints = [
      { x: startX, y: getY(primaryTotal), val: primaryTotal },
      ...days
        .map((d, i) => {
          const val = isHours ? d.actualRemainingHours : d.actualRemainingCards;
          if (val === null) return null;
          return { x: getX(i), y: getY(val), val, day: d, index: i };
        })
        .filter(Boolean),
    ];

    const actualPath = actualPoints
      .map(
        (p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`
      )
      .join(' ');

    const lastActual = actualPoints[actualPoints.length - 1] || {
      x: startX,
      y: getY(primaryTotal),
    };
    const actualAreaPath =
      actualPoints.length > 1
        ? `${actualPath} L ${lastActual.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${startX.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
        : '';

    // Compare Sprint Burndown Points (mapped across sprint progress)
    let comparePoints = [];
    let comparePath = '';
    if (compareBurndown && compareBurndown.days.length > 0) {
      const compDays = compareBurndown.days;
      comparePoints = [
        { x: startX, y: getY(compareTotal), val: compareTotal },
        ...days
          .map((d, i) => {
            const compIdx = Math.min(
              compDays.length - 1,
              Math.round(
                (i / Math.max(1, days.length - 1)) * (compDays.length - 1)
              )
            );
            const compDay = compDays[compIdx];
            if (!compDay) return null;
            const val = isHours
              ? compDay.actualRemainingHours
              : compDay.actualRemainingCards;
            if (val === null) return null;
            return { x: getX(i), y: getY(val), val, day: compDay, index: i };
          })
          .filter(Boolean),
      ];

      comparePath = comparePoints
        .map(
          (p, i) =>
            `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`
        )
        .join(' ');
    }

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
      const val = Number((maxVal * ratio).toFixed(1));
      return {
        val,
        y: getY(val),
      };
    });

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      plotH,
      maxVal,
      getX,
      getY,
      actualPoints,
      actualPath,
      actualAreaPath,
      comparePoints,
      comparePath,
      yTicks,
    };
  }, [burndownData, compareBurndown, burndownMetric]);

  const unitLabel = burndownMetric === 'hours' ? t('h') : t('cards');
  const totalScopeVal =
    burndownMetric === 'hours'
      ? burndownData.totalHours
      : burndownData.totalCards;
  const latestActualVal =
    burndownMetric === 'hours'
      ? burndownData.latestActualHours
      : burndownData.latestActualCards;

  const compareTotalScopeVal = compareBurndown
    ? burndownMetric === 'hours'
      ? compareBurndown.totalHours
      : compareBurndown.totalCards
    : 0;
  const compareLatestVal = compareBurndown
    ? burndownMetric === 'hours'
      ? compareBurndown.latestActualHours
      : compareBurndown.latestActualCards
    : 0;

  const compareDiff =
    compareBurndown && latestActualVal !== null && compareLatestVal !== null
      ? Number((latestActualVal - compareLatestVal).toFixed(1))
      : null;

  return (
    <section className="bg-canvas rounded-lg shadow-level-4 border border-hairline overflow-hidden">
      {/* Top Document Header Bar */}
      <div className="p-4 sm:p-6 lg:p-8 bg-canvas-soft border-b border-hairline flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-5">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-canvas border border-hairline text-caption-mono text-body mb-2">
            <FileText className="w-3.5 h-3.5 text-link" />
            <span>{t('EXECUTIVE SPRINT SUMMARY REPORT')}</span>
          </div>
          <h2 className="text-display-md text-ink">
            {t('Sprint Summary {{sprint}} — Team {{team}}', {
              sprint: currentIterationObj?.name || 'Sprint',
              team: selectedTeam,
            })}
          </h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-body mt-1.5">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-mute" />
              {formatDateShort(currentIterationObj?.startDate, intlLocale)} –{' '}
              {formatDateShort(currentIterationObj?.finishDate, intlLocale)}
            </span>
            <span className="hidden sm:inline text-hairline-strong">•</span>
            <span className="font-mono text-caption text-mute break-all">
              {selectedIterationPath}
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            onClick={() => setShowRawText((v) => !v)}
            className="h-9 px-3 sm:px-3.5 rounded-pill bg-canvas hover:bg-canvas-soft-2 text-ink border border-hairline text-body-sm inline-flex items-center gap-1.5 transition-colors"
          >
            <span>
              {showRawText ? t('Visual report view') : t('Preview chat summary')}
            </span>
          </button>

          <button
            onClick={() => window.print()}
            className="h-9 px-3 sm:px-3.5 rounded-pill bg-canvas hover:bg-canvas-soft-2 text-ink border border-hairline text-body-sm inline-flex items-center gap-1.5 transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>{t('Print / PDF')}</span>
          </button>

          {onExportCsv && (
            <button
              onClick={onExportCsv}
              disabled={items.length === 0}
              title={t('Export full team data with executive summary (CSV)')}
              className="h-9 px-3 sm:px-3.5 rounded-pill bg-canvas hover:bg-canvas-soft-2 text-ink border border-hairline text-body-sm inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{t('Export CSV')}</span>
            </button>
          )}

          <button
            onClick={() => handleCopy('chat')}
            className="h-9 px-4 rounded-pill bg-primary text-on-primary hover:bg-ink/90 text-body-sm-strong inline-flex items-center gap-2 transition-colors"
          >
            {copiedType === 'chat' ? (
              <>
                <Check className="w-4 h-4 text-cyan" />
                <span>{t('Summary copied!')}</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>{t('Copy summary for chat')}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Optional Chat Text Preview Drawer */}
      {showRawText && (
        <div className="p-4 sm:p-6 bg-canvas-soft-2 border-b border-hairline">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span className="text-caption-mono uppercase text-body">
              {t('Plain-text summary for MS Teams / Slack / Email (clean, no code)')}
            </span>
            <button
              onClick={() => handleCopy('chat')}
              className="text-caption-mono text-link hover:underline"
            >
              {t('Copy this text')}
            </button>
          </div>
          <div className="bg-canvas border border-hairline rounded-md p-3.5 sm:p-4 text-body-sm text-ink whitespace-pre-wrap break-words leading-relaxed font-sans">
            {chatSummaryText}
          </div>
        </div>
      )}

      {/* Visual Report Body */}
      <div className="p-4 sm:p-6 lg:p-8 space-y-6 sm:space-y-8">
        {/* 1. 4-Box Executive Overview */}
        <div>
          <h3 className="text-body-md-strong text-ink mb-3 flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-primary text-on-primary text-caption-mono flex items-center justify-center">
              1
            </span>
            <span>{t('Sprint Executive Metrics')}</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-md bg-canvas-soft border border-hairline">
              <div className="text-caption text-body">{t('Card Completion Rate')}</div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-display-md text-link">
                  <AnimatedCounter value={analytics.completionRate} suffix="%" />
                </span>
                <span className="text-body-sm text-ink font-medium">
                  {t('({{done}}/{{total}} cards)', {
                    done: analytics.doneCount,
                    total: analytics.total,
                  })}
                </span>
              </div>
              {compareIterationObj && (
                <div className="text-caption text-mute mt-1.5">
                  {t('vs {{name}}: {{pct}}% ({{done}}/{{total}} cards)', {
                    name: compareIterationObj.name,
                    pct: compareQuickStats.pct,
                    done: compareQuickStats.done,
                    total: compareQuickStats.total,
                  })}
                </div>
              )}
            </div>

            <div className="p-4 rounded-md bg-canvas-soft border border-hairline">
              <div className="text-caption text-body">{t('Current Work Status')}</div>
              <div className="flex items-center gap-3 mt-2 text-body-sm">
                <div>
                  <span className="text-mute text-caption block">{t('Done')}</span>
                  <strong className="text-link-deep font-mono text-body-md-strong">
                    <AnimatedCounter value={analytics.doneCount} />
                  </strong>
                </div>
                <div className="h-6 w-px bg-hairline" />
                <div>
                  <span className="text-mute text-caption block">{t('In Progress')}</span>
                  <strong className="text-warning-deep font-mono text-body-md-strong">
                    <AnimatedCounter value={analytics.activeCount} />
                  </strong>
                </div>
                <div className="h-6 w-px bg-hairline" />
                <div>
                  <span className="text-mute text-caption block">{t('To Do')}</span>
                  <strong className="text-ink font-mono text-body-md-strong">
                    <AnimatedCounter value={analytics.todoCount} />
                  </strong>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-md bg-canvas-soft border border-hairline">
              <div className="text-caption text-body">
                {t('Effort Hours (Planned vs Actual)')}
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-display-md text-ink font-mono">
                  <AnimatedCounter value={analytics.actualEffort} decimals={1} />
                </span>
                <span className="text-body-sm text-body">
                  {t('/ Planned {{hours}}h', {
                    hours: formatNumber(analytics.plannedEffort),
                  })}
                </span>
              </div>
              <div className="text-caption text-mute mt-1.5">
                {t('Remaining work: {{hours}}h', {
                  hours: formatNumber(analytics.remainingWork),
                })}
              </div>
            </div>

            <div className="p-4 rounded-md bg-canvas-soft border border-hairline">
              <div className="text-caption text-body">{t('PBI & Bug Delivery')}</div>
              <div className="flex items-baseline gap-3 mt-1">
                <div>
                  <span className="text-display-md text-ink font-mono">
                    <AnimatedCounter value={completedPbis.length} />/{pbis.length}
                  </span>
                  <span className="text-caption text-body ml-1">PBIs</span>
                </div>
                {bugs.length > 0 && (
                  <div>
                    <span className="text-display-sm text-error-deep font-mono">
                      <AnimatedCounter value={completedBugs.length} />/{bugs.length}
                    </span>
                    <span className="text-caption text-body ml-1">Bugs</span>
                  </div>
                )}
              </div>
              <div className="text-caption text-mute mt-1.5">
                {t('Members with cards in sprint: {{count}}', {
                  count: analytics.assignees.length,
                })}
              </div>
            </div>
          </div>
        </div>

        {/* 2. SPRINT BURNDOWN CHART & TABLE TOGGLE */}
        <div>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-3">
            <h3 className="text-body-md-strong text-ink flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-primary text-on-primary text-caption-mono flex items-center justify-center">
                2
              </span>
              <TrendingDown className="w-4 h-4 text-link" />
              <span>
                {compareIterationObj
                  ? t('Sprint Burndown Chart & Table (vs {{name}})', {
                      name: compareIterationObj.name,
                    })
                  : t('Sprint Burndown Chart & Table')}
              </span>
            </h3>

            <div className="flex flex-wrap items-center gap-2 print:hidden">
              {/* Metric Switcher: Hours vs Cards */}
              <div className="inline-flex bg-canvas-soft p-1 rounded-pill-sm border border-hairline">
                <button
                  type="button"
                  onClick={() => setBurndownMetric('hours')}
                  className={`px-3 py-1 rounded-pill-sm text-caption-mono transition-colors ${
                    burndownMetric === 'hours'
                      ? 'bg-primary text-on-primary font-medium'
                      : 'text-body hover:text-ink'
                  }`}
                >
                  {t('Effort Hours')}
                </button>
                <button
                  type="button"
                  onClick={() => setBurndownMetric('cards')}
                  className={`px-3 py-1 rounded-pill-sm text-caption-mono transition-colors ${
                    burndownMetric === 'cards'
                      ? 'bg-primary text-on-primary font-medium'
                      : 'text-body hover:text-ink'
                  }`}
                >
                  {t('Card Count')}
                </button>
              </div>

              {/* Toggle Button: Convert between Chart and Table */}
              <button
                type="button"
                onClick={() =>
                  setBurndownMode((m) => (m === 'chart' ? 'table' : 'chart'))
                }
                className="h-8 px-3.5 rounded-pill-sm bg-primary text-on-primary hover:bg-ink/90 text-caption-mono font-medium inline-flex items-center gap-1.5 transition-colors shadow-level-1"
              >
                {burndownMode === 'chart' ? (
                  <>
                    <Table2 className="w-3.5 h-3.5 text-cyan" />
                    <span>{t('Switch to Table')}</span>
                  </>
                ) : (
                  <>
                    <LineChart className="w-3.5 h-3.5 text-cyan" />
                    <span>{t('Switch to Chart')}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="border border-hairline rounded-md bg-canvas overflow-hidden print:hidden">
            {/* Burndown Top Summary Strip */}
            <div className="px-4 py-3 bg-canvas-soft border-b border-hairline flex flex-wrap items-center justify-between gap-4 text-caption">
              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <span className="text-mute">
                    {t('Initial scope ({{name}}):', {
                      name: currentIterationObj?.name || t('Current'),
                    })}{' '}
                  </span>
                  <strong className="font-mono text-ink">
                    {formatNumber(totalScopeVal)} {unitLabel}
                  </strong>
                </div>
                <span className="text-hairline-strong">•</span>
                <div>
                  <span className="text-mute">{t('Actual remaining:')} </span>
                  <strong className="font-mono text-link-deep">
                    {formatNumber(latestActualVal)} {unitLabel}
                  </strong>
                </div>
                {compareIterationObj && (
                  <>
                    <span className="text-hairline-strong">•</span>
                    <div>
                      <span className="text-mute">
                        {t('vs {{name}}:', { name: compareIterationObj.name })}{' '}
                      </span>
                      <strong className="font-mono text-violet">
                        {t('{{value}} {{unit}} remaining', {
                          value: formatNumber(compareLatestVal),
                          unit: unitLabel,
                        })}
                      </strong>
                      <span className="text-mute text-xs ml-1 font-mono">
                        {t('(of {{total}} {{unit}})', {
                          total: formatNumber(compareTotalScopeVal),
                          unit: unitLabel,
                        })}
                      </span>
                    </div>
                    {compareDiff !== null && (
                      <>
                        <span className="text-hairline-strong">•</span>
                        <div>
                          {compareDiff <= 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-link-bg-soft text-link-deep font-mono font-medium">
                              {t('✓ Less remaining than compare sprint ({{diff}} {{unit}})', {
                                diff: formatNumber(Math.abs(compareDiff)),
                                unit: unitLabel,
                              })}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep font-mono font-medium">
                              {t('More remaining +{{diff}} {{unit}}', {
                                diff: formatNumber(compareDiff),
                                unit: unitLabel,
                              })}
                            </span>
                          )}
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>

              {/* Legend */}
              <div className="flex items-center gap-4 font-mono text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <span className="w-3 h-0.5 bg-link inline-block rounded-full" />
                  <span>{currentIterationObj?.name || t('Current Sprint')}</span>
                </span>
                {compareIterationObj ? (
                  <span className="inline-flex items-center gap-1.5 text-ink">
                    <span className="w-3 h-0.5 border-t-2 border-dashed border-violet inline-block" />
                    <span className="text-violet">
                      {t('vs {{name}}', { name: compareIterationObj.name })}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-mute">
                    <span className="w-3 h-0.5 border-t-2 border-dashed border-mute inline-block" />
                    <span>{t('(No compare sprint selected)')}</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 text-body">
                  <span className="w-2.5 h-2.5 rounded-xs bg-link/25 border border-link/50 inline-block" />
                  <span>{t('Completed that day')}</span>
                </span>
              </div>
            </div>

            {burndownData.days.length === 0 ? (
              <div className="p-8 text-center text-body-sm text-mute">
                {t('No sprint date range available to generate a Burndown chart')}
              </div>
            ) : burndownMode === 'chart' ? (
              /* MODE A: SVG BURNDOWN CHART */
              <div className="p-4 sm:p-6">
                <div className="relative overflow-x-auto">
                  <svg
                    viewBox={`0 0 ${chartGeom.width} ${chartGeom.height}`}
                    className="w-full min-w-[680px] h-auto select-none"
                  >
                    <defs>
                      <linearGradient
                        id="burndownActualGrad"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor="#0070f3"
                          stopOpacity="0.20"
                        />
                        <stop
                          offset="100%"
                          stopColor="#0070f3"
                          stopOpacity="0.01"
                        />
                      </linearGradient>
                    </defs>

                    {/* Horizontal Grid Lines & Y-Axis Labels */}
                    {chartGeom.yTicks.map((tick, idx) => (
                      <g key={idx}>
                        <line
                          x1={chartGeom.padLeft}
                          y1={tick.y}
                          x2={chartGeom.width - chartGeom.padRight}
                          y2={tick.y}
                          stroke="currentColor"
                          className="text-hairline"
                          strokeDasharray={idx === 0 ? undefined : '3 3'}
                        />
                        <text
                          x={chartGeom.padLeft - 8}
                          y={tick.y + 4}
                          textAnchor="end"
                          className="fill-mute font-mono text-[10px]"
                        >
                          {formatNumber(tick.val)}
                        </text>
                      </g>
                    ))}

                    {/* Weekend / Holiday Vertical Shading & Daily Bars */}
                    {burndownData.days.map((d, i) => {
                      const x = chartGeom.getX(i);
                      const colW =
                        chartGeom.plotW / Math.max(1, burndownData.days.length);
                      const doneVal =
                        burndownMetric === 'hours'
                          ? d.completedTodayHours
                          : d.completedTodayCards;
                      const barH =
                        chartGeom.maxVal > 0
                          ? (doneVal / chartGeom.maxVal) * chartGeom.plotH
                          : 0;
                      const barY =
                        chartGeom.padTop + chartGeom.plotH - barH;
                      const isHovered = hoveredDayIndex === i;

                      return (
                        <g
                          key={d.key}
                          onMouseEnter={() => setHoveredDayIndex(i)}
                          onMouseLeave={() => setHoveredDayIndex(null)}
                          onClick={() =>
                            setHoveredDayIndex(hoveredDayIndex === i ? null : i)
                          }
                          className="cursor-pointer"
                        >
                          {/* Non-working day background band */}
                          {(d.isWeekend || d.isHoliday) && (
                            <rect
                              x={x - colW / 2}
                              y={chartGeom.padTop}
                              width={colW}
                              height={chartGeom.plotH}
                              fill={
                                d.isHoliday
                                  ? 'rgba(238, 0, 0, 0.12)'
                                  : 'rgba(128, 128, 128, 0.08)'
                              }
                            />
                          )}

                          {/* Hover column highlight */}
                          {isHovered && (
                            <rect
                              x={x - colW / 2}
                              y={chartGeom.padTop}
                              width={colW}
                              height={chartGeom.plotH}
                              fill="#0070f3"
                              opacity="0.06"
                            />
                          )}

                          {/* Today vertical marker line */}
                          {d.isToday && (
                            <line
                              x1={x}
                              y1={chartGeom.padTop}
                              x2={x}
                              y2={chartGeom.padTop + chartGeom.plotH}
                              stroke="#0070f3"
                              strokeWidth="1.5"
                              strokeDasharray="2 2"
                            />
                          )}

                          {/* Daily Completed Bar */}
                          {doneVal > 0 && (
                            <rect
                              x={x - Math.min(12, colW * 0.35)}
                              y={barY}
                              width={Math.min(24, colW * 0.7)}
                              height={Math.max(3, barH)}
                              rx="2"
                              fill="#0070f3"
                              opacity="0.28"
                            />
                          )}

                          {/* X-Axis Day Label (adaptive: full -> d/m -> every Nth d/m) */}
                          {(() => {
                            const step = colW >= 26 ? 1 : Math.ceil(26 / Math.max(1, colW));
                            return (step === 1 || i % step === 0 || d.isToday);
                          })() && (
                          <text
                            x={x}
                            y={chartGeom.height - 20}
                            textAnchor="middle"
                            className={`font-mono text-[10px] ${
                              d.isToday
                                ? 'fill-link font-bold'
                                : d.isHoliday
                                ? 'fill-error'
                                : d.isWeekend
                                ? 'fill-mute'
                                : 'fill-body'
                            }`}
                          >
                            {colW >= 44 ? d.label : d.shortLabel}
                          </text>
                          )}
                          {colW >= 30 && (
                          <text
                            x={x}
                            y={chartGeom.height - 7}
                            textAnchor="middle"
                            className="fill-mute font-mono text-[9px]"
                          >
                            {d.isToday
                              ? t('Today')
                              : d.isHoliday
                              ? t('Off')
                              : d.weekdayShort}
                          </text>
                          )}

                          {/* Invisible full-height hit target for hover */}
                          <rect
                            x={x - colW / 2}
                            y={chartGeom.padTop}
                            width={colW}
                            height={chartGeom.plotH + 35}
                            fill="transparent"
                          />
                        </g>
                      );
                    })}

                    {/* Shaded Area under Actual Burndown */}
                    {chartGeom.actualAreaPath && (
                      <path
                        d={chartGeom.actualAreaPath}
                        fill="url(#burndownActualGrad)"
                      />
                    )}

                    {/* Compare Sprint Burndown Dashed Line */}
                    {chartGeom.comparePath && (
                      <path
                        d={chartGeom.comparePath}
                        fill="none"
                        stroke="#7928ca"
                        strokeWidth="2.5"
                        strokeDasharray="6 4"
                      />
                    )}

                    {/* Actual Remaining Solid Line */}
                    <path
                      d={chartGeom.actualPath}
                      fill="none"
                      stroke="#0070f3"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />

                    {/* Data Points on Compare Line */}
                    {chartGeom.comparePoints.map((pt, idx) => (
                      <circle
                        key={`cmp-${idx}`}
                        cx={pt.x}
                        cy={pt.y}
                        r={
                          pt.index !== undefined &&
                          hoveredDayIndex === pt.index
                            ? 5
                            : 3
                        }
                        fill="currentColor"
                        stroke="#7928ca"
                        strokeWidth="2"
                        className="text-canvas pointer-events-none"
                      />
                    ))}

                    {/* Data Points on Actual Line */}
                    {chartGeom.actualPoints.map((pt, idx) => (
                      <circle
                        key={`act-${idx}`}
                        cx={pt.x}
                        cy={pt.y}
                        r={
                          pt.index !== undefined &&
                          hoveredDayIndex === pt.index
                            ? 5.5
                            : 3.5
                        }
                        fill="currentColor"
                        stroke="#0070f3"
                        strokeWidth="2.5"
                        className="text-canvas pointer-events-none"
                      />
                    ))}
                  </svg>
                </div>

                {/* Hovered Day Detail Strip below chart */}
                {hoveredDayIndex !== null &&
                  burndownData.days[hoveredDayIndex] && (
                    <div className="mt-3 p-3 rounded-sm bg-canvas-soft border border-hairline flex flex-wrap items-center justify-between gap-3 text-caption">
                      {(() => {
                        const hd = burndownData.days[hoveredDayIndex];
                        const actualVal =
                          burndownMetric === 'hours'
                            ? hd.actualRemainingHours
                            : hd.actualRemainingCards;
                        const doneTodayVal =
                          burndownMetric === 'hours'
                            ? hd.completedTodayHours
                            : hd.completedTodayCards;

                        let compVal = null;
                        if (compareBurndown && compareBurndown.days.length > 0) {
                          const compIdx = Math.min(
                            compareBurndown.days.length - 1,
                            Math.round(
                              (hoveredDayIndex /
                                Math.max(1, burndownData.days.length - 1)) *
                                (compareBurndown.days.length - 1)
                            )
                          );
                          const compDay = compareBurndown.days[compIdx];
                          if (compDay) {
                            compVal =
                              burndownMetric === 'hours'
                                ? compDay.actualRemainingHours
                                : compDay.actualRemainingCards;
                          }
                        }

                        return (
                          <>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-semibold text-ink">
                                {hd.weekdayShort} {hd.label} ({hd.key})
                              </span>
                              {hd.isHoliday && (
                                <span className="px-2 py-0.5 rounded-full bg-error-soft text-error-deep font-mono text-[10px]">
                                  {t('Holiday: {{name}}', { name: hd.holidayName })}
                                </span>
                              )}
                              {hd.isWeekend && (
                                <span className="px-2 py-0.5 rounded-full bg-canvas-soft-2 text-mute font-mono text-[10px]">
                                  {t('Weekend')}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-4 font-mono">
                              <span>
                                {currentIterationObj?.name || t('Current Sprint')}:{' '}
                                <strong className="text-link-deep">
                                  {actualVal !== null
                                    ? `${formatNumber(actualVal)} ${unitLabel}`
                                    : t('Upcoming')}
                                </strong>
                              </span>
                              {compareIterationObj && (
                                <span>
                                  {t('vs {{name}}:', { name: compareIterationObj.name })}{' '}
                                  <strong className="text-violet">
                                    {compVal !== null
                                      ? `${formatNumber(compVal)} ${unitLabel}`
                                      : '—'}
                                  </strong>
                                </span>
                              )}
                              <span>
                                {t('Completed today:')}{' '}
                                <strong className="text-ink">
                                  {t('{{value}} {{unit}} ({{cards}} cards)', {
                                    value: formatNumber(doneTodayVal),
                                    unit: unitLabel,
                                    cards: hd.completedItemsToday.length,
                                  })}
                                </strong>
                              </span>
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  )}
              </div>
            ) : (
              /* MODE B: BURNDOWN DATA TABLE */
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-canvas-soft border-b border-hairline text-left">
                      <th className="py-2.5 px-4 text-caption-mono uppercase text-body">
                        {t('DATE')}
                      </th>
                      <th className="py-2.5 px-3 text-caption-mono uppercase text-body">
                        {t('DAY TYPE')}
                      </th>
                      <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                        {t('DONE TODAY ({{unit}})', { unit: unitLabel })}
                      </th>
                      <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                        {t('CUMULATIVE DONE ({{unit}})', { unit: unitLabel })}
                      </th>
                      <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                        {t('REMAINING ({{name}})', {
                          name: currentIterationObj?.name || t('Current'),
                        })}
                      </th>
                      <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                        {compareIterationObj
                          ? t('REMAINING ({{name}})', { name: compareIterationObj.name })
                          : t('COMPARE REMAINING')}
                      </th>
                      <th className="py-2.5 px-4 text-caption-mono uppercase text-body text-right">
                        {t('VARIANCE')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline text-body-sm">
                    {burndownData.days.map((d, idx) => {
                      const doneToday =
                        burndownMetric === 'hours'
                          ? d.completedTodayHours
                          : d.completedTodayCards;
                      const cumDone =
                        burndownMetric === 'hours'
                          ? d.cumulativeDoneHours
                          : d.cumulativeDoneCards;
                      const actualRem =
                        burndownMetric === 'hours'
                          ? d.actualRemainingHours
                          : d.actualRemainingCards;

                      let compRem = null;
                      if (compareBurndown && compareBurndown.days.length > 0) {
                        const compIdx = Math.min(
                          compareBurndown.days.length - 1,
                          Math.round(
                            (idx / Math.max(1, burndownData.days.length - 1)) *
                              (compareBurndown.days.length - 1)
                          )
                        );
                        const compDay = compareBurndown.days[compIdx];
                        if (compDay) {
                          compRem =
                            burndownMetric === 'hours'
                              ? compDay.actualRemainingHours
                              : compDay.actualRemainingCards;
                        }
                      }

                      const diff =
                        actualRem !== null && compRem !== null
                          ? Number((actualRem - compRem).toFixed(1))
                          : null;

                      return (
                        <tr
                          key={d.key}
                          className={`hover:bg-canvas-soft ${
                            d.isToday
                              ? 'bg-link-bg-soft/30'
                              : d.isHoliday
                              ? 'bg-error-soft/20'
                              : d.isWeekend
                              ? 'bg-canvas-soft/50 text-mute'
                              : ''
                          }`}
                        >
                          <td className="py-2.5 px-4 font-mono text-caption text-ink font-medium whitespace-nowrap">
                            <span>
                              {d.weekdayShort} {d.label}
                            </span>
                            {d.isToday && (
                              <span className="ml-2 px-1.5 py-0.2 rounded-full bg-link text-white text-[10px]">
                                {t('Today')}
                              </span>
                            )}
                          </td>

                          <td className="py-2.5 px-3 text-caption">
                            {d.isHoliday ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-error-soft text-error-deep font-mono text-[11px]">
                                {t('Holiday: {{name}}', { name: d.holidayName })}
                              </span>
                            ) : d.isWeekend ? (
                              <span className="text-mute font-mono text-[11px]">
                                {t('Weekend')}
                              </span>
                            ) : (
                              <span className="text-body font-mono text-[11px]">
                                {t('Working day')}
                              </span>
                            )}
                          </td>

                          <td className="py-2.5 px-3 text-right font-mono">
                            {doneToday > 0 ? (
                              <div>
                                <span className="text-link-deep font-semibold">
                                  -{formatNumber(doneToday)} {unitLabel}
                                </span>
                                <div className="flex flex-wrap justify-end gap-1 mt-0.5">
                                  {d.completedItemsToday.slice(0, 4).map((ci) => (
                                    <a
                                      key={ci.id}
                                      href={ci.webUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      title={ci.title}
                                      className="text-[10px] px-1 rounded-xs bg-canvas-soft border border-hairline text-link hover:underline"
                                    >
                                      #{ci.id}
                                    </a>
                                  ))}
                                  {d.completedItemsToday.length > 4 && (
                                    <span className="text-[10px] text-mute">
                                      +{d.completedItemsToday.length - 4}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <span className="text-mute">—</span>
                            )}
                          </td>

                          <td className="py-2.5 px-3 text-right font-mono text-body">
                            {d.isFutureDay ? (
                              <span className="text-mute">—</span>
                            ) : (
                              `${formatNumber(cumDone)} ${unitLabel}`
                            )}
                          </td>

                          <td className="py-2.5 px-3 text-right font-mono font-medium text-ink">
                            {actualRem !== null ? (
                              `${formatNumber(actualRem)} ${unitLabel}`
                            ) : (
                              <span className="text-mute">{t('Upcoming')}</span>
                            )}
                          </td>

                          <td className="py-2.5 px-3 text-right font-mono font-medium text-violet">
                            {compRem !== null ? (
                              `${formatNumber(compRem)} ${unitLabel}`
                            ) : (
                              <span className="text-mute">—</span>
                            )}
                          </td>

                          <td className="py-2.5 px-4 text-right font-mono whitespace-nowrap">
                            {diff === null ? (
                              <span className="text-caption text-mute">—</span>
                            ) : diff <= 0 ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-link-bg-soft text-link-deep text-caption-mono font-medium">
                                {diff === 0
                                  ? t('On par')
                                  : t('{{diff}} {{unit}} less', {
                                      diff: formatNumber(Math.abs(diff)),
                                      unit: unitLabel,
                                    })}
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep text-caption-mono font-medium">
                                {t('+{{diff}} {{unit}} more', {
                                  diff: formatNumber(diff),
                                  unit: unitLabel,
                                })}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Print/PDF Mode: Render BOTH Hours and Cards Burndown Charts */}
          <div className="hidden print:block space-y-6">
            <div className="border border-hairline rounded-md bg-canvas overflow-hidden print:break-inside-avoid">
              <div className="px-4 py-2.5 bg-canvas-soft border-b border-hairline font-semibold text-ink text-body-sm flex items-center justify-between">
                <span>{t('2.1 Sprint Burndown Chart: Effort Hours')}</span>
                <span className="text-caption-mono text-mute">{currentIterationObj?.name}</span>
              </div>
              <BurndownSvgChartBlock
                burndownData={burndownData}
                compareBurndown={compareBurndown}
                metric="hours"
                currentIterationObj={currentIterationObj}
                compareIterationObj={compareIterationObj}
                idSuffix="print-hours"
                interactive={false}
              />
            </div>

            <div className="border border-hairline rounded-md bg-canvas overflow-hidden print:break-inside-avoid">
              <div className="px-4 py-2.5 bg-canvas-soft border-b border-hairline font-semibold text-ink text-body-sm flex items-center justify-between">
                <span>{t('2.2 Sprint Burndown Chart: Card Count')}</span>
                <span className="text-caption-mono text-mute">{currentIterationObj?.name}</span>
              </div>
              <BurndownSvgChartBlock
                burndownData={burndownData}
                compareBurndown={compareBurndown}
                metric="cards"
                currentIterationObj={currentIterationObj}
                compareIterationObj={compareIterationObj}
                idSuffix="print-cards"
                interactive={false}
              />
            </div>
          </div>
        </div>

        {/* 3. Breakdown by Work Item Type */}
        <div>
          <h3 className="text-body-md-strong text-ink mb-3 flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-primary text-on-primary text-caption-mono flex items-center justify-center">
              3
            </span>
            <span>{t('Work Item Type Breakdown')}</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {analytics.byType.map((typeRow) => {
              const pct =
                typeRow.total > 0 ? Math.round((typeRow.done / typeRow.total) * 100) : 0;
              return (
                <div
                  key={typeRow.type}
                  className="p-4 rounded-md border border-hairline bg-canvas flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <WorkItemTypeBadge type={typeRow.type} showFull />
                      <span className="text-caption-mono px-2 py-0.5 rounded-full bg-canvas-soft border border-hairline text-ink">
                        {pct}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-canvas-soft-2 rounded-full overflow-hidden mb-3">
                      <div
                        style={{ width: `${pct}%` }}
                        className="h-full bg-link"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-caption text-body pt-2 border-t border-hairline">
                    <span>
                      {t('Done')}{' '}
                      <strong className="text-ink">{typeRow.done}</strong>{' '}
                      {t('of {{total}} cards', { total: typeRow.total })}
                    </span>
                    <span className="font-mono">
                      {formatNumber(typeRow.plannedEffort)}h /{' '}
                      {formatNumber(typeRow.actualEffort)}h
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 4. Completed vs In-Progress PBIs */}
        <div>
          <h3 className="text-body-md-strong text-ink mb-3 flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-primary text-on-primary text-caption-mono flex items-center justify-center">
              4
            </span>
            <span>
              {t('Product Backlog Items (PBIs) in Sprint ({{count}})', {
                count: pbis.length,
              })}
            </span>
          </h3>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Completed PBIs Box */}
            <div className="border border-hairline rounded-md overflow-hidden print:break-inside-auto">
              <div className="px-4 py-3 bg-link-bg-soft/40 border-b border-hairline flex items-center justify-between">
                <div className="flex items-center gap-2 text-body-sm-strong text-link-deep">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t('Completed PBIs (Done)')}</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-canvas text-link-deep text-caption-mono font-medium">
                  {t('{{count}} items', { count: completedPbis.length })}
                </span>
              </div>
              <div className="divide-y divide-hairline max-h-96 overflow-y-auto print:max-h-none print:overflow-visible">
                {completedPbis.length === 0 ? (
                  <div className="p-6 text-center text-body-sm text-mute">
                    {t('No PBIs marked Done in this sprint yet')}
                  </div>
                ) : (
                  completedPbis.map((p) => (
                    <div
                      key={p.id}
                      className="p-3.5 hover:bg-canvas-soft flex items-start justify-between gap-3 text-body-sm print:break-inside-avoid print:page-break-inside-avoid"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="text-link font-bold mt-0.5">✓</span>
                        <div className="min-w-0">
                          <a
                            href={p.webUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-ink font-medium hover:text-link hover:underline"
                          >
                            <span className="font-mono text-caption text-mute mr-1.5">
                              #{p.id}
                            </span>
                            {p.title}
                          </a>
                          {p.pbiValidatorStatus && (
                            <div className="text-caption-mono text-mute mt-0.5">
                              {t('Validator: {{status}}', {
                                status: p.pbiValidatorStatus,
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-link-bg-soft text-link-deep text-caption shrink-0">
                        {p.state}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Pending / Carry-over PBIs Box */}
            <div className="border border-hairline rounded-md overflow-hidden print:break-inside-auto">
              <div className="px-4 py-3 bg-warning-soft/50 border-b border-hairline flex items-center justify-between">
                <div className="flex items-center gap-2 text-body-sm-strong text-warning-deep">
                  <Clock className="w-4 h-4" />
                  <span>{t('In-Progress / Pending PBIs')}</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-canvas text-warning-deep text-caption-mono font-medium">
                  {t('{{count}} items', { count: pendingPbis.length })}
                </span>
              </div>
              <div className="divide-y divide-hairline max-h-96 overflow-y-auto print:max-h-none print:overflow-visible">
                {pendingPbis.length === 0 ? (
                  <div className="p-6 text-center text-body-sm text-link-deep font-medium">
                    {t('🎉 All PBIs in this sprint are 100% completed!')}
                  </div>
                ) : (
                  pendingPbis.map((p) => (
                    <div
                      key={p.id}
                      className="p-3.5 hover:bg-canvas-soft flex items-start justify-between gap-3 text-body-sm print:break-inside-avoid print:page-break-inside-avoid"
                    >
                      <div className="min-w-0">
                        <a
                          href={p.webUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-ink font-medium hover:text-link hover:underline"
                        >
                          <span className="font-mono text-caption text-mute mr-1.5">
                            #{p.id}
                          </span>
                          {p.title}
                        </a>
                        {p.assignedTo && (
                          <div className="text-caption text-body mt-0.5">
                            {t('Assignee: {{name}}', { name: p.assignedTo.name })}
                          </div>
                        )}
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-warning-soft text-warning-deep text-caption shrink-0">
                        {p.state}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 5. Team Member Summary Table */}
        <div>
          <h3 className="text-body-md-strong text-ink mb-3 flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-primary text-on-primary text-caption-mono flex items-center justify-center">
              5
            </span>
            <span>{t('Team Workload Summary')}</span>
          </h3>

          <div className="border border-hairline rounded-md overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-canvas-soft border-b border-hairline text-left">
                    <th className="py-2.5 px-4 text-caption-mono uppercase text-body">
                      {t('TEAM MEMBER')}
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body">
                      {t('PROGRESS')}
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      {t('DONE / TOTAL')}
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      {t('IN PROGRESS')}
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      {t('TO DO')}
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      {t('PLANNED')}
                    </th>
                    <th className="py-2.5 px-4 text-caption-mono uppercase text-body text-right">
                      {t('ACTUAL')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-body-sm">
                  {analytics.assignees.map((m) => {
                    const pct =
                      m.total > 0 ? Math.round((m.done / m.total) * 100) : 0;
                    return (
                      <tr key={m.name} className="hover:bg-canvas-soft">
                        <td className="py-3 px-4 font-medium text-ink">
                          {m.name}
                        </td>
                        <td className="py-3 px-3 min-w-[140px]">
                          <div className="flex items-center gap-2">
                            <div className="w-24 h-2 bg-canvas-soft-2 rounded-full overflow-hidden flex">
                              <div
                                style={{
                                  width: `${(m.done / m.total) * 100}%`,
                                }}
                                className="bg-link h-full"
                              />
                              <div
                                style={{
                                  width: `${(m.active / m.total) * 100}%`,
                                }}
                                className="bg-warning h-full"
                              />
                            </div>
                            <span className="font-mono text-caption text-body">
                              {pct}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-ink font-medium">
                          {m.done} / {m.total}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-warning-deep">
                          {m.active}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-mute">
                          {m.todo}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-body">
                          {formatNumber(m.plannedEffort)}h
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-ink font-medium">
                          {formatNumber(m.actualEffort)}h
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
