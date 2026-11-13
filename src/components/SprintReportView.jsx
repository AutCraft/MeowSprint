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

function formatDateShort(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('th-TH', {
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
  todayKey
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

    rawDays.push({
      key,
      label: cursor.toLocaleDateString('th-TH', {
        day: '2-digit',
        month: 'short',
      }),
      shortLabel: `/${cursor.getMonth() + 1}`,
      weekdayShort: cursor.toLocaleDateString('th-TH', { weekday: 'short' }),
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
  const [hoveredDayIndex, setHoveredDayIndex] = useState(null);
  const isHours = metric === 'hours';
  const unitLabel = isHours ? 'ชม.' : 'ใบ';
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
              งานตั้งต้น ({currentIterationObj?.name || 'ปัจจุบัน'}):{' '}
            </span>
            <strong className="font-mono text-ink">
              {formatNumber(totalScopeVal)} {unitLabel}
            </strong>
          </div>
          <span className="text-hairline-strong">•</span>
          <div>
            <span className="text-mute">คงเหลือจริง: </span>
            <strong className="font-mono text-link-deep">
              {formatNumber(latestActualVal)} {unitLabel}
            </strong>
          </div>
          {compareIterationObj && (
            <>
              <span className="text-hairline-strong">•</span>
              <div>
                <span className="text-mute">
                  เทียบกับ {compareIterationObj.name}:{' '}
                </span>
                <strong className="font-mono text-violet">
                  คงเหลือ {formatNumber(compareLatestVal)} {unitLabel}
                </strong>
                <span className="text-mute text-xs ml-1 font-mono">
                  (จากทั้งหมด {formatNumber(compareTotalScopeVal)} {unitLabel})
                </span>
              </div>
              {compareDiff !== null && (
                <>
                  <span className="text-hairline-strong">•</span>
                  <div>
                    {compareDiff <= 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-link-bg-soft text-link-deep font-mono font-medium">
                        ✓ งานเหลือน้อยกว่า Sprint เทียบ (
                        {formatNumber(Math.abs(compareDiff))} {unitLabel})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep font-mono font-medium">
                        งานเหลือมากกว่า +{formatNumber(compareDiff)} {unitLabel}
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
            <span>{currentIterationObj?.name || 'Sprint ปัจจุบัน'}</span>
          </span>
          {compareIterationObj ? (
            <span className="inline-flex items-center gap-1.5 text-ink">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-violet inline-block" />
              <span className="text-violet">
                เทียบกับ {compareIterationObj.name}
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-mute">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-mute inline-block" />
              <span>(ยังไม่ได้เลือก Sprint เทียบ)</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 text-body">
            <span className="w-2.5 h-2.5 rounded-xs bg-link/25 border border-link/50 inline-block" />
            <span>งานที่เสร็จในวันนั้น</span>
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
            {chartGeom.yTicks.map((t, idx) => (
              <g key={idx}>
                <line
                  x1={chartGeom.padLeft}
                  y1={t.y}
                  x2={chartGeom.width - chartGeom.padRight}
                  y2={t.y}
                  stroke="currentColor"
                  className="text-hairline"
                  strokeDasharray={idx === 0 ? undefined : '3 3'}
                />
                <text
                  x={chartGeom.padLeft - 8}
                  y={t.y + 4}
                  textAnchor="end"
                  className="fill-mute font-mono text-[10px]"
                >
                  {formatNumber(t.val)}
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
                        ? 'วันนี้'
                        : d.isHoliday
                        ? 'หยุด'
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
                          วันหยุด: {hd.holidayName}
                        </span>
                      )}
                      {hd.isWeekend && (
                        <span className="px-2 py-0.5 rounded-full bg-canvas-soft-2 text-mute font-mono text-[10px]">
                          วันหยุดสุดสัปดาห์
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-4 font-mono">
                      <span>
                        {currentIterationObj?.name || 'Sprint ปัจจุบัน'}:{' '}
                        <strong className="text-link-deep">
                          {actualVal !== null
                            ? `${formatNumber(actualVal)} ${unitLabel}`
                            : 'ยังไม่ถึงวันนี้'}
                        </strong>
                      </span>
                      {compareIterationObj && (
                        <span>
                          เทียบกับ {compareIterationObj.name}:{' '}
                          <strong className="text-violet">
                            {compVal !== null
                              ? `${formatNumber(compVal)} ${unitLabel}`
                              : '—'}
                          </strong>
                        </span>
                      )}
                      <span>
                        เสร็จในวันนี้:{' '}
                        <strong className="text-ink">
                          {formatNumber(doneTodayVal)} {unitLabel} (
                          {hd.completedItemsToday.length} ใบ)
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
      todayKey
    );
  }, [currentIterationObj, items, teamDaysOff, todayKey]);

  // Compare Sprint Burndown Data
  const compareBurndown = useMemo(() => {
    if (!compareIterationObj || !compareSprintData?.items) return null;
    return buildSprintBurndown(
      compareIterationObj,
      compareSprintData.items,
      compareSprintData.teamDaysOff || [],
      todayKey
    );
  }, [compareIterationObj, compareSprintData, todayKey]);

  // Clean, human-friendly text for pasting into MS Teams / LINE / Email
  const chatSummaryText = useMemo(() => {
    const sprintName = currentIterationObj?.name || selectedIterationPath;
    const compareName = compareIterationObj?.name || 'Sprint ก่อนหน้า';
    const startStr = formatDateShort(currentIterationObj?.startDate);
    const endStr = formatDateShort(currentIterationObj?.finishDate);

    const lines = [
      `📊 สรุปผลการดำเนินงาน ${sprintName} — ทีม ${selectedTeam}`,
      `โปรเจกต์: ${config.project} | ช่วงเวลา: ${startStr} – ${endStr}`,
      `────────────────────────────────────`,
      `✅ ภาพรวมความคืบหน้า:`,
      `• การ์ดงานทั้งหมด: ${analytics.total} ใบ (เสร็จแล้ว ${analytics.doneCount} ใบ = ${analytics.completionRate}%)`,
      `• กำลังดำเนินการ: ${analytics.activeCount} ใบ | รอดำเนินการ: ${analytics.todoCount} ใบ`,
      `• ชั่วโมงงาน (Effort): แผน ${formatNumber(analytics.plannedEffort)} ชม. | ทำจริง ${formatNumber(analytics.actualEffort)} ชม. | คงเหลือ ${formatNumber(analytics.remainingWork)} ชม.`,
      compareIterationObj
        ? `• เทียบกับ ${compareName}: ความสำเร็จ ${analytics.completionRate}% (จาก ${compareQuickStats.pct}%) | แผนงาน ${formatNumber(analytics.plannedEffort)} ชม. (จาก ${formatNumber(compareQuickStats.planned)} ชม.)`
        : null,
      ``,
      `📦 สัดส่วนแยกตามประเภทการ์ด:`,
      ...analytics.byType.map(
        (t) =>
          `• ${t.type}: เสร็จ ${t.done}/${t.total} ใบ (แผน ${formatNumber(t.plannedEffort)} ชม. / จริง ${formatNumber(t.actualEffort)} ชม.)`
      ),
      ``,
      `🎯 Product Backlog Items (PBI) ที่ส่งมอบสำเร็จ (${completedPbis.length}/${pbis.length}):`,
      ...(completedPbis.length > 0
        ? completedPbis.map((p) => `  ✓ [#${p.id}] ${p.title}`)
        : [`  - ยังไม่มีรายการที่ปิดสถานะ Done`]),
    ].filter((l) => l !== null);

    if (pendingPbis.length > 0) {
      lines.push(
        ``,
        `⏳ PBI ที่กำลังดำเนินการ / ยกไป Sprint ถัดไป (${pendingPbis.length}):`,
        ...pendingPbis.map((p) => `  • [#${p.id}] ${p.title} (${p.state})`)
      );
    }

    lines.push(
      ``,
      `👥 สรุปผลงานรายบุคคล (${analytics.assignees.length} คน):`,
      ...analytics.assignees.map(
        (m) =>
          `• ${m.name}: เสร็จ ${m.done}/${m.total} ใบ (แผน ${formatNumber(m.plannedEffort)} ชม. / จริง ${formatNumber(m.actualEffort)} ชม.)`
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

  const unitLabel = burndownMetric === 'hours' ? 'ชม.' : 'ใบ';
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
            <span>EXECUTIVE SPRINT SUMMARY REPORT</span>
          </div>
          <h2 className="text-display-md text-ink">
            สรุปผลการดำเนินงาน {currentIterationObj?.name || 'Sprint'} — ทีม{' '}
            {selectedTeam}
          </h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-body mt-1.5">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-mute" />
              {formatDateShort(currentIterationObj?.startDate)} –{' '}
              {formatDateShort(currentIterationObj?.finishDate)}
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
              {showRawText ? 'ดูแบบหน้ารายงาน (Visual)' : 'ดูตัวอย่างข้อความส่งแชท'}
            </span>
          </button>

          <button
            onClick={() => window.print()}
            className="h-9 px-3 sm:px-3.5 rounded-pill bg-canvas hover:bg-canvas-soft-2 text-ink border border-hairline text-body-sm inline-flex items-center gap-1.5 transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>พิมพ์ / PDF</span>
          </button>

          {onExportCsv && (
            <button
              onClick={onExportCsv}
              disabled={items.length === 0}
              title="Export ข้อมูลทั้งหมดของทีมพร้อมสรุปโดยสังเขป (CSV)"
              className="h-9 px-3 sm:px-3.5 rounded-pill bg-canvas hover:bg-canvas-soft-2 text-ink border border-hairline text-body-sm inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
          )}

          <button
            onClick={() => handleCopy('chat')}
            className="h-9 px-4 rounded-pill bg-primary text-on-primary hover:bg-ink/90 text-body-sm-strong inline-flex items-center gap-2 transition-colors"
          >
            {copiedType === 'chat' ? (
              <>
                <Check className="w-4 h-4 text-cyan" />
                <span>คัดลอกสรุปแล้ว!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>คัดลอกสรุปไปวางในแชท</span>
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
              ตัวอย่างข้อความสำหรับส่งใน MS Teams / LINE / อีเมล (อ่านง่าย ไม่มีโค้ดติด)
            </span>
            <button
              onClick={() => handleCopy('chat')}
              className="text-caption-mono text-link hover:underline"
            >
              คัดลอกข้อความนี้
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
            <span>ภาพรวมความสำเร็จของ Sprint (Executive Metrics)</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-md bg-canvas-soft border border-hairline">
              <div className="text-caption text-body">อัตราความสำเร็จของการ์ด</div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-display-md text-link">
                  <AnimatedCounter value={analytics.completionRate} suffix="%" />
                </span>
                <span className="text-body-sm text-ink font-medium">
                  ({analytics.doneCount}/{analytics.total} ใบ)
                </span>
              </div>
              {compareIterationObj && (
                <div className="text-caption text-mute mt-1.5">
                  เทียบกับ {compareIterationObj.name}: {compareQuickStats.pct}% (
                  {compareQuickStats.done}/{compareQuickStats.total} ใบ)
                </div>
              )}
            </div>

            <div className="p-4 rounded-md bg-canvas-soft border border-hairline">
              <div className="text-caption text-body">สถานะงานปัจจุบัน</div>
              <div className="flex items-center gap-3 mt-2 text-body-sm">
                <div>
                  <span className="text-mute text-caption block">เสร็จสิ้น</span>
                  <strong className="text-link-deep font-mono text-body-md-strong">
                    <AnimatedCounter value={analytics.doneCount} />
                  </strong>
                </div>
                <div className="h-6 w-px bg-hairline" />
                <div>
                  <span className="text-mute text-caption block">กำลังทำ</span>
                  <strong className="text-warning-deep font-mono text-body-md-strong">
                    <AnimatedCounter value={analytics.activeCount} />
                  </strong>
                </div>
                <div className="h-6 w-px bg-hairline" />
                <div>
                  <span className="text-mute text-caption block">รอดำเนินการ</span>
                  <strong className="text-ink font-mono text-body-md-strong">
                    <AnimatedCounter value={analytics.todoCount} />
                  </strong>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-md bg-canvas-soft border border-hairline">
              <div className="text-caption text-body">
                ชั่วโมงทำงาน (Planned vs Actual)
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-display-md text-ink font-mono">
                  <AnimatedCounter value={analytics.actualEffort} decimals={1} />
                </span>
                <span className="text-body-sm text-body">
                  / แผน {formatNumber(analytics.plannedEffort)} ชม.
                </span>
              </div>
              <div className="text-caption text-mute mt-1.5">
                งานคงเหลือ (Remaining): {formatNumber(analytics.remainingWork)} ชม.
              </div>
            </div>

            <div className="p-4 rounded-md bg-canvas-soft border border-hairline">
              <div className="text-caption text-body">การส่งมอบ PBI & Bug</div>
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
                สมาชิกที่มีการ์ดใน Sprint: {analytics.assignees.length} คน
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
                กราฟและตาราง Sprint Burndown{' '}
                {compareIterationObj ? `(เทียบกับ ${compareIterationObj.name})` : ''}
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
                  ชั่วโมงงาน (Effort Hours)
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
                  จำนวนการ์ด (Cards)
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
                    <span>แปลงเป็นตาราง</span>
                  </>
                ) : (
                  <>
                    <LineChart className="w-3.5 h-3.5 text-cyan" />
                    <span>แปลงเป็นกราฟ</span>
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
                    งานตั้งต้น ({currentIterationObj?.name || 'ปัจจุบัน'}):{' '}
                  </span>
                  <strong className="font-mono text-ink">
                    {formatNumber(totalScopeVal)} {unitLabel}
                  </strong>
                </div>
                <span className="text-hairline-strong">•</span>
                <div>
                  <span className="text-mute">คงเหลือจริง: </span>
                  <strong className="font-mono text-link-deep">
                    {formatNumber(latestActualVal)} {unitLabel}
                  </strong>
                </div>
                {compareIterationObj && (
                  <>
                    <span className="text-hairline-strong">•</span>
                    <div>
                      <span className="text-mute">
                        เทียบกับ {compareIterationObj.name}:{' '}
                      </span>
                      <strong className="font-mono text-violet">
                        คงเหลือ {formatNumber(compareLatestVal)} {unitLabel}
                      </strong>
                      <span className="text-mute text-xs ml-1 font-mono">
                        (จากทั้งหมด {formatNumber(compareTotalScopeVal)}{' '}
                        {unitLabel})
                      </span>
                    </div>
                    {compareDiff !== null && (
                      <>
                        <span className="text-hairline-strong">•</span>
                        <div>
                          {compareDiff <= 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-link-bg-soft text-link-deep font-mono font-medium">
                              ✓ งานเหลือน้อยกว่า Sprint เทียบ (
                              {formatNumber(Math.abs(compareDiff))} {unitLabel})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep font-mono font-medium">
                              งานเหลือมากกว่า +{formatNumber(compareDiff)}{' '}
                              {unitLabel}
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
                  <span>{currentIterationObj?.name || 'Sprint ปัจจุบัน'}</span>
                </span>
                {compareIterationObj ? (
                  <span className="inline-flex items-center gap-1.5 text-ink">
                    <span className="w-3 h-0.5 border-t-2 border-dashed border-violet inline-block" />
                    <span className="text-violet">
                      เทียบกับ {compareIterationObj.name}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-mute">
                    <span className="w-3 h-0.5 border-t-2 border-dashed border-mute inline-block" />
                    <span>(ยังไม่ได้เลือก Sprint เทียบ)</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 text-body">
                  <span className="w-2.5 h-2.5 rounded-xs bg-link/25 border border-link/50 inline-block" />
                  <span>งานที่เสร็จในวันนั้น</span>
                </span>
              </div>
            </div>

            {burndownData.days.length === 0 ? (
              <div className="p-8 text-center text-body-sm text-mute">
                ไม่พบช่วงวันที่ของ Sprint สำหรับสร้างกราฟ Burndown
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
                    {chartGeom.yTicks.map((t, idx) => (
                      <g key={idx}>
                        <line
                          x1={chartGeom.padLeft}
                          y1={t.y}
                          x2={chartGeom.width - chartGeom.padRight}
                          y2={t.y}
                          stroke="currentColor"
                          className="text-hairline"
                          strokeDasharray={idx === 0 ? undefined : '3 3'}
                        />
                        <text
                          x={chartGeom.padLeft - 8}
                          y={t.y + 4}
                          textAnchor="end"
                          className="fill-mute font-mono text-[10px]"
                        >
                          {formatNumber(t.val)}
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
                              ? 'วันนี้'
                              : d.isHoliday
                              ? 'หยุด'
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
                                  วันหยุด: {hd.holidayName}
                                </span>
                              )}
                              {hd.isWeekend && (
                                <span className="px-2 py-0.5 rounded-full bg-canvas-soft-2 text-mute font-mono text-[10px]">
                                  วันหยุดสุดสัปดาห์
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-4 font-mono">
                              <span>
                                {currentIterationObj?.name || 'Sprint ปัจจุบัน'}:{' '}
                                <strong className="text-link-deep">
                                  {actualVal !== null
                                    ? `${formatNumber(actualVal)} ${unitLabel}`
                                    : 'ยังไม่ถึงวันนี้'}
                                </strong>
                              </span>
                              {compareIterationObj && (
                                <span>
                                  เทียบกับ {compareIterationObj.name}:{' '}
                                  <strong className="text-violet">
                                    {compVal !== null
                                      ? `${formatNumber(compVal)} ${unitLabel}`
                                      : '—'}
                                  </strong>
                                </span>
                              )}
                              <span>
                                เสร็จในวันนี้:{' '}
                                <strong className="text-ink">
                                  {formatNumber(doneTodayVal)} {unitLabel} (
                                  {hd.completedItemsToday.length} ใบ)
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
                        วันที่ (DATE)
                      </th>
                      <th className="py-2.5 px-3 text-caption-mono uppercase text-body">
                        ประเภทวัน
                      </th>
                      <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                        เสร็จในวันนี้ ({unitLabel})
                      </th>
                      <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                        เสร็จสะสม ({unitLabel})
                      </th>
                      <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                        คงเหลือ {currentIterationObj?.name || 'ปัจจุบัน'}
                      </th>
                      <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                        {compareIterationObj
                          ? `คงเหลือ ${compareIterationObj.name}`
                          : 'คงเหลือเทียบ'}
                      </th>
                      <th className="py-2.5 px-4 text-caption-mono uppercase text-body text-right">
                        ผลต่างเทียบ (VARIANCE)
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
                                วันนี้
                              </span>
                            )}
                          </td>

                          <td className="py-2.5 px-3 text-caption">
                            {d.isHoliday ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-error-soft text-error-deep font-mono text-[11px]">
                                วันหยุด: {d.holidayName}
                              </span>
                            ) : d.isWeekend ? (
                              <span className="text-mute font-mono text-[11px]">
                                ส.-อา.
                              </span>
                            ) : (
                              <span className="text-body font-mono text-[11px]">
                                วันทำการ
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
                              <span className="text-mute">ยังไม่ถึง</span>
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
                                  ? 'เท่ากันพอดี'
                                  : `เหลือน้อยกว่า ${formatNumber(Math.abs(diff))} ${unitLabel}`}
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-warning-soft text-warning-deep text-caption-mono font-medium">
                                เหลือมากกว่า +{formatNumber(diff)} {unitLabel}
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
                <span>2.1 กราฟ Sprint Burndown: ชั่วโมงงาน (Effort Hours)</span>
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
                <span>2.2 กราฟ Sprint Burndown: จำนวนการ์ด (Cards)</span>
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
            <span>สัดส่วนงานแยกตามประเภทการ์ด (Work Item Types)</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {analytics.byType.map((t) => {
              const pct =
                t.total > 0 ? Math.round((t.done / t.total) * 100) : 0;
              return (
                <div
                  key={t.type}
                  className="p-4 rounded-md border border-hairline bg-canvas flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <WorkItemTypeBadge type={t.type} showFull />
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
                      เสร็จ <strong className="text-ink">{t.done}</strong> จาก{' '}
                      {t.total} ใบ
                    </span>
                    <span className="font-mono">
                      {formatNumber(t.plannedEffort)}h /{' '}
                      {formatNumber(t.actualEffort)}h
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
              รายการ Product Backlog Items (PBI) ใน Sprint ({pbis.length} รายการ)
            </span>
          </h3>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Completed PBIs Box */}
            <div className="border border-hairline rounded-md overflow-hidden print:break-inside-auto">
              <div className="px-4 py-3 bg-link-bg-soft/40 border-b border-hairline flex items-center justify-between">
                <div className="flex items-center gap-2 text-body-sm-strong text-link-deep">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>PBI ที่ดำเนินการเสร็จสมบูรณ์ (Done)</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-canvas text-link-deep text-caption-mono font-medium">
                  {completedPbis.length} รายการ
                </span>
              </div>
              <div className="divide-y divide-hairline max-h-96 overflow-y-auto print:max-h-none print:overflow-visible">
                {completedPbis.length === 0 ? (
                  <div className="p-6 text-center text-body-sm text-mute">
                    ยังไม่มี PBI ที่ปิดสถานะ Done ใน Sprint นี้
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
                              Validator: {p.pbiValidatorStatus}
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
                  <span>PBI ที่กำลังดำเนินการ / รอดำเนินการ</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-canvas text-warning-deep text-caption-mono font-medium">
                  {pendingPbis.length} รายการ
                </span>
              </div>
              <div className="divide-y divide-hairline max-h-96 overflow-y-auto print:max-h-none print:overflow-visible">
                {pendingPbis.length === 0 ? (
                  <div className="p-6 text-center text-body-sm text-link-deep font-medium">
                    🎉 PBI ทั้งหมดใน Sprint นี้ดำเนินการเสร็จสิ้นครบ 100% แล้ว!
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
                            ผู้รับผิดชอบ: {p.assignedTo.name}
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
            <span>สรุปผลงานรายบุคคล (Team Workload Summary)</span>
          </h3>

          <div className="border border-hairline rounded-md overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-canvas-soft border-b border-hairline text-left">
                    <th className="py-2.5 px-4 text-caption-mono uppercase text-body">
                      สมาชิก (TEAM MEMBER)
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body">
                      ความคืบหน้า (PROGRESS)
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      เสร็จสิ้น / ทั้งหมด
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      กำลังทำ
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      ค้าง (TO DO)
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      แผน (PLANNED)
                    </th>
                    <th className="py-2.5 px-4 text-caption-mono uppercase text-body text-right">
                      ทำจริง (ACTUAL)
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
                          {formatNumber(m.plannedEffort)} ชม.
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-ink font-medium">
                          {formatNumber(m.actualEffort)} ชม.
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
