import React, { useMemo } from 'react';
import {
  ArrowLeftRight,
  TrendingUp,
  TrendingDown,
  Minus,
  ChevronDown,
  Layers,
  Users,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { WorkItemTypeBadge } from './TeamScheduleView.jsx';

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

function summarizeSprint(items = [], capacities = []) {
  const total = items.length;
  let doneCount = 0;
  let activeCount = 0;
  let todoCount = 0;

  let plannedEffort = 0;
  let donePlannedEffort = 0;
  let actualEffort = 0;
  let remainingWork = 0;

  const byType = {};
  const byAssignee = {};

  for (const it of items) {
    const cat = getStateCategory(it.state);
    if (cat === 'done') doneCount++;
    else if (cat === 'active') activeCount++;
    else todoCount++;

    plannedEffort += it.plannedEffort || 0;
    if (cat === 'done') donePlannedEffort += it.plannedEffort || 0;
    actualEffort += it.actualEffort || 0;
    remainingWork += it.remainingWork || 0;

    if (!byType[it.type]) {
      byType[it.type] = { total: 0, done: 0, planned: 0, actual: 0 };
    }
    byType[it.type].total++;
    if (cat === 'done') byType[it.type].done++;
    byType[it.type].planned += it.plannedEffort || 0;
    byType[it.type].actual += it.actualEffort || 0;

    const assignee = it.assignedTo?.name || 'Unassigned';
    if (!byAssignee[assignee]) {
      byAssignee[assignee] = {
        name: assignee,
        total: 0,
        done: 0,
        planned: 0,
        actual: 0,
      };
    }
    byAssignee[assignee].total++;
    if (cat === 'done') byAssignee[assignee].done++;
    byAssignee[assignee].planned += it.plannedEffort || 0;
    byAssignee[assignee].actual += it.actualEffort || 0;
  }

  const completionRate = total > 0 ? Math.round((doneCount / total) * 100) : 0;
  const effortRate =
    plannedEffort > 0
      ? Math.round((donePlannedEffort / plannedEffort) * 100)
      : completionRate;

  const pbiTotal = byType['Product Backlog Item']?.total || 0;
  const pbiDone = byType['Product Backlog Item']?.done || 0;
  const bugTotal = byType['Bug']?.total || 0;
  const bugDone = byType['Bug']?.done || 0;
  const taskTotal = byType['Task']?.total || 0;
  const taskDone = byType['Task']?.done || 0;

  const dailyCapacitySum = capacities.reduce(
    (s, c) => s + (c.capacityPerDay || 0),
    0
  );

  return {
    total,
    doneCount,
    activeCount,
    todoCount,
    completionRate,
    plannedEffort,
    donePlannedEffort,
    actualEffort,
    remainingWork,
    effortRate,
    pbiTotal,
    pbiDone,
    bugTotal,
    bugDone,
    taskTotal,
    taskDone,
    dailyCapacitySum,
    byType,
    byAssignee,
  };
}

function DeltaPill({ current, compare, suffix = '', inverse = false }) {
  const diff = Number((current - compare).toFixed(1));
  if (diff === 0) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-canvas-soft-2 text-mute text-caption-mono">
        <Minus className="w-3 h-3" /> 0{suffix}
      </span>
    );
  }
  const isPositive = diff > 0;
  const isGood = inverse ? !isPositive : isPositive;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-caption-mono font-medium ${
        isGood
          ? 'bg-link-bg-soft text-link-deep'
          : 'bg-warning-soft text-warning-deep'
      }`}
    >
      {isPositive ? (
        <TrendingUp className="w-3 h-3" />
      ) : (
        <TrendingDown className="w-3 h-3" />
      )}
      {isPositive ? `+${formatNumber(diff)}` : formatNumber(diff)}
      {suffix}
    </span>
  );
}

export default function SprintCompareView({
  iterations = [],
  primaryIterationPath,
  onChangePrimaryIteration,
  compareIterationPath,
  onChangeCompareIteration,
  primaryData,
  compareData,
  loadingCompare,
}) {
  const primaryIterObj = useMemo(
    () => iterations.find((i) => i.path === primaryIterationPath) || null,
    [iterations, primaryIterationPath]
  );
  const compareIterObj = useMemo(
    () => iterations.find((i) => i.path === compareIterationPath) || null,
    [iterations, compareIterationPath]
  );

  const statsA = useMemo(
    () => summarizeSprint(primaryData?.items || [], primaryData?.capacities || []),
    [primaryData]
  );
  const statsB = useMemo(
    () => summarizeSprint(compareData?.items || [], compareData?.capacities || []),
    [compareData]
  );

  const allTypes = useMemo(() => {
    const keys = new Set([
      ...Object.keys(statsA.byType),
      ...Object.keys(statsB.byType),
    ]);
    return Array.from(keys).sort(
      (a, b) =>
        (statsA.byType[b]?.total || 0) +
        (statsB.byType[b]?.total || 0) -
        ((statsA.byType[a]?.total || 0) + (statsB.byType[a]?.total || 0))
    );
  }, [statsA, statsB]);

  const allAssignees = useMemo(() => {
    const keys = new Set([
      ...Object.keys(statsA.byAssignee),
      ...Object.keys(statsB.byAssignee),
    ]);
    return Array.from(keys)
      .filter((k) => k !== 'Unassigned')
      .sort((a, b) => {
        const totalA =
          (statsA.byAssignee[a]?.planned || 0) +
          (statsB.byAssignee[a]?.planned || 0);
        const totalB =
          (statsA.byAssignee[b]?.planned || 0) +
          (statsB.byAssignee[b]?.planned || 0);
        return totalB - totalA;
      });
  }, [statsA, statsB]);

  const handleSwap = () => {
    if (!compareIterationPath) return;
    const oldPrimary = primaryIterationPath;
    onChangePrimaryIteration(compareIterationPath);
    onChangeCompareIteration(oldPrimary);
  };

  return (
    <section className="space-y-5 sm:space-y-8">
      {/* Selector Bar for Sprint A vs Sprint B */}
      <div className="bg-canvas rounded-lg p-4 sm:p-6 shadow-level-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 mb-4 sm:mb-5">
          <div>
            <div className="text-caption-mono uppercase text-mute">
              SPRINT-TO-SPRINT BENCHMARKING
            </div>
            <h2 className="text-display-md text-ink mt-0.5">
              เปรียบเทียบผลงานระหว่าง 2 Sprint.
            </h2>
          </div>

          <button
            onClick={handleSwap}
            className="h-9 px-4 rounded-pill bg-canvas-soft hover:bg-canvas-soft-2 border border-hairline text-body-sm-strong inline-flex items-center gap-2 self-start lg:self-auto"
          >
            <ArrowLeftRight className="w-4 h-4" />
            <span>สลับฝั่งเปรียบเทียบ (Swap)</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-11 gap-3 sm:gap-4 items-center">
          {/* Primary Sprint */}
          <div className="md:col-span-5 p-3.5 sm:p-4 rounded-md bg-canvas-soft border border-ink">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-caption-mono uppercase text-ink font-medium">
                SPRINT หลัก
              </span>
              {primaryIterObj?.timeFrame === 'current' && (
                <span className="px-2 py-0.5 rounded-full bg-link-bg-soft text-link-deep text-[11px] font-mono">
                  CURRENT
                </span>
              )}
            </div>
            <div className="relative">
              <select
                value={primaryIterationPath}
                onChange={(e) => onChangePrimaryIteration(e.target.value)}
                className="w-full h-10 pl-3 pr-9 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm font-mono appearance-none"
              >
                {iterations.map((it) => (
                  <option key={it.id} value={it.path}>
                    {it.name} ({it.path})
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-body absolute right-3 top-3 pointer-events-none" />
            </div>
          </div>

          <div className="md:col-span-1 flex justify-center">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-primary text-on-primary flex items-center justify-center font-mono text-caption">
              VS
            </div>
          </div>

          {/* Compare Sprint */}
          <div className="md:col-span-5 p-3.5 sm:p-4 rounded-md bg-canvas-soft border border-hairline">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-caption-mono uppercase text-body">
                เทียบกับ SPRINT
              </span>
              {compareIterObj && (
                <span className="text-[11px] font-mono text-mute">
                  {compareIterObj.timeFrame.toUpperCase()}
                </span>
              )}
            </div>
            <div className="relative">
              <select
                value={compareIterationPath}
                onChange={(e) => onChangeCompareIteration(e.target.value)}
                className="w-full h-10 pl-3 pr-9 rounded-sm bg-canvas text-ink border border-hairline focus:border-ink focus:outline-none text-body-sm font-mono appearance-none"
              >
                {iterations.map((it) => (
                  <option key={it.id} value={it.path}>
                    {it.name} ({it.path})
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-body absolute right-3 top-3 pointer-events-none" />
            </div>
          </div>
        </div>
      </div>

      {loadingCompare ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-6">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="bg-canvas rounded-md p-5 sm:p-6 shadow-level-3 h-40 sm:h-44 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          {/* 4-Up Comparison KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-6">
            {/* 1. Completion Rate & Total Cards */}
            <div className="bg-canvas rounded-md p-5 sm:p-6 shadow-level-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-caption-mono uppercase text-mute">
                    COMPLETION RATE
                  </span>
                  <DeltaPill
                    current={statsA.completionRate}
                    compare={statsB.completionRate}
                    suffix="%"
                  />
                </div>
                <div className="flex items-baseline gap-3 mt-2">
                  <span className="text-display-lg text-ink">
                    {statsA.completionRate}%
                  </span>
                  <span className="text-body-sm text-mute font-mono">
                    vs {statsB.completionRate}%
                  </span>
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-hairline flex items-center justify-between text-caption-mono">
                <span className="text-ink">
                  {primaryIterObj?.name}:{' '}
                  <strong>
                    {statsA.doneCount}/{statsA.total}
                  </strong>
                </span>
                <span className="text-mute">
                  {compareIterObj?.name}: {statsB.doneCount}/{statsB.total}
                </span>
              </div>
            </div>

            {/* 2. Planned Effort (Velocity Commitment) */}
            <div className="bg-primary text-on-primary rounded-md p-5 sm:p-6 shadow-level-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-caption-mono uppercase text-mute">
                    PLANNED EFFORT
                  </span>
                  <DeltaPill
                    current={statsA.plannedEffort}
                    compare={statsB.plannedEffort}
                    suffix="h"
                  />
                </div>
                <div className="flex items-baseline gap-3 mt-2">
                  <span className="text-display-lg text-on-primary font-mono">
                    {formatNumber(statsA.plannedEffort)}h
                  </span>
                  <span className="text-body-sm text-mute font-mono">
                    vs {formatNumber(statsB.plannedEffort)}h
                  </span>
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-white/15 flex items-center justify-between text-caption-mono">
                <span className="text-cyan">
                  Done: {formatNumber(statsA.donePlannedEffort)}h
                </span>
                <span className="text-mute">
                  vs {formatNumber(statsB.donePlannedEffort)}h
                </span>
              </div>
            </div>

            {/* 3. Actual Effort Logged */}
            <div className="bg-canvas rounded-md p-5 sm:p-6 shadow-level-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-caption-mono uppercase text-mute">
                    ACTUAL EFFORT
                  </span>
                  <DeltaPill
                    current={statsA.actualEffort}
                    compare={statsB.actualEffort}
                    suffix="h"
                  />
                </div>
                <div className="flex items-baseline gap-3 mt-2">
                  <span className="text-display-lg text-ink font-mono">
                    {formatNumber(statsA.actualEffort)}h
                  </span>
                  <span className="text-body-sm text-mute font-mono">
                    vs {formatNumber(statsB.actualEffort)}h
                  </span>
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-hairline flex items-center justify-between text-caption-mono">
                <span className="text-ink">
                  Rem: {formatNumber(statsA.remainingWork)}h
                </span>
                <span className="text-mute">
                  vs Rem: {formatNumber(statsB.remainingWork)}h
                </span>
              </div>
            </div>

            {/* 4. PBIs Delivered */}
            <div className="bg-canvas rounded-md p-5 sm:p-6 shadow-level-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-caption-mono uppercase text-mute">
                    PBI DELIVERY
                  </span>
                  <DeltaPill
                    current={statsA.pbiDone}
                    compare={statsB.pbiDone}
                    suffix=" PBIs"
                  />
                </div>
                <div className="flex items-baseline gap-3 mt-2">
                  <span className="text-display-lg text-ink font-mono">
                    {statsA.pbiDone}/{statsA.pbiTotal}
                  </span>
                  <span className="text-body-sm text-mute font-mono">
                    vs {statsB.pbiDone}/{statsB.pbiTotal}
                  </span>
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-hairline flex items-center justify-between text-caption-mono">
                <span className="text-ink">
                  Tasks: {statsA.taskDone}/{statsA.taskTotal}
                </span>
                <span className="text-mute">
                  vs {statsB.taskDone}/{statsB.taskTotal}
                </span>
              </div>
            </div>
          </div>

          {/* Work Item Type Side-by-Side Comparison */}
          <div className="bg-canvas rounded-md p-4 sm:p-6 shadow-level-3">
            <div className="text-caption-mono uppercase text-mute">
              WORK ITEM TYPE COMPARISON
            </div>
            <h3 className="text-display-sm text-ink mt-0.5 mb-4 sm:mb-5">
              เปรียบเทียบสัดส่วนการ์ดแยกตามประเภท ({primaryIterObj?.name} vs{' '}
              {compareIterObj?.name}).
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[580px]">
                <thead>
                  <tr className="bg-canvas-soft border-y border-hairline text-left">
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body">
                      WORK ITEM TYPE
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-ink text-right">
                      {primaryIterObj?.name || 'SP A'} (DONE / TOTAL)
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      {compareIterObj?.name || 'SP B'} (DONE / TOTAL)
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-ink text-right">
                      {primaryIterObj?.name || 'SP A'} EFFORT (P / A)
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      {compareIterObj?.name || 'SP B'} EFFORT (P / A)
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      EFFORT DELTA
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-body-sm">
                  {allTypes.map((type) => {
                    const a = statsA.byType[type] || {
                      total: 0,
                      done: 0,
                      planned: 0,
                      actual: 0,
                    };
                    const b = statsB.byType[type] || {
                      total: 0,
                      done: 0,
                      planned: 0,
                      actual: 0,
                    };
                    return (
                      <tr key={type} className="hover:bg-canvas-soft">
                        <td className="py-3 px-3 whitespace-nowrap">
                          <WorkItemTypeBadge type={type} showFull />
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-ink font-medium whitespace-nowrap">
                          {a.done} / {a.total}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-body whitespace-nowrap">
                          {b.done} / {b.total}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-ink whitespace-nowrap">
                          {formatNumber(a.planned)}h / {formatNumber(a.actual)}h
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-mute whitespace-nowrap">
                          {formatNumber(b.planned)}h / {formatNumber(b.actual)}h
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <DeltaPill
                            current={a.planned}
                            compare={b.planned}
                            suffix="h"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Team Member Velocity Comparison Table */}
          <div className="bg-canvas rounded-md p-4 sm:p-6 shadow-level-3">
            <div className="text-caption-mono uppercase text-mute">
              INDIVIDUAL VELOCITY BENCHMARK
            </div>
            <h3 className="text-display-sm text-ink mt-0.5 mb-4 sm:mb-5">
              เปรียบเทียบภาระงานรายบุคคลระหว่าง {primaryIterObj?.name} และ{' '}
              {compareIterObj?.name}.
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[580px]">
                <thead>
                  <tr className="bg-canvas-soft border-y border-hairline text-left">
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body">
                      TEAM MEMBER
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-ink text-right">
                      {primaryIterObj?.name} CARDS
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      {compareIterObj?.name} CARDS
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-ink text-right">
                      {primaryIterObj?.name} PLANNED / ACTUAL
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      {compareIterObj?.name} PLANNED / ACTUAL
                    </th>
                    <th className="py-2.5 px-3 text-caption-mono uppercase text-body text-right">
                      EFFORT DIFF
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-body-sm">
                  {allAssignees.map((name) => {
                    const a = statsA.byAssignee[name] || {
                      total: 0,
                      done: 0,
                      planned: 0,
                      actual: 0,
                    };
                    const b = statsB.byAssignee[name] || {
                      total: 0,
                      done: 0,
                      planned: 0,
                      actual: 0,
                    };
                    return (
                      <tr key={name} className="hover:bg-canvas-soft">
                        <td className="py-3 px-3 font-medium text-ink whitespace-nowrap">
                          {name}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-ink whitespace-nowrap">
                          {a.done}/{a.total}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-mute whitespace-nowrap">
                          {b.done}/{b.total}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-ink font-medium whitespace-nowrap">
                          {formatNumber(a.planned)}h / {formatNumber(a.actual)}h
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-mute whitespace-nowrap">
                          {formatNumber(b.planned)}h / {formatNumber(b.actual)}h
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <DeltaPill
                            current={a.planned}
                            compare={b.planned}
                            suffix="h"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
